import type { Pinjaman, PinjamanAngsuran } from '../../../core/types.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import {
  ALASAN_SIBUK,
  Badge,
  Button,
  CurrencyInput,
  ErrorBox,
  Field,
  Modal,
  TextArea,
  TextInput,
} from '../ui.js';
import {
  labelStatusAngsuran,
  sisaAngsuran,
  type BarisJadwal,
} from './bantuan.js';

export type ModalKoreksiJadwalProps = {
  target: Pinjaman;
  /** Baris yang sudah menerima pembayaran; read-only. */
  terkunci: PinjamanAngsuran[];
  /** Sisa pokok yang harus habis dibagi ke baris baru. */
  sisa: number;
  /** Nomor `ke` terakhir baris terkunci. */
  keAwal: number;
  /** Tanggal minimal untuk baris pertama. */
  tanggalMinimal: string;
  jadwal: BarisJadwal[];
  tenor: string;
  mulai: string;
  bunga: number;
  catatan: string;
  alasan: string;
  perluKonfirmasiPeriode: boolean;
  konfirmasiPeriodeTertutup: boolean;
  alasanPeriodeTertutup: string;
  err: string | null;
  busy: boolean;
  onTutup: () => void;
  onTenor: (nilai: string) => void;
  onMulai: (nilai: string) => void;
  onBunga: (nominal: number) => void;
  onCatatan: (nilai: string) => void;
  onAlasan: (nilai: string) => void;
  onKonfirmasiPeriodeTertutup: (nilai: boolean) => void;
  onAlasanPeriodeTertutup: (nilai: string) => void;
  onUbahBaris: (i: number, patch: Partial<BarisJadwal>) => void;
  onTambahBaris: () => void;
  onHapusBaris: (i: number) => void;
  onGenerate: () => void;
  onSimpan: () => void;
};

/**
 * T-PJ08 — modal koreksi **rencana** jadwal sisa.
 *
 * Baris yang sudah menerima pembayaran ditampilkan read-only. Baris pengganti
 * bisa diisi lewat generator (bantuan) atau diedit manual per baris. Tidak ada
 * nominal jurnal/pembayaran yang disentuh modal ini.
 */
