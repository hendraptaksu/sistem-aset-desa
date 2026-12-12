// T-PJ15 — kunci periode subledger pinjaman (default-tolak + konfirmasi + audit).
//
// Matriks tiga aksi yang tidak membuat jurnal:
// - simpanPinjamanLpd mode BERJALAN;
// - koreksiJadwalSisaPinjaman;
// - hapusPinjamanBerjalan.
//
// Fokus:
// - tahun tertutup ditolak tanpa `konfirmasiPeriodeTertutup` + alasan ≥5;
// - tahun terbuka tidak berubah perilakunya (tanpa konfirmasi periode);
// - override menulis audit `PINJAMAN-PERIODE-TERTUTUP` dalam transaksi;
// - jurnal/GL/2050 tidak berubah karena guard;
// - audit integritas menampilkan ringkasan override sebagai temuan non-blok.

import { afterEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../src/db/database.js';
import { simpanSaldoAwal } from '../src/db/saldoAwal.js';
import { insertTutupBuku } from '../src/db/repository.js';
import {
  getPinjaman,
  hapusPinjamanBerjalan,
  koreksiJadwalSisaPinjaman,
  simpanPinjamanLpd,
} from '../src/db/pinjaman.js';
import {
  rekonsiliasiGl2050,
  saldoAwal2050,
} from '../src/db/pinjamanRekonsiliasi.js';
import { auditIntegritas } from '../src/db/integritas.js';
import { previewTutupBuku } from '../src/db/tutup.js';
import { tambahBulanUtc } from '../src/core/pinjamanAngsuran.js';
import { tanggalLokal } from '../src/utils/tanggal.js';

const RP = (n: number) => n * 100;
const HARI_INI = tanggalLokal();
const KODE_TEMUAN = 'PINJAMAN_PERIODE_TERTUTUP_OVERRIDE';
const dbs: Database.Database[] = [];

afterEach(() => dbs.splice(0).forEach((db) => db.close()));

function fixture(): Database.Database {
  const db = openDb(':memory:');
  dbs.push(db);
  expect(
    simpanSaldoAwal(db, {
      header: {
        id: 'awal',
        tanggal: '2025-01-01',
        jenis: 'SALDO_AWAL',
        keterangan: 'Kas awal',
      },
      baris: [
        { akun_kode: '1001', debit: RP(20_000_000), kredit: 0 },
        { akun_kode: '2050', debit: 0, kredit: RP(10_000_000) },
        { akun_kode: '3000', debit: 0, kredit: RP(10_000_000) },
      ],
    }).tersimpan,
  ).toBe(true);
  return db;
}

function kunci(db: Database.Database, tahun: number): void {
  insertTutupBuku(db, {
    tahun,
    created_at: `${tahun}-12-31T00:00:00.000Z`,
    catatan: 'Uji T-PJ15',
  });
}

function simpanBerjalan(
  db: Database.Database,
  opsi: {
    id?: string;
    mulai?: string;
    sisa?: number;
    baris?: number;
  } = {},
) {
  const id = opsi.id ?? 'loan-berjalan';
  const mulai = opsi.mulai ?? '2025-02-01';
  const sisa = opsi.sisa ?? RP(10_000_000);
  const baris = opsi.baris ?? 2;
  const perBaris = Math.floor(sisa / baris);
  const sisaTerakhir = sisa - perBaris * (baris - 1);
  return simpanPinjamanLpd(db, {
    id,
    mode: 'BERJALAN',
    kreditur: 'LPD Uji',
    tanggal: mulai,
    akunKas: '1001',
    sisaPokok: sisa,
    tenor: baris,
    angsuran: Array.from({ length: baris }, (_, i) => ({
      ke: i + 1,
      jatuh_tempo: tambahBulanUtc(mulai, i),
      pokok: i === baris - 1 ? sisaTerakhir : perBaris,
      bunga: RP(100_000),
    })),
  });
}

function jumlah(db: Database.Database, tabel: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get() as { n: number })
    .n;
}

