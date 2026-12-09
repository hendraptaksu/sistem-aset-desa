import type { Pinjaman, PinjamanAngsuran } from '../../../core/types.js';
import {
  jatuhTempoBerikutnya,
  ringkasanPinjaman,
  type AngsuranPerluDibayar as AngsuranPerluDibayarRingkasan,
} from '../../../core/pinjamanRingkasan.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import { tanggalLokal } from '../../../utils/tanggal.js';
import { Badge, Button, Card, ErrorBox } from '../ui.js';
import { labelStatusAngsuran } from './bantuan.js';

export type RingkasanPinjamanProps = {
  list: Pinjaman[];
  memuatDaftar: boolean;
  errDaftar: string | null;
  daftarSiap: boolean;
  sibukAksi: boolean;
  onCatatBaru: () => void;
  onBukaRekonsiliasi: () => void;
  onMulaiBayar: (pinjaman: Pinjaman, angsuran: PinjamanAngsuran) => void;
  onBukaDetail: (pinjaman: Pinjaman) => void;
};

function KartuKpi({
  label,
  nilai,
  keterangan,
}: {
  label: string;
  nilai: string;
  keterangan?: string;
}) {
  return (
    <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-3">
      <div className="text-helper text-stone-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-stone-900">{nilai}</div>
      {keterangan && <div className="mt-1 text-helper text-stone-500">{keterangan}</div>}
    </div>
  );
}

function BarisPerluDibayar({
  baris,
  sibuk,
  onMulaiBayar,
}: {
  baris: AngsuranPerluDibayarRingkasan;
  sibuk: boolean;
  onMulaiBayar: (pinjaman: Pinjaman, angsuran: PinjamanAngsuran) => void;
}) {
  const { pinjaman, angsuran, sisaPokok, sisaBunga, status } = baris;
  return (
    <tr className="border-b align-top last:border-0">
      <td className="py-2 pr-3">
        <div className="font-semibold">{pinjaman.kreditur}</div>
      </td>
      <td className="py-2 pr-3">{angsuran.ke}</td>
      <td className="py-2 pr-3 whitespace-nowrap">
        {formatTanggal(angsuran.jatuh_tempo)}
      </td>
      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatRp(sisaPokok)}</td>
      <td className="py-2 pr-3 text-right whitespace-nowrap">{formatRp(sisaBunga)}</td>
      <td className="py-2 pr-3">
        <Badge tone={status === 'SEBAGIAN' ? 'amber' : 'stone'}>
          {labelStatusAngsuran(status)}
        </Badge>
      </td>
      <td className="py-2">
        <Button
          variant="ghost"
          disabled={sibuk}
          onClick={() => onMulaiBayar(pinjaman, angsuran)}
        >
          Bayar
        </Button>
      </td>
    </tr>
  );
}

/**
 * UI-PJ06 — sub-tab Ringkasan: KPI, angsuran yang perlu dibayar bulan ini,
 * dan pinjaman aktif dengan tombol Detail. Seluruh angka diturunkan dari
 * `list` (outstanding + jadwal turunan), bukan perhitungan akuntansi baru.
 */
