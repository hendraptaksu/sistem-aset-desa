import type { Pinjaman } from '../../../core/types.js';
import type { Coa } from '../../../db/coa.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import type { InfoKoreksiHeaderPinjamanApi } from '../../lib/api.js';
import {
  ALASAN_SIBUK,
  Badge,
  Button,
  CurrencyInput,
  ErrorBox,
  Field,
  Modal,
  Select,
  TextArea,
  TextInput,
} from '../ui.js';
import {
  AKUN_DENDA_PINJAMAN_UI,
  type BarisJadwal,
} from './bantuan.js';

export type ModalKoreksiHeaderProps = {
  target: Pinjaman;
  /** Angka baca-saja; `null` saat masih dimuat/gagal. */
  info: InfoKoreksiHeaderPinjamanApi | null;
  infoBusy: boolean;
  sisaPokok: number;
  kreditur: string;
  catatan: string;
  /** T-PJ14: akun bunga terpilih (tanpa 5050); kosong bila data lama 5050. */
  akunBunga: string;
  bungaList: Coa[];
  alasan: string;
  /** Baris pengganti untuk seluruh baris yang belum terkunci. */
  jadwal: BarisJadwal[];
  tenor: string;
  mulai: string;
  bunga: number;
  catatanBaris: string;
  perluKonfirmasiPeriode: boolean;
  konfirmasiPeriodeTertutup: boolean;
  alasanPeriodeTertutup: string;
  /** Butuh centang sadar (pembayaran aktif / baris pengganti bunga saja). */
  perluKonfirmasiUbah: boolean;
  konfirmasiUbahHeader: boolean;
  err: string | null;
  busy: boolean;
  onTutup: () => void;
  onSisaPokok: (nominal: number) => void;
  onKreditur: (nilai: string) => void;
  onCatatan: (nilai: string) => void;
  onAkunBunga: (nilai: string) => void;
  onAlasan: (nilai: string) => void;
  onTenor: (nilai: string) => void;
  onMulai: (nilai: string) => void;
  onBunga: (nominal: number) => void;
  onCatatanBaris: (nilai: string) => void;
  onKonfirmasiPeriodeTertutup: (nilai: boolean) => void;
  onAlasanPeriodeTertutup: (nilai: string) => void;
  onKonfirmasiUbahHeader: (nilai: boolean) => void;
  onUbahBaris: (i: number, patch: Partial<BarisJadwal>) => void;
  onTambahBaris: () => void;
  onHapusBaris: (i: number) => void;
  onGenerate: () => void;
  onSimpan: () => void;
};

/**
 * T-PJ11 — modal koreksi header pinjaman BERJALAN setelah ada pembayaran.
 *
 * v1 hanya mengubah `sisa_pokok_awal`, kreditur, dan catatan. `pokok_awal`
 * dan `tanggal_mulai` tidak dapat diubah dari sini. Jurnal, pembayaran, dan
 * GL 2050 tidak disentuh; bila 2050 tidak lagi cocok, modal menampilkan status
 * "Perlu koreksi 2050" dan mengarahkan ke Wizard Koreksi Saldo Awal.
 */
