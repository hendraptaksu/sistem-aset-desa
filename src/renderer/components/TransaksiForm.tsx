import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AKUN_HUTANG_USAHA,
  AKUN_MODAL,
  AKUN_PIUTANG,
  isAkunKasData,
  type Coa,
} from '../../db/coa.js';
import {
  buatJurnalBayar,
  buatJurnalBayarUtangUsaha,
  buatJurnalCatatPiutang,
  buatJurnalCatatUtangUsaha,
  buatJurnalPindahDana,
  buatJurnalTerimaUang,
  type DasarFormJurnal,
} from '../../core/forms.js';
import { tanggalKalenderValid, type JurnalInput } from '../../core/posting.js';
import { formatRp, formatTanggal } from '../../utils/format.js';
import { tanggalLokal } from '../../utils/tanggal.js';
import { api, isPerluAlasan, isPerluKonfirmasi } from '../lib/api.js';
import {
  PESAN_ALASAN_PERINGATAN_MIN,
  alasanPeringatanCukup,
  opsiPeringatanApi,
  rapikanAlasanPeringatan,
} from '../lib/peringatan.js';
import {
  adalahErrorSaldoAwal,
  opsiSaldoAwal,
  tandaiMulaiTanpaSaldoAwal,
} from '../lib/saldoAwal.js';
import { useTabGuard } from '../lib/tabGuard.js';
import {
  alasanTombolNonaktif,
  Badge,
  Button,
  Card,
  CurrencyInput,
  ErrorBox,
  Field,
  LockModal,
  PeringatanModal,
  Select,
  TextInput,
} from './ui.js';
import { PesanToast, Toast } from './Toast.js';
import { SaldoAwalGuard } from './SaldoAwalGuard.js';
import { PetunjukAkunKembar } from './PetunjukAkunKembar.js';
import { SaranNomorBukti } from './SaranNomorBukti.js';
import {
  PESAN_MUAT_GAGAL,
  PESAN_PROSES_GAGAL,
  PESAN_TANGGAL_TIDAK_VALID,
  pesanError,
} from '../../utils/pesanError.js';

/** Jenis transaksi yang sudah punya form terpandu. */
export type JenisFormTransaksi =
  | 'TERIMA'
  | 'BAYAR'
  | 'PINDAH'
  | 'CATAT_UTANG'
  | 'BAYAR_UTANG'
  | 'CATAT_PIUTANG';

/** Kolom yang sama untuk Terima Uang & Bayar (kas + akun lawan). */
type FormTransaksi = DasarFormJurnal & {
  akunKas: string;
  akunLawan: string;
};

/** Nilai mentah form; dipetakan ke builder sesuai jenis transaksi. */
type NilaiForm = {
  tanggal: string;
  akunKas: string;
  akunLawan: string;
  akunKe: string;
  nominal: number;
  keterangan: string;
  noBukti?: string;
  alasan?: string;
};

type GrupAkun = { label: string; akun: Coa[] };

type KonfigurasiDasar = {
  judul: string;
  deskripsi: string;
  placeholderKeterangan: string;
  /** Dipakai pratinjau saat keterangan masih kosong (simpan tetap wajib isi). */
  keteranganPratinjau: string;
  labelTombol: string;
};

type KonfigurasiKasLawan = KonfigurasiDasar & {
  mode: 'KAS_LAWAN';
  labelKas: string;
  labelLawan: string;
  hintLawan: string;
  labelKasBaris: string;
  labelLawanBaris: string;
  /** Posisi akun kas di baris jurnal: kas bisa di debit (Terima) atau kredit (Bayar). */
  posisiKas: 'DEBIT' | 'KREDIT';
  buat: (form: FormTransaksi) => JurnalInput;
  grupLawan: (coa: Coa[]) => GrupAkun[];
  akunLawanAwal: (coa: Coa[]) => string;
};

type KonfigurasiPindah = KonfigurasiDasar & {
  mode: 'PINDAH';
};

type KonfigurasiBebanUtang = KonfigurasiDasar & {
  mode: 'BEBAN_UTANG';
  labelBeban: string;
  hintBeban: string;
};

type KonfigurasiBayarUtang = KonfigurasiDasar & {
  mode: 'BAYAR_UTANG';
  labelKas: string;
  hintKas: string;
};

type KonfigurasiPendapatanPiutang = KonfigurasiDasar & {
  mode: 'PENDAPATAN_PIUTANG';
  labelPendapatan: string;
  hintPendapatan: string;
};

type KonfigurasiForm =
  | KonfigurasiKasLawan
  | KonfigurasiPindah
  | KonfigurasiBebanUtang
  | KonfigurasiBayarUtang
  | KonfigurasiPendapatanPiutang;


/** Pilihan awal akun lawan Bayar: 5010/5000, lalu beban pertama. */
function akunLawanAwalBayar(coa: Coa[]): string {
  const beban = coa.filter((a) => a.tipe === 'BEBAN' && a.aktif !== false);
  return (
    beban.find((a) => a.kode === '5010')?.kode ??
    beban.find((a) => a.kode === '5000')?.kode ??
    beban[0]?.kode ??
    ''
  );
}

/** Pilihan awal akun beban untuk Catat Utang Usaha: 5003, lalu beban pertama. */
function akunBebanAwalUtang(coa: Coa[]): string {
  const beban = coa.filter((a) => a.tipe === 'BEBAN' && a.aktif !== false);
  return (
    beban.find((a) => a.kode === '5003')?.kode ??
    beban[0]?.kode ??
    ''
  );
}

/** Pilihan awal akun pendapatan untuk Catat Piutang: 4050, lalu pendapatan pertama. */
function akunPendapatanAwalPiutang(coa: Coa[]): string {
  const pendapatan = coa.filter(
    (a) => a.tipe === 'PENDAPATAN' && a.aktif !== false,
  );
  return (
    pendapatan.find((a) => a.kode === '4050')?.kode ??
    pendapatan[0]?.kode ??
    ''
  );
}

