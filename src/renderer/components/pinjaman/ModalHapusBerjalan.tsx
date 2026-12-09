import type { Pinjaman } from '../../../core/types.js';
import { formatRp } from '../../../utils/format.js';
import { Button, ErrorBox, Field, Modal, TextArea } from '../ui.js';

export type ModalHapusBerjalanProps = {
  target: Pinjaman;
  alasan: string;
  err: string | null;
  busy: boolean;
  onTutup: () => void;
  onAlasan: (alasan: string) => void;
  onSimpan: () => void;
};

export function ModalHapusBerjalan({
  target,
  alasan,
  err,
  busy,
  onTutup,
  onAlasan,
  onSimpan,
}: ModalHapusBerjalanProps) {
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
            lengkap tetap dicatat di audit PINJAMAN-HAPUS beserta alasannya.
          </p>
        </div>
      }
      onTutup={onTutup}
      sibuk={busy}
      lebar="md"
    >
      <div className="space-y-3">
        <p className="text-sm text-stone-600">
          Pinjaman: {target.kreditur}; sisa pokok{' '}
          {formatRp(target.sisa_pokok_awal)};{' '}
          {target.angsuran?.length ?? 0} angsuran.
        </p>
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
            disabled={busy || alasan.trim().length < 5}
            onClick={onSimpan}
          >
            {busy ? 'Menghapus…' : 'Hapus pinjaman'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
