// Server demo web: menjalankan aplikasi yang sama tanpa Electron.
//
// Renderer hanya memanggil `window.api.invoke(channel, ...args)` (lihat
// src/renderer/lib/api.ts). Di sini channel yang sama dipetakan ke
// `registerIpc` dari main process, sehingga seluruh logika akuntansi dan
// lapisan SQLite TIDAK diduplikasi.
//
// Mode ini sengaja dibuat untuk DEMO:
// - satu database bersama (default `data/pura-demo.db`, persisten);
// - login PIN per cookie, tetapi PIN-nya satu untuk semua pengunjung;
// - fitur yang bergantung pada OS (dialog file, backup/restore, buka folder)
//   diganti atau dinonaktifkan. Excel/PDF tetap bisa lewat browser
//   (lihat src/renderer/lib/apiWeb.ts).
//
// Bukan pengganti aplikasi desktop untuk data nyata.

import Database from 'better-sqlite3';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { IDLE_DEFAULT_MENIT } from '../core/pin.js';
import { openDb } from '../db/database.js';
import { seedDev } from '../db/seed-dev.js';
import {
  getPengaturan,
  getIdleMenit,
  KUNCI_PIN_HASH,
  KUNCI_PIN_SALT,
  sudahSetupPin,
} from '../db/repository.js';
import { registerIpc, type IpcDeps } from '../main/ipc.js';
import {
  sesi as sesiKunci,
  setupPin,
  verifikasiHash,
} from '../main/kunci.js';
import type { LoggerApp } from '../main/logApp.js';

const NAMA_COOKIE = 'pura_demo_sid';
const UMUR_SESI_DETIK = 12 * 60 * 60;
const MAKS_GAGAL_PIN = 5;
const TUNDA_BLOKIR_MS = 30_000;
const MAKS_BODY_BYTE = 2 * 1024 * 1024;

/** Origin palsu untuk lolos pemeriksaan `pengirimDiizinkan` di registerIpc. */
const ORIGIN_INTERNAL = 'http://demo.internal';

export type OpsiServerDemo = {
  dbPath: string;
  rendererDir: string;
  /** PIN bersama untuk semua pengunjung (6 digit). */
  pin: string;
  /** Tampilkan PIN di spanduk demo (default true). */
  tampilkanPin?: boolean;
  /** Isi data contoh bila tabel jurnal masih kosong. */
  seedData?: boolean;
  logger?: Pick<LoggerApp, 'info' | 'warn' | 'error'>;
  now?: () => Date;
};

type SesiWeb = {
  terbuka: boolean;
  terakhir: number;
  gagal: number;
  blokirSampai: number;
};

type Hasil = { ok: true; data: unknown } | { ok: false; error: string };

const ok = (data: unknown): Hasil => ({ ok: true, data });
const fail = (error: string): Hasil => ({ ok: false, error });

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

/** PIN demo cocok dengan hash di database? */
function pinCocok(db: Database.Database, pin: string): boolean {
  const salt = getPengaturan(db, KUNCI_PIN_SALT);
  const hash = getPengaturan(db, KUNCI_PIN_HASH);
  return Boolean(salt && hash && verifikasiHash(pin, salt, hash));
}

function bacaCookie(header: string | undefined, nama: string): string | null {
  if (!header) return null;
  for (const bagian of header.split(';')) {
    const i = bagian.indexOf('=');
    if (i < 0) continue;
    if (bagian.slice(0, i).trim() !== nama) continue;
    const nilai = bagian.slice(i + 1).trim();
    try {
      return decodeURIComponent(nilai);
    } catch {
      return nilai;
    }
  }
  return null;
}

function bacaBody(req: IncomingMessage): Promise<string> {
  return new Promise((selesai, gagal) => {
    const potongan: Buffer[] = [];
    let total = 0;
    req.on('data', (c: Buffer) => {
      total += c.length;
      if (total > MAKS_BODY_BYTE) {
        gagal(new Error('Body terlalu besar.'));
        req.destroy();
        return;
      }
      potongan.push(c);
    });
    req.on('end', () => selesai(Buffer.concat(potongan).toString('utf8')));
    req.on('error', gagal);
  });
}

