// Auto-update: state machine layanan main + teks status bersama.
// Updater nyata diganti fake berbasis event agar tidak butuh Electron/jaringan.

import { describe, expect, it, vi } from 'vitest';
import {
  LayananUpdate,
  type UpdaterSederhana,
} from '../src/main/layananUpdate.js';
import {
  persenUnduhan,
  pesanUpdateGagal,
  teksStatusUpdate,
  type StatusUpdate,
} from '../src/core/update.js';

class FakeUpdater implements UpdaterSederhana {
  autoDownload = true;
  autoInstallOnAppQuit = true;
  allowPrerelease = true;
  private listeners = new Map<string, ((...args: any[]) => void)[]>();

  checkForUpdates = vi.fn<() => Promise<unknown>>(async () => {
    this.emit('checking-for-update');
    return null;
  });

  downloadUpdate = vi.fn<() => Promise<unknown>>(async () => []);

  quitAndInstall = vi.fn<(isSilent?: boolean, isForceRunAfter?: boolean) => void>();

  on(event: string, listener: (...args: any[]) => void): this {
    const daftar = this.listeners.get(event) ?? [];
    daftar.push(listener);
    this.listeners.set(event, daftar);
    return this;
  }

  emit(event: string, ...args: any[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  jumlahListener(event: string): number {
    return this.listeners.get(event)?.length ?? 0;
  }
}

function buat(updater: FakeUpdater | null, opsi: {
  alasan?: string;
  sebelumPasang?: () => Promise<void> | void;
} = {}) {
  const riwayat: StatusUpdate[] = [];
  const layanan = new LayananUpdate({
    versiSaatIni: '2.2.0',
    updater,
    ...(opsi.alasan ? { alasanTidakDidukung: opsi.alasan } : {}),
    ...(opsi.sebelumPasang ? { sebelumPasang: opsi.sebelumPasang } : {}),
    onStatus: (s) => riwayat.push(s),
  });
  return { layanan, riwayat };
}

describe('LayananUpdate — dukungan', () => {
  it('menandai tidak didukung bila updater null', () => {
    const { layanan } = buat(null, { alasan: 'Versi portable.' });
    expect(layanan.status()).toEqual({
      jenis: 'tidak-didukung',
      versiSaatIni: '2.2.0',
      alasan: 'Versi portable.',
    });
  });

  it('memakai alasan bawaan bila tidak diisi', () => {
    const { layanan } = buat(null);
    expect(layanan.status().jenis).toBe('tidak-didukung');
  });

  it('kanal non-dukungan tidak menjalankan updater', async () => {
    const { layanan } = buat(null);
    expect(await layanan.cek(true)).toMatchObject({ jenis: 'tidak-didukung' });
    expect(await layanan.unduh()).toMatchObject({ jenis: 'tidak-didukung' });
    expect(await layanan.pasang()).toMatchObject({ jenis: 'tidak-didukung' });
  });
});

describe('LayananUpdate — konfigurasi', () => {
  it('mematikan unduhan/pasang otomatis dan prerelease', () => {
    const updater = new FakeUpdater();
    const { layanan } = buat(updater);
    layanan.mulai();
    expect(updater.autoDownload).toBe(false);
    expect(updater.autoInstallOnAppQuit).toBe(false);
    expect(updater.allowPrerelease).toBe(false);
    for (const event of [
      'checking-for-update',
      'update-available',
      'update-not-available',
      'download-progress',
      'update-downloaded',
      'error',
    ]) {
      expect(updater.jumlahListener(event), event).toBe(1);
    }
  });

  it('mulai aman dipanggil dua kali', () => {
    const updater = new FakeUpdater();
    const { layanan } = buat(updater);
    layanan.mulai();
    layanan.mulai();
    expect(updater.jumlahListener('update-available')).toBe(1);
  });
});

describe('LayananUpdate — cek', () => {
  it('berpindah ke memeriksa lalu tersedia', async () => {
    const updater = new FakeUpdater();
    updater.checkForUpdates = vi.fn(async () => {
      updater.emit('checking-for-update');
      updater.emit('update-available', { version: '2.3.0' });
      return null;
    });
    const { layanan } = buat(updater);
    layanan.mulai();
    const status = await layanan.cek(true);
    expect(status).toEqual({
      jenis: 'tersedia',
      versiSaatIni: '2.2.0',
      versiBaru: '2.3.0',
    });
  });

  it('menandai terbaru bila tidak ada versi baru', async () => {
    const updater = new FakeUpdater();
    updater.checkForUpdates = vi.fn(async () => {
      updater.emit('checking-for-update');
      updater.emit('update-not-available', { version: '2.2.0' });
      return null;
    });
    const { layanan } = buat(updater);
    layanan.mulai();
    expect(await layanan.cek()).toMatchObject({ jenis: 'terbaru' });
  });

  it('tidak memeriksa ulang saat unduhan berjalan', async () => {
    const updater = new FakeUpdater();
    const { layanan } = buat(updater);
    layanan.mulai();
    updater.emit('update-available', { version: '2.3.0' });
    updater.emit('download-progress', { percent: 10 });
    const sebelum = updater.checkForUpdates.mock.calls.length;
    await layanan.cek(true);
    expect(updater.checkForUpdates.mock.calls.length).toBe(sebelum);
  });

  it('mengubah kegagalan jaringan menjadi pesan ramah', async () => {
    const updater = new FakeUpdater();
    updater.checkForUpdates = vi.fn(async () => {
      updater.emit('checking-for-update');
      throw Object.assign(new Error('getaddrinfo ENOTFOUND github.com'), {
        code: 'ENOTFOUND',
      });
    });
    const { layanan } = buat(updater);
    layanan.mulai();
    const status = await layanan.cek(true);
    expect(status.jenis).toBe('gagal');
    if (status.jenis === 'gagal') {
      expect(status.manual).toBe(true);
      expect(status.pesan).toContain('koneksi internet');
    }
  });

  it('kegagalan cek otomatis tidak ditandai manual', async () => {
    const updater = new FakeUpdater();
    updater.checkForUpdates = vi.fn(async () => {
      updater.emit('error', new Error('ETIMEDOUT'));
      return null;
    });
    const { layanan } = buat(updater);
    layanan.mulai();
    const status = await layanan.cek(false);
    expect(status.jenis).toBe('gagal');
    if (status.jenis === 'gagal') expect(status.manual).toBe(false);
  });
});

describe('LayananUpdate — unduh', () => {
  it('tidak mengunduh sebelum ada versi baru', async () => {
    const updater = new FakeUpdater();
    const { layanan } = buat(updater);
    layanan.mulai();
    expect(await layanan.unduh()).toMatchObject({ jenis: 'idle' });
    expect(updater.downloadUpdate).not.toHaveBeenCalled();
  });

  it('melaporkan progres dan siap dipasang', async () => {
    const updater = new FakeUpdater();
    updater.downloadUpdate = vi.fn(async () => {
      updater.emit('download-progress', {
        percent: 42.4,
        bytesPerSecond: 1024,
        transferred: 2048,
        total: 4096,
      });
      updater.emit('update-downloaded', { version: '2.3.0' });
      return ['berkas'];
    });
    const { layanan, riwayat } = buat(updater);
    layanan.mulai();
    updater.emit('update-available', { version: '2.3.0' });
    const status = await layanan.unduh();
    expect(riwayat).toContainEqual({
      jenis: 'mengunduh',
      versiSaatIni: '2.2.0',
      versiBaru: '2.3.0',
      persen: 42,
      bytePerDetik: 1024,
      diunduh: 2048,
      total: 4096,
    });
    expect(status).toEqual({
      jenis: 'siap-pasang',
      versiSaatIni: '2.2.0',
      versiBaru: '2.3.0',
    });
  });

  it('menyimpan versi baru saat unduhan gagal agar bisa diulang', async () => {
    const updater = new FakeUpdater();
    updater.downloadUpdate = vi.fn(async () => {
      throw new Error('net::ERR_CONNECTION_RESET');
    });
    const { layanan } = buat(updater);
    layanan.mulai();
    updater.emit('update-available', { version: '2.3.0' });
    const status = await layanan.unduh();
    expect(status).toMatchObject({
      jenis: 'gagal',
      manual: true,
      versiBaru: '2.3.0',
    });
    // Retry tetap bisa karena versi baru disimpan.
    const sebelum = updater.downloadUpdate.mock.calls.length;
    await layanan.unduh();
    expect(updater.downloadUpdate.mock.calls.length).toBe(sebelum + 1);
  });
});

describe('LayananUpdate — pasang', () => {
  it('hanya memasang setelah update terunduh', async () => {
    const updater = new FakeUpdater();
    const sebelum = vi.fn();
    const { layanan } = buat(updater, { sebelumPasang: sebelum });
    layanan.mulai();
    await layanan.pasang();
    expect(sebelum).not.toHaveBeenCalled();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
  });

  it('menjalankan persiapan lalu installer', async () => {
    const urutan: string[] = [];
    const updater = new FakeUpdater();
    updater.quitAndInstall = vi.fn(() => {
      urutan.push('install');
    });
    const { layanan } = buat(updater, {
      sebelumPasang: () => {
        urutan.push('persiapan');
      },
    });
    layanan.mulai();
    updater.emit('update-available', { version: '2.3.0' });
    updater.emit('update-downloaded', { version: '2.3.0' });
    await layanan.pasang();
    expect(urutan).toEqual(['persiapan', 'install']);
    expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true);
  });

  it('tetap memasang bila persiapan gagal', async () => {
    const updater = new FakeUpdater();
    const { layanan } = buat(updater, {
      sebelumPasang: () => {
        throw new Error('backup gagal');
      },
    });
    layanan.mulai();
    updater.emit('update-available', { version: '2.3.0' });
    updater.emit('update-downloaded', { version: '2.3.0' });
    await layanan.pasang();
    expect(updater.quitAndInstall).toHaveBeenCalled();
  });
});

describe('helper status update', () => {
  it('membulatkan dan membatasi persen', () => {
    expect(persenUnduhan(42.6)).toBe(43);
    expect(persenUnduhan(-5)).toBe(0);
    expect(persenUnduhan(150)).toBe(100);
    expect(persenUnduhan(Number.NaN)).toBe(0);
    expect(persenUnduhan('12')).toBe(12);
  });

  it('menerjemahkan kegagalan jaringan dan metadata', () => {
    expect(pesanUpdateGagal(new Error('getaddrinfo ENOTFOUND'))).toContain(
      'koneksi internet',
    );
    expect(pesanUpdateGagal(new Error('404 latest.yml'))).toContain('server');
    expect(pesanUpdateGagal(new Error('aneh'))).toContain('Coba lagi');
  });

  it('menyusun teks status untuk tiap jenis', () => {
    expect(
      teksStatusUpdate({ jenis: 'tersedia', versiSaatIni: '2.2.0', versiBaru: '2.3.0' })
        .judul,
    ).toBe('Versi 2.3.0 tersedia');
    expect(
      teksStatusUpdate({ jenis: 'terbaru', versiSaatIni: '2.3.0' }).judul,
    ).toContain('terbaru');
    expect(
      teksStatusUpdate({
        jenis: 'tidak-didukung',
        versiSaatIni: '2.2.0',
        alasan: 'Portable.',
      }).keterangan,
    ).toBe('Portable.');
  });
});
