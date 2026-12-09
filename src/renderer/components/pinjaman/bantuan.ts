import type { BarisJadwalAngsuran } from '../../../core/pinjamanAngsuran.js';
import type { Pinjaman, PinjamanAngsuran, PinjamanBayar } from '../../../core/types.js';
import type { ModePinjamanApi } from '../../lib/api.js';
import { tanggalKalenderValid } from '../../../core/posting.js';
import { sisaAngsuran } from '../../../core/pinjamanRingkasan.js';
import { formatRp } from '../../../utils/format.js';
import { tanggalLokal } from '../../../utils/tanggal.js';

// UI-PJ06: logika sisa angsuran kini tinggal di core agar Ringkasan dan Daftar
// memakai satu sumber yang sama; ekspor lama dipertahankan untuk pemanggil.
export { sisaAngsuran };

export type BarisJadwal = BarisJadwalAngsuran;

export function barisBaru(ke: number, tanggal = ''): BarisJadwal {
  return { ke, jatuh_tempo: tanggal, pokok: 0, bunga: 0, catatan: '' };
}

/** Baris jadwal dianggap berisi bila operator mengisi salah satu kolomnya. */
export function jadwalBerisiData(rows: BarisJadwal[]): boolean {
  return rows.some(
    (r) =>
      r.jatuh_tempo !== '' ||
      r.pokok !== 0 ||
      r.bunga !== 0 ||
      r.catatan.trim() !== '',
  );
}

/** Tenor bawaan form; nilai selain ini dihitung sebagai isian operator. */
export const TENOR_AWAL = '12';

/** UI-A25: batas keras baris generator; di atas ini tombol dinonaktifkan
 * supaya typo tenor tidak merender ribuan baris dan membuat UI tampak hang. */
export const TENOR_MAKS_GENERATOR = 360;

/** UI-A25: di atas ambang ini generator meminta konfirmasi sebelum membuat baris. */
export const TENOR_AMBATANG_KONFIRMASI = 60;

/** Alasan generator dinonaktifkan/ditolak karena tenor melampaui batas keras. */
export const PESAN_TENOR_MELAMPAUI_BATAS =
  `Tenor maksimal ${TENOR_MAKS_GENERATOR} bulan untuk generator jadwal.`;

/** UI-A25: benar bila isian tenor adalah bilangan bulat di atas batas keras. */
export function tenorMelampauiBatas(tenor: string): boolean {
  const n = Number(tenor.trim());
  return Number.isSafeInteger(n) && n > TENOR_MAKS_GENERATOR;
}

/**
 * UI-A24: form pinjaman utama dianggap berisi data bila ada field yang
 * bernilai selain bawaan (kreditur, pokok/sisa pokok, tenor, catatan,
 * no. bukti, bunga rencana, jadwal, tanggal selain hari ini). Dipakai sebagai
 * satu-satunya sumber flag dirty tab-guard sehingga aksi lain (ganti mode,
 * buka/tutup form bayar, simpan bayar) tidak bisa lagi menghapus atau
 * memalsukan status isian utama. Pilihan akun tidak dihitung karena nilainya
 * selalu diisi ulang otomatis dari COA saat tab dipasang.
 */
export function formBerisiData(f: {
  mode: ModePinjamanApi;
  tanggal: string;
  kreditur: string;
  pokok: number;
  sisaPokok: number;
  tenor: string;
  catatan: string;
  noBukti: string;
  bungaRencana: number;
  jadwal: BarisJadwal[];
}): boolean {
  return (
    f.kreditur.trim() !== '' ||
    f.catatan.trim() !== '' ||
    f.noBukti.trim() !== '' ||
    f.tanggal !== tanggalLokal() ||
    (f.mode === 'PENCAIRAN' ? f.pokok !== 0 : f.sisaPokok !== 0) ||
    f.bungaRencana !== 0 ||
    f.tenor.trim() !== TENOR_AWAL ||
    jadwalBerisiData(f.jadwal)
  );
}

/**
 * UI-PJ02: validasi langkah 1 wizard "Data pinjaman". Tenor opsional, tetapi
 * bila diisi harus bilangan bulat > 0. Pesan memakai bahasa operator dan
 * dikembalikan sebagai string agar mudah ditampilkan dekat tombol Lanjut.
 */
