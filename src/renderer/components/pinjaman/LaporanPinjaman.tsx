import { Fragment, useEffect, useState } from 'react';
import type { MutasiPinjamanHasil } from '../../../core/pinjamanMutasi.js';
import type { Pinjaman } from '../../../core/types.js';
import { pinjamanMutasiToHtml } from '../../../features/export/workbooks.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import { pesanError, PESAN_MUAT_GAGAL } from '../../../utils/pesanError.js';
import { api } from '../../lib/api.js';
import {
  alasanTombolNonaktif,
  Badge,
  Button,
  Card,
  ErrorBox,
  Field,
  Select,
  TextInput,
} from '../ui.js';
import { AksiCetakLaporan } from './AksiCetakLaporan.js';
import {
  labelBulanMutasi,
  labelStatusAngsuran,
  NAMA_BULAN_PENDEK,
  slugNamaFile,
} from './bantuan.js';

/**
 * UI-PJ05: efek `pinjamanMutasi` tinggal di komponen laporan. Karena komponen
 * ini hanya dipasang saat sub-tab Laporan aktif, tab Daftar tidak pernah
 * meminta data mutasi.
 */
function useMutasiPinjaman({
  pinjamanId,
  batas,
  list,
}: {
  pinjamanId: string;
  batas: { mulai: string; sampai: string } | null;
  /** Ikut memicu muat ulang saat daftar pinjaman berubah (mis. setelah bayar). */
  list: Pinjaman[];
}) {
  const [mutasi, setMutasi] = useState<MutasiPinjamanHasil | null>(null);
  const [mutasiBusy, setMutasiBusy] = useState(false);
  const [mutasiErr, setMutasiErr] = useState<string | null>(null);
  const mulai = batas?.mulai ?? null;
  const sampai = batas?.sampai ?? null;

  useEffect(() => {
    if (!pinjamanId || !mulai || !sampai) {
      setMutasi(null);
      setMutasiBusy(false);
      // UI-A26: error lama tidak menempel saat pinjaman/periode berubah atau
      // periode tidak valid — direset bersama hasilnya.
      setMutasiErr(null);
      return;
    }
    let aktif = true;
    setMutasiBusy(true);
    setMutasiErr(null);
    void (async () => {
      try {
        const hasil = await api.pinjamanMutasi({ pinjamanId, mulai, sampai });
        if (aktif) setMutasi(hasil);
      } catch (e) {
        if (aktif) {
          setMutasi(null);
          setMutasiErr(pesanError(e, PESAN_MUAT_GAGAL));
        }
      } finally {
        if (aktif) setMutasiBusy(false);
      }
    })();
    return () => {
      aktif = false;
    };
  }, [pinjamanId, mulai, sampai, list]);

  return { mutasi, mutasiBusy, mutasiErr };
}

export type LaporanPinjamanProps = {
  list: Pinjaman[];
  mutasiPinjamanId: string;
  mutasiTahun: string;
  mutasiBulan: string;
  mutasiBuka: Record<string, boolean>;
  batasMutasi: { mulai: string; sampai: string } | null;
  onPilihKartuHutang: (id: string) => void;
  onUbahTahun: (tahun: string) => void;
  onUbahBulan: (bulan: string) => void;
  onToggleBulan: (bulan: string) => void;
};

