// Repository pinjaman LPD (DB-16b).
//
// Prinsip sumber angka:
// - `pinjaman_angsuran` adalah RENCANA (pokok/bunga dari perjanjian LPD).
// - `pinjaman_bayar` hanya menautkan jurnal + angsuran. Nominal pokok/bunga/
//   denda TIDAK disimpan; semuanya dibaca dari baris jurnal pembayaran.
// - Outstanding = sisa_pokok_awal - pokok pembayaran aktif. Pembatalan
//   diturunkan dari jurnal reversal; pencairan dibatalkan bersaldo awal 0.
//   Saldo dihitung saat membaca dan tidak disimpan sebagai kolom.
//
// Tabel pinjaman* adalah bagian skema baseline v1 dan sudah STRICT (lihat DDL
// di database.ts). Jangan mengubah bentuk tabel tanpa menaikkan
// SCHEMA_VERSION. Kontrak skema: `docs/skema.md`.
//
// `buatPinjaman` hanya menyimpan parameter + jadwal. Jurnal pencairan dibuat
// oleh `simpanPinjamanLpd` (mode PENCAIRAN) dalam transaksi yang sama. Mode
// "sudah berjalan" memakai `jurnal_pencairan_id = null`; sisa pokok dianggap
// sudah ada di Saldo Awal 2050.

import type Database from 'better-sqlite3';
import { tanggalKalenderValid } from '../core/posting.js';
import type { JurnalInput } from '../core/posting.js';
import { buatJurnalPinjamanPencairan } from '../core/forms.js';
import type {
  Jurnal,
  JurnalBaris,
  JurnalBarisInput,
  Pinjaman,
  PinjamanAngsuran,
  PinjamanBayar,
  RincianPembayaranPinjaman,
} from '../core/types.js';
import {
  AKUN_BUNGA_PINJAMAN,
  AKUN_DENDA_PINJAMAN,
  AKUN_HUTANG,
  akunBolehDiposting,
} from './coa.js';
import {
  rekonsiliasiGl2050,
  saldoAwal2050,
  totalSisaPokokBerjalan,
} from './pinjamanRekonsiliasi.js';
import { postingJurnal } from './posting.js';
import {
  catatAuditPeriodeTertutup,
  periksaPeriodeSubledger,
} from './pinjamanPeriode.js';
import { catatAudit, getAkun, getJurnalDetail, listAkun } from './repository.js';
import { formatRp } from '../utils/format.js';
import { tanggalLokal } from '../utils/tanggal.js';
import { ringkasanAngsuran } from '../core/pinjamanAngsuran.js';
import { sisaAngsuran } from '../core/pinjamanRingkasan.js';
import { statusPinjaman } from '../core/pinjamanStatus.js';
import { postingReversalTertaut } from './reversal.js';
import {
  hitungMutasiPinjaman,
  periodeMutasiPinjaman,
  type FilterPeriodeMutasiPinjaman,
  type MutasiPinjamanHasil,
  type PembayaranMutasiPinjaman,
  type BarisMutasiJurnal,
} from '../core/pinjamanMutasi.js';

/**
 * Akun bunga default DB-13b/DB-16a. Alias dari konstanta `coa.ts` agar modul
 * pinjaman dan daftar akun sistem memakai satu sumber tanpa impor melingkar.
 */
export const AKUN_BUNGA_PINJAMAN_DEFAULT = AKUN_BUNGA_PINJAMAN;

/**
 * Akun denda default DB-16a: 5050 BIAYA LAIN-LAIN. Ticket DB-16d memakai
 * akun ini untuk komponen denda; konfigurasi per pinjaman dapat ditambah nanti
 * tanpa mengubah skema (nominal tetap dibaca dari baris jurnal).
 */
export const AKUN_DENDA_PINJAMAN_DEFAULT = AKUN_DENDA_PINJAMAN;

/**
 * T-PJ14: 5050 BIAYA LAIN-LAIN dipakai untuk denda pembayaran pinjaman.
 * Memakainya sebagai akun bunga membuat denda terbaca sebagai bunga oleh
 * `rincianPembayaranDariJurnal`, sehingga angsuran dapat tampak LUNAS padahal
 * bunga belum dibayar. Pesan ini dipakai bersama oleh validasi buat/simpan dan
 * koreksi header agar penolakannya konsisten.
 */
export const PESAN_AKUN_BUNGA_DENDA =
  `Akun bunga pinjaman tidak boleh ${AKUN_DENDA_PINJAMAN_DEFAULT} BIAYA LAIN-LAIN: ` +
  'akun itu dipakai untuk denda pinjaman sehingga denda dapat terhitung sebagai ' +
  `bunga. Pilih ${AKUN_BUNGA_PINJAMAN_DEFAULT} BEBAN BUNGA PINJAMAN.`;

export type PinjamanAngsuranInput = {
  ke: number;
  jatuh_tempo?: string;
  /** Alias camelCase untuk pemanggil UI/test. */
  jatuhTempo?: string;
  pokok: number;
  bunga: number;
  catatan?: string;
};

export type BuatPinjamanInput = {
  /** Opsional; dibuat otomatis bila kosong. */
  id?: string;
  kreditur: string;
  akun_kas?: string;
  /** Alias camelCase. */
  akunKas?: string;
  /** Default 5063 BEBAN BUNGA PINJAMAN. */
  akun_bunga?: string;
  akunBunga?: string;
  pokok_awal?: number;
  pokokAwal?: number;
  /**
   * Sisa pokok saat pinjaman mulai. Default = pokok_awal (pencairan baru).
   * Untuk pinjaman yang sudah berjalan, isi sisa pokok dan `jurnal_pencairan_id`
   * null.
   */
  sisa_pokok_awal?: number;
  sisaPokokAwal?: number;
  tanggal_mulai?: string;
  tanggalMulai?: string;
  tenor_bulan?: number | null;
  tenorBulan?: number | null;
  /** Null/kosong = pinjaman sudah berjalan; tidak ada jurnal pencairan baru. */
  jurnal_pencairan_id?: string | null;
  jurnalPencairanId?: string | null;
  catatan?: string;
  created_at?: string;
  angsuran?: PinjamanAngsuranInput[];
  /** Alias untuk `angsuran`. */
  jadwal?: PinjamanAngsuranInput[];
};

export type HasilPinjaman = {
  boleh: boolean;
  errors: string[];
  peringatan: string[];
  perluKonfirmasi: boolean;
  tersimpan: boolean;
  pinjaman?: Pinjaman;
};

/**
 * T-PJ16: opsi `buatPinjaman` untuk pemanggil pustaka/test. Tidak mengubah
 * bentuk input lama; `sekarang` hanya dipakai test agar guard tanggal BERJALAN
 * deterministik.
 */
export type OpsiBuatPinjaman = {
  /** Tanggal acuan YYYY-MM-DD; default `tanggalLokal()`. */
  sekarang?: string;
};

/** Pesan bersama guard tanggal mulai di masa depan (T-PJ16). */
function pesanTanggalMulaiMasaDepan(tanggal: string, sekarang: string): string {
  return (
    `Tanggal mulai pinjaman ${tanggal} tidak boleh di masa depan ` +
    `(hari ini ${sekarang}).`
  );
}

/** Mode wizard pinjaman LPD (DB-16c). */
export type ModePinjamanLpd = 'PENCAIRAN' | 'BERJALAN';

/**
 * Input wizard pinjaman LPD. Mode pencairan membuat jurnal D kas / K 2050;
 * mode berjalan hanya menyimpan sisa pokok + jadwal tanpa jurnal baru.
 */
export type SimpanPinjamanLpdInput = {
  id?: string;
  mode: ModePinjamanLpd | string;
  kreditur: string;
  /** Tanggal pencairan (mode baru) atau tanggal mulai jadwal (mode berjalan). */
  tanggal?: string;
  tanggal_mulai?: string;
  tanggalMulai?: string;
  /** Wajib mode pencairan; mode berjalan memakai kas aktif pertama dari DB. */
  akun_kas?: string;
  akunKas?: string;
  akun_bunga?: string;
  akunBunga?: string;
  /** Pokok pencairan (mode baru). */
  pokok?: number;
  pokok_awal?: number;
  pokokAwal?: number;
  /** Sisa pokok saat mulai (mode berjalan); menjadi pokok_awal juga. */
  sisa_pokok?: number;
  sisa_pokok_awal?: number;
  sisaPokok?: number;
  sisaPokokAwal?: number;
  tenor_bulan?: number | null;
  tenorBulan?: number | null;
  /** Alias bentuk IPC/UI. */
  tenor?: number | null;
  catatan?: string;
  noBukti?: string;
  /**
   * Alasan operator bila tanggal pencairan berada di periode yang sudah
   * dikunci. Diteruskan sebagai `alasan` jurnal agar kunci periode longgar
   * tetap bisa dipakai tanpa melemahkan validasi.
   */
  alasan?: string;
  /**
   * T-PJ15: override eksplisit untuk mode BERJALAN yang tanggal mulainya
   * berada di tahun tertutup. Bukan fallback `alasan` jurnal.
   */
  konfirmasiPeriodeTertutup?: boolean;
  alasanPeriodeTertutup?: string;
  angsuran?: PinjamanAngsuranInput[];
  jadwal?: PinjamanAngsuranInput[];
};

export type OpsiSimpanPinjamanLpd = {
  konfirmasiPeringatan?: boolean;
  alasanPeringatan?: string;
  wajibSaldoAwal?: boolean;
  konfirmasiTanpaSaldoAwal?: boolean;
  /** T-PJ15: override eksplisit subledger BERJALAN di tahun tertutup. */
  konfirmasiPeriodeTertutup?: boolean;
  /** Wajib ≥5 karakter saat override periode tertutup dipakai. */
  alasanPeriodeTertutup?: string;
  /** Tanggal acuan validasi posting (test deterministik). */
  sekarang?: string;
};

export type HasilSimpanPinjamanLpd = HasilPinjaman & {
  mode?: ModePinjamanLpd;
  /** Jurnal pencairan yang dibuat; null untuk mode berjalan. */
  jurnal?: Jurnal | null;
};

export type TautkanPembayaranInput = {
  /** Opsional; dibuat otomatis bila kosong. */
  id?: string;
  pinjaman_id?: string;
  pinjamanId?: string;
  /** Null/kosong = pembayaran tanpa angsuran tertentu (mis. pelunasan). */
  angsuran_id?: number | null;
  angsuranId?: number | null;
  jurnal_id?: string;
  jurnalId?: string;
  /** Default = tanggal jurnal. */
  tanggal?: string;
  catatan?: string;
  created_at?: string;
};

/**
 * Opsi taut jurnal pembayaran (link-only). T-B06: pembayaran yang memuat
 * debit BEBAN selain akun bunga pinjaman (dan bukan 5050) wajib konfirmasi
 * operator + alasan sebelum ditulis.
 */
export type OpsiTautkanPembayaran = {
  /** Operator sudah mengonfirmasi debit beban non-bunga (dihitung denda). */
  konfirmasiDendaLain?: boolean;
  /** Wajib ≥5 karakter saat jurnal memuat debit beban non-bunga. */
  alasanDendaLain?: string;
};

export type HasilPembayaranPinjaman = {
  boleh: boolean;
  errors: string[];
  peringatan: string[];
  perluKonfirmasi: boolean;
  tersimpan: boolean;
  pembayaran?: PinjamanBayar;
};

/**
 * Input pembayaran angsuran. Nominal boleh 0 per komponen, total wajib > 0.
 * Pembayaran sebagian mengurangi sisa; bunga di atas sisa jadwal wajib
 * `konfirmasiSelisih` + `alasanSelisih`. Pokok melebihi sisa ditolak.
 */
export type BayarAngsuranPinjamanInput = {
  /** ID pembayaran; opsional, dibuat otomatis bila kosong. */
  id?: string;
  /** ID jurnal; opsional, dibuat otomatis bila kosong (berguna untuk test). */
  jurnal_id?: string;
  jurnalId?: string;
  pinjaman_id?: string;
  pinjamanId?: string;
  angsuran_id?: number;
  angsuranId?: number;
  tanggal?: string;
  akun_kas?: string;
  akunKas?: string;
  pokok?: number;
  bunga?: number;
  denda?: number;
  catatan?: string;
  noBukti?: string;
  created_at?: string;
  /**
   * Alasan operator bila tanggal pembayaran berada di periode yang sudah
   * dikunci. Bila kosong, alasan selisih/peringatan yang sudah ada dipakai
   * sebagai alasan jurnal.
   */
  alasan?: string;
  /** Alias konfirmasi di dalam input (selain opsi argumen). */
  konfirmasiSelisih?: boolean;
  alasanSelisih?: string;
  /** T-B06: alias konfirmasi debit beban non-bunga di dalam input. */
  konfirmasiDendaLain?: boolean;
  alasanDendaLain?: string;
};

export type OpsiBayarAngsuranPinjaman = {
  /** Operator sudah melihat selisih pokok/bunga vs jadwal. */
  konfirmasiSelisih?: boolean;
  /** Wajib ≥5 karakter saat nominal berbeda dari jadwal. */
  alasanSelisih?: string;
  /** Konfirmasi peringatan posting (mis. saldo kas minus). */
  konfirmasiPeringatan?: boolean;
  alasanPeringatan?: string;
  /** T-B06: operator sudah mengonfirmasi debit beban non-bunga (dihitung denda). */
  konfirmasiDendaLain?: boolean;
  /** Wajib ≥5 karakter saat pembayaran memuat debit beban non-bunga. */
  alasanDendaLain?: string;
  wajibSaldoAwal?: boolean;
  konfirmasiTanpaSaldoAwal?: boolean;
  /** Tanggal acuan validasi posting (test deterministik). */
  sekarang?: string;
};

export type HasilBayarAngsuranPinjaman = HasilPembayaranPinjaman & {
  jurnal?: Jurnal;
  rincian?: RincianPembayaranPinjaman;
  /** Selisih realisasi terhadap jadwal (hanya informatif; jadwal tidak diubah). */
  selisih?: { pokok: number; bunga: number };
};

type Row = Record<string, unknown>;

const kosong = {
  boleh: false,
  errors: [] as string[],
  peringatan: [] as string[],
  perluKonfirmasi: false,
  tersimpan: false,
};

function gagal(errors: string | string[]): HasilPinjaman {
  return { ...kosong, errors: Array.isArray(errors) ? errors : [errors] };
}

function gagalBayar(errors: string | string[]): HasilPembayaranPinjaman {
  return { ...kosong, errors: Array.isArray(errors) ? errors : [errors] };
}

function validasiSisaPembayaran(
  pinjaman: Pinjaman,
  angsuran: PinjamanAngsuran | undefined,
  pokok: number,
): string[] {
  if (pinjaman.status === 'DIBATALKAN') return ['Pinjaman sudah dibatalkan.'];
  const errors: string[] = [];
  if (angsuran?.dibayar) errors.push(`Angsuran ke-${angsuran.ke} sudah lunas.`);
  if (pokok > (pinjaman.outstanding ?? 0))
    errors.push('Pokok pembayaran melebihi sisa pokok pinjaman.');
  if (angsuran && pokok > (angsuran.sisa_pokok ?? angsuran.pokok))
    errors.push('Pokok pembayaran melebihi sisa pokok angsuran. Bayar angsuran berikutnya secara terpisah.');
  return errors;
}

