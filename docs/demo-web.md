# Demo web (tanpa install)

Mode ini menjalankan **aplikasi yang sama** di browser tanpa Electron. Cocok
untuk memperkenalkan aplikasi dan mencoba transaksi/laporan. **Bukan** untuk
data keuangan nyata: semua pengunjung memakai satu database dan satu PIN.

## Yang perlu diketahui

- Database **persisten** (default `data/pura-demo.db`). Tidak ada reset otomatis
  dan tidak ada backup/restore dari UI.
- Jalankan **satu proses server** saja. SQLite di mode ini bukan untuk beberapa
  instance yang berbagi file database yang sama.
- Semua pengunjung berbagi database yang sama. Login PIN hanya membuka UI;
  bukan pemisahan data per pengguna.
- Login tetap memakai PIN. PIN awal dibuat otomatis saat database baru dibuat
  dan ditampilkan di spanduk demo (bisa disembunyikan, lihat bawah).
- Data contoh (240 jurnal contoh Jan–Jun 2026) hanya diisi saat tabel jurnal
  masih kosong. Database yang sudah berisi data tidak disentuh.
- Excel diunduh lewat browser. Tombol PDF membuka dialog print browser
  (pilih "Save as PDF").
- Backup/restore, buka folder, dan ganti PIN dinonaktifkan dengan pesan jelas.
- Sesi login disimpan per cookie selama 12 jam. Restart server membuat semua
  pengunjung harus login lagi (database tetap).
- Data boleh rusak: hentikan server, pindahkan/`hapus` file `pura-demo.db*`,
  lalu jalankan lagi. Database baru akan dibuat dan diisi data contoh.

## Menjalankan lokal

```bash
npm ci
npm run web:serve
```

Buka `http://localhost:8787`.

`web:serve` menjalankan `web:build` (Vite renderer saja, tanpa Electron) lalu
server demo. Kalau hanya mengubah kode server, cukup `npm run web`. Setelah
mengubah renderer, jalankan `npm run web:build` lalu restart server.

PIN bawaan: `123456` (bisa diganti lewat `PURA_DEMO_PIN`).

## Konfigurasi

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `PURA_WEB_PORT` | `8787` | Port HTTP. |
| `PURA_WEB_HOST` | `0.0.0.0` | Alamat bind. Pakai `127.0.0.1` bila di belakang reverse proxy. |
| `PURA_WEB_DB` | `data/pura-demo.db` | Path database. Gunakan volume persisten di server. |
| `PURA_WEB_RENDERER` | `out/renderer` | Hasil build renderer. |
| `PURA_DEMO_PIN` | `123456` | PIN bersama, tepat 6 digit. |
| `PURA_DEMO_SHOW_PIN` | `true` | `false` menyembunyikan PIN dari spanduk/`/api/demo-info`. |
| `PURA_DEMO_SEED` | `true` | `false` melewati pengisian data contoh. |

Contoh:

```bash
PURA_WEB_DB=/var/lib/pura-demo/pura-demo.db \
PURA_DEMO_PIN=246810 \
PURA_WEB_HOST=127.0.0.1 \
PURA_WEB_PORT=8787 \
npm run web
```

Catatan: `npm run web` memakai `tsx` (devDependency). Di server, jalankan
`npm ci` (bukan `npm ci --omit=dev`) atau pasang `tsx` secara global.

## Deploy singkat di VPS (systemd + Caddy)

1. Salin repo, lalu `npm ci && npm run web:build`.
2. Buat user dan folder data:

   ```bash
   sudo useradd --system --home /opt/pura-demo pura-demo
   sudo mkdir -p /var/lib/pura-demo
   sudo chown -R pura-demo:pura-demo /var/lib/pura-demo /opt/pura-demo
   ```

3. `/etc/systemd/system/pura-demo.service`:

   ```ini
   [Unit]
   Description=Demo web Keuangan Pura Dalem Puri
   After=network.target

   [Service]
   Type=simple
   User=pura-demo
   WorkingDirectory=/opt/pura-demo
   Environment=NODE_ENV=production
   Environment=PURA_WEB_HOST=127.0.0.1
   Environment=PURA_WEB_PORT=8787
   Environment=PURA_WEB_DB=/var/lib/pura-demo/pura-demo.db
   Environment=PURA_DEMO_PIN=123456
   ExecStart=/usr/bin/npm run web
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

4. `sudo systemctl enable --now pura-demo`
5. Caddy (`/etc/caddy/Caddyfile`):

   ```
   demo.contoh.id {
       reverse_proxy 127.0.0.1:8787
   }
   ```

   HTTPS otomatis oleh Caddy. Jangan buka port 8787 langsung ke internet.

6. Perbarui aplikasi: hentikan service, `git pull`, `npm ci`, `npm run web:build`,
   lalu start lagi. Database di `/var/lib/pura-demo` tidak ikut berubah.

## Salinan database manual

Karena tidak ada tombol backup di demo, buat salinan dari server (idealnya
saat service berhenti, atau gunakan `sqlite3`):

```bash
sqlite3 /var/lib/pura-demo/pura-demo.db ".backup '/var/lib/pura-demo/salinan-$(date +%F).db'"
```

## Keamanan

PIN 6 digit dan cookie bukan pengamanan multi-pengguna. Siapa pun yang tahu PIN
dapat mengubah data yang sama. Jangan gunakan mode ini untuk data asli pura.
Untuk produksi tetap gunakan aplikasi Electron offline.
