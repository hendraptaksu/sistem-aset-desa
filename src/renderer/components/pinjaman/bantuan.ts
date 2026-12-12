import type { BarisJadwalAngsuran } from '../../../core/pinjamanAngsuran.js';
import type { Pinjaman, PinjamanAngsuran, PinjamanBayar } from '../../../core/types.js';
import type { ModePinjamanApi } from '../../lib/api.js';
import type { Coa } from '../../../db/coa.js';
import {
  AKUN_BUNGA_PINJAMAN,
  AKUN_DENDA_PINJAMAN,
} from '../../../db/coa.js';
import { tanggalKalenderValid } from '../../../core/posting.js';
import { tambahBulanUtc } from '../../../core/pinjamanAngsuran.js';
import { sisaAngsuran } from '../../../core/pinjamanRingkasan.js';
import {
  statusPinjaman,
  type StatusPinjaman,
} from '../../../core/pinjamanStatus.js';
import { formatRp } from '../../../utils/format.js';
import { tanggalLokal } from '../../../utils/tanggal.js';

// UI-PJ06: logika sisa angsuran kini tinggal di core agar Ringkasan dan Daftar
// memakai satu sumber yang sama; ekspor lama dipertahankan untuk pemanggil.
export { sisaAngsuran };

// T-PJ12: status pinjaman juga tinggal di core; diekspor ulang di sini agar
// pemanggil lama (detail/daftar/test) tetap memakai jalur import yang sama.
export { statusPinjaman };
export type { StatusPinjaman };

export type BarisJadwal = BarisJadwalAngsuran;

/** T-PJ14: akun bunga default yang ditawarkan form pinjaman. */
export const AKUN_BUNGA_PINJAMAN_UI = AKUN_BUNGA_PINJAMAN;

/** T-PJ14: akun denda 5050 yang harus dikeluarkan dari pilihan akun bunga. */
export const AKUN_DENDA_PINJAMAN_UI = AKUN_DENDA_PINJAMAN;

/**
 * T-PJ14: 5050 BIAYA LAIN-LAIN dipakai untuk denda pinjaman, jadi tidak boleh
 * ditawarkan sebagai akun bunga. Bila akun ini satu-satunya BEBAN aktif, daftar
 * menjadi kosong dan form wajib meminta operator memilih/menambah akun lain.
 */
export const PESAN_AKUN_BUNGA_DENDA_UI =
  `Akun ${AKUN_DENDA_PINJAMAN} BIAYA LAIN-LAIN dipakai untuk denda pinjaman ` +
  `dan tidak dapat dipilih sebagai akun bunga. Pilih akun bunga lain, mis. ` +
  `${AKUN_BUNGA_PINJAMAN} BEBAN BUNGA PINJAMAN.`;

/** Daftar akun bunga form: BEBAN aktif, tanpa 5050 (akun denda). */
export function daftarAkunBunga(coa: readonly Coa[]): Coa[] {
  return coa.filter(
    (c) =>
      c.tipe === 'BEBAN' &&
      c.aktif !== false &&
      c.kode !== AKUN_DENDA_PINJAMAN,
  );
}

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
  if (f.akunBunga === AKUN_DENDA_PINJAMAN)
    return PESAN_AKUN_BUNGA_DENDA_UI;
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

// ---------------------------------------------------------------------------
// T-PJ08 — koreksi rencana jadwal sisa setelah ada pembayaran
// ---------------------------------------------------------------------------

/**
 * Baris terkunci: punya minimal satu baris `pinjaman_bayar`, termasuk yang
 * sudah dibatalkan. FK `pinjaman_bayar.angsuran_id` tidak memakai cascade,
 * sehingga baris seperti ini tidak boleh dihapus/diganti.
 */
export function idBarisTerkunci(
  pinjaman: Pinjaman,
  pembayaran: PinjamanBayar[] | undefined,
): Set<number> {
  const idJadwal = new Set((pinjaman.angsuran ?? []).map((a) => a.id));
  const hasil = new Set<number>();
  for (const p of pembayaran ?? []) {
    if (p.angsuran_id !== null && idJadwal.has(p.angsuran_id))
      hasil.add(p.angsuran_id);
  }
  return hasil;
}