function auditPeriode(db: Database.Database, id: string) {
  return db
    .prepare(
      `SELECT alasan, data_lama_json, data_baru_json, ref_type, ref_id
         FROM audit_log WHERE aksi = ?`,
    )
    .get(`PINJAMAN-PERIODE-TERTUTUP ${id}`) as
    | {
        alasan: string;
        data_lama_json: string;
        data_baru_json: string;
        ref_type: string;
        ref_id: string;
      }
    | undefined;
}

function jadwalPengganti(
  jumlahBaris: number,
  pokokPerBaris: number,
  mulai = tambahBulanUtc(HARI_INI, 1),
) {
  return Array.from({ length: jumlahBaris }, (_, i) => ({
    ke: i + 1,
    jatuh_tempo: tambahBulanUtc(mulai, i),
    pokok: pokokPerBaris,
    bunga: RP(50_000),
    catatan: '',
  }));
}

describe('T-PJ15 — simpanPinjamanLpd mode BERJALAN', () => {
  it('menolak tahun tertutup tanpa konfirmasi dan tidak menulis data', () => {
    const db = fixture();
    kunci(db, 2025);

    const hasil = simpanBerjalan(db);

    expect(hasil.tersimpan).toBe(false);
    expect(hasil.boleh).toBe(false);
    expect(hasil.perluKonfirmasi).toBe(true);
    expect(hasil.errors.join(' ')).toContain('2025');
    expect(hasil.errors.join(' ').toLowerCase()).toContain('subledger');
    expect(jumlah(db, 'pinjaman')).toBe(0);
    expect(jumlah(db, 'pinjaman_angsuran')).toBe(0);
    expect(auditPeriode(db, 'loan-berjalan')).toBeUndefined();
  });

  it('menolak konfirmasi dengan alasan kurang dari 5 karakter', () => {
    const db = fixture();
    kunci(db, 2025);

    const hasil = simpanPinjamanLpd(
      db,
      {
        id: 'loan-berjalan',
        mode: 'BERJALAN',
        kreditur: 'LPD Uji',
        tanggal: '2025-02-01',
        akunKas: '1001',
        sisaPokok: RP(10_000_000),
        tenor: 1,
        angsuran: [
          {
            ke: 1,
            jatuh_tempo: '2025-03-01',
            pokok: RP(10_000_000),
            bunga: RP(100_000),
          },
        ],
      },
      { konfirmasiPeriodeTertutup: true, alasanPeriodeTertutup: 'abc' },
    );

    expect(hasil.tersimpan).toBe(false);
    expect(hasil.perluKonfirmasi).toBe(true);
    expect(hasil.errors.join(' ').toLowerCase()).toContain('minimal 5');
    expect(jumlah(db, 'pinjaman')).toBe(0);
    expect(auditPeriode(db, 'loan-berjalan')).toBeUndefined();
  });

  it('menerima override eksplisit + alasan dan menulis audit periode tertutup', () => {
    const db = fixture();
    kunci(db, 2025);
    const jurnalAwal = jumlah(db, 'jurnal');

    const hasil = simpanPinjamanLpd(
      db,
      {
        id: 'loan-berjalan',
        mode: 'BERJALAN',
        kreditur: 'LPD Uji',
        tanggal: '2025-02-01',
        akunKas: '1001',
        sisaPokok: RP(10_000_000),
        tenor: 1,
        angsuran: [
          {
            ke: 1,
            jatuh_tempo: '2025-03-01',
            pokok: RP(10_000_000),
            bunga: RP(100_000),
          },
        ],
      },
      {
        konfirmasiPeriodeTertutup: true,
        alasanPeriodeTertutup: 'koreksi data pinjaman 2025',
      },
    );

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.pinjaman?.tanggal_mulai).toBe('2025-02-01');
    // Guard tidak membuat jurnal baru dan tidak memajukan tanggal_mulai.
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);

    const audit = auditPeriode(db, 'loan-berjalan');
    expect(audit).toBeTruthy();
    expect(audit).toMatchObject({
      alasan: 'koreksi data pinjaman 2025',
      ref_type: 'pinjaman',
      ref_id: 'loan-berjalan',
    });
    const lama = JSON.parse(audit!.data_lama_json) as {
      aksi: string;
      tahun_acuan: number;
      tanggal_acuan: string;
      tanggal_mulai: string;
      nilai_lama: unknown;
    };
    expect(lama).toMatchObject({
      aksi: 'SIMPAN-BERJALAN',
      tahun_acuan: 2025,
      tanggal_acuan: '2025-02-01',
      tanggal_mulai: '2025-02-01',
      nilai_lama: null,
    });
    expect(JSON.parse(audit!.data_baru_json)).toHaveProperty('nilai_baru');
  });

  it('tahun terbuka tidak meminta konfirmasi dan tidak menulis audit override', () => {
    const db = fixture();
    kunci(db, 2025);

    const hasil = simpanBerjalan(db, { mulai: '2026-02-01' });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.perluKonfirmasi).toBe(false);
    expect(auditPeriode(db, 'loan-berjalan')).toBeUndefined();
  });
});