export function RingkasanPinjaman({
  list,
  memuatDaftar,
  errDaftar,
  daftarSiap,
  sibukAksi,
  onCatatBaru,
  onBukaRekonsiliasi,
  onMulaiBayar,
  onBukaDetail,
}: RingkasanPinjamanProps) {
  const ringkasan = ringkasanPinjaman(list, tanggalLokal());
  const belumAdaPinjaman = daftarSiap && list.length === 0;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Ringkasan Pinjaman LPD</h2>
            <p className="mt-1 max-w-3xl text-sm text-stone-600">
              Sisa pokok pinjaman aktif dan angsuran yang jatuh tempo bulan ini.
              Bayar langsung dari daftar di bawah tanpa membuka detail.
            </p>
          </div>
        </div>

        <ErrorBox msg={errDaftar} />

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <KartuKpi
            label="Total sisa pokok"
            nilai={daftarSiap ? formatRp(ringkasan.totalSisaPokok) : '—'}
            keterangan="Pinjaman aktif, bukan pinjaman dibatalkan"
          />
          <KartuKpi
            label="Pinjaman aktif"
            nilai={daftarSiap ? String(ringkasan.jumlahPinjamanAktif) : '—'}
          />
          <KartuKpi
            label="Jatuh tempo bulan ini/terlewat"
            nilai={daftarSiap ? String(ringkasan.jumlahAngsuranJatuhTempo) : '—'}
            keterangan="Angsuran belum lunas"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button disabled={sibukAksi} onClick={onCatatBaru}>
            Catat Pinjaman Baru
          </Button>
          <Button variant="ghost" disabled={sibukAksi} onClick={onBukaRekonsiliasi}>
            Periksa rekonsiliasi
          </Button>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Perlu dibayar</h2>
            <p className="mt-1 text-sm text-stone-600">
              Angsuran belum lunas dengan jatuh tempo sampai akhir bulan ini,
              termasuk yang sudah terlewat. Urut jatuh tempo.
            </p>
          </div>
          {daftarSiap && (
            <Badge tone={ringkasan.jumlahAngsuranJatuhTempo > 0 ? 'amber' : 'stone'}>
              {ringkasan.jumlahAngsuranJatuhTempo} angsuran
            </Badge>
          )}
        </div>

        {!daftarSiap ? (
          <p className="text-sm text-stone-500">
            {memuatDaftar ? 'Memuat ringkasan pinjaman…' : 'Ringkasan belum tersedia.'}
          </p>
        ) : belumAdaPinjaman ? (
          <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-4 text-center">
            <p className="text-stone-600">Belum ada pinjaman LPD.</p>
            <Button className="mt-3" onClick={onCatatBaru}>
              Catat Pinjaman Baru
            </Button>
          </div>
        ) : ringkasan.perluDibayar.length === 0 ? (
          <p className="text-sm text-stone-600">
            Tidak ada angsuran jatuh tempo bulan ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[15px]">
              <caption className="sr-only">
                Angsuran pinjaman yang perlu dibayar bulan ini
              </caption>
              <thead>
                <tr className="border-b text-stone-500">
                  <th scope="col" className="py-2 pr-3">Kreditur</th>
                  <th scope="col" className="py-2 pr-3">Ke</th>
                  <th scope="col" className="py-2 pr-3">Jatuh tempo</th>
                  <th scope="col" className="py-2 pr-3 text-right">Sisa pokok</th>
                  <th scope="col" className="py-2 pr-3 text-right">Sisa bunga</th>
                  <th scope="col" className="py-2 pr-3">Status</th>
                  <th scope="col" className="py-2">Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {ringkasan.perluDibayar.map((baris) => (
                  <BarisPerluDibayar
                    key={`${baris.pinjaman.id}:${baris.angsuran.id ?? baris.angsuran.ke}`}
                    baris={baris}
                    sibuk={sibukAksi}
                    onMulaiBayar={onMulaiBayar}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-3">
          <h2 className="text-lg font-bold">Pinjaman aktif</h2>
          <p className="mt-1 text-sm text-stone-600">
            Sisa pokok dan jatuh tempo berikutnya. Tombol Detail membuka
            halaman detail pinjaman di sub-tab Daftar.
          </p>
        </div>

        {!daftarSiap ? (
          <p className="text-sm text-stone-500">
            {memuatDaftar ? 'Memuat pinjaman aktif…' : 'Daftar pinjaman belum tersedia.'}
          </p>
        ) : ringkasan.pinjamanAktif.length === 0 ? (
          <p className="text-sm text-stone-600">Tidak ada pinjaman aktif.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[15px]">
              <caption className="sr-only">Pinjaman LPD aktif</caption>
              <thead>
                <tr className="border-b text-stone-500">
                  <th scope="col" className="py-2 pr-3">Kreditur</th>
                  <th scope="col" className="py-2 pr-3 text-right">Sisa pokok</th>
                  <th scope="col" className="py-2 pr-3">Jatuh tempo berikutnya</th>
                  <th scope="col" className="py-2">Tindakan</th>
                </tr>
              </thead>
              <tbody>
                {ringkasan.pinjamanAktif.map((pinjaman) => {
                  const berikutnya = jatuhTempoBerikutnya(pinjaman);
                  return (
                    <tr key={pinjaman.id} className="border-b align-top last:border-0">
                      <td className="py-2 pr-3 font-semibold">{pinjaman.kreditur}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">
                        {formatRp(pinjaman.outstanding ?? 0)}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {berikutnya ? formatTanggal(berikutnya) : 'Lunas'}
                      </td>
                      <td className="py-2">
                        <Button
                          variant="ghost"
                          disabled={sibukAksi}
                          onClick={() => onBukaDetail(pinjaman)}
                        >
                          Detail
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