export function LaporanPinjaman({
  list,
  mutasiPinjamanId,
  mutasiTahun,
  mutasiBulan,
  mutasiBuka,
  batasMutasi,
  onPilihKartuHutang,
  onUbahTahun,
  onUbahBulan,
  onToggleBulan,
}: LaporanPinjamanProps) {
  const { mutasi, mutasiBusy, mutasiErr } = useMutasiPinjaman({
    pinjamanId: mutasiPinjamanId,
    batas: batasMutasi,
    list,
  });
  // T-PJ13: pencairan/saldo awal tercatat juga dihitung sebagai mutasi agar
  // bulan pencairan tidak dianggap "kosong".
  const adaMutasi =
    mutasi?.bulanan.some(
      (b) =>
        b.pembayaran.length > 0 ||
        b.pencairan !== 0 ||
        b.saldo_awal_tercatat !== 0,
    ) ?? false;
  const sebelumTanggalMulai = mutasi
    ? mutasi.periode.sampai < mutasi.pinjaman.tanggal_mulai
    : false;
  const ringkasanPeriode: [string, number][] = mutasi
    ? [
        ['Saldo awal periode', mutasi.saldo_awal_periode],
        ...(mutasi.total_pencairan !== 0
          ? [['Pencairan', mutasi.total_pencairan] as [string, number]]
          : []),
        ...(mutasi.total_saldo_awal_tercatat !== 0
          ? [
              [
                'Saldo awal tercatat',
                mutasi.total_saldo_awal_tercatat,
              ] as [string, number],
            ]
          : []),
        ['Pokok dibayar', mutasi.total_pokok],
        ['Bunga dibayar', mutasi.total_bunga],
        ['Denda dibayar', mutasi.total_denda],
        ['Total kas keluar', mutasi.total_kas_keluar],
        ['Saldo akhir periode', mutasi.saldo_akhir_periode],
      ]
    : [];

  return (
    /* UI-A07: jangkar gulir untuk tombol "Kartu utang" di daftar pinjaman;
        kartu mutasi berada jauh di bawah sehingga tanpa gulir klik terasa
        tidak bereaksi. scroll-mt-24 menambal header sticky aplikasi. */
    <div id="kartu-hutang" className="scroll-mt-24">
      <Card>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Kartu Utang / Mutasi Bulanan</h2>
            <p className="mt-1 max-w-3xl text-sm text-stone-600">
              Mutasi pokok, bunga, denda, dan kas keluar per bulan, dihitung
              dari jurnal pembayaran yang tertaut ke pinjaman.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="Pinjaman">
            <Select
              value={mutasiPinjamanId}
              disabled={list.length === 0}
              onChange={(e) => onPilihKartuHutang(e.target.value)}
            >
              {list.length === 0 && <option value="">Belum ada pinjaman</option>}
              {list.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.kreditur} — {formatRp(p.outstanding ?? p.sisa_pokok_awal)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tahun">
            <TextInput
              inputMode="numeric"
              maxLength={4}
              value={mutasiTahun}
              disabled={mutasiBusy}
              placeholder="cth: 2026"
              onChange={(e) => onUbahTahun(e.target.value.replace(/[^0-9]/g, ''))}
            />
          </Field>
          {/* UI-A26: label menyebut pilihan default secara eksplisit. */}
          <Field label="Bulan (Semua bulan = satu tahun penuh)">
            <Select
              value={mutasiBulan}
              disabled={mutasiBusy}
              onChange={(e) => onUbahBulan(e.target.value)}
            >
              <option value="">Semua bulan</option>
              {NAMA_BULAN_PENDEK.map((nama, i) => (
                <option key={nama} value={String(i + 1).padStart(2, '0')}>
                  {nama}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {!batasMutasi && (
          <p className="mt-2 text-sm font-semibold text-red-700">
            Tahun wajib 4 digit (1900–9999) dan bulan harus valid.
          </p>
        )}
        {mutasiBusy && <p className="mt-2 text-sm text-stone-500">Menghitung mutasi…</p>}
        <ErrorBox msg={mutasiErr} />

        {/* T-PJ02: cetak/simpan PDF kartu utang periode terpilih. */}
        <div className="mt-3">
          <AksiCetakLaporan
            judul={
              mutasi
                ? `KARTU UTANG — ${mutasi.pinjaman.kreditur}`
                : 'KARTU UTANG'
            }
            namaDasar={`kartu-utang-${slugNamaFile(
              mutasi?.pinjaman.kreditur ?? '',
            )}`}
            nonaktif={mutasiBusy || !mutasi}
            alasanNonaktif={
              mutasiBusy
                ? 'Kartu utang masih dihitung.'
                : 'Kartu utang belum tersedia untuk periode ini.'
            }
            buatBody={(kop) =>
              mutasi ? pinjamanMutasiToHtml(mutasi, kop) : ''
            }
          />
        </div>

        {/* UI-A26: empty state kartu utang — saat tidak ada pinjaman atau
            tidak ada mutasi pada periode terpilih, kartu tidak lagi kosong
            tanpa penjelasan. */}
        {!batasMutasi || mutasiBusy || mutasiErr ? null : !mutasiPinjamanId ? (
          <p className="mt-2 text-sm text-stone-500">
            Belum ada pinjaman. Kartu utang muncul setelah pinjaman dicatat.
          </p>
        ) : mutasi && sebelumTanggalMulai ? (
          <p className="mt-2 text-sm text-stone-500">
            Pinjaman belum mulai pada periode ini; saldo awal dan akhir 0.
          </p>
        ) : mutasi && !adaMutasi ? (
          <p className="mt-2 text-sm text-stone-500">
            Belum ada mutasi pada periode ini.
          </p>
        ) : null}

        {mutasi && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 text-[15px] md:grid-cols-4">
              {ringkasanPeriode.map(([label, nilai]) => (
                <div
                  key={String(label)}
                  className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2"
                >
                  <div className="text-helper text-stone-500">{label}</div>
                  <div className="font-semibold whitespace-nowrap">
                    {formatRp(Number(nilai))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm text-stone-600">
              {mutasi.pinjaman.kreditur} · {mutasi.periode.label} · sisa pokok
              seluruh riwayat <b>{formatRp(mutasi.outstanding)}</b>.
              Saldo akhir periode = saldo awal + pencairan + saldo awal tercatat
              − pokok dibayar; saldo berantai bulan ke bulan. Pencairan dan
              saldo awal tercatat hanya muncul pada bulan kejadiannya.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-[15px]">
                {/* UI-A21: caption sr-only tanpa mengubah tampilan. */}
                <caption className="sr-only">
                  Kartu hutang bulanan {mutasi.pinjaman.kreditur}
                </caption>
                <thead>
                  <tr className="border-b text-stone-500">
                    <th scope="col" className="py-2 pr-3">Bulan</th>
                    <th scope="col" className="py-2 pr-3 text-right">Saldo awal</th>
                    <th scope="col" className="py-2 pr-3 text-right">Pencairan</th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      Saldo awal tercatat
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">Pokok</th>
                    <th scope="col" className="py-2 pr-3 text-right">Bunga</th>
                    <th scope="col" className="py-2 pr-3 text-right">Denda</th>
                    <th scope="col" className="py-2 pr-3 text-right">Kas keluar</th>
                    <th scope="col" className="py-2 pr-3 text-right">Saldo akhir</th>
                    <th scope="col" className="py-2 pr-3">Jurnal</th>
                    <th scope="col" className="py-2">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {mutasi.bulanan.map((b) => (
                    <Fragment key={b.bulan}>
                      <tr className="border-b align-top last:border-0">
                        <td className="py-2 pr-3 font-semibold">
                          <div className="whitespace-nowrap">
                            {labelBulanMutasi(b.bulan)}
                          </div>
                          {b.catatan_saldo && (
                            <div className="max-w-56 text-helper font-normal text-stone-500">
                              {b.catatan_saldo}
                            </div>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {formatRp(b.saldo_awal)}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {b.pencairan !== 0 ? formatRp(b.pencairan) : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {b.saldo_awal_tercatat !== 0
                            ? formatRp(b.saldo_awal_tercatat)
                            : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {formatRp(b.pokok)}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {formatRp(b.bunga)}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {formatRp(b.denda)}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {formatRp(b.kas_keluar)}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap font-semibold">
                          {formatRp(b.saldo_akhir)}
                        </td>
                        <td className="py-2 pr-3 text-stone-600">
                          {b.jurnal_ids.length} jurnal
                        </td>
                        <td className="py-2">
                          {/* UI-A21: ekspander diumumkan pembaca layar dengan
                              aria-expanded dan mengaitkan konten via
                              aria-controls. */}
                          <Button
                            variant="ghost"
                            disabled={b.pembayaran.length === 0}
                            title={alasanTombolNonaktif({
                              alasan:
                                b.pembayaran.length === 0
                                  ? 'Belum ada pembayaran tercatat pada bulan ini.'
                                  : null,
                            })}
                            aria-expanded={Boolean(mutasiBuka[b.bulan])}
                            aria-controls={`pinjaman-mutasi-${b.bulan}`}
                            onClick={() => onToggleBulan(b.bulan)}
                          >
                            {mutasiBuka[b.bulan] ? 'Tutup' : 'Lihat jurnal'}
                          </Button>
                          {b.pembayaran.length === 0 && (
                            <span className="mt-1 block text-helper text-stone-500">
                              Belum ada pembayaran tercatat.
                            </span>
                          )}
                        </td>
                      </tr>
                      {mutasiBuka[b.bulan] && (
                        <tr className="border-b bg-stone-50 last:border-0">
                          {/* UI-A21: id konten yang dirujuk aria-controls. */}
                          <td
                            colSpan={11}
                            id={`pinjaman-mutasi-${b.bulan}`}
                            className="px-3 py-3"
                          >
                            <table className="w-full text-left text-sm">
                              <caption className="sr-only">
                                Rincian jurnal pembayaran bulan{' '}
                                {labelBulanMutasi(b.bulan)}
                              </caption>
                              <thead>
                                <tr className="text-stone-500">
                                  <th scope="col" className="py-1 pr-3">No. bukti</th>
                                  <th scope="col" className="py-1 pr-3">Tanggal jurnal</th>
                                  <th scope="col" className="py-1 pr-3">Tanggal catat</th>
                                  <th scope="col" className="py-1 pr-3 text-right">Pokok</th>
                                  <th scope="col" className="py-1 pr-3 text-right">Bunga</th>
                                  <th scope="col" className="py-1 pr-3 text-right">Denda</th>
                                  <th scope="col" className="py-1 text-right">Kas keluar</th>
                                </tr>
                              </thead>
                              <tbody>
                                {b.pembayaran.map((p) => (
                                  <tr key={p.pembayaran_id}>
                                    <td className="py-1 pr-3">
                                      {p.no_bukti || '(tanpa no. bukti)'}
                                    </td>
                                    <td className="py-1 pr-3 whitespace-nowrap">
                                      {formatTanggal(p.tanggal)}
                                    </td>
                                    <td className="py-1 pr-3 whitespace-nowrap">
                                      {p.tanggal_bayar === p.tanggal
                                        ? 'sama dengan jurnal'
                                        : formatTanggal(p.tanggal_bayar)}
                                    </td>
                                    <td className="py-1 pr-3 text-right">
                                      {formatRp(p.pokok)}
                                    </td>
                                    <td className="py-1 pr-3 text-right">
                                      {formatRp(p.bunga)}
                                    </td>
                                    <td className="py-1 pr-3 text-right">
                                      {formatRp(p.denda)}
                                    </td>
                                    <td className="py-1 text-right">
                                      {formatRp(p.kas_keluar)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-bold">Jadwal vs Realisasi</h3>
                <p className="mt-1 text-sm text-stone-600">
                  Jadwal adalah rencana perjanjian; realisasi dibaca dari jurnal
                  yang ditautkan ke angsuran. Selisih negatif berarti kurang bayar.
                  Jadwal tidak diubah oleh realisasi.
                </p>
              </div>
              {mutasi.jadwal.length > 0 && (
                <Badge
                  tone={
                    mutasi.jadwal.some((a) => !a.dibayar) ? 'amber' : 'green'
                  }
                >
                  {mutasi.jadwal.filter((a) => a.dibayar).length}/
                  {mutasi.jadwal.length} angsuran lunas
                </Badge>
              )}
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[15px]">
                {/* UI-A21: caption sr-only tanpa mengubah tampilan. */}
                <caption className="sr-only">
                  Jadwal vs realisasi angsuran {mutasi.pinjaman.kreditur}
                </caption>
                <thead>
                  <tr className="border-b text-stone-500">
                    <th scope="col" className="py-2 pr-3">Ke</th>
                    <th scope="col" className="py-2 pr-3">Jatuh tempo</th>
                    <th scope="col" className="py-2 pr-3">Status</th>
                    <th scope="col" className="py-2 pr-3 text-right">Pokok jadwal</th>
                    <th scope="col" className="py-2 pr-3 text-right">Bunga jadwal</th>
                    <th scope="col" className="py-2 pr-3 text-right">Pokok realisasi</th>
                    <th scope="col" className="py-2 pr-3 text-right">Bunga realisasi</th>
                    <th scope="col" className="py-2 pr-3 text-right">Selisih pokok</th>
                    <th scope="col" className="py-2 pr-3 text-right">Selisih bunga</th>
                    <th scope="col" className="py-2">Jurnal bayar</th>
                  </tr>
                </thead>
                <tbody>
                  {mutasi.jadwal.map((a) => (
                    <tr key={a.angsuran_id} className="border-b align-top last:border-0">
                      <td className="py-2 pr-3">{a.ke}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {formatTanggal(a.jatuh_tempo)}
                      </td>
                      <td className="py-2 pr-3">
                        {/* UI-A17: status turunan sama dengan Daftar (BELUM/
                            SEBAGIAN/LUNAS), bukan hanya dibayar penuh. */}
                        <Badge
                          tone={
                            a.status === 'LUNAS'
                              ? 'green'
                              : a.status === 'SEBAGIAN'
                                ? 'amber'
                                : 'stone'
                          }
                        >
                          {labelStatusAngsuran(a.status)}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">
                        {formatRp(a.pokok_jadwal)}
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">
                        {formatRp(a.bunga_jadwal)}
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">
                        {formatRp(a.pokok_realisasi)}
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">
                        {formatRp(a.bunga_realisasi)}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right whitespace-nowrap ${
                          a.selisih_pokok !== 0 ? 'font-semibold text-amber-800' : ''
                        }`}
                      >
                        {formatRp(a.selisih_pokok)}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right whitespace-nowrap ${
                          a.selisih_bunga !== 0 ? 'font-semibold text-amber-800' : ''
                        }`}
                      >
                        {formatRp(a.selisih_bunga)}
                      </td>
                      <td className="py-2 text-helper">
                        {a.jurnal_id ? (
                          <>
                            <div className="font-semibold text-stone-700">
                              {a.no_bukti || '(tanpa no. bukti)'}
                            </div>
                            <div>
                              {a.tanggal_jurnal
                                ? formatTanggal(a.tanggal_jurnal)
                                : '—'}
                            </div>
                            {a.jumlah_pembayaran > 1 && (
                              <div className="font-semibold text-amber-800">
                                dibayar dalam {a.jumlah_pembayaran} catatan pembayaran
                              </div>
                            )}
                            {a.tanggal_bayar && a.tanggal_bayar !== a.tanggal_jurnal && (
                              <div>catat: {formatTanggal(a.tanggal_bayar)}</div>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                  {mutasi.jadwal.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-4 text-center text-stone-500">
                        Tidak ada jadwal angsuran pada periode ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
