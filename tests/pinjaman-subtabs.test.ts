// UI-PJ05 — navigasi sub-tab Daftar/Laporan.
// Fokus: helper indeks keyboard, kontrak ARIA `SubTabs`, dan panel yang
// dirender pemanggil dengan `role="tabpanel"` + `aria-labelledby`.

import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  SubTabs,
  idPanelSubTab,
  idTabSubTab,
  indeksTabBerikutnya,
  type SubTabItem,
} from '../src/renderer/components/ui.js';
import { bacaPinjamanUi } from './helpers/pinjamanUi.js';

const ITEMS: readonly SubTabItem<'daftar' | 'laporan'>[] = [
  { id: 'daftar', label: 'Daftar' },
  { id: 'laporan', label: 'Laporan' },
];

describe('UI-PJ05 — helper navigasi SubTabs', () => {
  it('memutar panah kiri/kanan dan berhenti di ujung untuk Home/End', () => {
    expect(indeksTabBerikutnya(3, 0, 'kanan')).toBe(1);
    expect(indeksTabBerikutnya(3, 2, 'kanan')).toBe(0);
    expect(indeksTabBerikutnya(3, 0, 'kiri')).toBe(2);
    expect(indeksTabBerikutnya(3, 1, 'kiri')).toBe(0);
    expect(indeksTabBerikutnya(3, 1, 'awal')).toBe(0);
    expect(indeksTabBerikutnya(3, 1, 'akhir')).toBe(2);
    expect(indeksTabBerikutnya(0, 0, 'kanan')).toBe(-1);
  });

  it('membuat id tab dan panel yang saling merujuk', () => {
    expect(idTabSubTab('dasar', 'daftar')).toBe('dasar-tab-daftar');
    expect(idPanelSubTab('dasar', 'daftar')).toBe('dasar-panel-daftar');
  });
});

describe('UI-PJ05 — markup SubTabs', () => {
  const html = renderToStaticMarkup(
    createElement(SubTabs<'daftar' | 'laporan'>, {
      idDasar: 'uji',
      label: 'Bagian Pinjaman LPD',
      items: ITEMS,
      aktif: 'daftar',
      onPilih: () => {},
    }),
  );

  it('memakai role tablist/tab dan label yang terbaca', () => {
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Bagian Pinjaman LPD"');
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toContain('>Daftar<');
    expect(html).toContain('>Laporan<');
    // Bukan <select> untuk berpindah tab.
    expect(html).not.toContain('<select');
  });

  it('menandai satu tab aktif dan mengaitkan aria-controls ke panel', () => {
    expect(html).toContain('id="uji-tab-daftar"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-selected="false"');
    expect(html).toContain('aria-controls="uji-panel-daftar"');
    expect(html).toContain('aria-controls="uji-panel-laporan"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('tabindex="-1"');
  });
});

describe('UI-PJ05 — panel di shell Pinjaman', () => {
  const UI = bacaPinjamanUi();

  it('merender panel tabpanel dengan aria-labelledby untuk Ringkasan, Daftar, dan Laporan', () => {
    expect(UI).toContain('role="tabpanel"');
    expect(UI).toContain('id={idPanelSubTab(idSubTab, \'ringkasan\')}');
    expect(UI).toContain('aria-labelledby={idTabSubTab(idSubTab, \'ringkasan\')}');
    expect(UI).toContain('id={idPanelSubTab(idSubTab, \'daftar\')}');
    expect(UI).toContain('aria-labelledby={idTabSubTab(idSubTab, \'daftar\')}');
    expect(UI).toContain('id={idPanelSubTab(idSubTab, \'laporan\')}');
    expect(UI).toContain('aria-labelledby={idTabSubTab(idSubTab, \'laporan\')}');
    expect(UI).toContain("label: 'Ringkasan'");
    expect(UI).toContain("label: 'Daftar'");
    expect(UI).toContain("label: 'Laporan'");
    // UI-PJ06: Ringkasan adalah sub-tab default.
    expect(UI).toContain("useState<SubTabPinjaman>('ringkasan')");
  });

  it('hanya memasang LaporanPinjaman saat sub-tab Laporan aktif', () => {
    expect(UI).toContain("subTab === 'laporan' &&");
    expect(UI).toContain('<LaporanPinjaman');
  });

  it('memasang RingkasanPinjaman dengan aksi bayar dan detail', () => {
    expect(UI).toContain('<RingkasanPinjaman');
    expect(UI).toContain('onMulaiBayar={p.mulaiBayar}');
    expect(UI).toContain('bukaDetailDariRingkasan');
  });
});
