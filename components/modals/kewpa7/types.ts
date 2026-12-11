import type { Kewpa7Isu, Kewpa7StatusSemakan, UserSession } from '@/lib/types';

/** Satu lokasi dalam baris giliran KEW.PA-7 berbilang lokasi. */
export interface Kewpa7QueueItem {
  data: any;
  matched: { id: string; kodRuang: string; nama: string; jabatan?: string } | null;
  semakan: { status: Kewpa7StatusSemakan; isu: Kewpa7Isu[] } | null;
}

/** Kumpulan pegawai dalam pemilih Pegawai Bertanggungjawab. */
export interface Kewpa7OfficerGroup {
  id: string;
  label: string;
  people: UserSession[];
}