function tulisJson(res: ServerResponse, status: number, isi: unknown): void {
  const body = JSON.stringify(isi);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

/**
 * Spanduk demo disisipkan ke HTML yang sudah dibangun. Tidak perlu script
 * inline, jadi CSP produksi (`script-src 'self'`) tetap berlaku.
 */
function sisipkanSpandukDemo(html: string, pin: string | null): string {
  const teksPin = pin
    ? `PIN demo: <strong>${pin}</strong>`
    : 'PIN demo diatur oleh pengelola.';
  const spanduk =
    `<div aria-label="Info demo" style="position:fixed;right:10px;bottom:10px;z-index:2147483647;` +
    `max-width:min(88vw,360px);border-radius:10px;background:#064e3b;color:#ecfdf5;padding:8px 10px;` +
    `font:12px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.25);` +
    `pointer-events:none">` +
    '<strong>Demo online</strong> &middot; data dipakai bersama, jangan masukkan data asli.<br>' +
    `${teksPin}` +
    '</div>';
  return html.includes('</body>')
    ? html.replace('</body>', `${spanduk}</body>`)
    : `${html}${spanduk}`;
}

export type ServerDemo = {
  server: ReturnType<typeof createServer>;
  db: Database.Database;
  /** Tutup server + database (dipakai test dan shutdown). */
  tutup(): Promise<void>;
};

export function buatServerDemo(opsi: OpsiServerDemo): ServerDemo {
  const logger = opsi.logger ?? console;
  const pin = String(opsi.pin ?? '');
  if (!/^\d{6}$/.test(pin)) {
    throw new Error('PIN demo harus tepat 6 digit angka.');
  }

  const db = openDb(opsi.dbPath);
  if (opsi.seedData !== false) {
    try {
      const jumlah = seedDev(db);
      if (jumlah > 0) logger.info(`[demo] data contoh dimasukkan (${jumlah} jurnal).`);
    } catch (e) {
      logger.warn('[demo] gagal mengisi data contoh:', e);
    }
  }

  if (!sudahSetupPin(db)) {
    const galat = setupPin(db, pin);
    if (galat) logger.warn(`[demo] gagal membuat PIN awal: ${galat}`);
  }
  const cocok = pinCocok(db, pin);
  if (!cocok) {
    logger.warn(
      '[demo] PIN demo tidak cocok dengan database yang sudah ada. ' +
        'Pengunjung harus memakai PIN lama; ubah PURA_DEMO_PIN atau pakai database baru.',
    );
  }

  const handlers = new Map<
    string,
    (event: unknown, ...args: unknown[]) => unknown
  >();

  const lokasiData = {
    mode: 'OVERRIDE' as const,
    dataDir: '(demo online)',
    dbPath: basename(opsi.dbPath),
    backupsDir: '(demo online)',
  };

  const deps: IpcDeps = {
    handle(channel, listener) {
      handlers.set(channel, listener);
    },
    db: () => db,
    setDb() {
      // Restore database tidak tersedia di demo; koneksi tetap.
    },
    dbPath: () => opsi.dbPath,
    dialog: {
      async showSaveDialog() {
        return { canceled: true };
      },
      async showOpenDialog() {
        return { canceled: true, filePaths: [] };
      },
    },
    writeFile() {
      throw new Error('Penyimpanan file tidak tersedia di demo online.');
    },
    async printPdf() {
      throw new Error('Cetak PDF server tidak tersedia di demo online.');
    },
    async openPath() {
      return 'Buka folder tidak tersedia di demo online.';
    },
    showItemInFolder() {
      // Tidak ada file manager di server.
    },
    lokasiData: () => lokasiData,
    log: logger,
    auditAwal: () => null,
    now: opsi.now,
    pengirim: { rendererFile: '', devUrl: ORIGIN_INTERNAL },
  };

  registerIpc(deps);

  // Gembok sesi nyata sengaja dilewati: login PIN ditangani per cookie di
  // lapisan HTTP. `registerIpc` hanya perlu melihat sesi terbuka agar channel
  // selain lock:* tidak ditolak oleh `perluBuka`.
  sesiKunci.terbuka = true;

  const sesi = new Map<string, SesiWeb>();
  const eventPalsu = { senderFrame: { url: `${ORIGIN_INTERNAL}/` } };

  const bersihkanSesi = (): void => {
    const batas = Date.now() - UMUR_SESI_DETIK * 1000;
    for (const [id, s] of sesi) {
      if (s.terakhir < batas) sesi.delete(id);
    }
  };
  const pembersih = setInterval(bersihkanSesi, 60 * 60 * 1000);
  pembersih.unref();

  const htmlPath = join(opsi.rendererDir, 'index.html');
  const htmlDasar = existsSync(htmlPath) ? readFileSync(htmlPath, 'utf8') : null;
  const pinTampil = cocok && opsi.tampilkanPin !== false ? pin : null;
  const htmlIndex = htmlDasar ? sisipkanSpandukDemo(htmlDasar, pinTampil) : null;
  if (!htmlDasar) {
    logger.warn(`[demo] ${htmlPath} tidak ditemukan. Jalankan "npm run build" dulu.`);
  }

  function ambilSesi(req: IncomingMessage, res: ServerResponse): SesiWeb {
    const lama = bacaCookie(req.headers.cookie, NAMA_COOKIE);
    const id = lama && sesi.has(lama) ? lama : randomBytes(18).toString('base64url');
    let s = sesi.get(id);
    if (!s) {
      s = { terbuka: false, terakhir: Date.now(), gagal: 0, blokirSampai: 0 };
      sesi.set(id, s);
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      res.setHeader(
        'set-cookie',
        `${NAMA_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${UMUR_SESI_DETIK}${secure}`,
      );
    }
    s.terakhir = Date.now();
    return s;
  }

  function statusLock(s: SesiWeb): Hasil {
    const sisa = Math.max(0, Math.ceil((s.blokirSampai - Date.now()) / 1000));
    return ok({
      sudahSetup: sudahSetupPin(db),
      terbuka: s.terbuka,
      idleMenit: getIdleMenit(db, IDLE_DEFAULT_MENIT),
      gagal: sisa > 0 ? 0 : s.gagal,
      blokirDetik: sisa,
      kodeDaruratDiatur: false,
    });
  }

  async function jalankan(channel: string, args: unknown[], s: SesiWeb): Promise<Hasil> {
    // Kanal kunci ditangani di sini agar tiap pengunjung punya status login
    // sendiri walau database-nya bersama.
    if (channel === 'lock:status') return statusLock(s);
    if (channel === 'lock:lock') {
      s.terbuka = false;
      return ok({ terkunci: true });
    }
    if (channel === 'lock:unlock') {
      const sisa = Math.max(0, Math.ceil((s.blokirSampai - Date.now()) / 1000));
      if (sisa > 0) {
        return fail(`Terlalu banyak salah. Coba lagi dalam ${sisa} detik.`);
      }
      const salt = getPengaturan(db, KUNCI_PIN_SALT);
      const hash = getPengaturan(db, KUNCI_PIN_HASH);
      const dikirim = String(args[0] ?? '');
      if (salt && hash && verifikasiHash(dikirim, salt, hash)) {
        s.terbuka = true;
        s.gagal = 0;
        s.blokirSampai = 0;
        return ok({ terbuka: true });
      }
      s.gagal += 1;
      if (s.gagal >= MAKS_GAGAL_PIN) {
        s.gagal = 0;
        s.blokirSampai = Date.now() + TUNDA_BLOKIR_MS;
        return fail(
          `Terlalu banyak salah. Terkunci ${TUNDA_BLOKIR_MS / 1000} detik.`,
        );
      }
      return fail('PIN salah.');
    }
    if (channel.startsWith('lock:')) {
      return fail('Fitur PIN ini dinonaktifkan pada demo online.');
    }

    // Auto-update tidak relevan di demo web. Tangani sebelum gembok agar hook
    // renderer tidak menerima error "terkunci" saat layar PIN masih tampil.
    if (channel.startsWith('update:')) {
      return ok({
        jenis: 'tidak-didukung',
        versiSaatIni: '',
        alasan: 'Demo web tidak memakai pembaruan otomatis.',
      });
    }

    // Semua data selain daftar akun butuh login. PIN adalah satu-satunya
    // pembatas; ini demo, bukan sistem multi-pengguna yang aman.
    if (!s.terbuka && channel !== 'coa:list') {
      return fail('Aplikasi terkunci. Buka dengan PIN dulu.');
    }

    // Fitur khusus desktop.
    switch (channel) {
      case 'app:info-lokasi':
        return ok(lokasiData);
      case 'app:buka-folder':
        return ok({ opened: true, jenis: args[0], path: '(demo online)' });
      case 'backup:export':
      case 'backup:import':
      case 'backup:lengkap':
      case 'backup:restore-lengkap':
        return fail('Backup dan restore hanya tersedia di aplikasi desktop.');
      case 'backup:auto':
        // Wizard kunci periode meminta backup sebelum menutup tahun. Di demo
        // tidak ada file yang perlu dibuat; kembalikan path kosong agar alur
        // tetap berlanjut.
        return ok({ path: '(demo online)' });
      case 'backup:status':
        return ok({ path: '' });
      case 'file:save-buffer':
      case 'file:save-pdf':
      case 'file:open-export':
      case 'file:show-export':
        return fail('Penyimpanan file ditangani oleh browser pada demo online.');
      default:
        break;
    }

    const handler = handlers.get(channel);
    if (!handler) return fail('Perintah tidak dikenal.');
    const hasil = await handler(eventPalsu, ...args);
    return (hasil as Hasil) ?? fail('Tidak ada hasil dari server.');
  }

  function layaniStatis(req: IncomingMessage, res: ServerResponse): void {
    if (!htmlIndex) {
      res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        '<h1>Build renderer belum ada</h1><p>Jalankan <code>npm run build</code> lalu muat ulang.</p>',
      );
      return;
    }

    let pathname = '/';
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    } catch {
      res.writeHead(400).end('Bad request');
      return;
    }

    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, {
        'content-type': MIME['.html']!,
        'cache-control': 'no-cache',
      });
      res.end(htmlIndex);
      return;
    }

    const akar = resolve(opsi.rendererDir);
    const berkas = resolve(akar, `.${pathname}`);
    if (berkas !== akar && !berkas.startsWith(`${akar}${sep}`)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    if (existsSync(berkas)) {
      const isi = readFileSync(berkas);
      const ext = extname(berkas).toLowerCase();
      res.writeHead(200, {
        'content-type': MIME[ext] ?? 'application/octet-stream',
        'cache-control': /-[A-Za-z0-9_-]{8,}\./.test(basename(berkas))
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      });
      res.end(isi);
      return;
    }

    // Aplikasi ini satu halaman; rute lain jatuh ke index.
    res.writeHead(200, { 'content-type': MIME['.html']!, 'cache-control': 'no-cache' });
    res.end(htmlIndex);
  }

  async function tangani(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      if (req.method === 'GET' && req.url?.startsWith('/api/demo-info')) {
        tulisJson(res, 200, { pin: pinTampil });
        return;
      }
      if (req.method === 'GET' && req.url?.startsWith('/api/health')) {
        tulisJson(res, 200, { ok: true });
        return;
      }
      if (req.method === 'POST' && req.url?.startsWith('/api/invoke')) {
        const s = ambilSesi(req, res);
        let data: { channel?: unknown; args?: unknown };
        try {
          data = JSON.parse(await bacaBody(req)) as typeof data;
        } catch {
          tulisJson(res, 400, fail('Permintaan tidak valid.'));
          return;
        }
        const channel = typeof data.channel === 'string' ? data.channel : '';
        const args = Array.isArray(data.args) ? data.args : [];
        const hasil = await jalankan(channel, args, s);
        tulisJson(res, 200, hasil);
        return;
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        layaniStatis(req, res);
        return;
      }
      res.writeHead(405).end('Method Not Allowed');
    } catch (e) {
      logger.error('[demo] permintaan gagal:', e);
      if (!res.headersSent) tulisJson(res, 500, fail('Terjadi kesalahan di server demo.'));
      else res.end();
    }
  }

  const server = createServer((req, res) => {
    void tangani(req, res);
  });

  return {
    server,
    db,
    async tutup() {
      clearInterval(pembersih);
      await new Promise<void>((selesai) => {
        if (!server.listening) return selesai();
        server.close(() => selesai());
      });
      db.close();
    },
  };
}

