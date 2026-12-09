import React from 'react';
import { formatJulatTarikhMY } from '@/lib/tarikh';
import { ringkasLaporan, teksDokumen } from '@/lib/praJkpak';
import {
  binaLaporanPemeriksaan,
  normalisasiPematuhanElemen,
  terbitTahapPematuhan,
} from '@/lib/laporanPemeriksaan';
import { InspectionSchedule } from '@/lib/types';

interface PrintAreaProps {
  mode: 'kewpa10' | 'praJkpak' | 'laporanPemeriksaan';
  schedules: InspectionSchedule[];
  /** Tahun sesi aktif (lalai tahun semasa). */
  tahun?: string;
  /** Nama institusi untuk kepala laporan pemeriksaan. */
  namaInstitusi?: string;
}

export default function PrintArea({
  mode,
  schedules,
  tahun,
  namaInstitusi,
}: PrintAreaProps) {
  const currentYear = Number(tahun) || new Date().getFullYear();

  if (mode === 'laporanPemeriksaan') {
    const schedule = schedules[0];
    if (!schedule) {
      return (
        <div id="printArea" className="p-6 text-center text-xs text-gray-600">
          Tiada jadual dipilih untuk laporan pemeriksaan.
        </div>
      );
    }

    const laporan = binaLaporanPemeriksaan(schedule, { namaInstitusi });

    return (
      <div id="printArea" className="font-sans text-black leading-relaxed p-6 bg-white">
        <div className="text-center border-b-2 border-black pb-3 mb-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-600">
            Kerajaan Malaysia
          </p>
          <h2 className="text-lg font-bold uppercase tracking-wider m-0">
            {laporan.institusi}
          </h2>
          <h3 className="text-base font-bold m-1 uppercase">
            Laporan Pemeriksaan Aset Alih & Senarai Semak Pematuhan
          </h3>
          <p className="text-xs text-gray-700 m-0">
            Berdasarkan Pekeliling Perbendaharaan AM 2.4 • Tahun {laporan.tahun}
          </p>
        </div>

        <section className="mb-4">
          <h4 className="mb-1.5 border-l-4 border-black bg-gray-100 px-2 py-1 text-[11px] font-bold uppercase">
            1. Maklumat Am Pemeriksaan
          </h4>
          <table className="w-full border-collapse text-[11px]">
            <tbody>
              <tr>
                <td className="w-40 py-0.5 font-semibold">No. Rujukan Jadual</td>
                <td className="w-3 py-0.5">:</td>
                <td className="py-0.5 font-mono">{laporan.kod}</td>
              </tr>
              <tr>
                <td className="py-0.5 font-semibold">Jabatan / Unit</td>
                <td className="py-0.5">:</td>
                <td className="py-0.5">{laporan.jabatan}</td>
              </tr>
              <tr>
                <td className="py-0.5 font-semibold">Lokasi / Ruang</td>
                <td className="py-0.5">:</td>
                <td className="py-0.5">{laporan.lokasi}</td>
              </tr>
              <tr>
                <td className="py-0.5 font-semibold">Tarikh Pemeriksaan</td>
                <td className="py-0.5">:</td>
                <td className="py-0.5">{laporan.tarikh}</td>
              </tr>
              <tr>
                <td className="align-top py-0.5 font-semibold">Pegawai Pemeriksa</td>
                <td className="align-top py-0.5">:</td>
                <td className="py-0.5">
                  1. {laporan.pemeriksa[0].nama} ({laporan.pemeriksa[0].gred})<br />
                  2. {laporan.pemeriksa[1].nama} ({laporan.pemeriksa[1].gred})
                </td>
              </tr>
              <tr>
                <td className="py-0.5 font-semibold">Pengesah</td>
                <td className="py-0.5">:</td>
                <td className="py-0.5">
                  {laporan.pengesah.nama} ({laporan.pengesah.tarikh})
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="mb-4">
          <h4 className="mb-1.5 border-l-4 border-black bg-gray-100 px-2 py-1 text-[11px] font-bold uppercase">
            2. Ringkasan Status Penggunaan Aset (KEW.PA-11)
          </h4>
          <table className="w-full border-collapse border border-black text-center text-[10px]">
            <thead>
              <tr className="bg-gray-800 text-white">
                <th className="border border-black p-1 text-left">Keterangan</th>
                <th className="border border-black p-1">Daftar</th>
                <th className="border border-black p-1">Diperiksa</th>
                <th className="border border-black p-1">%</th>
                <th className="border border-black p-1">A</th>
                <th className="border border-black p-1">B</th>
                <th className="border border-black p-1">C</th>
                <th className="border border-black p-1">D</th>
                <th className="border border-black p-1">E</th>
                <th className="border border-black p-1">F</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-gray-50 font-bold">
                <td className="border border-black p-1.5 text-left">Jumlah Aset Alih</td>
                <td className="border border-black p-1.5">{laporan.jumlahDaftar}</td>
                <td className="border border-black p-1.5">{laporan.jumlahDiperiksa}</td>
                <td className="border border-black p-1.5">{laporan.peratus}</td>
                {(['A', 'B', 'C', 'D', 'E', 'F'] as const).map((kod) => (
                  <td key={kod} className="border border-black p-1.5">
                    {laporan.pecahan[kod]}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </section>

        <section className="mb-4">
          <h4 className="mb-1.5 border-l-4 border-black bg-gray-100 px-2 py-1 text-[11px] font-bold uppercase">
            3. Penemuan Berdasarkan Elemen Pemeriksaan (PP AM 2.4)
          </h4>
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-gray-800 text-left text-white">
                <th className="border border-black p-1.5 w-1/3">Elemen Pemeriksaan</th>
                <th className="border border-black p-1.5 w-24 text-center">Status</th>
                <th className="border border-black p-1.5">Catatan / Penemuan</th>
              </tr>
            </thead>
            <tbody>
              {laporan.elemen.map((item) => (
                <tr key={item.kunci}>
                  <td className="border border-black p-1.5 align-top">
                    <strong>
                      {item.kod} {item.label}
                    </strong>
                    <span className="block text-[9px] text-gray-600">{item.keterangan}</span>
                  </td>
                  <td className="border border-black p-1.5 text-center align-top font-bold">
                    {item.status}
                  </td>
                  <td className="border border-black p-1.5 align-top">
                    {item.catatan || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mb-4">
          <h4 className="mb-1.5 border-l-4 border-black bg-gray-100 px-2 py-1 text-[11px] font-bold uppercase">
            4. Syor & Cadangan Tindakan Penambahbaikan
          </h4>
          <p className="whitespace-pre-line pl-1 text-[11px]">{laporan.syor}</p>
        </section>

        <section className="mb-6">
          <h4 className="mb-1.5 border-l-4 border-black bg-gray-100 px-2 py-1 text-[11px] font-bold uppercase">
            5. Rumusan Pemeriksa
          </h4>
          <p className="text-justify text-[11px]">{laporan.rumusan}</p>
        </section>

        <div className="mt-8 border-t border-black pt-3 text-[11px]">
          <p className="mb-6 font-bold uppercase">Disediakan oleh Pegawai Pemeriksa:</p>
          <div className="mb-6 flex justify-between gap-8">
            {laporan.pemeriksa.map((pegawai, idx) => (
              <div key={pegawai.nama} className="w-1/2">
                <div className="mb-1 h-12 w-4/5 border-b border-dotted border-black"></div>
                <p className="m-0 font-bold uppercase">({pegawai.nama})</p>
                <p className="m-0 text-[10px] text-gray-700">{pegawai.gred}</p>
                <p className="m-0 text-[10px] text-gray-700">Pemeriksa {idx + 1}</p>
              </div>
            ))}
          </div>
          <p className="mb-6 font-bold uppercase">Disahkan oleh:</p>
          <div className="w-1/2">
            <div className="mb-1 h-12 w-4/5 border-b border-dotted border-black"></div>
            <p className="m-0 font-bold uppercase">({laporan.pengesah.nama})</p>
            <p className="m-0 text-[10px] text-gray-700">Tarikh: {laporan.pengesah.tarikh}</p>
          </div>
        </div>

        <p className="mt-6 border-t border-gray-300 pt-2 text-[9px] text-gray-500">
          Lampiran Eksekutif kepada Borang KEW.PA-11 / KEW.PA-12 — selaras Pekeliling Perbendaharaan
          AM 2.4
        </p>
      </div>
    );
  }

  if (mode === 'kewpa10') {
    return (
      <div id="printArea" className="font-sans text-black leading-relaxed p-6 bg-white">
        <div className="text-center border-b-2 border-black pb-3 mb-4">
          <h2 className="text-lg font-bold uppercase tracking-wider m-0">
            POLITEKNIK KUCHING SARAWAK
          </h2>
          <h3 className="text-base font-bold m-1">
            JADUAL PEMERIKSAAN ASET ALIH KERAJAAN TAHUNAN (KEW.PA-10)
          </h3>
          <p className="text-xs text-gray-700 m-0">
            TAKWIM PEMERIKSAAN FIZIKAL 100% BERPANDUKAN 1PP AM 2.4 BAB C (SESI {currentYear})
          </p>
        </div>

        <table className="w-full border-collapse text-xs border border-black mb-6">
          <thead>
            <tr className="bg-gray-100 font-bold uppercase text-[10px]">
              <th className="border border-black p-2 text-center w-10">Bil</th>
              <th className="border border-black p-2 text-left">No. Rujukan Jadual</th>
              <th className="border border-black p-2 text-left">Jabatan & Lokasi Ruang</th>
              <th className="border border-black p-2 text-center w-12">Siri</th>
              <th className="border border-black p-2 text-left">Kategori & Unit</th>
              <th className="border border-black p-2 text-center">Tarikh Rancangan</th>
              <th className="border border-black p-2 text-left">Pegawai Pemeriksa Dilantik</th>
              <th className="border border-black p-2 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {schedules.map((s, idx) => (
              <tr key={s.id}>
                <td className="border border-black p-2 text-center font-mono">{idx + 1}</td>
                <td className="border border-black p-2 font-mono">{s.kod || '-'}</td>
                <td className="border border-black p-2">
                  <strong>{s.jabatan}</strong> - {s.lokasi}
                </td>
                <td className="border border-black p-2 text-center font-mono font-bold">
                  {s.siri ?? '-'}
                </td>
                <td className="border border-black p-2">
                  {s.kategori} ({s.kuantiti} unit)
                </td>
                <td className="border border-black p-2 text-center font-mono text-[11px]">
                  {formatJulatTarikhMY(s.tarikhMula, s.tarikhTamat)}
                </td>
                <td className="border border-black p-2 text-[11px]">
                  1. {s.pemeriksa1 || 'Belum dituntut'}<br />
                  2. {s.pemeriksa2 || 'Belum dituntut'}
                </td>
                <td className="border border-black p-2 text-center font-semibold">
                  {s.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Signature Section */}
        <div className="mt-8 flex justify-between text-xs pt-4">
          <div>
            <p>Disediakan Oleh:</p>
            <div className="h-14"></div>
            <p className="border-t border-black w-56 font-bold pt-1">
              Pegawai Aset (UAP)<br />
              Politeknik Kuching Sarawak
            </p>
          </div>

          <div>
            <p>Diluluskan Oleh:</p>
            <div className="h-14"></div>
            <p className="border-t border-black w-56 font-bold pt-1">
              Pengarah<br />
              Politeknik Kuching Sarawak
            </p>
          </div>
        </div>
      </div>
    );
  }

  // mode === 'praJkpak'
  const selesai = schedules.filter((s) => s.status === 'Selesai' && s.laporanPraJkpak);

  return (
    <div id="printArea" className="font-sans text-black leading-relaxed p-6 bg-white">
      <div className="text-center border-b-2 border-black pb-3 mb-4">
        <h2 className="text-lg font-bold uppercase tracking-wider m-0">
          POLITEKNIK KUCHING SARAWAK
        </h2>
        <h3 className="text-base font-bold m-1 uppercase">
          KERTAS PEMBENTANGAN MESYUARAT PRA-JKPAK (SESI {currentYear})
        </h3>
        <p className="text-xs text-gray-700 m-0">
          KOMPILASI DAPATAN PEMERIKSAAN FIZIKAL ASET ALIH KERAJAAN (KEW.PA-11) & PEMATUHAN 1PP AM 2.4
        </p>
      </div>

      <table className="w-full border-collapse text-[11px] border border-black mb-6">
        <thead>
          <tr className="bg-gray-100 font-bold uppercase text-[9px]">
            <th className="border border-black p-1.5 text-center w-8">Bil</th>
            <th className="border border-black p-1.5 text-left">Lokasi / Jabatan</th>
            <th className="border border-black p-1.5 text-left">Pegawai Pemeriksa</th>
            <th className="border border-black p-1.5 text-center w-9">A</th>
            <th className="border border-black p-1.5 text-center w-9">B</th>
            <th className="border border-black p-1.5 text-center w-9">C</th>
            <th className="border border-black p-1.5 text-center w-9">D</th>
            <th className="border border-black p-1.5 text-center w-9">E</th>
            <th className="border border-black p-1.5 text-center w-9">F</th>
            <th className="border border-black p-1.5 text-left">Dokumen Sokongan (C–F) & Justifikasi B</th>
            <th className="border border-black p-1.5 text-left">Syor Pemeriksa Pra-JKPAK</th>
            <th className="border border-black p-1.5 text-left w-24">Pematuhan Elemen (PP AM 2.4)</th>
          </tr>
        </thead>
        <tbody>
          {selesai.length === 0 ? (
            <tr>
              <td colSpan={12} className="border border-black p-6 text-center text-xs">
                Tiada rekod pemeriksaan selesai untuk dibentangkan.
              </td>
            </tr>
          ) : (
            selesai.map((item, idx) => {
              const ringkasan = ringkasLaporan(item.laporanPraJkpak);
              const { pecahan } = ringkasan;
              return (
                <tr key={item.id}>
                  <td className="border border-black p-1.5 text-center font-mono">{idx + 1}</td>
                  <td className="border border-black p-1.5">
                    <strong>{item.jabatan}</strong><br />
                    <span>{item.lokasi}</span>
                  </td>
                  <td className="border border-black p-1.5 text-[10px]">
                    1. {item.pemeriksa1}<br />
                    2. {item.pemeriksa2}
                  </td>
                  <td className="border border-black p-1.5 text-center font-mono font-bold">
                    {pecahan.A}
                  </td>
                  <td className="border border-black p-1.5 text-center font-mono font-bold">
                    {pecahan.B}
                  </td>
                  <td className="border border-black p-1.5 text-center font-mono font-bold">
                    {pecahan.C}
                  </td>
                  <td className="border border-black p-1.5 text-center font-mono font-bold">
                    {pecahan.D}
                  </td>
                  <td className="border border-black p-1.5 text-center font-mono font-bold">
                    {pecahan.E}
                  </td>
                  <td className="border border-black p-1.5 text-center font-mono font-bold text-red-700">
                    {pecahan.F}
                  </td>
                  <td className="border border-black p-1.5 text-[9px]">
                    {ringkasan.dokumen.length === 0 && !ringkasan.sebabTidakDigunakan ? (
                      <span className="text-gray-500">Tiada dokumen diperlukan</span>
                    ) : (
                      <div className="space-y-0.5">
                        {ringkasan.dokumen.map((dokumen) => (
                          <div key={dokumen.kod}>
                            <strong>{dokumen.kod}</strong> ({dokumen.bilangan}) {dokumen.jenisDokumen}:{' '}
                            <span>{teksDokumen(dokumen)}</span>
                          </div>
                        ))}
                        {ringkasan.sebabTidakDigunakan && (
                          <div>
                            <strong>B</strong> sebab: <span>{ringkasan.sebabTidakDigunakan}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="border border-black p-1.5 text-[10px]">
                    {ringkasan.cadangan || 'Tiada syor khas.'}
                  </td>
                  <td className="border border-black p-1.5 text-[9px]">
                    {!ringkasan.elemenLengkap ? (
                      <span className="text-gray-500">Belum dinilai</span>
                    ) : (
                      (() => {
                        const elemen = normalisasiPematuhanElemen(ringkasan.pematuhanElemen);
                        const tahap =
                          ringkasan.tahapPematuhan ?? terbitTahapPematuhan(elemen);
                        return (
                          <>
                            <strong>{tahap}</strong>
                            <br />
                            F: {elemen.fizikal.status}
                            <br />
                            R: {elemen.rekod.status}
                            <br />
                            P: {elemen.penyimpanan.status}
                          </>
                        );
                      })()
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      {/* Signature Section */}
      <div className="mt-8 flex justify-between text-xs pt-4">
        <div>
          <p>Disediakan Oleh:</p>
          <div className="h-14"></div>
          <p className="border-t border-black w-64 font-bold pt-1">
            Ketua Pegawai Pemeriksa Aset<br />
            Politeknik Kuching Sarawak
          </p>
        </div>

        <div>
          <p>Disahkan & Dipengerusikan Oleh:</p>
          <div className="h-14"></div>
          <p className="border-t border-black w-64 font-bold pt-1">
            Pengerusi Mesyuarat Pra-JKPAK<br />
            Timbalan Pengarah / Pegawai Pengawal
          </p>
        </div>
      </div>
    </div>
  );
}