/**
 * Sisa pokok yang boleh dibagi ulang ke baris baru: outstanding dikurangi sisa
 * pokok seluruh baris terkunci. Bunga rencana tidak memengaruhi angka ini.
 */
export function hitungSisaKoreksi(
  pinjaman: Pinjaman,
  pembayaran: PinjamanBayar[] | undefined,
): { sisa: number; terkunci: PinjamanAngsuran[] } {
  const kunci = idBarisTerkunci(pinjaman, pembayaran);
  const terkunci = (pinjaman.angsuran ?? []).filter((a) => kunci.has(a.id));
  const totalTerkunci = terkunci.reduce(
    (s, a) => s + sisaAngsuran(a).sisaPokok,
    0,
  );
  return {
    sisa: Math.max(0, (pinjaman.outstanding ?? 0) - totalTerkunci),
    terkunci,
  };
}

/** Jatuh tempo pertama minimal: hari ini atau jatuh tempo terakhir baris terkunci. */
export function tanggalMinimalKoreksi(
  pinjaman: Pinjaman,
  pembayaran: PinjamanBayar[] | undefined,
): string {
  const { terkunci } = hitungSisaKoreksi(pinjaman, pembayaran);
  const akhirTerkunci = terkunci.reduce(
    (maks, a) => (a.jatuh_tempo > maks ? a.jatuh_tempo : maks),
    '',
  );
  const hariIni = tanggalLokal();
  return akhirTerkunci > hariIni ? akhirTerkunci : hariIni;
}

/**
 * Kelayakan tombol **Koreksi jadwal sisa**. Syaratnya:
 * - pinjaman aktif dan outstanding masih > 0;
 * - detail pembayaran sudah termuat (agar status terkunci dapat dipastikan);
 * - tidak ada pembayaran aktif tanpa `angsuran_id` (alokasi sisa ambigu);
 * - ada baris dapat diganti, dan semuanya berada di akhir setelah baris
 *   terkunci (tidak ada lubang di tengah);
 * - sisa setelah baris terkunci masih > 0.
 */
export function bolehKoreksiJadwalSisa(
  pinjaman: Pinjaman,
  pembayaran: PinjamanBayar[] | undefined,
): boolean {
  if (pinjamanDibatalkan(pinjaman)) return false;
  if (pembayaran === undefined) return false;
  if ((pinjaman.outstanding ?? 0) <= 0) return false;
  if (pembayaran.some((p) => !p.dibatalkan && p.angsuran_id === null))
    return false;

  const jadwal = pinjaman.angsuran ?? [];
  if (jadwal.length === 0) return false;
  const kunci = idBarisTerkunci(pinjaman, pembayaran);
  const dapatDiganti = jadwal.filter((a) => !kunci.has(a.id));
  if (dapatDiganti.length === 0) return false;

  const keTerkunciTerakhir = jadwal
    .filter((a) => kunci.has(a.id))
    .reduce((maks, a) => Math.max(maks, a.ke), 0);
  if (dapatDiganti.some((a) => a.ke < keTerkunciTerakhir)) return false;

  return hitungSisaKoreksi(pinjaman, pembayaran).sisa > 0;
}

/**
 * T-PJ11 — kelayakan tombol **Koreksi header**.
 *
 * Hanya untuk pinjaman BERJALAN (tanpa jurnal pencairan) yang masih AKTIF dan
 * detail pembayarannya sudah termuat. Pembayaran aktif tanpa `angsuran_id`
 * membuat alokasi header tidak dapat dipastikan, jadi tombol tidak ditampilkan;
 * backend tetap menolaknya sebagai jaring pengaman.
 */
export function bolehKoreksiHeaderPinjaman(
  pinjaman: Pinjaman,
  pembayaran: PinjamanBayar[] | undefined,
): boolean {
  if (pinjamanDibatalkan(pinjaman)) return false;
  if (pinjaman.jurnal_pencairan_id) return false;
  if (pembayaran === undefined) return false;
  if (pembayaran.some((p) => !p.dibatalkan && p.angsuran_id === null))
    return false;
  return true;
}

