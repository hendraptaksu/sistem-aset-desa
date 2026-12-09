# Tiket Penataan UI/IA Pinjaman LPD — Desember 2026

Lanjutan dari audit fitur Pinjaman LPD (`docs/tiket-pinjaman-2026-12.md`, seri
`T-PJ`) dan audit UI global (`docs/tiket-audit-ui-2026-11.md`, seri `UI-A`).
Audit sebelumnya memastikan **kebenaran akuntansi**; seri ini menata **informasi
dan alur layar** agar tidak semua concern dipaksa dalam satu halaman.

Masalah utama: `src/renderer/components/PinjamanTab.tsx` berukuran ±3.085 baris
dan memuat empat concern sekaligus dalam satu halaman:

1. **Catat pinjaman baru** (jarang) — menempati posisi paling atas.
2. **Daftar + detail + form bayar** (paling sering) — bercampur dan memanjang.
3. **Rekonsiliasi** (audit, sangat jarang).
4. **Kartu utang + jadwal vs realisasi + cetak** (akhir bulan).

Selain itu, daftar, rekonsiliasi, dan mutasi dimuat bersamaan saat tab dibuka
(`PinjamanTab.tsx` ~L597–705), sehingga layar berat sebelum pengguna meminta.

Seri tiket: **UI-PJ** (UI Pinjaman). Jangan tertukar dengan `UI-A` (audit UI
global) atau `T-PJ` (audit akuntansi/pelaporan pinjaman).

## Tujuan

- Tugas paling sering mendapat jalur terpendek: **bayar angsuran** dan
  **lihat sisa/jatuh tempo**.
- Concern dipisah: operasional harian, administrasi pinjaman, laporan, dan
  pemeriksaan audit tidak lagi berada di satu layar panjang.
- Form panjang keluar dari halaman utama: pencairan baru dan pembayaran
  memakai modal; detail pinjaman memakai drill-down.
- Tidak mengubah logika akuntansi, skema DB, IPC, atau perhitungan jurnal.

## Non-goals

- Tidak menambah menu baru di sidebar. Sidebar tetap 13 item; "Pinjaman LPD"
  tetap satu menu.
- Tidak mengubah `SCHEMA_VERSION`, tabel, atau service DB.
- Tidak mengubah aturan posting, pembatalan, rekonsiliasi, atau cetak.
- Tidak merombak Panjar/Transaksi dalam seri ini. Pola `SubTabs` dibuat agar
  bisa dipakai ulang nanti.

## Keputusan IA

```
Pinjaman LPD                                    [+ Catat Pinjaman Baru]
[ Ringkasan ]  [ Daftar ]  [ Laporan ]
─────────────────────────────────────────────────────────────────────
Ringkasan  : KPI, jatuh tempo terdekat, aksi cepat Bayar
Daftar     : tabel pinjaman + filter, klik baris → detail (drill-down)
Laporan    : Kartu Utang / Mutasi + Jadwal vs Realisasi + cetak PDF
```

- **Satu menu sidebar, sub-tab lokal di dalam halaman.** Bukan submenu sidebar:
  sidebar sudah padat, dan tiga sub-view tidak cukup besar untuk jadi menu
  top-level.
- **Rekonsiliasi** tidak menjadi sub-tab; dibuka lewat tombol "Periksa
  rekonsiliasi" sebagai modal baca-saja.
- **Catat pinjaman baru** menjadi wizard modal 3 langkah, bukan kartu permanen.
- **Bayar angsuran** menjadi modal pendek dengan isian terisi otomatis.
- **Detail pinjaman** menjadi halaman drill-down, menggantikan expand inline
  yang membuat satu baris tabel tumbuh sangat tinggi.

## Aturan branch dan commit

- Satu branch integrasi: **`feat/pinjaman-ia`** dari `dev`.
- Satu tiket = satu commit, dengan ID tiket di judul commit, mis.
  `refactor(pinjaman): pecah PinjamanTab per seksi (UI-PJ01)`.
- Jangan membuat branch terpisah per tiket: seluruh tiket menyentuh
  file/komponen yang sama sehingga branch terpisah akan sering konflik.
- Fase 1 (UI-PJ01–04) adalah titik berhenti yang aman: halaman sudah lebih
  ringan tanpa mengubah struktur navigasi.
