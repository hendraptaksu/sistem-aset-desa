import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { _electron as electron } from 'playwright-core';

const RP = (n) => n * 100;

test('bendahara melanjutkan pembayaran sebagian, membatalkan catatan, dan arus kas tetap cocok',
  { timeout: 120_000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pura-loan-e2e-'));
    let app;
    try {
      const { ELECTRON_RENDERER_URL: _ignore, ...baseEnv } = process.env;
      app = await electron.launch({
        args: ['.', `--user-data-dir=${join(dir, 'profile')}`],
        cwd: process.cwd(),
        env: { ...baseEnv, PURA_DB: join(dir, 'pura.db'), PURA_SEED_DEV: 'false' },
      });
      const page = await app.firstWindow();
      await page.getByLabel('PIN baru 6 digit').fill('123456');
      await page.getByLabel('Ulangi PIN baru', { exact: true }).fill('123456');
      await page.getByRole('button', { name: 'Simpan PIN', exact: true }).click();
      await page.getByRole('button', { name: 'Saya sudah mencatat', exact: true }).click();
      // Data awal fixture melalui IPC yang sama dengan form; aksi pembayaran
      // dan pembatalan berikutnya benar-benar memakai kontrol UI bendahara.
      const loanId = await page.evaluate(async () => {
        const awal = await window.api.invoke('saldo-awal:posting', {
          tanggal: '2025-01-01', saldo: [{ akun_kode: '1001', nominal: 2_000_000_000 }],
        });
        if (!awal.ok) throw new Error(awal.error);
        const loan = await window.api.invoke('pinjaman:simpan', {
          mode: 'PENCAIRAN', kreditur: 'LPD Regresi UI', tanggal: '2025-02-01',
          akunKas: '1001', pokok: 1_000_000_000, tenor: 1,
          angsuran: [{ ke: 1, jatuh_tempo: '2025-03-01', pokok: 1_000_000_000, bunga: 10_000_000 }],
        });
        if (!loan.ok) throw new Error(loan.error);
        return loan.data.pinjaman.id;
      });
      await page.getByRole('navigation', { name: 'Menu utama' })
        .getByRole('button', { name: 'Pinjaman LPD', exact: true }).click();
      // UI-PJ06: Ringkasan adalah sub-tab default; alur jadwal ada di Daftar.
      await page.getByRole('tab', { name: 'Daftar', exact: true }).click();
      // UI-PJ07: jadwal/riwayat tidak lagi expand inline; buka drill-down.
      await page.getByRole('button', { name: 'Buka detail', exact: true }).click();
      await page.getByText('Detail Pinjaman LPD', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Bayar Angsuran', exact: true }).click();
      await page.getByLabel('Tanggal bayar', { exact: true }).fill('2025-03-01');
      await page.getByLabel('Pokok dibayar (Rp)', { exact: true }).fill('0');
      await page.getByRole('button', { name: 'Bayar Angsuran', exact: true }).last().click();
      await page.getByRole('button', { name: 'Lanjut Bayar', exact: true }).waitFor();

      const loan = () => page.evaluate(async (id) => {
        const r = await window.api.invoke('pinjaman:detail', id);
        if (!r.ok) throw new Error(r.error);
        return r.data;
      }, loanId);
      assert.equal((await loan()).angsuran[0].status, 'SEBAGIAN');
      await page.getByRole('button', { name: 'Lanjut Bayar', exact: true }).click();
      assert.equal(Number((await page.getByLabel('Bunga dibayar (Rp)', { exact: true }).inputValue()).replace(/\D/g, '')), 0);
      assert.equal((await page.getByLabel('Pokok dibayar (Rp)', { exact: true }).inputValue()).replace(/\D/g, ''), '10000000');
      await page.getByLabel('Tanggal bayar', { exact: true }).fill('2025-03-02');
      await page.getByLabel('Pokok dibayar (Rp)', { exact: true }).fill('4.000.000');
      // Dua event pada frame yang sama tetap menghasilkan satu kuitansi.
      await page.getByRole('button', { name: 'Bayar Angsuran', exact: true }).evaluate((el) => {
        el.click();
        el.click();
      });
      await page.getByLabel('Tanggal bayar', { exact: true }).waitFor({ state: 'detached' });
      assert.equal((await loan()).outstanding, RP(6_000_000));
      await page.getByRole('button', { name: 'Lanjut Bayar', exact: true }).click();
      assert.equal((await page.getByLabel('Pokok dibayar (Rp)', { exact: true }).inputValue()).replace(/\D/g, ''), '6000000');
      await page.getByLabel('Tanggal bayar', { exact: true }).fill('2025-03-03');
      await page.getByRole('button', { name: 'Bayar Angsuran', exact: true }).click();
      await page.getByText('Sudah lunas', { exact: true }).waitFor();
      assert.equal((await loan()).outstanding, 0);

      const arus = await page.evaluate(async () => {
        const r = await window.api.invoke('laporan:arus-kas', { mulai: '2025-03-01', sampai: '2025-03-31' });
        if (!r.ok) throw new Error(r.error);
        return r.data;
      });
      assert.equal(arus.pendanaan.keluar, RP(10_000_000));
      assert.equal(arus.operasi.keluar, RP(100_000));

      // Batalkan dua kuitansi pokok, lalu kuitansi bunga. Histori tetap ada.
      async function batalkanPembayaran() {
        await page.getByRole('button', { name: 'Batalkan catatan pembayaran', exact: true }).last().click();
        const modal = page.getByRole('dialog', { name: 'Batalkan catatan pembayaran', exact: true });
        await modal.getByLabel('Alasan pembetulan', { exact: true }).fill('Kesalahan catatan untuk uji regresi');
        await modal.getByRole('button', { name: 'Batalkan catatan', exact: true }).click();
        await modal.waitFor({ state: 'detached' });
      }
      await batalkanPembayaran();
      await page.getByRole('button', { name: 'Lanjut Bayar', exact: true }).waitFor();
      assert.equal((await loan()).outstanding, RP(6_000_000));
      await batalkanPembayaran();
      await page.getByRole('button', { name: 'Lanjut Bayar', exact: true }).waitFor();
      assert.equal((await loan()).outstanding, RP(10_000_000));
      await batalkanPembayaran();
      await page.getByRole('button', { name: 'Batalkan catatan pencairan', exact: true }).waitFor();
      const pembayaran = await page.evaluate(async (id) => (await window.api.invoke('pinjaman:pembayaran', id)).data, loanId);
      assert.equal(pembayaran.length, 3);
      assert.ok(pembayaran.every((p) => p.dibatalkan));
      await page.getByRole('button', { name: 'Batalkan catatan pencairan', exact: true }).click();
      const modal = page.getByRole('dialog', { name: 'Batalkan catatan pencairan', exact: true });
      await modal.getByLabel('Alasan pembetulan', { exact: true }).fill('Pencairan salah dicatat pada uji');
      await modal.getByRole('button', { name: 'Batalkan catatan', exact: true }).click();
      await modal.waitFor({ state: 'detached' });
      assert.equal((await loan()).status, 'DIBATALKAN');
      assert.equal((await loan()).outstanding, 0);

      // UI-PJ07: kembali ke daftar mempertahankan filter, dan filter status
      // menyembunyikan/menampilkan pinjaman dibatalkan.
      await page.getByRole('button', { name: '← Daftar Pinjaman', exact: true }).click();
      const filter = page.getByLabel('Filter status pinjaman', { exact: true });
      assert.equal(await filter.inputValue(), 'aktif');
      const kosong = page.getByText('Tidak ada pinjaman yang cocok dengan filter.', {
        exact: true,
      });
      await kosong.waitFor();
      await filter.selectOption('semua');
      await page.getByText('LPD Regresi UI', { exact: true }).waitFor();
      // Pencarian kreditur menggabungkan diri dengan filter status.
      const cari = page.getByLabel('Cari kreditur', { exact: true });
      await cari.fill('tidak-ada');
      await kosong.waitFor();
      await cari.fill('');
      await filter.selectOption('dibatalkan');
      await page.getByText('LPD Regresi UI', { exact: true }).waitFor();
      await filter.selectOption('aktif');
      await kosong.waitFor();

      // Filter yang dipilih saat membuka detail tetap sama setelah kembali.
      await filter.selectOption('dibatalkan');
      await page.getByRole('button', { name: 'Buka detail', exact: true }).click();
      await page.getByText('Detail Pinjaman LPD', { exact: true }).waitFor();
      await page.getByRole('button', { name: '← Daftar Pinjaman', exact: true }).click();
      assert.equal(await filter.inputValue(), 'dibatalkan');
      await page.getByText('LPD Regresi UI', { exact: true }).waitFor();
    } finally {
      await app?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

test('bendahara mencatat pencairan baru lewat wizard tiga langkah',
  { timeout: 120_000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pura-loan-wizard-e2e-'));
    let app;
    try {
      const { ELECTRON_RENDERER_URL: _ignore, ...baseEnv } = process.env;
      app = await electron.launch({
        args: ['.', `--user-data-dir=${join(dir, 'profile')}`],
        cwd: process.cwd(),
        env: { ...baseEnv, PURA_DB: join(dir, 'pura.db'), PURA_SEED_DEV: 'false' },
      });
      const page = await app.firstWindow();
      await page.getByLabel('PIN baru 6 digit').fill('123456');
      await page.getByLabel('Ulangi PIN baru', { exact: true }).fill('123456');
      await page.getByRole('button', { name: 'Simpan PIN', exact: true }).click();
      await page.getByRole('button', { name: 'Saya sudah mencatat', exact: true }).click();

      // Saldo awal kas yang cukup agar pencairan tidak memicu guard/peringatan.
      const awal = await page.evaluate(async () => {
        return window.api.invoke('saldo-awal:posting', {
          tanggal: '2025-01-01',
          saldo: [{ akun_kode: '1001', nominal: 50_000_000_000 }],
        });
      });
      assert.equal(awal.ok, true, awal.ok ? '' : awal.error);

      await page.getByRole('navigation', { name: 'Menu utama' })
        .getByRole('button', { name: 'Pinjaman LPD', exact: true }).click();
      // Header dan empty state sama-sama punya CTA; klik yang di header.
      await page.getByRole('button', { name: 'Catat Pinjaman Baru', exact: true })
        .first().click();

      const modal = page.getByRole('dialog', { name: 'Catat Pinjaman Baru', exact: true });
      await modal.getByText('Data pinjaman', { exact: true }).waitFor();

      // Tanpa isian, tutup langsung tanpa konfirmasi.
      await modal.getByRole('button', { name: 'Batal', exact: true }).click();
      await modal.waitFor({ state: 'detached' });
      assert.equal(
        await page.getByRole('dialog', { name: 'Buang isian pinjaman?', exact: true }).count(),
        0,
      );
      await page.getByRole('button', { name: 'Catat Pinjaman Baru', exact: true })
        .first().click();
      await modal.getByText('Data pinjaman', { exact: true }).waitFor();

      // UI-19: cincin fokus butuh 4px di luar kotak kontrol (2px ring +
      // 2px offset). Kolom paling kiri/kanan harus punya ruang itu di dalam
      // scroll container modal, jika tidak border/ring terpotong tepi.
      const ruangRing = await modal.evaluate((dialog) => {
        const badan = dialog.querySelector('div.overflow-y-auto');
        if (!badan) throw new Error('badan modal tidak ditemukan');
        const kotak = badan.getBoundingClientRect();
        const input = [...dialog.querySelectorAll('input')].map((el) =>
          el.getBoundingClientRect(),
        );
        if (input.length === 0) throw new Error('input modal tidak ditemukan');
        return {
          kiri: Math.min(...input.map((r) => r.left)) - kotak.left,
          kanan: kotak.right - Math.max(...input.map((r) => r.right)),
        };
      });
      assert.ok(ruangRing.kiri >= 4, `ruang ring kiri ${ruangRing.kiri}px < 4px`);
      assert.ok(ruangRing.kanan >= 4, `ruang ring kanan ${ruangRing.kanan}px < 4px`);
      await modal.getByLabel('Kreditur / LPD', { exact: true }).fill('LPD Wizard E2E');
      await modal.getByLabel('Tanggal pencairan', { exact: true }).fill('2025-02-01');
      await modal.getByLabel('Pokok pinjaman (Rp)', { exact: true }).fill('1.000.000');
      await modal.getByLabel('Tenor (bulan, opsional)', { exact: true }).fill('3');
      await modal.getByLabel('Akun kas / bank penerima').selectOption('1001');
      await modal.getByLabel('Akun bunga pinjaman').selectOption('5063');

      // Dengan isian, Escape meminta konfirmasi dan "Lanjut mengisi"
      // mempertahankan seluruh isian.
      await page.keyboard.press('Escape');
      const konfirmasi = page.getByRole('dialog', { name: 'Buang isian pinjaman?', exact: true });
      await konfirmasi.waitFor();
      await konfirmasi.getByRole('button', { name: 'Lanjut mengisi', exact: true }).click();
      await konfirmasi.waitFor({ state: 'detached' });
      assert.equal(
        await modal.getByLabel('Kreditur / LPD', { exact: true }).inputValue(),
        'LPD Wizard E2E',
      );
      await modal.getByRole('button', { name: 'Lanjut', exact: true }).click();

      // Langkah 2 — jadwal angsuran lewat generator tenor.
      await modal.getByText('Jadwal angsuran (input manual)', { exact: true }).waitFor();
      await modal.getByRole('button', { name: 'Isi Jadwal Otomatis dari Tenor', exact: true }).click();
      await modal.getByText('Total pokok jadwal sudah cocok.', { exact: true }).waitFor();
      await modal.getByRole('button', { name: 'Lanjut', exact: true }).click();

      // Langkah 3 — periksa ringkasan dan konsekuensi jurnal.
      await modal.getByText('Periksa & simpan', { exact: true }).waitFor();
      assert.equal(await modal.getByText('LPD Wizard E2E', { exact: true }).count(), 1);
      assert.equal(await modal.getByText('3 baris', { exact: true }).count(), 1);
      await modal.getByText(/jurnal pencairan otomatis/i).waitFor();
      await modal.getByRole('button', { name: 'Simpan Pinjaman', exact: true }).click();
      await modal.waitFor({ state: 'detached' });

      // UI-PJ07: setelah wizard sukses, sub-tab Daftar aktif dan detail
      // pinjaman baru langsung terbuka.
      assert.equal(
        await page.getByRole('tab', { name: 'Daftar', exact: true }).getAttribute('aria-selected'),
        'true',
      );
      await page.getByText('Detail Pinjaman LPD', { exact: true }).waitFor();
      await page.getByRole('button', { name: '← Daftar Pinjaman', exact: true }).waitFor();
      await page
        .locator('[id^="pinjaman-detail-"]')
        .getByText('LPD Wizard E2E', { exact: true })
        .waitFor();

      // Hasil sukses tampil sebagai InfoBox di halaman, bukan hanya di modal.
      const info = page.getByTestId('info-pinjaman');
      await info.waitFor();
      assert.match(await info.innerText(), /LPD Wizard E2E/);

      const hasil = await page.evaluate(async () => {
        const list = await window.api.invoke('pinjaman:list');
        if (!list.ok) throw new Error(list.error);
        const item = list.data.find((p) => p.kreditur === 'LPD Wizard E2E');
        if (!item) throw new Error('pinjaman hasil wizard tidak ditemukan');
        const detail = await window.api.invoke('pinjaman:detail', item.id);
        if (!detail.ok) throw new Error(detail.error);
        const jurnalList = await window.api.invoke('jurnal:list', { jenis: 'HUTANG', limit: 100 });
        if (!jurnalList.ok) throw new Error(jurnalList.error);
        const jurnal = jurnalList.data.find(
          (j) => j.id === detail.data.jurnal_pencairan_id,
        );
        return { list: list.data, detail: detail.data, jurnal };
      });

      assert.equal(hasil.list.length, 1);
      const total = RP(1_000_000);
      assert.equal(hasil.detail.pokok_awal, total);
      assert.equal(hasil.detail.sisa_pokok_awal, total);
      assert.equal(hasil.detail.status, 'AKTIF');
      assert.equal(hasil.detail.akun_kas, '1001');
      assert.equal(hasil.detail.akun_bunga, '5063');
      assert.equal(hasil.detail.tenor_bulan, 3);
      assert.ok(hasil.detail.jurnal_pencairan_id);
      assert.equal(hasil.detail.angsuran.length, 3);
      assert.equal(
        hasil.detail.angsuran.reduce((s, a) => s + a.pokok, 0),
        total,
      );
      assert.equal(
        hasil.detail.angsuran.reduce((s, a) => s + a.bunga, 0),
        0,
      );

      assert.ok(hasil.jurnal, 'jurnal pencairan harus tertaut ke pinjaman');
      assert.equal(hasil.jurnal.jenis, 'HUTANG');
      assert.equal(hasil.jurnal.total_debit, total);
      assert.ok(
        hasil.jurnal.baris.some(
          (b) => b.akun_kode === '1001' && b.debit === total && b.kredit === 0,
        ),
      );
      assert.ok(
        hasil.jurnal.baris.some(
          (b) => b.akun_kode === '2050' && b.debit === 0 && b.kredit === total,
        ),
      );
    } finally {
      await app?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

test('bendahara berpindah sub-tab Daftar dan Laporan pada menu Pinjaman LPD',
  { timeout: 120_000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pura-loan-subtab-e2e-'));
    let app;
    try {
      const { ELECTRON_RENDERER_URL: _ignore, ...baseEnv } = process.env;
      app = await electron.launch({
        args: ['.', `--user-data-dir=${join(dir, 'profile')}`],
        cwd: process.cwd(),
        env: { ...baseEnv, PURA_DB: join(dir, 'pura.db'), PURA_SEED_DEV: 'false' },
      });
      const page = await app.firstWindow();
      await page.getByLabel('PIN baru 6 digit').fill('123456');
      await page.getByLabel('Ulangi PIN baru', { exact: true }).fill('123456');
      await page.getByRole('button', { name: 'Simpan PIN', exact: true }).click();
      await page.getByRole('button', { name: 'Saya sudah mencatat', exact: true }).click();

      const dibuat = await page.evaluate(async () => {
        const awal = await window.api.invoke('saldo-awal:posting', {
          tanggal: '2025-01-01', saldo: [{ akun_kode: '1001', nominal: 2_000_000_000 }],
        });
        if (!awal.ok) throw new Error(awal.error);
        const loan = await window.api.invoke('pinjaman:simpan', {
          mode: 'PENCAIRAN', kreditur: 'LPD Sub-tab E2E', tanggal: '2025-02-01',
          akunKas: '1001', pokok: 1_000_000_000, tenor: 1,
          angsuran: [{ ke: 1, jatuh_tempo: '2025-03-01', pokok: 1_000_000_000, bunga: 10_000_000 }],
        });
        if (!loan.ok) throw new Error(loan.error);
        return loan.data.pinjaman.id;
      });
      assert.ok(dibuat);

      await page.getByRole('navigation', { name: 'Menu utama' })
        .getByRole('button', { name: 'Pinjaman LPD', exact: true }).click();

      const tabRingkasan = page.getByRole('tab', { name: 'Ringkasan', exact: true });
      const tabDaftar = page.getByRole('tab', { name: 'Daftar', exact: true });
      const tabLaporan = page.getByRole('tab', { name: 'Laporan', exact: true });
      // UI-PJ06: Ringkasan tampil lebih dulu; Daftar dibuka lewat sub-tab.
      await tabRingkasan.waitFor();
      assert.equal(await tabRingkasan.getAttribute('aria-selected'), 'true');
      await page.getByText('Ringkasan Pinjaman LPD', { exact: true }).waitFor();
      await tabDaftar.click();
      assert.equal(await tabDaftar.getAttribute('aria-selected'), 'true');
      await page.getByText('Daftar Pinjaman LPD', { exact: true }).waitFor();

      // Pindah ke Laporan: Kartu Utang tampil dan mutasi periode dimuat.
      await tabLaporan.click();
      assert.equal(await tabLaporan.getAttribute('aria-selected'), 'true');
      await page.getByText('Kartu Utang / Mutasi Bulanan', { exact: true }).waitFor();
      await page.getByText('Saldo awal periode', { exact: true }).waitFor();

      // Navigasi keyboard pola tabs: panah kiri kembali ke Daftar.
      await tabLaporan.focus();
      await page.keyboard.press('ArrowLeft');
      assert.equal(await tabDaftar.getAttribute('aria-selected'), 'true');
      await page.getByText('Daftar Pinjaman LPD', { exact: true }).waitFor();

      // Tombol "Kartu utang" dari daftar ikut memindahkan ke tab Laporan.
      await page.getByRole('button', { name: 'Kartu utang', exact: true }).click();
      assert.equal(await tabLaporan.getAttribute('aria-selected'), 'true');
      await page.getByText('Kartu Utang / Mutasi Bulanan', { exact: true }).waitFor();
      await page.getByText('Saldo awal periode', { exact: true }).waitFor();

      // UI-PJ07: tautan dari halaman detail juga membuka tab Laporan.
      await tabDaftar.click();
      await page.getByRole('button', { name: 'Buka detail', exact: true }).click();
      await page.getByText('Detail Pinjaman LPD', { exact: true }).waitFor();
      await page
        .getByRole('button', { name: 'Lihat kartu utang pinjaman ini', exact: true })
        .click();
      assert.equal(await tabLaporan.getAttribute('aria-selected'), 'true');
      await page.getByText('Kartu Utang / Mutasi Bulanan', { exact: true }).waitFor();
    } finally {
      await app?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

test('bendahara membayar angsuran langsung dari Ringkasan dengan isian terisi',
  { timeout: 120_000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pura-loan-ringkasan-e2e-'));
    let app;
    try {
      const { ELECTRON_RENDERER_URL: _ignore, ...baseEnv } = process.env;
      app = await electron.launch({
        args: ['.', `--user-data-dir=${join(dir, 'profile')}`],
        cwd: process.cwd(),
        env: { ...baseEnv, PURA_DB: join(dir, 'pura.db'), PURA_SEED_DEV: 'false' },
      });
      const page = await app.firstWindow();
      await page.getByLabel('PIN baru 6 digit').fill('123456');
      await page.getByLabel('Ulangi PIN baru', { exact: true }).fill('123456');
      await page.getByRole('button', { name: 'Simpan PIN', exact: true }).click();
      await page.getByRole('button', { name: 'Saya sudah mencatat', exact: true }).click();

      const dibuat = await page.evaluate(async () => {
        const awal = await window.api.invoke('saldo-awal:posting', {
          tanggal: '2025-01-01', saldo: [{ akun_kode: '1001', nominal: 2_000_000_000 }],
        });
        if (!awal.ok) throw new Error(awal.error);
        const loan = await window.api.invoke('pinjaman:simpan', {
          mode: 'PENCAIRAN', kreditur: 'LPD Ringkasan E2E', tanggal: '2025-02-01',
          akunKas: '1001', pokok: 1_000_000_000, tenor: 1,
          angsuran: [{ ke: 1, jatuh_tempo: '2025-03-01', pokok: 1_000_000_000, bunga: 10_000_000 }],
        });
        if (!loan.ok) throw new Error(loan.error);
        return loan.data.pinjaman.id;
      });
      assert.ok(dibuat);

      await page.getByRole('navigation', { name: 'Menu utama' })
        .getByRole('button', { name: 'Pinjaman LPD', exact: true }).click();

      // Ringkasan default menampilkan KPI dan angsuran yang perlu dibayar.
      const tabRingkasan = page.getByRole('tab', { name: 'Ringkasan', exact: true });
      await tabRingkasan.waitFor();
      assert.equal(await tabRingkasan.getAttribute('aria-selected'), 'true');
      await page.getByText('Ringkasan Pinjaman LPD', { exact: true }).waitFor();
      await page.getByText('Perlu dibayar', { exact: true }).waitFor();
      await page.getByText('LPD Ringkasan E2E', { exact: true }).first().waitFor();

      // Aksi cepat: Bayar membuka modal dengan prefill sisa pokok/bunga.
      await page.getByRole('button', { name: 'Bayar', exact: true }).click();
      const modal = page.getByRole('dialog', {
        name: 'Bayar angsuran ke-1 — LPD Ringkasan E2E',
        exact: true,
      });
      await modal.waitFor();
      const tanggal = await modal.getByLabel('Tanggal bayar', { exact: true }).inputValue();
      assert.ok(tanggal, 'tanggal bayar harus terisi otomatis');
      assert.equal(
        (await modal.getByLabel('Pokok dibayar (Rp)', { exact: true }).inputValue()).replace(/\D/g, ''),
        '10000000',
      );
      assert.equal(
        (await modal.getByLabel('Bunga dibayar (Rp)', { exact: true }).inputValue()).replace(/\D/g, ''),
        '100000',
      );

      // Tutup tanpa perubahan: tidak ada konfirmasi dan tidak ada pembayaran.
      await modal.getByRole('button', { name: 'Batal', exact: true }).click();
      await modal.waitFor({ state: 'detached' });
      const pembayaran = await page.evaluate(async (id) => {
        const r = await window.api.invoke('pinjaman:pembayaran', id);
        if (!r.ok) throw new Error(r.error);
        return r.data;
      }, dibuat);
      assert.equal(pembayaran.length, 0);

      // Buka lagi dan simpan sungguhan: ringkasan harus berubah, bukan hanya
      // modal terbuka. Modal tertutup setelah simpan dan hasil tampil sebagai
      // InfoBox di Ringkasan.
      await page.getByRole('button', { name: 'Bayar', exact: true }).click();
      await modal.waitFor();
      await modal.getByRole('button', { name: 'Bayar Angsuran', exact: true }).click();
      await modal.waitFor({ state: 'detached' });

      const info = page.getByTestId('info-bayar-pinjaman');
      await info.waitFor();
      const teksInfo = await info.innerText();
      assert.match(teksInfo, /Bayar angsuran ke-1 LPD Ringkasan E2E tersimpan/);
      assert.match(teksInfo, /Sisa pokok sekarang Rp 0/);

      const sesudah = await page.evaluate(async (id) => {
        const r = await window.api.invoke('pinjaman:detail', id);
        if (!r.ok) throw new Error(r.error);
        return r.data;
      }, dibuat);
      assert.equal(sesudah.outstanding, 0);
      assert.equal(sesudah.angsuran[0].status, 'LUNAS');
      // Angsuran lunas hilang dari daftar "Perlu dibayar" di Ringkasan.
      await page
        .getByText('Tidak ada angsuran jatuh tempo bulan ini.', { exact: true })
        .waitFor();
    } finally {
      await app?.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
