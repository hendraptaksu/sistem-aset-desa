import type { BarisJadwalAngsuran } from '../../../core/pinjamanAngsuran.js';
import type { Pinjaman, PinjamanAngsuran, PinjamanBayar } from '../../../core/types.js';
import type { ModePinjamanApi } from '../../lib/api.js';
import { tanggalLokal } from '../../../utils/tanggal.js';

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

export function sisaAngsuran(a: PinjamanAngsuran): {
  pokokDibayar: number;
  bungaDibayar: number;
  sisaPokok: number;
  sisaBunga: number;
  status: 'BELUM' | 'SEBAGIAN' | 'LUNAS';
} {
  const pokokDibayar = a.pokok_dibayar ?? (a.dibayar ? a.pokok : 0);
  const bungaDibayar = a.bunga_dibayar ?? (a.dibayar ? a.bunga : 0);
  const sisaPokok = a.sisa_pokok ?? Math.max(0, a.pokok - pokokDibayar);
  const sisaBunga = a.sisa_bunga ?? Math.max(0, a.bunga - bungaDibayar);
  return {
    pokokDibayar,
    bungaDibayar,
    sisaPokok,
    sisaBunga,
    status: a.status ?? (a.dibayar ? 'LUNAS' : 'BELUM'),
  };
}

export function pinjamanDibatalkan(p: Pinjaman): boolean {
  return p.status === 'DIBATALKAN';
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
