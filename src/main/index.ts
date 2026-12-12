import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  powerMonitor,
  screen,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';
import { config as loadEnv } from 'dotenv';
import { basename, isAbsolute, join } from 'path';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import type Database from 'better-sqlite3';
import { IDLE_DEFAULT_MENIT } from '../core/pin.js';
import { openDb } from '../db/database.js';
import type { HasilAuditIntegritas } from '../db/integritas.js';
import { getIdleMenit } from '../db/repository.js';
import { seedDev } from '../db/seed-dev.js';
import { autoBackupHarian } from '../features/export/export.js';
import { registerIpc, type IpcDeps } from './ipc.js';
import { LayananUpdate } from './layananUpdate.js';
import { auditIntegritasSaatMulai } from './auditAwal.js';
import { mulaiBackupPeriodik } from './backupPeriodik.js';
import { buatLoggerApp, type LoggerApp } from './logApp.js';
import {
  INTERVAL_AUTO_KUNCI_MS,
  kunciLagi,
  perluKunciOtomatis,
  sesi,
} from './kunci.js';
import { tentukanLokasiData, type LokasiData } from './lokasiData.js';
import {
  aksiPemulihanDariRespons,
  bukaDbDenganPemulihan,
  JUDUL_PEMULIHAN_DB,
  PESAN_GAGAL_BUKA_DB,
  pesanGagalBukaDb,
  TOMBOL_BUKA_BACKUP,
  TOMBOL_COBA_LAGI,
  TOMBOL_KELUAR,
  type AksiPemulihanDb,
} from './pemulihanDb.js';
import { opsiUkuranJendela } from './ukuranJendela.js';
import {
  opsiDevTools,
  shortcutDevTools,
  templateMenuProduksi,
  urlDiizinkan,
} from './windowSecurity.js';

let db: Database.Database;
/**
 * T-A16: hasil audit integritas saat startup disimpan di memori agar bisa
 * dibaca renderer lewat IPC `audit:awal`. Nilainya `null` sebelum audit atau
 * bila audit gagal dibaca; tidak pernah ditulis ke DB.
 */
let hasilAuditAwal: HasilAuditIntegritas | null = null;
let win: BrowserWindow | null = null;
let lokasi: LokasiData | null = null;
let hentikanBackupPeriodik: (() => void) | null = null;
let hentikanAutoKunci: (() => void) | null = null;
let hentikanCekUpdate: (() => void) | null = null;
let layananUpdate: LayananUpdate | null = null;
let logApp: LoggerApp | null = null;

/**
 * AUD-34: logger dibuat lazy agar error sebelum `app.whenReady()` tetap
 * tercatat. Kegagalan menyiapkan file log tidak boleh menghalangi aplikasi.
 */
function loggerMain(): LoggerApp | null {
  if (logApp) return logApp;
  try {
    logApp = buatLoggerApp({ userDataDir: app.getPath('userData') });
  } catch (e) {
    console.error('[log] gagal menyiapkan file log:', String(e));
    logApp = null;
  }
  return logApp;
}

/** Hentikan interval backup (idempoten); dipanggil saat app quit. */
function hentikanPenjadwalBackup(): void {
  hentikanBackupPeriodik?.();
  hentikanBackupPeriodik = null;
}

/**
 * AUD-18: keputusan idle ditegakkan di main. Renderer bisa freeze/di-pause,
 * tetapi interval ini tetap berjalan dan mengunci sesi bila melewati batas.
 * Timer di-`unref()` dan dibersihkan saat quit agar tidak menahan proses.
 */
function mulaiAutoKunci(): () => void {
  let dihentikan = false;
  const timer = setInterval(() => {
    if (dihentikan || !sesi.terbuka) return;
    try {
      const menit = getIdleMenit(db, IDLE_DEFAULT_MENIT);
      if (!perluKunciOtomatis(Date.now(), menit)) return;
      kunciLagi();
      loggerMain()?.info('[auto-lock] sesi dikunci karena idle.');
    } catch (e) {
      loggerMain()?.warn('[auto-lock] gagal memeriksa idle', e);
    }
  }, INTERVAL_AUTO_KUNCI_MS);
  timer.unref?.();

  return () => {
    dihentikan = true;
    clearInterval(timer);
  };
}

function hentikanPenjadwalKunci(): void {
  hentikanAutoKunci?.();
  hentikanAutoKunci = null;
}