/**
 * Generator bantuan tabel koreksi: bagi sisa pokok rata ke Rupiah penuh, sisa
 * pembulatan di baris terakhir. Jatuh tempo baris pertama = tanggal yang
 * dipilih operator (bukan `tanggal_mulai` pinjaman), lalu maju satu bulan per
 * baris. `ke` dimulai setelah baris terkunci terakhir.
 */
export function buatJadwalKoreksiOtomatis(opsi: {
  sisa: number;
  tenor: number;
  /** Tanggal jatuh tempo baris pertama; wajib valid dan sudah ≥ hari ini. */
  jatuhTempoPertama: string;
  bunga?: number;
  /** Nomor `ke` terakhir baris terkunci; baris baru mulai dari sini + 1. */
  keAwal?: number;
}): BarisJadwal[] {
  const { sisa, tenor } = opsi;
  const bunga = opsi.bunga ?? 0;
  const keAwal = opsi.keAwal ?? 0;
  if (!Number.isSafeInteger(sisa) || sisa <= 0)
    throw new RangeError('Sisa pokok koreksi harus bilangan bulat lebih dari 0.');
  if (!Number.isSafeInteger(tenor) || tenor <= 0)
    throw new RangeError('Tenor koreksi harus bilangan bulat lebih dari 0 bulan.');
  if (tenor > TENOR_MAKS_GENERATOR)
    throw new RangeError(PESAN_TENOR_MELAMPAUI_BATAS);
  if (!Number.isSafeInteger(bunga) || bunga < 0)
    throw new RangeError('Bunga rencana harus bilangan bulat ≥ 0.');
  if (!tanggalKalenderValid(opsi.jatuhTempoPertama))
    throw new RangeError('Jatuh tempo pertama tidak valid (YYYY-MM-DD).');

  const pokokBaris = Math.floor(sisa / tenor / 100) * 100;
  if (pokokBaris === 0)
    throw new RangeError(
      `Pokok terlalu kecil untuk tenor ${tenor} bulan; minimal pokok per bulan ` +
        'Rp 1. Kecilkan tenor atau besarkan sisa pokok.',
    );
  return Array.from({ length: tenor }, (_, i) => {
    const ke = keAwal + i + 1;
    return {
      ke,
      jatuh_tempo: tambahBulanUtc(opsi.jatuhTempoPertama, i),
      pokok: i === tenor - 1 ? sisa - pokokBaris * (tenor - 1) : pokokBaris,
      bunga,
      catatan: '',
    };
  });
}

/**
 * Validasi tabel koreksi sebelum simpan. Pesan pertama yang gagal dikembalikan
 * sebagai string agar bisa ditampilkan dekat tombol simpan; `null` = valid.
 */