const KONFIG: Record<JenisFormTransaksi, KonfigurasiForm> = {
  TERIMA: {
    mode: 'KAS_LAWAN',
    judul: 'Terima Uang',
    deskripsi:
      'Catat uang yang masuk ke kas atau bank. Isi sumber uangnya — pendapatan usaha/punia, pelunasan piutang, atau setoran modal.',
    labelKas: 'Uang masuk ke',
    labelLawan: 'Sumber uang',
    hintLawan:
      'Pilih akun pendapatan. Untuk pelunasan piutang pilih 1050 PIUTANG LAIN LAIN; bila setoran modal, pilih 3000 MODAL.',
    placeholderKeterangan: 'cth: Pendapatan parkir bulan Oktober',
    keteranganPratinjau: 'Transaksi harian',
    labelTombol: 'Simpan Transaksi',
    labelKasBaris: 'Uang masuk',
    labelLawanBaris: 'Sumber',
    posisiKas: 'DEBIT',
    buat: buatJurnalTerimaUang,
    grupLawan: (coa) => {
      const pendapatan = coa.filter((a) => a.tipe === 'PENDAPATAN' && a.aktif !== false);
      const piutang = coa.find((a) => a.kode === AKUN_PIUTANG);
      const modal = coa.find((a) => a.kode === AKUN_MODAL);
      const grup: GrupAkun[] = [];
      if (pendapatan.length > 0) grup.push({ label: 'Pendapatan', akun: pendapatan });
      if (piutang) grup.push({ label: 'Pelunasan piutang', akun: [piutang] });
      if (modal) grup.push({ label: 'Setoran modal', akun: [modal] });
      return grup;
    },
    akunLawanAwal: (coa) =>
      (coa.find((a) => a.tipe === 'PENDAPATAN' && a.aktif !== false) ??
        coa.find((a) => a.kode === AKUN_MODAL))?.kode ?? '',
  },
  BAYAR: {
    mode: 'KAS_LAWAN',
    judul: 'Bayar / Beban',
    deskripsi:
      'Catat uang yang keluar dari kas atau bank untuk belanja atau biaya. Sistem menyusun jurnalnya otomatis.',
    labelKas: 'Uang keluar dari',
    labelLawan: 'Untuk pembayaran',
    hintLawan:
      'Pilih akun beban untuk belanja/biaya. Untuk panjar gunakan menu Buku Panjar; untuk pinjaman/utang gunakan kartu Catat Utang / Bayar Utang.',
    placeholderKeterangan: 'cth: Bayar listrik bulan Oktober',
    keteranganPratinjau: 'Transaksi harian',
    labelTombol: 'Simpan Transaksi',
    labelKasBaris: 'Uang keluar',
    labelLawanBaris: 'Pembayaran',
    posisiKas: 'KREDIT',
    buat: buatJurnalBayar,
    grupLawan: (coa) => {
      const beban = coa.filter((a) => a.tipe === 'BEBAN' && a.aktif !== false);
      return beban.length > 0 ? [{ label: 'Beban', akun: beban }] : [];
    },
    akunLawanAwal: akunLawanAwalBayar,
  },
  PINDAH: {
    mode: 'PINDAH',
    judul: 'Pindah Dana',
    deskripsi:
      'Pindahkan uang antar dompet kas/bank — misalnya dari LPD ke Kas Bendahara. Total kas tidak berubah; hanya saldo tiap dompet yang berpindah.',
    placeholderKeterangan: 'cth: Pindah kas LPD ke Kas Bendahara',
    keteranganPratinjau: 'Pindah dana',
    labelTombol: 'Simpan Pindah Dana',
  },
  CATAT_UTANG: {
    mode: 'BEBAN_UTANG',
    judul: 'Catat Utang Usaha',
    deskripsi:
      'Catat pembelian atau perbaikan yang dibayar belakangan. Beban masuk Laba Rugi dan Utang Usaha (2060) bertambah. Kas belum keluar.',
    placeholderKeterangan: 'cth: Perbaikan gedung — utang ke Toko Bangunan Jaya',
    keteranganPratinjau: 'Pembelian/perbaikan kredit',
    labelTombol: 'Simpan Utang Usaha',
    labelBeban: 'Akun beban (untuk Laba Rugi)',
    hintBeban:
      'Pilih akun beban, mis. 5003 BAGA WEWANGUNAN. Tulis nama kreditur di Keterangan.',
  },
  BAYAR_UTANG: {
    mode: 'BAYAR_UTANG',
    judul: 'Bayar Utang Usaha',
    deskripsi:
      'Catat pembayaran utang usaha (2060). Kas/bank berkurang; pembayaran masuk kelompok Operasi di Arus Kas.',
    placeholderKeterangan: 'cth: Bayar utang bahan ke Toko Bangunan Jaya',
    keteranganPratinjau: 'Pembayaran utang usaha',
    labelTombol: 'Simpan Pembayaran Utang',
    labelKas: 'Uang keluar dari',
    hintKas: 'Pilih kas/bank sumber. Tulis nama kreditur di Keterangan.',
  },
  CATAT_PIUTANG: {
    mode: 'PENDAPATAN_PIUTANG',
    judul: 'Catat Piutang',
    deskripsi:
      'Catat pendapatan yang sudah diterima petugas tetapi belum disetor ke kas pura. Piutang (1050) bertambah dan pendapatan diakui; kas pura belum masuk.',
    placeholderKeterangan:
      'cth: Pendapatan lain-lain diterima petugas, belum disetor — nama petugas',
    keteranganPratinjau: 'Pendapatan diterima petugas, belum disetor',
    labelTombol: 'Simpan Piutang',
    labelPendapatan: 'Akun pendapatan (Laba Rugi)',
    hintPendapatan:
      'Pilih akun pendapatan, mis. 4050 PENDAPATAN LAIN LAIN. Tulis nama pihak di Keterangan, mis. nama petugas yang menerima uang.',
  },
};

export type StatusSisaUtang =
  | { status: 'idle' }
  | { status: 'memuat' }
  | { status: 'sukses'; saldoAkhir: number }
  | { status: 'gagal'; pesan: string };

/** Nominal isian hanya untuk saldo utang positif; selain itu tidak ada isian. */
export function nominalSisaUtang(saldoAkhir: number): number | null {
  return Number.isInteger(saldoAkhir) && saldoAkhir > 0 ? saldoAkhir : null;
}

/** Saldo 2060 s/d tanggal transaksi (dalam sen, sesuai konvensi aplikasi). */
export async function muatSisaUtangUsaha(tanggal: string): Promise<number> {
  const hasil = await api.laporanBukuBesar({
    akun_kode: AKUN_HUTANG_USAHA,
    sampai: tanggal,
  });
  return hasil.saldoAkhir;
}

/**
 * T-PT06: saldo 1050 (piutang / kas belum disetor) s/d tanggal transaksi.
 * Nilainya agregat, tanpa rincian per petugas (D5).
 */
export async function muatSisaPiutang(tanggal: string): Promise<number> {
  const hasil = await api.laporanBukuBesar({
    akun_kode: AKUN_PIUTANG,
    sampai: tanggal,
  });
  return hasil.saldoAkhir;
}

/**
 * T-PT06: panel sisa piutang hanya relevan saat sumber uang yang dipilih
 * adalah akun 1050 pada form Terima Uang. Sumber lain tidak menampilkannya.
 */
export function tampilkanSisaPiutang(
  jenis: JenisFormTransaksi,
  akunLawan: string,
): boolean {
  return jenis === 'TERIMA' && akunLawan === AKUN_PIUTANG;
}

