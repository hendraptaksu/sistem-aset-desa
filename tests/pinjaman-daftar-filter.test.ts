// UI-PJ07 — helper murni filter daftar pinjaman dan status header detail.
// T-PJ12 — definisi status memakai statusPinjaman (seluruh angsuran).

import { describe, expect, it } from 'vitest';
import type { Pinjaman, PinjamanAngsuran } from '../src/core/types.js';
import {
  PILIHAN_FILTER_PINJAMAN,
  filterDaftarPinjaman,
  statusPinjaman,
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

function angsuran(
  ke: number,
  ubah: Partial<PinjamanAngsuran> = {},
): PinjamanAngsuran {
  return {
    id: ke,
    pinjaman_id: 'p-1',
    ke,
    jatuh_tempo: `2026-01-${String(ke).padStart(2, '0')}`,
    pokok: 500_000,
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
const lunasJadwal = pinjaman({
  id: 'p-lunas-jadwal',
  kreditur: 'LPD Lunas Jadwal',
  outstanding: 0,
  angsuran: [angsuran(1, { status: 'LUNAS', dibayar: true })],
});
const pokokLunasBungaBelum = pinjaman({
  id: 'p-bunga',
  kreditur: 'LPD Bunga',
  outstanding: 0,
  angsuran: [
    angsuran(1, {
      status: 'SEBAGIAN',
      sisa_pokok: 0,
      sisa_bunga: 100_000,
    }),
  ],
});

describe('UI-PJ07 — filter status dan pencarian kreditur', () => {
  it('filter Aktif hanya memuat pinjaman berstatus Aktif, bukan Lunas/Batal', () => {
    const hasil = filterDaftarPinjaman(
      [aktif, batal, lunas, lunasJadwal, pokokLunasBungaBelum],
      'aktif',
      '',
    );
    expect(hasil.map((p) => p.id)).toEqual(['p-aktif', 'p-bunga']);
  });

  it('filter Lunas hanya memuat pinjaman yang seluruh angsurannya lunas', () => {
    const hasil = filterDaftarPinjaman(
      [aktif, batal, lunas, lunasJadwal, pokokLunasBungaBelum],
      'lunas',
      '',
    );
    expect(hasil.map((p) => p.id)).toEqual(['p-lunas', 'p-lunas-jadwal']);
  });

  it('filter Semua menampilkan seluruh pinjaman', () => {
    expect(
      filterDaftarPinjaman([aktif, batal, lunas, pokokLunasBungaBelum], 'semua', ''),
    ).toHaveLength(4);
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

  it('pilihan filter memuat Aktif, Lunas, Semua, dan Dibatalkan tanpa duplikat', () => {
    expect(PILIHAN_FILTER_PINJAMAN.map((p) => p.id)).toEqual([
      'aktif',
      'lunas',
      'semua',
      'dibatalkan',
    ]);
    expect(new Set(PILIHAN_FILTER_PINJAMAN.map((p) => p.id)).size).toBe(
      PILIHAN_FILTER_PINJAMAN.length,
    );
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

  it('T-PJ12: pokok lunas tetapi bunga belum tetap Aktif dan diberi penanda', () => {
    expect(statusPinjamanTampil(pokokLunasBungaBelum)).toBe('Aktif');
    expect(statusPinjaman(pokokLunasBungaBelum)).toEqual({
      status: 'Aktif',
      pokokLunasBungaBelum: true,
    });
  });

  it('T-PJ12: semua angsuran LUNAS dan outstanding 0 baru berstatus Lunas', () => {
    expect(statusPinjaman(lunasJadwal)).toEqual({
      status: 'Lunas',
      pokokLunasBungaBelum: false,
    });
    expect(
      statusPinjaman(
        pinjaman({
          outstanding: 0,
          angsuran: [angsuran(1, { status: 'LUNAS', dibayar: true })],
        }),
      ),
    ).toEqual({ status: 'Lunas', pokokLunasBungaBelum: false });
  });

  it('T-PJ12: DIBATALKAN menang atas kondisi angsuran apa pun', () => {
    expect(
      statusPinjaman(
        pinjaman({
          status: 'DIBATALKAN',
          outstanding: 0,
          angsuran: [angsuran(1, { status: 'LUNAS', dibayar: true })],
        }),
      ),
    ).toEqual({ status: 'Dibatalkan', pokokLunasBungaBelum: false });
  });

  it('T-PJ12: pinjaman tanpa jadwal dan outstanding 0 adalah Lunas', () => {
    expect(statusPinjaman(pinjaman({ outstanding: 0, angsuran: [] }))).toEqual({
      status: 'Lunas',
      pokokLunasBungaBelum: false,
    });
  });
});
