import { Button, ErrorBox, Field, Modal, TextArea } from '../ui.js';
import type { TargetPembatalan } from './bantuan.js';

export type ModalPembatalanProps = {
  target: TargetPembatalan;
  alasan: string;
  perluKonfirmasi: boolean;
  err: string | null;
  busy: boolean;
  onTutup: () => void;
  onAlasan: (alasan: string) => void;
  onSimpan: () => void;
};

export function ModalPembatalan({
  target,
  alasan,
  perluKonfirmasi,
  err,
  busy,
  onTutup,
  onAlasan,
  onSimpan,
}: ModalPembatalanProps) {
  return (
    <Modal
      judul={
        target.jenis === 'pembayaran'
          ? 'Batalkan catatan pembayaran'
          : 'Batalkan catatan pencairan'
      }
      deskripsi={
        <div className="space-y-2">
          <p>
            Gunakan hanya untuk membetulkan catatan yang keliru. Sistem membuat
            jurnal balik pada tanggal jurnal asli dan menyimpan jurnal serta
            riwayat awal.
          </p>
          <p>
            Pembatalan ini hanya membetulkan catatan, bukan mencatat
            pengembalian uang. Bila uang memang diterima atau dibayar kembali,
            catat transaksi sebenarnya secara terpisah.
          </p>
        </div>
      }
      onTutup={onTutup}
      sibuk={busy}
      lebar="md"
    >
      <div className="space-y-3">
        <p className="text-sm text-stone-600">
          {target.jenis === 'pembayaran'
            ? `Pinjaman: ${target.pinjaman.kreditur}; pembatalan ini membetulkan catatan pembayaran yang salah.`
            : `Pinjaman: ${target.pinjaman.kreditur}; pembatalan ini membetulkan jurnal pencairan.`}
        </p>
        <Field label="Alasan pembetulan">
          <TextArea
            autoFocus
            value={alasan}
            disabled={busy}
            placeholder="cth: pembayaran tercatat dua kali"
            onChange={(e) => onAlasan(e.target.value)}
          />
        </Field>
        {alasan.trim().length < 5 && (
          <p className="text-helper text-stone-500">Minimal 5 karakter.</p>
        )}
        <ErrorBox msg={err} />
        {perluKonfirmasi && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Peringatan perlu dikonfirmasi. Alasan yang sama akan dicatat
            sebagai alasan operator pada jurnal balik.
          </p>
        )}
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
            disabled={busy || alasan.trim().length < 5}
            onClick={onSimpan}
          >
            {busy
              ? 'Menyimpan…'
              : perluKonfirmasi
                ? 'Ya, lanjut buat jurnal balik'
                : 'Batalkan catatan'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