function uid(prefix: string): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function')
    return `${prefix}-${cryptoApi.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

const isInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v);

function teks(v: unknown): string {
  return String(v ?? '').trim();
}

function nullableTeks(v: unknown): string | null {
  const s = teks(v);
  return s ? s : null;
}

function angka(v: unknown): number {
  return Number(v ?? 0);
}

function rowToAngsuran(r: Row): PinjamanAngsuran {
  const bayarId = nullableTeks(r.pinjaman_bayar_id);
  return {
    id: angka(r.id),
    pinjaman_id: String(r.pinjaman_id),
    ke: angka(r.ke),
    jatuh_tempo: String(r.jatuh_tempo),
    pokok: angka(r.pokok),
    bunga: angka(r.bunga),
    catatan: String(r.catatan ?? ''),
    status: 'BELUM',
    dibayar: false,
    pinjaman_bayar_id: bayarId,
    tanggal_bayar: nullableTeks(r.tanggal_bayar),
    jurnal_id: nullableTeks(r.jurnal_id),
  };
}

/** Baris pinjaman tanpa turunan; dipakai internal sebelum dilengkapi. */
function rowToPinjaman(r: Row): Pinjaman {
  return {
    id: String(r.id),
    kreditur: String(r.kreditur),
    akun_kas: String(r.akun_kas),
    akun_bunga: String(r.akun_bunga),
    pokok_awal: angka(r.pokok_awal),
    sisa_pokok_awal: angka(r.sisa_pokok_awal),
    tanggal_mulai: String(r.tanggal_mulai),
    tenor_bulan:
      r.tenor_bulan === null || r.tenor_bulan === undefined
        ? null
        : angka(r.tenor_bulan),
    jurnal_pencairan_id: nullableTeks(r.jurnal_pencairan_id),
    catatan: String(r.catatan ?? ''),
    created_at: String(r.created_at ?? ''),
  };
}

function daftarAngsuran(
  db: Database.Database,
  pinjamanId: string,
  pembayaran: PinjamanBayar[],
): PinjamanAngsuran[] {
  const rows = db
    .prepare(
      `SELECT a.*
         FROM pinjaman_angsuran a
        WHERE a.pinjaman_id = ?
        ORDER BY a.ke, a.id`,
    )
    .all(pinjamanId) as Row[];
  return rows.map((r) => {
    const a = rowToAngsuran(r);
    const aktif = pembayaran.filter((p) => p.angsuran_id === a.id && !p.dibatalkan);
    const realisasi = aktif.reduce(
      (s, p) => ({ pokok: s.pokok + p.pokok, bunga: s.bunga + p.bunga, denda: s.denda + p.denda }),
      { pokok: 0, bunga: 0, denda: 0 },
    );
    // Referensi tunggal hanya ketika benar-benar ada satu kuitansi aktif.
    const satu = aktif.length === 1 ? aktif[0] : undefined;
    return {
      ...a,
      ...ringkasanAngsuran(a, realisasi),
      jumlah_pembayaran: aktif.length,
      pinjaman_bayar_id: satu?.id ?? null,
      tanggal_bayar: satu?.tanggal ?? null,
      jurnal_id: satu?.jurnal_id ?? null,
    };
  });
}

function jurnalPembatalan(db: Database.Database, jurnalId: string): Jurnal | null {
  return (db.prepare('SELECT * FROM jurnal WHERE reversal_of = ? LIMIT 1').get(jurnalId) as Jurnal | undefined) ?? null;
}

function jurnalSeimbang(detail: { jurnal: Jurnal; baris: JurnalBaris[] } | null): boolean {
  if (!detail || detail.baris.length < 2) return false;
  const totalDebit = detail.baris.reduce((s, b) => s + angka(b.debit), 0);
  const totalKredit = detail.baris.reduce((s, b) => s + angka(b.kredit), 0);
  return totalDebit > 0 && totalDebit === totalKredit;
}

/**
 * Rincian pembayaran dari baris jurnal (NETO, sama dengan rumus mutasi):
 * - pokok = debit - kredit 2050;
 * - bunga = debit - kredit akun bunga pinjaman;
 * - denda = debit - kredit BEBAN lain (mis. 5050);
 * - kas keluar = kredit - debit akun kas/bank.
 * Tidak membaca nominal dari `pinjaman_bayar`.
 *
 * T-B05: neto adalah jaring pengaman agar outstanding header tetap sama
 * dengan mutasi/rekonsiliasi bila ada data lama yang memuat dua sisi 2050.
 * Jurnal baru dengan 2050 debit dan kredit sekaligus ditolak di
 * `validasiJurnalPembayaran`.
 */
export function rincianPembayaranDariJurnal(
  db: Database.Database,
  jurnalId: string,
  akunBunga: string,
): RincianPembayaranPinjaman {
  const detail = getJurnalDetail(db, jurnalId);
  if (!detail)
    return { pokok: 0, bunga: 0, denda: 0, kas_keluar: 0 };

  const akun = new Map(listAkun(db).map((a) => [a.kode, a]));
  const hasil: RincianPembayaranPinjaman = {
    pokok: 0,
    bunga: 0,
    denda: 0,
    kas_keluar: 0,
  };
  for (const b of detail.baris) {
    const kode = String(b.akun_kode);
    const debit = angka(b.debit);
    const kredit = angka(b.kredit);
    if (kode === AKUN_HUTANG) hasil.pokok += debit - kredit;
    if (kode === akunBunga) hasil.bunga += debit - kredit;
    else if (akun.get(kode)?.tipe === 'BEBAN') hasil.denda += debit - kredit;
    if (akun.get(kode)?.is_kas) hasil.kas_keluar += kredit - debit;
  }
  return hasil;
}

function validasiJurnalPembayaran(
  db: Database.Database,
  jurnalId: string,
  akunBunga: string,
): { error: string | null; rincian: RincianPembayaranPinjaman } {
  const detail = getJurnalDetail(db, jurnalId);
  if (!detail)
    return {
      error: `Jurnal pembayaran ${jurnalId} tidak ditemukan.`,
      rincian: { pokok: 0, bunga: 0, denda: 0, kas_keluar: 0 },
    };
  // T-PJ16: hanya jurnal pembayaran yang boleh ditautkan. SALDO_AWAL/PANJAR/
  // TRANSFER/PIUTANG/TERIMA/REVERSAL bukan realisasi pembayaran pinjaman;
  // HUTANG adalah builder resmi, sedangkan BAYAR/UMUM adalah jurnal manual
  // legacy/test yang sudah didukung. Guard hanya untuk tautan baru.
  const jenis = String(detail.jurnal.jenis);
  if (!JENIS_JURNAL_TAUTAN_PEMBAYARAN.has(jenis))
    return {
      error:
        `Jurnal pembayaran ${jurnalId} berjenis ${jenis}; hanya jurnal ` +
        'HUTANG, BAYAR, atau UMUM yang boleh ditautkan sebagai pembayaran ' +
        'pinjaman. Jurnal SALDO_AWAL/PANJAR/TRANSFER/PIUTANG/TERIMA/REVERSAL ' +
        'tidak boleh ditautkan.',
      rincian: { pokok: 0, bunga: 0, denda: 0, kas_keluar: 0 },
    };
  if (!jurnalSeimbang(detail))
    return {
      error: `Jurnal pembayaran ${jurnalId} tidak seimbang (total debit harus sama dengan kredit).`,
      rincian: { pokok: 0, bunga: 0, denda: 0, kas_keluar: 0 },
    };

  // T-B05: baris 2050 wajib satu sisi saja (debit pokok), konsisten dengan
  // builder pembayaran. Jurnal yang menaruh debit DAN kredit 2050 sekaligus
  // membuat rincian pembayaran tidak bisa dibaca konsisten; tolak di pintu.
  let debit2050 = 0;
  let kredit2050 = 0;
  for (const b of detail.baris) {
    if (String(b.akun_kode) !== AKUN_HUTANG) continue;
    debit2050 += angka(b.debit);
    kredit2050 += angka(b.kredit);
  }
  if (debit2050 > 0 && kredit2050 > 0)
    return {
      error:
        `Jurnal pembayaran ${jurnalId} memuat debit dan kredit ${AKUN_HUTANG} sekaligus. ` +
        `Baris ${AKUN_HUTANG} pada jurnal pembayaran pinjaman hanya boleh satu sisi ` +
        `(debit untuk pokok). Perbaiki jurnalnya agar hanya memuat debit ${AKUN_HUTANG}, ` +
        `lalu tautkan kembali sebagai pembayaran.`,
      rincian: { pokok: 0, bunga: 0, denda: 0, kas_keluar: 0 },
    };

  const rincian = rincianPembayaranDariJurnal(db, jurnalId, akunBunga);
  if (detail.jurnal.reversal_of || jurnalPembatalan(db, jurnalId))
    return { error: 'Jurnal balik atau jurnal yang sudah dibatalkan tidak dapat ditautkan sebagai pembayaran.', rincian };
  if (rincian.pokok <= 0)
    return {
      error: `Jurnal pembayaran ${jurnalId} tidak memuat debit 2050 untuk pokok pinjaman.`,
      rincian,
    };
  if (rincian.kas_keluar <= 0)
    return {
      error: `Jurnal pembayaran ${jurnalId} tidak memuat kredit kas/bank.`,
      rincian,
    };
  // T-PJ16: pembayaran pinjaman tidak boleh mengkredit akun bunga pinjaman
  // atau akun BEBAN (denda). Pemeriksaan neto menangkap kredit murni;
  // pemindaian baris menangkap kredit beban yang tertutup debit beban lain.
  if (rincian.bunga < 0)
    return {
      error:
        `Jurnal pembayaran ${jurnalId} menghasilkan bunga ` +
        `${formatRp(rincian.bunga)} (negatif); pembayaran pinjaman tidak ` +
        'boleh mengkredit akun bunga pinjaman.',
      rincian,
    };
  if (rincian.denda < 0)
    return {
      error:
        `Jurnal pembayaran ${jurnalId} menghasilkan denda ` +
        `${formatRp(rincian.denda)} (negatif); pembayaran pinjaman tidak ` +
        'boleh mengkredit akun BEBAN.',
      rincian,
    };
  const akunBeban = new Map(listAkun(db).map((a) => [a.kode, a]));
  const kreditBeban = detail.baris.filter((b) => {
    if (angka(b.kredit) <= 0) return false;
    const kode = String(b.akun_kode);
    return kode === akunBunga || akunBeban.get(kode)?.tipe === 'BEBAN';
  });
  if (kreditBeban.length > 0) {
    const rincianKredit = kreditBeban
      .map((b) => `${String(b.akun_kode)} ${formatRp(angka(b.kredit))}`)
      .join(', ');
    return {
      error:
        `Jurnal pembayaran ${jurnalId} mengkredit akun bunga/BEBAN ` +
        `(${rincianKredit}); pembayaran pinjaman tidak boleh mengkredit ` +
        'beban. Perbaiki jurnalnya agar bunga/denda berada di sisi debit.',
      rincian,
    };
  }
  return { error: null, rincian };
}

/**
 * T-PJ16: jenis jurnal yang boleh ditautkan sebagai pembayaran pinjaman.
 * `HUTANG` dipakai builder pembayaran; `BAYAR` dan `UMUM` dipertahankan untuk
 * jurnal manual legacy/test yang sudah didukung sebelumnya. Jenis lain
 * (SALDO_AWAL/PANJAR/TRANSFER/PIUTANG/TERIMA/REVERSAL) bukan pembayaran.
 */
const JENIS_JURNAL_TAUTAN_PEMBAYARAN: ReadonlySet<string> = new Set([
  'HUTANG',
  'BAYAR',
  'UMUM',
]);

/**
 * T-PJ16: validasi jurnal pencairan saat `buatPinjaman` dipanggil langsung
 * (jalur pustaka). Jurnal yang sah hanya **D akun kas pinjaman / K 2050**
 * sebesar `pokok_awal`, bertanggal `tanggal_mulai`. Jurnal lama tidak diubah;
 * guard ini hanya menolak tautan baru.
 */
function validasiJurnalPencairan(
  db: Database.Database,
  detail: { jurnal: Jurnal; baris: JurnalBaris[] },
  akunKasKode: string,
  pokokAwal: number,
  tanggalMulai: string,
): string[] {
  const errors: string[] = [];
  const id = detail.jurnal.id;
  const akun = new Map(listAkun(db).map((a) => [a.kode, a]));
  let debitKasUtama = 0;
  let kreditKasUtama = 0;
  let debitKasLain = 0;
  let kreditKasLain = 0;
  let debitHutang = 0;
  let kreditHutang = 0;
  let debitLain = 0;
  let kreditLain = 0;
  const akunLain = new Set<string>();
  const akunKasLain = new Set<string>();

  for (const b of detail.baris) {
    const kode = String(b.akun_kode);
    const debit = angka(b.debit);
    const kredit = angka(b.kredit);
    if (kode === akunKasKode) {
      debitKasUtama += debit;
      kreditKasUtama += kredit;
    } else if (akun.get(kode)?.is_kas) {
      debitKasLain += debit;
      kreditKasLain += kredit;
      akunKasLain.add(kode);
    } else if (kode === AKUN_HUTANG) {
      debitHutang += debit;
      kreditHutang += kredit;
    } else {
      debitLain += debit;
      kreditLain += kredit;
      akunLain.add(kode);
    }
  }

  if (isInt(pokokAwal) && pokokAwal > 0) {
    const netoKas =
      debitKasUtama + debitKasLain - kreditKasUtama - kreditKasLain;
    if (netoKas !== pokokAwal)
      errors.push(
        `Jurnal pencairan ${id}: debit neto akun kas ${formatRp(netoKas)} ` +
          `harus sama dengan pokok awal ${formatRp(pokokAwal)}.`,
      );
    const netoHutang = kreditHutang - debitHutang;
    if (netoHutang !== pokokAwal)
      errors.push(
        `Jurnal pencairan ${id}: kredit neto ${AKUN_HUTANG} ` +
          `${formatRp(netoHutang)} harus sama dengan pokok awal ` +
          `${formatRp(pokokAwal)}.`,
      );
  }
  if (debitKasLain > 0 || kreditKasLain > 0)
    errors.push(
      `Jurnal pencairan ${id} memakai akun kas lain ` +
        `(${[...akunKasLain].sort().join(', ')}) di luar akun kas pinjaman ` +
        `${akunKasKode} (debit ${formatRp(debitKasLain)}, kredit ` +
        `${formatRp(kreditKasLain)}); baris kas hanya boleh pada akun itu.`,
    );
  if (kreditKasUtama > 0)
    errors.push(
      `Jurnal pencairan ${id} tidak boleh mengkredit akun kas ` +
        `${akunKasKode} ${formatRp(kreditKasUtama)}; pencairan hanya ` +
        'mendebit kas.',
    );
  if (debitHutang > 0)
    errors.push(
      `Jurnal pencairan ${id} tidak boleh mendebit ${AKUN_HUTANG} ` +
        `${formatRp(debitHutang)}; akun itu hanya dikredit sebesar pokok awal.`,
    );
  if (debitLain > 0 || kreditLain > 0)
    errors.push(
      `Jurnal pencairan ${id} memuat akun lain (${[...akunLain].sort().join(', ') || '-'}) ` +
        `di luar kas ${akunKasKode} dan ${AKUN_HUTANG}: debit ` +
        `${formatRp(debitLain)}, kredit ${formatRp(kreditLain)}. Jurnal ` +
        `pencairan hanya boleh D kas / K ${AKUN_HUTANG}.`,
    );
  if (detail.jurnal.tanggal !== tanggalMulai)
    errors.push(
      `Tanggal jurnal pencairan ${id} (${detail.jurnal.tanggal}) harus sama ` +
        `dengan tanggal mulai pinjaman (${tanggalMulai}).`,
    );
  return errors;
}

/** Satu akun BEBAN lain (bukan akun bunga pinjaman) beserta debit neto-nya. */
type BebanLain = { kode: string; nama: string; neto: number };

/**
 * T-B06: kumpulkan akun BEBAN selain akun bunga pinjaman dan 5050 (denda dari
 * modul sendiri) dari baris jurnal, beserta debit neto per akun. Klasifikasi
 * denda TIDAK diubah — daftar ini hanya bahan peringatan konfirmasi operator.
 */
function daftarBebanLain(
  db: Database.Database,
  baris: readonly { akun_kode: unknown; debit: unknown; kredit: unknown }[],
  akunBunga: string,
): BebanLain[] {
  const netoPerAkun = new Map<string, number>();
  for (const b of baris) {
    const kode = String(b.akun_kode);
    if (kode === akunBunga || kode === AKUN_DENDA_PINJAMAN_DEFAULT) continue;
    if (getAkun(db, kode)?.tipe !== 'BEBAN') continue;
    const neto = angka(b.debit) - angka(b.kredit);
    if (neto > 0) netoPerAkun.set(kode, (netoPerAkun.get(kode) ?? 0) + neto);
  }
  return [...netoPerAkun.entries()].map(([kode, neto]) => ({
    kode,
    nama: getAkun(db, kode)?.nama ?? kode,
    neto,
  }));
}

/** Peringatan konfirmasi untuk debit BEBAN non-bunga (T-B06), gaya repo. */
function pesanBebanLain(daftar: BebanLain[]): string {
  const rincianAkun = daftar
    .map((d) => `${d.nama} (${d.kode}) ${formatRp(d.neto)}`)
    .join(', ');
  return (
    `Ada debit beban ${rincianAkun} yang bukan akun bunga pinjaman ini; ` +
    'akan dihitung sebagai denda dan status angsuran mungkin tidak terpenuhi. ' +
    'Periksa jurnalnya (bunga seharusnya memakai akun bunga pinjaman), ' +
    'lalu konfirmasi bila pembayaran memang sengaja diberikan.'
  );
}

function barisPembayaran(db: Database.Database, r: Row, akunBunga: string): PinjamanBayar {
  const jurnalId = String(r.jurnal_id);
  const rincian = rincianPembayaranDariJurnal(db, jurnalId, akunBunga);
  const batal = jurnalPembatalan(db, jurnalId);
  return {
    id: String(r.id),
    pinjaman_id: String(r.pinjaman_id),
    angsuran_id:
      r.angsuran_id === null || r.angsuran_id === undefined
        ? null
        : angka(r.angsuran_id),
    jurnal_id: jurnalId,
    tanggal: String(r.tanggal),
    catatan: String(r.catatan ?? ''),
    created_at: String(r.created_at ?? ''),
    pokok: rincian.pokok,
    bunga: rincian.bunga,
    denda: rincian.denda,
    kas_keluar: rincian.kas_keluar,
    dibatalkan: batal !== null,
    jurnal_batal_id: batal?.id ?? null,
  };
}

function daftarPembayaran(db: Database.Database, pinjamanId: string): PinjamanBayar[] {
  const rows = db
    .prepare(
      `SELECT pb.*, p.akun_bunga
         FROM pinjaman_bayar pb
         JOIN pinjaman p ON p.id = pb.pinjaman_id
        WHERE pb.pinjaman_id = ?
        ORDER BY pb.tanggal, pb.id`,
    )
    .all(pinjamanId) as Row[];
  return rows.map((r) => barisPembayaran(db, r, String(r.akun_bunga)));
}

function lengkapiPinjaman(db: Database.Database, row: Row): Pinjaman {
  const pinjaman = rowToPinjaman(row);
  const pembayaran = daftarPembayaran(db, pinjaman.id);
  const angsuran = daftarAngsuran(db, pinjaman.id, pembayaran);
  const aktif = pembayaran.filter((p) => !p.dibatalkan);
  const totalPokok = aktif.reduce((s, p) => s + p.pokok, 0);
  const totalBunga = aktif.reduce((s, p) => s + p.bunga, 0);
  const totalDenda = aktif.reduce((s, p) => s + p.denda, 0);
  const batal = pinjaman.jurnal_pencairan_id
    ? jurnalPembatalan(db, pinjaman.jurnal_pencairan_id)
    : null;
  const saldoAwal = batal ? 0 : pinjaman.sisa_pokok_awal;
  return {
    ...pinjaman,
    status: batal ? 'DIBATALKAN' : 'AKTIF',
    jurnal_batal_id: batal?.id ?? null,
    outstanding: saldoAwal - totalPokok,
    total_pokok_dibayar: totalPokok,
    total_bunga_dibayar: totalBunga,
    total_denda_dibayar: totalDenda,
    angsuran,
  };
}

/**
 * Buat pinjaman + jadwal angsuran secara atomik. Jurnal pencairan TIDAK dibuat:
 * - pencairan baru: pemanggil sudah membuat/memposting jurnal dan mengirim ID-nya;
 * - sudah berjalan: `jurnal_pencairan_id` null, sisa pokok ada di Saldo Awal 2050.
 *
 * Validasi utama: akun kas aktif ber-`is_kas`, akun bunga aktif BEBAN, nominal
 * integer, tanggal valid, `ke` naik, tanggal jadwal tidak mundur, dan
 * SUM(pokok jadwal) = sisa_pokok_awal.
 */
export function buatPinjaman(
  db: Database.Database,
  input: BuatPinjamanInput,
  opsi: OpsiBuatPinjaman = {},
): HasilPinjaman {
  const data = (input ?? {}) as BuatPinjamanInput;
  const errors: string[] = [];

  const id = teks(data.id) || uid('pjr');
  const kreditur = teks(data.kreditur);
  if (!kreditur) errors.push('Nama kreditur pinjaman wajib diisi.');
  else if (kreditur.length > 200)
    errors.push('Nama kreditur pinjaman maks. 200 karakter.');

  const akunKasKode = teks(data.akun_kas ?? data.akunKas);
  const akunKas = akunKasKode ? getAkun(db, akunKasKode) : null;
  if (
    !akunKas ||
    !akunKas.aktif ||
    akunKas.tipe !== 'AKTIVA' ||
    !akunKas.is_kas ||
    !akunBolehDiposting(akunKasKode, akunKas.aktif, { dikenal: true })
  )
    errors.push(
      'Akun kas pinjaman wajib akun AKTIVA kas/bank yang aktif (is_kas = 1).',
    );

  const akunBungaKode =
    teks(data.akun_bunga ?? data.akunBunga) || AKUN_BUNGA_PINJAMAN_DEFAULT;
  const akunBunga = getAkun(db, akunBungaKode);
  if (akunBungaKode === AKUN_DENDA_PINJAMAN_DEFAULT) {
    errors.push(PESAN_AKUN_BUNGA_DENDA);
  } else if (
    !akunBunga ||
    !akunBunga.aktif ||
    akunBunga.tipe !== 'BEBAN' ||
    !akunBolehDiposting(akunBungaKode, akunBunga.aktif, { dikenal: true })
  ) {
    errors.push(
      `Akun bunga pinjaman wajib akun BEBAN yang aktif (default ${AKUN_BUNGA_PINJAMAN_DEFAULT}).`,
    );
  }

  const pokokAwal = data.pokok_awal ?? data.pokokAwal;
  if (!isInt(pokokAwal) || pokokAwal <= 0)
    errors.push('Pokok awal pinjaman harus bilangan bulat lebih dari 0 (satuan sen).');

  const sisaMentah = data.sisa_pokok_awal ?? data.sisaPokokAwal;
  const sisaPokokAwal = sisaMentah === undefined ? pokokAwal : sisaMentah;
  if (!isInt(sisaPokokAwal) || sisaPokokAwal < 0)
    errors.push('Sisa pokok awal harus bilangan bulat ≥ 0 (satuan sen).');
  else if (isInt(pokokAwal) && sisaPokokAwal > pokokAwal)
    errors.push('Sisa pokok awal tidak boleh melebihi pokok awal.');

  const tanggalMulai = teks(data.tanggal_mulai ?? data.tanggalMulai);
  const tanggalMulaiValid = tanggalKalenderValid(tanggalMulai);
  if (!tanggalMulaiValid)
    errors.push('Tanggal mulai pinjaman tidak valid (YYYY-MM-DD).');
  // T-PJ16: pinjaman baru/berjalan tidak boleh dimulai di masa depan. Tanggal
  // acuan dapat diinjeksi test lewat `opsi.sekarang` tanpa mengubah pemanggil.
  const sekarang = teks(opsi.sekarang) || tanggalLokal();
  if (tanggalMulaiValid && tanggalMulai > sekarang)
    errors.push(pesanTanggalMulaiMasaDepan(tanggalMulai, sekarang));

  const tenorMentah = data.tenor_bulan ?? data.tenorBulan;
  let tenorBulan: number | null = null;
  if (tenorMentah !== undefined && tenorMentah !== null) {
    if (!isInt(tenorMentah) || tenorMentah <= 0)
      errors.push('Tenor pinjaman harus bilangan bulat lebih dari 0 bulan.');
    else tenorBulan = tenorMentah;
  }

  const jurnalPencairanId = nullableTeks(
    data.jurnal_pencairan_id ?? data.jurnalPencairanId,
  );
  if (jurnalPencairanId) {
    const detail = getJurnalDetail(db, jurnalPencairanId);
    if (!detail)
      errors.push(`Jurnal pencairan ${jurnalPencairanId} tidak ditemukan.`);
    else if (!jurnalSeimbang(detail))
      errors.push(
        `Jurnal pencairan ${jurnalPencairanId} tidak seimbang (total debit harus sama dengan kredit).`,
      );
    else if (
      db
        .prepare('SELECT id FROM pinjaman WHERE jurnal_pencairan_id = ? LIMIT 1')
        .get(jurnalPencairanId)
    )
      errors.push(
        `Jurnal pencairan ${jurnalPencairanId} sudah ditautkan ke pinjaman lain.`,
      );
    else
      // T-PJ16: API pustaka tidak boleh menautkan jurnal selain D kas / K 2050
      // sebesar pokok awal dan bertanggal tanggal_mulai. Lebih dari satu
      // masalah dilaporkan sekaligus agar operator dapat memperbaiki jurnal.
      errors.push(
        ...validasiJurnalPencairan(
          db,
          detail,
          akunKasKode,
          Number(pokokAwal),
          tanggalMulai,
        ),
      );
  }

  const jadwalMentah = data.angsuran ?? data.jadwal;
  const jadwal: {
    ke: number;
    jatuh_tempo: string;
    pokok: number;
    bunga: number;
    catatan: string;
  }[] = [];
  if (!Array.isArray(jadwalMentah) || jadwalMentah.length === 0) {
    errors.push('Jadwal angsuran wajib berisi minimal satu baris.');
  } else {
    let keSebelumnya = 0;
    let tanggalSebelumnya = '';
    for (let i = 0; i < jadwalMentah.length; i += 1) {
      const it = (jadwalMentah[i] ?? {}) as PinjamanAngsuranInput;
      const label = `Jadwal angsuran baris ${i + 1}`;
      const ke = it.ke;
      if (!isInt(ke) || ke <= 0) {
        errors.push(`${label}: nomor ke harus bilangan bulat lebih dari 0.`);
      } else if (ke <= keSebelumnya) {
        errors.push(
          `${label}: nomor ke harus naik dan tidak boleh ganda (${ke} setelah ${keSebelumnya}).`,
        );
      } else {
        keSebelumnya = ke;
      }

      const jatuhTempo = teks(it.jatuh_tempo ?? it.jatuhTempo);
      if (!tanggalKalenderValid(jatuhTempo)) {
        errors.push(`${label}: tanggal jatuh tempo tidak valid (YYYY-MM-DD).`);
      } else {
        if (tanggalMulaiValid && jatuhTempo < tanggalMulai) {
          errors.push(
            `${label}: tanggal jatuh tempo ${jatuhTempo} tidak boleh sebelum tanggal mulai pinjaman ${tanggalMulai}.`,
          );
        }
        if (tanggalSebelumnya && jatuhTempo < tanggalSebelumnya) {
          errors.push(
            `${label}: tanggal jatuh tempo tidak boleh mundur dari baris sebelumnya (${tanggalSebelumnya}).`,
          );
        } else {
          tanggalSebelumnya = jatuhTempo;
        }
      }

      if (!isInt(it.pokok) || it.pokok < 0)
        errors.push(`${label}: pokok harus bilangan bulat ≥ 0 (satuan sen).`);
      if (!isInt(it.bunga) || it.bunga < 0)
        errors.push(`${label}: bunga harus bilangan bulat ≥ 0 (satuan sen).`);
      if (isInt(it.pokok) && isInt(it.bunga) && it.pokok === 0 && it.bunga === 0)
        errors.push(
          `${label}: pokok dan bunga tidak boleh sama-sama 0; baris tanpa kewajiban bukan angsuran. Bila baris ini hasil jadwal otomatis: minimal pokok per bulan Rp 1 (sen 100); kecilkan tenor atau besarkan pokok.`,
        );

      jadwal.push({
        ke: Number(ke),
        jatuh_tempo: jatuhTempo,
        pokok: Number(it.pokok),
        bunga: Number(it.bunga),
        catatan: teks(it.catatan),
      });
    }

    if (
      isInt(sisaPokokAwal) &&
      jadwal.every((r) => isInt(r.pokok)) &&
      jadwal.reduce((s, r) => s + r.pokok, 0) !== sisaPokokAwal
    ) {
      const total = jadwal.reduce((s, r) => s + r.pokok, 0);
      errors.push(
        `Total pokok jadwal (${total}) harus sama dengan sisa pokok awal (${sisaPokokAwal}).`,
      );
    }
  }

  if (errors.length > 0) return gagal(errors);

  const pinjaman: Pinjaman = {
    id,
    kreditur,
    akun_kas: akunKasKode,
    akun_bunga: akunBungaKode,
    pokok_awal: pokokAwal as number,
    sisa_pokok_awal: sisaPokokAwal as number,
    tanggal_mulai: tanggalMulai,
    tenor_bulan: tenorBulan,
    jurnal_pencairan_id: jurnalPencairanId,
    catatan: teks(data.catatan),
    created_at: teks(data.created_at) || new Date().toISOString(),
  };

  try {
    const simpan = db.transaction(() => {
      const sudah = db
        .prepare('SELECT id FROM pinjaman WHERE id = ?')
        .get(id) as { id: string } | undefined;
      if (sudah) throw new Error(`Pinjaman ${id} sudah ada. Gunakan ID lain.`);

      db.prepare(
        `INSERT INTO pinjaman
           (id, kreditur, akun_kas, akun_bunga, pokok_awal, sisa_pokok_awal,
            tanggal_mulai, tenor_bulan, jurnal_pencairan_id, catatan, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        pinjaman.id,
        pinjaman.kreditur,
        pinjaman.akun_kas,
        pinjaman.akun_bunga,
        pinjaman.pokok_awal,
        pinjaman.sisa_pokok_awal,
        pinjaman.tanggal_mulai,
        pinjaman.tenor_bulan,
        pinjaman.jurnal_pencairan_id,
        pinjaman.catatan,
        pinjaman.created_at,
      );

      const ins = db.prepare(
        `INSERT INTO pinjaman_angsuran
           (pinjaman_id, ke, jatuh_tempo, pokok, bunga, catatan)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const r of jadwal)
        ins.run(
          pinjaman.id,
          r.ke,
          r.jatuh_tempo,
          r.pokok,
          r.bunga,
          r.catatan,
        );
    });
    simpan();
  } catch (e) {
    const pesan = e instanceof Error ? e.message : String(e);
    if (/UNIQUE constraint failed: pinjaman\.jurnal_pencairan_id/i.test(pesan))
      return gagal(
        `Jurnal pencairan ${jurnalPencairanId ?? ''} sudah ditautkan ke pinjaman lain.`,
      );
    return gagal(`Pinjaman gagal disimpan: ${pesan}`);
  }

  return {
    ...kosong,
    boleh: true,
    tersimpan: true,
    pinjaman: getPinjaman(db, id) ?? pinjaman,
  };
}

class GagalPinjamanLpd extends Error {
  readonly errors: string[];

  constructor(errors: string[]) {
    super(errors.join(' '));
    this.errors = errors;
  }
}

/** Kas aktif pertama dari master DB; dipakai mode berjalan yang tidak mengisi kas. */
export function akunKasAktifPertama(db: Database.Database): string | null {
  const row = db
    .prepare(
      `SELECT kode FROM akun
        WHERE aktif = 1 AND is_kas = 1 AND tipe = 'AKTIVA'
        ORDER BY kode LIMIT 1`,
    )
    .get() as { kode: string } | undefined;
  return row ? String(row.kode) : null;
}

/**
 * Wizard DB-16c: simpan pinjaman dari dua mode.
 *
 * - `PENCAIRAN`: dalam SATU transaksi, posting jurnal **D kas / K 2050**
 *   (jenis HUTANG, keterangan memuat kreditur), lalu simpan pinjaman + jadwal
 *   dengan `jurnal_pencairan_id` terisi. Bila jadwal/pinjaman gagal, seluruh
 *   transaksi dibatalkan sehingga jurnal tidak tertinggal.
 * - `BERJALAN`: tidak membuat jurnal; `jurnal_pencairan_id = null` dan
 *   `pokok_awal = sisa_pokok_awal = sisa pokok`. Sisa pokok harus sudah ada
 *   di Saldo Awal 2050 (UI menampilkan peringatan).
 *
 * `buatPinjaman` tetap menjadi validator bisnis terakhir untuk akun, nominal,
 * tanggal, dan total jadwal. Audit `PINJAMAN-CREATE` selalu ditulis; mode
 * pencairan menambah `PINJAMAN-PENCAIRAN`.
 */
export function simpanPinjamanLpd(
  db: Database.Database,
  input: SimpanPinjamanLpdInput,
  opsi: OpsiSimpanPinjamanLpd = {},
): HasilSimpanPinjamanLpd {
  const data = (input ?? {}) as SimpanPinjamanLpdInput;
  const modeMentah = teks(data.mode).toUpperCase();
  if (modeMentah !== 'PENCAIRAN' && modeMentah !== 'BERJALAN')
    return {
      ...gagal('Mode pinjaman harus PENCAIRAN (pencairan baru) atau BERJALAN (sudah berjalan).'),
    };
  const mode: ModePinjamanLpd = modeMentah;

  const kreditur = teks(data.kreditur);
  const tanggal = teks(data.tanggal ?? data.tanggal_mulai ?? data.tanggalMulai);
  // T-PJ16: tolak tanggal mulai masa depan sebelum mode PENCAIRAN memposting
  // jurnal. Mode BERJALAN tidak membuat jurnal sehingga guard ini satu-satunya
  // pintu; tanggal acuan test dapat diinjeksi lewat `opsi.sekarang`.
  const sekarang = teks(opsi.sekarang) || tanggalLokal();
  if (tanggalKalenderValid(tanggal) && tanggal > sekarang)
    return { ...gagal(pesanTanggalMulaiMasaDepan(tanggal, sekarang)), mode };
  const akunBunga = teks(data.akun_bunga ?? data.akunBunga) || AKUN_BUNGA_PINJAMAN_DEFAULT;
  // T-PJ14: tolak lebih awal agar mode PENCAIRAN tidak sempat memposting
  // jurnal pencairan sebelum `buatPinjaman` menolak akun bunga denda.
  if (akunBunga === AKUN_DENDA_PINJAMAN_DEFAULT)
    return { ...gagal(PESAN_AKUN_BUNGA_DENDA), mode };
  const pokokMentah = data.pokok ?? data.pokok_awal ?? data.pokokAwal;
  const sisaMentah =
    data.sisa_pokok ??
    data.sisa_pokok_awal ??
    data.sisaPokok ??
    data.sisaPokokAwal;
  const nominalAwal = mode === 'PENCAIRAN' ? pokokMentah : sisaMentah;
  const nominal = isInt(nominalAwal) ? nominalAwal : 0;

  let akunKas = teks(data.akun_kas ?? data.akunKas);
  if (!akunKas && mode === 'BERJALAN') {
    const bawaan = akunKasAktifPertama(db);
    if (bawaan) akunKas = bawaan;
  }

  const jadwal = data.angsuran ?? data.jadwal;

  // T-PJ15: mode BERJALAN tidak membuat jurnal sehingga tidak terlihat oleh
  // kunci periode. Default-tolak bila tanggal_mulai di tahun tertutup;
  // override hanya lewat field eksplisit + alasan, dan auditnya ditulis dalam
  // transaksi yang sama dengan pembuatan pinjaman.
  const periode =
    mode === 'BERJALAN'
      ? periksaPeriodeSubledger(db, tanggal, {
          konfirmasiPeriodeTertutup:
            data.konfirmasiPeriodeTertutup ?? opsi.konfirmasiPeriodeTertutup,
          alasanPeriodeTertutup:
            data.alasanPeriodeTertutup ?? opsi.alasanPeriodeTertutup,
        })
      : null;
  if (periode && !periode.boleh)
    return {
      ...gagal(periode.pesan ?? 'Periode tertutup membutuhkan konfirmasi.'),
      perluKonfirmasi: periode.perluKonfirmasi,
      mode,
    };

  try {
    const simpan = db.transaction((): HasilSimpanPinjamanLpd => {
      let jurnal: Jurnal | null = null;
      let jurnalId: string | null = null;

      if (mode === 'PENCAIRAN') {
        // AKT-06/kunci longgar: alasan yang sama dengan konfirmasi peringatan
        // juga memenuhi syarat koreksi periode terkunci untuk jurnal pencairan.
        const alasanJurnal = teks(data.alasan) || teks(opsi.alasanPeringatan);
        let inputJurnal: JurnalInput;
        try {
          inputJurnal = buatJurnalPinjamanPencairan({
            tanggal,
            nominal,
            keterangan: teks(data.catatan),
            kreditur,
            akunKas,
            ...(teks(data.noBukti) ? { noBukti: teks(data.noBukti) } : {}),
            ...(alasanJurnal ? { alasan: alasanJurnal } : {}),
            daftarAkun: listAkun(db),
          });
        } catch (e) {
          return {
            ...gagal(e instanceof Error ? e.message : String(e)),
            mode,
            jurnal: null,
          };
        }

        const posting = postingJurnal(db, inputJurnal, {
          konfirmasiPeringatan: opsi.konfirmasiPeringatan === true,
          alasanPeringatan: opsi.alasanPeringatan,
          wajibAlasanPeringatan: true,
          wajibSaldoAwal: opsi.wajibSaldoAwal === true,
          konfirmasiTanpaSaldoAwal: opsi.konfirmasiTanpaSaldoAwal === true,
          sekarang: opsi.sekarang,
        });
        if (!posting.tersimpan || !posting.jurnal) {
          return {
            ...kosong,
            errors: posting.errors,
            peringatan: posting.peringatan,
            perluKonfirmasi: posting.perluKonfirmasi,
            mode,
            jurnal: null,
          };
        }
        jurnal = posting.jurnal;
        jurnalId = jurnal.id;
      }

      const totalBerjalan =
        mode === 'BERJALAN' ? totalSisaPokokBerjalan(db) + nominal : 0;

      const hasil = buatPinjaman(
        db,
        {
          ...(teks(data.id) ? { id: teks(data.id) } : {}),
          kreditur,
          akun_kas: akunKas,
          akun_bunga: akunBunga,
          pokok_awal: nominal,
          sisa_pokok_awal: nominal,
          tanggal_mulai: tanggal,
          tenor_bulan:
            data.tenor ?? data.tenor_bulan ?? data.tenorBulan ?? null,
          jurnal_pencairan_id: jurnalId,
          catatan: teks(data.catatan),
          angsuran: jadwal ?? [],
        },
        { sekarang },
      );
      // Jangan `return` gagal di sini: transaksi luar harus di-rollback agar
      // jurnal pencairan yang sudah diposting tidak tertinggal.
      if (!hasil.tersimpan || !hasil.pinjaman)
        throw new GagalPinjamanLpd(
          hasil.errors.length > 0 ? hasil.errors : ['Pinjaman gagal disimpan.'],
        );

      // AUD2-05: pinjaman berjalan tidak membuat jurnal pencairan. Sisa
      // pokoknya wajib sudah tercatat sebagai kredit neto 2050 pada grup
      // SALDO_AWAL; jika tidak, Neraca 2050 akan minus tanpa terlihat di
      // rekonsiliasi. Pemeriksaan dilakukan setelah validasi bentuk pinjaman
      // agar error akun/jadwal tetap tampil lebih dulu; lemparan ini
      // membatalkan seluruh transaksi.
      if (mode === 'BERJALAN') {
        const saldoAwal = saldoAwal2050(db);
        if (totalBerjalan > saldoAwal)
          throw new GagalPinjamanLpd([
            `Sisa pokok pinjaman berjalan (${formatRp(totalBerjalan)}) ` +
              `melebihi Saldo Awal akun 2050 HUTANG LAIN-LAIN ` +
              `(${formatRp(saldoAwal)}). Isi atau koreksi Saldo Awal 2050 ` +
              'terlebih dahulu.',
          ]);
      }

      const pinjaman = hasil.pinjaman;
      catatAudit(db, {
        aksi: `PINJAMAN-CREATE ${pinjaman.id}`,
        alasan: `Buat pinjaman LPD ${pinjaman.kreditur}`,
        baru: { pinjaman, jurnal },
        ref_type: 'pinjaman',
        ref_id: pinjaman.id,
      });
      if (mode === 'PENCAIRAN' && jurnal) {
        catatAudit(db, {
          aksi: `PINJAMAN-PENCAIRAN ${pinjaman.id}`,
          alasan: `Pencairan pinjaman LPD ${pinjaman.kreditur}`,
          baru: { pinjaman_id: pinjaman.id, jurnal },
          ref_type: 'pinjaman',
          ref_id: pinjaman.id,
        });
      }
      if (
        mode === 'BERJALAN' &&
        periode?.terkunci &&
        periode.boleh &&
        periode.tahun !== null
      ) {
        catatAuditPeriodeTertutup(db, {
          id: pinjaman.id,
          aksi: 'SIMPAN-BERJALAN',
          tahun: periode.tahun,
          tanggalAcuan: periode.tanggalAcuan ?? tanggal,
          tanggalMulai: pinjaman.tanggal_mulai,
          lama: null,
          baru: { pinjaman },
          alasan: teks(data.alasanPeriodeTertutup ?? opsi.alasanPeriodeTertutup),
        });
      }

      return {
        ...kosong,
        boleh: true,
        tersimpan: true,
        mode,
        pinjaman: getPinjaman(db, pinjaman.id) ?? pinjaman,
        jurnal,
      };
    });
    return simpan();
  } catch (e) {
    if (e instanceof GagalPinjamanLpd)
      return { ...gagal(e.errors), mode };
    return {
      ...gagal(`Pinjaman gagal disimpan: ${e instanceof Error ? e.message : String(e)}`),
      mode,
    };
  }
}

/** Daftar pinjaman + jadwal + outstanding turunan (bukan kolom tersimpan). */
export function listPinjaman(db: Database.Database): Pinjaman[] {
  const rows = db
    .prepare('SELECT * FROM pinjaman ORDER BY tanggal_mulai, id')
    .all() as Row[];
  return rows.map((r) => lengkapiPinjaman(db, r));
}

export function getPinjaman(db: Database.Database, id: string): Pinjaman | null {
  const row = db
    .prepare('SELECT * FROM pinjaman WHERE id = ?')
    .get(teks(id)) as Row | undefined;
  return row ? lengkapiPinjaman(db, row) : null;
}

/** Satu angsuran pinjaman aktif yang sudah melewati jatuh tempo (T-PJ06). */
export type AngsuranLewatDashboard = {
  pinjaman_id: string;
  kreditur: string;
  ke: number;
  jatuh_tempo: string;
  pokok: number;
  /** Sisa pokok angsuran turunan; 0 bila pokok baris sudah dibayar. */
  sisa_pokok: number;
  /** Sisa bunga angsuran turunan; bisa > 0 walau sisa pokok 0 (T-PJ12). */
  sisa_bunga: number;
};

/** Ringkasan pinjaman LPD untuk kartu dashboard (T-PJ06). */
export type RingkasanPinjamanDashboard = {
  /**
   * Jumlah pinjaman berstatus Aktif menurut `statusPinjaman`: DIBATALKAN dan
   * Lunas tidak dihitung, sedangkan pokok 0 + bunga belum tetap dihitung.
   */
  jumlah_aktif: number;
  /** Total outstanding pinjaman yang masih punya kewajiban (status Aktif). */
  outstanding: number;
  /** Angsuran aktif dengan jatuh tempo < `sekarang` dan status belum LUNAS. */
  angsuran_lewat: AngsuranLewatDashboard[];
  jumlah_angsuran_lewat: number;
};

/**
 * Adapter DB untuk kartu dashboard pinjaman LPD (T-PJ06, T-PJ12).
 *
 * Tidak menyimpan angka baru: seluruh nominal dibaca dari `listPinjaman` yang
 * sudah menurunkan outstanding/status dari jurnal. Pinjaman DIBATALKAN dan
 * Lunas tidak dihitung sama sekali (pinjaman maupun angsurannya). Jatuh tempo
 * yang sama dengan `sekarang` belum dianggap lewat. Urutan stabil: tanggal,
 * kreditur, lalu nomor angsuran.
 */
export function ringkasanPinjamanDashboard(
  db: Database.Database,
  opsi: { sekarang?: string } = {},
): RingkasanPinjamanDashboard {
  const sekarang = teks(opsi.sekarang) || tanggalLokal();
  const aktif = listPinjaman(db).filter(
    (p) => statusPinjaman(p).status === 'Aktif',
  );
  const angsuranLewat: AngsuranLewatDashboard[] = [];
  for (const pinjaman of aktif) {
    for (const angsuran of pinjaman.angsuran ?? []) {
      const sisa = sisaAngsuran(angsuran);
      if (sisa.status === 'LUNAS') continue;
      if (angsuran.jatuh_tempo >= sekarang) continue;
      angsuranLewat.push({
        pinjaman_id: pinjaman.id,
        kreditur: pinjaman.kreditur,
        ke: angsuran.ke,
        jatuh_tempo: angsuran.jatuh_tempo,
        pokok: angsuran.pokok,
        sisa_pokok: sisa.sisaPokok,
        sisa_bunga: sisa.sisaBunga,
      });
    }
  }
  angsuranLewat.sort(
    (a, b) =>
      a.jatuh_tempo.localeCompare(b.jatuh_tempo) ||
      a.kreditur.localeCompare(b.kreditur) ||
      a.ke - b.ke ||
      a.pinjaman_id.localeCompare(b.pinjaman_id),
  );
  return {
    jumlah_aktif: aktif.length,
    outstanding: aktif.reduce((s, p) => s + (p.outstanding ?? 0), 0),
    angsuran_lewat: angsuranLewat,
    jumlah_angsuran_lewat: angsuranLewat.length,
  };
}

/** Outstanding turunan; null bila pinjaman tidak ada. */
export function hitungOutstandingPinjaman(
  db: Database.Database,
  id: string,
): number | null {
  return getPinjaman(db, id)?.outstanding ?? null;
}

/** Daftar pembayaran tertaut + nominal turunan dari jurnal. */
export function listPinjamanBayar(
  db: Database.Database,
  pinjamanId: string,
): PinjamanBayar[] {
  return daftarPembayaran(db, teks(pinjamanId));
}

/**
 * DB-16e: filter kartu hutang. `periode` = `YYYY-MM`, atau `mulai`/`sampai`
 * (YYYY-MM-DD). Tanpa filter dipakai tahun berjalan dari `sekarang`.
 */
export type FilterMutasiPinjaman = FilterPeriodeMutasiPinjaman & {
  /** Tanggal acuan default tahun berjalan; dipakai test agar deterministik. */
  sekarang?: string;
};

type RowMutasiBayar = {
  id: string;
  jurnal_id: string;
  angsuran_id: number | null;
  tanggal_bayar: string;
  catatan: string;
  jurnal_tanggal: string;
  no_bukti: string;
  keterangan: string;
};

type RowMutasiBaris = {
  jurnal_id: string;
  akun_kode: string;
  debit: number;
  kredit: number;
};

/**
 * Adapter DB untuk kartu hutang / mutasi bulanan pinjaman LPD (DB-16e).
 *
 * Hanya mengambil link `pinjaman_bayar` + baris jurnal yang ditautkan. Tidak
 * ada nominal atau saldo bulanan yang dibaca/ditulis ke tabel pembayaran;
 * seluruh perhitungan diserahkan ke `core/pinjamanMutasi.ts`.
 */
export function laporanMutasiPinjaman(
  db: Database.Database,
  pinjamanId: string,
  filter: FilterMutasiPinjaman = {},
): MutasiPinjamanHasil {
  const pinjaman = getPinjaman(db, teks(pinjamanId));
  if (!pinjaman) throw new Error(`Pinjaman ${teks(pinjamanId)} tidak ditemukan.`);

  const periode = periodeMutasiPinjaman(
    {
      ...(filter.periode ? { periode: filter.periode } : {}),
      ...(filter.mulai ? { mulai: filter.mulai } : {}),
      ...(filter.sampai ? { sampai: filter.sampai } : {}),
    },
    filter.sekarang ?? tanggalLokal(),
  );

  const pembayaranRows = db
    .prepare(
      `SELECT pb.id, pb.jurnal_id, pb.angsuran_id,
              pb.tanggal AS tanggal_bayar, pb.catatan,
              j.tanggal AS jurnal_tanggal, j.no_bukti, j.keterangan
         FROM pinjaman_bayar pb
         JOIN jurnal j ON j.id = pb.jurnal_id
        WHERE pb.pinjaman_id = ?
        ORDER BY j.tanggal, j.rowid, pb.id`,
    )
    .all(pinjaman.id) as RowMutasiBayar[];

  const barisRows = db
    .prepare(
      `SELECT b.jurnal_id, b.akun_kode, b.debit, b.kredit
         FROM pinjaman_bayar pb
         JOIN jurnal_baris b ON b.jurnal_id = pb.jurnal_id
        WHERE pb.pinjaman_id = ?
        ORDER BY b.jurnal_id, b.id`,
    )
    .all(pinjaman.id) as RowMutasiBaris[];

  // T-PJ17: jurnal balik menandai pasangan aslinya juga bukan pembayaran
  // aktif. Baris asli dan jurnal balik tetap ditampilkan (neto nol) agar
  // mutasi cocok dengan GL, tetapi `jumlah_pembayaran` hanya menghitung
  // catatan yang masih aktif.
  const pembatalan = new Map<string, Jurnal>();
  for (const r of pembayaranRows) {
    const batal = jurnalPembatalan(db, r.jurnal_id);
    if (batal) pembatalan.set(String(r.jurnal_id), batal);
  }

  const pembayaran: PembayaranMutasiPinjaman[] = pembayaranRows.map((r) => ({
    id: String(r.id),
    jurnal_id: String(r.jurnal_id),
    tanggal: String(r.jurnal_tanggal),
    tanggal_bayar: String(r.tanggal_bayar),
    angsuran_id:
      r.angsuran_id === null || r.angsuran_id === undefined
        ? null
        : angka(r.angsuran_id),
    catatan: String(r.catatan ?? ''),
    no_bukti: String(r.no_bukti ?? ''),
    keterangan: String(r.keterangan ?? ''),
    dibatalkan: pembatalan.has(String(r.jurnal_id)),
  }));

  const baris: BarisMutasiJurnal[] = barisRows.map((r) => ({
    jurnal_id: String(r.jurnal_id),
    akun_kode: String(r.akun_kode),
    debit: angka(r.debit),
    kredit: angka(r.kredit),
  }));

  // Pembatalan juga kejadian jurnal: tampilkan lawannya agar mutasi dan GL
  // cocok pada setiap periode, bukan menghapus kuitansi asli dari histori.
  for (const r of pembayaranRows) {
    const batal = pembatalan.get(String(r.jurnal_id));
    if (!batal) continue;
    pembayaran.push({
      id: `${r.id}:batal`, jurnal_id: batal.id, tanggal: batal.tanggal,
      tanggal_bayar: batal.tanggal, angsuran_id: r.angsuran_id,
      catatan: 'Pembatalan catatan pembayaran', no_bukti: batal.no_bukti,
      keterangan: batal.keterangan, dibatalkan: true,
    });
    for (const b of getJurnalDetail(db, batal.id)?.baris ?? [])
      baris.push({ jurnal_id: batal.id, akun_kode: b.akun_kode, debit: b.debit, kredit: b.kredit });
  }

  return hitungMutasiPinjaman({
    pinjaman: {
      id: pinjaman.id,
      kreditur: pinjaman.kreditur,
      akun_bunga: pinjaman.akun_bunga,
      sisa_pokok_awal: pinjaman.status === 'DIBATALKAN' ? 0 : pinjaman.sisa_pokok_awal,
      tanggal_mulai: pinjaman.tanggal_mulai,
      // T-PJ13: pinjaman tanpa jurnal pencairan adalah saldo awal tercatat
      // (BERJALAN), bukan arus kas pencairan pada periode laporan.
      sumber: pinjaman.jurnal_pencairan_id ? 'PENCAIRAN' : 'BERJALAN',
    },
    jadwal: (pinjaman.angsuran ?? []).map((a) => ({
      id: a.id,
      ke: a.ke,
      jatuh_tempo: a.jatuh_tempo,
      pokok: a.pokok,
      bunga: a.bunga,
      catatan: a.catatan,
    })),
    pembayaran,
    baris,
    akun: listAkun(db),
    periode,
  });
}

/** Alias pendek untuk pemanggil baru. */
export const mutasiPinjaman = laporanMutasiPinjaman;
export const getMutasiPinjaman = laporanMutasiPinjaman;

export function getPembayaranPinjaman(
  db: Database.Database,
  id: string,
): PinjamanBayar | null {
  const row = db
    .prepare(
      `SELECT pb.*, p.akun_bunga
         FROM pinjaman_bayar pb
         JOIN pinjaman p ON p.id = pb.pinjaman_id
        WHERE pb.id = ?`,
    )
    .get(teks(id)) as Row | undefined;
  return row ? barisPembayaran(db, row, String(row.akun_bunga)) : null;
}

/**
 * Status angsuran diturunkan dari akumulasi nominal aktif, bukan kolom tersimpan.
 * Pinjaman yang tidak ada mengembalikan daftar kosong.
 */
export function statusAngsuranPinjaman(
  db: Database.Database,
  pinjamanId: string,
): PinjamanAngsuran[] {
  return getPinjaman(db, pinjamanId)?.angsuran ?? [];
}

/**
 * Tautkan pembayaran ke pinjaman/angsuran. Hanya menyimpan link jurnal —
 * nominal pokok/bunga/denda dibaca dari jurnal saat laporan dibuka.
 *
 * Jurnal wajib sudah ada, seimbang, memuat debit 2050 (pokok) dan kredit kas.
 * Baris 2050 hanya boleh satu sisi (debit pokok); jurnal dua sisi ditolak
 * (T-B05). Satu jurnal hanya boleh ditautkan sekali; satu angsuran boleh dicicil.
 */
export function tautkanPembayaran(
  db: Database.Database,
  input: TautkanPembayaranInput,
  opsi: OpsiTautkanPembayaran = {},
): HasilPembayaranPinjaman {
  const data = (input ?? {}) as TautkanPembayaranInput;
  const pinjamanId = teks(data.pinjaman_id ?? data.pinjamanId);
  if (!pinjamanId) return gagalBayar('Pinjaman yang dibayar belum dipilih.');

  const pinjaman = getPinjaman(db, pinjamanId);
  if (!pinjaman) return gagalBayar(`Pinjaman ${pinjamanId} tidak ditemukan.`);

  const jurnalId = teks(data.jurnal_id ?? data.jurnalId);
  if (!jurnalId)
    return gagalBayar('Jurnal pembayaran belum dipilih/dibuat.');

  const cekJurnal = validasiJurnalPembayaran(db, jurnalId, pinjaman.akun_bunga);
  if (cekJurnal.error) return gagalBayar(cekJurnal.error);

  const angsuranMentah = data.angsuran_id ?? data.angsuranId;
  let angsuranId: number | null = null;
  if (angsuranMentah !== undefined && angsuranMentah !== null && teks(angsuranMentah) !== '') {
    const n = Number(angsuranMentah);
    if (!Number.isSafeInteger(n) || n <= 0)
      return gagalBayar('ID angsuran tidak valid.');
    const baris = db
      .prepare(
        'SELECT id FROM pinjaman_angsuran WHERE id = ? AND pinjaman_id = ?',
      )
      .get(n, pinjamanId) as { id: number } | undefined;
    if (!baris)
      return gagalBayar(
        `Angsuran ${n} tidak ditemukan pada pinjaman ${pinjamanId}.`,
      );
    angsuranId = n;
  }

  const jurnalTerpakai = db
    .prepare('SELECT id FROM pinjaman_bayar WHERE jurnal_id = ? LIMIT 1')
    .get(jurnalId) as { id: string } | undefined;
  if (jurnalTerpakai)
    return gagalBayar(
      `Jurnal ${jurnalId} sudah ditautkan ke pembayaran ${jurnalTerpakai.id}.`,
    );

  const detail = getJurnalDetail(db, jurnalId);
  // T-B06: debit BEBAN selain akun bunga pinjaman (dan bukan 5050 denda modul)
  // dihitung sebagai denda sehingga sisa bunga bisa tidak pernah nol dan
  // status angsuran tidak terpenuhi. Peringatan + konfirmasi operator wajib
  // sebelum ada tulisan; klasifikasi denda sendiri tidak diubah agar angka
  // laporan tetap.
  const bebanLain = daftarBebanLain(db, detail?.baris ?? [], pinjaman.akun_bunga);
  const konfirmasiDendaLain = opsi.konfirmasiDendaLain === true;
  const alasanDendaLain = teks(opsi.alasanDendaLain);
  if (bebanLain.length > 0) {
    if (!konfirmasiDendaLain)
      return { ...gagalBayar(pesanBebanLain(bebanLain)), perluKonfirmasi: true };
    if (alasanDendaLain.length < 5)
      return {
        ...gagalBayar(
          'Konfirmasi debit beban non-bunga wajib disertai alasan minimal 5 karakter.',
        ),
        perluKonfirmasi: true,
      };
  }
  // Tanggal pembayaran selalu mengikuti jurnal yang ditautkan. Pemanggil yang
  // mengirim tanggal berbeda ditolak agar laporan pinjaman tidak menyimpang
  // diam-diam dari jurnalnya.
  const tanggalJurnal = teks(detail?.jurnal.tanggal);
  const tanggalInput = teks(data.tanggal);
  if (tanggalInput && tanggalInput !== tanggalJurnal)
    return gagalBayar(
      `Tanggal pembayaran ${tanggalInput} berbeda dari tanggal jurnal ` +
        `${jurnalId} (${tanggalJurnal}). Gunakan tanggal jurnal atau perbaiki jurnalnya.`,
    );
  const tanggal = tanggalJurnal;
  if (!tanggalKalenderValid(tanggal))
    return gagalBayar('Tanggal pembayaran tidak valid (YYYY-MM-DD).');
  if (tanggal < pinjaman.tanggal_mulai)
    return gagalBayar(
      `Tanggal pembayaran ${tanggal} tidak boleh sebelum tanggal mulai ` +
        `pinjaman ${pinjaman.tanggal_mulai}.`,
    );

  const id = teks(data.id) || uid('pby');
  const pembayaran = {
    id,
    pinjaman_id: pinjamanId,
    angsuran_id: angsuranId,
    jurnal_id: jurnalId,
    tanggal,
    catatan: teks(data.catatan),
    created_at: teks(data.created_at) || new Date().toISOString(),
  };

  try {
    const simpan = db.transaction(() => {
      const terkini = getPinjaman(db, pinjamanId)!;
      const errors = validasiSisaPembayaran(
        terkini, terkini.angsuran?.find((a) => a.id === angsuranId), cekJurnal.rincian.pokok,
      );
      if (errors.length) throw new Error(errors.join(' '));
      const sudah = db
        .prepare('SELECT id FROM pinjaman_bayar WHERE id = ?')
        .get(id) as { id: string } | undefined;
      if (sudah) throw new Error(`Pembayaran ${id} sudah ada. Gunakan ID lain.`);

      db.prepare(
        `INSERT INTO pinjaman_bayar
           (id, pinjaman_id, angsuran_id, jurnal_id, tanggal, catatan, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        pembayaran.id,
        pembayaran.pinjaman_id,
        pembayaran.angsuran_id,
        pembayaran.jurnal_id,
        pembayaran.tanggal,
        pembayaran.catatan,
        pembayaran.created_at,
      );

      // Audit wajib satu kali dan satu transaksi dengan insert di atas; bila
      // audit gagal, tautan pembayaran ikut dibatalkan.
      catatAudit(db, {
        aksi: `PINJAMAN-BAYAR-LINK ${pinjamanId}`,
        alasan:
          `Menautkan jurnal pembayaran ${jurnalId} ke pinjaman ${pinjamanId}.` +
          (bebanLain.length > 0
            ? ` Debit beban non-bunga dikonfirmasi${alasanDendaLain ? `: ${alasanDendaLain}` : ''}.`
            : ''),
        baru: {
          pinjaman_id: pembayaran.pinjaman_id,
          angsuran_id: pembayaran.angsuran_id,
          jurnal_id: pembayaran.jurnal_id,
          tanggal: pembayaran.tanggal,
          pokok: cekJurnal.rincian.pokok,
          bunga: cekJurnal.rincian.bunga,
          denda: cekJurnal.rincian.denda,
          // T-B06: pembayaran memuat debit beban non-bunga yang dikonfirmasi.
          ...(bebanLain.length > 0
            ? {
                dendaLainDikonfirmasi: true,
                akunDendaLain: bebanLain,
                ...(alasanDendaLain ? { alasanDendaLain } : {}),
              }
            : {}),
        },
        ref_type: 'pinjaman_bayar',
        ref_id: pembayaran.id,
      });
    });
    simpan();
  } catch (e) {
    const pesan = e instanceof Error ? e.message : String(e);
    if (/UNIQUE constraint failed: pinjaman_bayar\.jurnal_id/i.test(pesan))
      return gagalBayar(`Jurnal ${jurnalId} sudah ditautkan ke pembayaran lain.`);
    // T-B10: tidak ada handler UNIQUE `angsuran_id` — DDL sengaja membolehkan
    // `angsuran_id` ganda untuk cicilan (lihat docstring di atas).
    return gagalBayar(`Pembayaran pinjaman gagal disimpan: ${pesan}`);
  }

  return {
    ...kosong,
    boleh: true,
    tersimpan: true,
    pembayaran: getPembayaranPinjaman(db, id) ?? {
      ...pembayaran,
      ...cekJurnal.rincian,
    },
  };
}

