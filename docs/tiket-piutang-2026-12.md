# Tiket Piutang & Kas Belum Disetor — Desember 2026

Konteks: hasil klarifikasi dengan client (Bu Pipit). Fitur **Catat Piutang**
dipakai untuk mencatat **kas yang sudah diterima petugas tetapi belum disetor
ke pengurus**, bukan piutang pelanggan. Alur yang ada sekarang disepakati sudah
benar dan **tidak diubah**: Catat Piutang mengakui pendapatan, Terima Uang hanya
melunasi `1050`.

Tidak ada data produksi lama; pembukuan dimulai dari nol, sehingga perubahan
klasifikasi `1050` tidak memerlukan migrasi data.

Seri tiket: **T-PT** (Piutang). Jangan tertukar dengan `T-PJ` (Pinjaman) atau
`UI-A` (audit UI global).

Cara pakai: centang kolom Status saat mulai/selesai; kutip ID tiket di judul
commit, mis. `fix(piutang): peringatkan saldo 1050 minus (T-PT01)`.

| ID | Prioritas | Ringkasan | Usaha | Status |
|----|-----------|-----------|-------|--------|
| T-PT01 | P1 | Guard saldo `1050` minus saat pelunasan/setoran | S | ✅ |
| T-PT02 | P1 | Klasifikasi arus kas `1050` menjadi Operasi | S | ⬜ |
| T-PT03 | P2 | Regresi alur kas belum disetor + dokumentasi | S | ⬜ |

Status: ⬜ belum · 🔶 berjalan · ✅ selesai · ⛔ batal

## Aturan branch dan commit

- Satu branch integrasi: **`fix/piutang-2026-12`** dari `dev`.
- Satu tiket = satu commit, dengan ID tiket di judul commit, mis.
  `fix(piutang): peringatkan saldo 1050 minus (T-PT01)`.
- Tidak perlu branch terpisah per tiket: ketiganya menyentuh area yang
  berdekatan (posting, laporan, test).
- `main` tidak disentuh; merge ke `dev` setelah semua tiket selesai.

---

## Keputusan yang sudah final

| # | Keputusan | Dampak |
|---|---|---|
| D1 | **Tidak** mengganti nama UI menjadi "Catat Kas Belum Disetor" | Label `Catat Piutang` dan `Pelunasan piutang` tetap |
| D2 | Tambah **guard saldo `1050` minus** | Peringatan + konfirmasi, bukan blokir |
| D3 | Alur sekarang benar: Catat Piutang mengakui pendapatan, Terima Uang melunasi `1050` | Tidak ada perubahan alur/jurnal |
| D4 | Klasifikasi arus kas `1050` diubah menjadi **Operasi** | Laporan Arus Kas berubah untuk semua transaksi `1050` (tanpa data lama) |
| D5 | **Tidak perlu** rincian per petugas | Tidak ada subledger/pihak |

### Asumsi alur yang dipakai

1. Petugas menerima uang dari masyarakat/visitor.
2. Operator mencatat **Catat Piutang**: **D 1050 / K akun pendapatan**.
   Kas pura belum bertambah, pendapatan diakui.
3. Petugas menyetor ke kas/bank pengurus.
4. Operator mencatat **Terima Uang**: **D kas/bank / K 1050**.
5. Tidak ada pencatatan pendapatan kedua kali saat setor.

Alur ini **tidak menyebabkan dobel hitung** karena pendapatan hanya diakui di
langkah 2, sedangkan setoran fisik hanya melunasi piutang. Kapan tepatnya
pendapatan diakui (saat petugas melaporkan vs saat uang fisik disetor) **tidak
diubah di seri ini**. Kalau client mengubah proses menjadi "pendapatan baru
diakui saat setor fisik", Catat Piutang tidak boleh lagi mengkredit pendapatan;
itu perubahan alur di luar seri ini.

---

## Non-goals (jangan dikerjakan di seri ini)

- **Rename UI** menjadi "Catat Kas Belum Disetor" atau "Piutang Petugas".
- **Subledger per petugas** (saldo per orang), daftar debitur, atau jatuh tempo.
- **Aging piutang**, penyisihan kerugian, atau hapus buku otomatis.
- **Modul aset tetap & penyusutan** (sudah diputuskan dibuang, K3).
- **Mengubah alur pengakuan pendapatan** yang sudah disepakati
  (Catat Piutang → Terima Uang).
- **Mengubah skema DB** atau `SCHEMA_VERSION`.
- Memblokir transaksi `1050` minus secara keras (hard error).

---

## T-PT01 · Guard saldo `1050` minus saat pelunasan/setoran

