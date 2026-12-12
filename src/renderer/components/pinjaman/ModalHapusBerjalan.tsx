import type { Pinjaman } from '../../../core/types.js';
import { formatRp } from '../../../utils/format.js';
import type { InfoHapusBerjalanApi } from '../../lib/api.js';
import { Button, ErrorBox, Field, Modal, TextArea } from '../ui.js';

export type ModalHapusBerjalanProps = {
  target: Pinjaman;
  /** T-PJ09: angka 2050 baca-saja; `null` saat masih dimuat/gagal. */
  info: InfoHapusBerjalanApi | null;
  infoBusy: boolean;
  alasan: string;
  konfirmasiSaldoAwal: boolean;
  perluKonfirmasiSaldoAwal: boolean;
  perluKonfirmasiPeriode: boolean;
  konfirmasiPeriodeTertutup: boolean;
  alasanPeriodeTertutup: string;
  err: string | null;
  busy: boolean;
  onTutup: () => void;
  onAlasan: (alasan: string) => void;
  onKonfirmasiSaldoAwal: (nilai: boolean) => void;
  onKonfirmasiPeriodeTertutup: (nilai: boolean) => void;
  onAlasanPeriodeTertutup: (alasan: string) => void;
  onSimpan: () => void;
};

export function ModalHapusBerjalan({
  target,
  info,
  infoBusy,
  alasan,
  konfirmasiSaldoAwal,
  perluKonfirmasiSaldoAwal,
  perluKonfirmasiPeriode,
  konfirmasiPeriodeTertutup,
  alasanPeriodeTertutup,
  err,
  busy,
  onTutup,
  onAlasan,
  onKonfirmasiSaldoAwal,
  onKonfirmasiPeriodeTertutup,
  onAlasanPeriodeTertutup,
  onSimpan,
}: ModalHapusBerjalanProps) {
  const sisaPokokAwal = info?.sisa_pokok_awal ?? target.sisa_pokok_awal;
  const bolehSimpan =
    alasan.trim().length >= 5 &&
    (!perluKonfirmasiSaldoAwal || konfirmasiSaldoAwal) &&
    (!konfirmasiPeriodeTertutup || alasanPeriodeTertutup.trim().length >= 5);
  return (
    <Modal
      judul="Hapus pinjaman berjalan"
      deskripsi={
        <div className="space-y-2">
          <p>
            Penghapusan permanen hanya untuk pinjaman mode BERJALAN yang
            belum memiliki pembayaran maupun jurnal. Gunakan untuk
            membetulkan salah ketik saat input.
          </p>
          <p>
            Pinjaman beserta seluruh jadwal angsurannya dihapus. Snapshot
            lengkap dan konfirmasi Saldo Awal tetap dicatat di audit
            PINJAMAN-HAPUS beserta alasannya.
          </p>
        </div>
      }
      onTutup={onTutup}
      sibuk={busy}
      lebar="md"
    >
      <div className="space-y-3">
        <p className="text-sm text-stone-600">
          Pinjaman: {target.kreditur}; sisa pokok {formatRp(sisaPokokAwal)};{' '}
          {target.angsuran?.length ?? 0} angsuran.
        </p>
        <div
          className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          data-testid="hapus-berjalan-2050"
        >
          <p className="font-semibold">Konsekuensi Saldo Awal 2050</p>
          {infoBusy ? (
            <p>Memuat angka Saldo Awal 2050…</p>
          ) : info ? (
            <ul className="list-disc space-y-0.5 pl-5">
              <li>Sisa pokok awal pinjaman: {formatRp(info.sisa_pokok_awal)}</li>
              <li>Saldo Awal 2050 saat ini: {formatRp(info.saldo_awal_2050)}</li>
              <li>GL 2050 saat ini: {formatRp(info.gl_2050)}</li>
            </ul>
          ) : (
            <p>
              Angka Saldo Awal 2050 tidak termuat. Periksa lewat menu
              Pengaturan → Saldo Awal sebelum menghapus.
            </p>
          )}
          <p>
            Saldo Awal 2050 <strong>tidak</strong> berubah; koreksi lewat{' '}
            <strong>Wizard Koreksi Saldo Awal</strong> bila pinjaman ini tidak
            pernah ada. Menghapus pinjaman tidak menghapus kewajiban di Neraca.
          </p>
        </div>
        {perluKonfirmasiSaldoAwal && (
          <label className="flex items-start gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-700">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-stone-400"
              checked={konfirmasiSaldoAwal}
              disabled={busy}
              onChange={(e) => onKonfirmasiSaldoAwal(e.target.checked)}
            />
            <span>
              Saya memahami Saldo Awal 2050 <strong>tidak</strong> berubah
              saat pinjaman ini dihapus dan akan mengoreksinya lewat Wizard
              Koreksi Saldo Awal bila perlu.
            </span>
          </label>
        )}
        {(perluKonfirmasiPeriode || konfirmasiPeriodeTertutup) && (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-semibold">Koreksi periode tertutup</p>
            <p>
              Tanggal mulai pinjaman ini berada di tahun yang sudah ditutup.
              Penghapusan tidak membuat jurnal, tetapi laporan pinjaman
              periode tertutup dapat berubah. Override ini dicatat di audit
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
                  placeholder="cth: pinjaman salah input, disetujui bendesa"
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
        <Field label="Alasan penghapusan">
          <TextArea
            autoFocus
            value={alasan}
            disabled={busy}
            placeholder="cth: salah ketik sisa pokok, pinjaman belum tersentuh"
            onChange={(e) => onAlasan(e.target.value)}
          />
        </Field>
        {alasan.trim().length < 5 && (
          <p className="text-helper text-stone-500">Minimal 5 karakter.</p>
        )}
        <ErrorBox msg={err} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={onTutup}
          >
            Tutup
          </Button>
          <Button
            variant="danger"
            disabled={busy || !bolehSimpan}
            onClick={onSimpan}
          >
            {busy ? 'Menghapus…' : 'Hapus pinjaman'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
