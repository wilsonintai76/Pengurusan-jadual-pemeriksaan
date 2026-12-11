/**
 * Perancangan perubahan lantikan ber-skop **LOCATION** (Penyelia Lokasi / Pemantau).
 *
 * Satu pegawai boleh menyelia berbilang ruang (cth. penyelia kolej kediaman: 300+ ruang),
 * jadi menyimpan dialog tidak boleh menamatkan lantikan ruang yang tidak disentuh.
 * Fungsi ini hanya menamatkan lantikan yang ruangnya dinyah-tanda dan menambah ruang baharu.
 */
export interface LantikanLokasi {
  id: string;
  roleId: string;
  scopeId: string | null;
}

export interface RancanganLokasi {
  /** Id lantikan sedia ada yang perlu ditamatkan. */
  tamat: string[];
  /** Pasangan peranan + ruang yang perlu dicipta. */
  tambah: Array<{ roleId: string; scopeId: string }>;
}

export function rancangPerubahanLokasi(
  sedia: LantikanLokasi[],
  dipilih: Record<string, string[]>
): RancanganLokasi {
  const tamat: string[] = [];

  sedia.forEach((item) => {
    const senarai = dipilih[item.roleId] ?? [];
    if (!item.scopeId || !senarai.includes(item.scopeId)) tamat.push(item.id);
  });

  const tambah: RancanganLokasi['tambah'] = [];
  Object.entries(dipilih).forEach(([roleId, senarai]) => {
    const ada = new Set(
      sedia.filter((item) => item.roleId === roleId).map((item) => item.scopeId ?? '')
    );
    senarai.forEach((scopeId) => {
      if (scopeId && !ada.has(scopeId)) tambah.push({ roleId, scopeId });
    });
  });

  return { tamat, tambah };
}

export interface LantikanSemak {
  id: string;
  roleId: string;
  scopeId: string | null;
}

/**
 * Perancang penamatan lantikan semasa menyimpan dialog pegawai.
 *
 * Lantikan ber-skop LOCATION diuruskan **hanya** oleh `rancangPerubahanLokasi`
 * (per ruang). Jika lantikan yang sama turut ditamatkan oleh gelung peranan
 * biasa, panggilan `end` kedua menerima `ALREADY_ENDED` (409) dan simpan gagal.
 */
export function rancangPenamatanLantikan(
  sedia: LantikanSemak[],
  ditanda: Record<string, boolean>,
  lokasiDipilih: Record<string, string[]>,
  opsyen: {
    skop: (roleId: string) => string | undefined;
    berubah: (item: LantikanSemak) => boolean;
  }
): RancanganLokasi {
  const tamatBukanLokasi = sedia
    .filter((item) => opsyen.skop(item.roleId) !== 'LOCATION')
    .filter((item) => !ditanda[item.roleId] || opsyen.berubah(item))
    .map((item) => item.id);

  const lokasiSedia = sedia.filter((item) => opsyen.skop(item.roleId) === 'LOCATION');
  const rancanganLokasi = rancangPerubahanLokasi(lokasiSedia, lokasiDipilih);

  return { tamat: [...tamatBukanLokasi, ...rancanganLokasi.tamat], tambah: rancanganLokasi.tambah };
}
