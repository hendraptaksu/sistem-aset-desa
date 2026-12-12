import type { Pinjaman, PinjamanAngsuran, PinjamanBayar } from '../../../core/types.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import { Badge, Button, Card, ErrorBox } from '../ui.js';
import { Toast } from '../Toast.js';
import {
  ANOTASI_POKOK_LUNAS_BUNGA_BELUM,
  bolehKoreksiHeaderPinjaman,
  bolehKoreksiJadwalSisa,
  labelStatusAngsuran,
  pinjamanDibatalkan,
  sisaAngsuran,
  statusPinjaman,
  type FormBayar,
  type TargetPembatalan,
} from './bantuan.js';

export type DetailPinjamanProps = {
  pinjaman: Pinjaman | undefined;
  /** `undefined` = catatan pembayaran belum termuat. */
  pembayaran: PinjamanBayar[] | undefined;
  memuatDetail: boolean;
  errDetail: string | null;
  infoBatal: string | null;
  onTutupInfoBatal: () => void;
  bayar: FormBayar | null;
  bayarBusy: boolean;
  batalBusy: boolean;
  hapusBerjalanBusy: boolean;
  koreksiBusy: boolean;
  koreksiHeaderBusy: boolean;
  onTutup: () => void;
  onMulaiBayar: (pinjaman: Pinjaman, angsuran: PinjamanAngsuran) => void;
  onBukaPembatalan: (target: TargetPembatalan) => void;
  onBukaHapusBerjalan: (pinjaman: Pinjaman) => void;
  onBukaKoreksiJadwal: (pinjaman: Pinjaman) => void;
  onBukaKoreksiHeader: (pinjaman: Pinjaman) => void;
  onLihatKartuUtang: (id: string) => void;
};

const TONE_STATUS = {
  Aktif: 'green',
  Lunas: 'stone',
  Dibatalkan: 'red',
} as const;

/**
 * UI-PJ07 — halaman drill-down satu pinjaman. Menggantikan seluruh daftar di
 * panel Daftar sehingga tabel tidak pernah tumbuh karena jadwal/riwayat.
 * Aturan pembayaran, pembatalan, dan hapus berjalan sama dengan sebelumnya.
 */
