/**
 * Baris giliran KEW.PA-7 berbilang lokasi.
 *
 * Apabila satu lokasi gagal didaftar, pentadbir boleh **melangkau** lokasi itu dan
 * menyelesaikan lokasi lain dahulu, kemudian kembali kepadanya. Fungsi di sini
 * menentukan lokasi seterusnya yang perlu diproses dan ringkasan status.
 */

export type StatusGiliran = 'menunggu' | 'berjaya' | 'gagal' | 'dilangkau';

/** Indeks lokasi seterusnya yang masih `menunggu` selepas `dari`; `-1` jika tiada. */
export function cariSeterusnyaGiliran(
  status: Record<number, StatusGiliran>,
  dari: number,
  jumlah: number
): number {
  for (let i = Math.max(dari + 1, 0); i < jumlah; i += 1) {
    if ((status[i] ?? 'menunggu') === 'menunggu') return i;
  }
  return -1;
}

/** Kiraan setiap status bagi `jumlah` lokasi (status tiada = `menunggu`). */
export function kiraGiliran(
  status: Record<number, StatusGiliran>,
  jumlah: number
): Record<StatusGiliran, number> {
  const kiraan: Record<StatusGiliran, number> = {
    menunggu: 0,
    berjaya: 0,
    gagal: 0,
    dilangkau: 0,
  };
  for (let i = 0; i < jumlah; i += 1) {
    kiraan[status[i] ?? 'menunggu'] += 1;
  }
  return kiraan;
}

/** Benar jika masih ada lokasi gagal / dilangkau yang perlu dikembali. */
export function adaTertinggal(status: Record<number, StatusGiliran>, jumlah: number): boolean {
  const kiraan = kiraGiliran(status, jumlah);
  return kiraan.gagal > 0 || kiraan.dilangkau > 0;
}

/** Label bacaan bagi satu status giliran. */
export function labelStatus(status: StatusGiliran): string {
  switch (status) {
    case 'berjaya':
      return 'Tersimpan';
    case 'gagal':
      return 'Gagal';
    case 'dilangkau':
      return 'Dilangkau';
    default:
      return 'Belum diproses';
  }
}

/**
 * CSV senarai lokasi yang belum berjaya didaftar — supaya pentadbir boleh menyemak
 * KEW.PA-7 dan memuat naik setiap lokasi secara berasingan kemudian.
 */
export function binaCsvGiliran(
  entri: Array<{ data?: Record<string, any> }>,
  status: Record<number, StatusGiliran>,
  ralat: Record<number, string> = {},
  jabatanLalai = ''
): string {
  const baris: string[][] = [
    ['Bil', 'Kod Lokasi', 'Nama Lokasi', 'Jabatan', 'Bilangan Aset', 'Status', 'Sebab'],
  ];

  entri.forEach((item, index) => {
    const nilai = status[index] ?? 'menunggu';
    if (nilai === 'berjaya') return;

    const data = item.data ?? {};
    baris.push([
      String(index + 1),
      String(data.kodLokasi ?? ''),
      String(data.lokasi ?? ''),
      String(data.bahagian ?? jabatanLalai),
      String((data.senaraiAset ?? []).length),
      labelStatus(nilai),
      ralat[index] ?? '',
    ]);
  });

  return baris
    .map((row) => row.map((sel) => `"${String(sel).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}
