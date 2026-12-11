// P0-5: mesin laporan double-entry (murni) + adapter DB.
// Skenario manual: modal 10jt, parkir 5jt, upakara 2jt, panjar 5jt
// (realisasi 4,5jt + sisa 0,5jt), piutang 1jt, hutang 3jt (bayar 1jt),
// transfer 0,5jt pada 2025; lalu transaksi 2026 untuk laba berjalan.
//
// Semua nominal SEN. Angka harapan dihitung manual, bukan dari fungsi lain.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb } from '../src/db/database.js';
import { insertJurnalTervalidasi } from '../src/db/repository.js';
import { listBarisJurnal } from '../src/db/laporan.js';
import { buildDashboardJurnal } from '../src/features/dashboard/dashboard.js';
import {
  arusKas,
  bukuBesar,
  labaRugi,
  labaTahun,
  neraca,
  neracaSaldo,
  neracaSaldoPeriode,
  NAMA_LABA_DITAHAN_SEBELUM_PERIODE,
  saldoAkun,
  saldoSemuaKas,
  totalKas,
  type BarisJurnalSumber,
} from '../src/core/reports.js';

const RP = (rupiah: number): number => rupiah * 100;

type BarisRingkas = [akun: string, debit: number, kredit: number];

const jurnal = (
  id: string,
  tanggal: string,
  keterangan: string,
  baris: BarisRingkas[],
): BarisJurnalSumber[] =>
  baris.map(([akun_kode, debit, kredit], i) => ({
    jurnal_id: id,
    baris_id: i + 1,
    tanggal,
    no_bukti: `JU-${tanggal.slice(0, 4)}-${id.slice(-3).padStart(3, '0')}`,
    keterangan,
    akun_kode,
    debit,
    kredit,
  }));

const BARIS: BarisJurnalSumber[] = [
  // 2025
  ...jurnal('j-001', '2025-01-01', 'Saldo awal kas', [
    ['1001', RP(10_000_000), 0],
    ['3000', 0, RP(10_000_000)],
  ]),
  ...jurnal('j-002', '2025-02-01', 'Pendapatan parkir', [
    ['1015', RP(5_000_000), 0],
    ['4005', 0, RP(5_000_000)],
  ]),
  ...jurnal('j-003', '2025-03-01', 'Beban upakara', [
    ['5004', RP(2_000_000), 0],
    ['1001', 0, RP(2_000_000)],
  ]),
  ...jurnal('j-004', '2025-04-01', 'Serah panjar', [
    ['1040', RP(5_000_000), 0],
    ['1001', 0, RP(5_000_000)],
  ]),
  ...jurnal('j-005', '2025-04-20', 'Pertanggungjawaban panjar', [
    ['5003', RP(4_500_000), 0],
    ['1001', RP(500_000), 0],
    ['1040', 0, RP(5_000_000)],
  ]),
  ...jurnal('j-006', '2025-05-01', 'Beri pinjaman', [
    ['1050', RP(1_000_000), 0],
    ['1001', 0, RP(1_000_000)],
  ]),
  ...jurnal('j-007', '2025-05-20', 'Pelunasan pinjaman', [
    ['1001', RP(1_000_000), 0],
    ['1050', 0, RP(1_000_000)],
  ]),
  ...jurnal('j-008', '2025-06-01', 'Terima pinjaman', [
    ['1029', RP(3_000_000), 0],
    ['2050', 0, RP(3_000_000)],
  ]),
  ...jurnal('j-009', '2025-07-01', 'Bayar hutang', [
    ['2050', RP(1_000_000), 0],
    ['1029', 0, RP(1_000_000)],
  ]),
  ...jurnal('j-010', '2025-12-31', 'Pindah dana kas ke bank', [
    ['1029', RP(500_000), 0],
    ['1001', 0, RP(500_000)],
  ]),
  // 2026
  ...jurnal('j-011', '2026-01-15', 'Pendapatan parkir 2026', [
    ['1001', RP(700_000), 0],
    ['4005', 0, RP(700_000)],
  ]),
  ...jurnal('j-012', '2026-02-01', 'Bayar listrik', [
    ['5010', RP(200_000), 0],
    ['1001', 0, RP(200_000)],
  ]),
  ...jurnal('j-013', '2026-02-10', 'Terima pinjaman 2026', [
    ['1029', RP(2_000_000), 0],
    ['2050', 0, RP(2_000_000)],
  ]),
  ...jurnal('j-014', '2026-03-01', 'Bayar hutang 2026', [
    ['2050', RP(500_000), 0],
    ['1029', 0, RP(500_000)],
  ]),
  ...jurnal('j-015', '2026-03-15', 'Perbaikan gedung dibayar belakangan', [
    ['5003', RP(800_000), 0],
    ['2050', 0, RP(800_000)],
  ]),
];

const dirs: string[] = [];