- Fase 2 (UI-PJ05–08) mengubah IA dan wajib diakhiri dengan e2e penuh.

## Definisi selesai (berlaku untuk semua tiket)

- `npm run typecheck` lolos.
- `npm test` lolos; tidak ada assertion source-scanning yang dihapus atau
  dilemahkan. Bila komponen dipecah, helper pembaca sumber harus mencakup
  seluruh file baru.
- `npm run build` lolos.
- `node --test e2e/pinjaman.test.mjs` lolos untuk tiket yang menyentuh alur UI.
- Modal mengikuti kontrak `Modal` di `ui.tsx`: fokus awal, Escape/backdrop,
  restore fokus, `aria-modal`, status `sibuk`.
- Guard isian (`useTabGuard`, `KonfirmasiModal`) tidak boleh regresi.
- Tidak ada angka/istilah akuntansi yang berubah tanpa alasan.

## Ringkasan tiket

| ID | Prioritas | Ringkasan | Usaha | Depends | Status |
|----|-----------|-----------|-------|---------|--------|
| UI-PJ01 | P1 | Ekstraksi `PinjamanTab.tsx` per seksi, tanpa ubah perilaku | M | — | ✅ |
| UI-PJ02 | P1 | Wizard modal "Catat Pinjaman Baru" | M–L | 01 | ✅ |
| UI-PJ03 | P1 | Modal "Bayar Angsuran" | M | 01 | ✅ |
| UI-PJ04 | P2 | Modal Rekonsiliasi + lazy load | S | 01 | ✅ |
| UI-PJ05 | P2 | Sub-tab `Daftar` / `Laporan` + komponen `SubTabs` | M | 01–04 | ✅ |
| UI-PJ06 | P1 | Sub-tab `Ringkasan` (default) + aksi cepat Bayar | M | 03, 05 | ✅ |
| UI-PJ07 | P2 | Detail drill-down + filter/pencarian daftar | M | 02, 03, 05 | ✅ |
| UI-PJ08 | P2 | Update panduan pengguna + regresi e2e akhir | S–M | 02–07 | ✅ |

Status: ⬜ belum · 🔶 berjalan · ✅ selesai · ⛔ batal

Urutan eksekusi yang disarankan:

- **Sesi 1 / Fase 1:** UI-PJ01 → 02 → 03 → 04.
  Hasil: form pencairan, form bayar, dan rekonsiliasi keluar dari halaman;
  struktur navigasi belum berubah. Aman untuk berhenti di sini.
- **Sesi 2 / Fase 2:** UI-PJ05 → 06 → 07 → 08.
  Hasil: IA baru (Ringkasan/Daftar/Laporan + detail), dokumentasi, dan
  regresi penuh.

---

## UI-PJ01 · Ekstraksi `PinjamanTab.tsx` per seksi

- **Prioritas:** P1 — enabler untuk semua tiket lain.
- **Depends:** —
- **Area:** `src/renderer/components/PinjamanTab.tsx` (3.085 baris);
  folder baru `src/renderer/components/pinjaman/`; test source-scanning
  `tests/db-16c-pinjaman-ui.test.ts`, `tests/db-16d-pinjaman-bayar.test.ts`,
  `tests/db-16e-pinjaman-mutasi.test.ts`,
  `tests/db-16f-pinjaman-rekonsiliasi.test.ts`, `tests/pinjaman-cetak.test.ts`.
- **Masalah:** satu file menampung form pencairan, daftar, detail, pembayaran,
  rekonsiliasi, kartu utang, cetak, dan modal. Setiap perubahan kecil berisiko
  konflik dan sulit ditinjau.
- **Lingkup:**
  1. Pecah per kartu/seksi tanpa mengubah urutan DOM, label, atau perilaku:
     - `FormPinjaman` (Card "Catat Pinjaman LPD", ~L1358–1691)
     - `DaftarPinjaman` (Card "Daftar Pinjaman LPD", ~L1693–2349)
     - `RekonsiliasiPinjaman` (~L2351–2490)
     - `KartuUtangPinjaman` (~L2495–2885)
     - `AksiCetakLaporan`, modal pembatalan/hapus, dan helper murni
  2. Shell `PinjamanTab` tetap memegang state, efek pemuatan, `useTabGuard`,
     dan komposisi kartu. Bila memakai hook internal, perilaku harus identik.
  3. Tambah helper test `bacaPinjamanUi()` yang menggabungkan
     `PinjamanTab.tsx` + seluruh file di `components/pinjaman/` secara
     deterministik. Ganti 9 pemakaian `baca('.../PinjamanTab.tsx')` agar tetap
     memindai file baru.
  4. Jangan mengubah teks, `aria-*`, urutan tab, atau selector e2e.