/** Rincian nominal satu pembayaran (dibaca ulang dari jurnal), null bila tidak ada. */
export function rincianPembayaranPinjaman(
  db: Database.Database,
  pembayaranId: string,
): RincianPembayaranPinjaman | null {
  const p = getPembayaranPinjaman(db, pembayaranId);
  if (!p) return null;
  return {
    pokok: p.pokok,
    bunga: p.bunga,
    denda: p.denda,
    kas_keluar: p.kas_keluar,
  };
}

class GagalBayarAngsuran extends Error {
  readonly errors: string[];
  readonly peringatan: string[];
  readonly perluKonfirmasi: boolean;

  constructor(
    errors: string[],
    peringatan: string[] = [],
    perluKonfirmasi = false,
  ) {
    super(errors.join(' ') || peringatan.join(' '));
    this.errors = errors;
    this.peringatan = peringatan;
    this.perluKonfirmasi = perluKonfirmasi;
  }
}

/**
 * DB-16d: bayar satu angsuran pinjaman LPD.
 *
 * Satu pembayaran = satu jurnal seimbang yang diposting lewat `postingJurnal`:
 * D 2050 pokok + D akun bunga + D 5050 denda / K kas total. Komponen boleh 0,
 * tetapi total wajib > 0. `pinjaman_bayar` hanya menyimpan link jurnal +
 * angsuran; tidak ada kolom nominal (DB-36).
 *
 * Pembayaran sebagian tidak memerlukan konfirmasi selisih. Bunga di atas
 * sisa jadwal wajib `konfirmasiSelisih` + `alasanSelisih` (≥5 karakter).
 * Jadwal tidak diubah; alasan ikut di keterangan jurnal dan audit.
 */