export function alasanLangkahData(f: {
  mode: ModePinjamanApi;
  tanggal: string;
  kreditur: string;
  pokok: number;
  sisaPokok: number;
  akunKas: string;
  akunBunga: string;
  tenor: string;
}): string | null {
  const target = f.mode === 'PENCAIRAN' ? f.pokok : f.sisaPokok;
  const tenorTeks = f.tenor.trim();
  const tenorAngka = Number(tenorTeks);
  if (!f.kreditur.trim()) return 'Nama kreditur/LPD wajib diisi.';
  if (!tanggalKalenderValid(f.tanggal))
    return 'Tanggal pinjaman belum diisi atau tidak valid.';
  if (f.tanggal > tanggalLokal())
    return 'Tanggal pinjaman tidak boleh melewati hari ini.';
  if (!Number.isSafeInteger(target) || target <= 0)
    return f.mode === 'PENCAIRAN'
      ? 'Pokok pinjaman wajib diisi lebih dari 0.'
      : 'Sisa pokok pinjaman wajib diisi lebih dari 0.';
  if (f.mode === 'PENCAIRAN' && !f.akunKas)
    return 'Akun kas penerima pinjaman wajib dipilih.';
  if (!f.akunBunga) return 'Akun bunga pinjaman wajib dipilih.';
  if (
    tenorTeks !== '' &&
    (!Number.isSafeInteger(tenorAngka) || tenorAngka <= 0)
  )
    return 'Tenor pinjaman harus bilangan bulat lebih dari 0 bulan.';
  return null;
}

/**
 * UI-PJ02: validasi langkah 2 wizard "Jadwal angsuran". Operator hanya boleh
 * lanjut ke pemeriksaan setelah total pokok jadwal sama dengan target dan
 * setiap baris punya jatuh tempo (aturan yang sama dengan penyimpanan).
 */
export function alasanLangkahJadwal(f: {
  mode: ModePinjamanApi;
  targetPokok: number;
  totalPokokJadwal: number;
  cocokPokok: boolean;
  jadwal: BarisJadwal[];
}): string | null {
  if (f.jadwal.length === 0) return 'Minimal satu baris jadwal angsuran.';
  if (f.jadwal.some((r) => !r.jatuh_tempo))
    return 'Setiap baris jadwal wajib memiliki tanggal jatuh tempo.';
  if (!f.cocokPokok)
    return (
      `Total pokok jadwal (${formatRp(f.totalPokokJadwal)}) harus sama dengan ` +
      `${f.mode === 'PENCAIRAN' ? 'pokok pinjaman' : 'sisa pokok'} ` +
      `(${formatRp(f.targetPokok)}).`
    );
  return null;
}

/** State form bayar angsuran (DB-16d). */
export type FormBayar = {
  id: string;
  pinjaman: Pinjaman;
  angsuran: PinjamanAngsuran;
  tanggal: string;
  akunKas: string;
  pokok: number;
  bunga: number;
  denda: number;
  catatan: string;
};

export type TargetPembatalan =
  | { jenis: 'pembayaran'; pinjaman: Pinjaman; pembayaran: PinjamanBayar }
  | { jenis: 'pencairan'; pinjaman: Pinjaman };

export function pinjamanDibatalkan(p: Pinjaman): boolean {
  return p.status === 'DIBATALKAN';
}

/** UI-PJ07 — filter status daftar pinjaman. */
export type FilterStatusPinjaman = 'aktif' | 'semua' | 'dibatalkan';

export const PILIHAN_FILTER_PINJAMAN: readonly {
  id: FilterStatusPinjaman;
  label: string;
}[] = [
  { id: 'aktif', label: 'Aktif' },
  { id: 'semua', label: 'Semua' },
  { id: 'dibatalkan', label: 'Dibatalkan' },
];

/**
 * UI-PJ07 — logika murni filter daftar: status + pencarian kreditur.
 * "Aktif" berarti belum dibatalkan (pinjaman lunas tetap tampil sampai
 * operator memilih filter lain); pencarian tidak membedakan huruf besar/kecil
 * dan mengabaikan spasi tepi.
 */
