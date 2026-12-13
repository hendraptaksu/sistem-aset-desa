# Panduan Lokasi Data & Paket Portable

**Versi aplikasi:** 2.3.0  
**Tanggal dokumen:** 2026-12-12  
**Untuk:** operator, akuntan pendamping, dan pengembang

Dokumen ini menjelaskan **lokasi persis** database dan backup untuk dua paket
Windows: **installer (NSIS)** dan **portable**. Lokasi yang sama juga
ditampilkan di aplikasi pada **Pengaturan → Lokasi Data & Backup**.

Aturan umum:

- Database selalu bernama **`pura.db`**.
- Backup otomatis/manual internal ada di folder **`backups`**.
- **Backup Lengkap** menghasilkan satu folder berisi `pura.db` dan
  `manifest.json`.
- Nama folder aplikasi mengikuti `productName` di `package.json`, yaitu
  **Keuangan Pura Dalem Puri**.

> **PIN bukan enkripsi.** PIN hanya mengunci aplikasi, bukan file `pura.db`.
> Siapa pun yang memegang file database atau backup dapat membacanya dengan
> alat SQLite biasa. Simpan laptop dan media backup di tempat aman, dan gunakan
> enkripsi disk bila tersedia.

> **Paket portable tidak lagi dirilis.** Mulai rilis setelah v2.3.0, hanya
> installer NSIS yang dibangun. Paket portable lama tetap bisa dibuka, tetapi
> tidak menerima pembaruan otomatis dan tidak lagi didukung. Ikuti bagian 3.1
> untuk memindahkan datanya ke versi installer.

---

## 1. Versi installer (NSIS)

Installer memasang aplikasi per pengguna (bukan per mesin). Database dan backup
berada di folder data aplikasi Windows (`userData`):

| Isi | Lokasi |
|---|---|
| Folder data | `%APPDATA%\Keuangan Pura Dalem Puri\data` |
| Database | `%APPDATA%\Keuangan Pura Dalem Puri\data\pura.db` |
| Backup | `%APPDATA%\Keuangan Pura Dalem Puri\data\backups` |

`%APPDATA%` biasanya `C:\Users\<nama pengguna>\AppData\Roaming`.

**Contoh konkret** untuk pengguna Windows bernama `Budi`:

- Folder data: `C:\Users\Budi\AppData\Roaming\Keuangan Pura Dalem Puri\data`
- Database: `C:\Users\Budi\AppData\Roaming\Keuangan Pura Dalem Puri\data\pura.db`
- Backup: `C:\Users\Budi\AppData\Roaming\Keuangan Pura Dalem Puri\data\backups`

Data installer **tidak** berada di folder `Program Files`. Menghapus/upgrade
aplikasi tidak menghapus folder `%APPDATA%` tersebut, tetapi tetap lakukan
backup rutin.

---

## 2. Paket portable lama (tidak lagi dirilis)

Build portable lama menetapkan environment `PORTABLE_EXECUTABLE_DIR` ke folder
tempat file `.exe` portable dijalankan. Aplikasi memakai folder itu sebagai
rumah data, sehingga seluruh data ikut pindah bila foldernya disalin:

| Isi | Lokasi |
|---|---|
| Folder data | `<folder exe>\data` |
| Database | `<folder exe>\data\pura.db` |
| Backup | `<folder exe>\backups` |

**Contoh konkret** bila file portable ada di `D:\Keuangan Pura Dalem Puri`:

- Folder data: `D:\Keuangan Pura Dalem Puri\data`
- Database: `D:\Keuangan Pura Dalem Puri\data\pura.db`
- Backup: `D:\Keuangan Pura Dalem Puri\backups`

Build portable lama memakai nama file seperti
`KeuanganPuraDalemPuri-2.3.0-portable.exe`.

### Hal penting tentang portable

- **Tidak ada pembaruan otomatis** untuk build portable lama, dan build ini
  tidak lagi dirilis. Pindahkan datanya ke versi installer (bagian 3.1); jangan
  menunggu file portable baru di halaman rilis.
- Taruh folder portable di lokasi yang **bisa ditulis**, misalnya
  `D:\Keuangan Pura Dalem Puri` atau flashdisk. Jangan di `Program Files`,
  folder Windows, atau folder jaringan yang read-only — aplikasi tidak akan bisa
  membuat `pura.db` atau backup.
- **Jangan menjalankan dua salinan portable dari folder berbeda.** Masing-masing
  folder memiliki `data\pura.db` sendiri, sehingga catatan akan terpisah dan
  membingungkan. Pilih satu folder induk dan pakai terus.
- Jangan menyalin hanya file `.exe`. Data ada di subfolder `data` dan `backups`.
- Aplikasi hanya mengizinkan satu instance berjalan. Bila portable dijalankan
  dua kali, instance kedua keluar dan jendela pertama difokuskan — tetapi
  kebiasaan menyimpan dua salinan di folder berbeda tetap harus dihindari.

---

## 3. Pindah laptop atau flashdisk

### 3.1 Portable lama → installer

1. Tutup aplikasi portable sampai benar-benar keluar.
2. Buat folder `%APPDATA%\Keuangan Pura Dalem Puri` bila belum ada.
3. Salin folder `data` (berisi `pura.db`) dan `backups` dari folder portable ke
   folder tersebut.
