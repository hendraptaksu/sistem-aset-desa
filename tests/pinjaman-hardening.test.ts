// T-PJ16 — hardening API pustaka pinjaman.
//
// Fokus:
// - `buatPinjaman` hanya menerima jurnal pencairan D kas pinjaman / K 2050
//   sebesar pokok awal dan bertanggal tanggal mulai;
// - jalur UI `simpanPinjamanLpd` (builder jurnal internal) tetap lulus;
// - `tautkanPembayaran` menolak bunga/denda negatif, kredit BEBAN, dan jenis
//   jurnal selain HUTANG/BAYAR/UMUM;
// - tanggal mulai di masa depan ditolak di service dengan `sekarang`
//   deterministik untuk test.

import { afterEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../src/db/database.js';
import { simpanSaldoAwal } from '../src/db/saldoAwal.js';
import {
  AKUN_BUNGA_PINJAMAN_DEFAULT,
  AKUN_DENDA_PINJAMAN_DEFAULT,
  buatPinjaman,
  simpanPinjamanLpd,
  tautkanPembayaran,
  type BuatPinjamanInput,
} from '../src/db/pinjaman.js';
import { auditIntegritas } from '../src/db/integritas.js';
import type { JurnalBarisInput } from '../src/core/types.js';

const RP = (rupiah: number): number => rupiah * 100;
const D = (akun: string, nominal: number): JurnalBarisInput => ({
  akun_kode: akun,
  debit: nominal,
  kredit: 0,
});
const K = (akun: string, nominal: number): JurnalBarisInput => ({
  akun_kode: akun,
  debit: 0,
  kredit: nominal,
});

const dbs: Database.Database[] = [];
afterEach(() => dbs.splice(0).forEach((db) => db.close()));

function dbKas(): Database.Database {
  const db = openDb(':memory:');
  dbs.push(db);
  expect(
    simpanSaldoAwal(db, {
      header: {
        id: 'awal',
        tanggal: '2025-01-01',
        jenis: 'SALDO_AWAL',
        keterangan: 'Kas awal uji T-PJ16',
      },
      baris: [
        { akun_kode: '1001', debit: RP(100_000_000), kredit: 0 },
        { akun_kode: '3000', debit: 0, kredit: RP(100_000_000) },
      ],
    }).tersimpan,
  ).toBe(true);
  return db;
}

/**
 * Seed jurnal langsung (tanpa posting layer) agar test guard pustaka tidak
 * bergantung pada aturan bentuk jurnal UI. Semua akun/baris tetap valid.
 */
function insJurnal(
  db: Database.Database,
  id: string,
  jenis: string,
  tanggal: string,
  baris: JurnalBarisInput[],
  reversalOf: string | null = null,
): void {
  db.prepare(
    `INSERT INTO jurnal
       (id, tanggal, no_bukti, keterangan, jenis, grup_id, reversal_of, created_at)
     VALUES (?, ?, '', 'Uji T-PJ16', ?, ?, ?, ?)`,
  ).run(id, tanggal, jenis, id, reversalOf, `${tanggal}T00:00:00.000Z`);
  const insBaris = db.prepare(
    `INSERT INTO jurnal_baris (jurnal_id, akun_kode, debit, kredit, keterangan)
     VALUES (?, ?, ?, ?, '')`,
  );
  for (const b of baris)
    insBaris.run(id, b.akun_kode, b.debit, b.kredit);
}

function inputPencairan(
  overrides: Partial<BuatPinjamanInput> = {},
): BuatPinjamanInput {
  const total = RP(10_000_000);
  return {
    id: 'pjr-hardening',
    kreditur: 'LPD Uji T-PJ16',
    akun_kas: '1001',
    akun_bunga: AKUN_BUNGA_PINJAMAN_DEFAULT,
    pokok_awal: total,
    sisa_pokok_awal: total,
    tanggal_mulai: '2025-02-01',
    tenor_bulan: 1,
    jurnal_pencairan_id: null,
    angsuran: [
      {
        ke: 1,
        jatuh_tempo: '2025-03-01',
        pokok: total,
        bunga: RP(100_000),
      },
    ],
    ...overrides,
  };
}

function pinjamanUji(db: Database.Database) {
  const total = RP(10_000_000);
  const hasil = simpanPinjamanLpd(db, {
    id: 'pjr-hardening',
    mode: 'PENCAIRAN',
    kreditur: 'LPD Uji T-PJ16',
    tanggal: '2025-02-01',
    akunKas: '1001',
    akunBunga: AKUN_BUNGA_PINJAMAN_DEFAULT,
    pokok: total,
    tenor: 1,
    angsuran: [
      {
        ke: 1,
        jatuh_tempo: '2025-03-01',
        pokok: total,
        bunga: RP(100_000),
      },
    ],
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
  return hasil.pinjaman!;
}

function jurnalBayar(
  db: Database.Database,
  id: string,
  jenis = 'HUTANG',
): void {
  insJurnal(db, id, jenis, '2025-03-01', [
    D('2050', RP(1_000_000)),
    K('1001', RP(1_000_000)),
  ]);
}

describe('T-PJ16 — validasi jurnal pencairan di buatPinjaman', () => {
  it('menolak D 4008 / K 2050 dan menerima D kas / K 2050', () => {
    const db = dbKas();
    insJurnal(db, 'j-cair-salah', 'HUTANG', '2025-02-01', [
      D('4008', RP(10_000_000)),
      K('2050', RP(10_000_000)),
    ]);
    const salah = buatPinjaman(
      db,
      inputPencairan({ jurnal_pencairan_id: 'j-cair-salah' }),
    );
    expect(salah.tersimpan).toBe(false);
    const pesan = salah.errors.join(' ');
    expect(pesan).toContain('4008');
    expect(pesan).toContain('Rp 10.000.000');
    expect(pesan).toMatch(/D kas \/ K 2050/);

    insJurnal(db, 'j-cair-benar', 'HUTANG', '2025-02-01', [
      D('1001', RP(10_000_000)),
      K('2050', RP(10_000_000)),
    ]);
    const benar = buatPinjaman(
      db,
      inputPencairan({ jurnal_pencairan_id: 'j-cair-benar' }),
    );
    expect(benar.tersimpan, benar.errors.join(' ')).toBe(true);
    expect(benar.pinjaman?.jurnal_pencairan_id).toBe('j-cair-benar');
  });

  it('menolak nominal kas/2050 yang tidak sama dengan pokok awal', () => {
    const db = dbKas();
    insJurnal(db, 'j-cair-kurang', 'HUTANG', '2025-02-01', [
      D('1001', RP(9_000_000)),
      K('2050', RP(9_000_000)),
    ]);
    const hasil = buatPinjaman(
      db,
      inputPencairan({ jurnal_pencairan_id: 'j-cair-kurang' }),
    );
    expect(hasil.tersimpan).toBe(false);
    const pesan = hasil.errors.join(' ');
    expect(pesan).toContain('Rp 9.000.000');
    expect(pesan).toContain('Rp 10.000.000');
    expect(pesan).toMatch(/debit neto akun kas/);
    expect(pesan).toMatch(/kredit neto 2050/);
  });

  it('menolak tanggal jurnal berbeda dan akun kas jurnal bukan akun_kas pinjaman', () => {
    const db = dbKas();
    insJurnal(db, 'j-cair-tanggal', 'HUTANG', '2025-02-02', [
      D('1001', RP(10_000_000)),
      K('2050', RP(10_000_000)),
    ]);
    const bedaTanggal = buatPinjaman(
      db,
      inputPencairan({ jurnal_pencairan_id: 'j-cair-tanggal' }),
    );
    expect(bedaTanggal.tersimpan).toBe(false);
    expect(bedaTanggal.errors.join(' ')).toMatch(
      /2025-02-02.*2025-02-01/,
    );

    insJurnal(db, 'j-cair-kas-lain', 'HUTANG', '2025-02-01', [
      D('1014', RP(10_000_000)),
      K('2050', RP(10_000_000)),
    ]);
    const kasLain = buatPinjaman(
      db,
      inputPencairan({ jurnal_pencairan_id: 'j-cair-kas-lain' }),
    );
    expect(kasLain.tersimpan).toBe(false);
    expect(kasLain.errors.join(' ')).toMatch(
      /akun kas lain.*1001.*1014|1014.*akun kas/i,
    );
  });

  it('jalur UI PENCAIRAN normal tetap lulus dan audit tidak menemukan jadwal', () => {
    const db = dbKas();
    pinjamanUji(db);
    expect(auditIntegritas(db)).toMatchObject({ ok: true, temuan: [] });
  });
});

describe('T-PJ16 — validasi tautkanPembayaran', () => {
  it('hanya menerima jenis HUTANG, BAYAR, dan UMUM', () => {
    const db = dbKas();
    pinjamanUji(db);
    for (const jenis of ['HUTANG', 'BAYAR', 'UMUM'] as const) {
      jurnalBayar(db, `j-bayar-${jenis}`, jenis);
      const hasil = tautkanPembayaran(db, {
        id: `pby-${jenis}`,
        pinjaman_id: 'pjr-hardening',
        jurnal_id: `j-bayar-${jenis}`,
      });
      expect(hasil.tersimpan, `${jenis}: ${hasil.errors.join(' ')}`).toBe(true);
    }
  });

  it('menolak jenis SALDO_AWAL, PANJAR, TRANSFER, PIUTANG, TERIMA, dan REVERSAL', () => {
    const db = dbKas();
    pinjamanUji(db);
    // SALDO_AWAL memakai jurnal pembukaan yang sudah ada (unik per DB).
    for (const jenis of ['PANJAR', 'TRANSFER', 'PIUTANG', 'TERIMA'] as const) {
      jurnalBayar(db, `j-tolak-${jenis}`, jenis);
    }
    // REVERSAL wajib punya jurnal asli (trigger skema); barisnya cermin asli.
    jurnalBayar(db, 'j-asal-reversal', 'HUTANG');
    insJurnal(
      db,
      'j-tolak-REVERSAL',
      'REVERSAL',
      '2025-03-02',
      [D('1001', RP(1_000_000)), K('2050', RP(1_000_000))],
      'j-asal-reversal',
    );
    const daftar: [jenis: string, jurnalId: string][] = [
      ['SALDO_AWAL', 'awal'],
      ['PANJAR', 'j-tolak-PANJAR'],
      ['TRANSFER', 'j-tolak-TRANSFER'],
      ['PIUTANG', 'j-tolak-PIUTANG'],
      ['TERIMA', 'j-tolak-TERIMA'],
      ['REVERSAL', 'j-tolak-REVERSAL'],
    ];
    for (const [jenis, jurnalId] of daftar) {
      const hasil = tautkanPembayaran(db, {
        pinjaman_id: 'pjr-hardening',
        jurnal_id: jurnalId,
      });
      expect(hasil.tersimpan, jenis).toBe(false);
      expect(hasil.errors.join(' '), jenis).toContain(jenis);
      expect(hasil.errors.join(' '), jenis).toMatch(/HUTANG, BAYAR, atau UMUM/);
    }
  });

  it('menolak bunga negatif (kredit akun bunga)', () => {
    const db = dbKas();
    pinjamanUji(db);
    insJurnal(db, 'j-bunga-negatif', 'HUTANG', '2025-03-01', [
      D('2050', RP(1_000_000)),
      K(AKUN_BUNGA_PINJAMAN_DEFAULT, RP(100_000)),
      K('1001', RP(900_000)),
    ]);
    const hasil = tautkanPembayaran(db, {
      pinjaman_id: 'pjr-hardening',
      jurnal_id: 'j-bunga-negatif',
    });
    expect(hasil.tersimpan).toBe(false);
    const pesan = hasil.errors.join(' ');
    expect(pesan).toMatch(/bunga.*negatif/i);
    expect(pesan).toContain('Rp 100.000');
    expect(pesan).toMatch(/mengkredit akun bunga/i);
  });

  it('menolak denda negatif (kredit akun BEBAN)', () => {
    const db = dbKas();
    pinjamanUji(db);
    insJurnal(db, 'j-denda-negatif', 'HUTANG', '2025-03-01', [
      D('2050', RP(1_000_000)),
      K(AKUN_DENDA_PINJAMAN_DEFAULT, RP(100_000)),
      K('1001', RP(900_000)),
    ]);
    const hasil = tautkanPembayaran(db, {
      pinjaman_id: 'pjr-hardening',
      jurnal_id: 'j-denda-negatif',
    });
    expect(hasil.tersimpan).toBe(false);
    const pesan = hasil.errors.join(' ');
    expect(pesan).toMatch(/denda.*negatif/i);
    expect(pesan).toContain('Rp 100.000');
  });

  it('menolak kredit BEBAN walau denda neto nol karena ada debit beban lain', () => {
    const db = dbKas();
    pinjamanUji(db);
    insJurnal(db, 'j-kredit-beban', 'HUTANG', '2025-03-01', [
      D('2050', RP(1_000_000)),
      D('5040', RP(100_000)),
      K(AKUN_DENDA_PINJAMAN_DEFAULT, RP(100_000)),
      K('1001', RP(1_000_000)),
    ]);
    const hasil = tautkanPembayaran(db, {
      pinjaman_id: 'pjr-hardening',
      jurnal_id: 'j-kredit-beban',
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/mengkredit akun bunga\/BEBAN/i);
    expect(hasil.errors.join(' ')).toContain('5050');
  });

  it('data lama yang sudah tertaut tetap terbaca (guard hanya tautan baru)', () => {
    const db = dbKas();
    pinjamanUji(db);
    // Tautan lama bertipe SALDO_AWAL (tidak mungkin dibuat lagi lewat guard).
    db.prepare(
      `INSERT INTO pinjaman_bayar
         (id, pinjaman_id, angsuran_id, jurnal_id, tanggal, catatan, created_at)
       VALUES ('pby-lama', 'pjr-hardening', NULL, 'awal', '2025-03-01', '', ?)`,
    ).run('2025-03-01T00:00:00.000Z');
    const pinjaman = db
      .prepare('SELECT jurnal_id FROM pinjaman_bayar WHERE id = ?')
      .get('pby-lama') as { jurnal_id: string };
    expect(pinjaman.jurnal_id).toBe('awal');
  });
});

describe('T-PJ16 — tanggal mulai di masa depan', () => {
  it('menolak buatPinjaman bertanggal besok dengan sekarang eksplisit', () => {
    const db = dbKas();
    const hasil = buatPinjaman(
      db,
      inputPencairan({
        tanggal_mulai: '2026-12-13',
        angsuran: [
          {
            ke: 1,
            jatuh_tempo: '2026-12-13',
            pokok: RP(10_000_000),
            bunga: 0,
          },
        ],
      }),
      { sekarang: '2026-12-12' },
    );
    expect(hasil.tersimpan).toBe(false);
    const pesan = hasil.errors.join(' ');
    expect(pesan).toMatch(/masa depan/i);
    expect(pesan).toContain('2026-12-13');
    expect(pesan).toContain('2026-12-12');
  });

  it('menolak simpanPinjamanLpd BERJALAN bertanggal besok', () => {
    const db = dbKas();
    const hasil = simpanPinjamanLpd(
      db,
      {
        mode: 'BERJALAN',
        kreditur: 'LPD Uji T-PJ16',
        tanggal: '2026-12-13',
        akunKas: '1001',
        sisaPokok: RP(1_000_000),
        tenor: 1,
        angsuran: [
          {
            ke: 1,
            jatuh_tempo: '2026-12-13',
            pokok: RP(1_000_000),
            bunga: 0,
          },
        ],
      },
      { sekarang: '2026-12-12' },
    );
    expect(hasil.tersimpan).toBe(false);
    const pesan = hasil.errors.join(' ');
    expect(pesan).toMatch(/masa depan/i);
    expect(pesan).toContain('2026-12-13');
    expect(pesan).toContain('2026-12-12');
  });
});
