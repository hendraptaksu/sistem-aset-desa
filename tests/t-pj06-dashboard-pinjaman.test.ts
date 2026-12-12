// T-PJ06 — dashboard: outstanding pinjaman + peringatan angsuran lewat tempo.
//
// Fokus:
// - adapter DB menurunkan jumlah aktif/outstanding/tunggakan dari `listPinjaman`;
// - pinjaman DIBATALKAN tidak ikut, angsuran LUNAS tidak dianggap tunggakan,
//   dan jatuh tempo = hari ini belum lewat;
// - kartu dashboard aman tanpa data pinjaman dan merender peringatan maks. 5.

import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb } from '../src/db/database.js';
import {
  bayarAngsuranPinjaman,
  batalkanPinjaman,
  buatPinjaman,
  getPinjaman,
  listPinjaman,
  ringkasanPinjamanDashboard,
  type PinjamanAngsuranInput,
  type RingkasanPinjamanDashboard,
} from '../src/db/pinjaman.js';
import { postingJurnal } from '../src/db/posting.js';
import { AKUN_MODAL } from '../src/db/coa.js';
import { angsuranPerluDibayar } from '../src/core/pinjamanRingkasan.js';
import { buildDashboardJurnal } from '../src/features/dashboard/dashboard.js';
import { KartuPinjamanDashboard } from '../src/renderer/components/DashboardTab.js';
import { formatRp } from '../src/utils/format.js';
import type { JurnalBarisInput } from '../src/core/types.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const baca = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

const RP = (rupiah: number): number => rupiah * 100;
const SEKARANG = '2026-02-15';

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

const dbTerbuka: Database.Database[] = [];

function dbUji(): Database.Database {
  const db = openDb(':memory:');
  dbTerbuka.push(db);
  const awal = postingJurnal(db, {
    header: {
      id: 'awal-pj06',
      tanggal: '2026-01-01',
      no_bukti: 'SA-PJ06',
      keterangan: 'Saldo awal uji dashboard pinjaman',
      jenis: 'SALDO_AWAL',
    },
    baris: [D('1001', RP(100_000_000)), K(AKUN_MODAL, RP(100_000_000))],
  });
  expect(awal.tersimpan, awal.errors.join(' ')).toBe(true);
  return db;
}

