import type { Coa } from '../../../db/coa.js';
import type { ModePinjamanApi } from '../../lib/api.js';
import { formatRp } from '../../../utils/format.js';
import { tanggalLokal } from '../../../utils/tanggal.js';
import {
  ALASAN_SIBUK,
  Button,
  Card,
  CurrencyInput,
  ErrorBox,
  Field,
  InfoBox,
  RING_FOKUS,
  Select,
  TextInput,
} from '../ui.js';
import type { BarisJadwal } from './bantuan.js';
import { KontrolJadwalOtomatis } from './jadwal.js';

export type FormPinjamanProps = {
  mode: ModePinjamanApi;
  onUbahMode: (mode: ModePinjamanApi) => void;
  busy: boolean;
  err: string | null;
  info: string | null;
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
  jadwal: BarisJadwal[];
  onUbahJadwal: (i: number, patch: Partial<BarisJadwal>) => void;
  onTambahJadwal: () => void;
  onHapusJadwal: (i: number) => void;
  targetPokok: number;
  totalPokokJadwal: number;
  cocokPokok: boolean;
  bungaRencana: number;
  onBungaRencana: (nominal: number) => void;
  infoJadwal: string | null;
  onMintaIsiJadwal: () => void;
  alasanSimpan: string | null;
  onSimpan: () => void;
};

export function FormPinjaman({
  mode,
  onUbahMode,
  busy,
  err,
  info,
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
  jadwal,
  onUbahJadwal,
  onTambahJadwal,
  onHapusJadwal,
  targetPokok,
  totalPokokJadwal,
  cocokPokok,
  bungaRencana,
  onBungaRencana,
  infoJadwal,
  onMintaIsiJadwal,
  alasanSimpan,
  onSimpan,
}: FormPinjamanProps) {
  return (
    <Card>
      <h2 className="mb-1 text-lg font-bold">Catat Pinjaman LPD</h2>
      <p className="mb-3 text-sm text-stone-600">
        Catat pinjaman dari LPD dan jadwal angsurannya. Pilih{' '}
        <b>Pencairan baru</b> bila uang pinjaman baru diterima, atau{' '}
        <b>Sudah berjalan</b> bila pinjaman sudah ada sebelum aplikasi dipakai.
        Jadwal diisi manual dari perjanjian LPD; aplikasi tidak menghitung
        amortisasi sendiri. Pencairan baru membuat jurnal otomatis, sedangkan
        pinjaman yang sudah berjalan tidak.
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

      <ErrorBox msg={err} />
      {info && (
        <InfoBox className="mb-2">{info}</InfoBox>
      )}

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
            disabled={busy}
            onChange={(e) => onAkunBunga(e.target.value)}
          >
            {bungaList.map((b) => (
              <option key={b.kode} value={b.kode}>
                {b.kode} — {b.nama}
              </option>
            ))}
          </Select>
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

      <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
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
          onBungaRencana={(n) => onBungaRencana(n)}
          onIsi={onMintaIsiJadwal}
        />

        {infoJadwal && <InfoBox className="mt-3">{infoJadwal}</InfoBox>}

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

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          disabled={busy || alasanSimpan !== null}
          title={
            busy
              ? ALASAN_SIBUK
              : (alasanSimpan ?? undefined)
          }
          onClick={onSimpan}
        >
          {busy ? 'Menyimpan…' : 'Simpan Pinjaman LPD'}
        </Button>
        <span className="text-sm text-stone-500">
          {mode === 'PENCAIRAN'
            ? 'Jurnal pencairan dan jadwal disimpan bersama.'
            : 'Mode sudah berjalan tidak membuat jurnal pencairan baru.'}
        </span>
        {!busy && alasanSimpan && (
          <span className="text-sm font-semibold text-amber-800" role="status">
            {alasanSimpan}
          </span>
        )}
      </div>
    </Card>
  );
}
