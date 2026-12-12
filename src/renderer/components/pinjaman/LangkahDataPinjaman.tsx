import type { Coa } from '../../../db/coa.js';
import type { ModePinjamanApi } from '../../lib/api.js';
import { tanggalLokal } from '../../../utils/tanggal.js';
import {
  ALASAN_SIBUK,
  CurrencyInput,
  Field,
  RING_FOKUS,
  Select,
  TextInput,
} from '../ui.js';

/** Langkah 1 wizard — data pokok pinjaman. */
export function LangkahDataPinjaman({
  mode,
  onUbahMode,
  busy,
  tanggal,
  onTanggal,
  kreditur,
  onKreditur,
  pokok,
  onPokok,
  sisaPokok,
  onSisaPokok,
  akunKas,
  onAkunKas,
  akunBunga,
  onAkunBunga,
  tenor,
  onTenor,
  catatan,
  onCatatan,
  noBukti,
  onNoBukti,
  kasList,
  bungaList,
}: {
  mode: ModePinjamanApi;
  onUbahMode: (mode: ModePinjamanApi) => void;
  busy: boolean;
  tanggal: string;
  onTanggal: (tanggal: string) => void;
  kreditur: string;
  onKreditur: (kreditur: string) => void;
  pokok: number;
  onPokok: (pokok: number) => void;
  sisaPokok: number;
  onSisaPokok: (sisaPokok: number) => void;
  akunKas: string;
  onAkunKas: (akunKas: string) => void;
  akunBunga: string;
  onAkunBunga: (akunBunga: string) => void;
  tenor: string;
  onTenor: (tenor: string) => void;
  catatan: string;
  onCatatan: (catatan: string) => void;
  noBukti: string;
  onNoBukti: (noBukti: string) => void;
  kasList: Coa[];
  bungaList: Coa[];
}) {
  return (
    <div>
      <p className="mb-3 text-sm text-stone-600">
        Pilih <b>Pencairan baru</b> bila uang pinjaman baru diterima, atau{' '}
        <b>Sudah berjalan</b> bila pinjaman sudah ada sebelum aplikasi dipakai.
        Pencairan baru membuat jurnal otomatis, sedangkan pinjaman yang sudah
        berjalan tidak.
      </p>

      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Mode pinjaman">
        {(
          [
            ['PENCAIRAN', 'Pencairan baru', 'Uang pinjaman baru diterima'],
            ['BERJALAN', 'Sudah berjalan', 'Sisa pokok sudah ada di Saldo Awal'],
          ] as const
        ).map(([id, label, ket]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            disabled={busy}
            title={busy ? ALASAN_SIBUK : undefined}
            onClick={() => onUbahMode(id)}
            className={`rounded-xl border px-3 py-2 text-left transition-colors ${RING_FOKUS} ${
              mode === id
                ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                : 'border-stone-200 bg-white text-stone-700 hover:border-emerald-300'
            }`}
          >
            <span className="block font-bold">{label}</span>
            <span className="block text-helper text-stone-600">{ket}</span>
          </button>
        ))}
      </div>

      {mode === 'BERJALAN' && (
        <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[15px] text-amber-900">
          <p className="font-semibold">Peringatan Saldo Awal 2050</p>
          <p className="mt-1">
            Sisa pokok ini harus sudah tercatat di Saldo Awal sebagai Utang
            Lain-lain (2050). Pinjaman yang sudah berjalan tidak membuat jurnal
            pencairan; mencatatnya dua kali akan membuat kas dan utang menjadi
            dobel.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label={mode === 'PENCAIRAN' ? 'Tanggal pencairan' : 'Tanggal mulai jadwal'}>
          <TextInput
            type="date"
            value={tanggal}
            max={tanggalLokal()}
            disabled={busy}
            onChange={(e) => onTanggal(e.target.value)}
          />
        </Field>
        <Field label="Kreditur / LPD">
          <TextInput
            value={kreditur}
            disabled={busy}
            placeholder="cth: LPD Desa Adat"
            onChange={(e) => onKreditur(e.target.value)}
          />
        </Field>
        {mode === 'PENCAIRAN' ? (
          <Field label="Pokok pinjaman (Rp)">
            <CurrencyInput
              value={pokok}
              disabled={busy}
              onChange={(n) => onPokok(n)}
            />
          </Field>
        ) : (
          <Field label="Sisa pokok saat ini (Rp)">
            <CurrencyInput
              value={sisaPokok}
              disabled={busy}
              onChange={(n) => onSisaPokok(n)}
            />
          </Field>
        )}
        {mode === 'PENCAIRAN' && (
          <Field label="Akun kas / bank penerima">
            <Select
              value={akunKas}
              disabled={busy}
              onChange={(e) => onAkunKas(e.target.value)}
            >
              {kasList.map((k) => (
                <option key={k.kode} value={k.kode}>
                  {k.kode} — {k.nama}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Akun bunga pinjaman">
          <Select
            value={akunBunga}
            disabled={busy || bungaList.length === 0}
            onChange={(e) => onAkunBunga(e.target.value)}
          >
            {bungaList.length === 0 && (
              <option value="">— belum ada akun bunga —</option>
            )}
            {bungaList.map((b) => (
              <option key={b.kode} value={b.kode}>
                {b.kode} — {b.nama}
              </option>
            ))}
          </Select>
          {bungaList.length === 0 && (
            <p className="text-helper text-amber-800">
              Tidak ada akun BEBAN aktif selain 5050 BIAYA LAIN-LAIN. Akun 5050
              dipakai untuk denda dan tidak boleh dipilih sebagai bunga; tambah
              atau aktifkan akun bunga (mis. 5063 BEBAN BUNGA PINJAMAN) di
              master akun.
            </p>
          )}
        </Field>
        <Field label="Tenor (bulan, opsional)">
          <TextInput
            type="number"
            min={1}
            value={tenor}
            disabled={busy}
            placeholder="cth: 12"
            onChange={(e) => onTenor(e.target.value)}
          />
        </Field>
        <Field label="Catatan (opsional)">
          <TextInput
            value={catatan}
            disabled={busy}
            placeholder="cth: pinjaman untuk pembangunan"
            onChange={(e) => onCatatan(e.target.value)}
          />
        </Field>
        {mode === 'PENCAIRAN' && (
          <Field label="No. bukti jurnal (opsional)">
            <TextInput
              value={noBukti}
              disabled={busy}
              placeholder="cth: JU-2026-0001"
              onChange={(e) => onNoBukti(e.target.value)}
            />
          </Field>
        )}
      </div>
    </div>
  );
}