/** Suspend/lock-screen OS = sesi tidak boleh tetap terbuka saat laptop dibuka lagi. */
function kunciSaatSistemTidur(): void {
  kunciLagi();
}

function pasangPemicuKunciSistem(): void {
  powerMonitor.on('suspend', kunciSaatSistemTidur);
  powerMonitor.on('lock-screen', kunciSaatSistemTidur);
}

function lepasPemicuKunciSistem(): void {
  powerMonitor.removeListener('suspend', kunciSaatSistemTidur);
  powerMonitor.removeListener('lock-screen', kunciSaatSistemTidur);
}

function bersihkanPenjadwal(): void {
  hentikanPenjadwalBackup();
  hentikanPenjadwalKunci();
  hentikanCekUpdate?.();
  hentikanCekUpdate = null;
}

// Dev saja: baca .env di root repo agar PURA_DB bisa di-override.
// Production: installer memakai userData/data/pura.db; build portable memakai
// <folder exe>/data/pura.db (P2-8) lewat PORTABLE_EXECUTABLE_DIR.
if (!app.isPackaged) loadEnv();

// AUD-34: error tak tertangani di main wajib meninggalkan jejak di
// `<userData>/logs/app.log`. Logger juga menyalin ke console; listener ini
// sengaja tidak melempar ulang agar aplikasi tidak langsung mati di tengah
// pekerjaan operator — langkah pemulihan tetap menjadi keputusan pengguna.
process.on('uncaughtException', (error) => {
  loggerMain()?.error('uncaughtException', error);
});
process.on('unhandledRejection', (reason) => {
  loggerMain()?.error('unhandledRejection', reason);
});

/** Lokasi final (P2-8); dihitung sekali setelah Electron siap. */
function lokasiData(): LokasiData {
  if (!lokasi) {
    lokasi = tentukanLokasiData({
      userDataDir: app.getPath('userData'),
      portableDir: process.env.PORTABLE_EXECUTABLE_DIR,
      overrideDbPath: process.env.PURA_DB,
    });
    mkdirSync(lokasi.dataDir, { recursive: true });
  }
  return lokasi;
}

function dbPath(): string {
  return lokasiData().dbPath;
}

/**
 * Render HTML laporan di hidden window lalu tulis PDF ke `filePath`.
 * Implementasi Electron sengaja tetap di main; `src/main/ipc.ts` hanya
 * memanggil lewat `IpcDeps.printPdf` agar bisa diuji tanpa Electron (P2-7).
 */
async function printPdfKeFile(
  html: string,
  filePath: string,
  landscape = false,
): Promise<void> {
  let pdfWin: BrowserWindow | null = null;
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  try {
    pdfWin = new BrowserWindow({
      show: false,
      webPreferences: {
        offscreen: true,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        // T2.9: hidden window pencetak PDF juga tidak membuka DevTools di produksi.
        ...opsiDevTools(devUrl),
      },
    });
    pdfWin.webContents.on('before-input-event', (event, input) => {
      if (!devUrl && shortcutDevTools(input)) event.preventDefault();
    });
    await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pdf = await pdfWin.webContents.printToPDF({
      pageSize: 'A4',
      landscape,
      printBackground: true,
      // Margin diatur oleh @page + padding .halaman pada HTML paginator,
      // supaya PDF identik dengan pratinjau (tidak dobel margin).
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      preferCSSPageSize: true,
    });
    writeFileSync(filePath, pdf);
  } finally {
    pdfWin?.close();
  }
}

/**
 * Save dialog harus menerima path absolut. Nama file saja membuat macOS
 * memakai folder terakhir panel (di dev, folder itu dipakai bersama semua
 * aplikasi Electron karena bundle ID `com.github.Electron`). Arahkan default
 * ke Documents supaya export tidak mendarat di folder project lain.
 */
function defaultPathSimpan(path?: string): string | undefined {
  if (!path) return undefined;
  return isAbsolute(path) ? path : join(app.getPath('documents'), basename(path));
}

/**
 * AUD-16: layar pemulihan tanpa window. Dialog ini tampil saat database gagal
 * dibuka, sebelum window utama dibuat, sehingga operator tetap punya UI untuk
 * membuka backup, mencoba lagi, atau keluar.
 */