function postPencairan(
  db: Database.Database,
  id: string,
  nominal: number,
): void {
  const hasil = postingJurnal(db, {
    header: {
      id,
      tanggal: '2026-01-02',
      no_bukti: `H-${id}`,
      keterangan: 'Pencairan pinjaman LPD',
      jenis: 'HUTANG',
    },
    baris: [D('1001', nominal), K('2050', nominal)],
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
}

function jadwal(
  rows: Array<[ke: number, jatuhTempo: string, pokok: number, bunga?: number]>,
): PinjamanAngsuranInput[] {
  return rows.map(([ke, jatuh_tempo, pokok, bunga]) => ({
    ke,
    jatuh_tempo,
    pokok,
    bunga: bunga ?? 0,
    catatan: `Angsuran ${ke}`,
  }));
}

function bayarAngsuran(
  db: Database.Database,
  opsi: {
    id: string;
    jurnalId: string;
    pinjamanId: string;
    ke: number;
    tanggal: string;
    pokok: number;
    bunga?: number;
  },
): void {
  const angsuran = getPinjaman(db, opsi.pinjamanId)!.angsuran!.find(
    (a) => a.ke === opsi.ke,
  )!;
  const hasil = bayarAngsuranPinjaman(db, {
    id: opsi.id,
    jurnal_id: opsi.jurnalId,
    pinjaman_id: opsi.pinjamanId,
    angsuran_id: angsuran.id,
    tanggal: opsi.tanggal,
    akun_kas: '1001',
    pokok: opsi.pokok,
    bunga: opsi.bunga ?? 0,
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
}

function buat(
  db: Database.Database,
  input: {
    id: string;
    kreditur: string;
    total: number;
    angsuran: PinjamanAngsuranInput[];
    jurnalPencairanId: string | null;
  },
): void {
  const hasil = buatPinjaman(db, {
    id: input.id,
    kreditur: input.kreditur,
    akun_kas: '1001',
    akun_bunga: '5063',
    pokok_awal: input.total,
    sisa_pokok_awal: input.total,
    tanggal_mulai: '2026-01-01',
    tenor_bulan: input.angsuran.length,
    jurnal_pencairan_id: input.jurnalPencairanId,
    angsuran: input.angsuran,
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
}

function fixture(): Database.Database {
  const db = dbUji();

  // Pinjaman A: angsuran ke-1 lunas, ke-2 & ke-3 lewat tempo, ke-4 tepat
  // hari ini (belum lewat), ke-5 masih akan datang.
  postPencairan(db, 'j-cair-a', RP(15_000_000));
  buat(db, {
    id: 'pj-a',
    kreditur: 'LPD A',
    total: RP(15_000_000),
    jurnalPencairanId: 'j-cair-a',
    angsuran: jadwal([
      [1, '2026-01-05', RP(3_000_000)],
      [2, '2026-01-10', RP(3_000_000)],
      [3, '2026-01-20', RP(3_000_000)],
      [4, '2026-02-15', RP(3_000_000)],
      [5, '2026-03-01', RP(3_000_000)],
    ]),
  });

  const ke1 = getPinjaman(db, 'pj-a')!.angsuran!.find((a) => a.ke === 1)!;
  const bayar = bayarAngsuranPinjaman(db, {
    id: 'pby-a1',
    jurnal_id: 'j-bayar-a1',
    pinjaman_id: 'pj-a',
    angsuran_id: ke1.id,
    tanggal: '2026-01-05',
    akun_kas: '1001',
    pokok: ke1.pokok,
    bunga: 0,
  });
  expect(bayar.tersimpan, bayar.errors.join(' ')).toBe(true);

  // Pinjaman C: aktif mode berjalan, tunggakan di tanggal yang sama dengan A
  // (kreditur 'Amanah' harus tampil lebih dulu pada tanggal yang sama).
  buat(db, {
    id: 'pj-c',
    kreditur: 'Amanah',
    total: RP(1_000_000),
    jurnalPencairanId: null,
    angsuran: jadwal([[1, '2026-01-20', RP(1_000_000)]]),
  });

  // Pinjaman D: seluruh angsuran LUNAS dan outstanding 0; status Lunas sehingga
  // tidak boleh dihitung aktif walau baris jadwalnya punya tanggal lewat.
  postPencairan(db, 'j-cair-d', RP(2_000_000));
  buat(db, {
    id: 'pj-d',
    kreditur: 'LPD D Lunas',
    total: RP(2_000_000),
    jurnalPencairanId: 'j-cair-d',
    angsuran: jadwal([[1, '2026-01-30', RP(2_000_000)]]),
  });
  bayarAngsuran(db, {
    id: 'pby-d1',
    jurnalId: 'j-bayar-d1',
    pinjamanId: 'pj-d',
    ke: 1,
    tanggal: '2026-01-30',
    pokok: RP(2_000_000),
  });

  // Pinjaman E: pokok lunas tetapi bunga belum. Outstanding pokok 0, status
  // tetap Aktif dan tunggakan harus membawa sisa bunga (T-PJ12).
  postPencairan(db, 'j-cair-e', RP(1_000_000));
  buat(db, {
    id: 'pj-e',
    kreditur: 'LPD E Bunga',
    total: RP(1_000_000),
    jurnalPencairanId: 'j-cair-e',
    angsuran: jadwal([[1, '2026-02-01', RP(1_000_000), RP(100_000)]]),
  });
  bayarAngsuran(db, {
    id: 'pby-e1',
    jurnalId: 'j-bayar-e1',
    pinjamanId: 'pj-e',
    ke: 1,
    tanggal: '2026-01-10',
    pokok: RP(1_000_000),
  });

  // Pinjaman B: pencairan yang kemudian dibatalkan; tidak boleh ikut dihitung.
  postPencairan(db, 'j-cair-b', RP(4_000_000));
  buat(db, {
    id: 'pj-b',
    kreditur: 'Koperasi Batal',
    total: RP(4_000_000),
    jurnalPencairanId: 'j-cair-b',
    angsuran: jadwal([[1, '2026-01-05', RP(4_000_000)]]),
  });
  const batal = batalkanPinjaman(db, {
    id: 'pj-b',
    alasan: 'Pencairan uji dibatalkan',
  });
  expect(batal.tersimpan, batal.errors.join(' ')).toBe(true);

  return db;
}

afterEach(() => {
  for (const db of dbTerbuka.splice(0)) {
    try {
      db.close();
    } catch {
      /* sudah ditutup test */
    }
  }
});

describe('T-PJ06 — ringkasan pinjaman dashboard (adapter DB)', () => {
  it('menghitung pinjaman aktif, outstanding, dan tunggakan tanpa DIBATALKAN', () => {
    const db = fixture();
    expect(getPinjaman(db, 'pj-b')?.status).toBe('DIBATALKAN');

    const ringkasan = ringkasanPinjamanDashboard(db, { sekarang: SEKARANG });

    expect(ringkasan.jumlah_aktif).toBe(3);
    // A: 15jt − 3jt (angsuran ke-1 lunas) = 12jt; C: 1jt; E: pokok 0.
    // D (Lunas) tidak dihitung walau sebelumnya punya pokok 2jt.
    expect(ringkasan.outstanding).toBe(RP(13_000_000));
    expect(ringkasan.jumlah_angsuran_lewat).toBe(4);
    expect(ringkasan.angsuran_lewat.map((a) => [a.kreditur, a.ke, a.jatuh_tempo])).toEqual([
      ['LPD A', 2, '2026-01-10'],
      ['Amanah', 1, '2026-01-20'],
      ['LPD A', 3, '2026-01-20'],
      ['LPD E Bunga', 1, '2026-02-01'],
    ]);
    expect(ringkasan.angsuran_lewat[0]).toMatchObject({
      pinjaman_id: 'pj-a',
      kreditur: 'LPD A',
      ke: 2,
      jatuh_tempo: '2026-01-10',
      pokok: RP(3_000_000),
      sisa_pokok: RP(3_000_000),
      sisa_bunga: 0,
    });
    expect(ringkasan.angsuran_lewat[1]).toMatchObject({
      pinjaman_id: 'pj-c',
      kreditur: 'Amanah',
      ke: 1,
      sisa_pokok: RP(1_000_000),
      sisa_bunga: 0,
    });
    // T-PJ12: tunggakan bunga tetap tampil walau sisa pokok sudah 0.
    expect(ringkasan.angsuran_lewat[3]).toMatchObject({
      pinjaman_id: 'pj-e',
      kreditur: 'LPD E Bunga',
      sisa_pokok: 0,
      sisa_bunga: RP(100_000),
    });

    // Test silang: baris dashboard harus ada di Perlu dibayar dengan sisa sama.
    const perlu = angsuranPerluDibayar(listPinjaman(db), SEKARANG);
    const kunciPerlu = new Map(
      perlu.map((b) => [`${b.pinjaman.id}:${b.angsuran.ke}`, b]),
    );
    for (const a of ringkasan.angsuran_lewat) {
      const baris = kunciPerlu.get(`${a.pinjaman_id}:${a.ke}`);
      expect(baris, `${a.pinjaman_id}:${a.ke}`).toBeDefined();
      expect(baris!.sisaPokok).toBe(a.sisa_pokok);
      expect(baris!.sisaBunga).toBe(a.sisa_bunga);
    }
  });

  it('tidak menghitung angsuran LUNAS, tanggal hari ini, atau pinjaman batal', () => {
    const db = fixture();
    const ringkasan = ringkasanPinjamanDashboard(db, { sekarang: SEKARANG });

    // Ke-1 A sudah LUNAS walau jatuh temponya lewat.
    expect(
      ringkasan.angsuran_lewat.some(
        (a) => a.pinjaman_id === 'pj-a' && a.ke === 1,
      ),
    ).toBe(false);
    // Jatuh tempo tepat hari ini (A ke-4) belum dianggap lewat.
    expect(
      ringkasan.angsuran_lewat.some((a) => a.jatuh_tempo === SEKARANG),
    ).toBe(false);
    // Pinjaman DIBATALKAN tidak menyumbang jumlah, outstanding, atau tunggakan.
    expect(
      ringkasan.angsuran_lewat.some((a) => a.kreditur === 'Koperasi Batal'),
    ).toBe(false);
    // T-PJ12: pinjaman Lunas juga tidak dihitung, termasuk tunggakan lamanya.
    expect(
      ringkasan.angsuran_lewat.some((a) => a.pinjaman_id === 'pj-d'),
    ).toBe(false);
    expect(ringkasan.angsuran_lewat.every((a) => a.jatuh_tempo < SEKARANG)).toBe(
      true,
    );
  });

  it('DB kosong mengembalikan nol dan daftar tunggakan kosong', () => {
    const db = openDb(':memory:');
    dbTerbuka.push(db);
    expect(ringkasanPinjamanDashboard(db, { sekarang: SEKARANG })).toEqual({
      jumlah_aktif: 0,
      outstanding: 0,
      angsuran_lewat: [],
      jumlah_angsuran_lewat: 0,
    });
  });
});

describe('T-PJ06 — kartu dashboard pinjaman', () => {
  const tunggakan = Array.from({ length: 7 }, (_, i) => ({
    pinjaman_id: `pj-${i + 1}`,
    kreditur: `Kreditur ${i + 1}`,
    ke: i + 1,
    jatuh_tempo: `2026-01-${String(i + 1).padStart(2, '0')}`,
    pokok: RP(1_000_000),
    sisa_pokok: RP(500_000),
    sisa_bunga: 0,
  }));
  const ringkasan: RingkasanPinjamanDashboard = {
    jumlah_aktif: 2,
    outstanding: RP(13_000_000),
    angsuran_lewat: tunggakan,
    jumlah_angsuran_lewat: tunggakan.length,
  };

  it('menampilkan outstanding, jumlah aktif, peringatan maks. 5, dan tombol', () => {
    const html = renderToStaticMarkup(
      createElement(KartuPinjamanDashboard, {
        pinjaman: ringkasan,
        onBukaTab: () => undefined,
      }),
    );
    expect(html).toContain('Pinjaman LPD');
    expect(html).toContain(formatRp(RP(13_000_000)));
    expect(html).toContain('2 pinjaman aktif');
    expect(html).toContain('role="alert"');
    expect(html).toContain('data-testid="peringatan-angsuran-pinjaman"');
    expect(html).toContain('7 angsuran lewat jatuh tempo.');
    expect((html.match(/<li/g) ?? []).length).toBe(5);
    expect(html).toContain('Kreditur 1');
    expect(html).toContain('Kreditur 5');
    expect(html).not.toContain('Kreditur 6');
    expect(html).toContain('…dan 2 lainnya.');
    expect(html).toContain('Buka Pinjaman LPD');
  });

  it('T-PJ12: menampilkan sisa bunga dan tidak menulis sisa Rp 0 untuk tunggakan bunga', () => {
    const html = renderToStaticMarkup(
      createElement(KartuPinjamanDashboard, {
        pinjaman: {
          ...ringkasan,
          angsuran_lewat: [
            { ...tunggakan[0]!, sisa_pokok: 0, sisa_bunga: RP(100_000) },
          ],
          jumlah_angsuran_lewat: 1,
        },
        onBukaTab: () => undefined,
      }),
    );
    expect(html).toContain(`sisa ${formatRp(RP(100_000))}`);
    expect(html).toContain(`pokok ${formatRp(0)}`);
    expect(html).toContain(`bunga ${formatRp(RP(100_000))}`);
    expect(html).not.toContain(`sisa ${formatRp(0)}`);
  });

  it('tanpa data pinjaman tetap aman: nol dan tanpa peringatan', () => {
    const html = renderToStaticMarkup(
      createElement(KartuPinjamanDashboard, {
        onBukaTab: () => undefined,
      }),
    );
    expect(html).toContain('Pinjaman LPD');
    expect(html).toContain(formatRp(0));
    expect(html).toContain('0 pinjaman aktif');
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('data-testid="peringatan-angsuran-pinjaman"');
  });

  it('tidak menampilkan peringatan bila tidak ada tunggakan', () => {
    const html = renderToStaticMarkup(
      createElement(KartuPinjamanDashboard, {
        pinjaman: { ...ringkasan, angsuran_lewat: [], jumlah_angsuran_lewat: 0 },
        onBukaTab: () => undefined,
      }),
    );
    expect(html).toContain(formatRp(RP(13_000_000)));
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('lewat jatuh tempo.');
  });

  it('builder murni tidak mengisi pinjaman; main yang menempelkan', () => {
    const dasar = buildDashboardJurnal([], [], SEKARANG, {
      sekarang: SEKARANG,
    });
    expect(dasar.pinjaman).toBeUndefined();

    const DASHBOARD = baca('src/features/dashboard/dashboard.ts');
    const IPC = baca('src/main/ipc.ts');
    const TAB = baca('src/renderer/components/DashboardTab.tsx');
    expect(DASHBOARD).toContain('pinjaman?: RingkasanPinjamanDashboard');
    expect(DASHBOARD).toContain("from '../../db/pinjaman.js'");
    expect(IPC).toContain('ringkasanPinjamanDashboard(deps.db()');
    expect(IPC).toContain('sekarang: tanggalSekarang()');
    expect(TAB).toContain("| 'pinjaman'");
    expect(TAB).toContain("onBukaTab('pinjaman')");
  });
});
