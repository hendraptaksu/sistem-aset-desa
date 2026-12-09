// T-PJ02 — cetak/ekspor Kartu Utang + Rekonsiliasi pinjaman.
//
// Kontrak:
// - builder HTML memakai kop organisasi + periode, dan angka dari
//   `MutasiPinjamanHasil` / `HasilRekonsiliasiPinjaman` (bukan hitung ulang);
// - teks bebas (kreditur/pesan) di-escape;
// - rekonsiliasi selalu menyertakan catatan "tidak mengoreksi otomatis";
// - tab Pinjaman menyediakan Pratinjau Cetak + Simpan PDF yang nonaktif saat
//   data belum siap.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { MutasiPinjamanHasil } from '../src/core/pinjamanMutasi.js';
import type { HasilRekonsiliasiPinjaman } from '../src/core/pinjamanRekonsiliasi.js';
import {
  pinjamanMutasiToHtml,
  rekonsiliasiPinjamanToHtml,
} from '../src/features/export/workbooks.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const baca = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

const RP = (rupiah: number): number => rupiah * 100;

const mutasi: MutasiPinjamanHasil = {
  pinjaman: {
    id: 'pj-001',
    kreditur: 'LPD <Desa> & Adat',
    akun_bunga: '5063',
    sisa_pokok_awal: RP(10_000_000),
    tanggal_mulai: '2026-01-02',
  },
  periode: {
    mode: 'bulan',
    mulai: '2026-01-01',
    sampai: '2026-01-31',
    label: 'Januari 2026',
    bulan: '2026-01',
  },
  saldo_awal_periode: RP(10_000_000),
  total_pokok: RP(4_000_000),
  total_bunga: RP(400_000),
  total_denda: RP(50_000),
  total_kas_keluar: RP(4_450_000),
  saldo_akhir_periode: RP(6_000_000),
  outstanding: RP(6_000_000),
  bulanan: [
    {
      bulan: '2026-01',
      mulai: '2026-01-01',
      sampai: '2026-01-31',
      saldo_awal: RP(10_000_000),
      pokok: RP(4_000_000),
      bunga: RP(400_000),
      denda: RP(50_000),
      kas_keluar: RP(4_450_000),
      saldo_akhir: RP(6_000_000),
      jurnal_ids: ['j-1'],
      pembayaran: [
        {
          pembayaran_id: 'b-1',
          jurnal_id: 'j-1',
          tanggal: '2026-01-15',
          tanggal_bayar: '2026-01-15',
          no_bukti: 'JU-2026-0007',
          keterangan: 'Bayar angsuran Januari',
          catatan: '',
          angsuran_id: 1,
          pokok: RP(4_000_000),
          bunga: RP(400_000),
          denda: RP(50_000),
          kas_keluar: RP(4_450_000),
        },
      ],
    },
  ],
  jadwal: [
    {
      angsuran_id: 1,
      ke: 1,
      jatuh_tempo: '2026-01-15',
      catatan: 'Angsuran 1',
      pokok_jadwal: RP(4_000_000),
      bunga_jadwal: RP(400_000),
      pokok_realisasi: RP(4_000_000),
      bunga_realisasi: RP(400_000),
      denda_realisasi: RP(50_000),
      selisih_pokok: 0,
      selisih_bunga: 0,
      dibayar: true,
      status: 'LUNAS',
      jumlah_pembayaran: 1,
      pembayaran_id: 'b-1',
      jurnal_id: 'j-1',
      no_bukti: 'JU-2026-0007',
      tanggal_bayar: '2026-01-15',
      tanggal_jurnal: '2026-01-15',
    },
  ],
};

const rekonsiliasi: HasilRekonsiliasiPinjaman[] = [
  {
    pinjaman_id: 'pj-001',
    gl: RP(6_000_000),
    jadwal: RP(6_000_000),
    selisih: 0,
    cocok: true,
    pesan: 'Outstanding GL 2050 dan jadwal pinjaman cocok: Rp 6.000.000.',
  },
  {
    pinjaman_id: 'pj-002',
    gl: RP(5_000_000),
    jadwal: RP(4_000_000),
    selisih: RP(1_000_000),
    cocok: false,
    pesan:
      'Selisih Rp 1.000.000: outstanding GL 2050 lebih besar dari jadwal. Aplikasi tidak mengoreksi otomatis.',
  },
];