- **Acceptance:**
  - `PinjamanTab.tsx` menjadi shell tipis (target < ±400 baris).
  - Tampilan dan perilaku identik; `e2e/pinjaman.test.mjs` lolos **tanpa**
    perubahan selector.
  - Seluruh test source-scanning lolos dengan helper baru; tidak ada assertion
    yang dihapus atau dilonggarkan.
  - `npm run typecheck`, `npm test`, `npm run build` lolos.
- **Risiko:** test source-scanning memakai `indexOf`/`slice` pada teks. Pastikan
  blok yang dipotong (mis. komentar T-PJ03 sampai `<tr>`, field "Tanggal bayar"
  sampai `</Field>`) tetap utuh dalam satu file komponen.
- **Verifikasi:**
  ```bash
  npm run typecheck
  npx vitest run tests/db-16c-pinjaman-ui.test.ts tests/db-16d-pinjaman-bayar.test.ts \
    tests/db-16e-pinjaman-mutasi.test.ts tests/db-16f-pinjaman-rekonsiliasi.test.ts \
    tests/pinjaman-cetak.test.ts
  npm run build && node --test e2e/pinjaman.test.mjs
  ```

## UI-PJ02 · Wizard modal "Catat Pinjaman Baru"

- **Prioritas:** P1 — menghapus form jarang dari posisi teratas halaman.
- **Depends:** UI-PJ01
- **Area:** Card "Catat Pinjaman LPD" (~L1358–1691); `simpan()` (~L757);
  `resetForm()` (~L736); `ubahMode()` (~L889); `formBerisiData()` (~L94–127);
  `KontrolJadwalOtomatis` (~L146–199); `SaldoAwalGuard` (~L3062).
- **Masalah:** form panjang + tabel jadwal selalu terlihat dan mendorong daftar
  ke bawah, padahal pencairan baru hanya terjadi sesekali.
- **Lingkup:**
  1. Hapus Card form dari halaman. Tambah tombol utama **"Catat Pinjaman
     Baru"** di header halaman (dan CTA di empty state Ringkasan/Daftar).
  2. Modal wizard `max-w-4xl`, tiga langkah:
     - **Langkah 1 — Data pinjaman:** mode PENCAIRAN/BERJALAN, tanggal,
       kreditur, pokok/sisa pokok, akun kas, akun bunga, tenor, catatan,
       no. bukti. Validasi per langkah.
     - **Langkah 2 — Jadwal angsuran:** generator tenor/bunga + tabel manual;
       total pokok wajib sama dengan target sebelum boleh lanjut.
     - **Langkah 3 — Periksa & simpan:** ringkasan mode, kreditur, nominal,
       jumlah angsuran, total pokok/bunga, jatuh tempo pertama/terakhir, dan
       konsekuensi jurnal (PENCAIRAN membuat jurnal; BERJALAN tidak).
  3. Tombol `Kembali` / `Lanjut` / `Simpan`; jangan mount ulang form saat pindah
     langkah (isian tidak boleh hilang).
  4. Feedback `err`/`info` tampil di dalam modal, dekat aksi. `SaldoAwalGuard`
     tetap berfungsi dan bertumpuk di atas wizard.
  5. Tutup lewat Escape/backdrop/× saat `formBerisiData()` true → konfirmasi
     "Buang isian pinjaman?" memakai `KonfirmasiModal`.
  6. Setelah sukses: tutup modal, `refresh()`, tampilkan `InfoBox` nomor
     kreditur; bila UI-PJ07 sudah ada, langsung buka detail pinjaman baru.
- **Acceptance:**
  - Tidak ada form pencairan permanen di halaman Pinjaman.
  - Mode PENCAIRAN dan BERJALAN, generator jadwal, dan input manual bekerja.
  - Validasi tiap langkah terlihat dan mencegah lanjut tanpa alasan.
  - Isian tidak hilang saat pindah langkah atau saat guard saldo awal muncul.
  - Tutup dengan isian → konfirmasi; tanpa isian → langsung tutup.
  - `useTabGuard` tetap menandai dirty dan meminta konfirmasi saat pindah tab.
  - Test baru: wizard PENCAIRAN lewat e2e (seed COA/saldo awal yang cukup) atau
    minimal test render/static untuk urutan langkah dan label.
