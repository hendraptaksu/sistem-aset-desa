// UI-PJ04 — modal Rekonsiliasi Pinjaman + lazy load.
//
// Fokus:
// - keputusan muat/cache diekstrak ke helper murni dan diuji semua cabang;
// - modal tidak dirender (dan karena itu tidak memuat data) sebelum tombol
//   "Periksa rekonsiliasi" ditekan;
// - isi modal baca-saja tetap memuat teks/angka/aksi cetak yang sama dan tidak
//   menawarkan tombol koreksi.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { HasilRekonsiliasiPinjaman } from '../src/core/pinjamanRekonsiliasi.js';
import type { Pinjaman } from '../src/core/types.js';
import { PinjamanTab } from '../src/renderer/components/PinjamanTab.js';
import { RekonsiliasiModal } from '../src/renderer/components/pinjaman/RekonsiliasiModal.js';
import { perluMuatRekonsiliasi } from '../src/renderer/components/pinjaman/bantuan.js';

const RP = (rupiah: number): number => rupiah * 100;

function daftar(): Pinjaman[] {
  return [
    {
      id: 'pj-001',
      kreditur: 'LPD Desa Adat',
      akun_kas: '1014',
      akun_bunga: '5063',
      pokok_awal: RP(12_000_000),
      sisa_pokok_awal: RP(12_000_000),
      tanggal_mulai: '2026-01-02',
      tenor_bulan: 4,
      jurnal_pencairan_id: 'j-pencairan',
      catatan: '',
      created_at: '2026-01-02T00:00:00.000Z',
    },
  ];
}

const hasil: HasilRekonsiliasiPinjaman[] = [
  {
    pinjaman_id: 'pj-001',
    gl: RP(9_000_000),
    jadwal: RP(9_000_000),
    selisih: 0,
    cocok: true,
    pesan: 'Sisa pokok cocok dengan saldo jurnal 2050.',
  },
  {
    pinjaman_id: 'pj-002',
    gl: RP(5_000_000),
    jadwal: RP(4_000_000),
    selisih: RP(1_000_000),
    cocok: false,
    pesan:
      'Ada selisih; aplikasi tidak mengoreksi otomatis. Periksa jurnal atau Saldo Awal 2050.',
  },
];

describe('UI-PJ04 — helper perluMuatRekonsiliasi', () => {
  it('tidak memuat sebelum modal pernah dibuka', () => {
    expect(
      perluMuatRekonsiliasi({
        buka: false,
        daftarBerubah: false,
        sudahAdaHasil: false,
      }),
    ).toBe(false);
    expect(
      perluMuatRekonsiliasi({
        buka: false,
        daftarBerubah: true,
        sudahAdaHasil: true,
      }),
    ).toBe(false);
  });

  it('memuat saat buka pertama', () => {
    expect(
      perluMuatRekonsiliasi({
        buka: true,
        daftarBerubah: false,
        sudahAdaHasil: false,
      }),
    ).toBe(true);
  });

  it('buka ulang memakai cache selama daftar belum berubah', () => {
    expect(
      perluMuatRekonsiliasi({
        buka: true,
        daftarBerubah: false,
        sudahAdaHasil: true,
      }),
    ).toBe(false);
  });

  it('memuat ulang setelah daftar pinjaman berubah', () => {
    expect(
      perluMuatRekonsiliasi({
        buka: true,
        daftarBerubah: true,
        sudahAdaHasil: true,
      }),
    ).toBe(true);
  });

  it('hasil kosong tetap dianggap cache sah', () => {
    // `null` = belum pernah dimuat; array kosong = hasil sah berisi nol baris.
    let cache: HasilRekonsiliasiPinjaman[] | null = null;
    expect(
      perluMuatRekonsiliasi({
        buka: true,
        daftarBerubah: false,
        sudahAdaHasil: cache !== null,
      }),
    ).toBe(true);

    cache = []; // backend menjawab: belum ada pinjaman untuk direkonsiliasi
    expect(
      perluMuatRekonsiliasi({
        buka: true,
        daftarBerubah: false,
        sudahAdaHasil: cache !== null,
      }),
    ).toBe(false);
  });
});

describe('UI-PJ04 — modal rekonsiliasi', () => {
  const html = renderToStaticMarkup(
    createElement(RekonsiliasiModal, {
      list: daftar(),
      rekonsiliasi: hasil,
      rekonsiliasiBusy: false,
      rekonsiliasiErr: null,
      memuatDaftar: false,
      jumlahSelisihRekonsiliasi: 1,
      onTutup: () => {
        /* baca-saja */
      },
    }),
  );

  it('memakai kontrak Modal: judul, aria-modal, dan lebar max-w-4xl', () => {
    expect(html).toContain('Rekonsiliasi Pinjaman');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('max-width:56rem');
  });

  it('menampilkan tabel, status, dan peringatan yang sama tanpa tombol koreksi', () => {
    expect(html).toContain('Saldo jurnal 2050');
    expect(html).toContain('Jadwal');
    expect(html).toContain('Selisih');
    expect(html).toContain('Cocok');
    expect(html).toContain('tidak mengoreksi otomatis');
    expect(html).toContain('tidak menyediakan tombol koreksi');
    expect(html).toContain('Pratinjau Cetak');
    expect(html).toContain('Simpan PDF');
    expect(html).not.toContain('Koreksi Rekonsiliasi');
  });
});

describe('UI-PJ04 — lazy load di halaman Pinjaman', () => {
  const html = renderToStaticMarkup(createElement(PinjamanTab));

  it('menyediakan tombol pembuka tanpa merender modal rekonsiliasi saat mount', () => {
    expect(html).toContain('Periksa rekonsiliasi');
    expect(html).toContain('Catat Pinjaman Baru');
    // Modal belum dibuka: judul, tabel, dan status rekonsiliasi tidak dirender.
    expect(html).not.toContain('Rekonsiliasi Pinjaman');
    expect(html).not.toContain('Saldo jurnal 2050');
    expect(html).not.toContain('Menghitung rekonsiliasi');
  });
});