4. Pasang installer versi terbaru dan buka aplikasi.
5. Buka **Pengaturan → Lokasi Data & Backup**; mode harus **Installer** dan
   folder data menunjuk `%APPDATA%\Keuangan Pura Dalem Puri\data`.
6. Periksa beberapa jurnal dan **Neraca Saldo**. Setelah cocok, folder portable
   lama boleh dihapus.

Jangan menyalin folder saat aplikasi masih berjalan, karena database memakai
mode WAL (`pura.db-wal`/`pura.db-shm`). Menutup aplikasi lebih dulu membuat
seluruh transaksi tertulis ke `pura.db`.

Alternatif yang sama amannya: di portable lama buka **Dashboard → Backup
Lengkap**, simpan foldernya, lalu di installer baru gunakan **Pulihkan
Lengkap**.

### 3.2 Installer → laptop baru

1. Di laptop lama: **Dashboard → Backup Lengkap**, simpan foldernya ke
   flashdisk.
2. Di laptop baru: pasang aplikasi installer, buat PIN, lalu
   **Dashboard → Pulihkan Lengkap (disarankan)** dan pilih folder backup tadi.
3. Buka aplikasi dan periksa jurnal serta **Neraca Saldo**.

Bila terpaksa memakai **Backup file .db** (jalur lanjutan): simpan file `.db`,
lalu di laptop baru gunakan **Pulihkan file .db**. Jalur ini **hanya
memulihkan database**, tidak memvalidasi `manifest.json`, dan meminta
konfirmasi tambahan. **Backup Lengkap → Pulihkan Lengkap** tetap yang disarankan.

### 3.3 Installer → portable (atau sebaliknya)

- Dari installer ke portable: buat **Backup Lengkap**, jalankan portable sekali
  agar folder `data`/`backups` terbentuk, tutup aplikasi, lalu gunakan
  **Pulihkan Lengkap** dari dalam aplikasi portable.
- Dari portable ke installer: gunakan **Pulihkan Lengkap** di aplikasi installer.
- Bila memakai file `.db` (lanjutan), gunakan **Pulihkan file .db** dan baca
  peringatan konfirmasi tambahannya.
- Selalu backup dulu sebelum memindahkan file secara manual.

---

## 4. Backup yang benar

| Yang perlu disalin | Installer | Portable |
|---|---|---|
| Database | `%APPDATA%\Keuangan Pura Dalem Puri\data\pura.db` | `<folder exe>\data\pura.db` |
| Backup internal (opsional) | `%APPDATA%\Keuangan Pura Dalem Puri\data\backups` | `<folder exe>\backups` |

- Backup otomatis harian menyimpan maksimal 7 file `auto-YYYY-MM-DD.db` di folder
  `backups`. Ini **sengaja berupa satu file database** karena aplikasi tidak
  menyimpan file bukti terpisah; tidak ada folder lain yang perlu ikut disalin.
  Backup otomatis bukan pengganti Backup Lengkap.
- **Backup Lengkap** (disarankan) di Dashboard menghasilkan satu folder berisi
  `pura.db` dan `manifest.json`; gunakan **Pulihkan Lengkap** untuk
  memulihkannya. Manifest diperiksa sebelum database diganti.
- Backup manual lewat **Dashboard → Backup file .db (lanjutan)** memakai
  `VACUUM INTO`, aman dilakukan saat aplikasi terbuka. File ini hanya berisi
  database, tanpa manifest. **Pulihkan file .db** juga hanya memulihkan
  database, tidak memvalidasi manifest, dan meminta konfirmasi tambahan.
- Simpan backup dalam satu folder bertanggal, misalnya `backup-2026-10-23`.
- Jangan mengandalkan hanya folder `backups`: folder itu ada di laptop yang sama.
  Salin ke media lain (flashdisk/Drive).
- **Hanya backup dengan skema baseline v2 yang didukung.** Restore menolak file
  dari skema lama; tidak ada migrasi atau pre-upgrade. Bila aplikasi menolak
  database lama saat dibuka, jangan menimpa file lama: pulihkan backup v2 yang
  sehat. Untuk DB dev, `npm run db:reset-dev` memindahkan file lama lebih dulu.

---

## 5. Mode pengembangan (PURA_DB)

Hanya untuk pengembangan/pengujian. Bila environment `PURA_DB` diisi (mis.
`./data/pura-dev.db`), lokasi database mengikuti path tersebut dan menang atas
mode portable/installer. Pada mode ini:

- database ada di path `PURA_DB`;
- backup ada di folder `backups` di samping database.

Operator produksi tidak perlu mengubah `PURA_DB`.

---

## 6. Memastikan lokasi yang dipakai

1. Buka **Pengaturan → Lokasi Data & Backup**.
2. Baca **Mode**:
   - **Portable (build lama)** → data di folder exe, seperti tabel bagian 2.
   - **Installer** → data di `%APPDATA%\Keuangan Pura Dalem Puri`, seperti
     bagian 1.
   - **Pengembangan (PURA_DB)** → hanya untuk dev/test.
3. Tekan **Buka Folder** pada folder data atau backup untuk memeriksa isinya
   langsung di Windows Explorer.

Bila lokasi yang tampil tidak sesuai dugaan, **jangan memindahkan file secara
manual** sebelum membuat backup. Tanyakan pendamping/pengembang terlebih dahulu.
