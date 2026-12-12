// UI-PJ06 — fungsi murni sub-tab Ringkasan Pinjaman.
//
// Fokus: batas akhir bulan, tanggal terlewat, status SEBAGIAN, pengecualian
// LUNAS dan pinjaman DIBATALKAN, urutan stabil, serta KPI total/count.

import { describe, expect, it } from 'vitest';
import type { Pinjaman, PinjamanAngsuran } from '../src/core/types.js';
import {
  akhirBulanBerjalan,
  angsuranPerluDibayar,
  jatuhTempoBerikutnya,
  ringkasanPinjaman,
} from '../src/core/pinjamanRingkasan.js';

const SEKARANG = '2026-02-15';

function pinjaman(
  ubah: Partial<Pinjaman> & { angsuran?: PinjamanAngsuran[] } = {},
): Pinjaman {
  return {
    id: 'p-1',
    kreditur: 'LPD Contoh',
    akun_kas: '1001',
    akun_bunga: '5063',
    pokok_awal: 1_000_000,
    sisa_pokok_awal: 1_000_000,
    tanggal_mulai: '2026-01-01',
    tenor_bulan: 2,
    jurnal_pencairan_id: 'j-1',
    catatan: '',
    created_at: '2026-01-01T00:00:00.000Z',
    outstanding: 1_000_000,
    status: 'AKTIF',
    angsuran: [],
    ...ubah,
  };
}

function angsuran(
  ke: number,
  jatuh_tempo: string,
  ubah: Partial<PinjamanAngsuran> = {},
): PinjamanAngsuran {
  return {
    id: ke,
    pinjaman_id: 'p-1',
    ke,
    jatuh_tempo,
    pokok: 1_000_000,
    bunga: 100_000,
    catatan: '',
    status: 'BELUM',
    dibayar: false,
    pinjaman_bayar_id: null,
    tanggal_bayar: null,
    jurnal_id: null,
    ...ubah,
  };
}