export function bayarAngsuranPinjaman(
  db: Database.Database,
  input: BayarAngsuranPinjamanInput,
  opsi: OpsiBayarAngsuranPinjaman = {},
): HasilBayarAngsuranPinjaman {
  const data = (input ?? {}) as BayarAngsuranPinjamanInput;
  const errors: string[] = [];

  const pinjamanId = teks(data.pinjaman_id ?? data.pinjamanId);
  const pinjaman = pinjamanId ? getPinjaman(db, pinjamanId) : null;
  if (!pinjamanId) errors.push('Pinjaman yang dibayar belum dipilih.');
  else if (!pinjaman) errors.push(`Pinjaman ${pinjamanId} tidak ditemukan.`);

  const angsuranMentah = data.angsuran_id ?? data.angsuranId;
  const angsuranId = Number(angsuranMentah);
  if (
    angsuranMentah === undefined ||
    angsuranMentah === null ||
    teks(angsuranMentah) === '' ||
    !Number.isSafeInteger(angsuranId) ||
    angsuranId <= 0
  )
    errors.push('Angsuran yang dibayar belum dipilih.');
  const angsuran = pinjaman?.angsuran?.find((a) => a.id === angsuranId);
  if (pinjaman && angsuranId > 0 && !angsuran)
    errors.push(
      `Angsuran ${angsuranId} tidak ditemukan pada pinjaman ${pinjamanId}.`,
    );

  const bacaKomponen = (
    nilai: unknown,
    fallback: number,
    label: string,
  ): number | null => {
    if (nilai === undefined || nilai === null || teks(nilai) === '')
      return fallback;
    if (typeof nilai !== 'number' || !Number.isSafeInteger(nilai) || nilai < 0) {
      errors.push(`${label} harus bilangan bulat ≥ 0 (satuan sen).`);
      return null;
    }
    return nilai;
  };
  const sisaPokok = angsuran?.sisa_pokok ?? angsuran?.pokok ?? 0;
  const sisaBunga = angsuran?.sisa_bunga ?? angsuran?.bunga ?? 0;
  const pokok = bacaKomponen(data.pokok, sisaPokok, 'Pokok pembayaran');
  const bunga = bacaKomponen(data.bunga, sisaBunga, 'Bunga pembayaran');
  const denda = bacaKomponen(data.denda, 0, 'Denda pembayaran');
  const total =
    pokok !== null && bunga !== null && denda !== null
      ? pokok + bunga + denda
      : 0;
  if (pokok !== null && bunga !== null && denda !== null && total <= 0)
    errors.push(
      'Total pembayaran (pokok + bunga + denda) harus lebih dari 0.',
    );

  const tanggal = teks(data.tanggal);
  if (!tanggalKalenderValid(tanggal))
    errors.push('Tanggal pembayaran tidak valid (YYYY-MM-DD).');
  if (pinjaman && tanggal < pinjaman.tanggal_mulai)
    errors.push('Tanggal pembayaran tidak boleh sebelum tanggal mulai pinjaman.');
  if (pinjaman && pokok !== null)
    errors.push(...validasiSisaPembayaran(pinjaman, angsuran, pokok));

  const akunKasKode = teks(data.akun_kas ?? data.akunKas);
  const akunKas = akunKasKode ? getAkun(db, akunKasKode) : null;
  if (
    !akunKas ||
    !akunKas.aktif ||
    akunKas.tipe !== 'AKTIVA' ||
    !akunKas.is_kas ||
    !akunBolehDiposting(akunKasKode, akunKas.aktif, { dikenal: true })
  )
    errors.push(
      'Akun kas/bank pembayaran wajib akun AKTIVA kas aktif (is_kas = 1).',
    );

  const akunBungaKode =
    pinjaman?.akun_bunga ?? AKUN_BUNGA_PINJAMAN_DEFAULT;
  const akunBunga = getAkun(db, akunBungaKode);
  if (
    !akunBunga ||
    !akunBunga.aktif ||
    akunBunga.tipe !== 'BEBAN' ||
    !akunBolehDiposting(akunBungaKode, akunBunga.aktif, { dikenal: true })
  )
    errors.push(
      `Akun bunga pinjaman ${akunBungaKode} wajib akun BEBAN yang aktif.`,
    );

  const akunHutang = getAkun(db, AKUN_HUTANG);
  if (
    !akunHutang ||
    !akunHutang.aktif ||
    akunHutang.tipe !== 'KEWAJIBAN' ||
    !akunBolehDiposting(AKUN_HUTANG, akunHutang.aktif, { dikenal: true })
  )
    errors.push(
      `Akun ${AKUN_HUTANG} HUTANG LAIN-LAIN wajib ada, aktif, dan bertipe KEWAJIBAN.`,
    );

  const akunDendaKode = AKUN_DENDA_PINJAMAN_DEFAULT;
  if ((denda ?? 0) > 0) {
    const akunDenda = getAkun(db, akunDendaKode);
    if (
      !akunDenda ||
      !akunDenda.aktif ||
      akunDenda.tipe !== 'BEBAN' ||
      !akunBolehDiposting(akunDendaKode, akunDenda.aktif, { dikenal: true })
    )
      errors.push(
        `Akun denda ${akunDendaKode} BIAYA LAIN-LAIN wajib akun BEBAN yang aktif.`,
      );
  }

  const konfirmasiSelisih =
    opsi.konfirmasiSelisih === true || data.konfirmasiSelisih === true;
  const alasanSelisih = teks(opsi.alasanSelisih ?? data.alasanSelisih);
  const alasanPeringatan = teks(opsi.alasanPeringatan);
  const konfirmasiDendaLain =
    opsi.konfirmasiDendaLain === true || data.konfirmasiDendaLain === true;
  const alasanDendaLain = teks(opsi.alasanDendaLain ?? data.alasanDendaLain);
  // Kunci periode longgar: alasan eksplisit menang, lalu alasan selisih, lalu
  // alasan konfirmasi peringatan. Tanpa ini pembayaran bertanggal periode
  // terkunci selalu ditolak karena tidak ada kanal alasan yang sampai ke jurnal.
  const alasanJurnal =
    teks(data.alasan) || alasanSelisih || alasanPeringatan;
  const selisih = {
    pokok: (pokok ?? 0) - sisaPokok,
    bunga: (bunga ?? 0) - sisaBunga,
  };
  if (errors.length > 0) return { ...gagalBayar(errors), selisih };

  // Cicilan sebagian adalah alur biasa. Bunga di atas sisa jadwal perlu alasan.
  const berbedaJadwal = angsuran !== undefined && selisih.bunga > 0;
  if (berbedaJadwal) {
    const rincianSelisih =
      `Pokok ${formatRp(pokok ?? 0)} vs sisa jadwal ${formatRp(sisaPokok)}; ` +
      `bunga ${formatRp(bunga ?? 0)} vs sisa jadwal ${formatRp(sisaBunga)}.`;
    if (!konfirmasiSelisih)
      return {
        ...gagalBayar(
          `${rincianSelisih} Nominal berbeda dari jadwal. Konfirmasi selisih ` +
            'dan isi alasan; jadwal tidak akan diubah.',
        ),
        perluKonfirmasi: true,
        selisih,
      };
    if (alasanSelisih.length < 5)
      return {
        ...gagalBayar(
          'Konfirmasi selisih wajib disertai alasan minimal 5 karakter. ' +
            'Jadwal tidak akan diubah.',
        ),
        perluKonfirmasi: true,
        selisih,
      };
  }

  // Validasi di atas menjamin pinjaman, angsuran, dan komponen ada.
  const p = pinjaman as Pinjaman;
  const a = angsuran as PinjamanAngsuran;
  const nilaiPokok = pokok as number;
  const nilaiBunga = bunga as number;
  const nilaiDenda = denda as number;
  const totalBayar = nilaiPokok + nilaiBunga + nilaiDenda;

  const baris: JurnalBarisInput[] = [];
  if (nilaiPokok > 0)
    baris.push({ akun_kode: AKUN_HUTANG, debit: nilaiPokok, kredit: 0 });
  if (nilaiBunga > 0)
    baris.push({ akun_kode: akunBungaKode, debit: nilaiBunga, kredit: 0 });
  if (nilaiDenda > 0)
    baris.push({ akun_kode: akunDendaKode, debit: nilaiDenda, kredit: 0 });
  baris.push({
    akun_kode: akunKasKode,
    debit: 0,
    kredit: totalBayar,
  });

  // T-B06: baris yang dibangun sendiri selalu memakai akun bunga pinjaman dan
  // 5050, sehingga peringatan ini tidak pernah muncul pada alur normal; tetap
  // dipasang sebagai jaring pengaman bila komposisi baris berubah. Konfirmasi
  // diperiksa sebelum transaksi sehingga tidak ada tulisan saat menunggu.
  const bebanLain = daftarBebanLain(db, baris, akunBungaKode);
  if (bebanLain.length > 0) {
    if (!konfirmasiDendaLain)
      return {
        ...gagalBayar(pesanBebanLain(bebanLain)),
        perluKonfirmasi: true,
        selisih,
      };
    if (alasanDendaLain.length < 5)
      return {
        ...gagalBayar(
          'Konfirmasi debit beban non-bunga wajib disertai alasan minimal 5 karakter.',
        ),
        perluKonfirmasi: true,
        selisih,
      };
  }

  const id = teks(data.id) || uid('pby');
  const jurnalId = teks(data.jurnal_id ?? data.jurnalId) || uid('j-bayar-pinjaman');
  const catatan = teks(data.catatan);
  const noBukti = teks(data.noBukti);

  const bagianKeterangan = [
    catatan,
    alasanSelisih ? `alasan selisih: ${alasanSelisih}` : '',
    bebanLain.length > 0 && alasanDendaLain
      ? `debit beban non-bunga dikonfirmasi: ${alasanDendaLain}`
      : '',
  ].filter(Boolean);
  const keterangan =
    `Pembayaran angsuran ke-${a.ke} pinjaman LPD ${p.kreditur}` +
    (bagianKeterangan.length > 0 ? ` — ${bagianKeterangan.join('; ')}` : '');

  const inputJurnal: JurnalInput = {
    header: {
      id: jurnalId,
      tanggal,
      keterangan,
      jenis: 'HUTANG',
      ...(noBukti ? { no_bukti: noBukti } : {}),
    },
    baris,
    ...(alasanJurnal ? { alasan: alasanJurnal } : {}),
    // Bunga/denda saja (pokok 0) tetap jurnal HUTANG tanpa baris 2050.
    ...(nilaiPokok === 0
      ? { konteks: 'PINJAMAN_BAYAR' as const }
      : {}),
  };

  const created_at = teks(data.created_at) || new Date().toISOString();

  try {
    const simpan = db.transaction((): HasilBayarAngsuranPinjaman => {
      // Cek ulang sisa di transaksi yang sama dengan penulisan pembayaran.
      const terkini = getPinjaman(db, p.id)!;
      const errorsSisa = validasiSisaPembayaran(
        terkini, terkini.angsuran?.find((it) => it.id === a.id), nilaiPokok,
      );
      if (errorsSisa.length) throw new GagalBayarAngsuran(errorsSisa);
      const jurnalTerpakai = db
        .prepare('SELECT id FROM pinjaman_bayar WHERE jurnal_id = ? LIMIT 1')
        .get(jurnalId) as { id: string } | undefined;
      if (jurnalTerpakai)
        throw new GagalBayarAngsuran([
          `Jurnal ${jurnalId} sudah ditautkan ke pembayaran ${jurnalTerpakai.id}.`,
        ]);

      const posting = postingJurnal(db, inputJurnal, {
        konfirmasiPeringatan: opsi.konfirmasiPeringatan === true,
        alasanPeringatan,
        wajibAlasanPeringatan: true,
        wajibSaldoAwal: opsi.wajibSaldoAwal === true,
        konfirmasiTanpaSaldoAwal: opsi.konfirmasiTanpaSaldoAwal === true,
        sekarang: opsi.sekarang,
      });
      if (!posting.tersimpan || !posting.jurnal)
        throw new GagalBayarAngsuran(
          posting.errors.length > 0 ? posting.errors : posting.peringatan,
          posting.peringatan,
          posting.perluKonfirmasi,
        );

      db.prepare(
        `INSERT INTO pinjaman_bayar
           (id, pinjaman_id, angsuran_id, jurnal_id, tanggal, catatan, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        p.id,
        a.id,
        jurnalId,
        tanggal,
        catatan,
        created_at,
      );

      catatAudit(db, {
        aksi: `PINJAMAN-BAYAR ${p.id}`,
        alasan:
          `Pembayaran angsuran ke-${a.ke} pinjaman LPD ${p.kreditur}` +
          (alasanSelisih ? `; alasan selisih: ${alasanSelisih}` : '') +
          (bebanLain.length > 0
            ? `; debit beban non-bunga dikonfirmasi${alasanDendaLain ? `: ${alasanDendaLain}` : ''}`
            : ''),
        baru: {
          pinjaman_id: p.id,
          angsuran_id: a.id,
          pembayaran_id: id,
          jurnal: posting.jurnal,
          pokok: nilaiPokok,
          bunga: nilaiBunga,
          denda: nilaiDenda,
          total: totalBayar,
          ...(alasanSelisih ? { alasanSelisih } : {}),
          // T-B06: pembayaran memuat debit beban non-bunga yang dikonfirmasi.
          ...(bebanLain.length > 0
            ? {
                dendaLainDikonfirmasi: true,
                akunDendaLain: bebanLain,
                ...(alasanDendaLain ? { alasanDendaLain } : {}),
              }
            : {}),
        },
        ref_type: 'pinjaman',
        ref_id: p.id,
      });

      return {
        ...kosong,
        boleh: true,
        tersimpan: true,
        pembayaran: getPembayaranPinjaman(db, id) ?? undefined,
        jurnal: posting.jurnal,
        rincian: rincianPembayaranDariJurnal(db, jurnalId, akunBungaKode),
        selisih,
      };
    });
    return simpan();
  } catch (e) {
    if (e instanceof GagalBayarAngsuran) {
      const pesan = e.errors.length > 0 ? e.errors : e.peringatan;
      return {
        ...gagalBayar(pesan),
        peringatan: e.peringatan,
        perluKonfirmasi: e.perluKonfirmasi,
        selisih,
      };
    }
    const pesan = e instanceof Error ? e.message : String(e);
    if (/UNIQUE constraint failed: pinjaman_bayar\.jurnal_id/i.test(pesan))
      return {
        ...gagalBayar(`Jurnal ${jurnalId} sudah ditautkan ke pembayaran lain.`),
        selisih,
      };
    // T-B10: tidak ada handler UNIQUE `angsuran_id` — DDL sengaja membolehkan
    // `angsuran_id` ganda untuk cicilan (cicilan sebagian adalah alur biasa).
    return {
      ...gagalBayar(`Pembayaran pinjaman gagal disimpan: ${pesan}`),
      selisih,
    };
  }
}

export type BatalCatatanPinjamanInput = { id: string; alasan: string };
export type OpsiBatalCatatanPinjaman = {
  konfirmasiPeringatan?: boolean;
  alasanPeringatan?: string;
};

/**
 * Koreksi catatan salah: reversal pada tanggal asli, tanpa menghapus kuitansi.
 * Status dan saldo langsung mengikuti jurnal; input pengganti melalui form biasa.
 */
function batalkanCatatanPinjaman(
  db: Database.Database,
  jenis: 'bayar' | 'pencairan',
  input: BatalCatatanPinjamanInput,
  opsi: OpsiBatalCatatanPinjaman,
): HasilPinjaman & { pembayaran?: PinjamanBayar; jurnal?: Jurnal } {
  try {
    return db.transaction(() => {
      const id = teks(input?.id);
      const alasan = teks(input?.alasan);
      if (!id || alasan.length < 5)
        return gagal('Pilih catatan dan isi alasan pembatalan minimal 5 karakter.');
      const pembayaran = jenis === 'bayar' ? getPembayaranPinjaman(db, id) : null;
      const pinjaman = getPinjaman(db, pembayaran?.pinjaman_id ?? id);
      if (!pinjaman || (jenis === 'bayar' && !pembayaran))
        return gagal('Catatan pinjaman tidak ditemukan.');
      const jurnalId = pembayaran?.jurnal_id ?? pinjaman.jurnal_pencairan_id;
      if (!jurnalId)
        return gagal('Pinjaman berjalan berasal dari saldo awal. Koreksi saldo awal bersama akuntan pendamping.');
      if (jurnalPembatalan(db, jurnalId)) return gagal('Catatan ini sudah dibatalkan.');
      if (jenis === 'pencairan' && daftarPembayaran(db, pinjaman.id).some((p) => !p.dibatalkan))
        return gagal('Batalkan catatan pembayaran yang masih aktif sebelum membatalkan pencairan.');
      // T-B04: satu pintu jurnal balik tertaut — helper menyusun rencana
      // REVERSAL (grup & `reversal_of` dari jurnal asli, default tanggal
      // jurnal asli), mengirim `mode: 'REVERSAL'` sehingga sumber insert
      // `REVERSAL`, dan menulis audit otomatis posting layer di transaksi ini.
      const posting = postingReversalTertaut(db, jurnalId, alasan, {
        id: uid('j-batal-pinjaman'),
        konfirmasiPeringatan: opsi.konfirmasiPeringatan,
        alasanPeringatan: opsi.alasanPeringatan,
      });
      if (!posting.tersimpan || !posting.jurnal) return { ...posting };
      catatAudit(db, {
        aksi: `${jenis === 'bayar' ? 'PINJAMAN-BAYAR-BATAL' : 'PINJAMAN-BATAL'} ${pinjaman.id}`,
        alasan,
        lama: { pinjaman, pembayaran },
        baru: { jurnal: posting.jurnal, pembayaran_id: pembayaran?.id ?? null },
        ref_type: 'pinjaman',
        ref_id: pinjaman.id,
      });
      return {
        ...posting,
        pinjaman: getPinjaman(db, pinjaman.id)!,
        ...(pembayaran ? { pembayaran: getPembayaranPinjaman(db, pembayaran.id)! } : {}),
      };
    })();
  } catch (e) {
    return gagal(`Pembatalan gagal disimpan: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function batalkanPembayaranPinjaman(
  db: Database.Database, input: BatalCatatanPinjamanInput, opsi: OpsiBatalCatatanPinjaman = {},
): HasilPembayaranPinjaman & { jurnal?: Jurnal } {
  return batalkanCatatanPinjaman(db, 'bayar', input, opsi);
}

export function batalkanPinjaman(
  db: Database.Database, input: BatalCatatanPinjamanInput, opsi: OpsiBatalCatatanPinjaman = {},
): HasilPinjaman & { jurnal?: Jurnal } {
  return batalkanCatatanPinjaman(db, 'pencairan', input, opsi);
}

export type JadwalKoreksiPinjamanInput = {
  ke: number;
  jatuh_tempo?: string;
  /** Alias camelCase untuk pemanggil UI/test. */
  jatuhTempo?: string;
  pokok: number;
  bunga: number;
  catatan?: string;
};

/** T-PJ08 — koreksi rencana jadwal sisa setelah ada pembayaran. */
export type KoreksiJadwalSisaPinjamanInput = {
  id: string;
  /** Alasan operator; minimal 5 karakter agar koreksi dapat diaudit. */
  alasan: string;
  /** T-PJ15: override bila baris yang diganti berada di tahun tertutup. */
  konfirmasiPeriodeTertutup?: boolean;
  alasanPeriodeTertutup?: string;
  /** Baris pengganti untuk seluruh baris yang belum menerima pembayaran. */
  jadwal: JadwalKoreksiPinjamanInput[];
};

export type HasilKoreksiJadwalSisaPinjaman = HasilPinjaman & {
  pinjaman?: Pinjaman;
};

/** Baris jadwal pengganti yang sudah dinormalisasi (internal). */
type BarisJadwalPengganti = {
  ke: number;
  jatuh_tempo: string;
  pokok: number;
  bunga: number;
  catatan: string;
};

/**
 * T-PJ08/T-PJ11 — validasi + builder baris jadwal pengganti.
 *
 * Dipakai bersama oleh `koreksiJadwalSisaPinjaman` dan
 * `koreksiHeaderPinjamanBerjalan` agar aturan jadwal tidak diduplikasi dan
 * perilaku T-PJ08 tetap identik:
 * - nomor `ke` naik melewati nomor baris terkunci terakhir;
 * - tanggal pertama ≥ hari ini dan ≥ jatuh tempo baris terkunci terakhir;
 * - tanggal tidak mundur antarbaris;
 * - pokok/bunga bulat ≥ 0 dan tidak boleh sama-sama 0;
 * - total pokok seluruh baris pengganti tepat `sisa`.
 *
 * `sisa` adalah total pokok yang wajib dibagi ke baris pengganti (boleh 0
 * untuk baris bunga saja pada T-PJ11). Fungsi tidak menyentuh DB.
 */
function bangunJadwalPenggantiKoreksi(input: {
  jadwalMentah: unknown;
  sisa: number;
  terkunci: readonly PinjamanAngsuran[];
}): { errors: string[]; jadwal: BarisJadwalPengganti[] } {
  const jadwal: BarisJadwalPengganti[] = [];
  const errors: string[] = [];
  if (!Array.isArray(input.jadwalMentah) || input.jadwalMentah.length === 0) {
    errors.push('Jadwal koreksi wajib berisi minimal satu baris.');
    return { errors, jadwal };
  }

  const keTerkunciTerakhir = input.terkunci.reduce(
    (maks, a) => Math.max(maks, a.ke),
    0,
  );
  const hariIni = tanggalLokal();
  const jatuhTempoTerkunciTerakhir = input.terkunci.reduce(
    (maks, a) => (a.jatuh_tempo > maks ? a.jatuh_tempo : maks),
    '',
  );
  let keSebelumnya = keTerkunciTerakhir;
  let tanggalSebelumnya = '';
  for (let i = 0; i < input.jadwalMentah.length; i += 1) {
    const it = (input.jadwalMentah[i] ?? {}) as JadwalKoreksiPinjamanInput;
    const label = `Jadwal koreksi baris ${i + 1}`;
    const ke = it.ke;
    if (!isInt(ke) || ke <= 0) {
      errors.push(`${label}: nomor ke harus bilangan bulat lebih dari 0.`);
    } else if (ke <= keSebelumnya) {
      errors.push(
        `${label}: nomor ke harus naik dan tidak boleh ganda ` +
          `(${ke} setelah ${keSebelumnya}).`,
      );
    } else {
      keSebelumnya = ke;
    }

    const jatuhTempo = teks(it.jatuh_tempo ?? it.jatuhTempo);
    if (!tanggalKalenderValid(jatuhTempo)) {
      errors.push(`${label}: tanggal jatuh tempo tidak valid (YYYY-MM-DD).`);
    } else {
      if (i === 0) {
        if (jatuhTempo < hariIni)
          errors.push(
            `${label}: tanggal jatuh tempo ${jatuhTempo} tidak boleh sebelum hari ini (${hariIni}).`,
          );
        if (
          jatuhTempoTerkunciTerakhir &&
          jatuhTempo < jatuhTempoTerkunciTerakhir
        )
          errors.push(
            `${label}: tanggal jatuh tempo ${jatuhTempo} tidak boleh sebelum ` +
              `jatuh tempo terakhir baris terkunci (${jatuhTempoTerkunciTerakhir}).`,
          );
      }
      if (tanggalSebelumnya && jatuhTempo < tanggalSebelumnya) {
        errors.push(
          `${label}: tanggal jatuh tempo tidak boleh mundur dari baris sebelumnya (${tanggalSebelumnya}).`,
        );
      } else {
        tanggalSebelumnya = jatuhTempo;
      }
    }

    if (!isInt(it.pokok) || it.pokok < 0)
      errors.push(`${label}: pokok harus bilangan bulat ≥ 0 (satuan sen).`);
    if (!isInt(it.bunga) || it.bunga < 0)
      errors.push(`${label}: bunga harus bilangan bulat ≥ 0 (satuan sen).`);
    if (
      isInt(it.pokok) &&
      isInt(it.bunga) &&
      it.pokok === 0 &&
      it.bunga === 0
    )
      errors.push(
        `${label}: pokok dan bunga tidak boleh sama-sama 0; baris tanpa kewajiban bukan angsuran.`,
      );

    jadwal.push({
      ke: Number(ke),
      jatuh_tempo: jatuhTempo,
      pokok: Number(it.pokok),
      bunga: Number(it.bunga),
      catatan: teks(it.catatan),
    });
  }

  if (
    jadwal.every((r) => isInt(r.pokok)) &&
    jadwal.reduce((s, r) => s + r.pokok, 0) !== input.sisa
  ) {
    const total = jadwal.reduce((s, r) => s + r.pokok, 0);
    errors.push(
      `Total pokok jadwal koreksi (${formatRp(total)}) harus sama dengan ` +
        `sisa pokok setelah baris terkunci (${formatRp(input.sisa)}).`,
    );
  }

  return { errors, jadwal };
}

/**
 * T-PJ08 — koreksi **rencana** jadwal sisa pinjaman yang sudah menerima
 * pembayaran.
 *
 * Hanya baris `pinjaman_angsuran` yang belum punya `pinjaman_bayar` sama sekali
 * (termasuk yang dibatalkan) yang boleh dihapus/diganti. Baris yang sudah
 * tersentuh pembayaran bersifat terkunci karena FK `pinjaman_bayar.angsuran_id`
 * tidak memakai cascade; sisa pokoknya tetap dihitung.
 *
 * Yang berubah hanya rencana: `pinjaman_angsuran` diganti dan
 * `pinjaman.tenor_bulan` disamakan dengan jumlah baris total. Jurnal,
 * `pinjaman_bayar`, akun 2050, Saldo Awal, `pokok_awal`, dan `sisa_pokok_awal`
 * tidak disentuh sehingga outstanding tetap. Total pokok seluruh baris setelah
 * koreksi selalu sama dengan `sisa_pokok_awal`.
 */
export function koreksiJadwalSisaPinjaman(
  db: Database.Database,
  input: KoreksiJadwalSisaPinjamanInput,
): HasilKoreksiJadwalSisaPinjaman {
  try {
    return db.transaction((): HasilKoreksiJadwalSisaPinjaman => {
      const data = (input ?? {}) as KoreksiJadwalSisaPinjamanInput;
      const id = teks(data.id);
      const alasan = teks(data.alasan);
      if (!id) return gagal('ID pinjaman wajib diisi.');
      if (alasan.length < 5)
        return gagal('Alasan koreksi wajib diisi minimal 5 karakter.');

      const pinjaman = getPinjaman(db, id);
      if (!pinjaman) return gagal('Pinjaman tidak ditemukan.');
      if (pinjaman.status === 'DIBATALKAN')
        return gagal('Pinjaman sudah dibatalkan; jadwal sisa tidak dapat dikoreksi.');

      const outstanding = pinjaman.outstanding ?? 0;
      if (outstanding <= 0)
        return gagal(
          'Sisa pokok pinjaman sudah 0 (lunas); tidak ada rencana sisa yang dapat dikoreksi.',
        );

      const pembayaran = daftarPembayaran(db, id);
      // Pembayaran tanpa jadwal membuat alokasi rencana sisa ambigu: pokoknya
      // sudah mengurangi outstanding tetapi tidak bisa dipetakan ke baris.
      if (pembayaran.some((p) => !p.dibatalkan && p.angsuran_id === null))
        return gagal(
          'Ada pembayaran aktif tanpa angsuran (angsuran_id kosong). Tautkan ' +
            'pembayaran itu ke baris jadwal atau benahi catatannya lebih dulu ' +
            'agar alokasi sisa jadwal tidak ambigu.',
        );

      const angsuran = pinjaman.angsuran ?? [];
      const idTerkunci = new Set(
        pembayaran
          .map((p) => p.angsuran_id)
          .filter((n): n is number => n !== null),
      );
      const terkunci = angsuran.filter((a) => idTerkunci.has(a.id));
      const dapatDiganti = angsuran.filter((a) => !idTerkunci.has(a.id));

      if (dapatDiganti.length === 0) {
        if (terkunci.length > 0)
          return gagal(
            'Seluruh baris jadwal sudah pernah menerima pembayaran sehingga terkunci. ' +
              'Koreksi rencana sisa tidak dapat dilakukan dari aplikasi; hubungi ' +
              'akuntan pendamping untuk pembetulan lebih lanjut.',
          );
        return gagal('Pinjaman tidak memiliki baris jadwal yang dapat diganti.');
      }

      // T-PJ15: tanggal acuan adalah baris yang DIGANTI, bukan baris terkunci.
      // Bila salah satunya berada di tahun tertutup, default-tolak sampai
      // operator memberi konfirmasi eksplisit + alasan.
      const periode = periksaPeriodeSubledger(
        db,
        dapatDiganti.map((a) => a.jatuh_tempo),
        {
          konfirmasiPeriodeTertutup: data.konfirmasiPeriodeTertutup,
          alasanPeriodeTertutup: data.alasanPeriodeTertutup,
        },
      );
      if (!periode.boleh)
        return {
          ...gagal(periode.pesan ?? 'Periode tertutup membutuhkan konfirmasi.'),
          perluKonfirmasi: periode.perluKonfirmasi,
        };

      const keTerkunciTerakhir = terkunci.reduce(
        (maks, a) => Math.max(maks, a.ke),
        0,
      );
      const penghalang = dapatDiganti.filter((a) => a.ke < keTerkunciTerakhir);
      if (penghalang.length > 0)
        return gagal(
          `Baris jadwal ke-${penghalang.map((a) => a.ke).join(', ')} belum menerima ` +
            `pembayaran tetapi berada sebelum baris terkunci terakhir (ke-${keTerkunciTerakhir}). ` +
            'Koreksi hanya boleh mengganti baris di akhir jadwal; benahi catatan ' +
            'pembayaran lebih dulu.',
        );

      // Sisa pokok baris terkunci tetap menjadi bagian rencana; hanya sisa
      // setelah baris terkunci yang boleh dibagi ulang ke baris baru.
      const sisa = outstanding - terkunci.reduce((s, a) => s + (a.sisa_pokok ?? 0), 0);
      if (sisa <= 0)
        return gagal(
          'Sisa pokok setelah baris terkunci sudah 0; tidak ada rencana yang dapat dikoreksi.',
        );

      const hasilJadwal = bangunJadwalPenggantiKoreksi({
        jadwalMentah: data.jadwal,
        sisa,
        terkunci,
      });
      if (hasilJadwal.errors.length > 0) return gagal(hasilJadwal.errors);
      const jadwal = hasilJadwal.jadwal;

      const lama = {
        tenor_bulan: pinjaman.tenor_bulan,
        angsuran: angsuran.map((a) => ({
          id: a.id,
          ke: a.ke,
          jatuh_tempo: a.jatuh_tempo,
          pokok: a.pokok,
          bunga: a.bunga,
          catatan: a.catatan,
          status: a.status,
          sisa_pokok: a.sisa_pokok ?? 0,
        })),
      };
      const tenorBaru = terkunci.length + jadwal.length;

      const hapus = db.prepare(
        'DELETE FROM pinjaman_angsuran WHERE pinjaman_id = ? AND id = ?',
      );
      for (const a of dapatDiganti) hapus.run(id, a.id);

      const ins = db.prepare(
        `INSERT INTO pinjaman_angsuran
           (pinjaman_id, ke, jatuh_tempo, pokok, bunga, catatan)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const r of jadwal)
        ins.run(id, r.ke, r.jatuh_tempo, r.pokok, r.bunga, r.catatan);

      db.prepare('UPDATE pinjaman SET tenor_bulan = ? WHERE id = ?').run(
        tenorBaru,
        id,
      );

      const sesudah = getPinjaman(db, id);
      if (!sesudah) throw new Error('Pinjaman hilang setelah koreksi jadwal.');

      catatAudit(db, {
        aksi: `PINJAMAN-JADWAL-KOREKSI ${id}`,
        alasan,
        lama,
        baru: {
          tenor_bulan: tenorBaru,
          angsuran: sesudah.angsuran ?? [],
          outstanding: sesudah.outstanding ?? 0,
        },
        ref_type: 'pinjaman',
        ref_id: id,
      });
      if (periode.terkunci && periode.boleh && periode.tahun !== null) {
        catatAuditPeriodeTertutup(db, {
          id,
          aksi: 'KOREKSI-JADWAL-SISA',
          tahun: periode.tahun,
          tanggalAcuan: periode.tanggalAcuan ?? '',
          tanggalMulai: pinjaman.tanggal_mulai,
          lama,
          baru: {
            tenor_bulan: tenorBaru,
            angsuran: sesudah.angsuran ?? [],
            outstanding: sesudah.outstanding ?? 0,
          },
          alasan: teks(data.alasanPeriodeTertutup),
        });
      }

      return { ...kosong, boleh: true, tersimpan: true, pinjaman: sesudah };
    })();
  } catch (e) {
    return gagal(
      `Koreksi jadwal pinjaman gagal disimpan: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
}

// ---------------------------------------------------------------------------
// T-PJ11 — koreksi header pinjaman BERJALAN setelah ada pembayaran
// ---------------------------------------------------------------------------

/** Ringkasan satu baris jadwal untuk modal/info koreksi header. */
export type RingkasBarisKoreksiHeaderPinjaman = {
  id: number;
  ke: number;
  jatuh_tempo: string;
  pokok: number;
  bunga: number;
  sisa_pokok: number;
  sisa_bunga: number;
};

/**
 * Angka baca-saja untuk modal "Koreksi header" (T-PJ11). Tidak menulis apa pun.
 * `total_pokok_terkunci` memakai pokok penuh baris terkunci (bukan sisa pokok)
 * karena baris terkunci tidak berubah dan tetap menjadi bagian jadwal.
 */
export type InfoKoreksiHeaderPinjaman = {
  id: string;
  kreditur: string;
  catatan: string;
  /** T-PJ14: akun bunga saat ini; UI menawarkan pengganti tanpa 5050. */
  akun_bunga: string;
  pokok_awal: number;
  sisa_pokok_awal: number;
  outstanding: number;
  total_pokok_dibayar_aktif: number;
  total_pokok_jadwal: number;
  jumlah_baris: number;
  total_pokok_terkunci: number;
  total_sisa_pokok_terkunci: number;
  total_pokok_dapat_diganti: number;
  jumlah_baris_terkunci: number;
  jumlah_baris_dapat_diganti: number;
  ada_pembayaran_aktif: boolean;
  pembayaran_aktif_tanpa_angsuran: boolean;
  terkunci: RingkasBarisKoreksiHeaderPinjaman[];
  dapat_diganti: RingkasBarisKoreksiHeaderPinjaman[];
  gl_2050: number;
  outstanding_pinjaman: number;
  selisih: number;
  saldo_awal_2050: number;
  perluKoreksi2050: boolean;
};

/**
 * T-PJ11 — baca angka header, jadwal, dan 2050 sebelum operator mengoreksi.
 * Tidak mengubah data; `null` bila pinjaman tidak ditemukan.
 */
export function infoKoreksiHeaderPinjaman(
  db: Database.Database,
  id: string,
): InfoKoreksiHeaderPinjaman | null {
  const pinjaman = getPinjaman(db, teks(id));
  if (!pinjaman) return null;

  const pembayaran = daftarPembayaran(db, pinjaman.id);
  const aktif = pembayaran.filter((p) => !p.dibatalkan);
  const idTerkunci = new Set(
    pembayaran
      .map((p) => p.angsuran_id)
      .filter((n): n is number => n !== null),
  );
  const angsuran = pinjaman.angsuran ?? [];
  const terkunci = angsuran.filter((a) => idTerkunci.has(a.id));
  const dapatDiganti = angsuran.filter((a) => !idTerkunci.has(a.id));
  const gl = rekonsiliasiGl2050(db);
  const ringkas = (a: PinjamanAngsuran): RingkasBarisKoreksiHeaderPinjaman => ({
    id: a.id,
    ke: a.ke,
    jatuh_tempo: a.jatuh_tempo,
    pokok: a.pokok,
    bunga: a.bunga,
    sisa_pokok: a.sisa_pokok ?? 0,
    sisa_bunga: a.sisa_bunga ?? 0,
  });

  return {
    id: pinjaman.id,
    kreditur: pinjaman.kreditur,
    catatan: pinjaman.catatan,
    akun_bunga: pinjaman.akun_bunga,
    pokok_awal: pinjaman.pokok_awal,
    sisa_pokok_awal: pinjaman.sisa_pokok_awal,
    outstanding: pinjaman.outstanding ?? 0,
    total_pokok_dibayar_aktif: aktif.reduce((s, p) => s + p.pokok, 0),
    total_pokok_jadwal: angsuran.reduce((s, a) => s + a.pokok, 0),
    jumlah_baris: angsuran.length,
    total_pokok_terkunci: terkunci.reduce((s, a) => s + a.pokok, 0),
    total_sisa_pokok_terkunci: terkunci.reduce(
      (s, a) => s + (a.sisa_pokok ?? 0),
      0,
    ),
    total_pokok_dapat_diganti: dapatDiganti.reduce((s, a) => s + a.pokok, 0),
    jumlah_baris_terkunci: terkunci.length,
    jumlah_baris_dapat_diganti: dapatDiganti.length,
    ada_pembayaran_aktif: aktif.length > 0,
    pembayaran_aktif_tanpa_angsuran: aktif.some((p) => p.angsuran_id === null),
    terkunci: terkunci.map(ringkas),
    dapat_diganti: dapatDiganti.map(ringkas),
    gl_2050: gl.gl_2050,
    outstanding_pinjaman: gl.outstanding_pinjaman,
    selisih: gl.selisih,
    saldo_awal_2050: saldoAwal2050(db),
    perluKoreksi2050: gl.selisih !== 0,
  };
}

export type KoreksiHeaderPinjamanBerjalanInput = {
  id: string;
  /** Alasan operator; minimal 5 karakter agar koreksi dapat diaudit. */
  alasan: string;
  /** `sisa_pokok_awal` baru (sen). `pokok_awal` dan `tanggal_mulai` tetap. */
  sisaPokokBaru: number;
  /** Opsional; bila diisi harus tidak kosong. */
  kreditur?: string;
  /** Opsional; boleh dikosongkan untuk menghapus catatan. */
  catatan?: string;
  /**
   * T-PJ14: akun bunga pengganti untuk data lama (mis. 5050). Harus BEBAN
   * aktif selain 5050. Pembayaran lama tetap memakai akun lama; tidak ada
   * jurnal reklasifikasi otomatis.
   */
  akunBunga?: string;
  /** Alias snake_case untuk pemanggil lama. */
  akun_bunga?: string;
  /**
   * Baris pengganti untuk seluruh baris yang belum terkunci. Bila tidak
   * dikirim, total pokok jadwal saat ini wajib sudah sama dengan sisa baru.
   */
  jadwal?: JadwalKoreksiPinjamanInput[];
  /** T-PJ15: override bila tanggal acuan berada di tahun tertutup. */
  konfirmasiPeriodeTertutup?: boolean;
  alasanPeriodeTertutup?: string;
  /**
   * Konfirmasi eksplisit bila baris pengganti hanya bunga (pokok 0) karena
   * `sisa_baru` hanya menutup baris terkunci. Juga dipakai UI sebagai
   * konfirmasi ulang saat ada pembayaran aktif.
   */
  konfirmasiUbahHeader?: boolean;
};

/** Ringkasan hasil koreksi header + posisi 2050 setelah koreksi. */
export type RingkasanKoreksiHeaderPinjaman = {
  sisa_pokok_awal_lama: number;
  sisa_pokok_awal_baru: number;
  outstanding_lama: number;
  outstanding_baru: number;
  total_pokok_terkunci: number;
  total_pokok_jadwal: number;
  jumlah_baris: number;
  gl_2050: number;
  outstanding_pinjaman: number;
  saldo_awal_2050: number;
  /** `gl_2050 - outstanding_pinjaman`; positif = GL 2050 lebih besar. */
  selisih: number;
  perlu_koreksi_2050: boolean;
};

export type HasilKoreksiHeaderPinjamanBerjalan = HasilPinjaman & {
  pinjaman?: Pinjaman;
  ringkasan?: RingkasanKoreksiHeaderPinjaman;
  /** True bila GL 2050 tidak sama dengan total outstanding pinjaman. */
  perluKoreksi2050?: boolean;
};

function snapshotJadwalKoreksi(angsuran: readonly PinjamanAngsuran[]) {
  return angsuran.map((a) => ({
    id: a.id,
    ke: a.ke,
    jatuh_tempo: a.jatuh_tempo,
    pokok: a.pokok,
    bunga: a.bunga,
    catatan: a.catatan,
    status: a.status,
    sisa_pokok: a.sisa_pokok ?? 0,
    sisa_bunga: a.sisa_bunga ?? 0,
  }));
}

/**
 * T-PJ11 — koreksi `sisa_pokok_awal` (plus `kreditur`/`catatan`) pinjaman
 * **BERJALAN** yang sudah menerima pembayaran.
 *
 * v1 sengaja TIDAK mengubah `pokok_awal` maupun `tanggal_mulai` (follow-up
 * terpisah bila benar-benar diperlukan). Tidak ada jurnal, `pinjaman_bayar`,
 * akun 2050, atau Saldo Awal yang disentuh. Karena itu, setelah header berubah,
 * GL 2050 dapat tidak lagi sama dengan total outstanding pinjaman; hasil
 * membawa `perluKoreksi2050` dan pesan yang mengarahkan ke Wizard Koreksi
 * Saldo Awal, bukan mengoreksi/membuat jurnal sendiri.
 *
 * Invariant yang dijaga: total pokok seluruh baris jadwal setelah koreksi sama
 * dengan `sisa_pokok_awal` baru. Baris yang sudah punya `pinjaman_bayar`
 * (termasuk yang dibatalkan) terkunci dan tidak dihapus/diubah; baris pengganti
 * hanya boleh berada di akhir jadwal.
 */
export function koreksiHeaderPinjamanBerjalan(
  db: Database.Database,
  input: KoreksiHeaderPinjamanBerjalanInput,
): HasilKoreksiHeaderPinjamanBerjalan {
  try {
    return db.transaction((): HasilKoreksiHeaderPinjamanBerjalan => {
      const data = (input ?? {}) as KoreksiHeaderPinjamanBerjalanInput;
      const id = teks(data.id);
      const alasan = teks(data.alasan);
      if (!id) return gagal('ID pinjaman wajib diisi.');
      if (alasan.length < 5)
        return gagal('Alasan koreksi wajib diisi minimal 5 karakter.');

      const pinjaman = getPinjaman(db, id);
      if (!pinjaman) return gagal('Pinjaman tidak ditemukan.');
      if (teks(pinjaman.jurnal_pencairan_id))
        return gagal(
          'Koreksi header hanya untuk pinjaman BERJALAN (tanpa jurnal ' +
            'pencairan). Pinjaman dengan jurnal pencairan harus dibatalkan/' +
            'direversal, bukan dikoreksi headernya.',
        );
      if (pinjaman.status === 'DIBATALKAN')
        return gagal(
          'Pinjaman sudah dibatalkan; header tidak dapat dikoreksi.',
        );

      // T-PJ14: ganti akun bunga data lama (mis. 5050) lewat jalur audit yang
      // sama. Hanya master akun BEBAN aktif yang boleh; 5050 tetap dilarang
      // karena bertabrakan dengan denda. Tidak ada jurnal reklasifikasi.
      const akunBungaMentah = data.akunBunga ?? data.akun_bunga;
      let akunBungaBaru = pinjaman.akun_bunga;
      if (akunBungaMentah !== undefined) {
        const kode = teks(akunBungaMentah);
        if (!kode) return gagal('Akun bunga pinjaman tidak boleh kosong.');
        if (kode === AKUN_DENDA_PINJAMAN_DEFAULT)
          return gagal(PESAN_AKUN_BUNGA_DENDA);
        const akun = getAkun(db, kode);
        if (
          !akun ||
          !akun.aktif ||
          akun.tipe !== 'BEBAN' ||
          !akunBolehDiposting(kode, akun.aktif, { dikenal: true })
        )
          return gagal(
            `Akun bunga pinjaman ${kode} wajib akun BEBAN yang aktif ` +
              `(default ${AKUN_BUNGA_PINJAMAN_DEFAULT}).`,
          );
        akunBungaBaru = kode;
      }

      const sisaBaru = data.sisaPokokBaru;
      if (!isInt(sisaBaru) || sisaBaru <= 0)
        return gagal(
          'Sisa pokok baru harus bilangan bulat lebih dari 0 (satuan sen).',
        );
      if (sisaBaru > pinjaman.pokok_awal)
        return gagal(
          `Sisa pokok baru (${formatRp(sisaBaru)}) tidak boleh melebihi pokok ` +
            `awal pinjaman (${formatRp(pinjaman.pokok_awal)}).`,
        );

      const krediturBaru =
        data.kreditur === undefined ? pinjaman.kreditur : teks(data.kreditur);
      if (!krediturBaru)
        return gagal('Nama kreditur tidak boleh kosong.');
      if (krediturBaru.length > 200)
        return gagal('Nama kreditur maks. 200 karakter.');
      const catatanBaru =
        data.catatan === undefined ? pinjaman.catatan : teks(data.catatan);
      if (catatanBaru.length > 1000)
        return gagal('Catatan pinjaman maks. 1000 karakter.');

      const pembayaran = daftarPembayaran(db, id);
      const aktif = pembayaran.filter((p) => !p.dibatalkan);
      if (aktif.some((p) => p.angsuran_id === null))
        return gagal(
          'Ada pembayaran aktif tanpa angsuran (angsuran_id kosong). Tautkan ' +
            'pembayaran itu ke baris jadwal atau benahi catatannya lebih dulu ' +
            'agar alokasi header baru tidak ambigu.',
        );

      const totalPokokAktif = aktif.reduce((s, p) => s + p.pokok, 0);
      const outstandingLama = pinjaman.outstanding ?? 0;
      const outstandingBaru = sisaBaru - totalPokokAktif;
      if (outstandingBaru < 0)
        return gagal(
          `Sisa pokok baru (${formatRp(sisaBaru)}) lebih kecil dari total pokok ` +
            `pembayaran aktif (${formatRp(totalPokokAktif)}); outstanding baru ` +
            'tidak boleh negatif.',
        );

      const angsuran = pinjaman.angsuran ?? [];
      const idTerkunci = new Set(
        pembayaran
          .map((p) => p.angsuran_id)
          .filter((n): n is number => n !== null),
      );
      const terkunci = angsuran.filter((a) => idTerkunci.has(a.id));
      const dapatDiganti = angsuran.filter((a) => !idTerkunci.has(a.id));
      const totalPokokTerkunci = terkunci.reduce((s, a) => s + a.pokok, 0);
      if (sisaBaru < totalPokokTerkunci)
        return gagal(
          `Sisa pokok baru (${formatRp(sisaBaru)}) lebih kecil dari total pokok ` +
            `baris terkunci (${formatRp(totalPokokTerkunci)}). Baris yang sudah ` +
            'menerima pembayaran (termasuk batal) tidak dapat diubah; hubungi ' +
            'akuntan pendamping bila nilainya harus turun melewati batas ini.',
        );

      const sisaPengganti = sisaBaru - totalPokokTerkunci;
      const keTerkunciTerakhir = terkunci.reduce(
        (maks, a) => Math.max(maks, a.ke),
        0,
      );
      const penghalang = dapatDiganti.filter(
        (a) => a.ke < keTerkunciTerakhir,
      );
      if (penghalang.length > 0)
        return gagal(
          `Baris jadwal ke-${penghalang.map((a) => a.ke).join(', ')} belum ` +
            `menerima pembayaran tetapi berada sebelum baris terkunci terakhir ` +
            `(ke-${keTerkunciTerakhir}). Koreksi header hanya boleh mengganti ` +
            'baris di akhir jadwal; benahi catatan pembayaran lebih dulu.',
        );

      // Jalur ini khusus pokok. Bila outstanding pokok baru 0 tetapi bunga
      // jadwal belum lunas, menyembunyikannya di koreksi header akan menyesatkan.
      const totalSisaBunga = angsuran.reduce(
        (s, a) => s + (a.sisa_bunga ?? 0),
        0,
      );
      if (outstandingBaru === 0 && totalSisaBunga > 0)
        return gagal(
          'Outstanding pokok baru 0 tetapi masih ada bunga jadwal yang belum ' +
            'lunas. Koreksi header hanya untuk pokok; selesaikan bunga lewat ' +
            'pembayaran/koreksi jadwal bunga dan mintakan arahan akuntan ' +
            'pendamping.',
        );

      const jadwalDiberikan = data.jadwal !== undefined;
      let jadwalBaru: BarisJadwalPengganti[] = [];
      if (jadwalDiberikan && dapatDiganti.length === 0)
        return gagal(
          'Seluruh baris jadwal sudah menerima pembayaran sehingga terkunci; ' +
            'tidak ada baris yang dapat diganti. Kosongkan jadwal pengganti ' +
            'dan koreksi header hanya bila total pokok baris terkunci sudah ' +
            'sama dengan sisa pokok baru.',
        );

      if (jadwalDiberikan) {
        const hasilJadwal = bangunJadwalPenggantiKoreksi({
          jadwalMentah: data.jadwal,
          sisa: sisaPengganti,
          terkunci,
        });
        if (hasilJadwal.errors.length > 0) return gagal(hasilJadwal.errors);
        jadwalBaru = hasilJadwal.jadwal;
      } else {
        const totalJadwalSaatIni = angsuran.reduce((s, a) => s + a.pokok, 0);
        if (dapatDiganti.length === 0 && totalPokokTerkunci !== sisaBaru)
          return gagal(
            'Seluruh baris jadwal sudah terkunci. Koreksi header hanya boleh ' +
              `bila total pokok baris terkunci (${formatRp(totalPokokTerkunci)}) ` +
              `sama dengan sisa pokok baru (${formatRp(sisaBaru)}). Bila tidak, ` +
              'hubungi akuntan pendamping untuk pembetulan lebih lanjut.',
          );
        if (totalJadwalSaatIni !== sisaBaru)
          return gagal(
            `Total pokok jadwal saat ini (${formatRp(totalJadwalSaatIni)}) ` +
              `harus sama dengan sisa pokok baru (${formatRp(sisaBaru)}). ` +
              'Isi jadwal pengganti agar total pokok jadwal menyesuaikan, ' +
              'bukan hanya mengubah header.',
          );
      }

      // Bila tidak ada pokok tersisa untuk baris pengganti, satu-satunya baris
      // yang boleh dibuat adalah bunga (pokok 0). Operator wajib setuju eksplisit.
      if (
        dapatDiganti.length > 0 &&
        sisaPengganti === 0 &&
        data.konfirmasiUbahHeader !== true
      )
        return gagal(
          'Sisa pokok baru hanya menutup baris terkunci, sehingga baris ' +
            'pengganti hanya boleh berupa bunga (pokok 0). Centang konfirmasi ' +
            'ubah header untuk menyatakan setuju, atau isi sisa pokok yang ' +
            'lebih besar.',
        );

      const tanggalAcuan = jadwalDiberikan
        ? [
            pinjaman.tanggal_mulai,
            ...dapatDiganti.map((a) => a.jatuh_tempo),
          ]
        : [pinjaman.tanggal_mulai];
      const periode = periksaPeriodeSubledger(db, tanggalAcuan, {
        konfirmasiPeriodeTertutup: data.konfirmasiPeriodeTertutup,
        alasanPeriodeTertutup: data.alasanPeriodeTertutup,
      });
      if (!periode.boleh)
        return {
          ...gagal(
            periode.pesan ?? 'Periode tertutup membutuhkan konfirmasi.',
          ),
          perluKonfirmasi: periode.perluKonfirmasi,
        };

      const headerLama = {
        kreditur: pinjaman.kreditur,
        catatan: pinjaman.catatan,
        akun_bunga: pinjaman.akun_bunga,
        pokok_awal: pinjaman.pokok_awal,
        sisa_pokok_awal: pinjaman.sisa_pokok_awal,
        tanggal_mulai: pinjaman.tanggal_mulai,
        tenor_bulan: pinjaman.tenor_bulan,
      };
      const lama = {
        header: headerLama,
        jadwal: snapshotJadwalKoreksi(angsuran),
        outstanding: outstandingLama,
      };

      if (jadwalDiberikan) {
        const hapus = db.prepare(
          'DELETE FROM pinjaman_angsuran WHERE pinjaman_id = ? AND id = ?',
        );
        for (const a of dapatDiganti) hapus.run(id, a.id);

        const ins = db.prepare(
          `INSERT INTO pinjaman_angsuran
             (pinjaman_id, ke, jatuh_tempo, pokok, bunga, catatan)
           VALUES (?, ?, ?, ?, ?, ?)`,
        );
        for (const r of jadwalBaru)
          ins.run(id, r.ke, r.jatuh_tempo, r.pokok, r.bunga, r.catatan);
      }

      const tenorBaru = jadwalDiberikan
        ? terkunci.length + jadwalBaru.length
        : angsuran.length;
      db.prepare(
        `UPDATE pinjaman
            SET sisa_pokok_awal = ?, kreditur = ?, catatan = ?, tenor_bulan = ?,
                akun_bunga = ?
          WHERE id = ?`,
      ).run(sisaBaru, krediturBaru, catatanBaru, tenorBaru, akunBungaBaru, id);

      const sesudah = getPinjaman(db, id);
      if (!sesudah)
        throw new Error('Pinjaman hilang setelah koreksi header.');

      const gl = rekonsiliasiGl2050(db);
      const saldoAwal = saldoAwal2050(db);
      const perluKoreksi2050 = gl.selisih !== 0;
      const ringkasan: RingkasanKoreksiHeaderPinjaman = {
        sisa_pokok_awal_lama: pinjaman.sisa_pokok_awal,
        sisa_pokok_awal_baru: sesudah.sisa_pokok_awal,
        outstanding_lama: outstandingLama,
        outstanding_baru: sesudah.outstanding ?? 0,
        total_pokok_terkunci: totalPokokTerkunci,
        total_pokok_jadwal: (sesudah.angsuran ?? []).reduce(
          (s, a) => s + a.pokok,
          0,
        ),
        jumlah_baris: (sesudah.angsuran ?? []).length,
        gl_2050: gl.gl_2050,
        outstanding_pinjaman: gl.outstanding_pinjaman,
        saldo_awal_2050: saldoAwal,
        selisih: gl.selisih,
        perlu_koreksi_2050: perluKoreksi2050,
      };
      const headerBaru = {
        kreditur: sesudah.kreditur,
        catatan: sesudah.catatan,
        akun_bunga: sesudah.akun_bunga,
        pokok_awal: sesudah.pokok_awal,
        sisa_pokok_awal: sesudah.sisa_pokok_awal,
        tanggal_mulai: sesudah.tanggal_mulai,
        tenor_bulan: sesudah.tenor_bulan,
      };
      const snapshotBaru = {
        header: headerBaru,
        jadwal: snapshotJadwalKoreksi(sesudah.angsuran ?? []),
        outstanding: sesudah.outstanding ?? 0,
        gl_2050: gl.gl_2050,
        outstanding_pinjaman: gl.outstanding_pinjaman,
        saldo_awal_2050: saldoAwal,
        selisih: gl.selisih,
        perlu_koreksi_2050: perluKoreksi2050,
      };

      catatAudit(db, {
        aksi: `PINJAMAN-KOREKSI-HEADER ${id}`,
        alasan,
        lama: {
          ...lama,
          gl_2050: gl.gl_2050,
          saldo_awal_2050: saldoAwal,
        },
        baru: snapshotBaru,
        ref_type: 'pinjaman',
        ref_id: id,
      });
      if (periode.terkunci && periode.boleh && periode.tahun !== null) {
        catatAuditPeriodeTertutup(db, {
          id,
          aksi: 'KOREKSI-HEADER',
          tahun: periode.tahun,
          tanggalAcuan: periode.tanggalAcuan ?? pinjaman.tanggal_mulai,
          tanggalMulai: pinjaman.tanggal_mulai,
          lama,
          baru: snapshotBaru,
          alasan: teks(data.alasanPeriodeTertutup),
        });
      }

      const peringatan: string[] = [];
      if (akunBungaBaru !== pinjaman.akun_bunga)
        peringatan.push(
          `Akun bunga pinjaman diganti dari ${pinjaman.akun_bunga} menjadi ` +
            `${akunBungaBaru}. Pembayaran lama tetap memakai akun lama; ` +
            'reklasifikasi jurnal lama, bila diperlukan, harus dilakukan manual ' +
            'lewat pintu resmi. Aplikasi tidak membuat jurnal reklasifikasi.',
        );
      if (perluKoreksi2050)
        peringatan.push(
          `GL 2050 (${formatRp(gl.gl_2050)}) tidak sama dengan total ` +
            `outstanding pinjaman (${formatRp(gl.outstanding_pinjaman)}); ` +
            `selisih ${formatRp(gl.selisih)}. Koreksi header tidak mengubah ` +
            'jurnal/GL 2050. Selesaikan lewat Wizard Koreksi Saldo Awal ' +
            '(koreksiSaldoAwal) dengan guard rekonsiliasi.',
        );

      return {
        ...kosong,
        boleh: true,
        tersimpan: true,
        pinjaman: sesudah,
        ringkasan,
        perluKoreksi2050,
        peringatan,
      };
    })();
  } catch (e) {
    return gagal(
      `Koreksi header pinjaman gagal disimpan: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
}

export type HapusPinjamanBerjalanInput = {
  id: string;
  alasan: string;
  /**
   * T-PJ09: konfirmasi sadar bahwa Saldo Awal 2050 TIDAK ikut dihapus.
   * Wajib bila `sisa_pokok_awal > 0` dan Saldo Awal 2050 masih > 0.
   */
  konfirmasiSaldoAwal?: boolean;
  /** T-PJ15: override bila `tanggal_mulai` pinjaman di tahun tertutup. */
  konfirmasiPeriodeTertutup?: boolean;
  alasanPeriodeTertutup?: string;
};

/** Snapshot lengkap sebelum hard delete; disimpan di audit `PINJAMAN-HAPUS`. */
export type SnapshotHapusPinjamanBerjalan = {
  pinjaman: Pinjaman;
  angsuran: PinjamanAngsuran[];
  pembayaran: PinjamanBayar[];
  /** T-PJ09: operator sudah mengonfirmasi konsekuensi Saldo Awal 2050. */
  konfirmasiSaldoAwal: boolean;
  /** T-PJ09: kredit neto 2050 grup SALDO_AWAL saat penghapusan. */
  saldoAwal2050SaatHapus: number;
  /** T-PJ09: sisa pokok awal pinjaman yang dihapus (sen). */
  sisaPokokAwal: number;
  /** T-PJ09: kredit neto 2050 seluruh Buku Besar saat penghapusan. */
  gl2050SaatHapus: number;
};

export type HasilHapusPinjamanBerjalan = HasilPinjaman & {
  snapshot?: SnapshotHapusPinjamanBerjalan;
};

/**
 * T-PJ01 (opsi 1) — hapus aman pinjaman mode BERJALAN yang belum tersentuh.
 *
 * Hanya untuk membetulkan salah ketik saat input: pinjaman berjalan
 * (`jurnal_pencairan_id` null) TIDAK boleh punya catatan pembayaran apa pun
 * (termasuk yang sudah dibatalkan) dan tidak boleh punya jurnal tertaut.
 * Catatan yang sudah punya jurnal wajib dikoreksi lewat pembatalan/reversal
 * agar histori buku tetap utuh.
 *
 * Hard delete hanya menyentuh `pinjaman` + `pinjaman_angsuran` (FK cascade).
 * Sebelum menghapus, snapshot pinjaman + seluruh angsuran + pembayaran
 * ditulis ke audit `PINJAMAN-HAPUS` dalam transaksi yang sama sehingga
 * penghapusan tetap dapat ditelusuri dan dibatalkan secara manual bila perlu.
 *
 * T-PJ09: Saldo Awal 2050 dan GL TIDAK berubah oleh hard delete. Karena itu
 * pinjaman BERJALAN dengan `sisa_pokok_awal > 0` yang masih tercermin di
 * Saldo Awal 2050 wajib dikonfirmasi eksplisit; snapshot audit menyimpan
 * nilai 2050 saat hapus agar temuan integritas dapat menjelaskan kelebihan
 * saldo setelah pinjaman hilang.
 */
export function hapusPinjamanBerjalan(
  db: Database.Database,
  input: HapusPinjamanBerjalanInput,
): HasilHapusPinjamanBerjalan {
  try {
    return db.transaction((): HasilHapusPinjamanBerjalan => {
      const id = teks(input?.id);
      const alasan = teks(input?.alasan);
      if (!id) return gagal('ID pinjaman wajib diisi.');
      if (alasan.length < 5)
        return gagal('Alasan penghapusan wajib diisi minimal 5 karakter.');

      const pinjaman = getPinjaman(db, id);
      if (!pinjaman) return gagal('Pinjaman tidak ditemukan.');

      if (teks(pinjaman.jurnal_pencairan_id))
        return gagal(
          'Pinjaman ini memiliki jurnal pencairan (mode PENCAIRAN). ' +
            'Gunakan pembatalan/reversal pencairan, bukan hapus.',
        );

      // Pembayaran apa pun — aktif maupun sudah dibatalkan — mengunci hard
      // delete karena jurnal dan riwayatnya tidak boleh hilang.
      const pembayaran = daftarPembayaran(db, id);
      if (pembayaran.length > 0)
        return gagal(
          'Pinjaman sudah memiliki catatan pembayaran/jurnal pembayaran tertaut, ' +
            'termasuk yang sudah dibatalkan. Histori tidak bisa dihapus; ' +
            'batalkan atau benahi catatan pembayaran lebih dulu.',
        );

      // Jaring pengaman terakhir: jangan sampai ada jurnal yang masih
      // menunjuk pinjaman ini meski baris `pinjaman_bayar` tidak terbaca.
      const jurnalTertaut = db
        .prepare(
          `SELECT id FROM jurnal WHERE id = ?
           UNION
           SELECT jurnal_id FROM pinjaman_bayar WHERE pinjaman_id = ?
           LIMIT 1`,
        )
        .get(teks(pinjaman.jurnal_pencairan_id), id) as
        | { id?: string }
        | undefined;
      if (jurnalTertaut)
        return gagal(
          'Masih ada jurnal tertaut ke pinjaman ini. ' +
            'Gunakan pembatalan/reversal jurnal, bukan hapus pinjaman.',
        );

      // T-PJ15: hard delete tidak membuat jurnal, jadi kunci periode tidak
      // melihatnya. Default-tolak bila tanggal_mulai di tahun tertutup;
      // override eksplisit + alasan tetap menghormati guard Saldo Awal T-PJ09.
      const periode = periksaPeriodeSubledger(db, pinjaman.tanggal_mulai, {
        konfirmasiPeriodeTertutup: input?.konfirmasiPeriodeTertutup,
        alasanPeriodeTertutup: input?.alasanPeriodeTertutup,
      });
      if (!periode.boleh)
        return {
          ...gagal(periode.pesan ?? 'Periode tertutup membutuhkan konfirmasi.'),
          perluKonfirmasi: periode.perluKonfirmasi,
        };

      // T-PJ09: hard delete tidak mengoreksi Saldo Awal 2050. Bila pinjaman
      // berjalan masih tercermin di saldo pembukaan, minta konfirmasi sadar
      // agar operator tidak merasa kewajiban ikut hilang dari Neraca.
      const saldoAwal = saldoAwal2050(db);
      const sisaPokokAwal = Number(pinjaman.sisa_pokok_awal ?? 0) || 0;
      const konfirmasiSaldoAwal = input?.konfirmasiSaldoAwal === true;
      if (
        sisaPokokAwal > 0 &&
        saldoAwal > 0 &&
        !konfirmasiSaldoAwal
      )
        return gagal(
          'Saldo Awal 2050 tidak ikut berubah saat pinjaman dihapus. ' +
            `Pinjaman ini masih tercermin di Saldo Awal 2050 ` +
            `(${formatRp(saldoAwal)}) dan GL 2050. Centang konfirmasi ` +
            'Saldo Awal untuk melanjutkan, atau koreksi lewat Wizard ' +
            'Saldo Awal bila pinjaman ini tidak pernah ada.',
        );

      const gl2050SaatHapus = rekonsiliasiGl2050(db).gl_2050;
      const snapshot: SnapshotHapusPinjamanBerjalan = {
        pinjaman,
        angsuran: pinjaman.angsuran ?? [],
        pembayaran,
        konfirmasiSaldoAwal,
        saldoAwal2050SaatHapus: saldoAwal,
        sisaPokokAwal,
        gl2050SaatHapus,
      };

      const hapus = db.prepare('DELETE FROM pinjaman WHERE id = ?').run(id);
      if (hapus.changes !== 1)
        throw new Error('Baris pinjaman tidak terhapus tepat satu.');

      catatAudit(db, {
        aksi: `PINJAMAN-HAPUS ${id}`,
        alasan,
        lama: snapshot,
        baru: { dihapus: true },
        ref_type: 'pinjaman',
        ref_id: id,
      });
      if (periode.terkunci && periode.boleh && periode.tahun !== null) {
        catatAuditPeriodeTertutup(db, {
          id,
          aksi: 'HAPUS-BERJALAN',
          tahun: periode.tahun,
          tanggalAcuan: periode.tanggalAcuan ?? pinjaman.tanggal_mulai,
          tanggalMulai: pinjaman.tanggal_mulai,
          lama: snapshot,
          baru: { dihapus: true },
          alasan: teks(input?.alasanPeriodeTertutup),
        });
      }

      return { ...kosong, boleh: true, tersimpan: true, snapshot };
    })();
  } catch (e) {
    return gagal(
      `Penghapusan pinjaman gagal disimpan: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
}

/** Alias DB-16d: pembayaran link-only memakai fungsi yang sama. */
export const catatPembayaran = tautkanPembayaran;
/** Alias Indonesia untuk pemanggil baru. */
export const bayarAngsuran = bayarAngsuranPinjaman;
export const bayarPinjaman = bayarAngsuranPinjaman;
export const createPinjaman = buatPinjaman;
export const getPinjamanDetail = getPinjaman;
export const listPembayaranPinjaman = listPinjamanBayar;
export const hitungRincianPembayaran = rincianPembayaranPinjaman;

// DB-16f: re-export adapter rekonsiliasi agar pemanggil modul pinjaman cukup
// memakai satu pintu. Implementasi tetap di `pinjamanRekonsiliasi.ts` dan
// perhitungan murni di `core/pinjamanRekonsiliasi.ts`.
export {
  rekonsiliasiPinjaman,
  rekonsiliasiSemuaPinjaman,
} from './pinjamanRekonsiliasi.js';
export type { HasilRekonsiliasiPinjaman } from '../core/pinjamanRekonsiliasi.js';