- **Verifikasi:** `npx vitest run tests/db-16c-pinjaman-ui.test.ts`,
  `npm run build && node --test e2e/pinjaman.test.mjs`.

## UI-PJ03 · Modal "Bayar Angsuran"

- **Prioritas:** P1 — tugas operasional paling sering.
- **Depends:** UI-PJ01
- **Area:** form bayar inline (~L2134–2332); `mulaiBayar()` (~L1010);
  `isiFormBayar()` (~L1027); `batalBayar()` (~L1054); `ubahBayar()` (~L1064);
  `simpanBayar()` (~L1071); konfirmasi ganti target (~L2888);
  konfirmasi tutup form (~L2902); e2e `e2e/pinjaman.test.mjs` L43–71.
- **Masalah:** membayar angsuran menuntut buka detail, cari baris jadwal, lalu
  mengisi form yang muncul di tengah tabel. Setelah simpan, pengguna tetap
  berada di baris yang panjang.
- **Lingkup:**
  1. Pindahkan markup form ke `BayarAngsuranModal` (`max-w-2xl`), state dan
     handler tetap di shell agar guard target/dirty tidak berubah.
  2. Judul modal menyebut konteks: "Bayar angsuran ke-N — {kreditur}".
  3. Isi: tanggal, akun kas, catatan, pokok, bunga, denda, sisa saat ini vs
     rencana, peringatan bunga melebihi sisa + alasan konfirmasi, dan catatan
     jurnal otomatis.
  4. Tombol pemicu di daftar/detail: "Bayar Angsuran" dan "Lanjut Bayar"
     membuka modal yang sama, dengan prefill yang sudah ada.
  5. Setelah simpan: modal tertutup, detail/daftar di-refresh, hasil tampil
     sebagai `InfoBox` di seksi asal. Bila masih ada sisa, tombol berubah
     menjadi "Lanjut Bayar".
  6. Tutup modal saat `bayarTersentuh` → konfirmasi; ganti target saat modal
     terbuka tetap memakai `bayarTunda`.
  7. Hapus form inline dari `DaftarPinjaman`; hapus `tutupDetailTunda` bila
     sudah tidak relevan karena form tidak lagi berada di dalam detail.
- **Acceptance:**
  - Tidak ada form bayar inline yang tersisa.
  - Alur e2e bayar sebagian → "Lanjut Bayar" → pelunasan tetap lolos; klik
    ganda tetap menghasilkan satu kuitansi.
  - Bunga melebihi sisa memunculkan konfirmasi + alasan; pokok melebihi sisa
    mematikan tombol dengan alasan terlihat.
  - Tutup dengan isian → konfirmasi; tanpa perubahan → langsung tutup.
  - Modal mengembalikan fokus ke tombol pemicu.
- **Verifikasi:** `npx vitest run tests/db-16d-pinjaman-bayar.test.ts`;
  `npm run build && node --test e2e/pinjaman.test.mjs`.

## UI-PJ04 · Modal Rekonsiliasi + lazy load

- **Prioritas:** P2 — concern audit yang jarang, tidak perlu memenuhi halaman.
- **Depends:** UI-PJ01
- **Area:** Card "Rekonsiliasi Pinjaman" (~L2351–2490); efek pemuatan
  (~L677–705); `api.pinjamanRekonsiliasiSemua` (`api.ts` ~L654);
  `AksiCetakLaporan` (~L2395).
- **Masalah:** rekonsiliasi selalu dimuat dan dirender walau hanya dipakai saat
  memeriksa data; tabelnya menambah tinggi halaman.
- **Lingkup:**
  1. Hapus Card rekonsiliasi dari halaman. Tambah tombol **"Periksa
     rekonsiliasi"** di header Daftar/Laporan.
  2. `RekonsiliasiModal` (`max-w-4xl`) berisi status badge, tabel yang sama,
     peringatan "tidak mengoreksi otomatis", dan aksi cetak/PDF.
  3. Fetch hanya saat modal dibuka. Tutup modal tidak menghapus hasil; buka
     lagi boleh memakai cache sampai daftar pinjaman berubah.
  4. Jangan memuat `pinjamanRekonsiliasiSemua` saat mount halaman.
