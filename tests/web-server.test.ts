// Mode demo web: login PIN per cookie di atas SATU database bersama.
//
// Test ini menjalankan server HTTP sungguhan pada port acak dan memanggil
// /api/invoke seperti renderer. Yang dijaga:
// - pengunjung baru selalu mulai terkunci walau pengunjung lain sudah login;
// - PIN demo yang di-seed bisa membuka aplikasi;
// - database tetap ada setelah server dihentikan lalu dijalankan lagi;
// - fitur desktop (backup/restore) ditolak dengan pesan yang jelas.

import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { buatServerDemo, type ServerDemo } from '../src/web/server.js';

const PIN = '123456';

type Sesi = {
  demo: ServerDemo;
  base: string;
  dir: string;
};

const bersihkan: Array<() => Promise<void>> = [];

async function mulai(opsi?: { dbPath?: string; seedData?: boolean }): Promise<Sesi> {
  const dir = await mkdtemp(join(tmpdir(), 'pura-web-'));
  const rendererDir = join(dir, 'renderer');
  await mkdir(rendererDir, { recursive: true });
  await writeFile(
    join(rendererDir, 'index.html'),
    '<!doctype html><html><body><div id="root"></div></body></html>',
    'utf8',
  );

  const demo = buatServerDemo({
    dbPath: opsi?.dbPath ?? join(dir, 'pura.db'),
    rendererDir,
    pin: PIN,
    seedData: opsi?.seedData ?? false,
    logger: { info() {}, warn() {}, error() {} },
  });
  await new Promise<void>((selesai) => demo.server.listen(0, '127.0.0.1', selesai));
  const port = (demo.server.address() as AddressInfo).port;
  const sesi: Sesi = { demo, base: `http://127.0.0.1:${port}`, dir };
  bersihkan.push(async () => {
    await demo.tutup();
    await rm(dir, { recursive: true, force: true });
  });
  return sesi;
}

type Res = { ok: true; data: unknown } | { ok: false; error: string };

async function invoke(
  base: string,
  cookie: string | null,
  channel: string,
  args: unknown[] = [],
): Promise<{ res: Res; cookie: string | null }> {
  const r = await fetch(`${base}/api/invoke`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify({ channel, args }),
  });
  const setCookie = r.headers.get('set-cookie');
  const baru = setCookie?.split(';')[0] ?? cookie;
  return { res: (await r.json()) as Res, cookie: baru };
}

afterEach(async () => {
  while (bersihkan.length) await bersihkan.pop()!();
});