- **Prioritas:** P1 — mencegah data piutang menjadi negatif tanpa disadari.
- **Area:**
  - `src/core/posting.ts:55-71` — tipe `PostingContext`.
  - `src/core/posting.ts:268-269` — variabel delta per akun.
  - `src/core/posting.ts:337` — akumulasi delta `2060`.
  - `src/core/posting.ts:490-501` — blok peringatan `2060`.
  - `src/db/posting.ts:142-161` — query saldo per tanggal jurnal.
  - `src/db/posting.ts:189-205` — objek konteks yang dikirim ke validator.
- **Bukti:** pola guard sudah ada untuk `2060 HUTANG USAHA`
  (`saldoHutangUsaha` + `deltaHutangUsaha`), tetapi `1050` belum diperiksa.
- **Masalah:** setoran/pelunasan yang melebihi saldo `1050` membuat piutang
  menjadi negatif (sisi kredit) tanpa peringatan. Operator baru tahu setelah
  membuka Buku Besar atau Neraca.
- **Perbaikan:**
  1. Tambah `saldoPiutang?: number` di `PostingContext`, dengan komentar bahwa
     nilainya `SUM(debit - kredit)` akun `1050` s.d. tanggal jurnal (belum
     termasuk jurnal yang sedang divalidasi).
  2. Di `src/db/posting.ts`, hitung `saldoPiutang` dari `saldoRows` yang sudah
     ada — jangan menambah query baru.
  3. Di `src/core/posting.ts`, tambah `deltaPiutang` dan akumulasikan
     `debit - kredit` untuk akun `1050`.
  4. Setelah blok `2060`, tambah peringatan bila
     `saldoPiutang + deltaPiutang < 0`.
  5. Pesan yang disarankan:
     `Piutang (1050) akan menjadi minus ${formatRp(-saldoAkhir)}. Pastikan piutang sudah dicatat lewat Catat Piutang sebelum menerima pelunasan/setoran.`
  6. **Peringatan, bukan error.** Operator boleh lanjut setelah konfirmasi +
     alasan minimal 5 karakter. Mekanisme `perluKonfirmasi` dan
     `wajibAlasanPeringatan` sudah ada; UI tidak perlu diubah.
- **Acceptance:**
  - Setoran > saldo `1050` → muncul peringatan, transaksi tetap bisa disimpan
    setelah konfirmasi + alasan.
  - Setoran ≤ saldo → tidak ada peringatan.
  - Catat Piutang (D `1050`) → tidak ada peringatan.
  - Perilaku guard `2060` dan kas minus tidak berubah.
- **Verifikasi:**
  - `tests/posting.test.ts`: unit test saldo cukup/kurang, jurnal
    `D 1050 / K pendapatan`, dan `D kas / K 1050`.
  - `tests/ipc-main.test.ts`: integrasi dengan konteks DB, termasuk konfirmasi
    dan penyimpanan.
  - Regresi test `2060` tetap lolos.
- **Catatan:**
  - Pemeriksaan memakai saldo pada **tanggal jurnal**, sama seperti `2060`.
    Jurnal yang di-backdate bisa memicu peringatan meskipun piutang dicatat
    belakangan; ini diterima sebagai peringatan, bukan error.
  - Jika data lama sudah membuat `1050` negatif, peringatan bisa muncul sampai
    datanya dikoreksi. Itu memang tujuannya.

---

## T-PT02 · Klasifikasi arus kas `1050` menjadi Operasi

- **Prioritas:** P1 — laporan Arus Kas saat ini menempatkan setoran piutang di
  kelompok yang salah untuk use case pura.
- **Area:**
  - `src/core/reports.ts:838-851` — `kelompokArusKasAkun`.
  - `src/core/reports.ts:899-912` — komentar metode langsung.
  - `tests/laporan.test.ts:560-630` — describe `AKT-17`.
  - `tests/laporan.test.ts:1100-1127` — jurnal campuran piutang.
  - `tests/utang-usaha.test.ts:436-459` — piutang lama `1050`.
  - `docs/panduan-pengguna.md:411-412` — kalimat "kelompok Investasi".
- **Bukti:** `kelompokArusKasAkun` saat ini mengembalikan `INVESTASI` untuk
  semua `AKTIVA` (termasuk `1050`), dan `1050` juga disebut eksplisit di cabang
  `INVESTASI`.
- **Keputusan:** `1050 PIUTANG LAIN LAIN` → **OPERASI**. Alasannya: pada
  instalasi ini `1050` dipakai untuk kas belum disetor yang berasal dari
  pendapatan operasional, bukan penjualan aset tetap atau pinjaman ke pihak
  lain.