- **Acceptance:**
  - Tidak ada panggilan `pinjamanRekonsiliasiSemua` sebelum tombol diklik
    (verifikasi lewat test atau log IPC).
  - Angka, status "Cocok/Selisih", dan hasil cetak identik dengan sebelumnya.
  - Modal baca-saja; tidak ada tombol koreksi.
- **Verifikasi:** `npx vitest run tests/db-16f-pinjaman-rekonsiliasi.test.ts
  tests/pinjaman-cetak.test.ts`.

## UI-PJ05 · Sub-tab `Daftar` / `Laporan` + komponen `SubTabs`

- **Prioritas:** P2 — memisahkan operasional dari pelaporan.
- **Depends:** UI-PJ01–04
- **Area:** shell `PinjamanTab`; `src/renderer/components/ui.tsx` (komponen
  baru `SubTabs`); Card daftar (~L1693–2349); Kartu Utang/Mutasi
  (~L2495–2885); efek mutasi (~L644–675).
- **Masalah:** daftar dan laporan berbagi satu halaman; laporan hanya dibutuhkan
  akhir bulan, tetapi selalu ikut dirender dan dihitung.
- **Lingkup:**
  1. Tambah `SubTabs` di `ui.tsx`: `role="tablist"`, `role="tab"`,
     `role="tabpanel"`, `aria-selected`, navigasi panah kiri/kanan, fokus
     terlihat. Jangan memakai `<select>`.
  2. Shell punya state `subTab: 'daftar' | 'laporan'` (Ringkasan ditambahkan di
     UI-PJ06). Default sementara: `daftar`.
  3. Pindahkan Card daftar ke `DaftarPinjaman`; pindahkan Kartu Utang + Jadwal
     vs Realisasi + cetak ke `LaporanPinjaman`.
  4. Pindahkan efek `pinjamanMutasi` ke `LaporanPinjaman` agar hanya berjalan
     saat tab Laporan aktif dan pinjaman dipilih.
  5. Header halaman: judul "Pinjaman LPD", deskripsi singkat, tombol
     "Catat Pinjaman Baru" dan "Periksa rekonsiliasi".
  6. Reset scroll ke atas saat sub-tab berganti; jangan reset saat modal
     dibuka/ditutup.
- **Acceptance:**
  - Sidebar tetap satu item "Pinjaman LPD"; tidak ada `TabId` baru.
  - Tab Daftar tidak memuat data mutasi; tab Laporan memuat saat aktif.
  - Navigasi keyboard dan pembaca layar sesuai pola tabs.
  - Tampilan 1024×680 tidak overflow horizontal di luar tabel yang memang
    `overflow-x-auto`.
- **Verifikasi:** `npm run typecheck`; e2e dasar buka Daftar dan Laporan.

## UI-PJ06 · Sub-tab `Ringkasan` (default) + aksi cepat Bayar

- **Prioritas:** P1 — payoff UX utama.
- **Depends:** UI-PJ03, UI-PJ05
- **Area:** `pinjamanList` (sudah membawa `angsuran`); helper `sisaAngsuran`
  (~L217); pola kartu Dashboard `KartuPinjamanDashboard`
  (`DashboardTab.tsx` ~L231–300); `formatRp`, `formatTanggal`.
- **Masalah:** tidak ada layar "apa yang harus saya bayar/cek bulan ini";
  pengguna harus memindai tabel dan membuka detail.
- **Lingkup:**
  1. `RingkasanPinjaman` berisi:
     - KPI: total sisa pokok pinjaman aktif, jumlah pinjaman aktif, jumlah
       angsuran jatuh tempo bulan ini/terlewat.
     - **Perlu dibayar:** daftar angsuran belum lunas dengan jatuh tempo
       ≤ akhir bulan berjalan (termasuk yang terlewat), urut jatuh tempo;
       kolom kreditur, ke-, jatuh tempo, sisa pokok/bunga, status, tombol
       **Bayar**.
     - **Pinjaman aktif:** tabel ringkas kreditur, sisa pokok, jatuh tempo
       berikutnya, tombol **Detail**.
     - CTA **Catat Pinjaman Baru** dan tautan **Periksa rekonsiliasi**.
  2. Jadikan `Ringkasan` sub-tab default.
  3. Tombol Bayar membuka `BayarAngsuranModal` (UI-PJ03); setelah sukses,
     refresh dan tampilkan `InfoBox` di Ringkasan.
  4. Empty state: belum ada pinjaman → CTA catat; tidak ada jatuh tempo →
     "Tidak ada angsuran jatuh tempo bulan ini."
  5. Ekstrak logika "angsuran perlu dibayar" ke fungsi murni yang diuji
     (mis. `core/pinjamanRingkasan.ts` atau helper renderer) agar batas bulan,
     status SEBAGIAN, dan pinjaman dibatalkan mudah dites.
