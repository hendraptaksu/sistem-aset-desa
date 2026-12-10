import type { ModePinjamanApi } from '../../lib/api.js';
import { formatRp } from '../../../utils/format.js';
import {
  ALASAN_SIBUK,
  Button,
  CurrencyInput,
  Field,
  TextInput,
} from '../ui.js';
import { Toast } from '../Toast.js';
import type { BarisJadwal } from './bantuan.js';
import { KontrolJadwalOtomatis } from './jadwal.js';

/** Langkah 2 wizard — generator tenor/bunga dan tabel jadwal manual. */
export function LangkahJadwal({
  mode,
  targetPokok,
  totalPokokJadwal,
  cocokPokok,
  tenor,
  bungaRencana,
  busy,
  jadwal,
  infoJadwal,
  onTutupInfoJadwal = () => undefined,
  onBungaRencana,
  onMintaIsiJadwal,
  onUbahJadwal,
  onTambahJadwal,
  onHapusJadwal,
}: {
  mode: ModePinjamanApi;
  targetPokok: number;
  totalPokokJadwal: number;
  cocokPokok: boolean;
  tenor: string;
  bungaRencana: number;
  busy: boolean;
  jadwal: BarisJadwal[];
  infoJadwal: string | null;
  onTutupInfoJadwal?: () => void;
  onBungaRencana: (nominal: number) => void;
  onMintaIsiJadwal: () => void;
  onUbahJadwal: (i: number, patch: Partial<BarisJadwal>) => void;
  onTambahJadwal: () => void;
  onHapusJadwal: (i: number) => void;
}) {
  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
      <div>
        <h3 className="font-bold">Jadwal angsuran (input manual)</h3>
        <p className="mt-1 text-sm text-stone-600">
          Isi manual, atau bagi rata pokok dari tenor lalu sesuaikan. Jatuh tempo
          otomatis maju satu bulan per baris.
        </p>
      </div>

      <KontrolJadwalOtomatis
        targetPokok={targetPokok}
        tenor={tenor}
        bungaRencana={bungaRencana}
        busy={busy}
        onBungaRencana={onBungaRencana}
        onIsi={onMintaIsiJadwal}
      />

      {infoJadwal && (
        <Toast
          pesan={infoJadwal}
          onTutup={onTutupInfoJadwal}
          testId="jadwal-toast"
        />
      )}

      <div className="mt-3 space-y-2">
        {jadwal.map((row, i) => (
          <div
            key={i}
            className="grid grid-cols-1 items-end gap-2 rounded-lg border border-stone-200 bg-white p-2 md:grid-cols-[70px_150px_1fr_1fr_1fr_auto]"
          >
            <Field label="Ke">
              {/* UI-A26: label "Ke" berulang tiap baris; aria-label memberi
                  konteks baris untuk pembaca layar. */}
              <TextInput
                type="number"
                min={1}
                value={String(row.ke)}
                disabled={busy}
                aria-label={`Angsuran ke-${row.ke || i + 1}`}
                onChange={(e) => onUbahJadwal(i, { ke: Number(e.target.value) })}
              />
            </Field>
            <Field label="Jatuh tempo">
              <TextInput
                type="date"
                value={row.jatuh_tempo}
                disabled={busy}
                onChange={(e) => onUbahJadwal(i, { jatuh_tempo: e.target.value })}
              />
            </Field>
            <Field label="Pokok (Rp)">
              <CurrencyInput
                value={row.pokok}
                disabled={busy}
                ariaLabel={`Pokok angsuran baris ${row.ke || i + 1}`}
                onChange={(n) => onUbahJadwal(i, { pokok: n })}
              />
            </Field>
            <Field label="Bunga (Rp)">
              <CurrencyInput
                value={row.bunga}
                disabled={busy}
                ariaLabel={`Bunga angsuran baris ${row.ke || i + 1}`}
                onChange={(n) => onUbahJadwal(i, { bunga: n })}
              />
            </Field>
            <Field label="Catatan baris">
              <TextInput
                value={row.catatan}
                disabled={busy}
                placeholder="opsional"
                onChange={(e) => onUbahJadwal(i, { catatan: e.target.value })}
              />
            </Field>
            <Button
              variant="ghost"
              disabled={busy || jadwal.length === 1}
              title={
                busy
                  ? ALASAN_SIBUK
                  : jadwal.length === 1
                    ? 'Minimal satu baris angsuran.'
                    : undefined
              }
              onClick={() => onHapusJadwal(i)}
            >
              Hapus
            </Button>
          </div>
        ))}
        <Button
          variant="ghost"
          disabled={busy}
          title={busy ? ALASAN_SIBUK : undefined}
          onClick={onTambahJadwal}
        >
          + Tambah angsuran
        </Button>
      </div>

      <div className="mt-3 rounded-lg border border-stone-200 bg-white px-3 py-2 text-[15px]">
        <p>
          Target pokok: <b>{formatRp(targetPokok)}</b> · Total jadwal:{' '}
          <b>{formatRp(totalPokokJadwal)}</b>
        </p>
        {!cocokPokok && targetPokok > 0 && (
          <p className="mt-1 font-semibold text-red-700">
            Total pokok jadwal harus sama dengan{' '}
            {mode === 'PENCAIRAN' ? 'pokok pinjaman' : 'sisa pokok'} sebelum bisa
            disimpan.
          </p>
        )}
        {cocokPokok && (
          <p className="mt-1 font-semibold text-green-700">
            Total pokok jadwal sudah cocok.
          </p>
        )}
      </div>
    </div>
  );
}
