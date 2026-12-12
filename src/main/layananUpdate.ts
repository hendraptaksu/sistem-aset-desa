// Layanan pembaruan aplikasi di main process.
//
// Modul ini tidak mengimpor `electron-updater`/Electron sehingga state machine
// bisa diuji dengan updater palsu. `main/index.ts` yang membuat instance nyata
// lewat dynamic import hanya bila aplikasi terpasang (bukan dev/portable).
//
// Prinsip keamanan data: update hanya mengganti file program. Layanan tidak
// pernah menulis database; `sebelumPasang` dipakai untuk checkpoint/backup
// best-effort sebelum installer dijalankan.

import type { LoggerApp } from './logApp.js';
import {
  persenUnduhan,
  pesanUpdateGagal,
  type LayananUpdateApi,
  type StatusUpdate,
} from '../core/update.js';

/** Bagian `electron-updater` yang dipakai; cukup untuk diuji dengan fake. */
export type UpdaterSederhana = {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease?: boolean;
  logger?: unknown;
  on(event: string, listener: (...args: any[]) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
};

export type OpsiLayananUpdate = {
  versiSaatIni: string;
  /** `null` = pembaruan tidak didukung (dev/portable); `alasan` wajib diisi. */
  updater: UpdaterSederhana | null;
  alasanTidakDidukung?: string;
  /** Dipanggil setiap status berubah (mis. untuk push ke renderer). */
  onStatus?: (status: StatusUpdate) => void;
  /** Backup/checkpoint best-effort sebelum installer dijalankan. */
  sebelumPasang?: () => Promise<void> | void;
  log?: Pick<LoggerApp, 'info' | 'warn' | 'error'> | null;
};

type InfoUpdate = { version?: unknown };

function versiDari(info: unknown): string {
  const versi = (info as InfoUpdate | null)?.version;
  return typeof versi === 'string' && versi.trim() ? versi.trim() : 'baru';
}

export class LayananUpdate implements LayananUpdateApi {
  private statusSekarang: StatusUpdate;
  private versiBaru: string | null = null;
  private cekManualTerakhir = false;
  private sudahMulai = false;
  private memasang = false;

  constructor(private readonly opsi: OpsiLayananUpdate) {
    this.statusSekarang = opsi.updater
      ? { jenis: 'idle', versiSaatIni: opsi.versiSaatIni }
      : {
          jenis: 'tidak-didukung',
          versiSaatIni: opsi.versiSaatIni,
          alasan:
            opsi.alasanTidakDidukung?.trim() ||
            'Pembaruan otomatis tidak tersedia pada aplikasi ini.',
        };
  }

  status(): StatusUpdate {
    return this.statusSekarang;
  }

  /** Pasang listener dan atur perilaku updater. Aman dipanggil sekali. */
  mulai(): void {
    const updater = this.opsi.updater;
    if (!updater || this.sudahMulai) return;
    this.sudahMulai = true;

    // Unduhan dan pemasangan selalu dipicu pengguna lewat UI, bukan diam-diam.
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    if (typeof updater.allowPrerelease === 'boolean') updater.allowPrerelease = false;

    updater.on('checking-for-update', () => {
      this.ubahStatus({ jenis: 'memeriksa', versiSaatIni: this.versiSaatIni() });
    });

    updater.on('update-available', (info: unknown) => {
      this.versiBaru = versiDari(info);
      this.ubahStatus({
        jenis: 'tersedia',
        versiSaatIni: this.versiSaatIni(),
        versiBaru: this.versiBaru,
      });
    });

    updater.on('update-not-available', () => {
      this.versiBaru = null;
      this.ubahStatus({ jenis: 'terbaru', versiSaatIni: this.versiSaatIni() });
    });

    updater.on('download-progress', (progress: unknown) => {
      const p = (progress ?? {}) as {
        percent?: unknown;
        bytesPerSecond?: unknown;
        transferred?: unknown;
        total?: unknown;
      };
      this.ubahStatus({
        jenis: 'mengunduh',
        versiSaatIni: this.versiSaatIni(),
        versiBaru: this.versiBaru ?? 'baru',
        persen: persenUnduhan(p.percent),
        bytePerDetik: angkaAman(p.bytesPerSecond),
        diunduh: angkaAman(p.transferred),
        total: angkaAman(p.total),
      });
    });

    updater.on('update-downloaded', (info: unknown) => {
      const versi = this.versiBaru ?? versiDari(info);
      this.versiBaru = versi;
      this.ubahStatus({
        jenis: 'siap-pasang',
        versiSaatIni: this.versiSaatIni(),
        versiBaru: versi,
      });
    });

    updater.on('error', (error: unknown) => {
      this.opsi.log?.warn('[update] gagal', error);
      this.ubahStatus({
        jenis: 'gagal',
        versiSaatIni: this.versiSaatIni(),
        pesan: pesanUpdateGagal(error),
        manual: this.cekManualTerakhir,
        ...(this.versiBaru ? { versiBaru: this.versiBaru } : {}),
      });
    });
  }

  async cek(manual = false): Promise<StatusUpdate> {
    const updater = this.opsi.updater;
    if (!updater) return this.statusSekarang;
    this.cekManualTerakhir = manual;
    // Jangan menimpa unduhan/pemasangan yang sedang berjalan.
    if (
      this.statusSekarang.jenis === 'memeriksa' ||
      this.statusSekarang.jenis === 'mengunduh' ||
      this.statusSekarang.jenis === 'siap-pasang'
    ) {
      return this.statusSekarang;
    }
    this.ubahStatus({ jenis: 'memeriksa', versiSaatIni: this.versiSaatIni() });
    try {
      await updater.checkForUpdates();
    } catch (error) {
      this.opsi.log?.warn('[update] checkForUpdates gagal', error);
      // `electron-updater` biasanya juga memancarkan event `error`; jangan
      // menimpa status `gagal` yang sudah diisi listener.
      if (this.jenisStatus() === 'memeriksa') {
        this.ubahStatus({
          jenis: 'gagal',
          versiSaatIni: this.versiSaatIni(),
          pesan: pesanUpdateGagal(error),
          manual,
        });
      }
    }
    return this.statusSekarang;
  }

  async unduh(): Promise<StatusUpdate> {
    const updater = this.opsi.updater;
    if (!updater) return this.statusSekarang;
    // Hanya boleh setelah diketahui ada versi baru (termasuk retry setelah
    // unduhan sebelumnya gagal).
    const versiBaru =
      this.versionBaruDariStatus() ??
      (this.statusSekarang.jenis === 'gagal' ? this.statusSekarang.versiBaru : null);
    if (!versiBaru) return this.statusSekarang;
    if (this.statusSekarang.jenis === 'mengunduh' || this.statusSekarang.jenis === 'siap-pasang') {
      return this.statusSekarang;
    }
    this.versiBaru = versiBaru;
    this.cekManualTerakhir = true;
    this.ubahStatus({
      jenis: 'mengunduh',
      versiSaatIni: this.versiSaatIni(),
      versiBaru,
      persen: 0,
      bytePerDetik: 0,
      diunduh: 0,
      total: 0,
    });
    try {
      await updater.downloadUpdate();
    } catch (error) {
      this.opsi.log?.warn('[update] downloadUpdate gagal', error);
      if (this.jenisStatus() === 'mengunduh') {
        this.ubahStatus({
          jenis: 'gagal',
          versiSaatIni: this.versiSaatIni(),
          pesan: pesanUpdateGagal(error),
          manual: true,
          versiBaru,
        });
      }
    }
    return this.statusSekarang;
  }

  async pasang(): Promise<StatusUpdate> {
    const updater = this.opsi.updater;
    if (!updater) return this.statusSekarang;
    if (this.statusSekarang.jenis !== 'siap-pasang') return this.statusSekarang;
    if (this.memasang) return this.statusSekarang;
    this.memasang = true;
    // Best-effort: kegagalan backup/checkpoint tidak boleh menghalangi update.
    // Data tetap aman karena installer hanya mengganti file program.
    try {
      await this.opsi.sebelumPasang?.();
    } catch (error) {
      this.opsi.log?.warn('[update] persiapan sebelum pasang gagal', error);
    }
    try {
      this.opsi.log?.info('[update] menjalankan installer pembaruan');
      updater.quitAndInstall(false, true);
    } catch (error) {
      this.memasang = false;
      this.opsi.log?.warn('[update] quitAndInstall gagal', error);
      this.ubahStatus({
        jenis: 'gagal',
        versiSaatIni: this.versiSaatIni(),
        pesan: 'Pembaruan tidak bisa dipasang. Tutup lalu buka kembali aplikasi dan coba lagi.',
        manual: true,
        ...(this.versiBaru ? { versiBaru: this.versiBaru } : {}),
      });
    }
    return this.statusSekarang;
  }

  private versiSaatIni(): string {
    return this.opsi.versiSaatIni;
  }

  private jenisStatus(): StatusUpdate['jenis'] {
    return this.statusSekarang.jenis;
  }

  private versionBaruDariStatus(): string | null {
    if (
      this.statusSekarang.jenis === 'tersedia' ||
      this.statusSekarang.jenis === 'mengunduh' ||
      this.statusSekarang.jenis === 'siap-pasang'
    ) {
      return this.statusSekarang.versiBaru;
    }
    return this.versiBaru;
  }

  private ubahStatus(status: StatusUpdate): void {
    this.statusSekarang = status;
    this.opsi.onStatus?.(status);
  }
}

function angkaAman(nilai: unknown): number {
  const n = Number(nilai);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