function freshDb(): ReturnType<typeof openDb> {
  const dir = mkdtempSync(join(tmpdir(), 'pura-laporan-'));
  dirs.push(dir);
  return openDb(join(dir, 'pura.db'));
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('P0-5 — saldoAkun per posisi normal', () => {
  it('akun debit normal (kas/beban) dan kredit normal (pendapatan/hutang/modal)', () => {
    expect(saldoAkun(BARIS, '1001', '2025-12-31')).toBe(RP(3_000_000));
    expect(saldoAkun(BARIS, '1015', '2025-12-31')).toBe(RP(5_000_000));
    expect(saldoAkun(BARIS, '1029', '2025-12-31')).toBe(RP(2_500_000));
    expect(saldoAkun(BARIS, '1040', '2025-12-31')).toBe(0);
    expect(saldoAkun(BARIS, '1050', '2025-12-31')).toBe(0);
    expect(saldoAkun(BARIS, '5004', '2025-12-31')).toBe(RP(2_000_000));
    expect(saldoAkun(BARIS, '4005', '2025-12-31')).toBe(RP(5_000_000));
    expect(saldoAkun(BARIS, '2050', '2025-12-31')).toBe(RP(2_000_000));
    expect(saldoAkun(BARIS, '3000', '2025-12-31')).toBe(RP(10_000_000));
  });

  it('cut-off inklusif dan saldo semua kas', () => {
    expect(saldoAkun(BARIS, '1001', '2025-04-01')).toBe(RP(3_000_000));
    expect(saldoAkun(BARIS, '1001', '2025-03-31')).toBe(RP(8_000_000));
    const kas = saldoSemuaKas(BARIS, ['1001', '1015', '1029', '1040'], '2025-12-31');
    expect(kas).toEqual({
      '1001': RP(3_000_000),
      '1015': RP(5_000_000),
      '1029': RP(2_500_000),
      '1040': 0,
    });
    expect(totalKas(BARIS, ['1001', '1015', '1029'], '2025-12-31')).toBe(RP(10_500_000));
  });
});

describe('P0-5 — Buku Besar', () => {
  it('saldo awal, mutasi, saldo berjalan, dan saldo akhir kas 1001', () => {
    const bb = bukuBesar(BARIS, '1001', { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(bb.kode).toBe('1001');
    expect(bb.saldoAwal).toBe(RP(3_000_000));
    expect(bb.rows).toHaveLength(2);
    expect(bb.rows[0]).toMatchObject({
      tanggal: '2026-01-15',
      debit: RP(700_000),
      kredit: 0,
      saldo: RP(3_700_000),
      posisi: 'DEBIT',
    });
    expect(bb.rows[1]).toMatchObject({
      tanggal: '2026-02-01',
      debit: 0,
      kredit: RP(200_000),
      saldo: RP(3_500_000),
    });
    expect(bb.totalDebit).toBe(RP(700_000));
    expect(bb.totalKredit).toBe(RP(200_000));
    expect(bb.saldoAkhir).toBe(RP(3_500_000));
    expect(bb.saldoAkhir).toBe(saldoAkun(BARIS, '1001', '2026-12-31'));
  });

  it('akun kredit normal (2050) menampilkan saldo positif sesuai posisi normal', () => {
    const bb = bukuBesar(BARIS, '2050');
    expect(bb.posisi_normal).toBe('KREDIT');
    expect(bb.rows).toHaveLength(5);
    expect(bb.rows[0]!.saldo).toBe(RP(3_000_000));
    expect(bb.rows[1]!.saldo).toBe(RP(2_000_000));
    expect(bb.rows[2]!.saldo).toBe(RP(4_000_000));
    expect(bb.rows[3]!.saldo).toBe(RP(3_500_000));
    expect(bb.rows[4]!.saldo).toBe(RP(4_300_000));
    expect(bb.saldoAkhir).toBe(RP(4_300_000));
  });

  it('panjar 1040: open + close kembali nol; filter periode tetap benar', () => {
    const bb = bukuBesar(BARIS, '1040');
    expect(bb.rows).toHaveLength(2);
    expect(bb.totalDebit).toBe(RP(5_000_000));
    expect(bb.totalKredit).toBe(RP(5_000_000));
    expect(bb.saldoAkhir).toBe(0);
    expect(bb.rows[1]!.posisi).toBeNull();
  });
});

describe('P0-5 — Neraca Saldo', () => {
  it('selisih nol di beberapa cut-off; kolom debit/kredit seimbang', () => {
    for (const cutoff of ['2025-01-01', '2025-12-31', '2026-06-30', '2026-12-31']) {
      const ns = neracaSaldo(BARIS, cutoff);
      expect(ns.selisih, `cutoff ${cutoff}`).toBe(0);
      expect(ns.totalDebit, `cutoff ${cutoff}`).toBe(ns.totalKredit);
      expect(ns.seimbang).toBe(true);
    }
  });

  it('angka manual 2026: debit = aset + beban, kredit = kewajiban + ekuitas + pendapatan', () => {
    const ns = neracaSaldo(BARIS, '2026-12-31');
    // Aset 1.250.000 + beban 750.000 = 2.000.000 (Rp 20.000.000)
    expect(ns.totalDebit).toBe(RP(20_000_000));
    // 2050 430.000 + 3000 1.000.000 + pendapatan 570.000 = 2.000.000
    expect(ns.totalKredit).toBe(RP(20_000_000));
    expect(ns.rows.find((r) => r.kode === '1001')).toMatchObject({
      saldo: RP(3_500_000),
      debit: RP(3_500_000),
      kredit: 0,
      adaMutasi: true,
    });
    expect(ns.rows.find((r) => r.kode === '2050')).toMatchObject({
      saldo: RP(4_300_000),
      debit: 0,
      kredit: RP(4_300_000),
    });
    expect(ns.rows.find((r) => r.kode === '4005')?.saldo).toBe(RP(5_700_000));
  });

  it('opsi hanyaAdaSaldo membuang akun nol tanpa mengubah total', () => {
    const semua = neracaSaldo(BARIS, '2025-12-31');
    const berisi = neracaSaldo(BARIS, { cutoff: '2025-12-31', hanyaAdaSaldo: true });
    expect(berisi.rows.length).toBeLessThan(semua.rows.length);
    expect(berisi.rows.some((r) => r.kode === '1040')).toBe(false);
    expect(berisi.totalDebit).toBe(semua.totalDebit);
    expect(berisi.totalKredit).toBe(semua.totalKredit);
  });
});

describe('AUD-21a — Neraca Saldo per tahun buku', () => {
  const P = { mulai: '2026-01-01', sampai: '2026-12-31' } as const;

  it('2026 hanya memuat P&L 2026; laba 2025 masuk baris laba ditahan', () => {
    const ns = neracaSaldoPeriode(BARIS, P);

    // P&L 2026 saja: pendapatan 700rb; beban 1jt (800rb + 200rb).
    expect(ns.rows.find((r) => r.kode === '4005')?.saldo).toBe(RP(700_000));
    expect(ns.rows.find((r) => r.kode === '5003')?.saldo).toBe(RP(800_000));
    expect(ns.rows.find((r) => r.kode === '5010')?.saldo).toBe(RP(200_000));
    // Beban 2025 (5004 2jt) tidak boleh muncul lagi.
    expect(ns.rows.find((r) => r.kode === '5004')?.saldo).toBe(0);
    expect(ns.totalPendapatan).toBe(RP(700_000));
    expect(ns.totalBeban).toBe(RP(1_000_000));
    expect(ns.labaPeriode).toBe(RP(-300_000));

    // Laba 2025 defisit 1,5jt → baris sintetis di sisi debit.
    expect(ns.labaDitahanSebelumPeriode).toBe(RP(-1_500_000));
    const sintetis = ns.rows.find((r) => r.sintetis);
    expect(sintetis).toMatchObject({
      kode: '',
      nama: NAMA_LABA_DITAHAN_SEBELUM_PERIODE,
      tipe: 'EKUITAS',
      posisi_normal: 'KREDIT',
      saldo: RP(-1_500_000),
      debit: RP(1_500_000),
      kredit: 0,
    });

    // Manual: aset 12,5jt + beban 1jt + defisit ditahan 1,5jt = 15jt.
    // Kredit: kewajiban 4,3jt + modal 10jt + pendapatan 700rb = 15jt.
    expect(ns.totalDebit).toBe(RP(15_000_000));
    expect(ns.totalKredit).toBe(RP(15_000_000));
    expect(ns.selisih).toBe(0);
    expect(ns.seimbang).toBe(true);
  });

  it('saldo akun neraca cocok dengan neraca() dan laba ditahan/berjalan', () => {
    const ns = neracaSaldoPeriode(BARIS, P);
    const n = neraca(BARIS, { cutoff: '2026-12-31', tutup: [{ tahun: 2025 }] });
    const saldoNeraca = (kode: string): number | undefined => {
      const saldo = [...n.aset, ...n.kewajiban, ...n.ekuitas].find((r) => r.kode === kode)?.saldo;
      // neraca() lama bisa menghasilkan -0 untuk akun kredit normal tanpa mutasi.
      return saldo === 0 ? 0 : saldo;
    };

    for (const r of ns.rows) {
      if (r.sintetis || r.tipe === 'PENDAPATAN' || r.tipe === 'BEBAN') continue;
      expect(r.saldo, `akun ${r.kode}`).toBe(saldoNeraca(r.kode));
    }
    expect(ns.rows.find((r) => r.kode === '1001')?.saldo).toBe(RP(3_500_000));
    expect(ns.rows.find((r) => r.kode === '1029')?.saldo).toBe(RP(4_000_000));
    expect(ns.rows.find((r) => r.kode === '2050')?.saldo).toBe(RP(4_300_000));
    expect(ns.rows.find((r) => r.kode === '3000')?.saldo).toBe(RP(10_000_000));

    expect(ns.labaDitahanSebelumPeriode).toBe(n.labaDitahan);
    expect(ns.labaPeriode).toBe(n.labaBerjalan);
    expect(n.totalEkuitasAkun + ns.labaDitahanSebelumPeriode + ns.labaPeriode).toBe(
      n.totalEkuitas,
    );
  });

  it('2025: seluruh P&L 2025 masuk periode, tanpa baris laba ditahan', () => {
    const ns = neracaSaldoPeriode(BARIS, { mulai: '2025-01-01', sampai: '2025-12-31' });
    expect(ns.labaDitahanSebelumPeriode).toBe(0);
    expect(ns.rows.some((r) => r.sintetis)).toBe(false);
    expect(ns.rows.find((r) => r.kode === '4005')?.saldo).toBe(RP(5_000_000));
    expect(ns.rows.find((r) => r.kode === '5004')?.saldo).toBe(RP(2_000_000));
    expect(ns.rows.find((r) => r.kode === '5003')?.saldo).toBe(RP(4_500_000));
    expect(ns.labaPeriode).toBe(RP(-1_500_000));

    // Manual: aset 10,5jt + beban 6,5jt = 17jt;
    // kewajiban 2jt + modal 10jt + pendapatan 5jt = 17jt.
    expect(ns.totalDebit).toBe(RP(17_000_000));
    expect(ns.totalKredit).toBe(RP(17_000_000));
    expect(ns.seimbang).toBe(true);

    const n = neraca(BARIS, { cutoff: '2025-12-31', tutup: [] });
    expect(ns.rows.find((r) => r.kode === '1001')?.saldo).toBe(n.aset[0]?.saldo);
    expect(ns.rows.find((r) => r.kode === '2050')?.saldo).toBe(n.kewajiban[0]?.saldo);
    expect(ns.rows.find((r) => r.kode === '3000')?.saldo).toBe(n.ekuitas[0]?.saldo);
    expect(ns.labaPeriode).toBe(n.labaBerjalan);
  });

  it('hanyaAdaSaldo menjaga total; data kosong aman dan tanpa baris sintetis', () => {
    const penuh = neracaSaldoPeriode(BARIS, P);
    const berisi = neracaSaldoPeriode(BARIS, { ...P, hanyaAdaSaldo: true });
    expect(berisi.rows.length).toBeLessThan(penuh.rows.length);
    expect(berisi.rows.some((r) => r.kode === '1040')).toBe(false);
    expect(berisi.rows.some((r) => r.sintetis)).toBe(true);
    expect(berisi.totalDebit).toBe(penuh.totalDebit);
    expect(berisi.totalKredit).toBe(penuh.totalKredit);

    const kosong = neracaSaldoPeriode([], P);
    expect(kosong.totalDebit).toBe(0);
    expect(kosong.totalKredit).toBe(0);
    expect(kosong.selisih).toBe(0);
    expect(kosong.seimbang).toBe(true);
    expect(kosong.labaDitahanSebelumPeriode).toBe(0);
    expect(kosong.labaPeriode).toBe(0);
    expect(kosong.rows.some((r) => r.sintetis)).toBe(false);
  });

  it('menolak rentang terbalik dan akun di luar COA', () => {
    expect(() =>
      neracaSaldoPeriode([], { mulai: '2026-12-31', sampai: '2026-01-01' }),
    ).toThrow(/Rentang periode tidak valid/);
    expect(() =>
      neracaSaldoPeriode(
        [{ tanggal: '2026-01-01', akun_kode: '9999', debit: 100, kredit: 0 }],
        P,
      ),
    ).toThrow(/Akun 9999 pada jurnal tidak dikenal/);
  });
});

describe('P0-5 — Laba Rugi', () => {
  it('2026: pendapatan 700rb, beban 1jt, defisit 300rb', () => {
    const lr = labaRugi(BARIS, { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(lr.totalPendapatan).toBe(RP(700_000));
    expect(lr.totalBeban).toBe(RP(1_000_000));
    expect(lr.laba).toBe(RP(-300_000));
    expect(lr.labaBersih).toBe(lr.laba);
    expect(lr.defisit).toBe(true);
    expect(lr.pendapatan.find((b) => b.kode === '4005')?.nominal).toBe(RP(700_000));
    expect(lr.beban.find((b) => b.kode === '5010')?.nominal).toBe(RP(200_000));
    expect(lr.beban.find((b) => b.kode === '5003')?.nominal).toBe(RP(800_000));
  });

  it('2025: pendapatan 5jt, beban 6,5jt, defisit 1,5jt; labaTahun setara', () => {
    const lr = labaRugi(BARIS, { mulai: '2025-01-01', sampai: '2025-12-31' });
    expect(lr.totalPendapatan).toBe(RP(5_000_000));
    expect(lr.totalBeban).toBe(RP(6_500_000));
    expect(lr.laba).toBe(RP(-1_500_000));
    expect(labaTahun(BARIS, 2025)).toBe(RP(-1_500_000));
  });

  it('hanya akun PENDAPATAN/BEBAN yang masuk; transfer/piutang/panjar tidak', () => {
    const lr = labaRugi(BARIS, { mulai: '2025-01-01', sampai: '2026-12-31' });
    expect(lr.pendapatan.every((b) => b.kode.startsWith('4'))).toBe(true);
    expect(lr.beban.every((b) => b.kode.startsWith('5'))).toBe(true);
    expect(lr.totalPendapatan).toBe(RP(5_700_000));
    expect(lr.totalBeban).toBe(RP(7_500_000));
  });
});

describe('P0-5 — Neraca', () => {
  it('aset = kewajiban + ekuitas; laba berjalan 2026 dan laba ditahan 2025', () => {
    const n = neraca(BARIS, { cutoff: '2026-12-31', tutup: [{ tahun: 2025 }] });
    expect(n.totalAset).toBe(RP(12_500_000));
    expect(n.totalKewajiban).toBe(RP(4_300_000));
    expect(n.totalEkuitasAkun).toBe(RP(10_000_000));
    expect(n.labaDitahan).toBe(RP(-1_500_000));
    expect(n.labaBelumDitutup).toBe(0);
    expect(n.labaBerjalan).toBe(RP(-300_000));
    expect(n.totalEkuitas).toBe(RP(8_200_000));
    expect(n.totalPasiva).toBe(RP(12_500_000));
    expect(n.selisih).toBe(0);
    expect(n.balance).toBe(true);
    expect(n.aktiva).toBe(n.totalAset);
    expect(n.pasiva).toBe(n.totalPasiva);
  });

  it('tahun lampau yang belum ditutup tetap dihitung agar Neraca tidak selisih', () => {
    const n = neraca(BARIS, { cutoff: '2026-12-31', tutup: [] });
    expect(n.labaDitahan).toBe(0);
    expect(n.labaBelumDitutup).toBe(RP(-1_500_000));
    expect(n.labaBerjalan).toBe(RP(-300_000));
    expect(n.totalEkuitas).toBe(RP(8_200_000));
    expect(n.balance).toBe(true);
  });

  it('tanpa info tutup, seluruh laba tahun lampau dianggap laba ditahan turunan', () => {
    const n = neraca(BARIS, '2026-12-31');
    expect(n.labaDitahan).toBe(RP(-1_500_000));
    expect(n.labaBelumDitutup).toBe(0);
    expect(n.balance).toBe(true);
  });

  it('cut-off akhir 2025: balance dan laba berjalan = laba 2025', () => {
    const n = neraca(BARIS, { cutoff: '2025-12-31', tutup: [] });
    expect(n.totalAset).toBe(RP(10_500_000));
    expect(n.totalKewajiban).toBe(RP(2_000_000));
    expect(n.labaBerjalan).toBe(RP(-1_500_000));
    expect(n.balance).toBe(true);
  });
});

describe('P0-5 — Arus Kas metode langsung', () => {
  it('2026: masuk 2,7jt, keluar 700rb, kenaikan 2jt, saldo akhir 12,5jt', () => {
    const ak = arusKas(BARIS, { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(ak.saldoAwal).toBe(RP(10_500_000));
    expect(ak.totalMasuk).toBe(RP(2_700_000));
    expect(ak.totalKeluar).toBe(RP(700_000));
    expect(ak.kenaikan).toBe(RP(2_000_000));
    expect(ak.saldoAkhir).toBe(RP(12_500_000));
    expect(ak.saldoAkhir).toBe(totalKas(BARIS, undefined, '2026-12-31'));
    expect(ak.operasi).toMatchObject({ masuk: RP(700_000), keluar: RP(200_000), neto: RP(500_000) });
    expect(ak.pendanaan).toMatchObject({ masuk: RP(2_000_000), keluar: RP(500_000), neto: RP(1_500_000) });
    expect(ak.investasi.neto).toBe(0);
    expect(ak.transfer.neto).toBe(0);
  });

  it('transfer antar kas tidak dihitung sebagai arus masuk/keluar', () => {
    const ak = arusKas(BARIS, { mulai: '2025-01-01', sampai: '2025-12-31' });
    expect(ak.totalMasuk).toBe(RP(19_500_000));
    expect(ak.totalKeluar).toBe(RP(9_000_000));
    expect(ak.kenaikan).toBe(RP(10_500_000));
    expect(ak.saldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(RP(10_500_000));
    expect(ak.transfer).toMatchObject({
      masuk: RP(500_000),
      keluar: RP(500_000),
      neto: 0,
    });
    expect(ak.rows.filter((r) => r.kelompok === 'TRANSFER')).toHaveLength(2);
    expect(ak.rows.some((r) => r.no_bukti === 'JU-2025-010' && r.jurnal_id === 'j-010')).toBe(true);
  });
});

describe('Arus Kas — saldo pembukaan dan cutover pembukuan', () => {
  const saldoAwal = jurnal('opening-original', '2026-07-01', 'Saldo awal kas', [
    ['1001', RP(20_000_000), 0],
    ['3000', 0, RP(20_000_000)],
  ]).map((b) => ({ ...b, jenis: 'SALDO_AWAL' as const, grup_id: 'opening-chain' }));
  const reversalSaldoAwal = jurnal('opening-reversal', '2026-07-10', 'Koreksi saldo awal', [
    ['3000', RP(20_000_000), 0],
    ['1001', 0, RP(20_000_000)],
  ]).map((b) => ({ ...b, jenis: 'REVERSAL' as const, grup_id: 'opening-chain' }));
  const penggantiSaldoAwal = jurnal('opening-replacement', '2026-07-10', 'Saldo awal yang benar', [
    ['1001', RP(25_000_000), 0],
    ['3000', 0, RP(25_000_000)],
  ]).map((b) => ({ ...b, jenis: 'UMUM' as const, grup_id: 'opening-chain' }));
  const pendapatanSesudahCutover = jurnal('opening-income', '2026-08-01', 'Pendapatan setelah cutover', [
    ['1001', RP(1_000_000), 0],
    ['4005', 0, RP(1_000_000)],
  ]);

  it('opening-only sebelum tanggal cutover tidak menghasilkan arus periode', () => {
    const ak = arusKas(saldoAwal, { mulai: '2026-01-01', sampai: '2026-06-30' });
    expect(ak.rows).toEqual([]);
    expect(ak.totalMasuk).toBe(0);
    expect(ak.totalKeluar).toBe(0);
    expect(ak.saldoAwal).toBe(0);
    expect(ak.penyesuaianSaldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(0);
    expect(ak.saldoAkhir).toBe(totalKas(saldoAwal, undefined, '2026-06-30'));
  });

  it('opening-only dalam periode menjadi saldo awal, bukan penerimaan pendanaan', () => {
    const ak = arusKas(saldoAwal, { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(ak.rows).toEqual([]);
    expect(ak.pendanaan.neto).toBe(0);
    expect(ak.totalMasuk).toBe(0);
    expect(ak.totalKeluar).toBe(0);
    expect(ak.saldoAwal).toBe(0);
    expect(ak.penyesuaianSaldoAwal).toBe(RP(20_000_000));
    expect(ak.kenaikan).toBe(0);
    expect(ak.saldoAkhir).toBe(RP(20_000_000));
    expect(ak.saldoAkhir).toBe(totalKas(saldoAwal, undefined, '2026-12-31'));

    const semuaTanggal = arusKas(saldoAwal, { sampai: '2026-12-31' });
    expect(semuaTanggal.saldoAwal).toBe(RP(20_000_000));
    expect(semuaTanggal.penyesuaianSaldoAwal).toBe(0);
    expect(semuaTanggal.saldoAkhir).toBe(RP(20_000_000));
  });

  it('cutover tengah tahun memisahkan pembukaan dan aktivitas sesudahnya', () => {
    const baris = [...saldoAwal, ...pendapatanSesudahCutover];
    const ak = arusKas(baris, { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(ak.rows).toHaveLength(1);
    expect(ak.rows[0]).toMatchObject({ jurnal_id: 'opening-income', kelompok: 'OPERASI', masuk: RP(1_000_000) });
    expect(ak.saldoAwal).toBe(0);
    expect(ak.penyesuaianSaldoAwal).toBe(RP(20_000_000));
    expect(ak.totalMasuk).toBe(RP(1_000_000));
    expect(ak.kenaikan).toBe(RP(1_000_000));
    expect(ak.saldoAkhir).toBe(RP(21_000_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));

    const mulaiTepatCutover = arusKas(baris, { mulai: '2026-07-01', sampai: '2026-12-31' });
    expect(mulaiTepatCutover.saldoAwal).toBe(RP(20_000_000));
    expect(mulaiTepatCutover.penyesuaianSaldoAwal).toBe(0);
    expect(mulaiTepatCutover.saldoAkhir).toBe(RP(21_000_000));

    const mulaiSesudahCutover = arusKas(baris, { mulai: '2026-07-02', sampai: '2026-12-31' });
    expect(mulaiSesudahCutover.saldoAwal).toBe(RP(20_000_000));
    expect(mulaiSesudahCutover.penyesuaianSaldoAwal).toBe(0);
    expect(mulaiSesudahCutover.kenaikan).toBe(RP(1_000_000));
    expect(mulaiSesudahCutover.saldoAkhir).toBe(RP(21_000_000));
  });

  it('reversal dan pengganti SALDO_AWAL satu grup tetap saldo pembukaan lintas tanggal', () => {
    const baris = [saldoAwal, reversalSaldoAwal, penggantiSaldoAwal, pendapatanSesudahCutover].flat();
    const sebelumKoreksi = arusKas(baris, { mulai: '2026-01-01', sampai: '2026-07-05' });
    expect(sebelumKoreksi.rows).toEqual([]);
    expect(sebelumKoreksi.saldoAwal).toBe(0);
    expect(sebelumKoreksi.penyesuaianSaldoAwal).toBe(RP(20_000_000));
    expect(sebelumKoreksi.saldoAkhir).toBe(RP(20_000_000));

    const satuTahun = arusKas(baris, { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(satuTahun.rows).toHaveLength(1);
    expect(satuTahun.saldoAwal).toBe(0);
    expect(satuTahun.penyesuaianSaldoAwal).toBe(RP(25_000_000));
    expect(satuTahun.totalMasuk).toBe(RP(1_000_000));
    expect(satuTahun.pendanaan.neto).toBe(0);
    expect(satuTahun.saldoAkhir).toBe(RP(26_000_000));
    expect(satuTahun.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));

    const sesudahKoreksi = arusKas(baris, { mulai: '2026-07-11', sampai: '2026-12-31' });
    expect(sesudahKoreksi.saldoAwal).toBe(RP(25_000_000));
    expect(sesudahKoreksi.penyesuaianSaldoAwal).toBe(0);
    expect(sesudahKoreksi.pendanaan.neto).toBe(0);
    expect(sesudahKoreksi.saldoAkhir).toBe(RP(26_000_000));
  });
});

describe('AKT-17 — piutang/kas belum disetor 1050 diklasifikasikan sebagai OPERASI', () => {
  const modalAwal = jurnal('akt17-modal', '2026-01-01', 'Modal awal', [
    ['1001', RP(10_000_000), 0],
    ['3000', 0, RP(10_000_000)],
  ]);

  it('kas keluar lawan 1050: kas keluar masuk kelompok OPERASI, bukan INVESTASI', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt17-pinjam', '2026-02-01', 'Beri pinjaman', [
        ['1050', RP(1_000_000), 0],
        ['1001', 0, RP(1_000_000)],
      ]),
    ];
    const ak = arusKas(baris, { mulai: '2026-01-01', sampai: '2026-12-31' });

    expect(ak.rows.find((r) => r.jurnal_id === 'akt17-pinjam')).toMatchObject({
      akun_kode: '1001',
      lawan: ['1050'],
      kelompok: 'OPERASI',
      masuk: 0,
      keluar: RP(1_000_000),
    });
    expect(ak.operasi).toMatchObject({
      masuk: 0,
      keluar: RP(1_000_000),
      neto: RP(-1_000_000),
    });
    expect(ak.investasi.neto).toBe(0);

    // Klasifikasi baris tidak mengubah total kas.
    expect(ak.totalMasuk).toBe(RP(10_000_000));
    expect(ak.totalKeluar).toBe(RP(1_000_000));
    expect(ak.kenaikan).toBe(RP(9_000_000));
    expect(ak.saldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(RP(9_000_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('setoran/pelunasan 1050: kas masuk kelompok OPERASI', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt17-pinjam', '2026-02-01', 'Beri pinjaman', [
        ['1050', RP(1_000_000), 0],
        ['1001', 0, RP(1_000_000)],
      ]),
      ...jurnal('akt17-lunas', '2026-03-01', 'Pelunasan pinjaman', [
        ['1001', RP(1_000_000), 0],
        ['1050', 0, RP(1_000_000)],
      ]),
    ];
    const ak = arusKas(baris, { mulai: '2026-01-01', sampai: '2026-12-31' });

    expect(ak.rows.find((r) => r.jurnal_id === 'akt17-lunas')).toMatchObject({
      akun_kode: '1001',
      lawan: ['1050'],
      kelompok: 'OPERASI',
      masuk: RP(1_000_000),
      keluar: 0,
    });
    expect(ak.operasi).toMatchObject({
      masuk: RP(1_000_000),
      keluar: RP(1_000_000),
      neto: 0,
    });
    expect(ak.investasi.neto).toBe(0);

    expect(ak.totalMasuk).toBe(RP(11_000_000));
    expect(ak.totalKeluar).toBe(RP(1_000_000));
    expect(ak.kenaikan).toBe(RP(10_000_000));
    expect(ak.saldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(RP(10_000_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('panjar 1040 tetap OPERASI', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt17-panjar', '2026-04-01', 'Serah panjar', [
        ['1040', RP(500_000), 0],
        ['1001', 0, RP(500_000)],
      ]),
    ];
    const ak = arusKas(baris, { mulai: '2026-01-01', sampai: '2026-12-31' });

    expect(ak.rows.find((r) => r.jurnal_id === 'akt17-panjar')).toMatchObject({
      akun_kode: '1001',
      lawan: ['1040'],
      kelompok: 'OPERASI',
      masuk: 0,
      keluar: RP(500_000),
    });
    expect(ak.operasi).toMatchObject({
      masuk: 0,
      keluar: RP(500_000),
      neto: RP(-500_000),
    });
    expect(ak.investasi.neto).toBe(0);

    expect(ak.totalMasuk).toBe(RP(10_000_000));
    expect(ak.totalKeluar).toBe(RP(500_000));
    expect(ak.kenaikan).toBe(RP(9_500_000));
    expect(ak.saldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(RP(9_500_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });
});

describe('AKT-20 — utang usaha 2060 OPERASI vs pinjaman 2050 PENDANAAN', () => {
  const periode = { mulai: '2026-01-01', sampai: '2026-12-31' } as const;
  const modalAwal = jurnal('akt20-modal', '2026-01-01', 'Modal awal', [
    ['1001', RP(10_000_000), 0],
    ['3000', 0, RP(10_000_000)],
  ]);

  it('D 2060 / K kas masuk OPERASI; D 2050 / K kas tetap PENDANAAN; total kas tidak berubah', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt20-kredit', '2026-02-01', 'Beli kredit', [
        ['5003', RP(1_000_000), 0],
        ['2060', 0, RP(1_000_000)],
      ]),
      ...jurnal('akt20-bayar-usaha', '2026-02-10', 'Bayar utang usaha', [
        ['2060', RP(600_000), 0],
        ['1001', 0, RP(600_000)],
      ]),
      ...jurnal('akt20-pinjam', '2026-02-15', 'Terima pinjaman', [
        ['1001', RP(2_000_000), 0],
        ['2050', 0, RP(2_000_000)],
      ]),
      ...jurnal('akt20-bayar-pinjam', '2026-02-20', 'Bayar pinjaman', [
        ['2050', RP(500_000), 0],
        ['1001', 0, RP(500_000)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.rows.find((r) => r.jurnal_id === 'akt20-bayar-usaha')).toMatchObject({
      akun_kode: '1001',
      lawan: ['2060'],
      kelompok: 'OPERASI',
      masuk: 0,
      keluar: RP(600_000),
    });
    expect(ak.rows.find((r) => r.jurnal_id === 'akt20-pinjam')).toMatchObject({
      akun_kode: '1001',
      lawan: ['2050'],
      kelompok: 'PENDANAAN',
      masuk: RP(2_000_000),
    });
    expect(ak.rows.find((r) => r.jurnal_id === 'akt20-bayar-pinjam')).toMatchObject({
      akun_kode: '1001',
      lawan: ['2050'],
      kelompok: 'PENDANAAN',
      keluar: RP(500_000),
    });
    // Beli kredit tidak menghasilkan baris arus kas.
    expect(ak.rows.some((r) => r.jurnal_id === 'akt20-kredit')).toBe(false);

    expect(ak.operasi).toMatchObject({
      masuk: 0,
      keluar: RP(600_000),
      neto: RP(-600_000),
    });
    expect(ak.pendanaan).toMatchObject({
      masuk: RP(12_000_000),
      keluar: RP(500_000),
      neto: RP(11_500_000),
    });
    expect(ak.investasi.neto).toBe(0);

    // Klasifikasi hanya memindahkan baris antar kelompok; total kas tetap.
    expect(ak.totalMasuk).toBe(RP(12_000_000));
    expect(ak.totalKeluar).toBe(RP(1_100_000));
    expect(ak.kenaikan).toBe(RP(10_900_000));
    expect(ak.saldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(RP(10_900_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('data lama 2050 tanpa 2060 tetap PENDANAAN (fallback)', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt20-lama', '2026-03-01', 'Bayar hutang lama', [
        ['2050', RP(300_000), 0],
        ['1001', 0, RP(300_000)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.rows.find((r) => r.jurnal_id === 'akt20-lama')).toMatchObject({
      lawan: ['2050'],
      kelompok: 'PENDANAAN',
      keluar: RP(300_000),
    });
    expect(ak.operasi.keluar).toBe(0);
    expect(ak.totalKeluar).toBe(RP(300_000));
    expect(ak.saldoAkhir).toBe(RP(9_700_000));
  });

  it('pokok pinjaman dan bunga dalam satu pembayaran masuk ke kelompok berbeda', () => {
    const modalSaldoAwal = jurnal('akt20-modal-pokok-bunga', '2026-01-01', 'Saldo awal', [
      ['1001', RP(12_000_000), 0],
      ['3000', 0, RP(12_000_000)],
    ]).map((b) => ({ ...b, jenis: 'SALDO_AWAL' as const, grup_id: 'akt20-modal-pokok-bunga' }));
    const baris = [
      ...modalSaldoAwal,
      ...jurnal('akt20-pokok-bunga', '2026-03-10', 'Bayar pokok dan bunga pinjaman', [
        ['2050', RP(10_000_000), 0],
        ['5063', RP(100_000), 0],
        ['1001', 0, RP(10_100_000)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.rows.filter((r) => r.jurnal_id === 'akt20-pokok-bunga')).toEqual([
      expect.objectContaining({
        akun_kode: '1001', kelompok: 'PENDANAAN', keluar: RP(10_000_000), masuk: 0,
        lawan: ['2050'],
      }),
      expect.objectContaining({
        akun_kode: '1001', kelompok: 'OPERASI', keluar: RP(100_000), masuk: 0,
        lawan: ['5063'],
      }),
    ]);
    expect(ak.saldoAwal).toBe(RP(12_000_000));
    expect(ak.pendanaan).toMatchObject({ keluar: RP(10_000_000), neto: RP(-10_000_000) });
    expect(ak.operasi).toMatchObject({ keluar: RP(100_000), neto: RP(-100_000) });
    expect(ak.totalKeluar).toBe(RP(10_100_000));
    expect(ak.kenaikan).toBe(RP(-10_100_000));
    expect(ak.saldoAkhir).toBe(RP(1_900_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('membagi pokok dan bunga lintas dua dompet tanpa melampaui mutasi tiap akun', () => {
    const opening = jurnal('akt20-modal-multi-wallet', '2026-01-01', 'Saldo awal', [
      ['1001', RP(1_000), 0],
      ['3000', 0, RP(1_000)],
    ]).map((b) => ({ ...b, jenis: 'SALDO_AWAL' as const, grup_id: 'akt20-modal-multi-wallet' }));
    const baris = [
      ...opening,
      ...jurnal('akt20-multi-wallet', '2026-03-10', 'Bayar pokok dan bunga dari dua dompet', [
        ['2050', RP(100), 0],
        ['5063', RP(10), 0],
        ['1001', 0, RP(60)],
        ['1029', 0, RP(50)],
      ]),
    ];
    const ak = arusKas(baris, periode);
    const keluarKas = (kode: string) =>
      ak.rows
        .filter((r) => r.akun_kode === kode && r.kelompok !== 'TRANSFER')
        .reduce((jumlah, r) => jumlah + r.keluar, 0);

    expect(keluarKas('1001')).toBe(RP(60));
    expect(keluarKas('1029')).toBe(RP(50));
    expect(ak.pendanaan.keluar).toBe(RP(100));
    expect(ak.operasi.keluar).toBe(RP(10));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('reversal pembayaran pada tanggal berbeda membalik pokok dan bunga ke kategori asal', () => {
    const pembukaan = jurnal('akt20-opening', '2026-01-01', 'Saldo awal', [
      ['1001', RP(12_000_000), 0],
      ['3000', 0, RP(12_000_000)],
    ]).map((b) => ({ ...b, jenis: 'SALDO_AWAL' as const, grup_id: 'akt20-opening' }));
    const pembayaran = jurnal('akt20-pembayaran-campuran', '2026-03-10', 'Bayar pokok dan bunga', [
      ['2050', RP(10_000_000), 0],
      ['5063', RP(100_000), 0],
      ['1001', 0, RP(10_100_000)],
    ]).map((b) => ({ ...b, jenis: 'BAYAR' as const, grup_id: 'akt20-pembayaran-campuran' }));
    const balik = jurnal('akt20-balik-campuran', '2026-04-10', 'Koreksi pembayaran pinjaman', [
      ['1001', RP(10_100_000), 0],
      ['2050', 0, RP(10_000_000)],
      ['5063', 0, RP(100_000)],
    ]).map((b) => ({
      ...b,
      jenis: 'REVERSAL' as const,
      grup_id: 'akt20-pembayaran-campuran',
      reversal_of: 'akt20-pembayaran-campuran',
    }));

    const sebelumBalik = arusKas([...pembukaan, ...pembayaran, ...balik], {
      mulai: '2026-01-01', sampai: '2026-03-31',
    });
    expect(sebelumBalik.pendanaan.keluar).toBe(RP(10_000_000));
    expect(sebelumBalik.operasi.keluar).toBe(RP(100_000));
    expect(sebelumBalik.saldoAkhir).toBe(RP(1_900_000));

    const sesudahBalik = arusKas([...pembukaan, ...pembayaran, ...balik], {
      mulai: '2026-01-01', sampai: '2026-04-30',
    });
    expect(sesudahBalik.rows.find((r) => r.jurnal_id === 'akt20-balik-campuran' && r.kelompok === 'PENDANAAN'))
      .toMatchObject({ masuk: RP(10_000_000), keluar: 0 });
    expect(sesudahBalik.rows.find((r) => r.jurnal_id === 'akt20-balik-campuran' && r.kelompok === 'OPERASI'))
      .toMatchObject({ masuk: RP(100_000), keluar: 0 });
    expect(sesudahBalik.pendanaan.neto).toBe(0);
    expect(sesudahBalik.pendanaan.masuk).toBe(RP(10_000_000));
    expect(sesudahBalik.pendanaan.keluar).toBe(RP(10_000_000));
    expect(sesudahBalik.operasi.neto).toBe(0);
    expect(sesudahBalik.operasi.masuk).toBe(RP(100_000));
    expect(sesudahBalik.operasi.keluar).toBe(RP(100_000));
    expect(sesudahBalik.saldoAkhir).toBe(RP(12_000_000));
    expect(sesudahBalik.saldoAkhir).toBe(totalKas([...pembukaan, ...pembayaran, ...balik], undefined, '2026-04-30'));
  });

  it('membatalkan arus receipt pada tanggal asli agar tidak menghitung arus bruto palsu', () => {
    const grup = 'akt20-receipt-dibatalkan';
    const asli = jurnal('akt20-receipt-asli', '2026-05-10', 'Penerimaan yang dibatalkan', [
      ['1001', RP(1_000_000), 0],
      ['4005', 0, RP(1_000_000)],
    ]).map((b) => ({ ...b, jenis: 'TERIMA' as const, grup_id: grup }));
    const balik = jurnal('akt20-receipt-balik', '2026-05-10', 'Batalkan penerimaan', [
      ['4005', RP(1_000_000), 0],
      ['1001', 0, RP(1_000_000)],
    ]).map((b) => ({ ...b, jenis: 'REVERSAL' as const, grup_id: grup, reversal_of: 'akt20-receipt-asli' }));
    const ak = arusKas([...asli, ...balik], periode);

    expect(ak.rows).toEqual([]);
    expect(ak.operasi).toMatchObject({ masuk: 0, keluar: 0, neto: 0 });
    expect(ak.totalMasuk).toBe(0);
    expect(ak.totalKeluar).toBe(0);
    expect(ak.saldoAkhir).toBe(0);
  });

  it('menampilkan arus jurnal pengganti saja setelah pembatalan di tanggal asli', () => {
    const grup = 'akt20-receipt-dikoreksi';
    const asli = jurnal('akt20-receipt-keliru', '2026-05-10', 'Penerimaan keliru', [
      ['1001', RP(1_000_000), 0],
      ['4005', 0, RP(1_000_000)],
    ]).map((b) => ({ ...b, jenis: 'TERIMA' as const, grup_id: grup }));
    const balik = jurnal('akt20-receipt-cancel', '2026-05-10', 'Batalkan penerimaan keliru', [
      ['4005', RP(1_000_000), 0],
      ['1001', 0, RP(1_000_000)],
    ]).map((b) => ({ ...b, jenis: 'REVERSAL' as const, grup_id: grup, reversal_of: 'akt20-receipt-keliru' }));
    const pengganti = jurnal('akt20-receipt-pengganti', '2026-05-10', 'Penerimaan yang benar', [
      ['1001', RP(900_000), 0],
      ['4005', 0, RP(900_000)],
    ]).map((b) => ({ ...b, jenis: 'UMUM' as const, grup_id: grup }));
    const ak = arusKas([...asli, ...balik, ...pengganti], periode);

    expect(ak.rows).toHaveLength(1);
    expect(ak.rows[0]).toMatchObject({
      jurnal_id: 'akt20-receipt-pengganti',
      kelompok: 'OPERASI',
      masuk: RP(900_000),
      keluar: 0,
    });
    expect(ak.operasi.masuk).toBe(RP(900_000));
    expect(ak.totalMasuk).toBe(RP(900_000));
  });

  it('menghapus pokok dan bunga yang dibatalkan pada tanggal asal', () => {
    const grup = 'akt20-loan-dibatalkan';
    const asli = jurnal('akt20-loan-asli', '2026-05-11', 'Bayar pinjaman keliru', [
      ['2050', RP(10_000_000), 0],
      ['5063', RP(100_000), 0],
      ['1001', 0, RP(10_100_000)],
    ]).map((b) => ({ ...b, jenis: 'BAYAR' as const, grup_id: grup }));
    const balik = jurnal('akt20-loan-balik', '2026-05-11', 'Batalkan pembayaran keliru', [
      ['1001', RP(10_100_000), 0],
      ['2050', 0, RP(10_000_000)],
      ['5063', 0, RP(100_000)],
    ]).map((b) => ({ ...b, jenis: 'REVERSAL' as const, grup_id: grup, reversal_of: 'akt20-loan-asli' }));
    const ak = arusKas([...asli, ...balik], periode);

    expect(ak.rows).toEqual([]);
    expect(ak.pendanaan).toMatchObject({ masuk: 0, keluar: 0, neto: 0 });
    expect(ak.operasi).toMatchObject({ masuk: 0, keluar: 0, neto: 0 });
    expect(ak.totalMasuk).toBe(0);
    expect(ak.totalKeluar).toBe(0);
    expect(ak.saldoAkhir).toBe(0);
  });

  it('jurnal reklasifikasi D 2050 / K 2060 tanpa kas tidak menghasilkan arus kas', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt20-reklas', '2026-04-01', 'Reklasifikasi utang usaha', [
        ['2050', RP(400_000), 0],
        ['2060', 0, RP(400_000)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.rows.some((r) => r.jurnal_id === 'akt20-reklas')).toBe(false);
    expect(ak.rows.every((r) => r.jurnal_id === 'akt20-modal')).toBe(true);
    expect(ak.totalMasuk).toBe(RP(10_000_000));
    expect(ak.totalKeluar).toBe(0);
    expect(ak.kenaikan).toBe(RP(10_000_000));
    expect(ak.saldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(RP(10_000_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('menolak jurnal kas dengan sumber dan penggunaan lintas kategori yang ambigu', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt20-ambigu', '2026-04-10', 'Transaksi kas campuran lintas kategori', [
        ['1001', RP(50_000), 0],
        ['1050', RP(100_000), 0],
        ['2050', 0, RP(150_000)],
      ]),
    ];
    expect(() => arusKas(baris, periode)).toThrow(/komponen arus masuk dan keluar lintas kategori/i);
  });
});

describe('AKT-18 — transfer dan biaya pada jurnal kas gabungan', () => {
  const modalAwal = jurnal('akt18-modal', '2025-12-31', 'Modal awal', [
    ['1001', RP(1_000), 0],
    ['3000', 0, RP(1_000)],
  ]);
  const periode = { mulai: '2026-01-01', sampai: '2026-12-31' } as const;

  it('kas keluar > kas masuk: transfer 100 + operasi keluar 5, bukan operasi 100/105', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt18-keluar', '2026-01-10', 'Pindah dana + biaya', [
        ['1029', RP(100), 0],
        ['5003', RP(5), 0],
        ['1001', 0, RP(105)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.transfer).toMatchObject({ masuk: RP(100), keluar: RP(100), neto: 0 });
    expect(ak.operasi).toMatchObject({ masuk: 0, keluar: RP(5), neto: RP(-5) });
    expect(ak.investasi.neto).toBe(0);
    expect(ak.pendanaan.neto).toBe(0);

    const transferRows = ak.rows.filter((r) => r.kelompok === 'TRANSFER');
    expect(transferRows).toHaveLength(2);
    expect(transferRows.find((r) => r.akun_kode === '1029')).toMatchObject({
      masuk: RP(100),
      keluar: 0,
      lawan: ['1001'],
    });
    expect(transferRows.find((r) => r.akun_kode === '1001')).toMatchObject({
      masuk: 0,
      keluar: RP(100),
      lawan: ['1029'],
    });
    expect(ak.rows.filter((r) => r.kelompok === 'OPERASI')).toEqual([
      expect.objectContaining({ akun_kode: '1001', masuk: 0, keluar: RP(5), lawan: ['5003'] }),
    ]);

    // Transfer tidak masuk total arus; saldo akhir tetap mengikuti mutasi kas.
    expect(ak.totalMasuk).toBe(0);
    expect(ak.totalKeluar).toBe(RP(5));
    expect(ak.kenaikan).toBe(RP(-5));
    expect(ak.saldoAwal).toBe(RP(1_000));
    expect(ak.saldoAkhir).toBe(RP(995));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('kas masuk > kas keluar: transfer 100 + operasi masuk 5', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt18-masuk', '2026-02-10', 'Pindah dana + pendapatan', [
        ['1029', RP(105), 0],
        ['1001', 0, RP(100)],
        ['4005', 0, RP(5)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.transfer).toMatchObject({ masuk: RP(100), keluar: RP(100), neto: 0 });
    expect(ak.operasi).toMatchObject({ masuk: RP(5), keluar: 0, neto: RP(5) });
    expect(ak.rows.find((r) => r.kelompok === 'OPERASI')).toMatchObject({
      akun_kode: '1029',
      masuk: RP(5),
      keluar: 0,
      lawan: ['4005'],
    });

    expect(ak.totalMasuk).toBe(RP(5));
    expect(ak.totalKeluar).toBe(0);
    expect(ak.kenaikan).toBe(RP(5));
    expect(ak.saldoAwal).toBe(RP(1_000));
    expect(ak.saldoAkhir).toBe(RP(1_005));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('tanpa akun non-kas tetap transfer murni dan tidak masuk total arus', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt18-murni', '2026-03-10', 'Pindah dana', [
        ['1029', RP(100), 0],
        ['1001', 0, RP(100)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.transfer).toMatchObject({ masuk: RP(100), keluar: RP(100), neto: 0 });
    expect(ak.rows.filter((r) => r.kelompok === 'TRANSFER')).toHaveLength(2);
    expect(ak.rows.some((r) => r.kelompok === 'OPERASI')).toBe(false);
    expect(ak.totalMasuk).toBe(0);
    expect(ak.totalKeluar).toBe(0);
    expect(ak.kenaikan).toBe(0);
    expect(ak.saldoAwal).toBe(RP(1_000));
    expect(ak.saldoAkhir).toBe(RP(1_000));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('banyak akun kas dan non-kas: alokasi FIFO tidak melebihi arus sebenarnya', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt18-banyak', '2026-04-10', 'Konsolidasi beberapa dompet', [
        ['1029', RP(100), 0],
        ['1001', RP(40), 0],
        ['1015', 0, RP(120)],
        ['2050', 0, RP(10)],
        ['4005', 0, RP(10)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    // Neto: bank +100, kas +40, tunai −120 → porsi transfer = 120.
    expect(ak.transfer).toMatchObject({ masuk: RP(120), keluar: RP(120), neto: 0 });
    expect(ak.operasi).toMatchObject({ masuk: RP(10), keluar: 0, neto: RP(10) });
    expect(ak.pendanaan).toMatchObject({ masuk: RP(10), keluar: 0, neto: RP(10) });

    const transferRows = ak.rows.filter((r) => r.kelompok === 'TRANSFER');
    expect(transferRows).toHaveLength(3);
    expect(transferRows.find((r) => r.akun_kode === '1029')).toMatchObject({ masuk: RP(100), keluar: 0 });
    expect(transferRows.find((r) => r.akun_kode === '1001')).toMatchObject({ masuk: RP(20), keluar: 0 });
    expect(transferRows.find((r) => r.akun_kode === '1015')).toMatchObject({ masuk: 0, keluar: RP(120) });
    // Setiap baris transfer tidak boleh melebihi neto dompet pada jurnal itu.
    for (const r of transferRows) {
      expect(r.masuk + r.keluar).toBeLessThanOrEqual(RP(120));
    }

    expect(ak.totalMasuk).toBe(RP(20));
    expect(ak.totalKeluar).toBe(0);
    expect(ak.kenaikan).toBe(RP(20));
    expect(ak.saldoAwal).toBe(RP(1_000));
    expect(ak.saldoAkhir).toBe(RP(1_020));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });

  it('sisa jurnal campuran mengikuti sifat akun non-kas: piutang 1050 → OPERASI', () => {
    const baris = [
      ...modalAwal,
      ...jurnal('akt18-investasi', '2026-05-10', 'Pindah dana + pelunasan pinjaman', [
        ['1029', RP(105), 0],
        ['1001', 0, RP(100)],
        ['1050', 0, RP(5)],
      ]),
    ];
    const ak = arusKas(baris, periode);

    expect(ak.transfer).toMatchObject({ masuk: RP(100), keluar: RP(100), neto: 0 });
    expect(ak.operasi).toMatchObject({ masuk: RP(5), keluar: 0, neto: RP(5) });
    expect(ak.investasi.neto).toBe(0);
    expect(ak.rows.find((r) => r.kelompok === 'OPERASI')).toMatchObject({
      akun_kode: '1029',
      masuk: RP(5),
      keluar: 0,
      lawan: ['1050'],
    });

    expect(ak.totalMasuk).toBe(RP(5));
    expect(ak.totalKeluar).toBe(0);
    expect(ak.kenaikan).toBe(RP(5));
    expect(ak.saldoAwal).toBe(RP(1_000));
    expect(ak.saldoAkhir).toBe(RP(1_005));
    expect(ak.saldoAkhir).toBe(totalKas(baris, undefined, '2026-12-31'));
  });
});

describe('P0-5 — dashboard dari jurnal', () => {
  it('kas tunai, total LPD, dan badge BALANCE dihitung dari baris jurnal', () => {
    const d = buildDashboardJurnal(BARIS, [{ tahun: 2025 }], '2026-12-31');
    expect(d.kasTunai).toBe(RP(3_500_000));
    expect(d.rincianLpd['1015']).toBe(RP(5_000_000));
    expect(d.totalLpd).toBe(RP(5_000_000));
    expect(d.aktiva).toBe(RP(12_500_000));
    expect(d.pasiva).toBe(RP(12_500_000));
    expect(d.selisih).toBe(0);
    expect(d.balance).toBe(true);
    expect(d.badge).toBe('BALANCE');
  });
});

describe('P0-5 — data kosong', () => {
  it('semua laporan aman dan Neraca Saldo tetap nol', () => {
    const ns = neracaSaldo([], '2026-12-31');
    expect(ns.totalDebit).toBe(0);
    expect(ns.totalKredit).toBe(0);
    expect(ns.selisih).toBe(0);
    expect(ns.seimbang).toBe(true);

    const n = neraca([], '2026-12-31');
    expect(n.totalAset).toBe(0);
    expect(n.totalPasiva).toBe(0);
    expect(n.balance).toBe(true);

    const lr = labaRugi([], { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(lr.laba).toBe(0);
    expect(lr.defisit).toBe(false);

    const ak = arusKas([], { mulai: '2026-01-01', sampai: '2026-12-31' });
    expect(ak.saldoAwal).toBe(0);
    expect(ak.saldoAkhir).toBe(0);
    expect(ak.rows).toEqual([]);
  });
});

describe('P0-5 — adapter DB (baris jurnal → laporan)', () => {
  it('listBarisJurnal membaca kepala + baris dan laporan tetap seimbang', () => {
    const db = freshDb();
    try {
      insertJurnalTervalidasi(
        db,
        { id: 'db-1', tanggal: '2026-01-01', no_bukti: 'JU-2026-0001', keterangan: 'Modal' },
        [
          { akun_kode: '1001', debit: RP(1_000_000), kredit: 0 },
          { akun_kode: '3000', debit: 0, kredit: RP(1_000_000) },
        ],
      );
      insertJurnalTervalidasi(
        db,
        { id: 'db-2', tanggal: '2026-02-01', no_bukti: 'JU-2026-0002', keterangan: 'Parkir' },
        [
          { akun_kode: '1001', debit: RP(500_000), kredit: 0 },
          { akun_kode: '4005', debit: 0, kredit: RP(500_000) },
        ],
      );
      insertJurnalTervalidasi(
        db,
        { id: 'db-3', tanggal: '2026-03-01', no_bukti: 'JU-2026-0003', keterangan: 'Beban' },
        [
          { akun_kode: '5010', debit: RP(200_000), kredit: 0 },
          { akun_kode: '1001', debit: 0, kredit: RP(200_000) },
        ],
      );

      const baris = listBarisJurnal(db);
      expect(baris).toHaveLength(6);
      expect(baris[0]).toMatchObject({
        jurnal_id: 'db-1',
        baris_id: expect.any(Number),
        tanggal: '2026-01-01',
        no_bukti: 'JU-2026-0001',
        keterangan: 'Modal',
        akun_kode: '1001',
        debit: RP(1_000_000),
        kredit: 0,
      });
      expect(baris.map((b) => b.jurnal_id)).toEqual(['db-1', 'db-1', 'db-2', 'db-2', 'db-3', 'db-3']);

      const ns = neracaSaldo(baris, '2026-12-31');
      expect(ns.selisih).toBe(0);
      expect(ns.totalDebit).toBe(ns.totalKredit);
      expect(saldoAkun(baris, '1001', '2026-12-31')).toBe(RP(1_300_000));
      expect(labaRugi(baris, { mulai: '2026-01-01', sampai: '2026-12-31' }).laba).toBe(RP(300_000));
      expect(neraca(baris, '2026-12-31').balance).toBe(true);
      expect(arusKas(baris, { mulai: '2026-01-01', sampai: '2026-12-31' }).saldoAkhir).toBe(
        RP(1_300_000),
      );
    } finally {
      db.close();
    }
  });

  it('filter listBarisJurnal per tanggal/akun/jurnal', () => {
    const db = freshDb();
    try {
      insertJurnalTervalidasi(
        db,
        { id: 'f-1', tanggal: '2026-01-01', keterangan: 'Satu' },
        [
          { akun_kode: '1001', debit: 100, kredit: 0 },
          { akun_kode: '4005', debit: 0, kredit: 100 },
        ],
      );
      insertJurnalTervalidasi(
        db,
        { id: 'f-2', tanggal: '2026-02-01', keterangan: 'Dua' },
        [
          { akun_kode: '1029', debit: 200, kredit: 0 },
          { akun_kode: '4001', debit: 0, kredit: 200 },
        ],
      );
      expect(listBarisJurnal(db, { mulai: '2026-02-01' }).map((b) => b.jurnal_id)).toEqual([
        'f-2',
        'f-2',
      ]);
      expect(listBarisJurnal(db, { akun_kode: '1001' }).map((b) => b.jurnal_id)).toEqual(['f-1']);
      expect(listBarisJurnal(db, { jurnal_id: 'f-2' })).toHaveLength(2);
    } finally {
      db.close();
    }
  });
});

describe('AKT-23 — akun asing ditolak di semua laporan', () => {
  const pesanAkun = (kode: string): RegExp =>
    new RegExp(`^Akun ${kode} pada jurnal tidak dikenal di COA\\.$`);

  const denganAkunAsing = (kode: string): BarisJurnalSumber[] => [
    ...BARIS,
    ...jurnal(`akt23-${kode}`, '2026-04-01', 'Jurnal akun asing', [
      [kode, RP(100), 0],
      ['1001', 0, RP(100)],
    ]),
  ];

  const semuaLaporan = (baris: BarisJurnalSumber[]): Array<() => unknown> => [
    () => neracaSaldo(baris, '2026-12-31'),
    () => labaRugi(baris, { mulai: '2026-01-01', sampai: '2026-12-31' }),
    () => arusKas(baris, { mulai: '2026-01-01', sampai: '2026-12-31' }),
    () => bukuBesar(baris, '1001'),
  ];

  it('neracaSaldo, labaRugi, arusKas, dan bukuBesar menolak akun 9999', () => {
    for (const laporan of semuaLaporan(denganAkunAsing('9999'))) {
      expect(laporan).toThrow(pesanAkun('9999'));
    }
  });

  it('pesan menyebut kode akun asing yang benar (9998), bukan kode lain', () => {
    for (const laporan of semuaLaporan(denganAkunAsing('9998'))) {
      expect(laporan).toThrow(pesanAkun('9998'));
    }
  });

  it('laporan normal tanpa akun asing tetap berjalan', () => {
    const periode = { mulai: '2026-01-01', sampai: '2026-12-31' };
    expect(() => neracaSaldo(BARIS, '2026-12-31')).not.toThrow();
    expect(() => labaRugi(BARIS, periode)).not.toThrow();
    expect(() => arusKas(BARIS, periode)).not.toThrow();
    expect(() => bukuBesar(BARIS, '1001')).not.toThrow();
  });
});