async function tanyaPemulihanDb(
  lokasiAktif: LokasiData,
  error: unknown,
): Promise<AksiPemulihanDb> {
  app.focus({ steal: true });
  const hasil = await dialog.showMessageBox({
    type: 'error',
    title: JUDUL_PEMULIHAN_DB,
    message: PESAN_GAGAL_BUKA_DB,
    detail: pesanGagalBukaDb(error, lokasiAktif.dbPath),
    buttons: [TOMBOL_BUKA_BACKUP, TOMBOL_COBA_LAGI, TOMBOL_KELUAR],
    defaultId: 1,
    cancelId: 2,
    noLink: true,
  });
  return aksiPemulihanDariRespons(hasil.response);
}

/** Ketergantungan nyata main process untuk seluruh handler IPC (P2-7). */
function buatIpcDeps(): IpcDeps {
  return {
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    db: () => db,
    setDb: (d) => {
      db = d;
      // T-A16: restore mengganti database aktif. Audit ulang agar banner
      // renderer tidak menampilkan temuan dari DB yang sudah tidak dipakai.
      hasilAuditAwal = auditIntegritasSaatMulai(db, loggerMain());
    },
    dbPath,
    dialog: {
      showSaveDialog: (opts) => {
        const opsi = { ...opts, defaultPath: defaultPathSimpan(opts.defaultPath) };
        // Lampirkan ke window utama agar tampil sebagai sheet modal; user
        // memilih folder tujuan dan nama file langsung di dialog ini.
        return win
          ? dialog.showSaveDialog(win, opsi)
          : dialog.showSaveDialog(opsi);
      },
      showOpenDialog: (opts) => dialog.showOpenDialog(opts),
    },
    writeFile: (path, data) => writeFileSync(path, data),
    printPdf: printPdfKeFile,
    openPath: (path) => shell.openPath(path),
    showItemInFolder: (path) => shell.showItemInFolder(path),
    lokasiData,
    auditAwal: () => hasilAuditAwal,
    update: () => layananUpdate,
    log: loggerMain() ?? undefined,
    // AUD-17: frame pengirim yang sah = renderer build atau dev origin.
    pengirim: {
      devUrl: process.env['ELECTRON_RENDERER_URL'],
      rendererFile: join(__dirname, '../renderer/index.html'),
    },
  };
}

/**
 * Lokasi file preload berbeda antara dev dan hasil build.
 * electron-vite mengeluarkan `out/preload/index.mjs`, sedangkan Electron
 * butuh CJS (`index.js`/`.cjs`) — lihat `lib.formats` di electron.vite.config.ts.
 * Cari kandidat pertama yang ada agar window.api selalu termuat.
 */
function preloadPath(): string {
  const candidates = [
    join(__dirname, '../preload/index.cjs'),
    join(__dirname, '../preload/index.js'),
    join(__dirname, '../preload/index.mjs'),
    join(process.cwd(), 'out/preload/index.cjs'),
    join(process.cwd(), 'out/preload/index.js'),
    join(process.cwd(), 'out/preload/index.mjs'),
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!;
}

function createWindow(): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  const rendererFile = join(__dirname, '../renderer/index.html');

  win = new BrowserWindow({
    // UI-02: default 1240×760 di-clamp ke work area layar aktif agar muat di
    // 1366×768 (Windows memotong taskbar); minimum 1024×680 menjaga layout.
    ...opsiUkuranJendela(screen.getPrimaryDisplay().workAreaSize),
    title: 'Keuangan Pura Dalem Puri',
    webPreferences: {
      preload: preloadPath(),
      // P1-15: preload hanya memakai contextBridge + ipcRenderer sehingga aman
      // dijalankan sandbox; preload tetap CJS sesuai catatan electron-vite.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // T2.9: DevTools hanya aktif saat dev; build produksi tidak bisa inspeksi.
      ...opsiDevTools(devUrl),
    },
  });

  // T2.9: blokir shortcut DevTools di produksi (menu default sudah diganti).
  win.webContents.on('before-input-event', (event, input) => {
    if (!devUrl && shortcutDevTools(input)) event.preventDefault();
  });
  // Cegah window baru (target=_blank/window.open) dari renderer.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Hanya izinkan navigasi ke dev server aplikasi atau file renderer sendiri.
  win.webContents.on('will-navigate', (event, url) => {
    if (!urlDiizinkan(url, { devUrl, rendererFile })) event.preventDefault();
  });
  // AUD-34: crash/unresponsive renderer juga perlu jejak di file log.
  win.webContents.on('render-process-gone', (_event, details) => {
    loggerMain()?.error(
      `[renderer] proses renderer berhenti (${details.reason}, exitCode ${details.exitCode})`,
    );
  });
  win.on('unresponsive', () => loggerMain()?.warn('[window] halaman tidak merespons'));

  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(rendererFile);
  }
  win.on('closed', () => (win = null));
}