/** Jalankan dari CLI: `npm run web`. */
const dijalankanLangsung =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (dijalankanLangsung) {
  const port = Number(process.env.PURA_WEB_PORT ?? 8787);
  const host = process.env.PURA_WEB_HOST ?? '0.0.0.0';
  const dbPath = resolve(process.env.PURA_WEB_DB ?? join('data', 'pura-demo.db'));
  const rendererDir = resolve(process.env.PURA_WEB_RENDERER ?? join('out', 'renderer'));
  const pin = process.env.PURA_DEMO_PIN ?? '123456';
  mkdirSync(dirname(dbPath), { recursive: true });

  const tampilkanPin = process.env.PURA_DEMO_SHOW_PIN !== 'false';
  const { server, tutup } = buatServerDemo({
    dbPath,
    rendererDir,
    pin,
    tampilkanPin,
    seedData: process.env.PURA_DEMO_SEED !== 'false',
  });

  server.listen(port, host, () => {
    console.log(
      `Demo web berjalan di http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`,
    );
    console.log(`Database: ${dbPath}`);
    console.log(`PIN demo: ${pin}${tampilkanPin ? '' : ' (tidak ditampilkan di UI)'}`);
  });

  const berhenti = (): void => {
    void tutup().finally(() => process.exit(0));
  };
  process.on('SIGINT', berhenti);
  process.on('SIGTERM', berhenti);
}
