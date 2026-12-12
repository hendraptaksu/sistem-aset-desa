// Toast memisahkan judul (tebal) dari isi (berat normal) agar pesan panjang
// makin mudah dibaca. Batas judul ditentukan eksplisit oleh pemanggil lewat
// baris baru, bukan ditebak dari tanda baca.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PesanToast, uraikanPesanToast } from '../src/renderer/components/Toast.js';

describe('uraikanPesanToast', () => {
  it('memisahkan judul dan isi pada baris baru', () => {
    expect(
      uraikanPesanToast(
        'Pinjaman berjalan LPD Metro tersimpan\nRp 3.000.000. Keterangan tercatat: “Pinjaman LPD”.',
      ),
    ).toEqual({
      judul: 'Pinjaman berjalan LPD Metro tersimpan',
      isi: 'Rp 3.000.000. Keterangan tercatat: “Pinjaman LPD”.',
    });
  });

  it('memakai baris baru pertama saja sebagai batas', () => {
    expect(uraikanPesanToast('Judul\nIsi pertama.\nIsi kedua.')).toEqual({
      judul: 'Judul',
      isi: 'Isi pertama.\nIsi kedua.',
    });
  });

  it('tidak memecah tanda pisah yang bagian dari kalimat', () => {
    expect(uraikanPesanToast('Akun 5011 — PENGELUARAN ARTOS tersimpan.')).toEqual({
      judul: 'Akun 5011 — PENGELUARAN ARTOS tersimpan.',
      isi: null,
    });
  });

  it('memakai seluruh pesan satu baris sebagai judul', () => {
    expect(uraikanPesanToast('PIN berhasil diganti.')).toEqual({
      judul: 'PIN berhasil diganti.',
      isi: null,
    });
  });

  it('meneruskan ReactNode non-string sebagai isi', () => {
    const pesan = createElement('strong', null, 'Tersimpan');
    expect(uraikanPesanToast(pesan)).toEqual({ judul: null, isi: pesan });
  });
});

describe('PesanToast', () => {
  it('merender judul tebal dan isi normal di baris terpisah', () => {
    const html = renderToStaticMarkup(
      createElement(PesanToast, {
        pesan: 'Pinjaman tersimpan\nRp 3.000.000.',
      }),
    );

    expect(html).toContain('font-semibold');
    expect(html).toContain('font-normal');
    expect(html).toContain('>Pinjaman tersimpan</div>');
    expect(html).toContain('>Rp 3.000.000.</div>');
  });
});