/** Jeda cek update pertama agar startup & backup tidak berebut I/O. */
const JEDA_CEK_UPDATE_MS = 20_000;
/** Cek berkala selama aplikasi dibiarkan terbuka (6 jam). */
const INTERVAL_CEK_UPDATE_MS = 6 * 60 * 60 * 1000;

/**
 * Siapkan auto-update. Hanya build terpasang (NSIS) yang didukung:
 * - dev: `app.isPackaged === false` → electron-updater tidak punya metadata.
 * - portable: tidak ada installer; arahkan operator ke halaman rilis.
 *
 * Kegagalan memuat electron-updater tidak boleh menghalangi aplikasi; status
 * menjadi `tidak-didukung` dan pembukuan tetap berjalan normal.
 */
async function siapkanUpdate(lokasiAktif: LokasiData): Promise<void> {
  const versiSaatIni = app.getVersion();
  const log = loggerMain();
  const tidakDidukung = (alasan: string): void => {
    layananUpdate = new LayananUpdate({ versiSaatIni, updater: null, alasanTidakDidukung: alasan });
  };

  if (!app.isPackaged) {
    tidakDidukung('Pemeriksaan pembaruan hanya tersedia di aplikasi terpasang.');
    return;
  }
  if (lokasiAktif.mode === 'PORTABLE') {
    tidakDidukung(
      'Versi portable tidak mendukung pembaruan otomatis. Unduh versi terbaru dari halaman rilis.',
    );
    return;
  }

  try {
    // Interop ESM→CJS: `electron-updater` mengekspor `autoUpdater` lewat
    // `module.exports`; Node bisa menaruhnya di default (bukan named export).
    const modul = (await import('electron-updater')) as unknown as {
      autoUpdater?: import('electron-updater').AppUpdater;
      default?: { autoUpdater?: import('electron-updater').AppUpdater };
    };
    const autoUpdater = modul.autoUpdater ?? modul.default?.autoUpdater;
    if (!autoUpdater) {
      log?.warn('[update] autoUpdater tidak tersedia pada modul electron-updater');
      tidakDidukung('Fitur pembaruan tidak bisa dimuat pada aplikasi ini.');
      return;
    }
    autoUpdater.logger = {
      info: (m: unknown) => log?.info(`[update] ${String(m)}`),
      warn: (m: unknown) => log?.warn(`[update] ${String(m)}`),
      error: (m: unknown) => log?.error('[update]', m),
      debug: () => {
        /* chatter electron-updater tidak perlu masuk log operator */
      },
    };
    layananUpdate = new LayananUpdate({
      versiSaatIni,
      updater: autoUpdater,
      log,
      // Data aman karena installer hanya mengganti file program. Backup +
      // checkpoint tetap dilakukan best-effort agar WAL tidak tertinggal.
      sebelumPasang: () => {
        try {
          const p = autoBackupHarian(db, lokasiAktif.backupsDir, 7);
          log?.info(`[update] backup sebelum pasang: ${p}`);
        } catch (e) {
          log?.warn('[update] backup sebelum pasang gagal (lanjut)', e);
        }
        try {
          db.pragma('wal_checkpoint(TRUNCATE)');
        } catch (e) {
          log?.warn('[update] checkpoint WAL sebelum pasang gagal (lanjut)', e);
        }
      },
    });
    layananUpdate.mulai();
    const pertama = setTimeout(() => void layananUpdate?.cek(false), JEDA_CEK_UPDATE_MS);
    const berkala = setInterval(
      () => void layananUpdate?.cek(false),
      INTERVAL_CEK_UPDATE_MS,
    );
    hentikanCekUpdate = () => {
      clearTimeout(pertama);
      clearInterval(berkala);
    };
  } catch (e) {
    log?.warn('[update] electron-updater tidak bisa dimuat', e);
    tidakDidukung('Fitur pembaruan tidak bisa dimuat pada aplikasi ini.');
  }
}

