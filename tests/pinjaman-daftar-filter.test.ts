// UI-PJ07 — helper murni filter daftar pinjaman dan status header detail.

import { describe, expect, it } from 'vitest';
import type { Pinjaman } from '../src/core/types.js';
import {
  filterDaftarPinjaman,
  statusPinjamanTampil,
} from '../src/renderer/components/pinjaman/bantuan.js';

function pinjaman(ubah: Partial<Pinjaman> = {}): Pinjaman {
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

const aktif = pinjaman({ id: 'p-aktif', kreditur: 'LPD Sumber Rejeki' });
const batal = pinjaman({
  id: 'p-batal',
  kreditur: 'LPD Batal',
  status: 'DIBATALKAN',
  outstanding: 0,
});
const lunas = pinjaman({
  id: 'p-lunas',
  kreditur: 'LPD Lunas',
  outstanding: 0,
});

describe('UI-PJ07 — filter status dan pencarian kreditur', () => {
  it('filter Aktif menyembunyikan pinjaman dibatalkan tetapi mempertahankan lunas', () => {
    const hasil = filterDaftarPinjaman([aktif, batal, lunas], 'aktif', '');
    expect(hasil.map((p) => p.id)).toEqual(['p-aktif', 'p-lunas']);
  });

  it('filter Semua menampilkan seluruh pinjaman', () => {
    expect(filterDaftarPinjaman([aktif, batal], 'semua', '')).toHaveLength(2);
  });

  it('filter Dibatalkan hanya menampilkan pinjaman dibatalkan', () => {
    const hasil = filterDaftarPinjaman([aktif, batal, lunas], 'dibatalkan', '');
    expect(hasil.map((p) => p.id)).toEqual(['p-batal']);
  });

  it('mencari kreditur tanpa membedakan huruf besar/kecil dan spasi tepi', () => {
    expect(filterDaftarPinjaman([aktif, batal], 'semua', '  sumber ')).toEqual([
      aktif,
    ]);
    expect(filterDaftarPinjaman([aktif, batal], 'semua', 'LPD')).toHaveLength(2);
    expect(filterDaftarPinjaman([aktif, batal], 'semua', 'tidak ada')).toEqual([]);
  });

  it('menggabungkan filter status dan pencarian', () => {
    expect(filterDaftarPinjaman([aktif, batal], 'aktif', 'batal')).toEqual([]);
    expect(filterDaftarPinjaman([aktif, batal], 'dibatalkan', 'batal')).toEqual([
      batal,
    ]);
  });
});

describe('UI-PJ07 — status header detail', () => {
  it('membedakan aktif, dibatalkan, dan lunas', () => {
    expect(statusPinjamanTampil(aktif)).toBe('Aktif');
    expect(statusPinjamanTampil(batal)).toBe('Dibatalkan');
    expect(statusPinjamanTampil(lunas)).toBe('Lunas');
    expect(
      statusPinjamanTampil(pinjaman({ outstanding: undefined, sisa_pokok_awal: 0 })),
    ).toBe('Lunas');
  });
});