export function filterDaftarPinjaman(
  list: Pinjaman[],
  filter: FilterStatusPinjaman,
  cari: string,
): Pinjaman[] {
  const kueri = cari.trim().toLowerCase();
  return list.filter((p) => {
    if (filter === 'aktif' && pinjamanDibatalkan(p)) return false;
    if (filter === 'dibatalkan' && !pinjamanDibatalkan(p)) return false;
    if (!kueri) return true;
    return p.kreditur.toLowerCase().includes(kueri);
  });
}

/** UI-PJ07 — status yang dibaca operator di header detail. */
export type StatusPinjamanTampil = 'Aktif' | 'Dibatalkan' | 'Lunas';

export function statusPinjamanTampil(p: Pinjaman): StatusPinjamanTampil {
  if (pinjamanDibatalkan(p)) return 'Dibatalkan';
  return (p.outstanding ?? p.sisa_pokok_awal) === 0 ? 'Lunas' : 'Aktif';
}

/** Label status angsuran untuk operator; enum mentah tidak ditampilkan. */
export function labelStatusAngsuran(status: 'BELUM' | 'SEBAGIAN' | 'LUNAS'): string {
  if (status === 'LUNAS') return 'Lunas';
  if (status === 'SEBAGIAN') return 'Dibayar sebagian';
  return 'Belum dibayar';
}

/** UI-A12: identitas target pembatalan; dipakai untuk memutuskan apakah alasan
 * yang sudah diketik boleh dipertahankan saat modal dibuka ulang. */
export function kunciTargetPembatalan(target: TargetPembatalan): string {
  return target.jenis === 'pembayaran'
    ? `pembayaran:${target.pinjaman.id}:${target.pembayaran.id}`
    : `pencairan:${target.pinjaman.id}`;
}

export const NAMA_BULAN_PENDEK = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

/** `2026-03` → `Mar 2026`; input lain dikembalikan apa adanya. */
export function labelBulanMutasi(bulan: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(bulan);
  if (!m) return bulan;
  const nama = NAMA_BULAN_PENDEK[Number(m[2]) - 1];
  return nama ? `${nama} ${m[1]}` : bulan;
}

/**
 * Periode UI kartu utang: satu tahun penuh bila bulan kosong, atau satu bulan
 * penuh. Mengembalikan null bila tahun/bulan belum valid.
 */
export function batasPeriodeMutasi(
  tahun: string,
  bulan: string,
): { mulai: string; sampai: string } | null {
  if (!/^\d{4}$/.test(tahun)) return null;
  const y = Number(tahun);
  if (y < 1900 || y > 9999) return null;
  if (!bulan) return { mulai: `${tahun}-01-01`, sampai: `${tahun}-12-31` };
  const m = Number(bulan);
  if (!Number.isSafeInteger(m) || m < 1 || m > 12) return null;
  const kunci = `${tahun}-${String(m).padStart(2, '0')}`;
  const akhir = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    mulai: `${kunci}-01`,
    sampai: `${kunci}-${String(akhir).padStart(2, '0')}`,
  };
}

/**
 * UI-PJ04: keputusan memuat ulang rekonsiliasi saat modal dibuka.
 *
 * Modal rekonsiliasi tidak boleh memuat data saat halaman dipasang; muat hanya
 * ketika operator membuka modal. Hasil yang sudah pernah dimuat dipakai lagi
 * sebagai cache selama daftar pinjaman belum berubah. Hasil kosong tetap
 * dianggap cache yang sah agar membuka modal berulang tidak memicu panggilan
 * IPC tanpa perubahan data.
 */
export function perluMuatRekonsiliasi(opsi: {
  /** Tombol "Periksa rekonsiliasi" ditekan dan modal akan tampil. */
  buka: boolean;
  /** Daftar pinjaman berbeda dari daftar yang dipakai saat hasil dimuat. */
  daftarBerubah: boolean;
  /** Hasil sudah pernah dimuat (termasuk hasil kosong). */
  sudahAdaHasil: boolean;
}): boolean {
  if (!opsi.buka) return false;
  if (opsi.daftarBerubah) return true;
  return !opsi.sudahAdaHasil;
}

/**
 * Nama file aman dari nama kreditur: huruf kecil, tanpa karakter khusus,
 * maksimal 60 karakter. Kosong → `pinjaman`.
 */
export function slugNamaFile(teks: string): string {
  const slug = teks
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'pinjaman';
}