- **Konfirmasi data:** tidak ada data lama atau pinjaman aktif yang memakai
  `1050`. Fitur ini baru, sehingga `1050` murni dipakai untuk kas belum
  disetor. Perubahan global aman; tidak perlu memisahkan akun/kategori.
- **Dampak:** transaksi `1050` berpindah dari Investasi ke Operasi. Total kas
  dan saldo akhir **tidak berubah**. Catat perubahan ini di changelog rilis.
- **Test lama:** `AKT-17` menguji skenario "beri pinjaman" yang tidak dipakai.
  Perbarui test itu agar mencerminkan kebijakan baru (atau turunkan skenarionya),
  bukan mempertahankan klasifikasi lama.
- **Perbaikan:**
  1. Di `kelompokArusKasAkun`, tambah `kode === AKUN_PIUTANG` ke cabang
     `OPERASI` **sebelum** pemeriksaan `akun.tipe === 'AKTIVA'`.
  2. Hapus `kode === AKUN_PIUTANG` dari cabang `INVESTASI` (sudah tercakup
     `AKTIVA`, tetapi eksplisit agar mudah dibaca).
  3. Perbarui komentar `arusKas` yang menyebut "piutang/aset non-kas (1050,
     dll.) → INVESTASI".
  4. Perbarui test yang masih mengharapkan `1050` → `INVESTASI` menjadi
     `OPERASI`; ganti nama describe `AKT-17` agar tidak menyesatkan.
  5. Perbarui `docs/panduan-pengguna.md` §2.5b: pelunasan/setoran `1050`
     tampil di Arus Kas kelompok **Operasi**.
- **Acceptance:**
  - Setoran/pelunasan `1050` muncul di kelompok **Operasi** pada Laporan Arus
    Kas.
  - Total masuk, total keluar, kenaikan, dan saldo akhir tidak berubah.
  - `jurnalKasMemilikiKomponenAmbigu` tetap konsisten; bila ada test yang
    bergantung pada klasifikasi lama, perbarui dengan sadar.
  - Seluruh test laporan dan ekspor lolos.
- **Verifikasi:**
  - `tests/laporan.test.ts`: piutang dari pendapatan → Operasi; jurnal campuran
    → Operasi.
  - `tests/utang-usaha.test.ts`: piutang lama `1050` → Operasi.
  - `npm test` dan `npm run build` lolos.

---

## T-PT03 · Regresi alur kas belum disetor + dokumentasi

- **Prioritas:** P2 — mengunci alur yang sudah disepakati agar tidak berubah
  diam-diam di kemudian hari.
- **Area:**
  - `tests/ipc-main.test.ts` — alur posting end-to-end.
  - `docs/panduan-pengguna.md` §2.5b — catatan konteks pemakaian.
- **Skenario test:**
  1. **Catat Piutang** Rp 400.000 → saldo `1050` naik Rp 400.000; kas tidak
     berubah.
  2. **Terima Uang** Rp 150.000 dengan sumber `1050` → kas naik Rp 150.000;
     saldo `1050` menjadi Rp 250.000.
  3. **Terima Uang** Rp 250.000 → saldo `1050` menjadi 0.
  4. Setoran melebihi saldo (mis. Rp 10.000) → peringatan T-PT01 muncul;
     transaksi hanya tersimpan setelah konfirmasi + alasan.
  5. Laporan Arus Kas: setoran `1050` masuk kelompok **Operasi** (T-PT02).
- **Dokumentasi:**
  - Tambahkan catatan singkat di §2.5b bahwa pada instalasi ini fitur dipakai
    untuk **kas belum disetor**: Catat Piutang mengakui pendapatan, setoran
    hanya melunasi `1050`, dan tidak ada rincian per petugas. Jangan mengubah
    label UI.
- **Acceptance:**
  - Test regresi di atas lolos.
  - Dokumentasi tidak lagi menyebut pelunasan `1050` sebagai Investasi.
  - Tidak ada perubahan kode produksi selain yang sudah dicakup T-PT01/T-PT02.

---

## Definisi selesai (berlaku untuk semua tiket)

- `npm run typecheck` lolos.
- `npm test` lolos; tidak ada assertion yang dihapus atau dilemahkan tanpa
  alasan yang dicatat.
- `npm run build` lolos.
- Satu tiket = satu commit, dengan ID tiket di judul commit.
- Status di tabel atas diperbarui saat mulai/selesai.
- `docs/tiket-piutang-2026-12.md` sudah terdaftar di `DOKUMEN_KANONIK`
  (`tests/dokumentasi.test.ts`).