- **Acceptance:**
  - Dari menu Pinjaman LPD, pengguna dapat membuka modal bayar dalam ≤2 klik.
  - Angka KPI dan daftar jatuh tempo sama dengan data `pinjamanList` dan
    `sisaAngsuran`.
  - Pinjaman dibatalkan/lunas tidak muncul di "Perlu dibayar".
  - Unit test untuk batas akhir bulan, tanggal terlewat, dan status SEBAGIAN.
  - E2E: Ringkasan → Bayar → modal terbuka dengan prefill benar.
- **Verifikasi:** `npx vitest run tests/db-16d-pinjaman-bayar.test.ts` + test
  helper baru; e2e alur Ringkasan.

## UI-PJ07 · Detail drill-down + filter/pencarian daftar

- **Prioritas:** P2 — menghilangkan expand inline yang membuat tabel memanjang.
- **Depends:** UI-PJ02, UI-PJ03, UI-PJ05
- **Area:** detail inline (~L1858–2335); `toggleDetail()` (~L983);
  state `detailId`, `detail`, `pembayaran`; tombol "Lihat jadwal"
  (~L1834–1843); filter daftar belum ada; e2e `Lihat jadwal` (L43).
- **Masalah:** satu baris tabel dapat memuat jadwal, riwayat, form bayar, dan
  aksi sensitif sekaligus; daftar sulit dipindai dan riwayat lama menambah
  panjang tanpa batas.
- **Lingkup:**
  1. Ganti "Lihat jadwal" menjadi **"Buka detail"** (atau klik baris). Saat
     dibuka, tampilkan `DetailPinjaman` menggantikan daftar, dengan tombol
     **"← Daftar Pinjaman"**.
  2. Detail berisi:
     - Header: kreditur, status (aktif/dibatalkan/lunas), tanggal mulai,
       pokok awal/sisa, sumber jurnal.
     - Aksi utama: **Bayar angsuran** (jika ada angsuran belum lunas).
     - Jadwal angsuran + status/sisa per baris.
     - Riwayat pembayaran + tombol batalkan per catatan.
     - Tindakan sensitif: batalkan pencairan / hapus pinjaman berjalan,
       dengan teks konsekuensi yang ada sekarang.
     - Tautan "Lihat kartu utang pinjaman ini" → pindah ke tab Laporan dengan
       pinjaman terpilih.
  3. Muat detail saat dibuka (pola `toggleDetail` yang ada); tampilkan status
     memuat dan error di dalam detail.
  4. Daftar diberi filter status: **Aktif (default)**, **Semua**,
     **Dibatalkan**, plus pencarian kreditur. Badge jumlah mengikuti filter.
  5. Kembali dari detail mengembalikan filter dan posisi scroll daftar.
  6. Setelah wizard create sukses, buka detail pinjaman baru.
  7. Hapus seluruh markup expand inline dan state `tutupDetailTunda` yang tidak
     lagi relevan.
- **Acceptance:**
  - Daftar tidak pernah merender jadwal/riwayat inline.
  - Detail memuat data dengan benar untuk pinjaman aktif, dibatalkan, dan
    sudah lunas.
  - Semua aksi sensitif tetap meminta alasan dan konfirmasi seperti sekarang.
  - Filter Aktif menyembunyikan pinjaman dibatalkan; "Semua" menampilkannya.
  - Kembali mempertahankan filter dan scroll.
  - E2E `pinjaman.test.mjs` diperbarui: "Buka detail" → bayar → batalkan
     pembayaran → batalkan pencairan; semua lolos.
