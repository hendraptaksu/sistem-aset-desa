// T-PJ01 — hapus aman pinjaman mode BERJALAN yang belum tersentuh.
//
// Fokus guard:
// - hanya pinjaman BERJALAN (`jurnal_pencairan_id` null);
// - tidak boleh ada pembayaran apa pun, termasuk yang sudah dibatalkan;
// - tidak boleh ada jurnal tertaut;
// - alasan minimal 5 karakter dan konfirmasi Saldo Awal (T-PJ09);
// - hard delete menyentuh pinjaman + angsuran dan menulis snapshot audit
//   `PINJAMAN-HAPUS`, lalu audit integritas memperingatkan kelebihan 2050.

import { afterEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../src/db/database.js';
import { postingJurnal } from '../src/db/posting.js';
import { simpanSaldoAwal } from '../src/db/saldoAwal.js';
import {
  bayarAngsuranPinjaman,
  getPinjaman,
  hapusPinjamanBerjalan,
  listPinjaman,
  simpanPinjamanLpd,
} from '../src/db/pinjaman.js';
import { auditIntegritas } from '../src/db/integritas.js';

const RP = (n: number) => n * 100;
const dbs: Database.Database[] = [];
afterEach(() => dbs.splice(0).forEach((db) => db.close()));

const ID = 'loan-berjalan';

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

function pinjamanBerjalan(db: Database.Database) {
  const hasil = simpanPinjamanLpd(db, {
    id: ID,
    mode: 'BERJALAN',
    kreditur: 'LPD Uji',
    tanggal: '2025-02-01',
    akunKas: '1001',
    sisaPokok: RP(10_000_000),
    tenor: 2,
    angsuran: [
      { ke: 1, jatuh_tempo: '2025-03-01', pokok: RP(5_000_000), bunga: RP(100_000) },
      { ke: 2, jatuh_tempo: '2025-04-01', pokok: RP(5_000_000), bunga: RP(100_000) },
    ],
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
  return hasil.pinjaman!;
}

function pinjamanPencairan(db: Database.Database) {
  const hasil = simpanPinjamanLpd(db, {
    id: 'loan-pencairan',
    mode: 'PENCAIRAN',
    kreditur: 'LPD Pencairan',
    tanggal: '2025-02-01',
    akunKas: '1001',
    pokok: RP(5_000_000),
    tenor: 1,
    angsuran: [
      { ke: 1, jatuh_tempo: '2025-03-01', pokok: RP(5_000_000), bunga: RP(100_000) },
    ],
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
  return hasil.pinjaman!;
}

function jumlah(db: Database.Database, tabel: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get() as { n: number }).n;
}

describe('T-PJ01 — hapus aman pinjaman berjalan', () => {
  it('menghapus pinjaman berjalan tanpa pembayaran/jurnal beserta angsuran dan menulis snapshot audit', () => {
    const db = fixture();
    pinjamanBerjalan(db);
    expect(jumlah(db, 'pinjaman_angsuran')).toBe(2);
    const jurnalAwal = jumlah(db, 'jurnal');
    expect(auditIntegritas(db)).toMatchObject({ ok: true, temuan: [] });

    const hasil = hapusPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Salah ketik sisa pokok saat input',
      konfirmasiSaldoAwal: true,
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.boleh).toBe(true);
    expect(hasil.snapshot?.angsuran).toHaveLength(2);
    expect(hasil.snapshot?.pembayaran).toEqual([]);

    expect(getPinjaman(db, ID)).toBeNull();
    expect(listPinjaman(db)).toHaveLength(0);
    // FK cascade membersihkan seluruh jadwal.
    expect(jumlah(db, 'pinjaman_angsuran')).toBe(0);
    // Hard delete tidak membuat jurnal baru.
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);

    const audit = db
      .prepare(
        `SELECT alasan, data_lama_json, ref_type, ref_id
           FROM audit_log WHERE aksi = ?`,
      )
      .get(`PINJAMAN-HAPUS ${ID}`) as
      | {
          alasan: string;
          data_lama_json: string;
          ref_type: string;
          ref_id: string;
        }
      | undefined;
    expect(audit).toBeTruthy();
    expect(audit).toMatchObject({
      alasan: 'Salah ketik sisa pokok saat input',
      ref_type: 'pinjaman',
      ref_id: ID,
    });
    const snapshot = JSON.parse(audit!.data_lama_json) as {
      pinjaman: { id: string; kreditur: string };
      angsuran: { ke: number }[];
      pembayaran: unknown[];
      konfirmasiSaldoAwal: boolean;
      saldoAwal2050SaatHapus: number;
      sisaPokokAwal: number;
      gl2050SaatHapus: number;
    };
    expect(snapshot.pinjaman).toMatchObject({ id: ID, kreditur: 'LPD Uji' });
    expect(snapshot.angsuran.map((a) => a.ke)).toEqual([1, 2]);
    expect(snapshot.pembayaran).toEqual([]);
    expect(snapshot).toMatchObject({
      konfirmasiSaldoAwal: true,
      saldoAwal2050SaatHapus: RP(10_000_000),
      sisaPokokAwal: RP(10_000_000),
      gl2050SaatHapus: RP(10_000_000),
    });

    // T-PJ09: hapus BERJALAN tidak mengoreksi Saldo Awal/GL 2050. Audit
    // integritas wajib mengingatkan kelebihan 2050, bukan lagi "tanpa temuan".
    const auditSetelah = auditIntegritas(db);
    expect(auditSetelah.ok).toBe(false);
    expect(auditSetelah.temuan.map((t) => t.kode)).toContain(
      'PINJAMAN_HAPUS_SALDO_AWAL_BELUM_DIKOREKSI',
    );
    expect(
      auditSetelah.temuan.find(
        (t) => t.kode === 'PINJAMAN_HAPUS_SALDO_AWAL_BELUM_DIKOREKSI',
      )?.pesan,
    ).toMatch(/utang non-LPD/);
  });

  it('menolak bila sudah ada pembayaran, termasuk pembayaran yang sudah dibatalkan', () => {
    const db = fixture();
    const loan = pinjamanBerjalan(db);
    const bayar = bayarAngsuranPinjaman(db, {
      id: 'bayar-1',
      jurnal_id: 'j-bayar-1',
      pinjaman_id: loan.id,
      angsuran_id: loan.angsuran![0].id,
      tanggal: '2025-03-01',
      akun_kas: '1001',
      pokok: RP(1_000_000),
      bunga: 0,
      denda: 0,
    });
    expect(bayar.tersimpan, bayar.errors.join(' ')).toBe(true);

    const hasil = hapusPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Salah ketik kreditur pinjaman',
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/pembayaran|jurnal/i);
    expect(getPinjaman(db, ID)).not.toBeNull();
    expect(jumlah(db, 'pinjaman_bayar')).toBe(1);
  });

  it('menolak bila masih ada jurnal tertaut ke pinjaman', () => {
    const db = fixture();
    const loan = pinjamanBerjalan(db);
    const jurnal = postingJurnal(db, {
      header: {
        id: 'j-yatim',
        tanggal: '2025-03-01',
        no_bukti: 'H-YATIM',
        keterangan: 'Jurnal tertaut uji',
        jenis: 'UMUM',
      },
      baris: [
        { akun_kode: '1001', debit: RP(1_000_000), kredit: 0 },
        { akun_kode: '4008', debit: 0, kredit: RP(1_000_000) },
      ],
    });
    expect(jurnal.tersimpan, jurnal.errors.join(' ')).toBe(true);
    // Simulasikan link pembayaran yatim (baris ada, tetapi bukan alur normal).
    db.prepare(
      `INSERT INTO pinjaman_bayar
         (id, pinjaman_id, angsuran_id, jurnal_id, tanggal, catatan, created_at)
       VALUES (?, ?, ?, ?, ?, '', ?)`,
    ).run(
      'bayar-yatim',
      loan.id,
      loan.angsuran![0].id,
      'j-yatim',
      '2025-03-01',
      '2025-03-01T00:00:00.000Z',
    );

    const hasil = hapusPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Bersihkan pinjaman salah input',
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/jurnal|pembayaran/i);
    expect(getPinjaman(db, ID)).not.toBeNull();
    expect(
      db.prepare("SELECT 1 FROM jurnal WHERE id = 'j-yatim'").get(),
    ).toBeTruthy();
  });

  it('menolak pinjaman mode PENCAIRAN yang punya jurnal pencairan', () => {
    const db = fixture();
    const loan = pinjamanPencairan(db);
    const hasil = hapusPinjamanBerjalan(db, {
      id: loan.id,
      alasan: 'Salah ketik pencairan',
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/pencairan|jurnal/i);
    expect(getPinjaman(db, loan.id)).not.toBeNull();
  });

  it('menolak alasan kurang dari 5 karakter tanpa mengubah data', () => {
    const db = fixture();
    pinjamanBerjalan(db);
    const hasil = hapusPinjamanBerjalan(db, { id: ID, alasan: 'sala' });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/minimal 5 karakter/i);
    expect(getPinjaman(db, ID)).not.toBeNull();
    expect(jumlah(db, 'pinjaman_angsuran')).toBe(2);
  });

  it('menolak pinjaman yang tidak ditemukan', () => {
    const db = fixture();
    const hasil = hapusPinjamanBerjalan(db, {
      id: 'tidak-ada',
      alasan: 'Pinjaman salah input',
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/tidak ditemukan/i);
  });
});
