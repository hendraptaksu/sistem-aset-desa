# Changelog

Semua perubahan penting pada proyek ini dicatat di file ini. Format mengikuti
[Keep a Changelog](https://keepachangelog.com/id/1.1.0/). Versi aplikasi saat
ini **2.3.0**, dirilis 2026-12-12.

## [Unreleased]

### Dihapus

- **Paket portable Windows** tidak lagi dibangun dan tidak lagi diunggah ke
  rilis. Rilis kini hanya berisi installer NSIS, `latest.yml`, dan blockmap,
  sehingga lokasi data dan alur pembaruan otomatis tunggal. Build portable lama
  tetap bisa dibuka tetapi tidak didukung; panduan migrasi ke installer ada di
  `docs/panduan-portable.md`.

## [2.3.0] — 2026-12-12

Rilis ini menambahkan **pembaruan otomatis di aplikasi** untuk versi installer
dan **demo web tanpa install**. Tidak ada perubahan skema database
(`SCHEMA_VERSION` tetap `2`) maupun perubahan aturan posting jurnal.

### Ditambahkan

- **Pembaruan otomatis di aplikasi** (`electron-updater` + GitHub Releases):
  banner **“Versi x.y.z tersedia”** dengan tombol **Unduh update** dan
  **Pasang & mulai ulang**, progres unduhan, serta kartu **Pembaruan Aplikasi**
  di Pengaturan. Unduhan tidak pernah otomatis; sebelum installer berjalan main
  membuat backup harian dan `wal_checkpoint` (best-effort), lalu installer
  hanya mengganti file program sehingga `pura.db` tidak berubah. Build
  **portable** dan mode dev tidak didukung dan menampilkan alasannya.
- **Demo web tanpa install** (`npm run web:serve`): menjalankan renderer yang
  sama di browser dengan server HTTP yang memetakan `window.api.invoke` ke IPC
  main, satu database SQLite bersama yang persisten, login PIN per cookie, dan
  data contoh yang hanya diisi saat database masih kosong. Excel diunduh lewat
  browser, PDF lewat dialog print. Backup/restore, buka folder, ganti PIN, dan
  auto-update dinonaktifkan. **Bukan untuk data keuangan nyata**; panduan ada
  di `docs/demo-web.md`.
- **CI rilis** kini mengunggah `latest.yml` dan `*.blockmap`; nama artefak
  Windows dibuat tanpa spasi agar cocok dengan GitHub Assets.

### Diubah

- Release flow: rilis baru hanya perlu dipublikasikan (bukan draft/prerelease)
  agar aplikasi lama mendeteksinya. Dokumentasi teknis ada di
  `docs/rilis.md` §4 dan panduan pengguna §4.

### Verifikasi akhir

- `npm run typecheck` lulus.
- `npm test`: **114 file / 1.659 test lulus**.
- `npm run build` lulus.
- Dry-run packaging Windows menghasilkan `latest.yml`, `app-update.yml`, dan
  `electron-updater` di `app.asar`.
- Platform: diuji di **macOS**; build installer Windows dijalankan di CI.

## [2.2.0] — 2026-12-12

Rilis ini menutup temuan audit **Pinjaman LPD** (T-PJ09, T-PJ11–T-PJ17) dan
**Piutang/Kas Belum Disetor** (T-PT01–T-PT07): kontrol Saldo Awal `2050`,
koreksi data pinjaman BERJALAN, kunci periode subledger, serta konsistensi
status/laporan. Tidak ada perubahan skema database (`SCHEMA_VERSION` tetap
`2`) maupun perubahan alur posting jurnal.

### Ditambahkan

- **Koreksi Saldo Awal 2050 saat hapus pinjaman BERJALAN** (T-PJ09): modal
  hapus menampilkan `sisa pokok awal`, Saldo Awal `2050`, dan saldo GL `2050`
  saat ini, meminta konfirmasi + alasan, dan menyimpan snapshot lengkap pada
  audit `PINJAMAN-HAPUS`. Pemeriksaan integritas memberi temuan non-blok bila
  kelebihan `2050` belum dikoreksi, sehingga aplikasi tidak lagi melaporkan
  “semua cocok” secara menyesatkan.
- **Koreksi header pinjaman BERJALAN setelah ada pembayaran** (T-PJ11): modal
  baru untuk mengubah `sisa_pokok_awal` (dan kreditur/catatan) dengan pratinjau
  jadwal, alasan wajib, serta guard agar total pokok jadwal dan outstanding
  tetap konsisten. Baris yang sudah dibayar (termasuk batal) tidak diubah.
- **Koreksi jadwal sisa setelah pembayaran** (T-PJ08): baris jadwal yang belum
  tersentuh dapat dibagi ulang tanpa mengubah outstanding maupun jurnal.
- **Sisa piutang `1050` di Terima Uang** (T-PT06): form pelunasan menampilkan
  saldo `1050` berjalan, dan pemeriksaan integritas menandai saldo negatif
  beserta arah koreksinya.

### Diubah

- **Status Lunas/Aktif mengikuti seluruh angsuran** (T-PJ12): pinjaman baru
  disebut **Lunas** bila pokok dan bunga sudah selesai; bila pokok lunas tetapi
  bunga belum, ditampilkan label khusus. Dashboard, daftar, ringkasan, dan
  peringatan jatuh tempo memakai definisi yang sama sehingga tidak lagi
  menampilkan “sisa Rp 0” untuk tunggakan bunga.
- **Kartu Utang mengikuti tanggal pencairan** (T-PJ13): periode sebelum
  pencairan menampilkan saldo awal/akhir nol, dan bulan pencairan menampilkan
  komponen **Pencairan** (saldo awal 0 + mutasi), baik di layar maupun PDF.
- **Kunci periode mencakup subledger pinjaman** (T-PJ15): bayar, koreksi,
  koreksi jadwal, koreksi header, hapus, dan pembatalan pinjaman ditolak pada
  periode tertutup; override hanya dengan konfirmasi eksplisit dan tercatat di
  audit.
- **Klasifikasi arus kas `1050` menjadi Operasi** (T-PT02): pelunasan/setoran
  piutang tidak lagi masuk kelompok Investasi; total kas dan saldo akhir tidak
  berubah.
- **Toast dipindah ke sudut kanan atas** dengan jarak judul–isi yang lebih
  jelas, dan filter daftar pinjaman tidak lagi berpindah baris.

### Diperbaiki

- **Akun bunga `5050` ditolak** (T-PJ14): `5050` adalah akun denda, sehingga
  tidak bisa dipakai sebagai akun bunga pinjaman; data lama yang memakainya
  dideteksi dan diarahkan ke koreksi header.
- **Hardening API pustaka pinjaman** (T-PJ16): validasi argumen dan tanggal,
  audit konsistensi total jadwal vs outstanding, serta pesan error yang
  menyebut tindakan perbaikan.
- **Hitungan dan pesan kecil** (T-PJ17): jumlah pembayaran hanya menghitung
  pembayaran aktif, pesan koreksi diperjelas, dan dokumentasi diselaraskan.
- **Guard saldo `1050` minus** (T-PT01) dengan peringatan + konfirmasi, dan
  **guard tanggal setelah jurnal** (T-PT04) agar koreksi/backdate tidak
  menghasilkan saldo negatif tanpa penjelasan.
- **Validasi bentuk jurnal `PIUTANG` di backend** (T-PT05) dan **audit alasan
  jurnal manual `1050`** (T-PT07), sehingga jurnal manual tidak bisa memakai
  bentuk yang menyimpang dari alur terpandu.
- **Input nominal**: titik ribuan tetap terjaga saat digit dihapus dan desimal
  nol tidak lagi ditampilkan.

### Verifikasi akhir

- `npm run typecheck` lulus.
- `npm test` lulus (seluruh suite, termasuk test audit pinjaman/piutang baru).
- `npm run build` lulus.
- Platform: diuji di **macOS**; **Windows tidak diuji** pada sesi ini.

## [2.1.0] — 2026-12-10

Rilis ini menambah **Catat Piutang**, menata ulang layar **Pinjaman LPD**
(sub-tab + wizard/modal), memperluas **Dashboard**, dan mengganti feedback
simpan/ekspor dengan **toast**. Tidak ada perubahan skema database
(`SCHEMA_VERSION` tetap) maupun aturan posting jurnal.

### Ditambahkan

- **Catat Piutang dan pelunasan** (D 1050 / K akun pendapatan, default 4050):
  form baru di tab Transaksi dan pintasan di Dashboard, serta sumber **Terima
  Uang** `1050` untuk pelunasan piutang tanpa mengakui pendapatan lagi.
  Jenis `PIUTANG` kini masuk jalur transaksi terpandu.
- **Pinjaman LPD — sub-tab Ringkasan / Daftar / Laporan** (UI-PJ05–PJ07):
  ringkasan KPI dan jatuh tempo terdekat dengan aksi cepat bayar; daftar
  pinjaman dengan filter status/kreditur dan drill-down detail; laporan Kartu
  Utang/Mutasi + jadwal vs realisasi dengan cetak PDF.
- **Wizard modal Catat Pinjaman Baru** tiga langkah (data pinjaman → jadwal →
  periksa) menggantikan form permanen di halaman utama (UI-PJ02).
- **Modal bayar angsuran** dengan isian terisi otomatis, pembatasan tanggal
  sampai hari ini, dan pratinjau sisa pokok (UI-PJ03, T-PJ05).
- **Detail pinjaman drill-down** berisi riwayat bayar, jurnal, dan aksi
  koreksi/pembatalan, menggantikan baris tabel yang memanjang (UI-PJ07).
- **Rekonsiliasi sebagai modal baca-saja** yang dimuat saat dibuka (lazy load),
  bukan ikut dimuat setiap tab dibuka (UI-PJ04).
- **Hapus aman pinjaman berjalan yang belum tersentuh** (T-PJ01): hanya bila
  belum ada pembayaran/jurnal, dengan alasan wajib dan audit `PINJAMAN-HAPUS`
  berisi snapshot lengkap. Pinjaman yang sudah punya jurnal tetap dibatalkan
  lewat reversal tertaut.
- **Dashboard pinjaman** (T-PJ06): kartu outstanding pinjaman dan peringatan
  angsuran yang jatuh tempo terlewat.
- **Toast feedback** (auto-dismiss, bisa ditutup, timer berhenti saat kursor/
  fokus berada di dalamnya) untuk konfirmasi simpan dan ekspor di seluruh tab,
  termasuk tombol **Buka file** / **Tampilkan di folder**.
- **Cetak Kartu Utang dan Rekonsiliasi** ke PDF langsung dari layar pinjaman
  (T-PJ02), serta contoh laporan klien di `sampel-laporan/`.

### Diubah

- **PinjamanTab dipecah per seksi** (UI-PJ01): dari ±3.000 baris menjadi
  komponen `RingkasanPinjaman`, `DaftarPinjaman`, `DetailPinjaman`,
  `LaporanPinjaman`, modal-modal, dan hook `usePinjamanTab`. Daftar,
  rekonsiliasi, dan mutasi tidak lagi dimuat bersamaan.
- **Pemuatan data sesuai permintaan**: sub-tab dan modal hanya memuat data yang
  dibutuhkan, sehingga layar pinjaman lebih ringan saat dibuka.
- **Dokumentasi** pengguna, pemeriksaan, prinsip akuntansi, skema, dan panduan
  portable diperbarui mengikuti alur baru.

### Diperbaiki

- **Ruang cincin fokus di badan modal** (UI-19): ring fokus 2px + offset 2px
  tidak lagi terpotong di tepi kiri/kanan, termasuk pada input tanggal di kolom
  paling tepi.
- **Baris pinjaman dibatalkan** kini benar-benar direduksi opacity (ternary
  mati pada T-PJ03).
- **Typo caption** "sisa pokok sisa pokok" pada Kartu Utang (T-PJ04).
- **Label "Pokok awal"** untuk pinjaman mode BERJALAN diganti agar tidak
  menyesatkan (T-PJ05).

### Verifikasi akhir

- `npm run typecheck` lulus.
- `npm test` lulus (seluruh suite).
- `npm run build` lulus.
- `node --test e2e/pinjaman.test.mjs` lulus.
- Platform: diuji di **macOS**; **Windows tidak diuji** pada sesi ini.

## [2.0.0] — 2026-11-19

### Ditambahkan

- **Buka hasil ekspor langsung dari aplikasi**: setelah Excel/PDF tersimpan,
  kotak info kini menampilkan tombol **Buka file** (`shell.openPath`) dan
  **Tampilkan di folder** (`shell.showItemInFolder`). Keduanya lintas platform
  (Finder/Explorer/file manager Linux). Demi keamanan, main hanya membuka path
  yang berasal dari `file:save-buffer`/`file:save-pdf` pada sesi yang sama;
  path lain dari renderer ditolak.

- **Alur koreksi saldo awal** (T1.6–T1.8): reversal jurnal `SALDO_AWAL` lama +
  jurnal penyesuaian `UMUM` bertanggal sama + audit `KOREKSI-SALDO-AWAL` dalam
  satu transaksi atomik. Tersedia tombol **Koreksi Saldo Awal** di wizard dengan
  prefill saldo saat ini, pratinjau selisih, dan kewajiban alasan ≥5 karakter.
  Jurnal lama tidak diedit/dihapus; koreksi berulang membalik penyesuaian
  terakhir, bukan saldo awal asli.
- **Capability flags koreksi jurnal** (T2.1–T2.3): helper backend
  `kemampuanKoreksiJurnal` dan field `bisa_dibalik`/`bisa_dikoreksi`/
  `alasan_tidak_bisa` pada DTO jurnal. UI memakai flag ini (bukan tebakan jenis
  atau akun) sehingga tidak ada tombol yang selalu gagal; alasan ketidakbisaan
  ditampilkan untuk panjar, pinjaman, saldo awal, reversal, dan jurnal yang
  sudah dikoreksi.
- **Perlindungan akun sistem** (T2.4): `2060` (utang usaha), `5063` (bunga
  pinjaman), dan `5050` (denda) tidak bisa dinonaktifkan; reaktivasi tetap
  diizinkan. Matriks test alur × akun sistem nonaktif (T2.5) memastikan
  penolakan berupa error validasi yang jelas tanpa data setengah jadi.
- **Verifikasi isi backup** (T3.1): sebelum mengganti backup lama,
  `VACUUM INTO` hasilnya dibuka readonly dan diperiksa `integrity_check`,
  `foreign_key_check`, `user_version`, dan keberadaan seluruh tabel wajib.
  Backup korup tidak pernah menggantikan backup sehat.
- **Retensi backup internal** (T3.2): batas `auto-*` (7), `pre-restore-*` (5),
  dan `pura-<tahun>` (10). Pruning hanya setelah backup baru terverifikasi dan
  tidak pernah menghapus backup yang sedang dipakai rollback.
- **Self-check definisi index/trigger** (T3.6): index/trigger kanonik dibuat
  ulang dengan `DROP ... IF EXISTS` + `CREATE`, lalu dibandingkan dengan
  definisi acuan. Objek hilang/berbeda dipulihkan; yang tidak bisa dipulihkan
  membuat DB ditolak dengan pesan jelas.
- **Benchmark laporan + batas daftar jurnal** (T3.7): script
  `npm run benchmark` (10.000 jurnal / 50.000 baris) dan pagination default
  `jurnal:list` (limit 500, maksimum 1.000) dengan test query plan.
- **Runbook pemulihan** (T3.9): README dan panduan pengguna memuat tiga alur
  bernomor untuk saldo awal salah, backup/restore, dan DB ditolak; pemeriksa
  mendapat checklist pemulihan.
- **Lockout PIN persisten** (T2.8): hitungan gagal dan waktu blokir disimpan di
  tabel `pengaturan`, sehingga menutup/membuka aplikasi tidak mereset blokir.
- **Regresi P0** (T1.9): test permanen untuk empat reproduksi baseline, termasuk
  persistensi koreksi/reversal setelah DB ditutup dan dibuka ulang.

### Diubah

- **Pratinjau dan pesan UI aksi berisiko** (T3.8): konfirmasi backup/restore/
  saldo awal menjelaskan “Yang berubah”/“Yang tetap”, tombol nonaktif punya
  alasan terlihat, modal memakai fokus aman (Batal), Escape menutup, dan error
  diumumkan lewat `aria-live`.
- **Template Jurnal Umum** (T3.4): template mati `serah-panjar` (akun kontrol
  1040) diganti `bayar-utang-usaha` (D 2060 / K 1001). Semua template yang
  ditampilkan kini bisa diposting.
- **Normalisasi awal tahun buku** (T2.6): DB legacy yang menyimpan nilai selain
  Januari dibaca sebagai Januari (`AWAL_TAHUN_BUKU_DIDUKUNG = 1`) agar
  dashboard dan laporan memakai periode yang sama; input mentah yang tidak
  didukung ditolak saat disimpan.
- **Refresh kunci setelah restore** (T2.7): renderer langsung memuat ulang
  status kunci dan menampilkan pesan restore di layar kunci, tanpa memanggil
  API dashboard saat aplikasi masih terkunci.
- **Keputusan backup terenkripsi** (T3.3): rilis ini memilih dokumentasi +
  imbauan disk/volume terenkripsi, bukan SQLCipher/arsip terenkripsi. PIN
  ditegaskan sebagai kunci akses aplikasi, bukan enkripsi isi file. Opsi
  enkripsi penuh dicatat sebagai kandidat tiket terpisah.
- **Keputusan audit actor & hash chain** (T3.5): trigger append-only
  dipertahankan tanpa perubahan skema; risiko edit file DB langsung
  didokumentasikan. Opsi `actor` + `prev_hash`/`hash` skema v2 dicatat sebagai
  kandidat tiket terpisah.

### Diperbaiki

- **Pratinjau cetak — footer menumpuk baris terakhir**: paginator kini
  memperkirakan tinggi tiap baris (membungkus teks per kolom) dan memakai
  bobot baris, bukan sekadar jumlah baris. Kapasitas aman turun menjadi 27
  baris portrait / 17 landscape (satuan baris satu-lapis), sehingga garis
  footer tidak lagi menimpa baris tabel dan tidak ada baris yang hilang.

- **P0 data safety — backup ke DB aktif** (T1.1): backup ke path DB aktif
  (termasuk symlink/hardlink dan sidecar `-wal`/`-shm`) ditolak sebelum
  `VACUUM INTO`; data jurnal baru tidak lagi hilang setelah DB dibuka ulang.
- **P0 data safety — semua kanal simpan** (T1.2): guard path yang sama dipasang
  pada `file:save-buffer`, `file:save-pdf`, dan `backup:export`, sehingga file
  DB aktif tidak bisa tertimpa isi xlsx/pdf.
- **P0 data safety — DB v1 tidak lengkap** (T1.3–T1.4): DB v1 tanpa tabel atau
  kolom wajib ditolak **sebelum** WAL/DDL dengan pesan Indonesia yang menyebut
  objek hilang dan instruksi memulihkan dari backup. Tidak ada tabel/kolom yang
  dibuat ulang atau `ALTER TABLE` otomatis.
- **P0 data safety — reversal saldo awal** (T1.5): reversal generik
  `SALDO_AWAL` diblokir tanpa menulis jurnal/audit; pesan
  `PESAN_SALDO_AWAL_SUDAH_ADA` mengarah ke alur koreksi saldo awal, bukan
  jurnal biasa.
- **DevTools di build produksi** (T2.9): `devTools: false`, menu produksi tanpa
  Toggle Developer Tools, dan shortcut F12/Ctrl+Shift+I/Ctrl+Alt+I diblokir.
  Mode development tetap bisa membuka DevTools.
- **Kebersihan bahasa UI (audit UI lanjutan)**: istilah internal tidak lagi
  tampil ke operator — nama file backup (`pura.db`/`manifest.json`), "database",
  "foreign key", UUID jurnal/panjar, enum mentah (`OPEN`, `LUNAS`,
  `DIBATALKAN`), kode temuan audit, dan format `YYYY-MM-DD` diganti kalimat
  Indonesia yang bisa ditindaklanjuti. Istilah diseragamkan: **terkunci**
  (bukan "ditutup"), **kunci otomatis**, **awalan nomor bukti**, **Daftar
  Akun**, **Ekspor Excel**, serta status **Dibayar sebagian/Lunas**.
- **Perlindungan isian & alur (audit UI lanjutan)**: kunci periode memakai
  tahun dari pratinjau (respons basi diabaikan) dan mewajibkan backup baru saat
  kunci ulang; kode darurat tidak bisa tertutup tanpa konfirmasi; ganti jenis
  transaksi, ganti target panjar, koreksi pertanggungjawaban, edit akun, dan
  form bayar pinjaman meminta konfirmasi sebelum menimpa isian. Pengaturan
  pembukuan: gagal simpan tidak lagi mengunci form, dan pengosongan tanggal
  mulai memakai konfirmasi khusus. Pinjaman LPD ikut memakai guard saldo awal.
- **Perbaikan data tampilan (audit UI lanjutan)**: sisa utang usaha dan saran
  nomor bukti dimuat ulang setelah simpan; error daftar jurnal dibersihkan
  saat muat sukses; kegagalan badge Neraca Saldo tidak mengosongkan Neraca;
  spinner berhenti saat tanggal laporan dikosongkan; total kredit pada detail
  jurnal dihitung dari baris, bukan menyalin total debit.
- **Aksesibilitas (audit UI lanjutan)**: header modal tetap terlihat saat isi
  digulir, fokus pindah ke ringkasan error saat simpan gagal, hitung mundur
  blokir PIN tidak diumumkan tiap detik, badge "Memperbarui…" menjadi live
  region di luar judul, filter status panjar berlabel, tombol aksi baris punya
  nama aksesibel, dan header tabel memakai `scope="col"`. Baris tabel laporan
  tidak lagi memakai `role="button"`: drill-down dilakukan tombol berlabel di
  kolom terakhir, sehingga semantik baris/kolom tetap utuh untuk pembaca layar.

### Verifikasi akhir (T4.1–T4.2)

- `npm run typecheck` lulus.
- `npm test`: **91 file / 1.201 test lulus, 0 gagal** (baseline audit 85 file /
  1.078 test; tidak ada test yang hilang).
- `npm run smoke`: **2/2** lulus; `npm run audit:ui`: **3/3** ukuran lulus.
- `npm run benchmark` (10.000 jurnal / 50.000 baris): seluruh laporan
  **<120 ms** pada laptop referensi.
- Platform: diuji di **macOS**; **Windows tidak diuji** pada sesi audit ini.
