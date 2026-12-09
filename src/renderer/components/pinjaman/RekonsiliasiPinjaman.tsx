import type { HasilRekonsiliasiPinjaman } from '../../../core/pinjamanRekonsiliasi.js';
import type { Pinjaman } from '../../../core/types.js';
import { rekonsiliasiPinjamanToHtml } from '../../../features/export/workbooks.js';
import { formatRp } from '../../../utils/format.js';
import { Badge, Card, ErrorBox } from '../ui.js';
import { AksiCetakLaporan } from './AksiCetakLaporan.js';

export type RekonsiliasiPinjamanProps = {
  list: Pinjaman[];
  rekonsiliasi: HasilRekonsiliasiPinjaman[];
  rekonsiliasiBusy: boolean;
  rekonsiliasiErr: string | null;
  memuatDaftar: boolean;
  jumlahSelisihRekonsiliasi: number;
};

export function RekonsiliasiPinjaman({
  list,
  rekonsiliasi,
  rekonsiliasiBusy,
  rekonsiliasiErr,
  memuatDaftar,
  jumlahSelisihRekonsiliasi,
}: RekonsiliasiPinjamanProps) {
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Rekonsiliasi Pinjaman</h2>
          <p className="mt-1 max-w-3xl text-sm text-stone-600">
            Membandingkan sisa pokok menurut jurnal Utang Lain-lain (2050) dengan
            sisa pokok awal dikurangi pokok yang sudah dibayar. Hanya jurnal yang
            tertaut ke pinjaman ini yang dihitung.
          </p>
        </div>
        {/* UI-A26: saat masih memeriksa/memuat, tone netral — bukan hijau/
            amber dari hasil lama yang belum final. */}
        <Badge
          tone={
            rekonsiliasiBusy || memuatDaftar
              ? 'stone'
              : rekonsiliasi.length === 0
                ? 'stone'
                : jumlahSelisihRekonsiliasi > 0
                  ? 'amber'
                  : 'green'
          }
        >
          {/* UI-A14: selama daftar pinjaman masih dimuat, belum bisa
              diklaim "Semua cocok"; tanpa pinjaman pun tidak ada yang dicocokkan. */}
          {rekonsiliasiBusy
            ? 'Memeriksa…'
            : memuatDaftar
              ? 'Memuat…'
              : rekonsiliasi.length === 0
                ? 'Belum ada data'
                : jumlahSelisihRekonsiliasi > 0
                  ? `${jumlahSelisihRekonsiliasi} selisih`
                  : 'Semua cocok'}
        </Badge>
      </div>

      {rekonsiliasiBusy && (
        <p className="mt-2 text-sm text-stone-500">Menghitung rekonsiliasi…</p>
      )}
      <ErrorBox msg={rekonsiliasiErr} />

      {/* T-PJ02: cetak/simpan PDF hasil rekonsiliasi (baca-saja). */}
      <div className="mt-3">
        <AksiCetakLaporan
          judul="REKONSILIASI PINJAMAN"
          namaDasar="rekonsiliasi-pinjaman"
          nonaktif={
            rekonsiliasiBusy || memuatDaftar || rekonsiliasi.length === 0
          }
          alasanNonaktif={
            rekonsiliasiBusy || memuatDaftar
              ? 'Rekonsiliasi masih dimuat.'
              : 'Belum ada pinjaman LPD untuk direkonsiliasi.'
          }
          buatBody={(kop) => rekonsiliasiPinjamanToHtml(rekonsiliasi, kop)}
        />
      </div>

      {!rekonsiliasiBusy && rekonsiliasi.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[15px]">
            {/* UI-A21: caption sr-only tanpa mengubah tampilan. */}
            <caption className="sr-only">
              Rekonsiliasi saldo jurnal 2050 vs jadwal pinjaman
            </caption>
            <thead>
              <tr className="border-b text-stone-500">
                <th scope="col" className="py-2 pr-3">Kreditur</th>
                <th scope="col" className="py-2 pr-3 text-right">Saldo jurnal 2050</th>
                <th scope="col" className="py-2 pr-3 text-right">Jadwal</th>
                <th scope="col" className="py-2 pr-3 text-right">Selisih</th>
                <th scope="col" className="py-2 pr-3">Status</th>
                <th scope="col" className="py-2">Keterangan</th>
              </tr>
            </thead>
            <tbody>
              {rekonsiliasi.map((r) => {
                const p = list.find((x) => x.id === r.pinjaman_id);
                return (
                  <tr
                    key={r.pinjaman_id}
                    className="border-b align-top last:border-0"
                  >
                    <td className="py-2 pr-3">
                      <div className="font-semibold">
                        {p?.kreditur ?? 'Pinjaman tanpa nama'}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">
                      {formatRp(r.gl)}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">
                      {formatRp(r.jadwal)}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right whitespace-nowrap ${
                        r.cocok ? '' : 'font-semibold text-amber-800'
                      }`}
                    >
                      {formatRp(r.selisih)}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge tone={r.cocok ? 'green' : 'amber'}>
                        {r.cocok ? 'Cocok' : 'Selisih'}
                      </Badge>
                    </td>
                    <td className="py-2 text-sm text-stone-600">{r.pesan}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* UI-A14: jangan klaim kosong selama daftar pinjaman masih dimuat. */}
      {!rekonsiliasiBusy &&
        !memuatDaftar &&
        rekonsiliasi.length === 0 &&
        !rekonsiliasiErr && (
          <p className="mt-2 text-sm text-stone-500">
            Belum ada pinjaman LPD untuk direkonsiliasi.
          </p>
        )}

      {jumlahSelisihRekonsiliasi > 0 && (
        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[15px] text-amber-900">
          <p className="font-semibold">Ada selisih yang perlu diperiksa</p>
          <p className="mt-1">
            Selisih berarti sisa pokok menurut jurnal 2050 berbeda
            dengan sisa pokok menurut jadwal. Periksa jurnal pencairan, jurnal
            pembayaran (termasuk akun pokok dan keterkaitan pembayaran), atau
            Saldo Awal 2050. Aplikasi <b>tidak mengoreksi otomatis</b> dan
            tidak menyediakan tombol koreksi di sini; koreksi data lama dilakukan
            lewat jurnal koreksi oleh akuntan pendamping.
          </p>
        </div>
      )}
    </Card>
  );
}
