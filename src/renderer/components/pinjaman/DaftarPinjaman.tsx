import { Fragment } from 'react';
import type { Pinjaman, PinjamanAngsuran, PinjamanBayar } from '../../../core/types.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import {
  alasanTombolNonaktif,
  Badge,
  Button,
  Card,
  ErrorBox,
  InfoBox,
} from '../ui.js';
import {
  labelStatusAngsuran,
  pinjamanDibatalkan,
  sisaAngsuran,
  type FormBayar,
  type TargetPembatalan,
} from './bantuan.js';

export type DaftarPinjamanProps = {
  list: Pinjaman[];
  memuatDaftar: boolean;
  errDaftar: string | null;
  daftarSiap: boolean;
  detail: Record<string, Pinjaman>;
  pembayaran: Record<string, PinjamanBayar[]>;
  detailId: string;
  detailBusy: string;
  errDetail: string | null;
  infoBayar: string | null;
  infoBatal: string | null;
  bayar: FormBayar | null;
  bayarBusy: boolean;
  batalBusy: boolean;
  hapusBerjalanBusy: boolean;
  sibukAksiDaftar: boolean;
  mutasiPinjamanId: string;
  labelAkun: (kode: string) => string;
  onToggleDetail: (id: string) => void;
  onMulaiBayar: (pinjaman: Pinjaman, angsuran: PinjamanAngsuran) => void;
  onPilihKartuHutang: (id: string) => void;
  onBukaPembatalan: (target: TargetPembatalan) => void;
  onBukaHapusBerjalan: (pinjaman: Pinjaman) => void;
  /** UI-PJ02: CTA di empty state membuka wizard catat pinjaman. */
  onCatatBaru: () => void;
};

