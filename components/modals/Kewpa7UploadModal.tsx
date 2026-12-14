import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, CheckCircle2, X, Database, RefreshCw } from 'lucide-react';
import { UserSession, Kewpa7Record, Kewpa7AssetItem, LocationInfo, PegawaiBertanggungjawab, Kewpa7Isu, Kewpa7StatusSemakan, RingkasanPerubahanKewpa7 } from '@/lib/types';
import { useDepartments, useOfficers } from '@/lib/useReferenceData';
import { deriveKategoriRuang, jenisKodLokasi, parseKodLokasi } from '@/lib/kodLokasi';
import { bolehJadiPenjagaRuang, perananPenjagaRuang } from '@/lib/systemRoles';
import { downloadCsv } from '@/lib/assetCsv';
import {
  adaTertinggal,
  binaCsvGiliran,
  cariSeterusnyaGiliran,
  kiraGiliran,
  type StatusGiliran,
} from '@/lib/giliranKewpa7';
import { KEWPA7_EXTRACT_URL } from '@/lib/apiConfig';
import { authHeaders } from '@/lib/authClient';
import { dataApi, type IssuedCredentials } from '@/lib/dataApi';
import Kewpa7UploadStep from './kewpa7/Kewpa7UploadStep';
import Kewpa7QueuePanel from './kewpa7/Kewpa7QueuePanel';
import Kewpa7ReviewNotices from './kewpa7/Kewpa7ReviewNotices';
import Kewpa7LocationFields from './kewpa7/Kewpa7LocationFields';
import Kewpa7OfficerPanel from './kewpa7/Kewpa7OfficerPanel';
import Kewpa7AssetTable from './kewpa7/Kewpa7AssetTable';
import Kewpa7CredentialsDialog from './kewpa7/Kewpa7CredentialsDialog';
import type { AsetDiabaikanInfo, Kewpa7QueueItem } from './kewpa7/types';

interface Kewpa7UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserSession | null;
  /**
   * Menyimpan KEW.PA-7 ke D1. **Mesti** menolak (reject) apabila penulisan gagal supaya
   * modal kekal terbuka dan data borang boleh dicuba semula.
   */
  onSaveKewpa7Record: (
    record: Kewpa7Record,
    createdLocation?: LocationInfo
  ) => Promise<RingkasanPerubahanKewpa7>;
  initialRecord?: Kewpa7Record | null;
}

