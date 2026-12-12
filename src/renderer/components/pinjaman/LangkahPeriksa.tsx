import type { ModePinjamanApi } from '../../lib/api.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import { Field, TextArea } from '../ui.js';
import type { BarisJadwal } from './bantuan.js';

/** Langkah 3 wizard — ringkasan sebelum simpan, termasuk konsekuensi jurnal. */
export function LangkahPeriksa({
  mode,
  kreditur,
  tanggal,
  pokok,
  sisaPokok,
  akunKas,
  akunBunga,
  jadwal,
  totalPokokJadwal,
  labelAkun,
  alasanSimpan,
  perluKonfirmasiPeriode,
  konfirmasiPeriodeTertutup,
  alasanPeriodeTertutup,
  onKonfirmasiPeriodeTertutup,
  onAlasanPeriodeTertutup,
}: {
  mode: ModePinjamanApi;
  kreditur: string;
  tanggal: string;
  pokok: number;
  sisaPokok: number;
  akunKas: string;
  akunBunga: string;
  jadwal: BarisJadwal[];
  totalPokokJadwal: number;
  labelAkun: (kode: string) => string;
  alasanSimpan: string | null;
  perluKonfirmasiPeriode: boolean;
  konfirmasiPeriodeTertutup: boolean;
  alasanPeriodeTertutup: string;
  onKonfirmasiPeriodeTertutup: (nilai: boolean) => void;
  onAlasanPeriodeTertutup: (nilai: string) => void;
}) {
  const totalBungaJadwal = jadwal.reduce((s, r) => s + (r.bunga || 0), 0);
  const tanggalJatuhTempo = jadwal
    .map((r) => r.jatuh_tempo)
    .filter(Boolean)
    .sort();
  const jatuhTempoPertama = tanggalJatuhTempo[0] ?? '';
  const jatuhTempoTerakhir = tanggalJatuhTempo[tanggalJatuhTempo.length - 1] ?? '';

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">
        Periksa ringkasan di bawah, lalu simpan. Kembali ke langkah sebelumnya
        bila ada yang perlu diperbaiki; isian tidak hilang.
      </p>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-xl border border-stone-200 bg-stone-50 p-4 text-[15px] sm:grid-cols-2">
        <div>
          <dt className="text-sm text-stone-500">Mode</dt>
          <dd className="font-semibold">
            {mode === 'PENCAIRAN' ? 'Pencairan baru' : 'Sudah berjalan'}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">Kreditur / LPD</dt>
          <dd className="font-semibold">{kreditur.trim() || '—'}</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">
            {mode === 'PENCAIRAN' ? 'Pokok pinjaman' : 'Sisa pokok'}
          </dt>
          <dd className="font-semibold tabular-nums">
            {formatRp(mode === 'PENCAIRAN' ? pokok : sisaPokok)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">Tanggal mulai</dt>
          <dd className="font-semibold">{formatTanggal(tanggal)}</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">Jumlah angsuran</dt>
          <dd className="font-semibold">{jadwal.length} baris</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">Total pokok jadwal</dt>
          <dd className="font-semibold tabular-nums">{formatRp(totalPokokJadwal)}</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">Total bunga jadwal</dt>
          <dd className="font-semibold tabular-nums">{formatRp(totalBungaJadwal)}</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">Jatuh tempo pertama / terakhir</dt>
          <dd className="font-semibold">
            {formatTanggal(jatuhTempoPertama)} — {formatTanggal(jatuhTempoTerakhir)}
          </dd>
        </div>
        {mode === 'PENCAIRAN' && (
          <div>
            <dt className="text-sm text-stone-500">Akun kas / bank penerima</dt>
            <dd className="font-semibold">{labelAkun(akunKas)}</dd>
          </div>
        )}
        <div>
          <dt className="text-sm text-stone-500">Akun bunga pinjaman</dt>
          <dd className="font-semibold">{labelAkun(akunBunga)}</dd>
        </div>
      </dl>

      <div
        className={`rounded-lg border px-3 py-2 text-[15px] ${
          mode === 'PENCAIRAN'
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
            : 'border-amber-300 bg-amber-50 text-amber-900'
        }`}
      >
        <p className="font-semibold">Konsekuensi jurnal</p>
        <p className="mt-1">
          {mode === 'PENCAIRAN'
            ? `Menyimpan akan membuat jurnal pencairan otomatis: kas/bank ${labelAkun(akunKas)} bertambah dan utang pinjaman (2050) bertambah.`
            : 'Tidak ada jurnal pencairan baru. Sisa pokok dianggap sudah tercatat pada Saldo Awal 2050.'}
        </p>
      </div>

      {mode === 'BERJALAN' &&
        (perluKonfirmasiPeriode || konfirmasiPeriodeTertutup) && (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[15px] text-amber-900">
            <p className="font-semibold">Koreksi periode tertutup</p>
            <p>
              Tanggal mulai pinjaman ini berada di tahun yang sudah ditutup.
              Perubahan hanya menyentuh subledger pinjaman (bukan jurnal, GL,
              atau 2050), tetapi laporan pinjaman periode tertutup dapat
              berubah. Setiap override dicatat di audit
              PINJAMAN-PERIODE-TERTUTUP.
            </p>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-stone-400"
                checked={konfirmasiPeriodeTertutup}
                disabled={false}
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
                  placeholder="cth: tanggal mulai salah input, disetujui bendesa"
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

      {alasanSimpan && (
        <p className="text-sm font-semibold text-amber-800" role="status">
          {alasanSimpan}
        </p>
      )}
    </div>
  );
}
