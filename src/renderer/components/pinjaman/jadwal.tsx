import { Button, CurrencyInput, Field } from '../ui.js';
import {
  PESAN_TENOR_MELAMPAUI_BATAS,
  TENOR_MAKS_GENERATOR,
  tenorMelampauiBatas,
} from './bantuan.js';

/** Tombol generator aktif hanya saat target pokok > 0 dan tenor bulat 1..360
 * (UI-A25: lebih dari 360 baris membuat form berat, jadi generator ditolak). */
export function bolehIsiJadwalOtomatis(
  targetPokok: number,
  tenor: string,
): boolean {
  const teks = tenor.trim();
  if (!teks) return false;
  const n = Number(teks);
  return (
    Number.isSafeInteger(targetPokok) &&
    targetPokok > 0 &&
    Number.isSafeInteger(n) &&
    n >= 1 &&
    n <= TENOR_MAKS_GENERATOR
  );
}

/** Input bunga rencana + tombol pengisi jadwal dari tenor (AUD2-15). */
export function KontrolJadwalOtomatis({
  targetPokok,
  tenor,
  bungaRencana,
  busy,
  onBungaRencana,
  onIsi,
}: {
  targetPokok: number;
  tenor: string;
  bungaRencana: number;
  busy: boolean;
  onBungaRencana: (nominal: number) => void;
  onIsi: () => void;
}) {
  const aktif = bolehIsiJadwalOtomatis(targetPokok, tenor);
  // UI-A25: tenor di atas batas keras menonaktifkan tombol dengan alasan yang
  // tampak (title) dan dijelaskan di petunjuk di bawah tombol.
  const kelebihanTenor = tenorMelampauiBatas(tenor);
  return (
    <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <Field label="Bunga rencana per bulan (Rp)">
            <CurrencyInput
              value={bungaRencana}
              disabled={busy}
              onChange={onBungaRencana}
            />
          </Field>
        </div>
        <Button
          disabled={busy || !aktif}
          title={kelebihanTenor ? PESAN_TENOR_MELAMPAUI_BATAS : undefined}
          onClick={onIsi}
        >
          Isi Jadwal Otomatis dari Tenor
        </Button>
      </div>
      <p className="mt-2 text-sm text-stone-600">
        {aktif
          ? `Membuat ${Number(tenor)} baris: pokok dibagi rata ke Rupiah penuh, ` +
            'baris terakhir menerima sisa, dan jatuh tempo maju satu bulan per baris.'
          : kelebihanTenor
            ? PESAN_TENOR_MELAMPAUI_BATAS
            : 'Isi pokok pinjaman (atau sisa pokok) dan tenor minimal 1 bulan untuk mengaktifkan pengisian otomatis.'}
        {bungaRencana > 0
          ? ' Bunga rencana diisi ke setiap baris.'
          : ' Bunga rencana boleh dikosongkan (0).'}
      </p>
    </div>
  );
}