export default function Kewpa7UploadModal({
  isOpen,
  onClose,
  currentUser,
  onSaveKewpa7Record,
  initialRecord,
}: Kewpa7UploadModalProps) {
  const departments = useDepartments();
  // Dimuat semula setiap kali modal dibuka: pegawai yang didaftarkan dalam sesi/modal
  // sebelumnya (cth. lokasi pertama PDF berbilang lokasi) terus boleh dipilih.
  const officers = useOfficers(isOpen);
  /**
   * Pegawai yang didaftarkan dalam modal ini. `useOfficers()` tidak segera memuat semula
   * selepas pendaftaran, jadi senarai ini digabungkan supaya lokasi seterusnya dalam
   * PDF yang sama boleh memilih pegawai tersebut tanpa menunggu muat semula.
   */
  const [pegawaiBaharu, setPegawaiBaharu] = useState<UserSession[]>([]);
  /**
   * Pegawai daripada blok **(a) Disediakan oleh** (KJ/KU). Ia penyedia borang, bukan penjaga
   * lokasi — dipaparkan sebagai rujukan sahaja supaya pengguna tidak perlu memadamnya.
   */
  const [penyediaKewpa7, setPenyediaKewpa7] = useState<PegawaiBertanggungjawab[]>([]);
  /** Senarai pegawai untuk pemilih: direktori + pegawai yang baru didaftarkan. */
  const semuaPegawai = useMemo(() => {
    const peta = new Map<string, UserSession>();
    const kunci = (officer: UserSession) =>
      (officer.id || officer.email || officer.name).trim().toLowerCase();
    officers.forEach((officer) => peta.set(kunci(officer), officer));
    pegawaiBaharu.forEach((officer) => peta.set(kunci(officer), officer));
    return Array.from(peta.values());
  }, [officers, pegawaiBaharu]);
  /** Benar jika pegawai sudah memegang PL/PMT — lantikan itu dikekalkan semasa simpan. */
  const adaLantikanPLatauPMT = (pegawai: UserSession) =>
    (pegawai.roles ?? []).some(
      (peranan) => peranan.roleId === 'PENYELIA_LOKASI' || peranan.roleId === 'PEMANTAU'
    );
  const [step, setStep] = useState<'upload' | 'extracting' | 'review'>(
    initialRecord ? 'review' : 'upload'
  );
  const [dragActive, setDragActive] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [selectedDeptCode, setSelectedDeptCode] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [issuedOfficers, setIssuedOfficers] = useState<
    Array<{ nama: string; credentials: IssuedCredentials | null }> | null
  >(null);
  const [extractDiagnostic, setExtractDiagnostic] = useState<{
    missing: string[];
    preview: string;
  } | null>(null);
  /**
   * Semakan kualiti daripada pelayan (`status` + `issues`). Status `kuarantin` bermaksud
   * pengekstrakan tidak boleh dipercayai — simpan disekat sehingga pentadbir mengesahkan.
   */
  const [semakan, setSemakan] = useState<{
    status: Kewpa7StatusSemakan;
    isu: Kewpa7Isu[];
  } | null>(null);
  const [semakanDisahkan, setSemakanDisahkan] = useState(false);
  /** Baris aset yang diabaikan kerana No. Siri Pendaftaran bukan format KPT/PKS/H|I|R. */
  const [asetDiabaikan, setAsetDiabaikan] = useState<AsetDiabaikanInfo | null>(null);
  const [matchedLocation, setMatchedLocation] = useState<{
    id: string;
    kodRuang: string;
    nama: string;
    /** Kod jabatan sedia ada — mengekalkan pemilik lokasi semasa muat naik semula KEW.PA-7. */
    jabatan?: string;
  } | null>(null);
  const [r2Key, setR2Key] = useState<string>('');
  const [queue, setQueue] = useState<Kewpa7QueueItem[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  /** Status pendaftaran setiap lokasi dalam PDF berbilang lokasi — supaya kegagalan kelihatan. */
  const [statusGiliran, setStatusGiliran] = useState<Record<number, StatusGiliran>>({});  const [ralatGiliran, setRalatGiliran] = useState<Record<number, string>>({});
  /** Ringkasan perubahan (aset + penyelia) bagi setiap lokasi yang sudah disimpan. */
  const [ringkasanGiliran, setRingkasanGiliran] = useState<Record<number, RingkasanPerubahanKewpa7>>({});
  /**
   * Pegawai yang didaftarkan dalam modal ini (cth. lokasi pertama daripada PDF berbilang lokasi).
   * `useOfficers()` dimuat sekali semasa buka, jadi tanpa memori ini nama yang sama akan
   * didaftarkan semula untuk setiap lokasi dan mencipta akaun pendua.
   */
  const officerBaruRef = useRef<Map<string, UserSession>>(new Map());
  const ingatOfficer = (officer: UserSession) => {
    const key = officer.name.trim().toLowerCase();
    if (key) officerBaruRef.current.set(key, officer);
    // Simpan dalam state juga supaya pemilih pegawai (select) segera menunjukkannya.
    setPegawaiBaharu((semasa) => {
      const id = (officer.id || officer.email || officer.name).trim().toLowerCase();
      if (semasa.some((item) => (item.id || item.email || item.name).trim().toLowerCase() === id)) {
        return semasa;
      }
      return [...semasa, officer];
    });
  };
  /** Fail terakhir yang gagal diekstrak — membolehkan cubaan semula tanpa memilih fail lagi. */
  const failTerakhirRef = useRef<File | null>(null);
  const [failGagal, setFailGagal] = useState<string>('');

  /**
   * Cari pegawai sedia ada mengikut nama — digunakan apabila pendaftaran gagal kerana
   * nama itu sudah wujud (percubaan simpan sebelumnya berjaya separa).
   */
  const cariPegawaiMengikutNama = async (nama: string): Promise<UserSession | null> => {
    const kunci = nama.trim().toLowerCase();
    if (!kunci) return null;

    const diingati = officerBaruRef.current.get(kunci);
    if (diingati) return diingati;

    const dariSenarai = semuaPegawai.find((officer) => officer.name.trim().toLowerCase() === kunci);
    if (dariSenarai) return dariSenarai;

    try {
      const segar = await dataApi.officers.list();
      return segar.find((officer) => officer.name.trim().toLowerCase() === kunci) ?? null;
    } catch {
      return null;
    }
  };

  // Extracted Data State
  const [formData, setFormData] = useState<Partial<Kewpa7Record>>(
    initialRecord || {
      bahagian: '',
      lokasi: '',
      kodLokasi: '',
      pegawaiBertanggungjawabList: [],
      senaraiAset: [],
    }
  );

  // Pegawai Bertanggungjawab dipilih daripada Direktori Pegawai, dikumpul ikut jabatan.
  // Pegawai penjaga lokasi + pegawai yang dinamakan dalam KEW.PA-7 sentiasa boleh dipilih;
  // pegawai baharu didaftarkan oleh modal ini. Jawatan sedia ada akan dilantik PMT semasa simpan.
  const officerGroups = useMemo(() => {
    const baruSesi = new Set(pegawaiBaharu.map((officer) => officer.name.trim().toLowerCase()));
    const namaKewpa7 = new Set(
      (formData.pegawaiBertanggungjawabList ?? [])
        .map((officer) => officer.nama?.trim().toLowerCase())
        .filter((nama): nama is string => Boolean(nama))
    );
    const layak = semuaPegawai.filter(
      (officer) =>
        bolehJadiPenjagaRuang(officer) ||
        baruSesi.has(officer.name.trim().toLowerCase()) ||
        namaKewpa7.has(officer.name.trim().toLowerCase())
    );
    const groups = departments
      .map((dept) => ({
        id: dept.id,
        label: `${dept.id} — ${dept.name}`,
        people: layak.filter((officer) => officer.dept === dept.id),
      }))
      .filter((group) => group.people.length > 0);

    const known = new Set(departments.map((dept) => dept.id));
    const others = layak.filter((officer) => !known.has(officer.dept));
    if (others.length) {
      groups.push({ id: '__LAIN__', label: 'Lain-lain', people: others });
    }
    return groups;
  }, [departments, semuaPegawai, pegawaiBaharu, formData.pegawaiBertanggungjawabList]);

  /**
   * Nama pegawai daripada KEW.PA-7 dipadankan dengan Direktori Pegawai.
   * Yang tiada dalam direktori ditanda `NEW:<nama>` dan akan didaftarkan automatik
   * sebagai pengguna baharu apabila borang disimpan.
   */
  const mapExtractedOfficers = (raw: unknown): PegawaiBertanggungjawab[] => {
    const list = Array.isArray(raw) ? raw : [];
    const mapped: Array<PegawaiBertanggungjawab | null> = list.map((entry) => {
      const nama = String((entry as { nama?: unknown })?.nama ?? '').trim();
      if (!nama) return null;

      // (b) Disahkan oleh = Penyelia Lokasi (penjaga lokasi); (a) Disediakan oleh = KJ/KU.
      const sumber = (entry as { sumber?: unknown })?.sumber;
      const tandaSumber: Pick<PegawaiBertanggungjawab, 'sumber'> =
        sumber === 'DISAHKAN' || sumber === 'DISEDIAKAN' ? { sumber } : {};

      const directory =
        officerBaruRef.current.get(nama.toLowerCase()) ??
        semuaPegawai.find((officer) => officer.name.trim().toLowerCase() === nama.toLowerCase());
      if (directory) {
        return {
          id: directory.id || directory.email,
          nama: directory.name,
          jawatan: directory.role,
          emel: directory.email,
          tel: directory.phone,
          ...tandaSumber,
        };
      }

      return {
        id: `NEW:${nama}`,
        nama,
        jawatan: String((entry as { jawatan?: unknown })?.jawatan ?? '').trim(),
        ...tandaSumber,
      };
    });

    return mapped.filter((entry): entry is PegawaiBertanggungjawab => Boolean(entry));
  };

  const pendingNewOfficers = (formData.pegawaiBertanggungjawabList || []).filter((officer) =>
    officer.id?.startsWith('NEW:')
  );

  /** Hanya Pentadbir Sistem boleh menjana akaun; peranan lain mendaftar ke direktori sahaja. */
  const canIssueAccounts =
    currentUser?.role === 'Pentadbir Sistem' ||
    Boolean(currentUser?.roles?.some((role) => role.roleId === 'PENTADBIR_SISTEM'));

  useEffect(() => {
    if (!selectedDeptCode && departments.length) setSelectedDeptCode(departments[0].id);
  }, [departments, selectedDeptCode]);

  if (!isOpen) return null;

  /** Muat turun senarai lokasi yang belum berjaya didaftar (untuk muat naik semula berasingan). */
  const muatTurunSenaraiGagal = () => {
    if (kiraanGiliran.berjaya === queue.length) {
      window.alert('Tiada lokasi yang gagal atau dilangkau untuk dimuat turun.');
      return;
    }
    const csv = binaCsvGiliran(queue, statusGiliran, ralatGiliran, selectedDeptCode);
    downloadCsv(`KEWPA7_Lokasi_Gagal_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  /** Tutup modal — minta pengesahan jika data semakan belum disimpan. */
  const tutupModal = () => {
    const adaDataBelumSimpan =
      step === 'review' &&
      ((formData.senaraiAset ?? []).length > 0 ||
        (formData.pegawaiBertanggungjawabList ?? []).some((officer) => officer.nama?.trim()) ||
        Boolean(formData.kodLokasi));

    const gagal = queue
      .map((item, index) => ({ item, index }))
      .filter(({ index }) => statusGiliran[index] === 'gagal')
      .map(({ item }) => `${item.data?.lokasi || '(tanpa nama)'} — ${item.data?.kodLokasi || '(tanpa kod)'}`);

    const dilangkau = queue
      .map((item, index) => ({ item, index }))
      .filter(({ index }) => statusGiliran[index] === 'dilangkau')
      .map(({ item }) => `${item.data?.lokasi || '(tanpa nama)'} — ${item.data?.kodLokasi || '(tanpa kod)'}`);

    const belumDiproses = queue.length
      ? queue
          .map((item, index) => ({ item, index }))
          .filter(({ index }) => (statusGiliran[index] ?? 'menunggu') === 'menunggu')
          .map(({ item }) => `${item.data?.lokasi || '(tanpa nama)'} — ${item.data?.kodLokasi || '(tanpa kod)'}`)
      : formData.kodLokasi
        ? [`${formData.lokasi || '(tanpa nama)'} — ${formData.kodLokasi}`]
        : [];

    if (adaDataBelumSimpan) {
      const notaGagal = gagal.length
        ? `\n\nLokasi GAGAL didaftar: ${gagal.join('; ')}.`
        : '';
      const notaDilangkau = dilangkau.length
        ? `\nLokasi dilangkau: ${dilangkau.join('; ')}.`
        : '';
      const notaBelum = belumDiproses.length
        ? `\nLokasi belum disimpan: ${belumDiproses.join('; ')}.`
        : '';
      if (
        !window.confirm(
          `Maklumat KEW.PA-7 ini belum disimpan.${notaGagal}${notaDilangkau}${notaBelum}\n\nMuat naik semula KEW.PA-7 untuk lokasi tersebut. Tutup dan buang data?`
        )
      ) {
        return;
      }
    } else if (gagal.length || dilangkau.length || belumDiproses.length) {
      window.alert(
        `Lokasi GAGAL didaftar: ${gagal.join('; ') || '-'}.` +
          `\nLokasi dilangkau: ${dilangkau.join('; ') || '-'}.` +
          `\nLokasi belum disimpan: ${belumDiproses.join('; ') || '-'}.` +
          '\n\nMuat naik semula KEW.PA-7 untuk lokasi tersebut.'
      );
    }

    failTerakhirRef.current = null;
    setFailGagal('');
    setStatusGiliran({});
    setRalatGiliran({});
    onClose();
  };

  const handleStartManualMode = () => {
    setFormData({
      bahagian: '',
      lokasi: '',
      kodLokasi: '',
      // Pegawai Bertanggungjawab dibiarkan kosong: lantikan ikut lokasi dalam Direktori Pegawai.
      pegawaiBertanggungjawabList: [],
      senaraiAset: [],
    });
    setPenyediaKewpa7([]);
    terapkanSemakan(null);
    setAsetDiabaikan(null);
    setStep('review');
  };

  // Process File Upload via API
  const applyEntry = (
    d: any,
    matched: { id: string; kodRuang: string; nama: string; jabatan?: string } | null
  ) => {
    const pegawaiKewpa7 = mapExtractedOfficers(d.pegawaiBertanggungjawabList);
    // Penjaga lokasi = blok (b) Disahkan oleh (Penyelia Lokasi). Penyedia (a) dipaparkan
    // sebagai rujukan sahaja; jika borang tiada blok (b), guna senarai penuh sebagai sandaran.
    const pengesah = pegawaiKewpa7.filter((officer) => officer.sumber !== 'DISEDIAKAN');
    const penyedia = pegawaiKewpa7.filter((officer) => officer.sumber === 'DISEDIAKAN');
    setPenyediaKewpa7(penyedia);

    setFormData({
      bahagian: d.bahagian || '',
      lokasi: d.lokasi || '',
      kodLokasi: d.kodLokasi || '',
      pegawaiBertanggungjawabList: pengesah.length ? pengesah : pegawaiKewpa7,
      senaraiAset: d.senaraiAset || [],
    });
    setMatchedLocation(matched);
    // Lokasi sedia ada: kekalkan jabatan pemiliknya supaya muat naik semula KEW.PA-7
    // tidak memindahkan lokasi ke jabatan lalai secara tidak sengaja.
    if (matched?.jabatan) setSelectedDeptCode(matched.jabatan);
  };

  const setDiagnosticFrom = (payload: any) =>
    setExtractDiagnostic(
      Array.isArray(payload.missingFields) && payload.missingFields.length && payload.textPreview
        ? { missing: payload.missingFields, preview: payload.textPreview }
        : null
    );

  /** Semakan kualiti per lokasi — disimpan bersama baris gilir supaya PDF berbilang lokasi konsisten. */
  const semakanDaripada = (payload: any) =>
    payload?.status
      ? { status: payload.status as Kewpa7StatusSemakan, isu: (payload.issues ?? []) as Kewpa7Isu[] }
      : null;

  /** Normalisasi maklum balas `asetDiabaikan` daripada pelayan (null jika tiada). */
  const diabaikanDaripada = (payload: any): AsetDiabaikanInfo | null =>
    payload?.asetDiabaikan?.jumlah > 0 ? (payload.asetDiabaikan as AsetDiabaikanInfo) : null;

  const terapkanSemakan = (nilai: { status: Kewpa7StatusSemakan; isu: Kewpa7Isu[] } | null) => {
    setSemakan(nilai);
    setSemakanDisahkan(false);
  };

  /** Berpindah ke lokasi lain dalam baris giliran (data borang ditimpa). */
  const lompatKeGiliran = (index: number) => {
    const sasaran = queue[index];
    if (!sasaran) return;
    setQueueIndex(index);
    applyEntry(sasaran.data, sasaran.matched);
    setDiagnosticFrom({});
    terapkanSemakan(sasaran.semakan);
    setAsetDiabaikan(sasaran.diabaikan ?? null);
    setStep('review');
  };

  const statusSemasa = (index: number): StatusGiliran => statusGiliran[index] ?? 'menunggu';
  const kiraanGiliran = kiraGiliran(statusGiliran, queue.length);

  /** Buka semula lokasi dalam baris giliran; sahkan dahulu jika lokasi semasa belum disimpan. */
  const handleBukaGiliran = (index: number) => {
    if (
      statusSemasa(queueIndex) === 'menunggu' &&
      (formData.kodLokasi || (formData.senaraiAset ?? []).length) &&
      !window.confirm(
        'Lokasi semasa belum disimpan. Tinggalkan dan kembali ke lokasi ini kemudian?'
      )
    ) {
      return;
    }
    lompatKeGiliran(index);
  };

  /** Lokasi seterusnya yang belum selesai (menunggu), bermula selepas `dari`. */
  const cariSeterusnya = (dari: number, status: Record<number, StatusGiliran>): number =>
    cariSeterusnyaGiliran(status, dari, queue.length);

  /**
   * Selepas simpan/langkau: teruskan ke lokasi seterusnya yang belum selesai.
   * Jika semua sudah diproses tetapi ada yang gagal/dilangkau, modal kekal terbuka
   * dengan ringkasan supaya pentadbir boleh kembali kepada lokasi tersebut.
   */
  const finishOrNext = (statusTerkini: Record<number, StatusGiliran> = statusGiliran) => {
    const seterusnya = cariSeterusnya(queueIndex, statusTerkini);
    if (seterusnya >= 0) {
      lompatKeGiliran(seterusnya);
      return;
    }

    if (adaTertinggal(statusTerkini, queue.length) && queue.length > 1) return;

    onClose();
  };

  /** Langkau lokasi semasa (data disimpan dalam baris giliran) dan teruskan ke seterusnya. */
  const handleLangkau = () => {
    if (isSaving) return;
    if (queue.length <= 1) return;

    const statusBaru: Record<number, StatusGiliran> = {
      ...statusGiliran,
      [queueIndex]: statusSemasa(queueIndex) === 'berjaya' ? 'berjaya' : 'dilangkau',
    };
    setStatusGiliran(statusBaru);

    const seterusnya = cariSeterusnya(queueIndex, statusBaru);
    if (seterusnya >= 0) {
      lompatKeGiliran(seterusnya);
    }
    // Tiada lagi yang menunggu: kekal di sini — ringkasan memaparkan lokasi yang tertinggal.
  };

  const handleProcessFile = async (file: File) => {
    setStep('extracting');
    setExtractProgress(20);
    setFailGagal('');
    failTerakhirRef.current = file;

    const interval = setInterval(() => {
      setExtractProgress((prev) => (prev < 85 ? prev + 15 : prev));
    }, 300);

    try {
      const body = new FormData();
      body.append('file', file);

      const res = await fetch(KEWPA7_EXTRACT_URL, {
        method: 'POST',
        headers: { ...authHeaders() },
        body,
      });

      clearInterval(interval);
      setExtractProgress(100);

      if (res.status === 401) {
        throw new Error('Sesi tamat. Sila log masuk semula sebelum memuat naik KEW.PA-7.');
      }

      const payload: any = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(
          payload?.message ||
            `Ralat pelayan (${res.status}). Pengekstrakan automatik tidak berjaya.`
        );
      }

      if (payload?.success && payload.data) {
        const entries: Array<{
          data: any;
          matched: { id: string; kodRuang: string; nama: string; jabatan?: string } | null;
          semakan: { status: Kewpa7StatusSemakan; isu: Kewpa7Isu[] } | null;
          diabaikan: AsetDiabaikanInfo | null;
        }> =
          Array.isArray(payload.lokasiList) && payload.lokasiList.length > 1
            ? payload.lokasiList.map((item: any) => ({
                data: item.data,
                matched: item.matchedLocation ?? null,
                semakan: semakanDaripada(item),
                diabaikan: diabaikanDaripada(item) ?? diabaikanDaripada(payload),
              }))
            : [
                {
                  data: payload.data,
                  matched: payload.matchedLocation ?? null,
                  semakan: semakanDaripada(payload),
                  diabaikan: diabaikanDaripada(payload),
                },
              ];

        setQueue(entries);
        setQueueIndex(0);
        setStatusGiliran(Object.fromEntries(entries.map((_, index) => [index, 'menunggu'])));
        setRalatGiliran({});
        applyEntry(entries[0].data, entries[0].matched);
        setDiagnosticFrom(payload);
        terapkanSemakan(entries[0].semakan);
        setAsetDiabaikan(entries[0].diabaikan);
        setR2Key(String(payload.r2Key ?? ''));
        setTimeout(() => setStep('review'), 400);
      } else {
        throw new Error(payload?.message || 'Format KEW.PA-7 tidak dapat dikenal pasti.');
      }
    } catch (err) {
      clearInterval(interval);
      console.error(err);
      const mesej = (err as Error).message || 'Gagal mengekstrak data KEW.PA-7.';
      setFailGagal(mesej);
      alert(
        `${mesej}\n\nFail ini disimpan dalam borang — tekan "Cuba Lagi" untuk menghantar semula, atau isi maklumat secara manual.`
      );
      setStep('upload');
    }
  };

  // Manage Responsible Officers
  const handleAddOfficer = () => {
    const currentList = formData.pegawaiBertanggungjawabList || [];
    const newOfficer: PegawaiBertanggungjawab = {
      id: `OFF-${Date.now().toString().slice(-4)}`,
      nama: '',
      jawatan: '',
    };
    setFormData({
      ...formData,
      pegawaiBertanggungjawabList: [...currentList, newOfficer],
    });
  };

  const handleUpdateOfficer = (index: number, field: keyof PegawaiBertanggungjawab, value: string) => {
    const list = [...(formData.pegawaiBertanggungjawabList || [])];
    list[index] = { ...list[index], [field]: value };
    setFormData({ ...formData, pegawaiBertanggungjawabList: list });
  };

  /** Pilih pegawai daripada direktori: nama & jawatan diisi automatik. */
  const handleSelectOfficer = (index: number, officerId: string) => {
    const selected = semuaPegawai.find((officer) => (officer.id || officer.email) === officerId);
    const list = [...(formData.pegawaiBertanggungjawabList || [])];

    if (selected) {
      list[index] = {
        id: selected.id || selected.email,
        nama: selected.name,
        jawatan: perananPenjagaRuang(selected) ?? selected.role,
        emel: selected.email,
        tel: selected.phone,
      };
    } else if (officerId.startsWith('NEW:')) {
      // Nama dikesan dalam KEW.PA-7 tetapi belum ada dalam Direktori Pegawai.
      list[index] = { ...list[index], id: officerId, nama: officerId.slice(4) };
    } else {
      list[index] = { id: `OFF-${index + 1}`, nama: '', jawatan: '' };
    }

    setFormData({ ...formData, pegawaiBertanggungjawabList: list });
  };

  const handleDeleteOfficer = (index: number) => {
    const list = (formData.pegawaiBertanggungjawabList || []).filter((_, i) => i !== index);
    setFormData({ ...formData, pegawaiBertanggungjawabList: list });
  };

  // Manage Asset Rows
  const handleAddAssetRow = () => {
    const currentList = formData.senaraiAset || [];
    const newRow: Kewpa7AssetItem = {
      id: `AST-${Date.now().toString().slice(-4)}`,
      bil: currentList.length + 1,
      noSiriPendaftaran: '',
      keteranganAset: '',
      tarikhPenempatan: '',
      statusFizikal: 'Baik',
      kategori: 'Aset Bernilai Rendah',
    };
    setFormData({
      ...formData,
      senaraiAset: [...currentList, newRow],
    });
  };

  const handleUpdateAssetRow = (index: number, field: keyof Kewpa7AssetItem, value: any) => {
    const list = [...(formData.senaraiAset || [])];
    list[index] = { ...list[index], [field]: value };
    setFormData({ ...formData, senaraiAset: list });
  };

  const handleDeleteAssetRow = (index: number) => {
    const list = formData.senaraiAset?.filter((_, i) => i !== index) || [];
    const renumbered = list.map((item, idx) => ({ ...item, bil: idx + 1 }));
    setFormData({ ...formData, senaraiAset: renumbered });
  };

  // Final Save to Edge D1
  const handleSaveToD1 = async () => {
    if (isSaving) return;

    // Fail-safe: status `kuarantin` hanya boleh disimpan selepas pentadbir mengesahkan.
    if (semakan?.status === 'kuarantin' && !semakanDisahkan) {
      alert(
        'Pengekstrakan KEW.PA-7 ini dikuarantin. Sila semak isu yang dipaparkan dan tandakan pengesahan sebelum menyimpan.'
      );
      return;
    }

    if (!formData.lokasi || !formData.kodLokasi) {
      alert('Sila pastikan Nama Lokasi dan Kod Lokasi lengkap.');
      return;
    }

    if (!selectedDeptCode) {
      alert('Sila pilih Jabatan Carta Organisasi sebelum menyimpan.');
      return;
    }

    setIsSaving(true);
    try {
      const officerList: PegawaiBertanggungjawab[] = [];
      const createdOfficers: Array<{ nama: string; credentials: IssuedCredentials | null }> = [];
      /**
       * Jawatan tercetak dalam KEW.PA-7 (cth "PENYELIA ASRAMA", "PPPT") ialah gelaran HR —
       * bukan antara 8 peranan PBAC. Ia tidak didaftarkan sebagai jawatan sistem: pegawai
       * didaftarkan tanpa jawatan, kemudian lantikan **Penyelia Lokasi** bagi lokasi ini
       * (dibuat oleh `syncCustodians` semasa simpan yang sama) memberi akses penjaga lokasi.
       */
      const perananPendaftaran = '';
      // Pegawai yang baru didaftarkan dalam percubaan ini — id sebenar menggantikan `NEW:`
      // supaya cubaan semula tidak mencipta akaun pendua.
      const senaraiBaharu = [...(formData.pegawaiBertanggungjawabList || [])];

      for (let index = 0; index < senaraiBaharu.length; index += 1) {
        const officer = senaraiBaharu[index];
        if (!officer.nama) continue;
        if (!officer.id?.startsWith('NEW:')) {
          officerList.push(officer);
          continue;
        }

        // Pegawai dikesan dalam KEW.PA-7 tetapi tiada dalam direktori.
        try {
          if (canIssueAccounts) {
            // Pentadbir: daftar + jana kredensial sekali gus.
            const result = await dataApi.officers.createAccount({
              nama: officer.nama,
              dept: selectedDeptCode,
              role: perananPendaftaran,
            });
            if (result.credentials) {
              createdOfficers.push({ nama: result.officer.name, credentials: result.credentials });
            }
            ingatOfficer(result.officer);
            senaraiBaharu[index] = {
              id: result.officer.id || result.officer.email,
              nama: result.officer.name,
              jawatan: result.officer.role,
              emel: result.officer.email,
              tel: result.officer.phone,
            };
          } else {
            // PPAJ/PPAU & KJ/KU: daftar ke direktori sahaja (akaun dijana pentadbir kemudian).
            const created = await dataApi.officers.createDirectoryOfficer({
              nama: officer.nama,
              dept: selectedDeptCode,
              role: perananPendaftaran,
            });
            createdOfficers.push({ nama: created.name, credentials: null });
            ingatOfficer(created);
            senaraiBaharu[index] = {
              id: created.id || created.email,
              nama: created.name,
              jawatan: created.role,
              emel: created.email,
              tel: created.phone,
            };
          }
        } catch (error) {
          // Pegawai sudah didaftarkan (cth. percubaan simpan sebelum ini berjaya separa) —
          // guna rekod sedia ada, jangan gagalkan seluruh simpanan.
          const pegawaiSediaAda = await cariPegawaiMengikutNama(officer.nama);
          if (!pegawaiSediaAda) throw error;
          senaraiBaharu[index] = {
            id: pegawaiSediaAda.id || pegawaiSediaAda.email,
            nama: pegawaiSediaAda.name,
            jawatan: pegawaiSediaAda.role,
            emel: pegawaiSediaAda.email,
            tel: pegawaiSediaAda.phone,
          };
        }

        officerList.push(senaraiBaharu[index]);
      }

      // Simpan id sebenar dalam borang supaya cubaan semula tidak mendaftar semula.
      setFormData((semasa) => ({
        ...semasa,
        pegawaiBertanggungjawabList: senaraiBaharu,
      }));

      const primaryOfficer = officerList[0];
      const selectedDepartment = departments.find((dept) => dept.id === selectedDeptCode);
      const primaryOfficerName = officerList
        .map((officer) => officer.nama)
        .filter(Boolean)
        .join(', ');

      const recordId = initialRecord?.id || `KW7-${Date.now().toString().slice(-6)}`;
      const newRecord: Kewpa7Record = {
        id: recordId,
        kodLokasi: formData.kodLokasi,
        lokasi: formData.lokasi,
        bahagian: formData.bahagian || selectedDepartment?.name || '',
        pegawaiBertanggungjawabList: officerList,
        senaraiAset: (formData.senaraiAset as Kewpa7AssetItem[]) || [],
        tarikhMuatNaik: initialRecord?.tarikhMuatNaik || new Date().toISOString().slice(0, 10),
        tarikhKemaskini: new Date().toISOString().slice(0, 10),
        uploadedByEmail: currentUser?.email || 'penyelaras@poliku.edu.my',
        statusD1: 'Tersimpan D1',
        versi: (initialRecord?.versi || 1) + (initialRecord ? 1 : 0),
        r2Key: r2Key || undefined,
      };

      // Auto-generate or update location object
      const kodSegments = parseKodLokasi(formData.kodLokasi);
      const newLocation: LocationInfo = {
        id: `LOK-${Date.now().toString().slice(-4)}`,
        kodRuang: formData.kodLokasi,
        nama: formData.lokasi,
        jabatan: selectedDeptCode,
        kategoriRuang: deriveKategoriRuang(
          formData.lokasi,
          jenisKodLokasi(formData.kodLokasi || '')
        ) as LocationInfo['kategoriRuang'],
        bangunan: kodSegments.bangunan,
        aras: kodSegments.aras,
        penjaga: primaryOfficerName,
        penjagaJawatan: primaryOfficer?.jawatan || '',
        penjagaEmel: primaryOfficer?.emel || currentUser?.email || '',
        penjagaTel: primaryOfficer?.tel || '',
        pegawaiBertanggungjawabList: officerList,
        // Bilangan aset diambil daripada senarai aset KEW.PA-7 yang disimpan.
        anggaranAset: newRecord.senaraiAset.length,
        statusPemeriksaan: 'Belum Mula',
        kewpa7TerkiniId: recordId,
        tarikhKemaskiniKewpa7: new Date().toLocaleDateString('en-GB'),
      };

      const ringkasan = await onSaveKewpa7Record(newRecord, newLocation);
      const statusBaru: Record<number, StatusGiliran> = { ...statusGiliran, [queueIndex]: 'berjaya' };
      setStatusGiliran(statusBaru);
      setRingkasanGiliran((semasa) => ({ ...semasa, [queueIndex]: ringkasan }));
      setRalatGiliran((semasa) => {
        if (!(queueIndex in semasa)) return semasa;
        const salinan = { ...semasa };
        delete salinan[queueIndex];
        return salinan;
      });

      // Kredensial hanya dipaparkan sekali — tahan modal terbuka sehingga pentadbir mengesahkan.
      if (createdOfficers.length) {
        setIssuedOfficers(createdOfficers);
      } else {
        finishOrNext(statusBaru);
      }
    } catch (error) {
      const mesej = (error as Error).message || 'Ralat tidak diketahui.';
      setStatusGiliran((semasa) => ({ ...semasa, [queueIndex]: 'gagal' }));
      setRalatGiliran((semasa) => ({ ...semasa, [queueIndex]: mesej }));
      // Data borang TIDAK dibuang: modal kekal terbuka supaya pentadbir boleh betulkan
      // dan tekan Simpan semula tanpa memuat naik semula KEW.PA-7.
      alert(
        `Gagal mendaftar lokasi "${formData.lokasi}" (${formData.kodLokasi}): ${mesej}\n\nSemua maklumat dalam borang ini masih ada — tekan "Simpan" sekali lagi untuk mencuba semula.`
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-bold shadow-xs">
              <Sparkles className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base sm:text-lg">
                  {initialRecord ? 'Kemaskini Borang KEW.PA-7 (Edge D1)' : 'Muat Naik & Ekstrak Borang KEW.PA-7'}
                </h3>
                {queue.length > 1 && (
                  <span className="text-[10px] bg-indigo-300 text-slate-950 font-extrabold px-2 py-0.5 rounded font-mono">
                    Lokasi {queueIndex + 1} / {queue.length}
                  </span>
                )}
                <span className="text-[10px] bg-emerald-400 text-slate-950 font-extrabold px-2 py-0.5 rounded font-mono">
                  Ekstrak Auto AI & D1
                </span>
              </div>
              <p className="text-xs text-slate-300">
                PPAJ / PPAU menguruskan senarai Pegawai Bertanggungjawab dan senarai Aset KEW.PA-7 terkini.
              </p>
            </div>
          </div>

          <button
            onClick={tutupModal}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content according to steps */}
        <div className="p-6 overflow-y-auto flex-1 text-xs space-y-5">
          
          {step === 'upload' && (
            <Kewpa7UploadStep
              dragActive={dragActive}
              onDragActive={setDragActive}
              onProcessFile={handleProcessFile}
              failGagal={failGagal}
              failNama={failTerakhirRef.current?.name ?? null}
              onRetryFail={() => {
                const fail = failTerakhirRef.current;
                if (fail) void handleProcessFile(fail);
              }}
              onDiscardFail={() => {
                failTerakhirRef.current = null;
                setFailGagal('');
              }}
              onManualMode={handleStartManualMode}
            />
          )}

          {/* STEP 2: Extraction Loading Indicator */}
          {step === 'extracting' && (
            <div className="py-12 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center mx-auto shadow-md animate-pulse">
                <RefreshCw className="w-8 h-8 text-slate-950 animate-spin" />
              </div>

              <div className="space-y-1">
                <h4 className="font-bold text-slate-900 text-base">
                  Model AI Sedang Mengekstrak Data Borang KEW.PA-7...
                </h4>
                <p className="text-xs text-slate-500 font-mono">
                  Menganalisis Bahagian, Kod Lokasi, Pegawai Bertanggungjawab, dan No. Siri Aset ({extractProgress}%)
                </p>
              </div>

              <div className="max-w-md mx-auto h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                <div 
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${extractProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* STEP 3: Prefilled Data & Inline Edit Form */}
          {step === 'review' && (
            <div className="space-y-5">
              
              <Kewpa7QueuePanel
                queue={queue}
                queueIndex={queueIndex}
                statusSemasa={statusSemasa}
                ralatGiliran={ralatGiliran}
                ringkasanGiliran={ringkasanGiliran}
                kiraanGiliran={kiraanGiliran}
                onOpen={handleBukaGiliran}
                onDownloadFailures={muatTurunSenaraiGagal}
              />

              {/* Alert Status */}
              <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl text-emerald-900 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    <strong>Pengekstrakkan KEW.PA-7 Terkini!</strong> PPAJ/PPAU boleh menyunting senarai Pegawai Bertanggungjawab dan senarai Aset. Perubahan akan dikemaskini secara automatik pada lokasi D1.
                  </span>
                </div>
              </div>

              <Kewpa7ReviewNotices
                semakan={semakan}
                semakanDisahkan={semakanDisahkan}
                onSemakanDisahkan={setSemakanDisahkan}
                matchedLocation={matchedLocation}
                extractDiagnostic={extractDiagnostic}
                asetDiabaikan={asetDiabaikan}
              />

              <Kewpa7LocationFields
                departments={departments}
                selectedDeptCode={selectedDeptCode}
                onDeptChange={setSelectedDeptCode}
                bahagian={formData.bahagian || ''}
                lokasi={formData.lokasi || ''}
                kodLokasi={formData.kodLokasi || ''}
                onFieldChange={(field, value) => setFormData({ ...formData, [field]: value })}
              >
                <Kewpa7OfficerPanel
                  officers={formData.pegawaiBertanggungjawabList ?? []}
                  groups={officerGroups}
                  penyedia={penyediaKewpa7}
                  pendingNewCount={pendingNewOfficers.length}
                  canIssueAccounts={canIssueAccounts}
                  semuaPegawai={semuaPegawai}
                  pegawaiBaharu={pegawaiBaharu}
                  adaLantikanPLatauPMT={adaLantikanPLatauPMT}
                  onAdd={handleAddOfficer}
                  onUpdate={handleUpdateOfficer}
                  onSelect={handleSelectOfficer}
                  onDelete={handleDeleteOfficer}
                />
              </Kewpa7LocationFields>

              <Kewpa7AssetTable
                assets={formData.senaraiAset ?? []}
                onAdd={handleAddAssetRow}
                onUpdate={handleUpdateAssetRow}
                onDelete={handleDeleteAssetRow}
              />

            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between border-t border-slate-800 shrink-0">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 font-mono">
            <Database className="w-3.5 h-3.5 text-emerald-400" />
            <span>Penyimpanan Automatik Pangkalan Data Cloudflare D1</span>
          </div>

          <div className="flex items-center gap-2">
            {step === 'review' && queue.length > 1 && (
              <button
                type="button"
                onClick={handleLangkau}
                disabled={isSaving}
                title="Langkau lokasi ini dan teruskan ke lokasi seterusnya — lokasi ini kekal dalam senarai untuk dicuba semula"
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold transition disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Langkau &amp; Teruskan
              </button>
            )}

            {step === 'review' && (
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="px-4 py-2 rounded-xl text-slate-300 hover:bg-slate-800 text-xs font-semibold transition"
              >
                Muat Naik Fail Lain
              </button>
            )}

            <button
              type="button"
              onClick={tutupModal}
              className="px-4 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs font-semibold transition"
            >
              Batal
            </button>

            {step === 'review' && (
              <button
                type="button"
                onClick={handleSaveToD1}
                disabled={isSaving || (semakan?.status === 'kuarantin' && !semakanDisahkan)}
                title={
                  matchedLocation
                    ? `Lokasi ${matchedLocation.kodRuang} sudah wujud — tetapan aset & penyelia akan diselaraskan mengikut perbezaan (bukan ditimpa bulat-bulat).`
                    : 'Kod lokasi belum wujud — lokasi baharu akan didaftarkan bersama aset dan penyelia daripada KEW.PA-7.'
                }
                className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Database className="w-4 h-4 text-slate-950" />
                <span>
                  {isSaving
                    ? 'Menyimpan...'
                    : matchedLocation
                      ? 'Kemaskini'
                      : 'Simpan'}
                </span>
              </button>
            )}
          </div>
        </div>

      </div>

      {issuedOfficers && (
        <Kewpa7CredentialsDialog
          officers={issuedOfficers}
          onClose={() => {
            setIssuedOfficers(null);
            finishOrNext();
          }}
        />
      )}
    </div>
  );
}