describe('demo web — login PIN', () => {
  it('memulai terkunci, menolak channel data, lalu terbuka dengan PIN benar', async () => {
    const { base } = await mulai();

    const awal = await invoke(base, null, 'lock:status');
    expect(awal.res.ok).toBe(true);
    expect(awal.res.ok && (awal.res.data as { terbuka: boolean }).terbuka).toBe(false);
    expect(awal.cookie).toContain('pura_demo_sid=');

    const terkunci = await invoke(base, awal.cookie, 'dashboard:get', ['2026-12-12']);
    expect(terkunci.res).toEqual({
      ok: false,
      error: 'Aplikasi terkunci. Buka dengan PIN dulu.',
    });

    const salah = await invoke(base, awal.cookie, 'lock:unlock', ['000000']);
    expect(salah.res.ok).toBe(false);

    const benar = await invoke(base, awal.cookie, 'lock:unlock', [PIN]);
    expect(benar.res.ok).toBe(true);

    const dashboard = await invoke(base, awal.cookie, 'dashboard:get', ['2026-12-12']);
    expect(dashboard.res.ok).toBe(true);
  });

  it('sesi baru tetap terkunci walau sesi lain sudah login (database bersama)', async () => {
    const { base } = await mulai({ seedData: true });

    const a = await invoke(base, null, 'lock:status');
    const buka = await invoke(base, a.cookie, 'lock:unlock', [PIN]);
    expect(buka.res.ok).toBe(true);

    const b = await invoke(base, null, 'lock:status');
    expect(b.res.ok && (b.res.data as { terbuka: boolean }).terbuka).toBe(false);
    const bData = await invoke(base, b.cookie, 'dashboard:get', ['2026-12-12']);
    expect(bData.res.ok).toBe(false);

    const bukaB = await invoke(base, b.cookie, 'lock:unlock', [PIN]);
    expect(bukaB.res.ok).toBe(true);
    const bSetelah = await invoke(base, b.cookie, 'dashboard:get', ['2026-12-12']);
    expect(bSetelah.res.ok).toBe(true);
  });

  it('menonaktifkan ganti PIN dan backup/restore desktop', async () => {
    const { base } = await mulai();

    // Auto-update dijawab tanpa perlu login dan tanpa menyentuh DB.
    const update = await invoke(base, null, 'update:status');
    expect(update.res.ok).toBe(true);

    const sesi = await invoke(base, null, 'lock:unlock', [PIN]);
    expect(sesi.res.ok).toBe(true);

    for (const channel of ['lock:change', 'lock:reset-code', 'backup:export', 'backup:import']) {
      const { res } = await invoke(base, sesi.cookie, channel, ['lama', 'baru']);
      expect(res.ok).toBe(false);
    }
    const lokasi = await invoke(base, sesi.cookie, 'app:info-lokasi');
    expect(lokasi.res.ok).toBe(true);
    expect(lokasi.res.ok && (lokasi.res.data as { dataDir: string }).dataDir).toBe(
      '(demo online)',
    );
  });
});

describe('demo web — server & persistensi', () => {
  it('menyajikan index dengan spanduk demo dan PIN', async () => {
    const { base } = await mulai();

    const r = await fetch(`${base}/`);
    const teks = await r.text();
    expect(r.status).toBe(200);
    expect(teks).toContain('Demo online');
    expect(teks).toContain(PIN);
  });

  it('memakai database yang sama setelah server dijalankan ulang', async () => {
    const pertama = await mulai();
    const dbPath = join(pertama.dir, 'pura.db');
    const sesi = await invoke(pertama.base, null, 'lock:unlock', [PIN]);
    expect(sesi.res.ok).toBe(true);

    const tulis = await invoke(pertama.base, sesi.cookie, 'jurnal:posting', [
      {
        header: {
          id: 'demo-web-persisten',
          tanggal: '2026-12-01',
          keterangan: 'Uji persistensi demo web',
          no_bukti: 'DEMO-WEB-PERSISTEN',
          jenis: 'UMUM',
        },
        baris: [
          { akun_kode: '1001', debit: 100_000, kredit: 0 },
          { akun_kode: '4001', debit: 0, kredit: 100_000 },
        ],
      },
      { konfirmasiTanpaSaldoAwal: true },
    ]);
    expect(tulis.res.ok, JSON.stringify(tulis.res)).toBe(true);

    await pertama.demo.tutup();
    // Server pertama sudah ditutup manual; jangan tutup dua kali di afterEach.
    // Direktori pertama tetap dipakai database kedua, jadi dibersihkan terakhir.
    bersihkan.pop();
    bersihkan.push(async () => {
      await rm(pertama.dir, { recursive: true, force: true });
    });

    const kedua = await mulai({ dbPath });
    const buka = await invoke(kedua.base, null, 'lock:unlock', [PIN]);
    expect(buka.res.ok).toBe(true);
    const cari = await invoke(kedua.base, buka.cookie, 'jurnal:cari', [
      { cari: 'Uji persistensi demo web' },
    ]);
    expect(cari.res.ok).toBe(true);
    expect(
      cari.res.ok &&
        (cari.res.data as { rows: Array<{ no_bukti: string }> }).rows.some(
          (j) => j.no_bukti === 'DEMO-WEB-PERSISTEN',
        ),
    ).toBe(true);
  });
});