describe('T-PJ15 — koreksiJadwalSisaPinjaman', () => {
  it('menolak koreksi baris tahun tertutup tanpa konfirmasi dan tidak mengubah jadwal', () => {
    const db = fixture();
    expect(simpanBerjalan(db).tersimpan).toBe(true);
    kunci(db, 2025);
    const jurnalAwal = jumlah(db, 'jurnal');
    const sebelum = db
      .prepare(
        'SELECT id, ke, jatuh_tempo, pokok FROM pinjaman_angsuran ORDER BY ke',
      )
      .all();

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: 'loan-berjalan',
      alasan: 'perbaiki jadwal sisa',
      jadwal: jadwalPengganti(2, RP(5_000_000)),
    });

    expect(hasil.tersimpan).toBe(false);
    expect(hasil.perluKonfirmasi).toBe(true);
    expect(hasil.errors.join(' ')).toContain('2025');
    expect(
      db
        .prepare(
          'SELECT id, ke, jatuh_tempo, pokok FROM pinjaman_angsuran ORDER BY ke',
        )
        .all(),
    ).toEqual(sebelum);
    expect(auditPeriode(db, 'loan-berjalan')).toBeUndefined();
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);
  });

  it('menolak konfirmasi dengan alasan kurang dari 5 karakter', () => {
    const db = fixture();
    expect(simpanBerjalan(db).tersimpan).toBe(true);
    kunci(db, 2025);

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: 'loan-berjalan',
      alasan: 'perbaiki jadwal sisa',
      konfirmasiPeriodeTertutup: true,
      alasanPeriodeTertutup: 'abc',
      jadwal: jadwalPengganti(2, RP(5_000_000)),
    });

    expect(hasil.tersimpan).toBe(false);
    expect(hasil.perluKonfirmasi).toBe(true);
    expect(hasil.errors.join(' ').toLowerCase()).toContain('minimal 5');
    expect(auditPeriode(db, 'loan-berjalan')).toBeUndefined();
  });

  it('menerima override + alasan dan menulis audit tanpa mengubah outstanding/jurnal', () => {
    const db = fixture();
    expect(simpanBerjalan(db).tersimpan).toBe(true);
    kunci(db, 2025);
    const sebelum = getPinjaman(db, 'loan-berjalan')!;
    const jurnalAwal = jumlah(db, 'jurnal');
    const bayarAwal = jumlah(db, 'pinjaman_bayar');

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: 'loan-berjalan',
      alasan: 'perbaiki jadwal sisa',
      konfirmasiPeriodeTertutup: true,
      alasanPeriodeTertutup: 'jadwal sisa salah input tahun 2025',
      jadwal: jadwalPengganti(2, RP(5_000_000)),
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.pinjaman?.outstanding).toBe(sebelum.outstanding);
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);
    expect(jumlah(db, 'pinjaman_bayar')).toBe(bayarAwal);

    const audit = auditPeriode(db, 'loan-berjalan');
    expect(audit).toBeTruthy();
    const lama = JSON.parse(audit!.data_lama_json) as {
      aksi: string;
      tahun_acuan: number;
      tanggal_mulai: string;
      nilai_lama: unknown;
    };
    expect(lama).toMatchObject({
      aksi: 'KOREKSI-JADWAL-SISA',
      tahun_acuan: 2025,
      tanggal_mulai: '2025-02-01',
    });
    expect(lama.nilai_lama).toBeTruthy();
    expect(JSON.parse(audit!.data_baru_json)).toHaveProperty('nilai_baru');
  });

  it('koreksi yang hanya menyentuh baris tahun terbuka lolos tanpa konfirmasi', () => {
    const db = fixture();
    expect(
      simpanBerjalan(db, { id: 'loan-2026', mulai: '2026-02-01' }).tersimpan,
    ).toBe(true);
    kunci(db, 2025);

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: 'loan-2026',
      alasan: 'perbaiki jadwal sisa',
      jadwal: jadwalPengganti(2, RP(5_000_000)),
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.perluKonfirmasi).toBe(false);
    expect(auditPeriode(db, 'loan-2026')).toBeUndefined();
  });
});

