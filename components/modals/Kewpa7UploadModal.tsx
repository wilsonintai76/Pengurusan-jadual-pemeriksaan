import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Upload, Sparkles, CheckCircle2, AlertCircle, AlertTriangle, ShieldAlert, X, Plus, Trash2, Edit3, Database, Building, UserCheck, Layers, RefreshCw, Users, Download } from 'lucide-react';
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
   * ruang — dipaparkan sebagai rujukan sahaja supaya pengguna tidak perlu memadamnya.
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
  const [matchedLocation, setMatchedLocation] = useState<{
    id: string;
    kodRuang: string;
    nama: string;
    /** Kod jabatan sedia ada — mengekalkan pemilik ruang semasa muat naik semula KEW.PA-7. */
    jabatan?: string;
  } | null>(null);
  const [r2Key, setR2Key] = useState<string>('');
  const [queue, setQueue] = useState<
    Array<{
      data: any;
      matched: { id: string; kodRuang: string; nama: string; jabatan?: string } | null;
      semakan: { status: Kewpa7StatusSemakan; isu: Kewpa7Isu[] } | null;
    }>
  >([]);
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
  // Hanya peranan penjaga ruang (Penyelia Lokasi / Ketua Jabatan) layak mengesahkan KEW.PA-7;
  // pegawai yang baru didaftarkan oleh modal ini sentiasa disenaraikan.
  const officerGroups = useMemo(() => {
    const baruSesi = new Set(pegawaiBaharu.map((officer) => officer.name.trim().toLowerCase()));
    const layak = semuaPegawai.filter(
      (officer) =>
        bolehJadiPenjagaRuang(officer) || baruSesi.has(officer.name.trim().toLowerCase())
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
  }, [departments, semuaPegawai, pegawaiBaharu]);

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

      // (b) Disahkan oleh = Penyelia Lokasi (penjaga ruang); (a) Disediakan oleh = KJ/KU.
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
    setStep('review');
  };

  // Process File Upload via API
  const applyEntry = (
    d: any,
    matched: { id: string; kodRuang: string; nama: string; jabatan?: string } | null
  ) => {
    const pegawaiKewpa7 = mapExtractedOfficers(d.pegawaiBertanggungjawabList);
    // Penjaga ruang = blok (b) Disahkan oleh (Penyelia Lokasi). Penyedia (a) dipaparkan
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
    // Ruang sedia ada: kekalkan jabatan pemiliknya supaya muat naik semula KEW.PA-7
    // tidak memindahkan ruang ke jabatan lalai secara tidak sengaja.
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
    setStep('review');
  };

  const statusSemasa = (index: number): StatusGiliran => statusGiliran[index] ?? 'menunggu';
  const kiraanGiliran = kiraGiliran(statusGiliran, queue.length);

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
        }> =
          Array.isArray(payload.lokasiList) && payload.lokasiList.length > 1
            ? payload.lokasiList.map((item: any) => ({
                data: item.data,
                matched: item.matchedLocation ?? null,
                semakan: semakanDaripada(item),
              }))
            : [
                {
                  data: payload.data,
                  matched: payload.matchedLocation ?? null,
                  semakan: semakanDaripada(payload),
                },
              ];

        setQueue(entries);
        setQueueIndex(0);
        setStatusGiliran(Object.fromEntries(entries.map((_, index) => [index, 'menunggu'])));
        setRalatGiliran({});
        applyEntry(entries[0].data, entries[0].matched);
        setDiagnosticFrom(payload);
        terapkanSemakan(entries[0].semakan);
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
       * didaftarkan tanpa jawatan, kemudian lantikan **Penyelia Lokasi** bagi ruang ini
       * (dibuat oleh `syncCustodians` semasa simpan yang sama) memberi akses penjaga ruang.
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
          
          {/* STEP 1: Upload File or Manual Mode Choice */}
          {step === 'upload' && (
            <div className="space-y-5">
              
              {/* Registration Mode Guidance */}
              <div className="bg-slate-900 text-white p-4 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-sm text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span>Pilih Kaedah Pendaftaran Lokasi Baru</span>
                  </h4>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Gunakan Auto-Ekstrak AI dari Borang KEW.PA-7 (pdf/imej) atau masukkan butiran lokasi secara manual.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleStartManualMode}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-semibold text-xs transition shrink-0 flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Pendaftaran Manual (Tanpa PDF)</span>
                </button>
              </div>

              <div 
                onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (e.dataTransfer.files?.[0]) {
                    handleProcessFile(e.dataTransfer.files[0]);
                  }
                }}
                className={`border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center transition flex flex-col items-center justify-center gap-3 ${
                  dragActive ? 'border-amber-400 bg-amber-50/50' : 'border-slate-300 bg-slate-50 hover:bg-slate-100/80'
                }`}
              >
                <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center shadow-xs">
                  <Upload className="w-8 h-8 text-amber-700" />
                </div>

                <div className="space-y-1">
                  <h4 className="font-bold text-slate-900 text-sm sm:text-base">
                    Pilih atau Hentakkan Fail Borang KEW.PA-7 (PDF / Gambar)
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Sistem akan mengekstrak Bahagian, Lokasi, Kod Lokasi, Senarai Pegawai Bertanggungjawab, dan Senarai Aset secara automatik.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
                  <label className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer shadow-xs transition flex items-center gap-2">
                    <FileText className="w-4 h-4 text-amber-400" />
                    <span>Muat Naik Fail KEW.PA-7 PDF</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleProcessFile(e.target.files[0]);
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleStartManualMode}
                    className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs border border-slate-300 transition flex items-center gap-2"
                  >
                    <Edit3 className="w-4 h-4 text-slate-600" />
                    <span>Daftar Manual Sahaja</span>
                  </button>
                </div>
              </div>

              {failGagal && failTerakhirRef.current && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                  <div className="flex items-start gap-2 text-[11px] font-semibold text-rose-800">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div>
                      <p>Muat naik terakhir gagal: {failGagal}</p>
                      <p className="mt-1 font-normal text-rose-700">
                        Fail <span className="font-mono">{failTerakhirRef.current.name}</span> masih
                        disimpan dalam borang ini — anda boleh cuba hantar semula tanpa memilih fail lagi.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const fail = failTerakhirRef.current;
                        if (fail) void handleProcessFile(fail);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Cuba Lagi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        failTerakhirRef.current = null;
                        setFailGagal('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Buang fail</span>
                    </button>
                  </div>
                </div>
              )}

            </div>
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
              
              {/* Status pendaftaran setiap lokasi (PDF berbilang lokasi / selepas kegagalan) */}
              {queue.length > 1 && (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 border-b border-slate-200">
                    <span className="font-bold text-slate-800">
                      Status pendaftaran lokasi ({kiraanGiliran.berjaya}/{queue.length} tersimpan)
                    </span>
                    {kiraanGiliran.gagal > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        <AlertTriangle className="w-3 h-3" />
                        {kiraanGiliran.gagal} lokasi gagal di daftar
                      </span>
                    )}
                    {kiraanGiliran.berjaya < queue.length && (
                      <button
                        type="button"
                        onClick={muatTurunSenaraiGagal}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100"
                        title="Senarai lokasi yang belum didaftar — untuk semakan KEW.PA-7 & muat naik berasingan"
                      >
                        <Download className="w-3 h-3" />
                        Senarai belum selesai (CSV)
                      </button>
                    )}
                  </div>
                  <ul className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
                    {queue.map((item, index) => {
                      const status = statusSemasa(index);
                      const kod = item.data?.kodLokasi || '(kod tidak dikesan)';
                      const nama = item.data?.lokasi || '';
                      const ralat = ralatGiliran[index];
                      const bolehKembali = index !== queueIndex && status !== 'menunggu';
                      return (
                        <li key={`giliran-${index}`}>
                          <div
                            className={`flex items-start gap-2 px-3 py-1.5 ${
                              index === queueIndex ? 'bg-amber-50/70 font-semibold' : ''
                            } ${bolehKembali ? 'hover:bg-slate-50' : ''}`}
                          >
                            <span className="font-mono text-[10px] text-slate-400 w-4 shrink-0 pt-0.5">
                              {index + 1}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-mono text-[11px] text-slate-800">{kod}</span>
                              {nama && <span className="block truncate text-[10px] text-slate-500">{nama}</span>}
                              {(status === 'gagal' || status === 'dilangkau') && (
                                <span className="block text-[10px] text-slate-500">
                                  {item.data?.bahagian ? `${item.data.bahagian} • ` : ''}
                                  {(item.data?.senaraiAset ?? []).length} aset
                                </span>
                              )}
                              {ralat && (
                                <span className="mt-0.5 block text-[10px] text-rose-700">Sebab: {ralat}</span>
                              )}
                              {status === 'berjaya' && ringkasanGiliran[index] && (
                                <span className="mt-0.5 block text-[10px] text-slate-500">
                                  {ringkasanGiliran[index].mesej}
                                </span>
                              )}
                            </span>
                            {status === 'berjaya' ? (
                              <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" /> Tersimpan
                              </span>
                            ) : status === 'gagal' ? (
                              <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800 border border-rose-300">
                                <AlertTriangle className="w-3 h-3" /> Gagal
                              </span>
                            ) : status === 'dilangkau' ? (
                              <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 border border-amber-300">
                                Dilangkau
                              </span>
                            ) : (
                              <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                {index === queueIndex ? 'Sedang diproses' : 'Menunggu'}
                              </span>
                            )}
                            {bolehKembali && (
                              <button
                                type="button"
                                onClick={() => {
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
                                }}
                                className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                                title="Kembali ke lokasi ini untuk dicuba semula"
                              >
                                Buka
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* Ringkasan: semua lokasi diproses tetapi ada yang gagal/dilangkau */}
              {queue.length > 1 &&
                kiraanGiliran.menunggu === 0 &&
                kiraanGiliran.gagal + kiraanGiliran.dilangkau > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 space-y-1">
                    <p className="font-bold">
                      Semua lokasi telah diproses — {kiraanGiliran.berjaya}/{queue.length} tersimpan.
                    </p>
                    <p className="text-[11px]">
                      {kiraanGiliran.gagal + kiraanGiliran.dilangkau} lokasi masih gagal atau dilangkau. Tekan{' '}
                      <strong>Buka</strong> pada senarai di atas untuk kembali dan cuba semula, atau tutup untuk
                      memuat naik semula KEW.PA-7 bagi lokasi tersebut kemudian.
                    </p>
                  </div>
                )}

              {/* Alert Status */}
              <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl text-emerald-900 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    <strong>Pengekstrakkan KEW.PA-7 Terkini!</strong> PPAJ/PPAU boleh menyunting senarai Pegawai Bertanggungjawab dan senarai Aset. Perubahan akan dikemaskini secara automatik pada lokasi D1.
                  </span>
                </div>
              </div>

              {semakan && semakan.status !== 'yakin' && (
                <div
                  className={`p-3.5 rounded-xl text-xs space-y-2 border ${
                    semakan.status === 'kuarantin'
                      ? 'bg-rose-50 border-rose-300 text-rose-950'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {semakan.status === 'kuarantin' ? (
                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <div className="font-bold">
                        {semakan.status === 'kuarantin'
                          ? 'Pengekstrakan tidak boleh dipercayai — semak sebelum simpan'
                          : `Semakan automatik: ${semakan.isu.length} perkara perlu disemak`}
                      </div>
                      <div className="text-[11px]">
                        {semakan.status === 'kuarantin'
                          ? 'Kod lokasi atau senarai aset tidak lengkap. Betulkan medan di bawah; data tidak akan disimpan sehingga anda mengesahkannya.'
                          : 'Data boleh disimpan, tetapi semak medan berikut supaya maklumat KEW.PA-7 tepat.'}
                      </div>
                    </div>
                  </div>

                  <ul className="space-y-1 pl-6 list-disc text-[11px]">
                    {semakan.isu.slice(0, 8).map((isu, indeks) => (
                      <li key={`${isu.kod}-${indeks}`}>
                        <span className="font-mono text-[10px] opacity-70">{isu.medan}</span> — {isu.mesej}
                      </li>
                    ))}
                    {semakan.isu.length > 8 && (
                      <li className="list-none font-semibold">
                        …dan {semakan.isu.length - 8} perkara lagi (lihat laporan pengekstrakan).
                      </li>
                    )}
                  </ul>

                  {semakan.status === 'kuarantin' && (
                    <label className="flex items-start gap-2 bg-white/70 border border-rose-200 rounded-lg p-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={semakanDisahkan}
                        onChange={(event) => setSemakanDisahkan(event.target.checked)}
                        className="mt-0.5 accent-rose-600"
                      />
                      <span className="text-[11px]">
                        Saya telah menyemak medan di atas dan mahu simpan data ini juga.
                      </span>
                    </label>
                  )}
                </div>
              )}

              {matchedLocation && (
                <div className="bg-sky-50 border border-sky-300 p-3.5 rounded-xl text-sky-950 text-xs space-y-1">
                  <div className="flex items-start gap-2">
                    <RefreshCw className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Ruang ini sudah wujud:</strong> {matchedLocation.nama} ({matchedLocation.kodRuang}).
                      Menyimpan akan <strong>menyelaraskan</strong> data ruang ini dengan KEW.PA-7 baharu:
                      aset yang sama dikekalkan, aset baharu ditambah, aset yang berubah dikemas kini dan
                      aset yang tiada dalam borang dipadam — ringkasan perubahan dipaparkan selepas simpan.
                      Penyelia ruang turut diselaraskan (nama yang sama tidak didaftar semula).
                    </span>
                  </div>
                </div>
              )}

              {extractDiagnostic && (
                <div className="bg-rose-50 border border-rose-200 p-3 rounded-xl text-[11px] text-rose-900 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      Medan tidak dapat dihurai: <strong>{extractDiagnostic.missing.join(', ')}</strong>.
                      Sila isi secara manual. Jika berulang, hantar teks di bawah kepada pentadbir sistem
                      untuk penambahbaikan pengekstrak.
                    </span>
                  </div>
                  <details className="bg-white rounded-lg border border-rose-200">
                    <summary className="px-2 py-1 cursor-pointer font-semibold text-rose-800">
                      Teks PDF dikesan ({extractDiagnostic.preview.length} aksara)
                    </summary>
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words px-2 py-1 font-mono text-[10px] text-slate-700">
                      {extractDiagnostic.preview}
                    </pre>
                  </details>
                </div>
              )}

              {/* Header Meta Prefilled Form */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                    <Building className="w-4 h-4 text-slate-700" />
                    <span>Maklumat Lokasi, Kod Ruang & Jabatan Pemilik</span>
                  </h4>
                  <span className="text-[10px] text-slate-500 font-mono">1PP AM 2.4 &bull; KEW.PA-7</span>
                </div>

                <div className="bg-amber-50/70 border border-amber-200/80 p-2.5 rounded-lg text-[11px] text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Padanan Carta Organisasi:</strong> Teks Bahagian/Jabatan dalam borang fizikal KEW.PA-7 mungkin sedikit berbeza (cth: <em>JABATAN KEJURUTERAN MEKANIKAL</em> vs <em>JKM</em>). Pilih Kod Jabatan Rasmi di bawah untuk memastikan integriti matriks pemeriksaan.
                  </span>
                </div>

                <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="flex h-full flex-col">
                    <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
                      Jabatan Carta Organisasi *
                    </label>
                    <select
                      value={selectedDeptCode}
                      onChange={(e) => setSelectedDeptCode(e.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 focus:border-amber-500 focus:outline-none font-bold text-slate-900"
                    >
                      {departments.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.id} - {dept.name}
                        </option>
                      ))}
                      {!departments.length && <option value="">Memuatkan…</option>}
                    </select>
                  </div>

                  <div className="flex h-full flex-col">
                    <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
                      Bahagian (Jabatan / Unit) KEW.PA-7
                    </label>
                    <input
                      type="text"
                      value={formData.bahagian || ''}
                      onChange={(e) => setFormData({ ...formData, bahagian: e.target.value })}
                      placeholder="cth: JABATAN KEJURUTERAAN MEKANIKAL"
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 focus:border-amber-500 focus:outline-none font-medium"
                    />
                  </div>

                  <div className="flex h-full flex-col">
                    <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
                      Lokasi *
                    </label>
                    <input
                      type="text"
                      value={formData.lokasi || ''}
                      onChange={(e) => setFormData({ ...formData, lokasi: e.target.value })}
                      placeholder="cth: BENGKEL AUTOMOTIF"
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 focus:border-amber-500 focus:outline-none font-bold text-slate-900"
                    />
                  </div>

                  <div className="flex h-full flex-col">
                    <label className="mb-1 flex min-h-[2.25rem] items-end text-[11px] font-semibold leading-snug text-slate-700">
                      Kod Lokasi KEW.PA-7 *
                    </label>
                    <input
                      type="text"
                      value={formData.kodLokasi || ''}
                      onChange={(e) => setFormData({ ...formData, kodLokasi: e.target.value })}
                      placeholder="130101 / BGN / JKM1 / 01 / B09"
                      className="h-9 w-full rounded-lg border border-slate-300 bg-amber-50/50 px-3 focus:border-amber-500 focus:outline-none font-mono font-bold text-amber-900"
                    />
                  </div>
                </div>

                {/* Senarai Pegawai Bertanggungjawab (Multiple Responsible Officers) */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-amber-600" />
                      <span>Senarai Pegawai Bertanggungjawab (Pengesah KEW.PA-7)</span>
                    </label>

                    <button
                      type="button"
                      onClick={handleAddOfficer}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] transition flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3 text-amber-400" />
                      <span>Tambah Pegawai Bertanggungjawab</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Mengikut standard borang: <strong>(a) Disediakan oleh</strong> ialah{' '}
                    <strong>KJ/KU</strong> (penyedia) dan <strong>(b) Disahkan oleh</strong> ialah{' '}
                    <strong>Penyelia Lokasi</strong> (penjaga ruang). Sistem hanya menyimpan blok{' '}
                    <strong>(b)</strong> sebagai Pegawai Bertanggungjawab — penyedia dipaparkan sebagai
                    rujukan, jadi tiada nama perlu dipadam. Nama yang tiada dalam{' '}
                    <strong>Direktori Pegawai</strong> akan didaftarkan automatik.
                  </p>

                  {penyediaKewpa7.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                      <span className="font-bold">(a) Disediakan oleh (KJ/KU):</span>{' '}
                      {penyediaKewpa7
                        .map((officer) => `${officer.nama}${officer.jawatan ? ` — ${officer.jawatan}` : ''}`)
                        .join('; ')}
                      <span className="mt-0.5 block text-[10px] text-slate-500">
                        Tidak disimpan sebagai penjaga ruang dan tidak memerlukan tindakan.
                      </span>
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    {(formData.pegawaiBertanggungjawabList || []).map((officer, idx) => {
                      const matched = semuaPegawai.find((item) => item.name === officer.nama);
                      const isNew = Boolean(officer.id?.startsWith('NEW:'));
                      // Pegawai yang baru didaftarkan oleh modal ini sudah dipilih secara sedar
                      // sebagai penjaga — jangan tandakan sebagai peranan tidak berkaitan.
                      const baruDalamSesi = pegawaiBaharu.some((item) => item.name === officer.nama);
                      // Pegawai luar direktori (baharu) dibenarkan; hanya pegawai sedia ada
                      // disemak peranannya (Penyelia Lokasi / Ketua Jabatan sahaja).
                      const perananTidakLayak = Boolean(
                        matched && !baruDalamSesi && !bolehJadiPenjagaRuang(matched)
                      );
                      const selectValue = matched
                        ? matched.id || matched.email
                        : isNew
                          ? officer.id!
                          : officer.nama
                            ? '__MANUAL__'
                            : '';

                      return (
                        <div key={officer.id || idx} className="space-y-1">
                        <div
                          className={`flex items-center gap-2 p-2 rounded-lg border ${
                            perananTidakLayak
                              ? 'bg-rose-50/60 border-rose-300'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>

                          <select
                            value={selectValue}
                            onChange={(e) => handleSelectOfficer(idx, e.target.value)}
                            className="flex-1 px-2.5 py-1 text-xs border border-slate-200 rounded focus:border-amber-500 focus:outline-none font-semibold text-slate-800 bg-white"
                          >
                            <option value="">— Pilih Pegawai (boleh kosong) —</option>
                            {officerGroups.map((group) => (
                              <optgroup key={group.id} label={group.label}>
                                {group.people.map((person) => {
                                  const alreadyUsed = (formData.pegawaiBertanggungjawabList || []).some(
                                    (item, itemIdx) => itemIdx !== idx && item.nama === person.name
                                  );
                                  return (
                                    <option
                                      key={person.id || person.email}
                                      value={person.id || person.email}
                                      disabled={alreadyUsed}
                                    >
                                      {person.name}
                                      {perananPenjagaRuang(person)
                                        ? ` — ${perananPenjagaRuang(person)}` : person.role
                                          ? ` — ${person.role}` : ''}
                                      {alreadyUsed ? ' (sudah dipilih)' : ''}
                                    </option>
                                  );
                                })}
                              </optgroup>
                            ))}
                            {isNew && (
                              <optgroup label="Baharu daripada KEW.PA-7">
                                <option value={officer.id}>
                                  {officer.nama} — akan didaftarkan sebagai pengguna
                                </option>
                              </optgroup>
                            )}
                            {officer.nama && !matched && !isNew && (
                              <option value="__MANUAL__">{officer.nama} (luar direktori)</option>
                            )}
                            {perananTidakLayak && matched && (
                              <optgroup label="Peranan tidak berkaitan — padam baris ini">
                                <option value={matched.id || matched.email}>
                                  {matched.name}
                                  {matched.role ? ` — ${matched.role}` : ''}
                                </option>
                              </optgroup>
                            )}
                          </select>

                          <input
                            type="text"
                            value={officer.jawatan || ''}
                            onChange={(e) => handleUpdateOfficer(idx, 'jawatan', e.target.value)}
                            placeholder="Jawatan (cth: PPPT / Pegawai Bengkel)"
                            className="w-48 px-2.5 py-1 text-xs border border-slate-200 rounded focus:border-amber-500 focus:outline-none font-mono text-slate-600"
                          />

                          <button
                            type="button"
                            onClick={() => handleDeleteOfficer(idx)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            title="Padam pegawai ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {perananTidakLayak && matched && (
                          <p className="flex items-start gap-1.5 pl-1 text-[10px] font-semibold text-rose-700">
                            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                            <span>
                              {matched.name} memegang {matched.role || 'peranan lain'} — hanya{' '}
                              <strong>Penyelia Lokasi (PL)</strong> atau <strong>Ketua Jabatan / Unit (KJ/KU)</strong>{' '}
                              boleh menjadi Pegawai Bertanggungjawab. Padam baris ini atau pilih pegawai lain.
                            </span>
                          </p>
                        )}
                        </div>
                      );
                    })}

                    {pendingNewOfficers.length > 0 && (
                      <div className="flex items-start gap-2 p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>{pendingNewOfficers.length} pegawai baharu</strong> dikesan dalam KEW.PA-7 tetapi
                          tiada dalam Direktori Pegawai. Mereka akan <strong>didaftarkan automatik</strong> ke
                          direktori apabila anda menyimpan
                          {canIssueAccounts
                            ? ' (nama pengguna & kata laluan sementara dijana).'
                            : '. Akaun log masuk akan dijana oleh Pentadbir Sistem.'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* Extracted Asset Table (Editable) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                    <Layers className="w-4 h-4 text-amber-600" />
                    <span>Senarai Aset KEW.PA-7 ({formData.senaraiAset?.length || 0} Item)</span>
                  </h4>

                  <button
                    type="button"
                    onClick={handleAddAssetRow}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] transition flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Tambah Baris Aset</span>
                  </button>
                </div>

                <div className="border border-slate-200 rounded-none shadow-2xs overflow-hidden">
                  <div className="overflow-x-auto max-h-[320px]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white font-mono uppercase tracking-wider text-[11px] sticky top-0 z-10">
                          <th className="py-2.5 px-3 w-10 text-center border-b border-slate-800">Bil</th>
                          <th className="py-2.5 px-3 min-w-[160px] border-b border-slate-800">No. Siri Pendaftaran</th>
                          <th className="py-2.5 px-3 min-w-[280px] border-b border-slate-800">Keterangan Aset</th>
                          <th className="py-2.5 px-3 min-w-[110px] border-b border-slate-800">Status Fizikal</th>
                          <th className="py-2.5 px-2 w-12 text-center border-b border-slate-800">Padam</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {formData.senaraiAset?.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-400">
                              Tiada aset diekstrak. Sila klik &ldquo;Tambah Baris Aset&rdquo;.
                            </td>
                          </tr>
                        ) : (
                          formData.senaraiAset?.map((item, idx) => (
                            <tr key={item.id || idx} className="hover:bg-slate-50 transition">
                              <td className="py-2 px-3 text-center text-slate-400 font-mono text-xs">
                                {idx + 1}
                              </td>

                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={item.noSiriPendaftaran}
                                  onChange={(e) => handleUpdateAssetRow(idx, 'noSiriPendaftaran', e.target.value)}
                                  className="w-full px-2 py-1 text-xs border border-slate-200 rounded font-mono font-bold text-slate-900 focus:border-amber-500 focus:outline-none bg-slate-50/50"
                                />
                              </td>

                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={item.keteranganAset}
                                  onChange={(e) => handleUpdateAssetRow(idx, 'keteranganAset', e.target.value)}
                                  className="w-full px-2 py-1 text-xs border border-slate-200 rounded text-slate-800 focus:border-amber-500 focus:outline-none"
                                />
                              </td>

                              <td className="py-2 px-3">
                                <select
                                  value={item.statusFizikal || 'Baik'}
                                  onChange={(e) => handleUpdateAssetRow(idx, 'statusFizikal', e.target.value)}
                                  className="w-full px-2 py-1 text-xs border border-slate-200 rounded font-semibold focus:border-amber-500 focus:outline-none"
                                >
                                  <option value="Baik">Baik</option>
                                  <option value="Rosak">Rosak</option>
                                  <option value="Usang">Usang</option>
                                  <option value="Hilang">Hilang</option>
                                </select>
                              </td>

                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAssetRow(idx)}
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                                  title="Padam baris"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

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
                    ? `Ruang ${matchedLocation.kodRuang} sudah wujud — tetapan aset & penyelia akan diselaraskan mengikut perbezaan (bukan ditimpa bulat-bulat).`
                    : 'Kod ruang belum wujud — ruang baharu akan didaftarkan bersama aset dan penyelia daripada KEW.PA-7.'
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

      {/* Kredensial pegawai baharu — dipaparkan sekali sahaja */}
      {issuedOfficers && (
        <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-emerald-600 text-white p-4 flex items-center gap-2">
              <UserCheck className="w-5 h-5" />
              <div>
                <h3 className="font-bold text-sm">Pegawai berjaya didaftarkan</h3>
                <p className="text-[11px] text-emerald-100">
                  KEW.PA-7 disimpan dan pegawai dilantik sebagai Penyelia Lokasi ruang ini.
                </p>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Kata laluan sementara dipaparkan <strong>sekali sahaja</strong>. Serahkan kepada pegawai;
                  mereka wajib menukarnya semasa log masuk pertama.
                </span>
              </div>

              {issuedOfficers.map((item, index) => (
                <div key={index} className="border border-slate-200 rounded-xl p-3 space-y-1.5">
                  <div className="font-bold text-sm text-slate-900">{item.nama}</div>
                  {item.credentials ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs font-mono">
                        <span className="text-slate-500">Nama pengguna</span>
                        <span className="font-bold text-slate-900 select-all">{item.credentials.username}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs font-mono">
                        <span className="text-slate-500">Kata laluan sementara</span>
                        <span className="font-bold text-emerald-700 select-all">
                          {item.credentials.temporaryPassword}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="text-[11px] text-slate-600">
                      Didaftarkan dalam direktori. Akaun log masuk akan dijana oleh{' '}
                      <strong>Pentadbir Sistem</strong> melalui Direktori Pegawai.
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setIssuedOfficers(null);
                  finishOrNext();
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