- **Verifikasi:** `npm run build && node --test e2e/pinjaman.test.mjs`;
  `npx vitest run tests/audit-pinjaman-regresi.test.ts`.

## UI-PJ08 · Update panduan pengguna + regresi e2e akhir

- **Prioritas:** P2 — dokumentasi tidak boleh menunjuk layar yang sudah tidak ada.
- **Depends:** UI-PJ02–07
- **Area:** `docs/panduan-pengguna.md` bagian 2.5a (~L199–320); e2e pinjaman;
  daftar tiket ini.
- **Masalah:** panduan menyebut "form di menu Pinjaman LPD", "Bayar Angsuran di
  detail jadwal", dan bagian Kartu Utang/Rekonsiliasi di halaman yang sama.
  Setelah IA berubah, langkah-langkah itu menyesatkan.
- **Lingkup:**
  1. Perbarui panduan:
     - Sub-tab Ringkasan/Daftar/Laporan dan kegunaannya.
     - Langkah wizard 3 tahap untuk pencairan baru.
     - Langkah bayar lewat modal dari Ringkasan/detail.
     - Detail pinjaman dan tombol kembali.
     - Lokasi Kartu Utang dan Rekonsiliasi yang baru.
  2. Samakan istilah tombol dengan UI: "Catat Pinjaman Baru",
     "Buka detail", "Periksa rekonsiliasi", "Bayar Angsuran".
  3. Tambah/rapikan e2e:
     - Create PENCAIRAN lewat wizard (bila belum ada di UI-PJ02).
     - Ringkasan → Bayar → modal → simpan.
     - Detail → kembali → filter tetap.
  4. Jalankan regresi penuh dan catat hasilnya di tiket ini.
- **Acceptance:**
  - Panduan tidak lagi menyebut form permanen di halaman utama atau expand
    "Lihat jadwal".
  - Semua langkah di panduan bisa diikuti pada build terbaru.
  - `npm test`, `npm run build`, dan seluruh e2e pinjaman lolos.
  - Status tiket UI-PJ01–07 diperbarui di tabel atas.
- **Verifikasi:**
  ```bash
  npm run typecheck
  npm test
  npm run build
  node --test e2e/pinjaman.test.mjs
  node --test e2e/smoke.test.mjs
  ```

---

## Hasil regresi UI-PJ08 (2026-12)

Regresi penuh dijalankan dari root repo pada branch `feat/pinjaman-ia` setelah
panduan diperbarui dan e2e Ringkasan diperluas.

| Perintah | Hasil |
|---|---|
| `npm run typecheck` | lolos (tanpa error) |
| `npm test` | 104 file test, 1.471 test, semua lolos |
| `npm run build` | lolos (main + preload + renderer) |
| `node --test e2e/pinjaman.test.mjs` | 4 test, 4 lolos |
| `node --test e2e/smoke.test.mjs` | 1 test, 1 lolos |

Cakupan e2e Pinjaman LPD setelah UI-PJ08:

1. Pembayaran sebagian → **Lanjut Bayar** → pelunasan, pembatalan kuitansi dan
   pencairan, lalu **← Daftar Pinjaman** dengan filter/pencarian tetap.
2. Pencairan baru lewat wizard tiga langkah (**Data pinjaman** → **Jadwal
   angsuran** → **Periksa & simpan**), termasuk guard buang isian dan
   pemeriksaan jurnal pencairan.
3. Perpindahan sub-tab **Ringkasan/Daftar/Laporan**, navigasi keyboard, tombol
   **Kartu utang**, dan tautan dari detail ke tab Laporan.
4. **Ringkasan → Bayar → modal → simpan**: modal terisi otomatis, simpan
   menutup modal, `InfoBox` pembayaran muncul, outstanding berubah menjadi 0,
   dan angsuran hilang dari **Perlu dibayar**. Cakupan lama “buka lalu tutup
   tanpa perubahan” tetap dipertahankan sebelum simpan.

Catatan penyimpangan: tidak ada perubahan aturan akuntansi, skema, IPC, atau
angka. Satu-satunya penyimpangan yang disengaja adalah e2e Ringkasan yang
sebelumnya hanya membuka/menutup modal kini juga menyimpan pembayaran untuk
memverifikasi outstanding dan `InfoBox`; cakupan lama tidak dihapus. Rujukan
baris di bagian **Area** tiket ini tetap historis dan tidak diperbarui.