describe('T-PJ15 — hapusPinjamanBerjalan', () => {
  it('menolak tahun tertutup tanpa konfirmasi dan tetap menghormati guard Saldo Awal 2050', () => {
    const db = fixture();
    expect(simpanBerjalan(db).tersimpan).toBe(true);
    kunci(db, 2025);
    const jurnalAwal = jumlah(db, 'jurnal');
    const saldoAwal = saldoAwal2050(db);
    const gl = rekonsiliasiGl2050(db).gl_2050;

    const tanpaPeriode = hapusPinjamanBerjalan(db, {
      id: 'loan-berjalan',
      alasan: 'salah ketik saat input',
      konfirmasiSaldoAwal: true,
    });
    expect(tanpaPeriode.tersimpan).toBe(false);
    expect(tanpaPeriode.perluKonfirmasi).toBe(true);
    expect(tanpaPeriode.errors.join(' ')).toContain('2025');
    expect(getPinjaman(db, 'loan-berjalan')).not.toBeNull();

    const tanpaSaldoAwal = hapusPinjamanBerjalan(db, {
      id: 'loan-berjalan',
      alasan: 'salah ketik saat input',
      konfirmasiPeriodeTertutup: true,
      alasanPeriodeTertutup: 'hapus pinjaman salah input tahun 2025',
    });
    expect(tanpaSaldoAwal.tersimpan).toBe(false);
    expect(tanpaSaldoAwal.errors.join(' ')).toContain('Saldo Awal 2050');
    expect(getPinjaman(db, 'loan-berjalan')).not.toBeNull();
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);
    expect(saldoAwal2050(db)).toBe(saldoAwal);
    expect(rekonsiliasiGl2050(db).gl_2050).toBe(gl);
  });

  it('menerima override + konfirmasi Saldo Awal, menulis audit, dan tidak mengubah GL 2050', () => {
    const db = fixture();
    expect(simpanBerjalan(db).tersimpan).toBe(true);
    kunci(db, 2025);
    const jurnalAwal = jumlah(db, 'jurnal');
    const saldoAwal = saldoAwal2050(db);
    const gl = rekonsiliasiGl2050(db).gl_2050;

    const hasil = hapusPinjamanBerjalan(db, {
      id: 'loan-berjalan',
      alasan: 'salah ketik saat input',
      konfirmasiSaldoAwal: true,
      konfirmasiPeriodeTertutup: true,
      alasanPeriodeTertutup: 'hapus pinjaman salah input tahun 2025',
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(getPinjaman(db, 'loan-berjalan')).toBeNull();
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);
    expect(saldoAwal2050(db)).toBe(saldoAwal);
    expect(rekonsiliasiGl2050(db).gl_2050).toBe(gl);

    const audit = auditPeriode(db, 'loan-berjalan');
    expect(audit).toBeTruthy();
    const lama = JSON.parse(audit!.data_lama_json) as {
      aksi: string;
      tahun_acuan: number;
      tanggal_mulai: string;
      nilai_lama: unknown;
    };
    expect(lama).toMatchObject({
      aksi: 'HAPUS-BERJALAN',
      tahun_acuan: 2025,
      tanggal_mulai: '2025-02-01',
    });
    expect(lama.nilai_lama).toBeTruthy();
    expect(JSON.parse(audit!.data_baru_json)).toEqual({
      nilai_baru: { dihapus: true },
    });
  });

  it('tahun terbuka tidak meminta konfirmasi periode', () => {
    const db = fixture();
    expect(
      simpanBerjalan(db, { id: 'loan-2026', mulai: '2026-02-01' }).tersimpan,
    ).toBe(true);
    kunci(db, 2025);

    const hasil = hapusPinjamanBerjalan(db, {
      id: 'loan-2026',
      alasan: 'salah ketik saat input',
      konfirmasiSaldoAwal: true,
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.perluKonfirmasi).toBe(false);
    expect(auditPeriode(db, 'loan-2026')).toBeUndefined();
  });
});

describe('T-PJ15 — ringkasan audit integritas', () => {
  it('menampilkan override terakhir per tahun sebagai temuan non-blok', () => {
    const db = fixture();
    kunci(db, 2025);
    const hasil = simpanPinjamanLpd(
      db,
      {
        id: 'loan-berjalan',
        mode: 'BERJALAN',
        kreditur: 'LPD Uji',
        tanggal: '2025-02-01',
        akunKas: '1001',
        sisaPokok: RP(10_000_000),
        tenor: 1,
        angsuran: [
          {
            ke: 1,
            jatuh_tempo: '2025-03-01',
            pokok: RP(10_000_000),
            bunga: RP(100_000),
          },
        ],
      },
      {
        konfirmasiPeriodeTertutup: true,
        alasanPeriodeTertutup: 'koreksi data pinjaman 2025',
      },
    );
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);

    const audit = auditIntegritas(db);
    const temuan = audit.temuan.find((t) => t.kode === KODE_TEMUAN);
    expect(temuan).toBeTruthy();
    expect(temuan?.pesan).toContain('2025');
    expect(temuan?.pesan.toLowerCase()).toContain('periode tertutup');
    expect(temuan?.detail).toMatchObject({
      pinjaman_id: 'loan-berjalan',
      aksi_subledger: 'SIMPAN-BERJALAN',
      tanggal_acuan: '2025-02-01',
    });
  });

  it('temuan override non-blok tidak menghalangi pratinjau tutup buku berikutnya', () => {
    const db = fixture();
    kunci(db, 2025);
    const hasil = simpanPinjamanLpd(
      db,
      {
        id: 'loan-berjalan',
        mode: 'BERJALAN',
        kreditur: 'LPD Uji',
        tanggal: '2025-02-01',
        akunKas: '1001',
        sisaPokok: RP(10_000_000),
        tenor: 1,
        angsuran: [
          {
            ke: 1,
            jatuh_tempo: '2025-03-01',
            pokok: RP(10_000_000),
            bunga: RP(100_000),
          },
        ],
      },
      {
        konfirmasiPeriodeTertutup: true,
        alasanPeriodeTertutup: 'koreksi data pinjaman 2025',
      },
    );
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);

    const preview = previewTutupBuku(db, 2026, '2027-01-02');
    expect(preview.boleh, preview.errors.join(' ')).toBe(true);
    expect(preview.temuanIntegritas.map((t) => t.kode)).toContain(KODE_TEMUAN);
  });
});
