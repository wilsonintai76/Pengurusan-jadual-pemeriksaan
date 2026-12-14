import type { Kewpa7Isu, Kewpa7StatusSemakan, UserSession } from '@/lib/types';

/** Baris aset yang diabaikan kerana No. Siri Pendaftaran bukan format KPT/PKS/H|I|R. */
export interface AsetDiabaikanInfo {
  jumlah: number;
  contoh: string[];
}

/** Satu lokasi dalam baris giliran KEW.PA-7 berbilang lokasi. */
export interface Kewpa7QueueItem {
  data: any;
  matched: { id: string; kodRuang: string; nama: string; jabatan?: string } | null;
  semakan: { status: Kewpa7StatusSemakan; isu: Kewpa7Isu[] } | null;
  diabaikan?: AsetDiabaikanInfo | null;
}

/** Kumpulan pegawai dalam pemilih Pegawai Bertanggungjawab. */
export interface Kewpa7OfficerGroup {
  id: string;
  label: string;
  people: UserSession[];
}