export function validasiJadwalKoreksi(f: {
  jadwal: BarisJadwal[];
  /** Sisa pokok yang harus habis dibagi ke seluruh baris. */
  sisa: number;
  /** Nomor `ke` terakhir baris terkunci; baris baru wajib di atasnya. */
  keAwal: number;
  /** Tanggal minimal baris pertama (hari ini atau jatuh tempo terkunci). */
  tanggalMinimal: string;
}): string | null {
  if (f.jadwal.length === 0) return 'Minimal satu baris jadwal pengganti.';
  if (f.jadwal.length > TENOR_MAKS_GENERATOR)
    return `Jadwal koreksi maksimal ${TENOR_MAKS_GENERATOR} baris.`;

  let tanggalSebelumnya = '';
  for (let i = 0; i < f.jadwal.length; i += 1) {
    const row = f.jadwal[i];
    const label = `Baris ${i + 1}`;
    if (!Number.isSafeInteger(row.ke) || row.ke <= f.keAwal)
      return `${label}: nomor ke harus bilangan bulat lebih dari ${f.keAwal}.`;
    if (i > 0 && row.ke <= f.jadwal[i - 1].ke)
      return `${label}: nomor ke harus naik dan tidak boleh ganda.`;
    if (!tanggalKalenderValid(row.jatuh_tempo))
      return `${label}: tanggal jatuh tempo belum diisi atau tidak valid.`;
    if (i === 0 && row.jatuh_tempo < f.tanggalMinimal)
      return (
        `${label}: tanggal jatuh tempo minimal ${f.tanggalMinimal} ` +
        '(tidak boleh sebelum hari ini atau jatuh tempo baris terkunci).'
      );
    if (tanggalSebelumnya && row.jatuh_tempo < tanggalSebelumnya)
      return `${label}: tanggal jatuh tempo tidak boleh mundur dari baris sebelumnya.`;
    tanggalSebelumnya = row.jatuh_tempo;
    if (!Number.isSafeInteger(row.pokok) || row.pokok < 0)
      return `${label}: pokok harus bilangan bulat ≥ 0.`;
    if (!Number.isSafeInteger(row.bunga) || row.bunga < 0)
      return `${label}: bunga harus bilangan bulat ≥ 0.`;
    if (row.pokok === 0 && row.bunga === 0)
      return `${label}: pokok dan bunga tidak boleh sama-sama 0.`;
  }

  const total = f.jadwal.reduce((s, r) => s + r.pokok, 0);
  if (total !== f.sisa)
    return (
      `Total pokok jadwal (${formatRp(total)}) harus sama dengan sisa pokok ` +
      `setelah baris terkunci (${formatRp(f.sisa)}).`
    );
  return null;
}

/**
 * T-PJ17: jumlah baris total setelah koreksi jadwal = baris terkunci + baris
 * pengganti. Jangan memakai nomor `ke` terakhir baris terkunci: nomor `ke`
 * pada data lama bisa tidak kontigu, sehingga `max(ke) + jumlah baris baru`
 * melebih-lebihkan jumlah baris yang benar-benar tersimpan.
 */
export function jumlahBarisKoreksi(
  terkunci: readonly PinjamanAngsuran[],
  jadwal: readonly BarisJadwal[],
): number {
  return terkunci.length + jadwal.length;
}

/** UI-PJ07 — filter status daftar pinjaman (T-PJ12: tambah Lunas). */
export type FilterStatusPinjaman = 'aktif' | 'lunas' | 'semua' | 'dibatalkan';

export const PILIHAN_FILTER_PINJAMAN: readonly {
  id: FilterStatusPinjaman;
  label: string;
}[] = [
  { id: 'aktif', label: 'Aktif' },
  { id: 'lunas', label: 'Lunas' },
  { id: 'semua', label: 'Semua' },
  { id: 'dibatalkan', label: 'Dibatalkan' },
];

/**
 * UI-PJ07 — logika murni filter daftar: status + pencarian kreditur.
 * T-PJ12: setiap pilihan memakai definisi `statusPinjaman` yang sama dengan
 * badge detail, sehingga "Aktif" tidak lagi memuat pinjaman Lunas dan
 * pinjaman pokok-lunas-bunga-belum tetap tampil sebagai Aktif. Pencarian tidak
 * membedakan huruf besar/kecil dan mengabaikan spasi tepi.
 */
export function filterDaftarPinjaman(
  list: Pinjaman[],
  filter: FilterStatusPinjaman,
  cari: string,
): Pinjaman[] {
  const kueri = cari.trim().toLowerCase();
  return list.filter((p) => {
    const status = statusPinjaman(p).status;
    if (filter === 'aktif' && status !== 'Aktif') return false;
    if (filter === 'lunas' && status !== 'Lunas') return false;
    if (filter === 'dibatalkan' && status !== 'Dibatalkan') return false;
    if (!kueri) return true;
    return p.kreditur.toLowerCase().includes(kueri);
  });
}

/** UI-PJ07 — status yang dibaca operator di header detail. */
export type StatusPinjamanTampil = StatusPinjaman;

/** T-PJ12: label tunggal untuk pinjaman yang pokoknya lunas, bunga belum. */
export const ANOTASI_POKOK_LUNAS_BUNGA_BELUM = 'Pokok lunas, bunga belum';

export function statusPinjamanTampil(p: Pinjaman): StatusPinjamanTampil {
  return statusPinjaman(p).status;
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
