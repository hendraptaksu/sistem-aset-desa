// T-PJ15 — kunci periode untuk aksi subledger pinjaman.
//
// Aksi subledger (`simpanPinjamanLpd` BERJALAN, `koreksiJadwalSisaPinjaman`,
// `hapusPinjamanBerjalan`, dan nanti koreksi header T-PJ11) tidak membuat
// jurnal, sehingga tidak terlihat oleh kunci periode/snapshot jurnal. Helper
// ini memakai `isPeriodeTerkunci` yang sama dengan posting: default-tolak bila
// tanggal acuan berada di tahun tertutup, kecuali operator memberi konfirmasi
// eksplisit + alasan. Setiap override wajib meninggalkan audit
// `PINJAMAN-PERIODE-TERTUTUP` dalam transaksi yang sama dengan perubahan.

import type Database from 'better-sqlite3';
import { isPeriodeTerkunci } from '../core/periode.js';
import { catatAudit, listTutupBuku } from './repository.js';

/** Minimal alasan override; sama dengan konfirmasi periode jurnal. */
export const MIN_ALASAN_PERIODE_TERTUTUP = 5;

export type OpsiPeriodeSubledger = {
  /** Operator sadar sedang mengoreksi subledger di tahun yang sudah ditutup. */
  konfirmasiPeriodeTertutup?: boolean;
  /** Wajib ≥5 karakter saat konfirmasi dipakai. */
  alasanPeriodeTertutup?: string;
};

export type HasilPeriksaPeriodeSubledger = {
  /** Ada tanggal acuan yang masuk periode tertutup. */
  terkunci: boolean;
  /** Tahun tertutup yang menjadi acuan audit; null bila tidak terkunci. */
  tahun: number | null;
  /** Aksi boleh dilanjutkan (tidak terkunci atau override lengkap). */
  boleh: boolean;
  /** Aksi ditolak karena butuh konfirmasi/alasan. */
  perluKonfirmasi: boolean;
  /** Pesan operator; null bila aksi boleh tanpa override. */
  pesan: string | null;
  /** Tanggal acuan tertutup (yang paling awal) untuk audit; null bila tidak. */
  tanggalAcuan: string | null;
};

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

function daftarTanggal(tanggal: string | readonly string[]): string[] {
  const mentah = Array.isArray(tanggal) ? tanggal : [tanggal];
  return mentah
    .map((t) => String(t ?? '').trim())
    .filter((t) => POLA_TANGGAL.test(t));
}

/**
 * Periksa apakah satu atau beberapa tanggal acuan berada di periode tertutup.
 *
 * Untuk koreksi jadwal, kirim seluruh `jatuh_tempo` baris yang **diganti**
 * (bukan baris terkunci). Guard aktif bila salah satu tanggal tertutup; tahun
 * audit memakai tanggal tertutup paling awal agar stabil.
 */
export function periksaPeriodeSubledger(
  db: Database.Database,
  tanggalAcuan: string | readonly string[],
  opsi: OpsiPeriodeSubledger = {},
): HasilPeriksaPeriodeSubledger {
  const acuan = daftarTanggal(tanggalAcuan);
  const tertutup = acuan
    .filter((t) => isPeriodeTerkunci(t, listTutupBuku(db)))
    .sort();
  if (tertutup.length === 0)
    return {
      terkunci: false,
      tahun: null,
      boleh: true,
      perluKonfirmasi: false,
      pesan: null,
      tanggalAcuan: null,
    };

  const tanggal = tertutup[0];
  const tahun = Number(tanggal.slice(0, 4));
  const alasan = String(opsi.alasanPeriodeTertutup ?? '').trim();

  if (opsi.konfirmasiPeriodeTertutup !== true)
    return {
      terkunci: true,
      tahun,
      boleh: false,
      perluKonfirmasi: true,
      pesan:
        `Tahun ${tahun} sudah ditutup. Perubahan ini hanya menyentuh ` +
        'subledger pinjaman (jadwal/atribusi 2050), bukan jurnal atau GL, ' +
        'tetapi laporan pinjaman periode tertutup dapat berubah. Centang ' +
        'konfirmasi koreksi periode tertutup dan isi alasan minimal ' +
        `${MIN_ALASAN_PERIODE_TERTUTUP} karakter untuk melanjutkan.`,
      tanggalAcuan: tanggal,
    };

  if (alasan.length < MIN_ALASAN_PERIODE_TERTUTUP)
    return {
      terkunci: true,
      tahun,
      boleh: false,
      perluKonfirmasi: true,
      pesan:
        `Alasan koreksi periode tertutup tahun ${tahun} wajib diisi minimal ` +
        `${MIN_ALASAN_PERIODE_TERTUTUP} karakter.`,
      tanggalAcuan: tanggal,
    };

  return {
    terkunci: true,
    tahun,
    boleh: true,
    perluKonfirmasi: false,
    pesan: null,
    tanggalAcuan: tanggal,
  };
}

export type InputAuditPeriodeTertutup = {
  /** ID pinjaman (ref_id audit). */
  id: string;
  /** Nama aksi yang dioverride, mis. `SIMPAN-BERJALAN`. */
  aksi: string;
  /** Tahun tertutup yang menjadi acuan. */
  tahun: number;
  /** Tanggal acuan yang masuk periode tertutup. */
  tanggalAcuan: string;
  /** `tanggal_mulai` pinjaman saat aksi. */
  tanggalMulai?: string;
  /** Nilai sebelum perubahan (null untuk pinjaman baru). */
  lama?: unknown;
  /** Nilai sesudah perubahan. */
  baru?: unknown;
  alasan: string;
};

/**
 * Tulis audit override periode tertutup. Pemanggil wajib memanggil fungsi ini
 * di dalam transaksi yang sama dengan perubahan subledger.
 */
export function catatAuditPeriodeTertutup(
  db: Database.Database,
  input: InputAuditPeriodeTertutup,
): void {
  catatAudit(db, {
    aksi: `PINJAMAN-PERIODE-TERTUTUP ${input.id}`,
    alasan: input.alasan,
    lama: {
      aksi: input.aksi,
      tahun_acuan: input.tahun,
      tanggal_acuan: input.tanggalAcuan,
      ...(input.tanggalMulai ? { tanggal_mulai: input.tanggalMulai } : {}),
      nilai_lama: input.lama ?? null,
    },
    baru: { nilai_baru: input.baru ?? null },
    ref_type: 'pinjaman',
    ref_id: input.id,
  });
}
