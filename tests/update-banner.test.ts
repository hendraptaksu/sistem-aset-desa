// Banner update: hanya tampil untuk tahap yang bisa ditindaklanjuti dan
// menyembunyikan kegagalan cek otomatis agar tidak mengganggu operator.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UpdateBanner } from '../src/renderer/components/UpdateBanner.js';
import type { StatusUpdate } from '../src/core/update.js';

function render(status: StatusUpdate, sibuk: 'cek' | 'unduh' | 'pasang' | null = null) {
  return renderToStaticMarkup(
    createElement(UpdateBanner, {
      status,
      sibuk,
      onUnduh: vi.fn(),
      onPasang: vi.fn(),
      onCek: vi.fn(),
    }),
  );
}

describe('UpdateBanner', () => {
  it('menampilkan versi baru dan tombol unduh', () => {
    const html = render({ jenis: 'tersedia', versiSaatIni: '2.2.0', versiBaru: '2.3.0' });
    expect(html).toContain('Versi 2.3.0 tersedia');
    expect(html).toContain('Unduh update');
    expect(html).toContain('Nanti');
  });

  it('menampilkan progres unduhan yang bisa diakses', () => {
    const html = render({
      jenis: 'mengunduh',
      versiSaatIni: '2.2.0',
      versiBaru: '2.3.0',
      persen: 42,
      bytePerDetik: 0,
      diunduh: 10 * 1024 * 1024,
      total: 20 * 1024 * 1024,
    });
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="42"');
    expect(html).toContain('Mengunduh versi 2.3.0');
    expect(html).toContain('10 MB dari 20 MB');
  });

  it('menawarkan pasang & mulai ulang saat unduhan selesai', () => {
    const html = render({ jenis: 'siap-pasang', versiSaatIni: '2.2.0', versiBaru: '2.3.0' });
    expect(html).toContain('siap dipasang');
    expect(html).toContain('Pasang &amp; mulai ulang');
  });

  it('menampilkan kegagalan dari aksi pengguna', () => {
    const html = render({
      jenis: 'gagal',
      versiSaatIni: '2.2.0',
      pesan: 'Periksa koneksi internet.',
      manual: true,
    });
    expect(html).toContain('Pembaruan gagal');
    expect(html).toContain('Periksa koneksi internet.');
    expect(html).toContain('Coba lagi');
  });

  it('tidak menampilkan kegagalan cek otomatis', () => {
    const html = render({
      jenis: 'gagal',
      versiSaatIni: '2.2.0',
      pesan: 'Periksa koneksi internet.',
      manual: false,
    });
    expect(html).toBe('');
  });

  it('tidak menampilkan banner saat idle/terbaru/tidak didukung', () => {
    expect(render({ jenis: 'idle', versiSaatIni: '2.2.0' })).toBe('');
    expect(render({ jenis: 'terbaru', versiSaatIni: '2.2.0' })).toBe('');
    expect(
      render({ jenis: 'tidak-didukung', versiSaatIni: '2.2.0', alasan: 'Portable.' }),
    ).toBe('');
  });
});
