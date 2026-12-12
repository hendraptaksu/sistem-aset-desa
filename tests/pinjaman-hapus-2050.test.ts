// T-PJ09 — hapus pinjaman BERJALAN harus menjaga/menjelaskan Saldo Awal 2050.
//
// Fokus:
// - tanpa konfirmasi Saldo Awal, hapus ditolak bila sisa pokok > 0 dan
//   Saldo Awal 2050 > 0;
// - dengan konfirmasi + alasan, hapus berhasil tanpa jurnal baru dan GL 2050
//   tetap sama;
// - audit `PINJAMAN-HAPUS` menyimpan snapshot 2050 + konfirmasi;
// - audit integritas memunculkan temuan non-blok
//   `PINJAMAN_HAPUS_SALDO_AWAL_BELUM_DIKOREKSI` sampai ada pinjaman pengganti.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../src/db/database.js';
import { simpanSaldoAwal } from '../src/db/saldoAwal.js';
import {
  getPinjaman,
  hapusPinjamanBerjalan,
  simpanPinjamanLpd,
} from '../src/db/pinjaman.js';
import {
  rekonsiliasiGl2050,
  saldoAwal2050,
} from '../src/db/pinjamanRekonsiliasi.js';
import { auditIntegritas } from '../src/db/integritas.js';
import { previewTutupBuku } from '../src/db/tutup.js';

const RP = (n: number) => n * 100;
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const baca = (path: string): string => readFileSync(`${ROOT}${path}`, 'utf8');

const dbs: Database.Database[] = [];
afterEach(() => dbs.splice(0).forEach((db) => db.close()));

const ID = 'loan-berjalan-2050';
const KODE = 'PINJAMAN_HAPUS_SALDO_AWAL_BELUM_DIKOREKSI';

/** Saldo Awal 2050 sengaja pas sebesar pinjaman agar kelebihan terlihat jelas. */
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
        { akun_kode: '2050', debit: 0, kredit: RP(5_000_000) },
        { akun_kode: '3000', debit: 0, kredit: RP(15_000_000) },
      ],
    }).tersimpan,
  ).toBe(true);
  return db;
}

function pinjamanBerjalan(db: Database.Database, id = ID) {
  const hasil = simpanPinjamanLpd(db, {
    id,
    mode: 'BERJALAN',
    kreditur: 'LPD Uji 2050',
    tanggal: '2025-02-01',
    akunKas: '1001',
    sisaPokok: RP(5_000_000),
    tenor: 1,
    angsuran: [
      {
        ke: 1,
        jatuh_tempo: '2025-03-01',
        pokok: RP(5_000_000),
        bunga: RP(100_000),
      },
    ],
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
  return hasil.pinjaman!;
}

function jumlah(db: Database.Database, tabel: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get() as { n: number }).n;
}

function kodeTemuan(db: Database.Database): string[] {
  return auditIntegritas(db).temuan.map((t) => t.kode);
}

function auditHapus(db: Database.Database) {
  return db
    .prepare(
      `SELECT alasan, data_lama_json, data_baru_json, ref_type, ref_id
         FROM audit_log WHERE aksi = ?`,
    )
    .get(`PINJAMAN-HAPUS ${ID}`) as
    | {
        alasan: string;
        data_lama_json: string;
        data_baru_json: string;
        ref_type: string;
        ref_id: string;
      }
    | undefined;
}

describe('T-PJ09 — hapus BERJALAN dan Saldo Awal 2050', () => {
  it('menolak hapus tanpa konfirmasi Saldo Awal dan tidak mengubah data', () => {
    const db = fixture();
    pinjamanBerjalan(db);
    const jurnalAwal = jumlah(db, 'jurnal');

    const hasil = hapusPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Salah ketik sisa pokok saat input',
    });

    expect(hasil.tersimpan).toBe(false);
    expect(hasil.boleh).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/konfirmasi|Saldo Awal/i);
    expect(getPinjaman(db, ID)).not.toBeNull();
    expect(jumlah(db, 'pinjaman_angsuran')).toBe(1);
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);
    expect(auditHapus(db)).toBeUndefined();
  });

  it('hapus dengan konfirmasi berhasil, GL 2050 tetap, dan audit menyimpan snapshot 2050', () => {
    const db = fixture();
    pinjamanBerjalan(db);
    const jurnalAwal = jumlah(db, 'jurnal');
    const saldoAwalSebelum = saldoAwal2050(db);
    const glSebelum = rekonsiliasiGl2050(db).gl_2050;

    const hasil = hapusPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Salah ketik sisa pokok saat input',
      konfirmasiSaldoAwal: true,
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.boleh).toBe(true);
    expect(hasil.snapshot).toMatchObject({
      konfirmasiSaldoAwal: true,
      saldoAwal2050SaatHapus: saldoAwalSebelum,
      sisaPokokAwal: RP(5_000_000),
      gl2050SaatHapus: glSebelum,
    });

    // Hard delete tidak membuat/mengubah jurnal dan tidak menyentuh 2050.
    expect(getPinjaman(db, ID)).toBeNull();
    expect(jumlah(db, 'jurnal')).toBe(jurnalAwal);
    expect(saldoAwal2050(db)).toBe(saldoAwalSebelum);
    expect(rekonsiliasiGl2050(db).gl_2050).toBe(glSebelum);
    expect(glSebelum).toBe(RP(5_000_000));

    const audit = auditHapus(db);
    expect(audit).toBeTruthy();
    expect(audit).toMatchObject({ ref_type: 'pinjaman', ref_id: ID });
    expect(JSON.parse(audit!.data_baru_json)).toMatchObject({ dihapus: true });
    expect(JSON.parse(audit!.data_lama_json)).toMatchObject({
      pinjaman: { id: ID, sisa_pokok_awal: RP(5_000_000) },
      konfirmasiSaldoAwal: true,
      saldoAwal2050SaatHapus: saldoAwalSebelum,
      sisaPokokAwal: RP(5_000_000),
      gl2050SaatHapus: glSebelum,
    });
  });

  it('memunculkan temuan non-blok setelah 2050 tidak lagi punya atribusi', () => {
    const db = fixture();
    pinjamanBerjalan(db);
    expect(kodeTemuan(db)).not.toContain(KODE);

    const hasil = hapusPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Salah ketik sisa pokok saat input',
      konfirmasiSaldoAwal: true,
    });
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);

    const audit = auditIntegritas(db);
    expect(audit.ok).toBe(false);
    const temuan = audit.temuan.find((t) => t.kode === KODE);
    expect(temuan).toBeTruthy();
    expect(temuan!.pesan).toMatch(/utang non-LPD/);
    expect(temuan!.pesan).toMatch(/Wizard Koreksi Saldo Awal/);
    expect(temuan!.detail).toMatchObject({
      pinjaman_id: ID,
      sisa_pokok_awal: RP(5_000_000),
      gl_2050: RP(5_000_000),
      outstanding_pinjaman: 0,
      selisih: RP(5_000_000),
    });

    // Temuan kontrol tidak memblokir kunci periode.
    const preview = previewTutupBuku(db, 2025);
    expect(preview.temuanIntegritas.map((t) => t.kode)).toContain(KODE);
    expect(preview.boleh).toBe(true);
  });

  it('temuan hilang setelah pinjaman pengganti mengembalikan atribusi 2050', () => {
    const db = fixture();
    pinjamanBerjalan(db);
    expect(
      hapusPinjamanBerjalan(db, {
        id: ID,
        alasan: 'Salah ketik sisa pokok saat input',
        konfirmasiSaldoAwal: true,
      }).tersimpan,
    ).toBe(true);
    expect(kodeTemuan(db)).toContain(KODE);

    pinjamanBerjalan(db, 'loan-pengganti');
    expect(rekonsiliasiGl2050(db)).toMatchObject({
      gl_2050: RP(5_000_000),
      outstanding_pinjaman: RP(5_000_000),
      selisih: 0,
    });
    expect(kodeTemuan(db)).not.toContain(KODE);
  });
});

