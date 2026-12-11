import React, { useState, useMemo } from 'react';
import { MapPin, Search, Plus, Download, Building, Layers, Edit3, Trash2, CheckCircle2, Clock, AlertCircle, ExternalLink, X, Copy, Check, UserCheck, Sparkles, FileText, FileSpreadsheet, RefreshCw, Table as TableIcon, Map as MapIcon } from 'lucide-react';
import { LocationInfo, PegawaiBertanggungjawab, RoleAssignment, UserSession } from '@/lib/types';
import { useBuildings, useDepartments, useOfficers } from '@/lib/useReferenceData';
import { deriveManageScope, canManageLocation } from '@/lib/manageScope';
import { deriveKategoriRuang, jenisKodLokasi, parseKodLokasi } from '@/lib/kodLokasi';
import { adaPenyeliaLokasi, padanPenapisPenyelia, type PenapisPenyelia } from '@/lib/penjagaLokasi';
import { STATUS_LOKASI, statusLokasi, type StatusLokasi } from '@/lib/statusLokasi';
import { assetCsvFileName, buildAssetCsv, downloadCsv } from '@/lib/assetCsv';
import { formatTarikhMY } from '@/lib/tarikh';
import { dataApi } from '@/lib/dataApi';
import type { AssetPayload } from '@/lib/dataApi';
import { KEWPA7_EXTRACT_URL } from '@/lib/apiConfig';
import { authHeaders } from '@/lib/authClient';
import DirektoriLokasiMapView from './DirektoriLokasiMapView';
import DirektoriBangunanMapView from './DirektoriBangunanMapView';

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
  const registeredBuildings = useBuildings();
  const manageScope = useMemo(() => deriveManageScope(myAssignments), [myAssignments]);
  // Skop jabatan (bukan semestinya jabatan sendiri) membenarkan pendaftaran ruang baharu;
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
      // Carian meliputi SEMUA penjaga ruang, bukan hanya penjaga pertama.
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
      // Bangunan & aras hanya bermakna bagi ruang bangunan (BGN); luar bangunan tiada aras.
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

  /** Aras yang wujud pada ruang bangunan, ditapis mengikut jabatan & bangunan terpilih. */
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

    // Pegawai unik yang benar-benar menyelia sekurang-kurangnya satu ruang.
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

  // Export CSV — semua penjaga ruang disenaraikan (bukan penjaga pertama sahaja)
  const handleExportCSV = () => {
    let csv = 'Bil,Kod Ruang,Nama Lokasi,Jabatan,Bangunan,Aras,Pegawai Penjaga,Jawatan Penjaga,Emel,Telefon,Anggaran Aset,Status Pemeriksaan\n';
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

      {/* KPI Stats Cards — 4 lajur: maklumat direktori (baris 1) + status pemeriksaan (baris 2) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Jumlah Lokasi</span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-slate-900 font-mono">{stats.total}</span>
            <span className="text-xs text-slate-500">ruang</span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            {departments.length} Jabatan / Unit
          </span>
          <button
            type="button"
            onClick={() => setPenapisPenyelia('TIADA')}
            disabled={stats.tanpaPenjaga === 0}
            title={
              stats.tanpaPenjaga === 0
                ? 'Semua lokasi sudah mempunyai penyelia'
                : `Senaraikan ${stats.tanpaPenjaga} lokasi yang belum ada penyelia`
            }
            className={`text-[10px] mt-0.5 block text-left ${
              stats.tanpaPenjaga > 0
                ? 'text-rose-600 font-semibold hover:underline'
                : 'text-slate-400'
            } disabled:cursor-default`}
          >
            {stats.tanpaPenjaga > 0
              ? `${stats.tanpaPenjaga} lokasi belum ada penyelia`
              : 'Semua lokasi ada penyelia'}
          </button>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-sky-700 uppercase tracking-wider block">
            Jumlah Penyelia
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-sky-700 font-mono">{stats.penyeliaUnik}</span>
            <span className="text-xs text-sky-600">pegawai</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            Menyelia {stats.berpenjaga} lokasi (1 penyelia boleh jaga beberapa lokasi)
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block">Bangunan / Blok</span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-indigo-700 font-mono">{senaraiBangunan.length}</span>
            <span className="text-xs text-indigo-600">blok</span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            {jumlahLuarBangunan > 0
              ? `+ ${jumlahLuarBangunan} ruang Luar Bangunan (KAW)`
              : 'Mengikut kod KEW.PA-7'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setSelectedStatus('Selesai Pemeriksaan')}
          title={`Senaraikan ${stats.selesai} lokasi yang selesai diperiksa`}
          className={`text-left bg-white p-4 rounded-xl border shadow-2xs transition ${
            selectedStatus === 'Selesai Pemeriksaan'
              ? 'border-emerald-300 ring-2 ring-emerald-200'
              : 'border-slate-200 hover:border-emerald-300 hover:shadow-sm'
          }`}
        >
          <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">Selesai Pemeriksaan</span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-emerald-700 font-mono">{stats.selesai}</span>
            <span className="text-xs text-emerald-600">lokasi</span>
          </div>
          <span className="text-[10px] text-emerald-600 font-semibold mt-1 block">
            {stats.berjadual > 0 ? Math.round((stats.selesai / stats.berjadual) * 100) : 0}% daripada{' '}
            {stats.berjadual} lokasi berjadual
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus('Belum Mula')}
          title={`Senaraikan ${stats.belum} lokasi berjadual yang belum mula diperiksa`}
          className={`text-left bg-white p-4 rounded-xl border shadow-2xs transition ${
            selectedStatus === 'Belum Mula'
              ? 'border-slate-400 ring-2 ring-slate-200'
              : 'border-slate-200 hover:border-slate-400 hover:shadow-sm'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">Belum Mula</span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-slate-700 font-mono">{stats.belum}</span>
            <span className="text-xs text-slate-500">lokasi</span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            Daripada {stats.berjadual} lokasi didaftar dalam jadual
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus('Sedang Dijalankan')}
          title={`Senaraikan ${stats.sedang} lokasi yang sedang diperiksa`}
          className={`text-left bg-white p-4 rounded-xl border shadow-2xs transition ${
            selectedStatus === 'Sedang Dijalankan'
              ? 'border-amber-300 ring-2 ring-amber-200'
              : 'border-slate-200 hover:border-amber-300 hover:shadow-sm'
          }`}
        >
          <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider block">Sedang Dijalankan</span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-amber-700 font-mono">{stats.sedang}</span>
            <span className="text-xs text-amber-600">lokasi</span>
          </div>
          <span className="text-[10px] text-amber-600 mt-1 block">
            {stats.berjadual > 0 ? Math.round((stats.sedang / stats.berjadual) * 100) : 0}% daripada{' '}
            {stats.berjadual} lokasi berjadual
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus(TANPA_JADUAL)}
          title={`Senaraikan ${stats.belumDaftar} lokasi yang belum mempunyai jadual pemeriksaan`}
          className={`text-left bg-white p-4 rounded-xl border shadow-2xs transition ${
            selectedStatus === TANPA_JADUAL
              ? 'border-rose-300 ring-2 ring-rose-200'
              : 'border-slate-200 hover:border-rose-300 hover:shadow-sm'
          }`}
        >
          <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block">
            Belum Daftar
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-rose-700 font-mono">{stats.belumDaftar}</span>
            <span className="text-xs text-rose-600">lokasi</span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">
            Tiada jadual pemeriksaan didaftarkan
          </span>
        </button>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider block">Jumlah Aset</span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-purple-700 font-mono">{stats.totalAset}</span>
            <span className="text-xs text-purple-600">unit</span>
          </div>
          <span className="text-[10px] text-slate-400 mt-1 block">Terkumpul daripada KEW.PA-7</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        {/* Liputan Penyelia Lokasi — pentadbir boleh semak ruang yang belum ada penyelia */}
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
              placeholder="Cari kod ruang, nama, penjaga, blok..."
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
                {filteredLocations.length} Ruang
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
              <span>Peta Imej Kampus Aktif &bull; Klik bangunan untuk lihat senarai ruang (tanpa GPS)</span>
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
          onShowToast={onShowToast}
          onBuildingsChanged={onRefresh}
        />
      ) : (
        /* Main Table: Desktop UI Priority, SQUARE CORNERS */
        <div className="w-full bg-white rounded-none border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white font-mono uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-3 w-12 text-center border-b border-slate-800">#</th>
                  <th className="py-3 px-3 min-w-[130px] border-b border-slate-800">Kod Lokasi</th>
                  <th className="py-3 px-4 min-w-[240px] border-b border-slate-800">Nama Lokasi & Bangunan</th>
                  <th className="py-3 px-3 min-w-[100px] border-b border-slate-800">Jabatan</th>
                  <th className="py-3 px-4 min-w-[220px] border-b border-slate-800">Penyelia Lokasi</th>
                  <th className="py-3 px-3 min-w-[100px] text-center border-b border-slate-800">Bil. Aset</th>
                  <th className="py-3 px-3 min-w-[150px] border-b border-slate-800">Status Pemeriksaan</th>
                  <th className="py-3 px-4 min-w-[150px] text-center border-b border-slate-800">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {filteredLocations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <MapPin className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                      <p className="font-semibold text-slate-600 text-sm">Tiada lokasi dijumpai.</p>
                      <p className="text-xs text-slate-400 mt-0.5">Sila semak semula kata kunci atau ubah penapis di atas.</p>
                    </td>
                  </tr>
                ) : (
                  filteredLocations.map((loc, idx) => {
                    return (
                      <tr 
                        key={loc.id} 
                        className={`hover:bg-slate-50/80 transition group ${
                          idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                        }`}
                      >
                        {/* 1. Index */}
                        <td className="py-3.5 px-3 text-center text-slate-400 font-mono text-xs">
                          {idx + 1}
                        </td>

                        {/* 2. Kod Lokasi KEW.PA-7 with quick copy */}
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-slate-900 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded text-[11px] leading-snug transition">
                              {loc.kodRuang}
                            </span>
                            <button
                              onClick={() => handleCopyCode(loc.kodRuang)}
                              title="Salin Kod Ruang"
                              className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition opacity-0 group-hover:opacity-100"
                            >
                              {copiedCode === loc.kodRuang ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>

                        {/* 3. Name & Building — klik untuk lihat lokasi pada peta */}
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => handleViewOnMap(loc)}
                            title="Lihat lokasi pada peta"
                            className="group text-left cursor-pointer"
                          >
                            <div className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-1.5 group-hover:text-amber-700 group-hover:underline">
                              <span>{loc.nama}</span>
                              <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                              <Building className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="group-hover:text-slate-700">
                                {loc.bangunan || 'Luar Bangunan'}
                              </span>
                              {loc.aras ? (
                                <>
                                  <span className="text-slate-300">&bull;</span>
                                  <span className="font-medium text-slate-600">{loc.aras}</span>
                                </>
                              ) : null}
                            </div>
                          </button>
                        </td>

                        {/* 4. Department */}
                        <td className="py-3.5 px-3">
                          <span className="font-mono font-bold text-xs bg-slate-900 text-amber-300 px-2 py-0.5 rounded">
                            {loc.jabatan}
                          </span>
                        </td>

                        {/* 5. Pegawai Bertanggungjawab */}
                        <td className="py-3.5 px-4">
                          {loc.pegawaiBertanggungjawabList && loc.pegawaiBertanggungjawabList.length > 0 ? (
                            <div className="space-y-1.5">
                              {loc.pegawaiBertanggungjawabList.map((off, oidx) => (
                                <div key={oidx} className="leading-tight">
                                  <div className="flex items-center gap-1.5 text-xs text-slate-900 font-semibold">
                                    <UserCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                                    <span>{off.nama}</span>
                                  </div>
                                  {off.tel && (
                                    <div className="ml-[18px] text-[10px] text-slate-500 font-mono">
                                      {off.tel}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : !adaPenyeliaLokasi(loc.penjaga) ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 bg-rose-50 px-2.5 py-1 rounded-md border border-rose-200">
                              <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                              <span>Belum Dilantik</span>
                            </span>
                          ) : (
                            <div>
                              <div className="font-semibold text-slate-900 flex items-center gap-1.5 text-xs">
                                <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>{loc.penjaga}</span>
                              </div>
                              {loc.penjagaTel && (
                                <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                  {loc.penjagaTel}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        {/* 7. Assets Count + muat turun KEW.PA-7 (ikon sahaja) */}
                        <td className="py-3.5 px-3 text-center">
                          <span className="font-mono font-extrabold text-sm text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                            {loc.anggaranAset}
                          </span>
                          <span className="flex items-center justify-center gap-1 text-[10px] text-slate-400 mt-0.5">
                            <span>unit aset</span>
                            <button
                              onClick={() => void handleDownloadKewpa7Csv(loc)}
                              disabled={downloadingCsvId === loc.id}
                              title="Muat turun senarai aset & no. siri pendaftaran KEW.PA-7 (CSV) untuk Daftar Pemeriksaan"
                              className="p-1 rounded-md text-teal-700 hover:bg-teal-50 transition border border-transparent hover:border-teal-200 disabled:opacity-50"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
                            </button>
                          </span>
                        </td>

                        {/* 8. Inspection Status — Belum Daftar / Belum Mula / Sedang Dijalankan / Selesai Pemeriksaan */}
                        <td className="py-3.5 px-3">
                          {statusLokasi(loc) === 'Selesai Pemeriksaan' ? (
                            <div>
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Selesai Pemeriksaan</span>
                              </span>
                              {loc.tarikhTerakhirDiperiksa && (
                                <span className="block text-[10px] text-slate-400 font-mono mt-0.5">
                                  {formatTarikhMY(loc.tarikhTerakhirDiperiksa)}
                                </span>
                              )}
                            </div>
                          ) : statusLokasi(loc) === 'Sedang Dijalankan' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
                              <Clock className="w-3.5 h-3.5 text-amber-600" />
                              <span>Sedang Dijalankan</span>
                            </span>
                          ) : statusLokasi(loc) === 'Belum Mula' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
                              <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
                              <span>Belum Mula</span>
                            </span>
                          ) : (
                            <span
                              title="Belum didaftarkan dalam mana-mana jadual pemeriksaan"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-md border border-dashed border-rose-300"
                            >
                              <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                              <span>Belum Daftar</span>
                            </span>
                          )}
                        </td>

                        {/* 9. Action Buttons */}
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {loc.jadualId && onNavigateToSchedule && (
                              <button
                                onClick={() => onNavigateToSchedule(loc.jadualId)}
                                title="Buka Rekod Jadual Pemeriksaan"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition border border-transparent hover:border-sky-200"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                            )}

                            {canEditLocation(loc) && (
                              <button
                                onClick={() => handleOpenEdit(loc)}
                                title="Kemaskini Maklumat Lokasi"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 transition border border-transparent hover:border-amber-200"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}

                            {manageScope.isAdmin && (
                              <button
                                onClick={() => {
                                  if (confirm(`Adakah anda pasti ingin memadam rekod lokasi "${loc.nama}" (${loc.kodRuang})?`)) {
                                   onDeleteLocation(loc.id);
                                  }
                                }}
                                title="Padam Rekod Lokasi"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition border border-transparent hover:border-rose-200"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Footer info bar */}
          <div className="bg-slate-50 p-3.5 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-2 font-mono">
            <span>Pematuhan 1PP AM 2.4 Para 24 &bull; Borang KEW.PA-7 Wajib Dipamerkan di Pintu Masuk Setiap Ruang</span>
            <span>Jumlah Aset Berdaftar: <strong className="text-slate-800">{stats.totalAset} Unit</strong></span>
          </div>
        </div>
      )}

      {/* Add / Edit Location Modal */}
      {showAddEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center font-bold">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base">
                    {editingLocation ? 'Kemaskini Maklumat Lokasi' : 'Daftar Lokasi Baru'}
                  </h3>
                  <p className="text-[11px] text-slate-300">Pendaftaran Makmal, Bengkel atau Ruang Aset POLIKU</p>
                </div>
              </div>

              <button
                onClick={() => setShowAddEditModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto text-xs">
              
              {/* Integrated KEW.PA-7 Upload & Auto-Extract Component */}
              <div className="bg-slate-900 text-white p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-xs">Muat Naik Borang KEW.PA-7 (Auto-Extract AI)</span>
                  </div>
                  <span className="text-[10px] bg-amber-400 text-slate-950 px-1.5 py-0.2 rounded font-bold font-mono">
                    1PP AM 2.4
                  </span>
                </div>

                {extractSuccessMsg && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/80 border border-emerald-600/60 text-emerald-200 text-[11px] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{extractSuccessMsg}</span>
                  </div>
                )}

                {extractDiagnostic && (
                  <div className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-600/60 text-rose-200 text-[11px] space-y-1.5">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        Medan tidak dapat dihurai: <strong>{extractDiagnostic.missing.join(', ')}</strong>.
                        Sila isi secara manual.
                      </span>
                    </div>
                    <details className="bg-slate-950/60 rounded border border-rose-700/50">
                      <summary className="px-2 py-1 cursor-pointer font-semibold text-rose-200">
                        Teks PDF dikesan
                      </summary>
                      <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words px-2 py-1 font-mono text-[10px] text-slate-300">
                        {extractDiagnostic.preview}
                      </pre>
                    </details>
                  </div>
                )}

                {isExtractingKewpa7 ? (
                  <div className="py-4 text-center space-y-2">
                    <RefreshCw className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
                    <p className="text-xs text-slate-300 font-mono">
                      Mengekstrak data KEW.PA-7 ({extractProgress}%)...
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <label className="flex-1 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs cursor-pointer transition flex items-center justify-center gap-2">
                      <FileText className="w-4 h-4 text-amber-400" />
                      <span>Pilih Fail PDF KEW.PA-7</span>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleProcessKewpa7File(e.target.files[0]);
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={handleUseSampleKewpa7Pdf}
                      className="px-3 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>Uji Fail Contoh</span>
                    </button>
                  </div>
                )}
                <p className="text-[10px] text-slate-400 leading-tight">
                  Memuat naik fail KEW.PA-7 akan mengisi nama lokasi, kod ruang, pegawai bertanggungjawab, dan jumlah aset secara automatik ke dalam ruangan input di bawah.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jenis Lokasi *</label>
                  <select
                    value={jenisLokasi}
                    onChange={(e) => {
                      const jenis = e.target.value as 'BGN' | 'KAW';
                      setJenisLokasi(jenis);
                      setFormData((prev) => ({
                        ...prev,
                        // Tukar jenis = tukar kategori dalam kod lokasi.
                        kodRuang: prev.kodRuang
                          ? prev.kodRuang.replace(/\/\s*(BGN|KAW)\s*\//i, ` / ${jenis} / `)
                          : prev.kodRuang,
                        bangunan: jenis === 'KAW' ? '' : prev.bangunan,
                        aras: jenis === 'KAW' ? '' : prev.aras,
                        kategoriRuang:
                          jenis === 'KAW'
                            ? 'Luar Bangunan'
                            : deriveKategoriRuang(prev.nama || '') as LocationInfo['kategoriRuang'],
                      }));
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none bg-white font-medium"
                  >
                    <option value="BGN">Bangunan (BGN) — ada blok &amp; aras</option>
                    <option value="KAW">Luar Bangunan (KAW) — tiada blok &amp; aras</option>
                  </select>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    KEW.PA-7: <code>130101 / BGN / JKM1 / 01 / B09</code> atau{' '}
                    <code>130101 / KAW / 01</code>
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kod Lokasi KEW.PA-7 *</label>
                  <input
                    type="text"
                    required
                    value={formData.kodRuang || ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const segments = parseKodLokasi(raw);
                      const jenisChat = jenisKodLokasi(raw);
                      if (jenisChat) setJenisLokasi(jenisChat);
                      setFormData((prev) =>
                        raw.includes('/')
                          ? {
                              ...prev,
                              kodRuang: raw,
                              bangunan: segments.bangunan || (jenisChat === 'KAW' ? '' : prev.bangunan),
                              aras: segments.aras || (jenisChat === 'KAW' ? '' : prev.aras),
                              ...(jenisChat === 'KAW' ? { kategoriRuang: 'Luar Bangunan' as const } : {}),
                            }
                          : { ...prev, kodRuang: raw }
                      );
                    }}
                    placeholder="130101 / BGN / JKM1 / 01 / B09"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    {jenisLokasi === 'KAW'
                      ? 'Segmen: kod ruang / KAW / kod kawasan.'
                      : 'Segmen: kod ruang / kategori / bangunan / aras / bilik. Bangunan & Aras diisi automatik.'}
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jabatan Pemilik *</label>
                  <select
                    value={formData.jabatan || 'JTMK'}
                    onChange={(e) => {
                      const newDept = e.target.value;
                      setFormData((prev) => ({ ...prev, jabatan: newDept }));
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none font-medium"
                  >
                    {departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.id} - {dept.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Lokasi / Makmal / Ruang *</label>
                <input
                  type="text"
                  required
                  value={formData.nama || ''}
                  onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                  placeholder="cth: Makmal Kecerdasan Buatan & Pengkomputeran Awan"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
                />
              </div>

              {jenisLokasi === 'KAW' ? (
                <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
                  <strong>Luar Bangunan (KAW)</strong> — tiada Bangunan/Blok dan tiada Aras. Rekod ini
                  dikumpulkan di bawah <code>Luar Bangunan (KAW)</code> untuk tujuan peta &amp; laporan.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Bangunan / Blok *</label>
                    <input
                      type="text"
                      required
                      list="senarai-bangunan-kampus"
                      value={formData.bangunan || ''}
                      onChange={(e) => setFormData({ ...formData, bangunan: e.target.value })}
                      placeholder="cth: JKM1"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:border-amber-500 focus:outline-none"
                    />
                    <datalist id="senarai-bangunan-kampus">
                      {registeredBuildings.map((building) => (
                        <option key={building.id} value={building.nama} />
                      ))}
                    </datalist>
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Pilih bangunan berdaftar (ditanda pada Peta Bangunan) atau taip nama baharu.
                    </span>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Aras / Tingkat *</label>
                    <input
                      type="text"
                      required
                      value={formData.aras || ''}
                      onChange={(e) => setFormData({ ...formData, aras: e.target.value })}
                      placeholder="cth: Aras 1"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Bangunan &amp; aras diambil daripada kod ruang KEW.PA-7.
                    </span>
                  </div>
                </div>
              )}
              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h4 className="font-bold text-slate-800">
                    Maklumat Pegawai Penjaga Ruang
                    <span className="ml-2 font-mono text-[10px] font-bold text-slate-500">
                      {(formData.pegawaiBertanggungjawabList ?? []).length} penjaga
                    </span>
                  </h4>
                  <button
                    type="button"
                    onClick={tambahPenjaga}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Penjaga</span>
                  </button>
                </div>

                {(formData.pegawaiBertanggungjawabList ?? []).length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-[11px] italic text-slate-500">
                    Belum Dilantik — pilih pegawai daripada Direktori Pegawai. Ruang tanpa penjaga
                    dipaparkan sebagai <strong>Belum Dilantik</strong> dalam direktori.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(formData.pegawaiBertanggungjawabList ?? []).map((pegawai, index) => {
                      const terpilih = idPegawaiTerpilih(pegawai);
                      return (
                        <div
                          key={`${pegawai.id || pegawai.nama || 'penjaga'}-${index}`}
                          className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-500">
                              {index === 0 ? 'Penjaga Utama (KEW.PA-7)' : `Penjaga Tambahan ${index}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => buangPenjaga(index)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 hover:text-rose-700"
                              title="Buang penjaga ini"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Buang</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Pegawai Penjaga
                              </label>
                              <select
                                value={terpilih}
                                onChange={(e) => tetapkanPenjaga(index, e.target.value)}
                                className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:border-amber-500 focus:outline-none bg-white font-medium"
                              >
                                <option value="">— Pilih pegawai —</option>
                                {officers.map((officer) => {
                                  const sudahDipilih = (formData.pegawaiBertanggungjawabList ?? []).some(
                                    (lain, lainIndex) =>
                                      lainIndex !== index &&
                                      (lain.id === officer.id || lain.nama === officer.name)
                                  );
                                  return (
                                    <option
                                      key={officer.id || officer.email}
                                      value={officer.id || ''}
                                      disabled={sudahDipilih && officer.id !== terpilih}
                                    >
                                      {officer.name}
                                      {officer.role ? ` — ${officer.role}` : ''}
                                      {sudahDipilih && officer.id !== terpilih ? ' (sudah dipilih)' : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">Jawatan</label>
                              <input
                                type="text"
                                readOnly
                                value={pegawai.jawatan || ''}
                                placeholder="Diisi automatik daripada direktori"
                                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-slate-600 focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Emel Rasmi Pegawai
                              </label>
                              <input
                                type="text"
                                readOnly
                                value={pegawai.emel || ''}
                                placeholder="Diisi automatik daripada direktori"
                                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-slate-600 font-mono focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">No. Telefon</label>
                              <input
                                type="text"
                                readOnly
                                value={pegawai.tel || ''}
                                placeholder="Diisi automatik daripada direktori"
                                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-100 text-slate-600 font-mono focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <span className="text-[10px] text-slate-400 mt-2 block">
                  Diambil daripada Direktori Pegawai (jabatan &amp; peranan diselaraskan di sana).
                  Setiap penjaga disimpan sebagai lantikan <strong>Penyelia Lokasi</strong> bagi ruang ini.
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                  <Layers className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Bilangan aset:</strong> {editingLocation?.anggaranAset ?? 0} unit — diambil terus
                    daripada senarai aset KEW.PA-7. <strong>Status pemeriksaan</strong> ditetapkan oleh jadual
                    pemeriksaan, bukan di sini.
                  </span>
                </div>
              </div>

              {/* Lokasi dipaparkan melalui bangunan pada imej peta kampus — tiada GPS diperlukan. */}
              <div className="pt-3 border-t border-slate-200">
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-[11px] text-sky-900">
                  <Building className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <span>
                    Lokasi ruang dipaparkan melalui <strong>bangunan pada imej peta kampus</strong>{' '}
                    (Direktori Lokasi → Peta Bangunan). Tiada GPS atau peta luar diperlukan;
                    koordinat sedia ada dikekalkan untuk rekod KEW.PA-7.
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddEditModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition shadow-xs"
                >
                  {editingLocation ? 'Simpan Perubahan' : 'Daftar Lokasi'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