function mulaiAplikasi(): void {
  // Instance kedua tidak boleh membuka window baru: fokus/restore window utama.
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  void app.whenReady().then(async () => {
    // T2.9: menu produksi tanpa View/Toggle DevTools. Di dev, menu default
    // dipertahankan agar DevTools tetap bisa dibuka saat pengembangan.
    if (!process.env['ELECTRON_RENDERER_URL']) {
      Menu.setApplicationMenu(
        Menu.buildFromTemplate(
          templateMenuProduksi() as unknown as MenuItemConstructorOptions[],
        ),
      );
    }
    const lokasiAktif = lokasiData();
    const pathDb = lokasiAktif.dbPath;
    const log = loggerMain();
    log?.info(
      `Aplikasi mulai v${app.getVersion()} (mode ${lokasiAktif.mode}); log: ${log.file}`,
    );
    const dbDibuka = await bukaDbDenganPemulihan({
      buka: () => openDb(pathDb),
      tanya: (e) => {
        // Detail teknis hanya untuk log; layar pemulihan memakai pesan ramah.
        loggerMain()?.error('[db] gagal membuka database', e);
        return tanyaPemulihanDb(lokasiAktif, e);
      },
      bukaFolderBackup: async () => {
        try {
          mkdirSync(lokasiAktif.backupsDir, { recursive: true });
          const galat = await shell.openPath(lokasiAktif.backupsDir);
          if (galat) loggerMain()?.warn('[pemulihan-db] gagal membuka folder backup', galat);
        } catch (e) {
          loggerMain()?.warn('[pemulihan-db] gagal menyiapkan folder backup', e);
        }
      },
      keluar: () => app.quit(),
    });
    if (!dbDibuka) return;
    db = dbDibuka;
    // DB-12/T-A16: audit integritas saat startup, SEBELUM backup otomatis.
    // Hasilnya disimpan untuk banner renderer; temuan hanya dicatat ke log dan
    // tidak memblokir aplikasi. Backup yang gagal audit tetap dibatalkan oleh
    // auditSebelumBackup (fail-safe seperti restore).
    hasilAuditAwal = auditIntegritasSaatMulai(db, loggerMain());
    // Auto-backup harian 1x sehari (best-effort, jangan blokir app bila gagal).
    try {
      const p = autoBackupHarian(db, lokasiAktif.backupsDir, 7);
      loggerMain()?.info(`[backup-auto] ${p}`);
    } catch (e) {
      loggerMain()?.warn('[backup-auto] gagal', e);
    }
    // AUD-13: app yang dibiarkan terbuka tetap backup saat tanggal berganti.
    // Interval ringan + guard di modul; jangan pernah biarkan timer menahan quit.
    hentikanPenjadwalBackup();
    hentikanBackupPeriodik = mulaiBackupPeriodik({
      db: () => db,
      dirBackup: () => lokasiData().backupsDir,
      onBackup: (p) => loggerMain()?.info(`[backup-auto] ${p}`),
      onError: (e) => loggerMain()?.warn('[backup-auto] gagal', e),
    });
    // AUD-18: auto-lock ditegakkan main (idle, suspend, lock-screen).
    hentikanPenjadwalKunci();
    hentikanAutoKunci = mulaiAutoKunci();
    pasangPemicuKunciSistem();
    // Dev seeder: isi data dummy bervolume untuk uji laporan multi-halaman.
    // Hanya dev (!isPackaged) + flag .env; seedDev() hanya jalan bila DB kosong.
    if (!app.isPackaged && process.env.PURA_SEED_DEV === 'true') {
      const n = seedDev(db);
      if (n > 0) loggerMain()?.info(`[seed-dev] ${n} baris transaksi dummy dimasukkan.`);
    }
    await siapkanUpdate(lokasiAktif);
    registerIpc(buatIpcDeps());
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  // Bersihkan interval backup + auto-lock agar proses main bisa berhenti normal.
  app.on('before-quit', () => {
    loggerMain()?.info('Aplikasi akan berhenti.');
    bersihkanPenjadwal();
  });
  app.on('will-quit', () => {
    bersihkanPenjadwal();
    lepasPemicuKunciSistem();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

// Wajib sebelum whenReady: instance kedua langsung keluar dan tidak mendaftar
// IPC/window apa pun. Instance pertama menerima event `second-instance`.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  mulaiAplikasi();
}
