import React, { useState, useMemo } from 'react';
import { MapPin, Search, Plus, Download, Building, CheckCircle2, AlertCircle, X, Table as TableIcon, Map as MapIcon } from 'lucide-react';
import { LocationInfo, PegawaiBertanggungjawab, RoleAssignment, UserSession } from '@/lib/types';
import { useBuildings, useDepartments, useOfficers } from '@/lib/useReferenceData';
import { deriveManageScope, canManageLocation } from '@/lib/manageScope';
import { deriveKategoriRuang, jenisKodLokasi, parseKodLokasi } from '@/lib/kodLokasi';
import { adaPenyeliaLokasi, padanPenapisPenyelia, type PenapisPenyelia } from '@/lib/penjagaLokasi';
import { STATUS_LOKASI, statusLokasi, type StatusLokasi } from '@/lib/statusLokasi';
import { assetCsvFileName, buildAssetCsv, downloadCsv } from '@/lib/assetCsv';
import { dataApi } from '@/lib/dataApi';
import type { AssetPayload } from '@/lib/dataApi';
import { KEWPA7_EXTRACT_URL } from '@/lib/apiConfig';
import { authHeaders } from '@/lib/authClient';
import DirektoriLokasiMapView from './DirektoriLokasiMapView';
import DirektoriBangunanMapView from './DirektoriBangunanMapView';
import LokasiFormModal from './direktori/LokasiFormModal';
import DirektoriLokasiTable from './direktori/DirektoriLokasiTable';
import DirektoriLokasiKpi from './direktori/DirektoriLokasiKpi';

/**
 * Nilai penapis status khas: lokasi yang belum mempunyai jadual pemeriksaan.
 * Ini keadaan **perancangan** (diterbitkan daripada ketiadaan `jadualId`), bukan status
 * pemeriksaan tersimpan — `inspection_statuses` kekal Belum Mula / Sedang / Selesai.
 */
const TANPA_JADUAL: StatusLokasi = 'Belum Daftar';

/** Empat keadaan "Status Pemeriksaan" mengikut urutan paparan. */
const PILIHAN_STATUS: StatusLokasi[] = [...STATUS_LOKASI];

function labelStatusPenapis(nilai: string): string {
  return nilai;
}

interface DirektoriLokasiSectionProps {
  locations: LocationInfo[];
  currentUser: UserSession | null;
  myAssignments?: RoleAssignment[];
  onAddLocation: (newLocation: LocationInfo, assets?: AssetPayload[]) => void;
  onUpdateLocation: (updatedLocation: LocationInfo, assets?: AssetPayload[]) => void;
  onDeleteLocation: (id: string) => void;
  onNavigateToSchedule?: (jadualId?: string) => void;
  onOpenKewpa7Modal?: () => void;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
  initialDeptFilter?: string;
  /** Muat semula data D1 — dipanggil selepas pin bangunan disimpan/dipadam. */
  onRefresh?: () => void | Promise<void>;
}

