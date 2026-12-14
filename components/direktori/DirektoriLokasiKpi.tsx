interface StatistikLokasi {
  total: number;
  tanpaPenjaga: number;
  penyeliaUnik: number;
  berpenjaga: number;
  selesai: number;
  belum: number;
  sedang: number;
  belumDaftar: number;
  berjadual: number;
  totalAset: number;
}

interface DirektoriLokasiKpiProps {
  stats: StatistikLokasi;
  jumlahJabatan: number;
  jumlahBangunan: number;
  jumlahLuarBangunan: number;
  selectedStatus: string;
  statusTanpaJadual: string;
  onPilihStatus: (status: string) => void;
  onPaparTanpaPenyelia: () => void;
}

/** Kad KPI ringkasan Direktori Lokasi. */
export default function DirektoriLokasiKpi({
  stats,
  jumlahJabatan,
  jumlahBangunan,
  jumlahLuarBangunan,
  selectedStatus,
  statusTanpaJadual,
  onPilihStatus,
  onPaparTanpaPenyelia,
}: DirektoriLokasiKpiProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Jumlah Lokasi</span>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="text-2xl font-extrabold text-slate-900 font-mono">{stats.total}</span>
          <span className="text-xs text-slate-500">lokasi</span>
        </div>
        <span className="text-[10px] text-slate-400 mt-1 block">
          {jumlahJabatan} Jabatan / Unit
        </span>
        <button
          type="button"
          onClick={onPaparTanpaPenyelia}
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
          <span className="text-2xl font-extrabold text-indigo-700 font-mono">{jumlahBangunan}</span>
          <span className="text-xs text-indigo-600">blok</span>
        </div>
        <span className="text-[10px] text-slate-400 mt-1 block">
          {jumlahLuarBangunan > 0
            ? `+ ${jumlahLuarBangunan} lokasi Luar Bangunan (KAW)`
            : 'Mengikut kod KEW.PA-7'}
        </span>
      </div>

      <button
        type="button"
        onClick={() => onPilihStatus('Selesai Pemeriksaan')}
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
        onClick={() => onPilihStatus('Belum Mula')}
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
        onClick={() => onPilihStatus('Sedang Dijalankan')}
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
        onClick={() => onPilihStatus(statusTanpaJadual)}
        title={`Senaraikan ${stats.belumDaftar} lokasi yang belum mempunyai jadual pemeriksaan`}
        className={`text-left bg-white p-4 rounded-xl border shadow-2xs transition ${
          selectedStatus === statusTanpaJadual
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
  );
}