export function ModalKoreksiJadwal({
  target,
  terkunci,
  sisa,
  keAwal,
  tanggalMinimal,
  jadwal,
  tenor,
  mulai,
  bunga,
  catatan,
  alasan,
  perluKonfirmasiPeriode,
  konfirmasiPeriodeTertutup,
  alasanPeriodeTertutup,
  err,
  busy,
  onTutup,
  onTenor,
  onMulai,
  onBunga,
  onCatatan,
  onAlasan,
  onKonfirmasiPeriodeTertutup,
  onAlasanPeriodeTertutup,
  onUbahBaris,
  onTambahBaris,
  onHapusBaris,
  onGenerate,
  onSimpan,
}: ModalKoreksiJadwalProps) {
  const totalPokok = jadwal.reduce((s, r) => s + (r.pokok || 0), 0);
  const cocok = totalPokok === sisa;
  const sisaTerkunci = terkunci.reduce(
    (s, a) => s + sisaAngsuran(a).sisaPokok,
    0,
  );

  return (
    <Modal
      judul="Koreksi jadwal sisa"
      deskripsi={
        <div className="space-y-2">
          <p>
            Hanya <b>rencana</b> angsuran yang berubah. Jurnal, catatan
            pembayaran, akun 2050, Saldo Awal, dan sisa pokok{' '}
            {formatRp(target.outstanding ?? target.sisa_pokok_awal)} tidak
            disentuh.
          </p>
          <p>
            Baris yang sudah menerima pembayaran (termasuk pembayaran yang
            dibatalkan) terkunci dan tidak dapat diedit atau dihapus.
          </p>
        </div>
      }
      onTutup={onTutup}
      sibuk={busy}
      lebar="4xl"
    >
      <div className="space-y-4">
        <section>
          <h3 className="font-semibold">Baris terkunci</h3>
          {terkunci.length === 0 ? (
            <p className="mt-1 text-sm text-stone-600">
              Belum ada baris yang menerima pembayaran; seluruh baris menjadi
              pengganti.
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
                    <th scope="col" className="px-2 py-1">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {terkunci.map((a) => {
                    const sisaBaris = sisaAngsuran(a);
                    return (
                      <tr key={a.id} className="border-t">
                        <td className="px-2 py-1">{a.ke}</td>
                        <td className="px-2 py-1 whitespace-nowrap">
                          {formatTanggal(a.jatuh_tempo)}
                        </td>
                        <td className="px-2 py-1 text-right">
                          {formatRp(a.pokok)}
                        </td>
                        <td className="px-2 py-1 text-right">
                          {formatRp(sisaBaris.sisaPokok)}
                        </td>
                        <td className="px-2 py-1">
                          <Badge
                            tone={
                              sisaBaris.status === 'LUNAS'
                                ? 'green'
                                : sisaBaris.status === 'SEBAGIAN'
                                  ? 'amber'
                                  : 'stone'
                            }
                          >
                            {labelStatusAngsuran(sisaBaris.status)}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
          <h3 className="font-semibold">Pengisi otomatis (bantuan)</h3>
          <p className="mt-1 text-sm text-stone-600">
            Pokok sisa {formatRp(sisa)} dibagi rata ke Rupiah penuh; baris
            terakhir menerima sisa pembulatan. Jatuh tempo maju satu bulan per
            baris. Setelah terisi, tabel tetap dapat diedit manual.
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
                min={tanggalMinimal}
                value={mulai}
                disabled={busy}
                onChange={(e) => onMulai(e.target.value)}
              />
            </Field>
            <Field label="Bunga per angsuran (Rp)">
              <CurrencyInput
                value={bunga}
                disabled={busy}
                ariaLabel="Bunga per angsuran baru"
                onChange={onBunga}
              />
            </Field>
            <Field label="Catatan baris baru">
              <TextInput
                value={catatan}
                disabled={busy}
                placeholder="opsional"
                onChange={(e) => onCatatan(e.target.value)}
              />
            </Field>
          </div>
          <div className="mt-2">
            <Button
              disabled={busy}
              title={busy ? ALASAN_SIBUK : undefined}
              onClick={onGenerate}
            >
              Isi tabel dari tenor
            </Button>
          </div>
        </section>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Baris pengganti (dapat diedit)</h3>
            <Badge tone="stone">
              {terkunci.length} terkunci · {jadwal.length} pengganti
            </Badge>
          </div>
          <div className="mt-2 space-y-2">
            {jadwal.length === 0 && (
              <p className="text-sm text-stone-600">
                Belum ada baris pengganti. Tambah baris atau isi dari tenor.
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
                    aria-label={`Angsuran pengganti baris ${i + 1}`}
                    onChange={(e) =>
                      onUbahBaris(i, { ke: Number(e.target.value) })
                    }
                  />
                </Field>
                <Field label="Jatuh tempo">
                  <TextInput
                    type="date"
                    min={tanggalMinimal}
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
                    ariaLabel={`Pokok angsuran pengganti baris ${i + 1}`}
                    onChange={(n) => onUbahBaris(i, { pokok: n })}
                  />
                </Field>
                <Field label="Bunga (Rp)">
                  <CurrencyInput
                    value={row.bunga}
                    disabled={busy}
                    ariaLabel={`Bunga angsuran pengganti baris ${i + 1}`}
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
              Sisa pokok setelah baris terkunci: <b>{formatRp(sisa)}</b> · Total
              pokok baris baru: <b>{formatRp(totalPokok)}</b>
            </p>
            <p className="mt-1 text-sm text-stone-600">
              Sisa pokok baris terkunci: {formatRp(sisaTerkunci)} (tetap menjadi
              bagian rencana).
            </p>
            {cocok ? (
              <p className="mt-1 font-semibold text-green-700">
                Total pokok baris baru sudah cocok.
              </p>
            ) : (
              <p className="mt-1 font-semibold text-red-700">
                Total pokok baris baru harus sama dengan sisa pokok setelah
                baris terkunci.
              </p>
            )}
          </div>
        </section>

        <Field label="Alasan koreksi">
          <TextArea
            autoFocus
            value={alasan}
            disabled={busy}
            placeholder="cth: tenor tebakan saat input, sisa jadwal tidak sesuai kesepakatan"
            onChange={(e) => onAlasan(e.target.value)}
          />
        </Field>
        {alasan.trim().length < 5 && (
          <p className="text-helper text-stone-500">Minimal 5 karakter.</p>
        )}

        {(perluKonfirmasiPeriode || konfirmasiPeriodeTertutup) && (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[15px] text-amber-900">
            <p className="font-semibold">Koreksi periode tertutup</p>
            <p>
              Ada baris jadwal yang diganti pada tahun yang sudah ditutup.
              Hanya rencana angsuran yang berubah; jurnal, pembayaran, dan GL
              tidak disentuh. Override ini dicatat di audit
              PINJAMAN-PERIODE-TERTUTUP.
            </p>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-stone-400"
                checked={konfirmasiPeriodeTertutup}
                disabled={busy}
                onChange={(e) => onKonfirmasiPeriodeTertutup(e.target.checked)}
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
                  placeholder="cth: jadwal sisa salah, disetujui bendesa"
                  onChange={(e) => onAlasanPeriodeTertutup(e.target.value)}
                />
              </Field>
            )}
            {konfirmasiPeriodeTertutup &&
              alasanPeriodeTertutup.trim().length < 5 && (
                <p className="text-helper text-amber-800">Minimal 5 karakter.</p>
              )}
          </div>
        )}

        <ErrorBox msg={err} />

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onTutup}>
            Tutup
          </Button>
          <Button
            disabled={
              busy ||
              alasan.trim().length < 5 ||
              !cocok ||
              (konfirmasiPeriodeTertutup &&
                alasanPeriodeTertutup.trim().length < 5)
            }
            onClick={onSimpan}
          >
            {busy ? 'Menyimpan…' : 'Simpan koreksi jadwal'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