export default function DirektoriLokasiSection({
  locations,
  currentUser,
  myAssignments = [],
  onAddLocation,
  onUpdateLocation,
  onDeleteLocation,
  onNavigateToSchedule,
  onOpenKewpa7Modal,
  onShowToast,
  initialDeptFilter = '',
  onRefresh,
}: DirektoriLokasiSectionProps) {
  const departments = useDepartments();
  const officers = useOfficers();
  const allBuildings = useBuildings();
  // Luar Bangunan (KAW) ialah bangunan pseudo dalaman — jangan tawarkan dalam
  // datalist Bangunan/Blok borang lokasi.
  const registeredBuildings = useMemo(
    () => allBuildings.filter((building) => (building.kod || '').trim().toUpperCase() !== 'KAW'),
    [allBuildings]
  );
  const manageScope = useMemo(() => deriveManageScope(myAssignments), [myAssignments]);
  // Skop jabatan (bukan semestinya jabatan sendiri) membenarkan pendaftaran lokasi baharu;
  // jabatan sasaran tetap disemak oleh Worker.
  const canRegisterLocation = manageScope.isAdmin || manageScope.departmentIds.length > 0;
  const canEditLocation = (loc: LocationInfo) => canManageLocation(manageScope, loc);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState(initialDeptFilter);
  /** Jenis kod KEW.PA-7: '' (semua) | 'BGN' | 'KAW'. */
  const [selectedJenis, setSelectedJenis] = useState<'' | 'BGN' | 'KAW'>('');
  const [selectedBangunan, setSelectedBangunan] = useState('');
  const [selectedAras, setSelectedAras] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');  /** Liputan penyelia: '' (semua) | 'ADA' | 'TIADA'. */
  const [penapisPenyelia, setPenapisPenyelia] = useState<PenapisPenyelia>('');
  const [viewMode, setViewMode] = useState<'list' | 'map' | 'bangunan'>('list');
  const [highlightMapLocationId, setHighlightMapLocationId] = useState<string | undefined>(undefined);

  // Modal states
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [editingLocation, setEditingLocation] = useState<LocationInfo | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [downloadingCsvId, setDownloadingCsvId] = useState<string | null>(null);

  // KEW.PA-7 Extraction state inside modal
  const [isExtractingKewpa7, setIsExtractingKewpa7] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [extractSuccessMsg, setExtractSuccessMsg] = useState<string | null>(null);
  const [extractDiagnostic, setExtractDiagnostic] = useState<{
    missing: string[];
    preview: string;
  } | null>(null);
  const [extractedAssets, setExtractedAssets] = useState<AssetPayload[] | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<LocationInfo>>({
    kodRuang: '',
    nama: '',
    jabatan: 'JTMK',
    bangunan: '',
    aras: '',
    pegawaiBertanggungjawabList: [],
  });

  /** Jenis lokasi: BGN (bangunan, ada blok & aras) atau KAW (kawasan terbuka). */
  const [jenisLokasi, setJenisLokasi] = useState<'BGN' | 'KAW'>('BGN');

  const handleProcessKewpa7File = async (file: File) => {
    setIsExtractingKewpa7(true);
    setExtractProgress(25);
    setExtractSuccessMsg(null);
    setExtractDiagnostic(null);
    // Buang hasil ekstrak lama supaya kegagalan muat naik baharu tidak menyimpan aset lama.
    setExtractedAssets(null);

    const interval = setInterval(() => {
      setExtractProgress((prev) => (prev < 85 ? prev + 15 : prev));
    }, 250);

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

      if (!res.ok) {
        throw new Error(`Ralat pelayan (${res.status})`);
      }

      const contentType = res.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        throw new Error('Respons daripada pelayan bukan format JSON');
      }

      const json = await res.json();
      if (json.success && json.data) {
        const d = json.data;
        const matchedDept = (json.matchedLocation as { jabatan?: string } | undefined)?.jabatan;
        const mappedDept = matchedDept ||
                         (d.bahagian?.includes('MEKANIKAL') ? 'JKM' : 
                         d.bahagian?.includes('ELEKTRIK') ? 'JKE' : 
                         d.bahagian?.includes('AWAM') ? 'JKA' : 
                         d.bahagian?.includes('ICT') || d.bahagian?.includes('MAKLUMAT') ? 'JTMK' : 
                         d.bahagian?.includes('PERDAGANGAN') ? 'JP' : 
                         d.bahagian?.includes('SAINS') || d.bahagian?.includes('MATEMATIK') ? 'JMSK' : 
                         editingLocation?.jabatan || currentUser?.dept || '');

        const segments = parseKodLokasi(d.kodLokasi || '');
        const jenisChat = jenisKodLokasi(d.kodLokasi || '');
        if (jenisChat) setJenisLokasi(jenisChat);
        const extractedOfficers: PegawaiBertanggungjawab[] = Array.isArray(d.pegawaiBertanggungjawabList)
          ? d.pegawaiBertanggungjawabList
          : [];
        const matchedOfficers = extractedOfficers
          .map((extracted) =>
            officers.find(
              (dir) => dir.name.trim().toLowerCase() === String(extracted.nama ?? '').trim().toLowerCase()
            )
          )
          .filter((officer): officer is UserSession => Boolean(officer));

        setFormData((prev) => ({
          ...prev,
          nama: d.lokasi || '',
          kodRuang: d.kodLokasi || segments.kodRuang,
          bangunan: jenisChat === 'KAW' ? '' : segments.bangunan || prev.bangunan || '',
          aras: jenisChat === 'KAW' ? '' : segments.aras || prev.aras || '',
          jabatan: mappedDept,
          kategoriRuang: deriveKategoriRuang(d.lokasi || '', jenisChat) as LocationInfo['kategoriRuang'],
          // KEW.PA-7 tanpa pegawai yang sepadan tidak mengosongkan penyelia sedia ada.
          ...(matchedOfficers.length
            ? {
                pegawaiBertanggungjawabList: matchedOfficers.map((officer) => ({
                  id: officer.id || officer.email,
                  nama: officer.name,
                  jawatan: officer.role,
                  emel: officer.email,
                  tel: officer.phone,
                })),
                penjaga: matchedOfficers[0]?.name || '',
                penjagaJawatan: matchedOfficers[0]?.role || '',
                penjagaEmel: matchedOfficers[0]?.email || '',
                penjagaTel: matchedOfficers[0]?.phone || '',
              }
            : {}),
        }));

        setExtractSuccessMsg(
          `Data borang KEW.PA-7 bagi "${d.lokasi || 'lokasi ini'}" berjaya diekstrak${
            matchedOfficers.length
              ? '!'
              : '. Pegawai Bertanggungjawab perlu dipilih daripada Direktori Pegawai.'
          }`
        );

        setExtractDiagnostic(
          Array.isArray(json.missingFields) && json.missingFields.length && json.textPreview
            ? { missing: json.missingFields, preview: json.textPreview }
            : null
        );

        // Aset diekstrak disimpan bersama lokasi supaya muat naik semula menimpa senarai lama.
        // `null` = tiada KEW.PA-7 dimuat naik dalam sesi ini (jangan sentuh aset sedia ada).
        setExtractedAssets(
          (Array.isArray(d.senaraiAset) ? d.senaraiAset : []).map(
            (asset: {
              noSiriPendaftaran?: string;
              keteranganAset?: string;
              tarikhPenempatan?: string;
              statusFizikal?: string;
              kategori?: string;
            }) => ({
              noSiriPendaftaran: String(asset.noSiriPendaftaran ?? ''),
              keteranganAset: String(asset.keteranganAset ?? ''),
              tarikhPenempatan: String(asset.tarikhPenempatan ?? ''),
              statusFizikal: String(asset.statusFizikal ?? 'Baik'),
              kategori: asset.kategori ? String(asset.kategori) : undefined,
            })
          )
        );
      } else {
        alert('Ralat semasa mengekstrak borang KEW.PA-7.');
      }
    } catch (err) {
      clearInterval(interval);
      console.error(err);
      alert('Gagal mengekstrak data KEW.PA-7.');
    } finally {
      setIsExtractingKewpa7(false);
    }
  };

  const handleUseSampleKewpa7Pdf = () => {
    const dummyFile = new File(['sample'], 'kewpa7-hitech_ebf7f58f.pdf', { type: 'application/pdf' });
    handleProcessKewpa7File(dummyFile);
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  /** Bersihkan hasil ekstrak KEW.PA-7 supaya aset lokasi sebelumnya tidak terpakai pada lokasi lain. */
  const resetKewpa7Extraction = () => {
    setExtractedAssets(null);
    setExtractSuccessMsg(null);
    setExtractDiagnostic(null);
    setExtractProgress(0);
  };

  const handleOpenAdd = () => {
    if (!canRegisterLocation) {
      onShowToast?.(
        'Akses ditolak: hanya pentadbir sistem atau pegawai dengan skop jabatan/unit boleh mendaftar lokasi baharu.',
        'error'
      );
      return;
    }
    resetKewpa7Extraction();
    setEditingLocation(null);
    setJenisLokasi('BGN');
    setFormData({
      kodRuang: '',
      nama: '',
      jabatan: currentUser?.dept || 'JTMK',
      bangunan: '',
      aras: '',
      pegawaiBertanggungjawabList: [],
    });
    setShowAddEditModal(true);
  };

  const handleOpenEdit = (loc: LocationInfo) => {
    if (!canEditLocation(loc)) {
      onShowToast?.(
        `Akses ditolak: anda bukan Penyelia Lokasi bagi ${loc.nama} dan tiada skop jabatan ${loc.jabatan}.`,
        'error'
      );
      return;
    }
    setEditingLocation(loc);
    setFormData({ ...loc });
    setJenisLokasi(jenisKodLokasi(loc.kodRuang) || 'BGN');
    resetKewpa7Extraction();
    setShowAddEditModal(true);
  };

  const handleViewOnMap = (loc: LocationInfo) => {
    setHighlightMapLocationId(loc.id);
    setViewMode('map');
  };

  /**
   * KEW.PA-7 pada jadual lokasi = muat turun CSV senarai aset (no. siri pendaftaran).
   * Pemeriksa menggunakan fail ini untuk Daftar Pemeriksaan dalam Sistem Pengurusan Aset Alih.
   */
  const handleDownloadKewpa7Csv = async (loc: LocationInfo) => {
    if (downloadingCsvId) return;
    setDownloadingCsvId(loc.id);

    try {
      const { data } = await dataApi.locations.assets(loc.id);

      if (!data.length) {
        onShowToast?.(
          `Tiada aset berdaftar bagi ${loc.nama}. Muat naik KEW.PA-7 dahulu untuk mengisi senarai aset.`,
          'info'
        );
        return;
      }

      const csv = buildAssetCsv(
        data.map((asset, index) => ({
          bil: index + 1,
          noSiriPendaftaran: asset.noSiriPendaftaran,
          keterangan: asset.keterangan,
        }))
      );

      downloadCsv(assetCsvFileName(loc.nama, loc.kodRuang), csv);
      onShowToast?.(`CSV KEW.PA-7 bagi ${loc.nama} dimuat turun (${data.length} aset).`, 'success');
    } catch (error) {
      onShowToast?.(`Gagal memuat turun CSV: ${(error as Error).message}`, 'error');
    } finally {
      setDownloadingCsvId(null);
    }
  };

  /** Pilih pegawai bagi baris penjaga ke-`index`; pilihan kosong membuang baris itu. */
  const tetapkanPenjaga = (index: number, officerId: string) => {
    const officer = officers.find((item) => item.id === officerId);
    setFormData((prev) => {
      const senarai = [...(prev.pegawaiBertanggungjawabList ?? [])];
      if (!officer) {
        senarai.splice(index, 1);
      } else {
        senarai[index] = {
          id: officer.id || officer.email,
          nama: officer.name,
          jawatan: officer.role,
          emel: officer.email,
          tel: officer.phone,
        };
      }
      return { ...prev, pegawaiBertanggungjawabList: senarai };
    });
  };

  const tambahPenjaga = () =>
    setFormData((prev) => ({
      ...prev,
      pegawaiBertanggungjawabList: [
        ...(prev.pegawaiBertanggungjawabList ?? []),
        { id: '', nama: '', jawatan: '', emel: '', tel: '' },
      ],
    }));

  const buangPenjaga = (index: number) =>
    setFormData((prev) => ({
      ...prev,
      pegawaiBertanggungjawabList: (prev.pegawaiBertanggungjawabList ?? []).filter(
        (_, i) => i !== index
      ),
    }));

  /** Id pegawai direktori bagi satu baris penjaga (padan melalui id, kemudian nama). */
  const idPegawaiTerpilih = (pegawai: PegawaiBertanggungjawab): string =>
    officers.find(
      (item) =>
        (item.id && item.id === pegawai.id) || (!!pegawai.nama && item.name === pegawai.nama)
    )?.id || '';

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const kawasan = jenisLokasi === 'KAW';    if (!formData.kodRuang || !formData.nama) {
      alert('Sila lengkapkan Kod Lokasi KEW.PA-7 dan Nama Lokasi.');
      return;
    }
    if (!kawasan && (!formData.bangunan || !formData.aras)) {
      alert('Sila lengkapkan Bangunan/Blok dan Aras/Tingkat bagi lokasi bangunan (BGN).');
      return;
    }

    const pegawaiList = formData.pegawaiBertanggungjawabList ?? [];
    const custodian = pegawaiList[0];
    // Pegawai penjaga sentiasa diterbitkan daripada Direktori Pegawai, bukan teks bebas.
    // Senarai penuh dikekalkan supaya KEW.PA-7 berbilang pegawai tidak terpotong.
    const officerFields = {
      penjaga: custodian?.nama || '',
      penjagaJawatan: custodian?.jawatan || '',
      penjagaEmel: custodian?.emel || '',
      penjagaTel: custodian?.tel || '',
      pegawaiBertanggungjawabList: pegawaiList,
    };

    const kategoriRuang = deriveKategoriRuang(formData.nama || '', jenisLokasi) as LocationInfo['kategoriRuang'];

    if (editingLocation) {
      const updated: LocationInfo = {
        ...editingLocation,
        ...(formData as LocationInfo),
        ...officerFields,
        // Kawasan terbuka tiada blok/aras.
        bangunan: kawasan ? '' : formData.bangunan || '',
        aras: kawasan ? '' : formData.aras || '',
        kategoriRuang,
      };
      // `undefined` = tiada KEW.PA-7 baharu; `[]` = KEW.PA-7 baharu tanpa aset (kosongkan).
      onUpdateLocation(updated, extractedAssets ?? undefined);
    } else {
      const newLoc: LocationInfo = {
        id: `LOK-${(locations.length + 1).toString().padStart(3, '0')}`,
        kodRuang: formData.kodRuang,
        nama: formData.nama,
        jabatan: formData.jabatan || 'JTMK',
        kategoriRuang,
        bangunan: kawasan ? '' : formData.bangunan || '',
        aras: kawasan ? '' : formData.aras || '',
        ...officerFields,
        // Bilangan aset diambil daripada KEW.PA-7 (jadual assets), bukan daripada borang ini.
        anggaranAset: 0,
        statusPemeriksaan: 'Belum Mula',
      };
      onAddLocation(newLoc, extractedAssets ?? undefined);
    }

    setShowAddEditModal(false);
    resetKewpa7Extraction();
  };

  // Filtered Locations
  const filteredLocations = useMemo(() => {
    const kataKunci = searchTerm.toLowerCase();
    return locations.filter((loc) => {
      // Carian meliputi SEMUA penjaga lokasi, bukan hanya penjaga pertama.
      const namaPenjaga = (loc.pegawaiBertanggungjawabList ?? [])
        .map((pegawai) => pegawai.nama)
        .join(' ')
        .toLowerCase();

      const matchSearch =
        loc.kodRuang.toLowerCase().includes(kataKunci) ||
        loc.nama.toLowerCase().includes(kataKunci) ||
        loc.penjaga.toLowerCase().includes(kataKunci) ||
        namaPenjaga.includes(kataKunci) ||
        loc.bangunan.toLowerCase().includes(kataKunci);

      const jenis = jenisKodLokasi(loc.kodRuang);
      const matchDept = selectedDept ? loc.jabatan === selectedDept : true;
      const matchJenis = selectedJenis ? jenis === selectedJenis : true;
      // Bangunan & aras hanya bermakna bagi lokasi bangunan (BGN); luar bangunan tiada aras.
      const bangunanBerkenaan = selectedJenis === 'KAW' ? false : jenis !== 'KAW';
      const matchBangunan =
        selectedBangunan && bangunanBerkenaan ? loc.bangunan === selectedBangunan : true;
      const matchAras =
        selectedAras && bangunanBerkenaan ? (loc.aras || '').trim() === selectedAras : true;
      const matchStatus = selectedStatus ? statusLokasi(loc) === selectedStatus : true;
      const matchPenyelia = padanPenapisPenyelia(loc.penjaga, penapisPenyelia);

      return (
        matchSearch &&
        matchDept &&
        matchJenis &&
        matchBangunan &&
        matchAras &&
        matchStatus &&
        matchPenyelia
      );
    });
  }, [
    locations,
    searchTerm,
    selectedDept,
    selectedJenis,
    selectedBangunan,
    selectedAras,
    selectedStatus,
    penapisPenyelia,
  ]);

  // Senarai bangunan/blok sebenar daripada data KEW.PA-7 (luar bangunan diasingkan)
  const senaraiBangunan = useMemo(() => {
    const set = new Set<string>();
    locations.forEach((loc) => {
      const nama = (loc.bangunan || '').trim();
      if (!nama || nama === '-') return;
      if (jenisKodLokasi(loc.kodRuang) === 'KAW') return;
      set.add(nama);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [locations]);

  const jumlahLuarBangunan = useMemo(
    () => locations.filter((loc) => jenisKodLokasi(loc.kodRuang) === 'KAW').length,
    [locations]
  );

  /** Aras yang wujud pada lokasi bangunan, ditapis mengikut jabatan & bangunan terpilih. */
  const senaraiAras = useMemo(() => {
    const set = new Set<string>();
    locations.forEach((loc) => {
      if (jenisKodLokasi(loc.kodRuang) === 'KAW') return;
      if (selectedDept && loc.jabatan !== selectedDept) return;
      if (selectedBangunan && loc.bangunan !== selectedBangunan) return;
      const aras = (loc.aras || '').trim();
      if (aras) set.add(aras);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [locations, selectedDept, selectedBangunan]);

  // Aggregate stats.
  // - Kiraan penjaga = bilangan **lokasi** (seorang penyelia boleh menjaga beberapa lokasi);
  //   `penyeliaUnik` = bilangan pegawai unik untuk kad "Jumlah Penyelia".
  // - Status pemeriksaan (Belum Mula / Sedang / Selesai) hanya bermakna bagi lokasi yang
  //   **didaftar dalam jadual pemeriksaan** (`jadualId`). Lokasi tanpa jadual dikira
  //   sebagai "Belum Daftar" (lihat `lib/statusLokasi.ts`).
  const stats = useMemo(() => {
    const total = locations.length;
    const berjadual = locations.filter((l) => Boolean(l.jadualId));
    const selesai = berjadual.filter((l) => statusLokasi(l) === 'Selesai Pemeriksaan').length;
    const sedang = berjadual.filter((l) => statusLokasi(l) === 'Sedang Dijalankan').length;
    const belum = berjadual.filter((l) => statusLokasi(l) === 'Belum Mula').length;
    const berpenjaga = locations.filter((l) => adaPenyeliaLokasi(l.penjaga)).length;
    const tanpaPenjaga = total - berpenjaga;
    const belumDaftar = total - berjadual.length;
    const totalAset = locations.reduce((acc, curr) => acc + (curr.anggaranAset || 0), 0);

    // Pegawai unik yang benar-benar menyelia sekurang-kurangnya satu lokasi.
    // Satu penyelia boleh menjaga beberapa lokasi — kira nama unik, bukan bilangan baris.
    const namaPenyelia = new Set<string>();
    locations.forEach((lokasi) => {
      const senarai = (lokasi.pegawaiBertanggungjawabList ?? [])
        .map((pegawai) => pegawai.nama)
        .filter((nama): nama is string => Boolean(nama?.trim()));
      if (senarai.length) {
        senarai.forEach((nama) => namaPenyelia.add(nama.trim().toLowerCase()));
        return;
      }
      if (adaPenyeliaLokasi(lokasi.penjaga)) {
        namaPenyelia.add((lokasi.penjaga || '').trim().toLowerCase());
      }
    });
    const penyeliaUnik = namaPenyelia.size;

    return {
      total,
      berjadual: berjadual.length,
      selesai,
      sedang,
      belum,
      berpenjaga,
      tanpaPenjaga,
      belumDaftar,
      totalAset,
      penyeliaUnik,
    };
  }, [locations]);

  // Export CSV — semua penjaga lokasi disenaraikan (bukan penjaga pertama sahaja)
  const handleExportCSV = () => {
    let csv = 'Bil,Kod Lokasi,Nama Lokasi,Jabatan,Bangunan,Aras,Pegawai Penjaga,Jawatan Penjaga,Emel,Telefon,Anggaran Aset,Status Pemeriksaan\n';
    filteredLocations.forEach((loc, idx) => {
      const penjaga = loc.pegawaiBertanggungjawabList ?? [];
      const nama = penjaga.length ? penjaga.map((p) => p.nama).join('; ') : loc.penjaga;
      const jawatan = penjaga.length ? penjaga.map((p) => p.jawatan || '').join('; ') : loc.penjagaJawatan || '';
      const emel = penjaga.length ? penjaga.map((p) => p.emel || '').join('; ') : loc.penjagaEmel || '';
      const tel = penjaga.length ? penjaga.map((p) => p.tel || '').join('; ') : loc.penjagaTel || '';
      csv += `${idx + 1},"${loc.kodRuang}","${loc.nama}","${loc.jabatan}","${loc.bangunan}","${loc.aras}","${nama}","${jawatan}","${emel}","${tel}",${loc.anggaranAset},"${statusLokasi(loc)}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Direktori_Lokasi_POLIKU_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner & Overview */}
      <div className="bg-slate-900 text-white p-5 sm:p-6 rounded-2xl border border-slate-800 shadow-sm space-y-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-amber-400 text-slate-950">
            <MapPin className="w-3.5 h-3.5 text-slate-950" />
            <span>Pendaftaran Lokasi & Makmal Berpemberitahuan Rasmi</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Direktori Lokasi & Bilik Aset POLIKU
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-5xl leading-relaxed">
            Daftar lengkap makmal komputer, bengkel kejuruteraan, bilik kuliah, pusat data pelayan, stor arkib, dan studio di Politeknik Kuching Sarawak. Memastikan setiap lokasi mempunyai Penyelia Lokasi yang sah untuk pematuhan jadual pemeriksaan fizikal 100% (1PP AM 2.4).
          </p>
        </div>

        {/* Action Buttons & View Mode Toggle */}
        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={onOpenKewpa7Modal || handleOpenAdd}
              disabled={!canRegisterLocation}
              title={
                canRegisterLocation
                  ? 'Daftar lokasi baharu daripada KEW.PA-7'
                  : 'Hanya pentadbir sistem atau pegawai dengan skop jabatan/unit boleh mendaftar lokasi baharu'
              }
              className="px-4.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm transition flex items-center gap-2 shadow-xs border border-amber-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-amber-400"
            >
              <Plus className="w-4 h-4 text-slate-950 stroke-[2.5]" />
              <span>Daftar Lokasi Baru (KEW.PA-7 / AI)</span>
            </button>

            <button
              onClick={handleExportCSV}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 font-semibold text-xs transition flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 text-amber-400" />
              <span>Muat Turun CSV</span>
            </button>
          </div>

          {/* Toggle between List View and Map View */}
          <div className="flex items-center bg-slate-950/80 p-1 rounded-xl border border-slate-700/80 shadow-inner">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-amber-400 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <TableIcon className="w-4 h-4" />
              <span>Paparan Senarai</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-amber-400 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <MapIcon className="w-4 h-4" />
              <span>Paparan Peta Visual</span>
              <span className="text-[9px] px-1.5 py-0.2 bg-teal-600 text-white rounded font-mono font-extrabold uppercase">
                Imej
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bangunan')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                viewMode === 'bangunan'
                  ? 'bg-amber-400 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Building className="w-4 h-4" />
              <span>Peta Bangunan</span>
              <span className="text-[9px] px-1.5 py-0.2 bg-emerald-600 text-white rounded font-mono font-extrabold uppercase">
                Imej
              </span>
            </button>
          </div>
        </div>
      </div>

      <DirektoriLokasiKpi
        stats={stats}
        jumlahJabatan={departments.length}
        jumlahBangunan={senaraiBangunan.length}
        jumlahLuarBangunan={jumlahLuarBangunan}
        selectedStatus={selectedStatus}
        statusTanpaJadual={TANPA_JADUAL}
        onPilihStatus={setSelectedStatus}
        onPaparTanpaPenyelia={() => setPenapisPenyelia('TIADA')}
      />

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        {/* Liputan Penyelia Lokasi — pentadbir boleh semak lokasi yang belum ada penyelia */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Liputan Penyelia (bilangan lokasi):
          </span>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setPenapisPenyelia('')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                penapisPenyelia === ''
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Lokasi ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setPenapisPenyelia('ADA')}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                penapisPenyelia === 'ADA'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-emerald-700 hover:text-emerald-800'
              }`}
            >
              Ada Penyelia ({stats.berpenjaga} lokasi)
            </button>
            <button
              type="button"
              onClick={() => setPenapisPenyelia('TIADA')}
              disabled={stats.tanpaPenjaga === 0}
              title={
                stats.tanpaPenjaga === 0
                  ? 'Semua lokasi sudah mempunyai penyelia'
                  : 'Senaraikan lokasi yang belum mempunyai Penyelia Lokasi'
              }
              className={`px-3 py-1.5 rounded-lg font-bold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                penapisPenyelia === 'TIADA'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'text-rose-700 hover:text-rose-800'
              }`}
            >
              Tiada Penyelia ({stats.tanpaPenjaga} lokasi)
            </button>
          </div>
          {penapisPenyelia === 'TIADA' && stats.tanpaPenjaga > 0 && (
            <span className="text-[11px] text-rose-700 font-semibold flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              {filteredLocations.length} lokasi belum dilantik penyelia — muat turun CSV untuk tindakan susulan.
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          
          {/* Search Keyword */}
          <div className="md:col-span-3 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari kod lokasi, nama, penjaga, blok..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400 transition"
            />
          </div>

          {/* Department Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none font-medium"
            >
              <option value="">Semua Jabatan ({departments.length})</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.id} - {dept.name}
                </option>
              ))}
            </select>
          </div>

          {/* Jenis Lokasi: Bangunan (BGN) / Luar Bangunan (KAW) */}
          <div className="md:col-span-2">
            <select
              value={selectedJenis}
              onChange={(e) => {
                const jenis = e.target.value as '' | 'BGN' | 'KAW';
                setSelectedJenis(jenis);
                // Luar bangunan tiada blok/aras — kosongkan penapis tersebut.
                if (jenis === 'KAW') {
                  setSelectedBangunan('');
                  setSelectedAras('');
                }
              }}
              title="Jenis kod lokasi KEW.PA-7"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none font-medium"
            >
              <option value="">Semua Jenis Lokasi</option>
              <option value="BGN">Bangunan (BGN)</option>
              <option value="KAW">Luar Bangunan (KAW) — {jumlahLuarBangunan}</option>
            </select>
          </div>

          {/* Bangunan / Blok Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedBangunan}
              onChange={(e) => {
                setSelectedBangunan(e.target.value);
                setSelectedAras('');
              }}
              disabled={selectedJenis === 'KAW'}
              title={selectedJenis === 'KAW' ? 'Luar bangunan tiada blok' : 'Bangunan / Blok'}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <option value="">
                {selectedJenis === 'KAW'
                  ? 'Tiada blok (KAW)'
                  : `Semua Bangunan / Blok (${senaraiBangunan.length})`}
              </option>
              {senaraiBangunan.map((nama) => (
                <option key={nama} value={nama}>
                  {nama}
                </option>
              ))}
            </select>
          </div>

          {/* Aras / Tingkat Filter */}
          <div className="md:col-span-1">
            <select
              value={selectedAras}
              onChange={(e) => setSelectedAras(e.target.value)}
              disabled={selectedJenis === 'KAW'}
              title={selectedJenis === 'KAW' ? 'Luar bangunan tiada aras' : 'Aras / Tingkat'}
              className="w-full px-2 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <option value="">{selectedJenis === 'KAW' ? '—' : 'Semua Aras'}</option>
              {senaraiAras.map((aras) => (
                <option key={aras} value={aras}>
                  {aras}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-amber-400 focus:outline-none font-medium"
            >
              <option value="">Semua Status</option>
              {PILIHAN_STATUS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

        </div>

        {/* Active Filter Tags */}
        {(searchTerm || selectedDept || selectedJenis || selectedBangunan || selectedAras || selectedStatus || penapisPenyelia) && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
            <span className="text-[11px] font-semibold text-slate-500">Penapis Aktif:</span>
            {penapisPenyelia && (
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1 border ${
                  penapisPenyelia === 'TIADA'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                Penyelia: {penapisPenyelia === 'TIADA' ? 'Tiada Penyelia' : 'Ada Penyelia'}
                <button onClick={() => setPenapisPenyelia('')} className="hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            )}
            {selectedDept && (
              <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded-md font-mono text-[11px] flex items-center gap-1">
                Jabatan: {selectedDept}
                <button onClick={() => setSelectedDept('')} className="hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            )}
            {selectedJenis && (
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1 border ${
                  selectedJenis === 'KAW'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                }`}
              >
                Jenis: {selectedJenis === 'KAW' ? 'Luar Bangunan (KAW)' : 'Bangunan (BGN)'}
                <button onClick={() => setSelectedJenis('')} className="hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            )}
            {selectedBangunan && (
              <span className="bg-sky-50 text-sky-800 px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1 border border-sky-200">
                Bangunan: {selectedBangunan}
                <button onClick={() => setSelectedBangunan('')} className="hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            )}
            {selectedAras && (
              <span className="bg-cyan-50 text-cyan-800 px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1 border border-cyan-200">
                Aras: {selectedAras}
                <button onClick={() => setSelectedAras('')} className="hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            )}
            {selectedStatus && (
              <span className="bg-amber-50 text-amber-800 px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1 border border-amber-200">
                Status: {labelStatusPenapis(selectedStatus)}
                <button onClick={() => setSelectedStatus('')} className="hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            )}
            {searchTerm && (
              <span className="bg-slate-100 text-slate-800 px-2 py-0.5 rounded-md text-[11px] flex items-center gap-1">
                Carian: &ldquo;{searchTerm}&rdquo;
                <button onClick={() => setSearchTerm('')} className="hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            )}
            <button
              onClick={() => {
                setSearchTerm('');
                setSelectedDept('');
                setSelectedJenis('');
                setSelectedBangunan('');
                setSelectedAras('');
                setSelectedStatus('');
                setPenapisPenyelia('');
              }}
              className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold ml-2 underline"
            >
              Kosongkan Semua
            </button>
            <span className="text-[11px] text-slate-400 ml-auto font-mono">
              Memaparkan {filteredLocations.length} daripada {locations.length} rekod
            </span>
          </div>
        )}
      </div>

      {/* View Mode Switcher Sub-bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-bold text-slate-700">Pilihan Paparan:</span>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5 text-slate-600" />
              <span>Senarai Lokasi ({filteredLocations.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-amber-400 text-slate-950 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5 text-amber-800" />
              <span>Peta Visual Interaktif</span>
              <span className="text-[10px] bg-slate-900 text-amber-300 font-mono px-1.5 py-0.2 rounded font-bold">
                {filteredLocations.length} Lokasi
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bangunan')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'bangunan'
                  ? 'bg-amber-400 text-slate-950 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building className="w-3.5 h-3.5 text-emerald-800" />
              <span>Peta Bangunan</span>
              <span className="text-[10px] bg-slate-900 text-emerald-300 font-mono px-1.5 py-0.2 rounded font-bold">
                {senaraiBangunan.length} Blok
              </span>
            </button>
          </div>
        </div>

        <div className="text-xs text-slate-500 font-mono flex items-center gap-2">
          {viewMode === 'map' ? (
            <span className="flex items-center gap-1.5 text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Peta Imej Kampus Aktif &bull; Klik bangunan untuk lihat senarai lokasi (tanpa GPS)</span>
            </span>
          ) : viewMode === 'bangunan' ? (
            <span className="flex items-center gap-1.5 text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Peta Bangunan Aktif &bull; Klik atau seret pada peta untuk menanda pin/kotak bangunan</span>
            </span>
          ) : (
            <span className="text-slate-400">
              Pematuhan 1PP AM 2.4 Para 24 (Senarai Inventori Fizikal)
            </span>
          )}
        </div>
      </div>

      {/* Conditional: Interactive Map View vs Table List View */}
      {viewMode === 'map' ? (
        <DirektoriLokasiMapView
          locations={filteredLocations}
          onEditLocation={handleOpenEdit}
          onNavigateToSchedule={onNavigateToSchedule}
          highlightLocationId={highlightMapLocationId}
        />
      ) : viewMode === 'bangunan' ? (
        <DirektoriBangunanMapView
          canManage={manageScope.isAdmin}
          locations={locations}
          onShowToast={onShowToast}
          onBuildingsChanged={onRefresh}
        />
      ) : (
        <DirektoriLokasiTable
          locations={filteredLocations}
          totalAset={stats.totalAset}
          copiedCode={copiedCode}
          downloadingCsvId={downloadingCsvId}
          isAdmin={manageScope.isAdmin}
          onCopyCode={handleCopyCode}
          onViewOnMap={handleViewOnMap}
          onDownloadCsv={(loc) => void handleDownloadKewpa7Csv(loc)}
          onNavigateToSchedule={onNavigateToSchedule}
          onEditLocation={handleOpenEdit}
          canEditLocation={canEditLocation}
          onDeleteLocation={onDeleteLocation}
        />
      )}

      {showAddEditModal && (
        <LokasiFormModal
          editingLocation={editingLocation}
          formData={formData}
          setFormData={setFormData}
          departments={departments}
          officers={officers}
          registeredBuildings={registeredBuildings}
          jenisLokasi={jenisLokasi}
          setJenisLokasi={setJenisLokasi}
          extractSuccessMsg={extractSuccessMsg}
          extractDiagnostic={extractDiagnostic}
          isExtractingKewpa7={isExtractingKewpa7}
          extractProgress={extractProgress}
          onProcessKewpa7File={handleProcessKewpa7File}
          onUseSampleKewpa7Pdf={handleUseSampleKewpa7Pdf}
          onTambahPenjaga={tambahPenjaga}
          onBuangPenjaga={buangPenjaga}
          onTetapkanPenjaga={tetapkanPenjaga}
          idPegawaiTerpilih={idPegawaiTerpilih}
          onSubmit={handleSave}
          onClose={() => setShowAddEditModal(false)}
        />
      )}

    </div>
  );
}