/**
 * Pemuat yang hanya menerima hasil permintaan terbaru. Permintaan lama tetap
 * berjalan, tetapi hasilnya menjadi `null` agar tidak menimpa tanggal baru.
 */
export function buatPemuatSisaUtang(
  ambil: (tanggal: string) => Promise<number> = muatSisaUtangUsaha,
): {
  muat: (tanggal: string) => Promise<number | null>;
  batalkan: () => void;
} {
  let nomorTerakhir = 0;
  return {
    async muat(tanggal: string): Promise<number | null> {
      const nomor = ++nomorTerakhir;
      const saldoAkhir = await ambil(tanggal);
      return nomor === nomorTerakhir ? saldoAkhir : null;
    },
    batalkan(): void {
      nomorTerakhir += 1;
    },
  };
}

/** Kotak info sisa Utang Usaha; dipisah agar mudah diuji tanpa IPC. */
export function SisaUtangUsahaInfo({
  status,
  onIsi,
}: {
  status: StatusSisaUtang;
  onIsi: (nominal: number) => void;
}) {
  return (
    <div
      data-testid="sisa-utang-usaha"
      className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[15px] text-amber-900"
    >
      <div role="status" aria-live="polite" aria-atomic="true">
        {status.status === 'memuat' ? (
          <p>Memuat sisa Utang Usaha (2060)…</p>
        ) : status.status === 'gagal' ? (
          <p>
            Sisa Utang Usaha (2060) gagal dimuat. {status.pesan} Form tetap bisa
            diisi manual.
          </p>
        ) : status.status === 'idle' ? (
          <p>Isi tanggal yang valid untuk melihat sisa Utang Usaha (2060).</p>
        ) : (
          <>
            <p className="font-semibold">
              {`Sisa Utang Usaha (2060) saat ini: ${formatRp(status.saldoAkhir)}`}
            </p>
            {status.saldoAkhir <= 0 && (
              <p className="mt-1 text-sm">
                {status.saldoAkhir === 0
                  ? 'Tidak ada sisa utang usaha (2060) per tanggal ini.'
                  : 'Saldo tidak menunjukkan utang yang perlu dibayar.'}
              </p>
            )}
          </>
        )}
      </div>
      {status.status === 'sukses' && status.saldoAkhir > 0 && (
        <div className="mt-2 flex justify-end">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onIsi(status.saldoAkhir)}
          >
            Isi sesuai sisa utang
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * T-PT06: kotak info sisa piutang (1050) untuk form Terima Uang saat sumber
 * 1050 dipilih. Dipisah dari form agar mudah diuji tanpa IPC. `nominal`
 * opsional dipakai untuk memberi petunjuk sebelum submit bila isian melebihi
 * saldo; backend T-PT01 tetap menjadi pengaman terakhir.
 */
export function SisaPiutangInfo({
  status,
  onIsi,
  nominal,
}: {
  status: StatusSisaUtang;
  onIsi: (nominal: number) => void;
  /** Nominal yang sedang diisi di form (sen). */
  nominal?: number;
}) {
  const sukses = status.status === 'sukses' ? status : null;
  const saldo = sukses?.saldoAkhir ?? 0;
  const nominalTerisi = nominal ?? 0;
  const melebihi =
    sukses !== null && nominalTerisi > 0 && nominalTerisi > Math.max(saldo, 0);

  return (
    <div
      data-testid="sisa-piutang"
      className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[15px] text-sky-900"
    >
      <div role="status" aria-live="polite" aria-atomic="true">
        {status.status === 'memuat' ? (
          <p>Memuat sisa piutang (1050)…</p>
        ) : status.status === 'gagal' ? (
          <p>
            Sisa piutang (1050) gagal dimuat. {status.pesan} Form tetap bisa diisi
            manual.
          </p>
        ) : status.status === 'idle' ? (
          <p>Isi tanggal yang valid untuk melihat sisa piutang (1050).</p>
        ) : (
          <>
            <p className="font-semibold">
              {`Sisa piutang (1050) saat ini: ${formatRp(status.saldoAkhir)}`}
            </p>
            {status.saldoAkhir < 0 && (
              <p className="mt-1 text-sm" role="alert">
                Saldo piutang (1050) negatif — setoran pelunasan melebihi piutang
                yang tercatat. Periksa Catat Piutang atau koreksi jurnal 1050
                sebelum menyimpan setoran berikutnya.
              </p>
            )}
            {status.saldoAkhir === 0 && (
              <p className="mt-1 text-sm">
                Tidak ada sisa piutang (1050) per tanggal ini. Catat piutang
                terlebih dahulu bila uangnya belum tercatat.
              </p>
            )}
          </>
        )}
      </div>
      {melebihi && sukses && (
        <p
          role="alert"
          data-testid="peringatan-nominal-piutang"
          className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"
        >
          {`Nominal melebihi sisa piutang (1050) ${formatRp(sukses.saldoAkhir)}. ` +
            'Kelebihan setoran akan membuat saldo 1050 minus; periksa lagi sebelum menyimpan.'}
        </p>
      )}
      {sukses && sukses.saldoAkhir > 0 && (
        <div className="mt-2 flex justify-end">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onIsi(sukses.saldoAkhir)}
          >
            Isi sesuai sisa piutang
          </Button>
        </div>
      )}
    </div>
  );
}

export function FormTransaksiTerpandu({
  jenis,
  coa,
  memuat = false,
  onTersimpan,
}: {
  jenis: JenisFormTransaksi;
  coa: Coa[];
  memuat?: boolean;
  /** Dipanggil setelah transaksi tersimpan agar daftar terakhir ikut segar. */
  onTersimpan?: () => void;
}) {
  const konfigurasi = KONFIG[jenis];
  const pindah = konfigurasi.mode === 'PINDAH';
  const bebanUtang = konfigurasi.mode === 'BEBAN_UTANG';
  const bayarUtang = konfigurasi.mode === 'BAYAR_UTANG';
  const pendapatanPiutang = konfigurasi.mode === 'PENDAPATAN_PIUTANG';
  const kasAwal = coa.find((a) => isAkunKasData(a) && a.aktif !== false)?.kode ?? '';
  const { setDirty } = useTabGuard();

  // UI-07: isian yang ditinggalkan hanya boleh menandai tab ini kotor. Saat
  // form di-unmount (pindah tab/ganti jenis), bersihkan agar tidak bocor.
  useEffect(() => () => setDirty(false), [setDirty]);

  const [tanggal, setTanggal] = useState(tanggalLokal());
  const [akunKas, setAkunKas] = useState(kasAwal);
  const [akunLawan, setAkunLawan] = useState(() => {
    if (konfigurasi.mode === 'KAS_LAWAN') return konfigurasi.akunLawanAwal(coa);
    if (konfigurasi.mode === 'BEBAN_UTANG') return akunBebanAwalUtang(coa);
    if (konfigurasi.mode === 'PENDAPATAN_PIUTANG')
      return akunPendapatanAwalPiutang(coa);
    return '';
  });
  const [akunKe, setAkunKe] = useState(
    () =>
      coa.find((a) => isAkunKasData(a) && a.aktif !== false && a.kode !== kasAwal)?.kode ?? '',
  );
  const [nominal, setNominal] = useState(0);
  const [keterangan, setKeterangan] = useState('');
  const [noBukti, setNoBukti] = useState('');
  const [versiSaran, setVersiSaran] = useState(0);
  const [versiSisaUtang, setVersiSisaUtang] = useState(0);
  const [sisaUtang, setSisaUtang] = useState<StatusSisaUtang>({
    status: 'memuat',
  });
  // T-PT06: status terpisah agar panel 1050 tidak berbagi hasil dengan 2060.
  const [sisaPiutang, setSisaPiutang] = useState<StatusSisaUtang>({
    status: 'idle',
  });

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  // UI-13: penanda agar ringkasan error tetap difokuskan walau pesannya sama.
  const [errorSeq, setErrorSeq] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    tone: 'success' | 'error';
    pesan: string;
  } | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const nominalRef = useRef<HTMLDivElement | null>(null);
  const pemuatSisaUtangRef = useRef<ReturnType<
    typeof buatPemuatSisaUtang
  > | null>(null);
  if (pemuatSisaUtangRef.current === null) {
    pemuatSisaUtangRef.current = buatPemuatSisaUtang();
  }
  // T-PT06: pemuat terpisah untuk 1050; pola penjaga hasil lama sama.
  const pemuatSisaPiutangRef = useRef<ReturnType<
    typeof buatPemuatSisaUtang
  > | null>(null);
  if (pemuatSisaPiutangRef.current === null) {
    pemuatSisaPiutangRef.current = buatPemuatSisaUtang(muatSisaPiutang);
  }
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lockOpen, setLockOpen] = useState(false);
  const [pesanKonfirmasi, setPesanKonfirmasi] = useState<string | null>(null);
  const [errorKonfirmasi, setErrorKonfirmasi] = useState<string | null>(null);
  /** Alasan kunci periode dan alasan peringatan sengaja dipisah (AKT-07). */
  const alasanPeriodeRef = useRef('');
  const alasanPeringatanRef = useRef('');
  const [saldoAwalOpen, setSaldoAwalOpen] = useState(false);
  const saldoAwalPendingRef = useRef<{
    konfirmasi?: boolean;
  }>({});
  // T-PT06: hanya form Terima Uang dengan sumber 1050 yang menampilkan panel.
  const piutangTerpilih = tampilkanSisaPiutang(jenis, akunLawan);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    [],
  );

  // Pesan detail tetap di atas form. Saat gagal, pindahkan fokus ke ringkasan
  // itu agar pengguna yang berada di dekat tombol simpan langsung membacanya.
  useEffect(() => {
    if (!err) return;
    const ringkasan = errorRef.current;
    if (!ringkasan) return;
    ringkasan.focus({ preventScroll: true });
    ringkasan.scrollIntoView({ block: 'center' });
  }, [err, errorSeq]);

  // Sisa Utang Usaha (2060) s/d tanggal transaksi. Form tetap bisa dipakai
  // manual bila pemuatan gagal; hasil tanggal lama tidak boleh menimpa baru.
  useEffect(() => {
    if (!bayarUtang) return;
    const pemuat = pemuatSisaUtangRef.current;
    if (!pemuat) return;
    if (!tanggalKalenderValid(tanggal)) {
      pemuat.batalkan();
      setSisaUtang({ status: 'idle' });
      return;
    }
    let aktif = true;
    setSisaUtang({ status: 'memuat' });
    pemuat
      .muat(tanggal)
      .then((saldoAkhir) => {
        if (!aktif || saldoAkhir === null) return;
        setSisaUtang({ status: 'sukses', saldoAkhir });
      })
      .catch((e) => {
        if (!aktif) return;
        setSisaUtang({
          status: 'gagal',
          pesan: pesanError(e, PESAN_MUAT_GAGAL),
        });
      });
    return () => {
      aktif = false;
      pemuat.batalkan();
    };
  }, [bayarUtang, tanggal, versiSisaUtang]);

  // T-PT06: sisa piutang (1050) s/d tanggal transaksi, hanya saat sumber 1050
  // dipilih. Hasil tanggal lama tidak boleh menimpa tanggal baru.
  useEffect(() => {
    if (!piutangTerpilih) {
      pemuatSisaPiutangRef.current?.batalkan();
      setSisaPiutang({ status: 'idle' });
      return;
    }
    const pemuat = pemuatSisaPiutangRef.current;
    if (!pemuat) return;
    if (!tanggalKalenderValid(tanggal)) {
      pemuat.batalkan();
      setSisaPiutang({ status: 'idle' });
      return;
    }
    let aktif = true;
    setSisaPiutang({ status: 'memuat' });
    pemuat
      .muat(tanggal)
      .then((saldoAkhir) => {
        if (!aktif || saldoAkhir === null) return;
        setSisaPiutang({ status: 'sukses', saldoAkhir });
      })
      .catch((e) => {
        if (!aktif) return;
        setSisaPiutang({
          status: 'gagal',
          pesan: pesanError(e, PESAN_MUAT_GAGAL),
        });
      });
    return () => {
      aktif = false;
      pemuat.batalkan();
    };
  }, [piutangTerpilih, tanggal, versiSisaUtang]);

  // COA dimuat async oleh TransaksiTab. Isi pilihan awal saat datanya tiba,
  // tanpa menimpa pilihan yang sudah dibuat operator.
  useEffect(() => {
    const kasAktif = coa.filter((a) => isAkunKasData(a) && a.aktif !== false);
    const kasPertama = kasAktif[0]?.kode ?? '';
    setAkunKas((sebelum) =>
      kasAktif.some((a) => a.kode === sebelum) ? sebelum : kasPertama,
    );
    if (konfigurasi.mode === 'KAS_LAWAN') {
      const pilihan = konfigurasi.grupLawan(coa).flatMap((g) => g.akun);
      const lawanAwal = konfigurasi.akunLawanAwal(coa);
      setAkunLawan((sebelum) =>
        pilihan.some((a) => a.kode === sebelum) ? sebelum : lawanAwal,
      );
    } else if (konfigurasi.mode === 'BEBAN_UTANG') {
      const pilihan = coa.filter((a) => a.tipe === 'BEBAN' && a.aktif !== false);
      const lawanAwal = akunBebanAwalUtang(coa);
      setAkunLawan((sebelum) =>
        pilihan.some((a) => a.kode === sebelum) ? sebelum : lawanAwal,
      );
    } else if (konfigurasi.mode === 'PENDAPATAN_PIUTANG') {
      const pilihan = coa.filter(
        (a) => a.tipe === 'PENDAPATAN' && a.aktif !== false,
      );
      const lawanAwal = akunPendapatanAwalPiutang(coa);
      setAkunLawan((sebelum) =>
        pilihan.some((a) => a.kode === sebelum) ? sebelum : lawanAwal,
      );
    } else if (konfigurasi.mode === 'PINDAH') {
      const tujuanAwal =
        kasAktif.find((a) => a.kode !== kasPertama)?.kode ?? '';
      setAkunKe((sebelum) =>
        kasAktif.some((a) => a.kode === sebelum) ? sebelum : tujuanAwal,
      );
    }
  }, [coa, konfigurasi]);

  const kasList = useMemo(
    () => coa.filter((a) => isAkunKasData(a) && a.aktif !== false),
    [coa],
  );
  const grupLawan = useMemo(() => {
    if (konfigurasi.mode === 'KAS_LAWAN') return konfigurasi.grupLawan(coa);
    if (konfigurasi.mode === 'BEBAN_UTANG')
      return [
        {
          label: 'Beban',
          akun: coa.filter((a) => a.tipe === 'BEBAN' && a.aktif !== false),
        },
      ];
    if (konfigurasi.mode === 'PENDAPATAN_PIUTANG')
      return [
        {
          label: 'Pendapatan',
          akun: coa.filter((a) => a.tipe === 'PENDAPATAN' && a.aktif !== false),
        },
      ];
    return [];
  }, [coa, konfigurasi]);
  const namaAkun = useMemo(
    () => new Map(coa.map((a) => [a.kode, `${a.kode} — ${a.nama}`])),
    [coa],
  );
  const labelAkun = (kode: string): string => namaAkun.get(kode) ?? kode;

  const susunJurnal = useCallback(
    (nilai: NilaiForm): JurnalInput => {
      if (konfigurasi.mode === 'PINDAH') {
        return buatJurnalPindahDana({
          tanggal: nilai.tanggal,
          dari: nilai.akunKas,
          ke: nilai.akunKe,
          nominal: nilai.nominal,
          keterangan: nilai.keterangan,
          daftarAkun: coa,
          ...(nilai.noBukti ? { noBukti: nilai.noBukti } : {}),
          ...(nilai.alasan ? { alasan: nilai.alasan } : {}),
        });
      }
      if (konfigurasi.mode === 'BEBAN_UTANG') {
        return buatJurnalCatatUtangUsaha({
          tanggal: nilai.tanggal,
          akunBeban: nilai.akunLawan,
          nominal: nilai.nominal,
          keterangan: nilai.keterangan,
          daftarAkun: coa,
          ...(nilai.noBukti ? { noBukti: nilai.noBukti } : {}),
          ...(nilai.alasan ? { alasan: nilai.alasan } : {}),
        });
      }
      if (konfigurasi.mode === 'BAYAR_UTANG') {
        return buatJurnalBayarUtangUsaha({
          tanggal: nilai.tanggal,
          akunKas: nilai.akunKas,
          nominal: nilai.nominal,
          keterangan: nilai.keterangan,
          daftarAkun: coa,
          ...(nilai.noBukti ? { noBukti: nilai.noBukti } : {}),
          ...(nilai.alasan ? { alasan: nilai.alasan } : {}),
        });
      }
      if (konfigurasi.mode === 'PENDAPATAN_PIUTANG') {
        return buatJurnalCatatPiutang({
          tanggal: nilai.tanggal,
          akunPendapatan: nilai.akunLawan,
          nominal: nilai.nominal,
          keterangan: nilai.keterangan,
          daftarAkun: coa,
          ...(nilai.noBukti ? { noBukti: nilai.noBukti } : {}),
          ...(nilai.alasan ? { alasan: nilai.alasan } : {}),
        });
      }
      return konfigurasi.buat({
        tanggal: nilai.tanggal,
        akunKas: nilai.akunKas,
        akunLawan: nilai.akunLawan,
        nominal: nilai.nominal,
        keterangan: nilai.keterangan,
        daftarAkun: coa,
        ...(nilai.noBukti ? { noBukti: nilai.noBukti } : {}),
        ...(nilai.alasan ? { alasan: nilai.alasan } : {}),
      });
    },
    [coa, konfigurasi],
  );

  // Pratinjau memakai builder yang sama dengan yang dipakai saat menyimpan.
  const pratinjau = useMemo(() => {
    if (!tanggalKalenderValid(tanggal))
      return { input: null as JurnalInput | null, error: PESAN_TANGGAL_TIDAK_VALID };
    if (pindah) {
      if (!akunKas || !akunKe)
        return { input: null as JurnalInput | null, error: null };
    } else if (bebanUtang || pendapatanPiutang) {
      if (!akunLawan) return { input: null as JurnalInput | null, error: null };
    } else if (bayarUtang) {
      if (!akunKas) return { input: null as JurnalInput | null, error: null };
    } else if (!akunKas || !akunLawan) {
      return { input: null as JurnalInput | null, error: null };
    }
    if (!Number.isInteger(nominal) || nominal <= 0)
      return { input: null as JurnalInput | null, error: null };
    try {
      return {
        input: susunJurnal({
          tanggal,
          akunKas,
          akunLawan,
          akunKe,
          nominal,
          // Keterangan boleh belum diisi saat pratinjau; saat simpan wajib.
          keterangan: keterangan.trim() || konfigurasi.keteranganPratinjau,
        }),
        error: null,
      };
    } catch (e) {
      return {
        input: null as JurnalInput | null,
        error: pesanError(e, PESAN_PROSES_GAGAL),
      };
    }
  }, [
    akunKas,
    akunKe,
    akunLawan,
    bayarUtang,
    bebanUtang,
    keterangan,
    konfigurasi.keteranganPratinjau,
    nominal,
    pendapatanPiutang,
    pindah,
    susunJurnal,
    tanggal,
  ]);

  const totalDebit = pratinjau.input?.baris.reduce((s, b) => s + b.debit, 0) ?? 0;
  const totalKredit = pratinjau.input?.baris.reduce((s, b) => s + b.kredit, 0) ?? 0;

  const akunLengkap = pindah
    ? Boolean(akunKas && akunKe && akunKas !== akunKe)
    : bebanUtang || pendapatanPiutang
      ? Boolean(akunLawan)
      : bayarUtang
        ? Boolean(akunKas)
        : Boolean(akunKas && akunLawan);
  const formSah =
    tanggalKalenderValid(tanggal) &&
    tanggal <= tanggalLokal() &&
    akunLengkap &&
    Number.isInteger(nominal) &&
    nominal > 0 &&
    Boolean(keterangan.trim());
  const tanggalMasaDepan =
    tanggalKalenderValid(tanggal) && tanggal > tanggalLokal();

  // UI-A13: tombol Simpan tidak boleh mati tanpa penjelasan. Sebut hanya isian
  // yang benar-benar belum lengkap agar pesan tidak menyuruh mengisi ulang
  // kolom yang sudah terisi. Pindah Dana dengan kurang dari dua kas/bank aktif
  // punya alasan sendiri karena operator tidak bisa memilih akun tujuan lain.
  const isianKurang = [
    !tanggalKalenderValid(tanggal) ? 'tanggal' : null,
    !akunLengkap ? 'akun' : null,
    !(Number.isInteger(nominal) && nominal > 0) ? 'nominal' : null,
    !keterangan.trim() ? 'keterangan' : null,
  ].filter((v): v is string => v !== null);
  const alasanSimpanNonaktif = memuat
    ? 'Memuat daftar akun…'
    : tanggalMasaDepan
      ? 'Tanggal transaksi tidak boleh melewati hari ini.'
      : !formSah
        ? pindah && kasList.length < 2
          ? 'Pindah dana butuh dua akun kas/bank aktif yang berbeda; tambah akunnya dulu di Daftar Akun.'
          : `Isi dulu: ${
              isianKurang.length > 2
                ? `${isianKurang.slice(0, -1).join(', ')}, dan ${isianKurang[isianKurang.length - 1]}`
                : isianKurang.join(' dan ')
            }.`
        : null;

  const labelBaris = (i: number): string => {
    if (konfigurasi.mode === 'PINDAH') {
      const tujuan = `Tujuan (masuk) — ${labelAkun(akunKe)}`;
      const asal = `Asal (keluar) — ${labelAkun(akunKas)}`;
      return i === 0 ? tujuan : asal;
    }
    if (konfigurasi.mode === 'BEBAN_UTANG') {
      const beban = `Beban — ${labelAkun(akunLawan)} (bertambah)`;
      const utang = 'Utang Usaha (2060) — bertambah';
      return i === 0 ? beban : utang;
    }
    if (konfigurasi.mode === 'BAYAR_UTANG') {
      const utang = 'Utang Usaha (2060) — berkurang';
      const kas = `Kas/Bank — ${labelAkun(akunKas)} (berkurang)`;
      return i === 0 ? utang : kas;
    }
    if (konfigurasi.mode === 'PENDAPATAN_PIUTANG') {
      const piutang = 'Piutang (1050) — bertambah';
      const pendapatan = `Pendapatan — ${labelAkun(akunLawan)} (diakui)`;
      return i === 0 ? piutang : pendapatan;
    }
    const kas = `${konfigurasi.labelKasBaris} — ${labelAkun(akunKas)}`;
    const lawan = `${konfigurasi.labelLawanBaris} — ${labelAkun(akunLawan)}`;
    const kasDiBarisIni = konfigurasi.posisiKas === 'DEBIT' ? i === 0 : i === 1;
    return kasDiBarisIni ? kas : lawan;
  };

  function tampilkanToast(berikut: {
    tone: 'success' | 'error';
    pesan: string;
  }): void {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(berikut);
    if (berikut.tone === 'success') {
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 6_000);
    }
  }

  // Error tetap ditampilkan lengkap di ringkasan atas; toast hanya penanda
  // visual singkat (tanpa live-region) agar tidak diumumkan dua kali.
  function tampilkanError(pesan: string): void {
    setErr(pesan);
    setErrorSeq((n) => n + 1);
    tampilkanToast({
      tone: 'error',
      pesan: 'Gagal menyimpan.\nLihat detail di atas.',
    });
  }

  async function simpan(
    opsi: {
      alasan?: string;
      alasanPeringatan?: string;
      konfirmasi?: boolean;
      konfirmasiTanpaSaldoAwal?: boolean;
    } = {},
  ): Promise<void> {
    if (busyRef.current) return;
    setErr(null);
    setInfo(null);
    // Saat operator mengirim alasan dari modal, biarkan modal tetap terbuka
    // sampai hasil backend diketahui agar penolakan bisa langsung diperbaiki.
    if (opsi.konfirmasi !== true) {
      setPesanKonfirmasi(null);
      setErrorKonfirmasi(null);
    }
    setLockOpen(false);
    setSaldoAwalOpen(false);
    setToast(null);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    if (!formSah) {
      tampilkanError('Lengkapi tanggal, akun, nominal, dan keterangan terlebih dahulu.');
      return;
    }

    // Alasan kunci periode (`alasan`) dan alasan peringatan (`alasanPeringatan`)
    // adalah dua hal berbeda; keduanya dipertahankan selama retry.
    const alasanPeriode = rapikanAlasanPeringatan(
      opsi.alasan ?? alasanPeriodeRef.current,
    );
    if (opsi.alasan) alasanPeriodeRef.current = opsi.alasan;
    const alasanPeringatan = rapikanAlasanPeringatan(
      opsi.alasanPeringatan ?? alasanPeringatanRef.current,
    );
    if (opsi.alasanPeringatan) alasanPeringatanRef.current = opsi.alasanPeringatan;

    if (opsi.konfirmasi === true && !alasanPeringatanCukup(alasanPeringatan)) {
      setPesanKonfirmasi((sebelum) => sebelum ?? PESAN_ALASAN_PERINGATAN_MIN);
      setErrorKonfirmasi(PESAN_ALASAN_PERINGATAN_MIN);
      return;
    }

    let input: JurnalInput;
    try {
      input = susunJurnal({
        tanggal,
        akunKas,
        akunLawan,
        akunKe,
        nominal,
        keterangan: keterangan.trim(),
        noBukti: noBukti.trim(),
        ...(alasanPeriode ? { alasan: alasanPeriode } : {}),
      });
    } catch (e) {
      tampilkanError(pesanError(e));
      return;
    }

    const nominalTersimpan = nominal;
    saldoAwalPendingRef.current = {
      ...(opsi.konfirmasi ? { konfirmasi: true } : {}),
    };
    busyRef.current = true;
    setBusy(true);
    try {
      const hasil = await api.transaksiPosting(input, {
        konfirmasiPeringatan: opsi.konfirmasi === true,
        ...opsiPeringatanApi(
          opsi.konfirmasi === true ? alasanPeringatan : undefined,
        ),
        ...opsiSaldoAwal(opsi.konfirmasiTanpaSaldoAwal === true),
      });
      setPesanKonfirmasi(null);
      setErrorKonfirmasi(null);
      // Alasan kunci/peringatan hanya untuk percobaan ini; transaksi berikutnya
      // pada tanggal yang sama harus meminta alasan baru bila perlu.
      alasanPeriodeRef.current = '';
      alasanPeringatanRef.current = '';
      saldoAwalPendingRef.current = {};
      const nomorTersimpan = hasil.jurnal.no_bukti;
      // UI-A11: toast menyebut nomor bukti agar operator bisa mencocokkan
      // dengan dokumen fisik tanpa membuka detail jurnal.
      setInfo(
        `${pindah ? 'Pindah Dana' : 'Transaksi'} tersimpan\n${nomorTersimpan ?? 'tanpa nomor'}, ${formatTanggal(tanggal)}, ${formatRp(nominalTersimpan)}.`,
      );
      // Tanggal & akun tetap; hanya isian yang mudah berulang yang dikosongkan.
      setNominal(0);
      setKeterangan('');
      setNoBukti('');
      setVersiSaran((v) => v + 1);
      setVersiSisaUtang((v) => v + 1);
      // UI-07: simpan sukses = tidak ada isian yang perlu diperingatkan.
      setDirty(false);
      onTersimpan?.();
      // UI-13: fokuskan Nominal setelah reset ter-commit agar entri berikutnya
      // bisa langsung diketik. Dua rAF memberi ruang commit React + paint.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          nominalRef.current?.querySelector('input')?.focus();
        });
      });
    } catch (e) {
      if (adalahErrorSaldoAwal(e)) {
        setPesanKonfirmasi(null);
        setErrorKonfirmasi(null);
        setSaldoAwalOpen(true);
      } else if (isPerluAlasan(e)) {
        setPesanKonfirmasi(null);
        setErrorKonfirmasi(null);
        setLockOpen(true);
      } else if (isPerluKonfirmasi(e)) {
        const pesan = pesanError(e);
        setPesanKonfirmasi((sebelum) => sebelum ?? pesan);
        // Penolakan "alasan kurang" ditampilkan di dalam modal agar operator
        // bisa langsung memperbaiki isian yang sama.
        setErrorKonfirmasi(opsi.konfirmasi === true ? pesan : null);
      } else {
        setPesanKonfirmasi(null);
        setErrorKonfirmasi(null);
        tampilkanError(pesanError(e));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function mulaiTanpaSaldoAwal(): void {
    tandaiMulaiTanpaSaldoAwal();
    setSaldoAwalOpen(false);
    void simpan({
      ...saldoAwalPendingRef.current,
      konfirmasiTanpaSaldoAwal: true,
    });
  }

  function saldoAwalTersimpan(_pesan: string): void {
    setSaldoAwalOpen(false);
    // Saldo awal sudah tersimpan; ulangi penyimpanan transaksi yang tertunda.
    void simpan(saldoAwalPendingRef.current);
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{konfigurasi.judul}</h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            {konfigurasi.deskripsi}
          </p>
        </div>
      </div>

      <div
        ref={errorRef}
        tabIndex={-1}
        className="mt-3 scroll-mt-24 focus:outline-none"
      >
        <ErrorBox msg={err} />
      </div>
      {info && (
        <Toast
          pesan={info}
          onTutup={() => setInfo(null)}
          testId="transaksi-info-toast"
        />
      )}

      {bayarUtang && (
        <div className="mt-3">
          <SisaUtangUsahaInfo
            status={sisaUtang}
            onIsi={(saldoAkhir) => {
              const nilai = nominalSisaUtang(saldoAkhir);
              if (nilai === null) return;
              setNominal(nilai);
              setDirty(true);
            }}
          />
        </div>
      )}

      {piutangTerpilih && (
        <div className="mt-3">
          <SisaPiutangInfo
            status={sisaPiutang}
            nominal={nominal}
            onIsi={(saldoAkhir) => {
              const nilai = nominalSisaUtang(saldoAkhir);
              if (nilai === null) return;
              setNominal(nilai);
              setDirty(true);
            }}
          />
        </div>
      )}

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Tanggal">
          <TextInput
            type="date"
            value={tanggal}
            max={tanggalLokal()}
            disabled={busy}
            onChange={(e) => {
              setTanggal(e.target.value);
              // Alasan kunci periode terikat tanggal; tanggal baru = sesi baru.
              alasanPeriodeRef.current = '';
              setDirty(true);
            }}
          />
        </Field>

        {konfigurasi.mode === 'PINDAH' ? (
          <>
            <Field label="Dari">
              <Select
                value={akunKas}
                disabled={busy || memuat}
                onChange={(e) => {
                  setAkunKas(e.target.value);
                  setDirty(true);
                }}
              >
                <option value="">— Pilih kas / bank —</option>
                {kasList.map((a) => (
                  <option key={a.kode} value={a.kode}>
                    {a.kode} — {a.nama}
                  </option>
                ))}
              </Select>
              <span className="mt-1 block text-helper text-stone-500">
                Dompet asal — uang keluar dari akun ini.
              </span>
            </Field>

            <Field label="Ke">
              <Select
                value={akunKe}
                disabled={busy || memuat}
                onChange={(e) => {
                  setAkunKe(e.target.value);
                  setDirty(true);
                }}
              >
                <option value="">— Pilih kas / bank —</option>
                {kasList.map((a) => (
                  <option key={a.kode} value={a.kode}>
                    {a.kode} — {a.nama}
                  </option>
                ))}
              </Select>
              <span className="mt-1 block text-helper text-stone-500">
                Dompet tujuan — uang masuk ke akun ini. Total kas tidak berubah.
              </span>
              {akunKas && akunKe && akunKas === akunKe && (
                <span className="mt-1 block text-helper text-red-700">
                  Akun Dari dan Ke harus berbeda — pilih dua dompet kas/bank
                  yang berbeda.
                </span>
              )}
            </Field>
          </>
        ) : konfigurasi.mode === 'BEBAN_UTANG' ? (
          <Field label={konfigurasi.labelBeban}>
            <Select
              value={akunLawan}
              disabled={busy || memuat}
              onChange={(e) => {
                setAkunLawan(e.target.value);
                setDirty(true);
              }}
            >
              <option value="">— Pilih akun beban —</option>
              {grupLawan.map((grup) => (
                <optgroup key={grup.label} label={grup.label}>
                  {grup.akun.map((a) => (
                    <option key={a.kode} value={a.kode}>
                      {a.kode} — {a.nama}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
            <PetunjukAkunKembar kode={akunLawan} />
            <span className="mt-1 block text-helper text-stone-500">
              {konfigurasi.hintBeban}
            </span>
          </Field>
        ) : konfigurasi.mode === 'PENDAPATAN_PIUTANG' ? (
          <Field label={konfigurasi.labelPendapatan}>
            <Select
              value={akunLawan}
              disabled={busy || memuat}
              onChange={(e) => {
                setAkunLawan(e.target.value);
                setDirty(true);
              }}
            >
              <option value="">— Pilih akun pendapatan —</option>
              {grupLawan.map((grup) => (
                <optgroup key={grup.label} label={grup.label}>
                  {grup.akun.map((a) => (
                    <option key={a.kode} value={a.kode}>
                      {a.kode} — {a.nama}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
            <PetunjukAkunKembar kode={akunLawan} />
            <span className="mt-1 block text-helper text-stone-500">
              {konfigurasi.hintPendapatan}
            </span>
          </Field>
        ) : konfigurasi.mode === 'BAYAR_UTANG' ? (
          <Field label={konfigurasi.labelKas}>
            <Select
              value={akunKas}
              disabled={busy || memuat}
              onChange={(e) => {
                setAkunKas(e.target.value);
                setDirty(true);
              }}
            >
              <option value="">— Pilih kas / bank —</option>
              {kasList.map((a) => (
                <option key={a.kode} value={a.kode}>
                  {a.kode} — {a.nama}
                </option>
              ))}
            </Select>
            <span className="mt-1 block text-helper text-stone-500">
              {konfigurasi.hintKas}
            </span>
          </Field>
        ) : (
          <>
            <Field label={konfigurasi.labelKas}>
              <Select
                value={akunKas}
                disabled={busy || memuat}
                onChange={(e) => {
                  setAkunKas(e.target.value);
                  setDirty(true);
                }}
              >
                <option value="">— Pilih kas / bank —</option>
                {kasList.map((a) => (
                  <option key={a.kode} value={a.kode}>
                    {a.kode} — {a.nama}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label={konfigurasi.labelLawan}>
              <Select
                value={akunLawan}
                disabled={busy || memuat}
                onChange={(e) => {
                  setAkunLawan(e.target.value);
                  setDirty(true);
                }}
              >
                <option value="">— Pilih {konfigurasi.labelLawan.toLowerCase()} —</option>
                {grupLawan.map((grup) => (
                  <optgroup key={grup.label} label={grup.label}>
                    {grup.akun.map((a) => (
                      <option key={a.kode} value={a.kode}>
                        {a.kode} — {a.nama}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
              <PetunjukAkunKembar kode={akunLawan} />
              <span className="mt-1 block text-helper text-stone-500">
                {konfigurasi.hintLawan}
              </span>
            </Field>
          </>
        )}

        <Field label="Nominal (Rp)">
          <div ref={nominalRef}>
            <CurrencyInput
              value={nominal}
              disabled={busy}
              onChange={(nilai) => {
                setNominal(nilai);
                setDirty(true);
              }}
            />
          </div>
        </Field>

        <Field label="Keterangan (wajib)">
          <TextInput
            value={keterangan}
            disabled={busy}
            placeholder={konfigurasi.placeholderKeterangan}
            onChange={(e) => {
              setKeterangan(e.target.value);
              setDirty(true);
            }}
          />
        </Field>

        <div>
          <Field label="No. bukti (opsional)">
            <TextInput
              value={noBukti}
              disabled={busy}
              placeholder="cth: JU-2026-0001"
              onChange={(e) => {
                setNoBukti(e.target.value);
                setDirty(true);
              }}
            />
          </Field>
          <SaranNomorBukti tanggal={tanggal} versi={versiSaran} />
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">Pratinjau Jurnal</h3>
          {pratinjau.input && totalDebit === totalKredit && totalDebit > 0 && (
            <Badge tone="green">Seimbang</Badge>
          )}
        </div>
        <p className="mt-1 text-sm text-stone-600">
          Baris di bawah ini yang akan disimpan. Pastikan debit dan kredit
          sudah benar.
        </p>

        {pratinjau.error ? (
          <p className="mt-2 text-sm text-red-700">{pratinjau.error}</p>
        ) : pratinjau.input ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-[15px]">
              <thead>
                <tr className="border-b text-stone-500">
                  <th scope="col" className="py-2 pr-3">Akun (posisi)</th>
                  <th scope="col" className="py-2 pr-3 text-right">Debit</th>
                  <th scope="col" className="py-2 text-right">Kredit</th>
                </tr>
              </thead>
              <tbody>
                {pratinjau.input.baris.map((b, i) => (
                  <tr key={i} className="border-b last:border-0">
                    <td className="py-2 pr-3">{labelBaris(i)}</td>
                    <td className="py-2 pr-3 text-right">
                      {b.debit ? formatRp(b.debit) : '—'}
                    </td>
                    <td className="py-2 text-right">
                      {b.kredit ? formatRp(b.kredit) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t font-bold">
                  <td className="py-2 pr-3">Total</td>
                  <td className="py-2 pr-3 text-right">{formatRp(totalDebit)}</td>
                  <td className="py-2 text-right">{formatRp(totalKredit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-stone-500">
            Lengkapi isian di atas untuk melihat pratinjau.
          </p>
        )}
      </div>

      {pesanKonfirmasi && (
        <PeringatanModal
          pesan={pesanKonfirmasi}
          pesanError={errorKonfirmasi}
          sibuk={busy}
          onCancel={() => {
            setPesanKonfirmasi(null);
            setErrorKonfirmasi(null);
          }}
          onSubmit={(alasan) => {
            void simpan({ konfirmasi: true, alasanPeringatan: alasan });
          }}
        />
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          disabled={busy || memuat || !formSah}
          title={alasanTombolNonaktif({
            sibuk: busy,
            alasan: alasanSimpanNonaktif,
          })}
          onClick={() => void simpan()}
        >
          {busy ? 'Menyimpan…' : konfigurasi.labelTombol}
        </Button>
        {/* UI-A13: alasan nonaktif yang paling sering dibutuhkan harus terlihat
            langsung, bukan hanya di title saat hover. */}
        {!busy && alasanSimpanNonaktif && (
          <span className="text-sm font-semibold text-amber-800" role="status">
            {alasanSimpanNonaktif}
          </span>
        )}
      </div>

      {/* Toast visual ringkas agar terlihat dari dasar form. Live-region tetap
          hanya satu: info detail di atas (status) dan ErrorBox (alert). */}
      {toast && (
        <div
          data-testid="transaksi-toast"
          className="pointer-events-none fixed inset-x-0 top-4 z-30 flex justify-end px-4"
        >
          <div
            className={`max-w-sm rounded-lg border px-3 py-2 text-[15px] shadow-lg ${
              toast.tone === 'success'
                ? 'border-green-300 bg-green-50 text-green-800'
                : 'border-red-300 bg-red-50 text-red-800'
            }`}
          >
            <PesanToast pesan={toast.pesan} />
          </div>
        </div>
      )}

      {lockOpen && (
        <LockModal
          sibuk={busy}
          onCancel={() => setLockOpen(false)}
          onSubmit={(alasan) => {
            setLockOpen(false);
            void simpan({ ...saldoAwalPendingRef.current, alasan });
          }}
        />
      )}

      <SaldoAwalGuard
        terbuka={saldoAwalOpen}
        coa={coa}
        sibuk={busy}
        onBatal={() => setSaldoAwalOpen(false)}
        onMulaiTanpa={mulaiTanpaSaldoAwal}
        onSaldoAwalTersimpan={saldoAwalTersimpan}
      />
    </Card>
  );
}