describe('T-PJ02 — kartu utang HTML', () => {
  it('memuat kop, periode, identitas, dan angka utama dari hasil mutasi', () => {
    const html = pinjamanMutasiToHtml(mutasi);
    expect(html).toContain('PURA DALEM PURI PELIATAN');
    expect(html).toContain('PERIODE 1 Jan 2026 s/d 31 Jan 2026');
    expect(html).toContain('KARTU UTANG');
    expect(html).toContain('Akun bunga');
    expect(html).toContain('5063');
    expect(html).toContain('Rp 10.000.000');
    expect(html).toContain('Rp 4.000.000');
    expect(html).toContain('Rp 400.000');
    expect(html).toContain('Rp 50.000');
    expect(html).toContain('Rp 4.450.000');
    expect(html).toContain('Rp 6.000.000');
    expect(html).toContain('Mutasi Bulanan');
    expect(html).toContain('Jan 2026');
  });

  it('menampilkan rincian bukti jurnal dan tabel jadwal vs realisasi', () => {
    const html = pinjamanMutasiToHtml(mutasi);
    expect(html).toContain('Rincian Bukti Jurnal');
    expect(html).toContain('JU-2026-0007');
    expect(html).toContain('Bayar angsuran Januari');
    expect(html).toContain('Jadwal vs Realisasi');
    expect(html).toContain('Pokok Jadwal');
    expect(html).toContain('Pokok Realisasi');
    expect(html).toContain('Lunas');
    expect(html).toContain('Jadwal tidak diubah oleh realisasi');
  });

  it('memakai kop dari pengaturan dan meng-escape teks kreditur/kop', () => {
    const html = pinjamanMutasiToHtml(mutasi, {
      nama: 'PURA UJI <SATU>',
      tambahan: 'Banjar & Desa',
    });
    expect(html).toContain('PURA UJI &lt;SATU&gt;');
    expect(html).toContain('Banjar &amp; Desa');
    expect(html).not.toContain('PURA UJI <SATU>');
    expect(html).toContain('LPD &lt;Desa&gt; &amp; Adat');
    expect(html).not.toContain('LPD <Desa>');
  });
});

describe('T-PJ02 — rekonsiliasi HTML', () => {
  it('menampilkan baris per pinjaman, status, total, dan catatan manual', () => {
    const html = rekonsiliasiPinjamanToHtml(rekonsiliasi);
    expect(html).toContain('REKONSILIASI PINJAMAN');
    expect(html).toContain('OUTSTANDING JURNAL 2050 VS SISA JADWAL');
    expect(html).toContain('pj-001');
    expect(html).toContain('pj-002');
    expect(html).toContain('Cocok');
    expect(html).toContain('Selisih');
    // Total: jadwal 6 jt + 4 jt, jurnal 6 jt + 5 jt, selisih 0 + 1 jt.
    expect(html).toContain('Rp 10.000.000');
    expect(html).toContain('Rp 11.000.000');
    expect(html).toContain('Rp 1.000.000');
    expect(html).toContain('1 selisih');
    expect(html).toContain(
      'Rekonsiliasi ini tidak mengoreksi otomatis; selisih harus ditindaklanjuti manual.',
    );
  });

  it('tetap menampilkan catatan manual saat belum ada data', () => {
    const html = rekonsiliasiPinjamanToHtml([]);
    expect(html).toContain('Belum ada pinjaman LPD untuk direkonsiliasi.');
    expect(html).toContain('tidak mengoreksi otomatis');
  });
});

describe('T-PJ02 — tombol cetak di tab Pinjaman', () => {
  it('memakai builder, PratinjauHtmlModal, dan api.savePdf dengan status nonaktif', () => {
    const UI = baca('src/renderer/components/PinjamanTab.tsx');
    expect(UI).toContain('pinjamanMutasiToHtml');
    expect(UI).toContain('rekonsiliasiPinjamanToHtml');
    expect(UI).toContain('PratinjauHtmlModal');
    expect(UI).toContain('Pratinjau Cetak');
    expect(UI).toContain('Simpan PDF');
    expect(UI).toContain('api.savePdf');
    expect(UI).toContain('wrapPrintDocument');
    expect(UI).toContain('autoPrint: false');
    expect(UI).toContain('nonaktif={mutasiBusy || !mutasi}');
    expect(UI).toContain('rekonsiliasi.length === 0');
    expect(UI).toContain('kartu-utang-');
    expect(UI).toContain('rekonsiliasi-pinjaman');
  });
});