describe('UI-PJ06 — akhir bulan dan angsuran perlu dibayar', () => {
  it('menghitung akhir bulan berjalan termasuk tahun kabisat', () => {
    expect(akhirBulanBerjalan('2026-02-15')).toBe('2026-02-28');
    expect(akhirBulanBerjalan('2024-02-01')).toBe('2024-02-29');
    expect(akhirBulanBerjalan('2026-12-31')).toBe('2026-12-31');
  });

  it('memasukkan jatuh tempo hari terakhir bulan dan mengecualikan hari pertama bulan berikutnya', () => {
    const p = pinjaman({
      angsuran: [
        angsuran(1, '2026-02-28'),
        angsuran(2, '2026-03-01'),
      ],
    });
    const hasil = angsuranPerluDibayar([p], SEKARANG);
    expect(hasil).toHaveLength(1);
    expect(hasil[0]!.angsuran.jatuh_tempo).toBe('2026-02-28');
  });

  it('memasukkan tanggal yang sudah terlewat', () => {
    const p = pinjaman({
      angsuran: [angsuran(1, '2025-12-01'), angsuran(2, '2026-01-10')],
    });
    expect(angsuranPerluDibayar([p], SEKARANG).map((b) => b.angsuran.ke)).toEqual([
      1, 2,
    ]);
  });

  it('memasukkan status SEBAGIAN dan mengecualikan LUNAS', () => {
    const p = pinjaman({
      angsuran: [
        angsuran(1, '2026-02-05', {
          status: 'SEBAGIAN',
          pokok_dibayar: 400_000,
          sisa_pokok: 600_000,
          bunga_dibayar: 0,
          sisa_bunga: 100_000,
        }),
        angsuran(2, '2026-02-10', { status: 'LUNAS', dibayar: true }),
      ],
    });
    const hasil = angsuranPerluDibayar([p], SEKARANG);
    expect(hasil).toHaveLength(1);
    expect(hasil[0]!.status).toBe('SEBAGIAN');
    expect(hasil[0]!.sisaPokok).toBe(600_000);
    expect(hasil[0]!.sisaBunga).toBe(100_000);
  });

  it('mengecualikan seluruh angsuran pinjaman DIBATALKAN', () => {
    const p = pinjaman({
      status: 'DIBATALKAN',
      angsuran: [angsuran(1, '2026-01-01')],
    });
    expect(angsuranPerluDibayar([p], SEKARANG)).toEqual([]);
  });

  it('mengurutkan menurut jatuh tempo dan stabil untuk tanggal yang sama', () => {
    const akhir = pinjaman({
      id: 'p-b',
      kreditur: 'LPD B',
      angsuran: [angsuran(1, '2026-02-28')],
    });
    const awal = pinjaman({
      id: 'p-a',
      kreditur: 'LPD A',
      angsuran: [angsuran(1, '2026-01-05')],
    });
    const seriPertama = pinjaman({
      id: 'p-c',
      kreditur: 'LPD C',
      angsuran: [angsuran(1, '2026-02-10')],
    });
    const seriKedua = pinjaman({
      id: 'p-d',
      kreditur: 'LPD D',
      angsuran: [angsuran(1, '2026-02-10')],
    });

    const hasil = angsuranPerluDibayar(
      [akhir, awal, seriPertama, seriKedua],
      SEKARANG,
    );
    expect(hasil.map((b) => b.pinjaman.id)).toEqual(['p-a', 'p-c', 'p-d', 'p-b']);
  });

  it('menghitung KPI total sisa pokok, jumlah aktif, dan jumlah jatuh tempo', () => {
    const p1 = pinjaman({
      id: 'p-1',
      outstanding: 100_000,
      angsuran: [
        angsuran(1, '2026-02-01'),
        angsuran(2, '2026-03-01'),
      ],
    });
    const p2 = pinjaman({
      id: 'p-2',
      outstanding: 50_000,
      angsuran: [
        angsuran(1, '2026-02-28', { status: 'LUNAS', dibayar: true }),
        angsuran(2, '2026-02-10', { status: 'SEBAGIAN' }),
      ],
    });
    const batal = pinjaman({
      id: 'p-3',
      outstanding: 999_999,
      status: 'DIBATALKAN',
      angsuran: [angsuran(1, '2026-01-01')],
    });

    const hasil = ringkasanPinjaman([p1, p2, batal], SEKARANG);
    expect(hasil.totalSisaPokok).toBe(150_000);
    expect(hasil.jumlahPinjamanAktif).toBe(2);
    expect(hasil.jumlahAngsuranJatuhTempo).toBe(2);
    expect(hasil.pinjamanAktif.map((p) => p.id)).toEqual(['p-1', 'p-2']);
    expect(hasil.perluDibayar.map((b) => b.pinjaman.id)).toEqual(['p-1', 'p-2']);
  });

  it('mengambil jatuh tempo terdekat dari angsuran yang belum lunas', () => {
    const p = pinjaman({
      angsuran: [
        angsuran(1, '2026-02-01', { status: 'LUNAS', dibayar: true }),
        angsuran(2, '2026-04-01'),
        angsuran(3, '2026-03-01'),
      ],
    });
    expect(jatuhTempoBerikutnya(p)).toBe('2026-03-01');
    expect(
      jatuhTempoBerikutnya(
        pinjaman({
          angsuran: [angsuran(1, '2026-02-01', { status: 'LUNAS', dibayar: true })],
        }),
      ),
    ).toBeNull();
  });

  it('T-PJ12: pinjaman lunas penuh tidak muncul di Perlu dibayar', () => {
    const lunas = pinjaman({
      id: 'p-lunas',
      outstanding: 0,
      angsuran: [
        angsuran(1, '2026-02-01', { status: 'LUNAS', dibayar: true }),
        angsuran(2, '2026-02-10', { status: 'LUNAS', dibayar: true }),
      ],
    });
    const pokokLunasBungaBelum = pinjaman({
      id: 'p-bunga',
      outstanding: 0,
      angsuran: [
        angsuran(1, '2026-02-05', {
          status: 'SEBAGIAN',
          sisa_pokok: 0,
          sisa_bunga: 100_000,
        }),
      ],
    });

    const hasil = ringkasanPinjaman([lunas, pokokLunasBungaBelum], SEKARANG);
    expect(hasil.jumlahPinjamanAktif).toBe(1);
    expect(hasil.pinjamanAktif.map((p) => p.id)).toEqual(['p-bunga']);
    expect(hasil.perluDibayar.map((b) => b.pinjaman.id)).toEqual(['p-bunga']);
    expect(hasil.perluDibayar[0]!.sisaPokok).toBe(0);
    expect(hasil.perluDibayar[0]!.sisaBunga).toBe(100_000);
  });
});