describe('T-PJ09 — kontrak UI/IPC/dokumentasi', () => {
  it('modal hapus menampilkan nominal 2050 dan peringatan eksplisit', () => {
    const UI = baca('src/renderer/components/pinjaman/ModalHapusBerjalan.tsx');
    expect(UI).toContain('sisa_pokok_awal');
    expect(UI).toContain('saldo_awal_2050');
    expect(UI).toContain('gl_2050');
    expect(UI).toContain('GL 2050 saat ini');
    expect(UI).toContain('Saldo Awal 2050');
    expect(UI).toMatch(/Saldo Awal 2050[\s\S]*tidak[\s\S]*berubah/);
    expect(UI).toContain('Wizard Koreksi Saldo Awal');
    expect(UI).toContain('type="checkbox"');
  });

  it('IPC/validasi meneruskan field konfirmasi Saldo Awal', () => {
    const VALIDATION = baca('src/main/validation.ts');
    expect(VALIDATION).toContain('konfirmasiSaldoAwal');
    expect(VALIDATION).toContain('validasiBentukInfoHapusPinjaman');

    const IPC = baca('src/main/ipc.ts');
    expect(IPC).toContain("'pinjaman:info-hapus'");
    expect(IPC).toContain('saldoAwal2050(deps.db())');
    expect(IPC).toContain('rekonsiliasiGl2050(deps.db()).gl_2050');
    expect(IPC).toContain('validasiBentukHapusPinjamanBerjalan');

    const API = baca('src/renderer/lib/api.ts');
    expect(API).toContain('pinjamanInfoHapus');
    expect(API).toContain('konfirmasiSaldoAwal');
  });

  it('dokumen dan daftar temuan menyebut peringatan 2050', () => {
    const PENGGUNA = baca('docs/panduan-pengguna.md');
    expect(PENGGUNA).toMatch(/Saldo Awal 2050[\s\S]*tidak[\s\S]*berubah/i);
    expect(PENGGUNA).toContain('Wizard Koreksi Saldo Awal');

    const PEMERIKSAAN = baca('docs/panduan-pemeriksaan.md');
    expect(PEMERIKSAAN).toContain('PINJAMAN-HAPUS');
    expect(PEMERIKSAAN).toContain(KODE);
    expect(PEMERIKSAAN).toMatch(/utang non-LPD/i);

    const PRINSIP = baca('docs/prinsip-akuntansi.md');
    expect(PRINSIP).toContain('PINJAMAN-HAPUS');
    expect(PRINSIP).toContain(KODE);

    const TUTUP = baca('src/db/tutup.ts');
    expect(TUTUP).toContain(KODE);
  });
});