export function DaftarPinjaman({
  list,
  memuatDaftar,
  errDaftar,
  daftarSiap,
  detail,
  pembayaran,
  detailId,
  detailBusy,
  errDetail,
  infoBayar,
  infoBatal,
  bayar,
  bayarBusy,
  batalBusy,
  hapusBerjalanBusy,
  sibukAksiDaftar,
  mutasiPinjamanId,
  labelAkun,
  onToggleDetail,
  onMulaiBayar,
  onPilihKartuHutang,
  onBukaPembatalan,
  onBukaHapusBerjalan,
  onCatatBaru,
}: DaftarPinjamanProps) {
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Daftar Pinjaman LPD</h2>
          <p className="mt-1 text-sm text-stone-600">
            Sisa pokok dihitung dari sisa pokok awal dikurangi pokok
            yang sudah dibayar menurut jurnal. Jadwal adalah rencana, bukan saldo.
          </p>
        </div>
        {/* UI-A14: jumlah pinjaman hanya diklaim setelah daftar termuat. */}
        <Badge tone="stone">
          {memuatDaftar ? 'Memuat…' : errDaftar ? '—' : `${list.length} pinjaman`}
        </Badge>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[15px]">
          {/* UI-A21: caption sr-only tanpa mengubah tampilan. */}
          <caption className="sr-only">Daftar pinjaman dan sisa pokok</caption>
          <thead>
            <tr className="border-b text-stone-500">
              <th scope="col" className="py-2 pr-3">Tanggal mulai</th>
              <th scope="col" className="py-2 pr-3">Kreditur / LPD</th>
              <th scope="col" className="py-2 pr-3">Kas</th>
              {/* T-PJ05: mode BERJALAN mengisi kolom ini dengan sisa awal,
                  jadi header menyebut keduanya. */}
              <th scope="col" className="py-2 pr-3 text-right">
                Pokok awal / sisa
              </th>
              <th scope="col" className="py-2 pr-3 text-right">Sisa awal</th>
              <th scope="col" className="py-2 pr-3 text-right">Sisa pokok</th>
              <th scope="col" className="py-2 pr-3">Sumber jurnal</th>
              <th scope="col" className="py-2">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {memuatDaftar && (
              <tr>
                <td colSpan={8} className="py-4 text-center text-stone-500">
                  Memuat daftar pinjaman…
                </td>
              </tr>
            )}
            {!memuatDaftar && errDaftar && (
              <tr>
                <td colSpan={8} className="py-2">
                  {/* UI-A14: gagal muat daftar tampil di kartu ini sendiri,
                      bukan di kartu form. */}
                  <ErrorBox msg={errDaftar} />
                </td>
              </tr>
            )}
            {daftarSiap && list.map((p) => {
              const d = detail[p.id];
              const jadwalTampil = d?.angsuran ?? p.angsuran ?? [];
              const daftarBayar = pembayaran[p.id] ?? [];
              const pembayaranAktif = daftarBayar.filter((b) => !b.dibatalkan);
              const pinjamanBatal = pinjamanDibatalkan(p);
              const bolehBatalPencairan =
                !pinjamanBatal &&
                Boolean(p.jurnal_pencairan_id) &&
                pembayaran[p.id] !== undefined &&
                pembayaranAktif.length === 0 &&
                bayar?.pinjaman.id !== p.id;
              // T-PJ01: hard delete hanya untuk BERJALAN tanpa pembayaran
              // (termasuk yang dibatalkan) dan tanpa jurnal apa pun.
              const bolehHapusBerjalan =
                !pinjamanBatal &&
                !p.jurnal_pencairan_id &&
                pembayaran[p.id] !== undefined &&
                daftarBayar.length === 0 &&
                bayar?.pinjaman.id !== p.id;
              return (
                <Fragment key={p.id}>
                  {/* UI-A26: pinjaman dibatalkan direduksi seluruh barisnya
                      (pola opacity seperti tabel laporan lain); badge
                      DIBATALKAN tetap terbaca. */}
                  <tr
                    className={`border-b align-top last:border-0 ${
                      pinjamanBatal ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {formatTanggal(p.tanggal_mulai)}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-semibold">{p.kreditur}</div>
                      {pinjamanBatal && (
                        <Badge tone="red">Dibatalkan</Badge>
                      )}
                      {p.catatan && (
                        <div className="text-helper text-stone-500">{p.catatan}</div>
                      )}
                    </td>
                    <td className="py-2 pr-3">{labelAkun(p.akun_kas)}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">
                      {formatRp(p.pokok_awal)}
                      {/* T-PJ05: untuk mode BERJALAN, kolom ini berisi sisa
                          awal (bukan pokok awal semula); beri anotasi teks
                          agar tidak menyesatkan, bukan hanya warna. */}
                      {!p.jurnal_pencairan_id && (
                        <div className="text-helper font-normal text-stone-500">
                          sisa awal, bukan pokok awal
                        </div>
                      )}
                    </td>
                    {/* "Sisa awal" pinjaman dibatalkan bukan angka yang masih
                        berlaku — tampilkan abu/netral agar tidak dibaca
                        sebagai saldo aktif. */}
                    <td
                      className={
                        pinjamanBatal
                          ? 'py-2 pr-3 text-right whitespace-nowrap text-stone-500'
                          : 'py-2 pr-3 text-right whitespace-nowrap'
                      }
                    >
                      {formatRp(p.sisa_pokok_awal)}
                    </td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap">
                      {formatRp(p.outstanding ?? p.sisa_pokok_awal)}
                    </td>
                    <td className="py-2 pr-3">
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
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1">
                        {/* UI-A21: ekspander diumumkan pembaca layar dengan
                            aria-expanded dan mengaitkan konten via
                            aria-controls. */}
                        <Button
                          variant="ghost"
                          aria-expanded={detailId === p.id}
                          aria-controls={`pinjaman-jadwal-${p.id}`}
                          disabled={sibukAksiDaftar}
                          title={alasanTombolNonaktif({ sibuk: sibukAksiDaftar })}
                          onClick={() => void onToggleDetail(p.id)}
                        >
                          {detailId === p.id ? 'Tutup jadwal' : 'Lihat jadwal'}
                        </Button>
                        {/* UI-A07: tombol pinjaman yang kartunya sedang
                            tampil disorot agar jelas kartu milik baris mana;
                            pilihan lain otomatis kembali ke ghost. */}
                        <Button
                          variant={mutasiPinjamanId === p.id ? 'primary' : 'ghost'}
                          disabled={sibukAksiDaftar}
                          title={alasanTombolNonaktif({ sibuk: sibukAksiDaftar })}
                          onClick={() => onPilihKartuHutang(p.id)}
                        >
                          Kartu utang
                        </Button>
                      </div>
                    </td>
                  </tr>
                  {detailId === p.id && (
                    <tr className="border-b bg-stone-50 last:border-0">
                      {/* UI-A21: id konten yang dirujuk aria-controls
                          tombol "Lihat jadwal". */}
                      <td colSpan={8} id={`pinjaman-jadwal-${p.id}`} className="px-3 py-3">
                        {/* UI-A06: jangkar gulir + banner hasil aksi seksi
                            detail (gagal muat, bayar angsuran, pembatalan). */}
                        <div id={`pinjaman-detail-${p.id}`}>
                          <ErrorBox msg={errDetail} />
                          {infoBayar && (
                            <InfoBox className="mb-2">{infoBayar}</InfoBox>
                          )}
                          {infoBatal && (
                            <InfoBox className="mb-2">{infoBatal}</InfoBox>
                          )}
                        </div>
                        {detailBusy === p.id ? (
                          <p className="text-stone-500">Memuat jadwal…</p>
                        ) : jadwalTampil.length > 0 ? (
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
                        ) : (
                          <p className="text-stone-500">Belum ada jadwal angsuran.</p>
                        )}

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
                              {/* UI-A14: jumlah catatan hanya setelah data
                                  pembayaran benar-benar termuat. */}
                              {detailBusy === p.id
                                ? 'Memuat…'
                                : pembayaran[p.id] !== undefined
                                  ? `${daftarBayar.length} catatan`
                                  : '—'}
                            </Badge>
                          </div>
                          {/* UI-A14: saat memuat tampilkan status memuat,
                              bukan klaim "belum ada pembayaran"; saat gagal
                              muat detail, jangan klaim kosong — errDetail
                              sudah tampil di jangkar atas seksi detail. */}
                          {detailBusy === p.id ? (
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
                          ) : pembayaran[p.id] !== undefined ? (
                            <p className="mt-2 text-sm text-stone-500">
                              Belum ada pembayaran tercatat.
                            </p>
                          ) : null}
                          <div className="mt-3 border-t pt-3">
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
                                    dapat dihapus.
                                  </p>
                                </div>
                              ) : pembayaran[p.id] === undefined ? (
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

                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {daftarSiap && list.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-stone-500">
                  <p>Belum ada pinjaman LPD.</p>
                  <Button className="mt-3" onClick={onCatatBaru}>
                    Catat Pinjaman Baru
                  </Button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
