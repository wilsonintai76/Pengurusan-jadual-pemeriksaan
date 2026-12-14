import { dataApi } from './dataApi';
import type {
  Kewpa7Record,
  LocationInfo,
  PbacAuditLog,
  RingkasanPerubahanKewpa7,
  UserSession,
} from './types';

interface SimpanRekodKewpa7Deps {
  record: Kewpa7Record;
  createdLocation?: LocationInfo;
  currentUser: UserSession | null;
  setLocations: (updater: (prev: LocationInfo[]) => LocationInfo[]) => void;
  reloadFromD1: () => Promise<void>;
  addAuditLog: (log: Omit<PbacAuditLog, 'id' | 'timestamp'>) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

/**
 * Simpan KEW.PA-7 ke D1: upsert ruang ikut kod, selaraskan aset & penyelia,
 * pautkan dokumen R2, dan catat audit. Memulangkan ringkasan perubahan.
 */
export async function simpanRekodKewpa7({
  record,
  createdLocation,
  currentUser,
  setLocations,
  reloadFromD1,
  addAuditLog,
  showToast,
}: SimpanRekodKewpa7Deps): Promise<RingkasanPerubahanKewpa7> {
  let ringkasan: RingkasanPerubahanKewpa7 = {
    aset: { count: record.senaraiAset.length, ditambah: 0, dikemasKini: 0, sama: 0, dipadam: 0 },
    penjaga: null,
    adaPerubahan: false,
    mesej: 'Tiada perubahan data lokasi.',
  };

  if (createdLocation) {
    const assetPayload = (record.senaraiAset || []).map((asset) => ({
      noSiriPendaftaran: asset.noSiriPendaftaran,
      keteranganAset: asset.keteranganAset,
      tarikhPenempatan: asset.tarikhPenempatan,
      statusFizikal: asset.statusFizikal,
      kategori: asset.kategori,
    }));

    // KEW.PA-7 tanpa blok pegawai tidak sepatutnya mengosongkan penyelia sedia ada.
    const hasPegawai = (createdLocation.pegawaiBertanggungjawabList ?? []).some((officer) =>
      officer.nama?.trim()
    );
    const locationPayload: Partial<LocationInfo> = { ...createdLocation };
    if (!hasPegawai) {
      delete locationPayload.pegawaiBertanggungjawabList;
      delete locationPayload.penjaga;
      delete locationPayload.penjagaJawatan;
      delete locationPayload.penjagaEmel;
      delete locationPayload.penjagaTel;
    }

    // Pelayan melakukan upsert ikut kod lokasi: muat naik semula menimpa ruang sedia ada
    // (nama, bangunan/aras, aset, penyelia) tanpa mencipta ruang pendua.
    const { location: saved, penjaga } = await dataApi.locations.createWithChanges(
      locationPayload as LocationInfo
    );
    setLocations((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      return exists ? prev.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...prev];
    });

    const aset = await dataApi.locations.replaceAssets(saved.id, assetPayload);

    if (aset.ditolak > 0) {
      const contoh = (aset.contohDitolak ?? []).join(', ');
      showToast(
        `${aset.ditolak} baris aset diabaikan kerana No. Siri Pendaftaran bukan format KPT/PKS/H|I|R${contoh ? ` (cth. ${contoh})` : ''}.`,
        'info'
      );
    }

    if (record.r2Key) {
      await dataApi.kewpa7.linkDocument(record.r2Key, saved.id).catch(() => undefined);
    }

    // Muat semula senarai — kegagalan di sini tidak bermakna simpanan gagal.
    await reloadFromD1().catch(() => undefined);

    const asetBerubah = aset.ditambah + aset.dikemasKini + aset.dipadam > 0;
    const penjagaBerubah = penjaga
      ? penjaga.ditambah + penjaga.dikemasKini + penjaga.dipadam > 0
      : false;
    const adaPerubahan = asetBerubah || penjagaBerubah;

    const bahagianAset =
      `${aset.count} aset (${aset.ditambah} baharu, ${aset.dikemasKini} dikemas kini, ${aset.sama} sama, ${aset.dipadam} dipadam)` +
      (aset.ditolak > 0
        ? `; ${aset.ditolak} baris diabaikan (No. Siri bukan format KPT/PKS/H|I|R)`
        : '');
    const bahagianPenjaga = penjaga
      ? `penyelia: ${penjaga.ditambah} baharu, ${penjaga.dikemasKini} berubah, ${penjaga.dipadam} dipadam, ${penjaga.sama} sama`
      : 'penyelia: tidak disentuh (tiada pegawai dalam borang)';

    ringkasan = {
      aset,
      penjaga,
      adaPerubahan,
      mesej: adaPerubahan
        ? `data dikemas kini — ${bahagianAset}; ${bahagianPenjaga}.`
        : `tiada perubahan data (${bahagianAset}; ${bahagianPenjaga}).`,
    };
  }

  addAuditLog({
    userEmail: currentUser?.email || 'ppa@poliku.edu.my',
    action: 'kewpa7:upload_auto_extract',
    resourceId: record.id,
    decision: 'PERMIT',
    policyId: 'POL_KEWPA7_AUTOMATED_PREFILL',
    notes: `PPAJ/PPAU memuat naik KEW.PA-7 bagi ${record.lokasi} (${record.senaraiAset.length} unit aset). ${ringkasan.mesej}`,
  });

  showToast(
    `KEW.PA-7 (${record.lokasi}) disimpan — ${ringkasan.mesej}`,
    ringkasan.adaPerubahan ? 'info' : 'success'
  );

  return ringkasan;
}