export function DetailPinjaman({
  pinjaman: p,
  pembayaran,
  memuatDetail,
  errDetail,
  infoBatal,
  onTutupInfoBatal,
  bayar,
  bayarBusy,
  batalBusy,
  hapusBerjalanBusy,
  koreksiBusy,
  koreksiHeaderBusy,
  onTutup,
  onMulaiBayar,
  onBukaPembatalan,
  onBukaHapusBerjalan,
  onBukaKoreksiJadwal,
  onBukaKoreksiHeader,
  onLihatKartuUtang,
}: DetailPinjamanProps) {
  const jadwalTampil = p?.angsuran ?? [];
  const daftarBayar = pembayaran ?? [];
  const pembayaranAktif = daftarBayar.filter((b) => !b.dibatalkan);
  const pinjamanBatal = p ? pinjamanDibatalkan(p) : false;
  const status = p ? statusPinjaman(p) : null;
  const berikutnya = jadwalTampil.find((a) => sisaAngsuran(a).status !== 'LUNAS');
  const pembayaranBelumDimuat = pembayaran === undefined;
  const bolehBatalPencairan =
    Boolean(p) &&
    !pinjamanBatal &&
    Boolean(p?.jurnal_pencairan_id) &&
    !pembayaranBelumDimuat &&
    pembayaranAktif.length === 0 &&
    bayar?.pinjaman.id !== p?.id;
  // T-PJ01: hard delete hanya untuk BERJALAN tanpa pembayaran
  // (termasuk yang dibatalkan) dan tanpa jurnal apa pun.
  const bolehHapusBerjalan =
    Boolean(p) &&
    !pinjamanBatal &&
    !p?.jurnal_pencairan_id &&
    !pembayaranBelumDimuat &&
    daftarBayar.length === 0 &&
    bayar?.pinjaman.id !== p?.id;
  // T-PJ08: koreksi rencana jadwal sisa hanya bila baris dapat diganti berada
  // di akhir dan pembayaran sudah termuat (status terkunci pasti).
  const bolehKoreksiJadwal = p
    ? bolehKoreksiJadwalSisa(p, pembayaran)
    : false;
  // T-PJ11: koreksi header sisa pokok BERJALAN setelah ada pembayaran.
  const bolehKoreksiHeader = p
    ? bolehKoreksiHeaderPinjaman(p, pembayaran)
    : false;

  return (
    <Card>
      <div className="mb-3">
        <Button variant="ghost" onClick={onTutup}>
          ← Daftar Pinjaman
        </Button>
      </div>

      <ErrorBox msg={errDetail} />
      {infoBatal && (
        <Toast
          pesan={infoBatal}
          onTutup={onTutupInfoBatal}
          testId="pinjaman-batal-toast"
        />
      )}

      {!p ? (
        <p className="py-4 text-stone-500">
          {memuatDetail
            ? 'Memuat detail pinjaman…'
            : 'Detail pinjaman tidak tersedia. Kembali ke daftar lalu buka ulang.'}
        </p>
      ) : (
        <div id={`pinjaman-detail-${p.id}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Detail Pinjaman LPD</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-xl font-semibold text-stone-900">
                  {p.kreditur}
                </span>
                {status && <Badge tone={TONE_STATUS[status.status]}>{status.status}</Badge>}
                {status?.pokokLunasBungaBelum && (
                  <span className="text-helper font-semibold text-amber-800">
                    {ANOTASI_POKOK_LUNAS_BUNGA_BELUM}
                  </span>
                )}
              </div>
              {p.catatan && (
                <p className="mt-1 text-sm text-stone-600">{p.catatan}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {berikutnya && !pinjamanBatal && (
                <Button
                  disabled={bayarBusy || batalBusy}
                  onClick={() => onMulaiBayar(p, berikutnya)}
                >
                  Bayar angsuran
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => onLihatKartuUtang(p.id)}
              >
                Lihat kartu utang pinjaman ini
              </Button>
            </div>
          </div>

          <dl className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-stone-500">Tanggal mulai</dt>
              <dd className="font-semibold">{formatTanggal(p.tanggal_mulai)}</dd>
            </div>
            <div>
              <dt className="text-stone-500">Pokok awal</dt>
              <dd className="font-semibold">{formatRp(p.pokok_awal)}</dd>
              {!p.jurnal_pencairan_id && (
                <div className="text-helper font-normal text-stone-500">
                  sisa awal, bukan pokok awal
                </div>
              )}
            </div>
            <div>
              <dt className="text-stone-500">Sisa pokok</dt>
              <dd className="font-semibold">
                {formatRp(p.outstanding ?? p.sisa_pokok_awal)}
              </dd>
            </div>
            <div>
              <dt className="text-stone-500">Sumber jurnal</dt>
              <dd>
                <Badge tone={p.jurnal_pencairan_id ? 'green' : 'amber'}>
                  {p.jurnal_pencairan_id ? 'Dari pencairan' : 'Dari saldo awal'}
                </Badge>
                <div className="mt-1 text-helper text-stone-500">
                  {p.jurnal_pencairan_id
                    ? 'Jurnal pencairan otomatis'
                    : 'tanpa jurnal pencairan'}
                </div>
                {p.jurnal_batal_id && (
                  <div className="mt-1 text-helper text-stone-500">
                    Sudah ada jurnal balik
                  </div>
                )}
              </dd>
            </div>
          </dl>

          <section className="mt-4">
            <h3 className="font-semibold">Jadwal angsuran</h3>
            {memuatDetail && jadwalTampil.length === 0 ? (
              <p className="mt-2 text-stone-500">Memuat jadwal angsuran…</p>
            ) : jadwalTampil.length > 0 ? (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">
                    Jadwal angsuran {p.kreditur}
                  </caption>
                  <thead>
                    <tr className="text-stone-500">
                      <th scope="col" className="py-1 pr-3">Ke</th>
                      <th scope="col" className="py-1 pr-3">Jatuh tempo</th>
                      <th scope="col" className="py-1 pr-3 text-right">Pokok</th>
                      <th scope="col" className="py-1 pr-3 text-right">Bunga</th>
                      <th scope="col" className="py-1 pr-3">Status</th>
                      <th scope="col" className="py-1 pr-3">Catatan</th>
                      <th scope="col" className="py-1">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jadwalTampil.map((a) => {
                      const sisa = sisaAngsuran(a);
                      const jumlahBayar = pembayaranAktif.filter(
                        (b) => b.angsuran_id === a.id,
                      ).length;
                      return (
                        <tr key={a.id ?? a.ke}>
                          <td className="py-1 pr-3">{a.ke}</td>
                          <td className="py-1 pr-3 whitespace-nowrap">
                            {formatTanggal(a.jatuh_tempo)}
                          </td>
                          <td className="py-1 pr-3 text-right">
                            {formatRp(a.pokok)}
                          </td>
                          <td className="py-1 pr-3 text-right">
                            {formatRp(a.bunga)}
                          </td>
                          <td className="py-1 pr-3">
                            <Badge
                              tone={
                                sisa.status === 'LUNAS'
                                  ? 'green'
                                  : sisa.status === 'SEBAGIAN'
                                    ? 'amber'
                                    : 'stone'
                              }
                            >
                              {labelStatusAngsuran(sisa.status)}
                            </Badge>
                            <div className="mt-1 text-helper text-stone-600">
                              <div>
                                Pokok dibayar {formatRp(sisa.pokokDibayar)} · sisa{' '}
                                {formatRp(sisa.sisaPokok)}
                              </div>
                              <div>
                                Bunga dibayar {formatRp(sisa.bungaDibayar)} · sisa{' '}
                                {formatRp(sisa.sisaBunga)}
                              </div>
                              {jumlahBayar > 0 && (
                                <div>{jumlahBayar} catatan pembayaran</div>
                              )}
                            </div>
                            {a.tanggal_bayar && (
                              <div className="mt-1 text-helper text-stone-500">
                                {formatTanggal(a.tanggal_bayar)}
                              </div>
                            )}
                          </td>
                          <td className="py-1">{a.catatan || '—'}</td>
                          <td className="py-1">
                            {sisa.status === 'LUNAS' || pinjamanBatal ? (
                              <span className="text-helper text-stone-500">
                                {pinjamanBatal ? 'Pinjaman dibatalkan' : 'Sudah lunas'}
                              </span>
                            ) : (
                              <Button
                                variant="ghost"
                                disabled={bayarBusy || batalBusy}
                                onClick={() => onMulaiBayar(p, a)}
                              >
                                {sisa.status === 'SEBAGIAN' ? 'Lanjut Bayar' : 'Bayar Angsuran'}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-2 text-stone-500">Belum ada jadwal angsuran.</p>
            )}
          </section>

          <div className="mt-4 rounded-lg border border-stone-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">Riwayat pembayaran</h3>
                <p className="text-sm text-stone-600">
                  Setiap pembayaran memiliki jurnal sendiri; pembatalan
                  menyimpan jurnal balik dan tidak menghapus riwayat.
                </p>
              </div>
              <Badge tone="stone">
                {/* UI-A14: jumlah catatan hanya setelah data pembayaran
                    benar-benar termuat. */}
                {memuatDetail
                  ? 'Memuat…'
                  : !pembayaranBelumDimuat
                    ? `${daftarBayar.length} catatan`
                    : '—'}
              </Badge>
            </div>
            {/* UI-A14: saat memuat tampilkan status memuat, bukan klaim
                "belum ada pembayaran"; saat gagal muat detail, jangan klaim
                kosong — errDetail sudah tampil di atas halaman detail. */}
            {memuatDetail && pembayaranBelumDimuat ? (
              <p className="mt-2 text-sm text-stone-500">
                Memuat riwayat pembayaran…
              </p>
            ) : daftarBayar.length > 0 ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">
                    Riwayat pembayaran {p.kreditur}
                  </caption>
                  <thead>
                    <tr className="text-stone-500">
                      <th scope="col" className="py-1 pr-3">Tanggal</th>
                      <th scope="col" className="py-1 pr-3">Angsuran</th>
                      <th scope="col" className="py-1 pr-3 text-right">Pokok</th>
                      <th scope="col" className="py-1 pr-3 text-right">Bunga</th>
                      <th scope="col" className="py-1 pr-3 text-right">Kas keluar</th>
                      <th scope="col" className="py-1 pr-3">Status</th>
                      <th scope="col" className="py-1">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daftarBayar.map((b) => (
                      <tr key={b.id} className="border-t align-top">
                        <td className="py-1 pr-3 whitespace-nowrap">
                          {formatTanggal(b.tanggal)}
                        </td>
                        <td className="py-1 pr-3">
                          {b.angsuran_id == null
                            ? 'Tanpa jadwal'
                            : (() => {
                                const ke = jadwalTampil.find(
                                  (a) => a.id === b.angsuran_id,
                                )?.ke;
                                return ke
                                  ? `Ke-${ke}`
                                  : 'Angsuran tidak ditemukan';
                              })()}
                        </td>
                        <td className="py-1 pr-3 text-right">{formatRp(b.pokok)}</td>
                        <td className="py-1 pr-3 text-right">{formatRp(b.bunga)}</td>
                        <td className="py-1 pr-3 text-right">{formatRp(b.kas_keluar)}</td>
                        <td className="py-1 pr-3">
                          {b.dibatalkan ? (
                            <>
                              <Badge tone="red">Dibatalkan</Badge>
                              <div className="mt-1 text-xs text-stone-500">
                                Sudah ada jurnal balik
                              </div>
                            </>
                          ) : (
                            <span className="text-xs text-stone-600">
                              Aktif, jurnal otomatis
                            </span>
                          )}
                        </td>
                        <td className="py-1">
                          {!b.dibatalkan && !pinjamanBatal && (
                            <Button
                              variant="ghost"
                              disabled={
                                batalBusy ||
                                bayarBusy ||
                                bayar?.pinjaman.id === p.id
                              }
                              onClick={() =>
                                onBukaPembatalan({
                                  jenis: 'pembayaran',
                                  pinjaman: p,
                                  pembayaran: b,
                                })
                              }
                            >
                              Batalkan catatan pembayaran
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !pembayaranBelumDimuat ? (
              <p className="mt-2 text-sm text-stone-500">
                Belum ada pembayaran tercatat.
              </p>
            ) : null}
            <div className="mt-3 border-t pt-3">
              {bolehKoreksiJadwal && (
                <div className="mb-3 flex flex-wrap items-start gap-2">
                  <Button
                    variant="ghost"
                    disabled={batalBusy || bayarBusy || koreksiBusy}
                    onClick={() => onBukaKoreksiJadwal(p)}
                  >
                    Koreksi jadwal sisa
                  </Button>
                  <p className="text-helper text-stone-500">
                    Hanya rencana angsuran yang berubah. Jurnal, pembayaran, dan
                    sisa pokok tetap; baris yang sudah dibayar terkunci.
                  </p>
                </div>
              )}
              {bolehKoreksiHeader && (
                <div className="mb-3 flex flex-wrap items-start gap-2">
                  <Button
                    variant="ghost"
                    disabled={
                      batalBusy ||
                      bayarBusy ||
                      koreksiHeaderBusy ||
                      bayar?.pinjaman.id === p.id
                    }
                    onClick={() => onBukaKoreksiHeader(p)}
                  >
                    Koreksi header
                  </Button>
                  <p className="text-helper text-stone-500">
                    Hanya sisa pokok awal, kreditur, dan catatan yang berubah.
                    Jurnal, pembayaran, dan GL 2050 tidak disentuh; bila 2050
                    tidak cocok, selesaikan lewat Wizard Koreksi Saldo Awal.
                  </p>
                </div>
              )}
              {bolehBatalPencairan ? (
                <Button
                  variant="danger-outline"
                  disabled={batalBusy || bayarBusy}
                  onClick={() => onBukaPembatalan({ jenis: 'pencairan', pinjaman: p })}
                >
                  Batalkan catatan pencairan
                </Button>
              ) : p.jurnal_pencairan_id && !pinjamanBatal ? (
                <p className="text-sm text-stone-500">
                  Pencairan dapat dibatalkan setelah tidak ada pembayaran aktif.
                </p>
              ) : !p.jurnal_pencairan_id ? (
                pinjamanBatal ? (
                  <p className="text-sm text-stone-500">
                    Pinjaman sudah dibatalkan.
                  </p>
                ) : bolehHapusBerjalan ? (
                  <div className="flex flex-wrap items-start gap-2">
                    <Button
                      variant="danger-outline"
                      disabled={
                        batalBusy ||
                        bayarBusy ||
                        hapusBerjalanBusy
                      }
                      onClick={() => onBukaHapusBerjalan(p)}
                    >
                      Hapus pinjaman berjalan
                    </Button>
                    <p className="text-helper text-stone-500">
                      Hanya untuk salah ketik saat input. Pinjaman
                      yang sudah punya pembayaran atau jurnal tidak
                      dapat dihapus. Saldo Awal 2050 tidak ikut
                      berubah; koreksi lewat Wizard Koreksi Saldo
                      Awal bila perlu.
                    </p>
                  </div>
                ) : pembayaranBelumDimuat ? (
                  <p className="text-sm text-stone-500">
                    Memuat catatan pembayaran…
                  </p>
                ) : bayar?.pinjaman.id === p.id ? (
                  <p className="text-sm text-stone-500">
                    Tutup form pembayaran angsuran yang sedang
                    terbuka sebelum menghapus pinjaman.
                  </p>
                ) : (
                  <p className="text-sm text-stone-500">
                    Pinjaman berjalan ini sudah memiliki catatan
                    pembayaran (termasuk yang dibatalkan). Histori
                    tidak bisa dihapus; batalkan atau benahi
                    catatan pembayaran lebih dulu.
                  </p>
                )
              ) : null}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