export function ModalKoreksiHeader({
  target,
  info,
  infoBusy,
  sisaPokok,
  kreditur,
  catatan,
  akunBunga,
  bungaList,
  alasan,
  jadwal,
  tenor,
  mulai,
  bunga,
  catatanBaris,
  perluKonfirmasiPeriode,
  konfirmasiPeriodeTertutup,
  alasanPeriodeTertutup,
  perluKonfirmasiUbah,
  konfirmasiUbahHeader,
  err,
  busy,
  onTutup,
  onSisaPokok,
  onKreditur,
  onCatatan,
  onAkunBunga,
  onAlasan,
  onTenor,
  onMulai,
  onBunga,
  onCatatanBaris,
  onKonfirmasiPeriodeTertutup,
  onAlasanPeriodeTertutup,
  onKonfirmasiUbahHeader,
  onUbahBaris,
  onTambahBaris,
  onHapusBaris,
  onGenerate,
  onSimpan,
}: ModalKoreksiHeaderProps) {
  const totalPokokTerkunci = info?.total_pokok_terkunci ?? 0;
  const sisaPengganti = Math.max(0, sisaPokok - totalPokokTerkunci);
  const dapatDiganti = info?.jumlah_baris_dapat_diganti ?? 0;
  const perluJadwal =
    Boolean(info) && dapatDiganti > 0 && sisaPokok !== (info?.sisa_pokok_awal ?? 0);
  const totalJadwal = jadwal.reduce((s, r) => s + (r.pokok || 0), 0);
  const cocokJadwal =
    !perluJadwal ||
    (jadwal.length > 0 && totalJadwal === sisaPengganti);
  const outstandingBaru = info
    ? sisaPokok - info.total_pokok_dibayar_aktif
    : null;
  const proyeksiOutstandingTotal =
    info && outstandingBaru !== null
      ? info.outstanding_pinjaman - info.outstanding + outstandingBaru
      : null;
  const proyeksiSelisih =
    info && proyeksiOutstandingTotal !== null
      ? info.gl_2050 - proyeksiOutstandingTotal
      : null;
  const perlu2050 = proyeksiSelisih !== null && proyeksiSelisih !== 0;
  const keAwal =
    info?.terkunci.reduce((maks, a) => Math.max(maks, a.ke), 0) ?? 0;
  const tanggalMinimal =
    info?.terkunci.reduce(
      (maks, a) => (a.jatuh_tempo > maks ? a.jatuh_tempo : maks),
      '',
    ) ?? '';

  const bolehSimpan =
    !busy &&
    !infoBusy &&
    Boolean(info) &&
    alasan.trim().length >= 5 &&
    akunBunga.trim() !== '' &&
    Number.isSafeInteger(sisaPokok) &&
    sisaPokok > 0 &&
    sisaPokok <= (info?.pokok_awal ?? 0) &&
    (outstandingBaru ?? -1) >= 0 &&
    cocokJadwal &&
    (!konfirmasiPeriodeTertutup ||
      alasanPeriodeTertutup.trim().length >= 5) &&
    (!perluKonfirmasiUbah || konfirmasiUbahHeader);

  return (
    <Modal
      judul="Koreksi header pinjaman"
      deskripsi={
        <div className="space-y-2">
          <p>
            Koreksi <b>sisa pokok awal</b>, kreditur, catatan, dan akun bunga
            pinjaman <b>sudah berjalan</b> yang sudah memiliki pembayaran. Hanya
            header dan rencana jadwal yang berubah; jurnal, catatan pembayaran,
            akun 2050, dan Saldo Awal tidak disentuh.
          </p>
          <p>
            Mengganti akun bunga (mis. dari <b>5050</b> ke <b>5063</b>) tidak
            mengubah jurnal pembayaran lama. <b>pokok_awal</b> dan tanggal mulai
            tidak dapat diubah dari modal ini. Bila GL 2050 tidak lagi sama
            dengan total outstanding pinjaman, selesaikan lewat{' '}
            <b>Wizard Koreksi Saldo Awal</b>.
          </p>
        </div>
      }
      onTutup={onTutup}
      sibuk={busy}
      lebar="4xl"
    >
      <div className="space-y-4">
        {infoBusy || !info ? (
          <p className="text-sm text-stone-600">
            {infoBusy
              ? 'Memuat angka header dan 2050…'
              : 'Angka header belum termuat. Tutup modal lalu buka ulang.'}
          </p>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Sisa pokok awal baru (Rp)">
                <CurrencyInput
                  value={sisaPokok}
                  disabled={busy}
                  ariaLabel="Sisa pokok awal baru"
                  onChange={onSisaPokok}
                />
              </Field>
              <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
                <p>
                  Sisa pokok awal sekarang:{' '}
                  <b>{formatRp(info.sisa_pokok_awal)}</b>
                </p>
                <p className="text-stone-600">
                  Pokok awal (batas atas): {formatRp(info.pokok_awal)}
                </p>
                <p className="text-stone-600">
                  Outstanding sekarang: {formatRp(info.outstanding)}
                </p>
                {outstandingBaru !== null && (
                  <p className="mt-1">
                    Outstanding setelah koreksi:{' '}
                    <b>{formatRp(outstandingBaru)}</b>
                  </p>
                )}
              </div>
              <Field label="Kreditur/LPD">
                <TextInput
                  value={kreditur}
                  disabled={busy}
                  maxLength={200}
                  onChange={(e) => onKreditur(e.target.value)}
                />
              </Field>
              <Field label="Catatan pinjaman">
                <TextInput
                  value={catatan}
                  disabled={busy}
                  maxLength={1000}
                  placeholder="opsional"
                  onChange={(e) => onCatatan(e.target.value)}
                />
              </Field>
              <Field label="Akun bunga pinjaman">
                <Select
                  value={akunBunga}
                  disabled={busy}
                  onChange={(e) => onAkunBunga(e.target.value)}
                >
                  {akunBunga === '' && (
                    <option value="">— pilih akun bunga —</option>
                  )}
                  {bungaList.map((b) => (
                    <option key={b.kode} value={b.kode}>
                      {b.kode} — {b.nama}
                    </option>
                  ))}
                </Select>
              </Field>
              {info.akun_bunga === AKUN_DENDA_PINJAMAN_UI && (
                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:col-span-2">
                  Akun bunga saat ini <b>{info.akun_bunga} BIAYA LAIN-LAIN</b>{' '}
                  juga dipakai untuk denda, sehingga denda dapat terhitung
                  sebagai bunga. Pilih akun pengganti, mis. 5063 BEBAN BUNGA
                  PINJAMAN. Pembayaran lama tetap memakai akun lama; koreksi
                  header tidak membuat jurnal reklasifikasi, jadi reklasifikasi
                  manual mungkin diperlukan.
                </p>
              )}
            </section>

            <section className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-semibold">Status Saldo Awal / GL 2050</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                <li>GL 2050 saat ini: {formatRp(info.gl_2050)}</li>
                <li>
                  Outstanding seluruh pinjaman:{' '}
                  {formatRp(info.outstanding_pinjaman)}
                </li>
                <li>Saldo Awal 2050: {formatRp(info.saldo_awal_2050)}</li>
                {proyeksiOutstandingTotal !== null && (
                  <li>
                    Proyeksi outstanding setelah koreksi:{' '}
                    {formatRp(proyeksiOutstandingTotal)}
                  </li>
                )}
                {proyeksiSelisih !== null && (
                  <li>
                    Proyeksi selisih GL − outstanding:{' '}
                    {formatRp(proyeksiSelisih)}
                  </li>
                )}
              </ul>
              {perlu2050 ? (
                <p className="mt-1 font-semibold">
                  Perlu koreksi 2050: GL 2050 tidak sama dengan total
                  outstanding pinjaman. Koreksi header tidak mengubah GL.
                  Selesaikan lewat{' '}
                  <b>Wizard Koreksi Saldo Awal</b> (koreksiSaldoAwal) dengan
                  guard rekonsiliasi.
                </p>
              ) : (
                <p className="mt-1 font-semibold">
                  GL 2050 sama dengan total outstanding pinjaman pada proyeksi
                  ini.
                </p>
              )}
            </section>

            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Baris terkunci</h3>
                <Badge tone="stone">
                  {info.jumlah_baris_terkunci} terkunci ·{' '}
                  {formatRp(info.total_pokok_terkunci)} pokok
                </Badge>
              </div>
              {info.terkunci.length === 0 ? (
                <p className="mt-1 text-sm text-stone-600">
                  Belum ada baris yang menerima pembayaran.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto rounded-lg border border-stone-200">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">
                      Baris jadwal terkunci {target.kreditur}
                    </caption>
                    <thead>
                      <tr className="bg-stone-50 text-stone-500">
                        <th scope="col" className="px-2 py-1">Ke</th>
                        <th scope="col" className="px-2 py-1">Jatuh tempo</th>
                        <th scope="col" className="px-2 py-1 text-right">Pokok</th>
                        <th scope="col" className="px-2 py-1 text-right">
                          Sisa pokok
                        </th>
                        <th scope="col" className="px-2 py-1 text-right">
                          Sisa bunga
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {info.terkunci.map((a) => (
                        <tr key={a.id} className="border-t">
                          <td className="px-2 py-1">{a.ke}</td>
                          <td className="px-2 py-1 whitespace-nowrap">
                            {formatTanggal(a.jatuh_tempo)}
                          </td>
                          <td className="px-2 py-1 text-right">
                            {formatRp(a.pokok)}
                          </td>
                          <td className="px-2 py-1 text-right">
                            {formatRp(a.sisa_pokok)}
                          </td>
                          <td className="px-2 py-1 text-right">
                            {formatRp(a.sisa_bunga)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Jadwal pengganti</h3>
                <Badge tone="stone">
                  {info.jumlah_baris_dapat_diganti} dapat diganti
                </Badge>
              </div>
              {!perluJadwal ? (
                <p className="mt-1 text-sm text-stone-600">
                  {dapatDiganti === 0
                    ? 'Seluruh baris terkunci. Header hanya dapat dikoreksi bila total pokok baris terkunci sudah sama dengan sisa pokok baru.'
                    : 'Sisa pokok baru sama dengan sisa pokok awal sekarang, sehingga total pokok jadwal tidak berubah dan jadwal pengganti tidak diperlukan.'}
                </p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-stone-600">
                    Sisa pokok setelah baris terkunci wajib dibagi ke baris
                    pengganti:{' '}
                    <b>{formatRp(sisaPengganti)}</b>. Isi otomatis lewat tenor
                    atau edit tabel manual.
                  </p>
                  <div className="mt-2 grid grid-cols-1 items-end gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <Field label="Tenor sisa (bulan)">
                      <TextInput
                        type="number"
                        min={1}
                        max={360}
                        value={tenor}
                        disabled={busy}
                        onChange={(e) => onTenor(e.target.value)}
                      />
                    </Field>
                    <Field label="Jatuh tempo pertama">
                      <TextInput
                        type="date"
                        min={tanggalMinimal || undefined}
                        value={mulai}
                        disabled={busy}
                        onChange={(e) => onMulai(e.target.value)}
                      />
                    </Field>
                    <Field label="Bunga per angsuran (Rp)">
                      <CurrencyInput
                        value={bunga}
                        disabled={busy}
                        ariaLabel="Bunga per angsuran pengganti header"
                        onChange={onBunga}
                      />
                    </Field>
                    <Field label="Catatan baris baru">
                      <TextInput
                        value={catatanBaris}
                        disabled={busy}
                        placeholder="opsional"
                        onChange={(e) => onCatatanBaris(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="mt-2">
                    <Button
                      disabled={busy || sisaPengganti <= 0}
                      title={
                        busy
                          ? ALASAN_SIBUK
                          : sisaPengganti <= 0
                            ? 'Sisa pengganti 0; isi baris bunga secara manual.'
                            : undefined
                      }
                      onClick={onGenerate}
                    >
                      Isi tabel dari tenor
                    </Button>
                  </div>

                  <div className="mt-3 space-y-2">
                    {jadwal.length === 0 && (
                      <p className="text-sm text-stone-600">
                        Belum ada baris pengganti. Tambah baris atau isi dari
                        tenor.
                      </p>
                    )}
                    {jadwal.map((row, i) => (
                      <div
                        key={i}
                        className="grid grid-cols-1 items-end gap-2 rounded-lg border border-stone-200 bg-white p-2 md:grid-cols-[70px_150px_1fr_1fr_1fr_auto]"
                      >
                        <Field label="Ke">
                          <TextInput
                            type="number"
                            min={keAwal + 1}
                            value={String(row.ke)}
                            disabled={busy}
                            aria-label={`Angsuran pengganti header baris ${i + 1}`}
                            onChange={(e) =>
                              onUbahBaris(i, { ke: Number(e.target.value) })
                            }
                          />
                        </Field>
                        <Field label="Jatuh tempo">
                          <TextInput
                            type="date"
                            min={tanggalMinimal || undefined}
                            value={row.jatuh_tempo}
                            disabled={busy}
                            onChange={(e) =>
                              onUbahBaris(i, { jatuh_tempo: e.target.value })
                            }
                          />
                        </Field>
                        <Field label="Pokok (Rp)">
                          <CurrencyInput
                            value={row.pokok}
                            disabled={busy}
                            ariaLabel={`Pokok angsuran pengganti header baris ${i + 1}`}
                            onChange={(n) => onUbahBaris(i, { pokok: n })}
                          />
                        </Field>
                        <Field label="Bunga (Rp)">
                          <CurrencyInput
                            value={row.bunga}
                            disabled={busy}
                            ariaLabel={`Bunga angsuran pengganti header baris ${i + 1}`}
                            onChange={(n) => onUbahBaris(i, { bunga: n })}
                          />
                        </Field>
                        <Field label="Catatan baris">
                          <TextInput
                            value={row.catatan}
                            disabled={busy}
                            placeholder="opsional"
                            onChange={(e) =>
                              onUbahBaris(i, { catatan: e.target.value })
                            }
                          />
                        </Field>
                        <Button
                          variant="ghost"
                          disabled={busy}
                          title={busy ? ALASAN_SIBUK : undefined}
                          onClick={() => onHapusBaris(i)}
                        >
                          Hapus
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="ghost"
                      disabled={busy}
                      title={busy ? ALASAN_SIBUK : undefined}
                      onClick={onTambahBaris}
                    >
                      + Tambah angsuran
                    </Button>
                  </div>

                  <div className="mt-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-[15px]">
                    <p>
                      Total pokok baris baru:{' '}
                      <b>{formatRp(totalJadwal)}</b> · wajib{' '}
                      <b>{formatRp(sisaPengganti)}</b>
                    </p>
                    {cocokJadwal ? (
                      <p className="mt-1 font-semibold text-green-700">
                        Total pokok jadwal sudah cocok.
                      </p>
                    ) : (
                      <p className="mt-1 font-semibold text-red-700">
                        Total pokok jadwal belum sama dengan sisa setelah baris
                        terkunci.
                      </p>
                    )}
                  </div>
                </>
              )}
            </section>

            <Field label="Alasan koreksi">
              <TextArea
                autoFocus
                value={alasan}
                disabled={busy}
                placeholder="cth: sisa pokok salah ketik saat input pinjaman berjalan"
                onChange={(e) => onAlasan(e.target.value)}
              />
            </Field>
            {alasan.trim().length < 5 && (
              <p className="text-helper text-stone-500">Minimal 5 karakter.</p>
            )}

            {perluKonfirmasiUbah && (
              <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-amber-500"
                  checked={konfirmasiUbahHeader}
                  disabled={busy}
                  onChange={(e) =>
                    onKonfirmasiUbahHeader(e.target.checked)
                  }
                />
                <span>
                  Saya memahami pinjaman ini sudah memiliki pembayaran dan/atau
                  baris pengganti hanya berupa bunga. Koreksi header tidak
                  mengubah jurnal, pembayaran, atau GL 2050.
                </span>
              </label>
            )}

            {(perluKonfirmasiPeriode || konfirmasiPeriodeTertutup) && (
              <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[15px] text-amber-900">
                <p className="font-semibold">Koreksi periode tertutup</p>
                <p>
                  Tanggal mulai pinjaman atau baris yang diganti berada di tahun
                  yang sudah ditutup. Hanya subledger pinjaman yang berubah;
                  jurnal, pembayaran, dan GL tidak disentuh. Override ini dicatat
                  di audit PINJAMAN-PERIODE-TERTUTUP.
                </p>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-stone-400"
                    checked={konfirmasiPeriodeTertutup}
                    disabled={busy}
                    onChange={(e) =>
                      onKonfirmasiPeriodeTertutup(e.target.checked)
                    }
                  />
                  <span>
                    Saya memang mengoreksi subledger pinjaman di tahun tertutup
                    dan memahami alasannya akan diaudit.
                  </span>
                </label>
                {konfirmasiPeriodeTertutup && (
                  <Field label="Alasan koreksi periode tertutup">
                    <TextArea
                      value={alasanPeriodeTertutup}
                      disabled={busy}
                      placeholder="cth: sisa pokok salah input, disetujui bendesa"
                      onChange={(e) =>
                        onAlasanPeriodeTertutup(e.target.value)
                      }
                    />
                  </Field>
                )}
                {konfirmasiPeriodeTertutup &&
                  alasanPeriodeTertutup.trim().length < 5 && (
                    <p className="text-helper text-amber-800">
                      Minimal 5 karakter.
                    </p>
                  )}
              </div>
            )}
          </>
        )}

        <ErrorBox msg={err} />

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onTutup}>
            Tutup
          </Button>
          <Button disabled={!bolehSimpan} onClick={onSimpan}>
            {busy ? 'Menyimpan…' : 'Simpan koreksi header'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
