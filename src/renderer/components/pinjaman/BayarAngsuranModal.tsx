import { formatRp } from '../../../utils/format.js';
import { tanggalLokal } from '../../../utils/tanggal.js';
import {
  alasanTombolNonaktif,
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
import { sisaAngsuran, type FormBayar } from './bantuan.js';
import type { Coa } from '../../../db/coa.js';

export type BayarAngsuranModalProps = {
  bayar: FormBayar;
  alasan: string;
  perluKonfirmasi: boolean;
  err: string | null;
  busy: boolean;
  kasList: Coa[];
  onUbah: (patch: Partial<FormBayar>) => void;
  onAlasan: (alasan: string) => void;
  onAlasanSentuh: () => void;
  onPerluKonfirmasi: (perlu: boolean) => void;
  onErr: (err: string | null) => void;
  onSimpan: (konfirmasi?: boolean) => void;
  onTutup: () => void;
};

/**
 * UI-PJ03 — modal "Bayar Angsuran".
 *
 * Hanya merender markup; seluruh state, guard target/dirty, dan aksi simpan
 * tetap di `usePinjamanTab` agar perilaku lama (termasuk guard klik ganda)
 * tidak berubah. Judul menyebut angsuran ke-N dan kreditur supaya operator
 * tahu target pembayaran tanpa harus mencari baris jadwal di belakang modal.
 */
export function BayarAngsuranModal({
  bayar,
  alasan,
  perluKonfirmasi,
  err,
  busy,
  kasList,
  onUbah,
  onAlasan,
  onAlasanSentuh,
  onPerluKonfirmasi,
  onErr,
  onSimpan,
  onTutup,
}: BayarAngsuranModalProps) {
  const sisa = sisaAngsuran(bayar.angsuran);
  const total = bayar.pokok + bayar.bunga + bayar.denda;
  const pokokMelebihiSisa = bayar.pokok > sisa.sisaPokok;
  const bungaMelebihiSisa = bayar.bunga > sisa.sisaBunga;

  return (
    <Modal
      judul={`Bayar angsuran ke-${bayar.angsuran.ke} — ${bayar.pinjaman.kreditur}`}
      deskripsi="Form diisi dengan sisa pokok dan bunga. Anda dapat membayar sebagian lalu melanjutkan nanti; pokok tidak boleh melebihi sisa, dan bunga di atas sisa memerlukan konfirmasi serta alasan."
      maxWidth="42rem"
      sibuk={busy}
      onTutup={onTutup}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm text-stone-600">
          Pembayaran dapat dicatat beberapa kali sampai pokok dan bunga
          angsuran lunas; setiap catatan membuat jurnal seimbang tersendiri.
        </p>
        <Badge tone={total > 0 ? 'green' : 'amber'}>
          Total {formatRp(total)}
        </Badge>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Tanggal bayar">
          <TextInput
            type="date"
            value={bayar.tanggal}
            max={tanggalLokal()}
            disabled={busy}
            onChange={(e) => onUbah({ tanggal: e.target.value })}
          />
        </Field>
        <Field label="Akun kas / bank">
          <Select
            value={bayar.akunKas}
            disabled={busy}
            onChange={(e) => onUbah({ akunKas: e.target.value })}
          >
            {kasList.map((k) => (
              <option key={k.kode} value={k.kode}>
                {k.kode} — {k.nama}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Catatan (opsional)">
          <TextInput
            value={bayar.catatan}
            disabled={busy}
            placeholder="cth: angsuran bulan ini"
            onChange={(e) => onUbah({ catatan: e.target.value })}
          />
        </Field>
        <Field label="Pokok dibayar (Rp)">
          <CurrencyInput
            value={bayar.pokok}
            disabled={busy}
            onChange={(n) => onUbah({ pokok: n })}
          />
        </Field>
        <Field label="Bunga dibayar (Rp)">
          <CurrencyInput
            value={bayar.bunga}
            disabled={busy}
            onChange={(n) => onUbah({ bunga: n })}
          />
        </Field>
        <Field label="Denda (Rp, opsional)">
          <CurrencyInput
            value={bayar.denda}
            disabled={busy}
            onChange={(n) => onUbah({ denda: n })}
          />
        </Field>
      </div>

      <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
        <p>
          Sisa saat ini: pokok <b>{formatRp(sisa.sisaPokok)}</b> · bunga{' '}
          <b>{formatRp(sisa.sisaBunga)}</b>
        </p>
        <p className="mt-1">
          Rencana awal: pokok <b>{formatRp(bayar.angsuran.pokok)}</b> · bunga{' '}
          <b>{formatRp(bayar.angsuran.bunga)}</b>
        </p>
        <p className="mt-1">
          Jurnal otomatis: pokok, bunga, dan denda dibayar dari kas yang dipilih.
        </p>
        {bungaMelebihiSisa && (
          <p className="mt-1 font-semibold text-amber-800">
            Bunga melebihi sisa yang tercatat. Konfirmasi dengan alasan
            diperlukan; jadwal tidak berubah.
          </p>
        )}
      </div>

      {(perluKonfirmasi || bungaMelebihiSisa) && (
        <div className="mt-3">
          <Field label="Alasan konfirmasi (wajib ≥ 5 karakter)">
            <TextArea
              value={alasan}
              disabled={busy}
              placeholder="cth: pembulatan sesuai kesepakatan LPD"
              onChange={(e) => {
                onAlasan(e.target.value);
                onAlasanSentuh();
              }}
            />
          </Field>
        </div>
      )}

      {!perluKonfirmasi && <ErrorBox msg={err} />}

      {perluKonfirmasi && (
        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[15px] text-amber-900">
          <p className="font-semibold">Perlu konfirmasi</p>
          <p className="mt-1">{err}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              disabled={busy || alasan.trim().length < 5}
              onClick={() => void onSimpan(true)}
            >
              Ya, bayar dengan konfirmasi
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                onPerluKonfirmasi(false);
                onErr(null);
              }}
            >
              Ubah isian
            </Button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          disabled={busy || !bayar.akunKas || total <= 0 || pokokMelebihiSisa}
          title={alasanTombolNonaktif({
            sibuk: busy,
            alasan: !bayar.akunKas
              ? 'Pilih akun kas/bank dulu.'
              : total <= 0
                ? 'Isi pokok, bunga, atau denda yang dibayar (di atas nol).'
                : pokokMelebihiSisa
                  ? `Pokok melebihi sisa pinjaman (${formatRp(sisa.sisaPokok)}); kurangi jumlah pokok.`
                  : null,
          })}
          onClick={() => void onSimpan()}
        >
          {busy ? 'Menyimpan…' : 'Bayar Angsuran'}
        </Button>
        {/* UI-A13: kasus pokok > sisa paling sering mengejutkan operator;
            tunjukkan alasannya. */}
        {pokokMelebihiSisa && (
          <span className="text-sm font-semibold text-amber-800">
            Pokok dibayar melebihi sisa pinjaman — kurangi jumlah pokok.
          </span>
        )}
        <Button variant="ghost" disabled={busy} onClick={onTutup}>
          Batal
        </Button>
      </div>
    </Modal>
  );
}
