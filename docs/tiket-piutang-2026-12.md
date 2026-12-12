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
| T-PT02 | P1 | Klasifikasi arus kas `1050` menjadi Operasi | S | ✅ |
| T-PT03 | P2 | Regresi alur kas belum disetor + dokumentasi | S | ✅ |
| T-PT04 | P1 | Guard `1050` untuk tanggal setelah jurnal + konteks koreksi | S | ✅ |
| T-PT05 | P2 | Validasi bentuk jurnal `PIUTANG` di backend | S | ✅ |
| T-PT06 | P2 | Sisa piutang di Terima Uang + pemeriksaan saldo negatif | M | ⬜ |
| T-PT07 | P3 | Audit alasan jurnal manual `1050` + dokumentasi | S | ⬜ |

Status: ⬜ belum · 🔶 berjalan · ✅ selesai · ⛔ batal

> **Seri lanjutan (audit 2026-12-11).** T-PT04–T-PT07 tidak mengubah alur
> D1–D5. Fokusnya menutup celah guard pada koreksi/backdate, menegakkan bentuk
> jurnal `PIUTANG` di backend, dan memperjelas visibilitas saldo `1050`.

## Aturan branch dan commit (T-PT01–T-PT03)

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

## Aturan branch seri lanjutan

- Branch integrasi baru: **`fix/piutang-2026-12-02`** dari `dev`
  (`fix/piutang-2026-12` untuk T-PT01–T-PT03 sudah di-merge).
- Satu tiket = satu commit, dengan ID tiket di judul commit, mis.
  `fix(piutang): guard 1050 setelah tanggal jurnal (T-PT04)`.
- Urutan yang disarankan: T-PT04 → T-PT05 → T-PT06 → T-PT07.
- `main` tidak disentuh; merge ke `dev` setelah semua tiket selesai.

---

## T-PT04 · Guard `1050` untuk tanggal setelah jurnal + konteks koreksi

- **Prioritas:** P1 — alur normal aman, tetapi koreksi/backdate bisa membuat
  saldo `1050` negatif tanpa peringatan.
- **Latar (audit 2026-12-11):** T-PT01 hanya memeriksa
  `saldoPiutang + deltaPiutang` pada **tanggal jurnal**. Jurnal yang
  di-backdate dan jurnal koreksi bisa mengubah saldo di tanggal setelahnya
  tanpa pernah diperiksa. `koreksiDanIsiUlang` juga hanya menyesuaikan
  `saldoKas`, bukan `saldoPiutang`.
- **Bukti probe:**
  1. Catat Rp 1.000 → pelunasan Rp 1.000 → koreksi Catat menjadi Rp 500:
     `koreksiDanIsiUlang` tersimpan **tanpa peringatan**; saldo `1050` akhir
     **−Rp 500**.
  2. Catat Rp 1.000 → pelunasan Rp 1.000 → `reverseJurnal` Catat (tanggal
     default = tanggal asli): tersimpan **tanpa peringatan**; saldo `1050`
     akhir **−Rp 1.000**.
  3. Catat Rp 1.000 (5 Jan) → pelunasan Rp 1.000 (10 Jan) → pelunasan Rp 500
     di-backdate ke 7 Jan: **tanpa peringatan**; saldo 10 Jan **−Rp 500**.
  4. Koreksi pelunasan Rp 1.000 → Rp 500: peringatan palsu
     “Piutang (1050) akan menjadi minus Rp 500”, padahal saldo akhir
     seharusnya **+Rp 500**.
- **Akar masalah:**
  - `src/core/posting.ts` (~L514–525) hanya memeriksa saldo pada tanggal
    jurnal; belum ada `piutangMinimumSetelah` seperti `kasMinimumSetelah`
    (`src/db/posting.ts`, ~L170–194).
  - `src/db/reversal.ts` (~L460–474, `koreksiDanIsiUlang`) hanya menyesuaikan
    `saldoKas` untuk jurnal balik/pengganti; `saldoPiutang` tidak ikut
    disesuaikan. Akibatnya jurnal pengganti bisa lolos tanpa peringatan
    (*false negative*) atau memunculkan peringatan palsu (*false positive*).
- **Perbaikan:**
  1. Tambah `piutangMinimumSetelah?: number` di `PostingContext`: minimum
     cumulative sum `debit - kredit` akun `1050` untuk jurnal bertanggal
     **setelah** tanggal jurnal (≤ 0). Pola sama dengan `kasMinimumSetelah`.
  2. Hitung di `buatKonteksPosting` dari query `jurnal`/`jurnal_baris` yang
     sudah ada; agregasi per jurnal agar debit/kredit dalam satu jurnal tidak
     menghasilkan minus semu.
  3. Di `validasiJurnal`, hitung
     `saldoTerburuk = saldoPiutang + deltaPiutang + piutangMinimumSetelah`;
     peringatkan bila < 0. Pesan menyebut nominal dan tanggal/periode yang
     menjadi minus.
  4. Di `koreksiDanIsiUlang`, tambahkan delta `1050` jurnal balik ke konteks
     pengganti dan delta pengganti ke konteks balik bila tanggalnya saling
     mendahului — setara dengan perlakuan `saldoKas` saat ini.
  5. Pertimbangkan helper yang sama untuk `2060` agar pola guard tidak
     bercabang; minimal jangan mengubah perilaku guard `2060`.
- **Batas desain:** tetap **peringatan**, bukan hard error (D2). Tidak ada
  perubahan skema/`SCHEMA_VERSION`; alur D3/D4 tidak diubah.
- **Acceptance:**
  - Setoran melebihi saldo pada tanggal jurnal tetap memunculkan peringatan
    seperti T-PT01.
  - Pelunasan yang di-backdate dan membuat saldo tanggal setelahnya negatif
    memunculkan peringatan; tetap bisa disimpan setelah konfirmasi + alasan.
  - Reversal Catat Piutang setelah pelunasan memunculkan peringatan.
  - Koreksi Catat Piutang ke bawah setelah pelunasan memunculkan peringatan.
  - Koreksi pelunasan ke bawah **tidak** memunculkan peringatan palsu bila
    saldo akhir cukup; bila benar-benar kurang, nominal peringatan sesuai
    saldo akhir.
  - Guard kas dan `2060` yang ada tidak berubah.
- **Verifikasi:**
  - `tests/posting.test.ts`: unit guard minimum setelah tanggal.
  - `tests/ipc-main.test.ts`: regresi konfirmasi + alasan untuk kasus
    backdate/reversal.
  - `tests/reversal.test.ts`: koreksi Catat ke bawah dan koreksi pelunasan,
    termasuk kasus yang sebelumnya *false positive*.
  - `npm test`, `npm run typecheck`, `npm run build` lolos.

---

## T-PT05 · Validasi bentuk jurnal `PIUTANG` di backend

- **Prioritas:** P2 — mencegah jurnal `PIUTANG` yang salah bentuk lolos lewat
  jalur IPC, meskipun UI normal tidak menghasilkannya.
- **Bukti probe:** `postingJurnal` menerima `jenis: 'PIUTANG'` dengan baris
  **D 1050 / K 3000** (modal) tanpa error dan tanpa peringatan.
- **Akar masalah:** `src/core/posting.ts` (~L369–370) hanya memastikan akun
  `1050` ada di daftar akun jurnal, bukan arah dan lawannya.
  `src/main/validation.ts` (~L907–913) mengizinkan `PIUTANG` lewat
  `transaksi:posting`, dan `src/main/ipc.ts` (~L735–747) memperlakukannya
  sebagai jalur resmi sehingga peringatan jurnal manual `1050` dilewati.
- **Aturan yang harus ditegakkan untuk `jenis = PIUTANG`:**
  - minimal satu baris **debit `1050` > 0**;
  - tidak ada baris **kredit `1050`**;
  - semua akun lawan bertipe **PENDAPATAN** dan berada di sisi **kredit**;
  - total debit = total kredit (sudah diperiksa validator umum).
- **Perbaikan:**
  1. Tambah pemeriksaan bentuk di cabang `jenis === 'PIUTANG'` pada
     `validasiJurnal` dengan pesan yang menyebut bentuk yang benar.
  2. Jangan mengubah jalur `UMUM`: koreksi `1050` lama oleh akuntan tetap
     boleh lewat Jurnal Umum dengan konfirmasi + alasan.
  3. Opsional (bila tidak terlalu melebar): bila `1050` muncul di `TERIMA`,
     wajibkan bentuk `D kas/bank / K 1050`; jurnal `BAYAR` yang memakai `1050`
     ditolak karena pelunasan piutang bukan pengeluaran.
- **Acceptance:**
  - `D 1050 / K 3000`, `D 1050 / K 2050`, `D 1050 / K 1040`, dan
    `D 1050 / K 1050` ditolak dengan pesan jelas.
  - `D 1050 / K PENDAPATAN` dari form Catat Piutang tetap lolos.
  - Jurnal `UMUM` `1050` untuk koreksi data lama tetap bisa disimpan setelah
    konfirmasi + alasan.
  - Test baru mencakup jalur `transaksi:posting` dan `postingJurnal` langsung.
- **Catatan:** UI normal sudah benar (`buatJurnalCatatPiutang` hanya menerima
  akun PENDAPATAN); tiket ini adalah pertahanan berlapis di backend, bukan
  perubahan alur pengguna.

---

## T-PT06 · Sisa piutang di Terima Uang + pemeriksaan saldo negatif

- **Prioritas:** P2 — mencegah kelebihan setoran dan membuat saldo `1050`
  negatif terlihat sebelum menjadi masalah.
- **Masalah:**
  - Form **Terima Uang** tidak menampilkan sisa `1050`; baru ada peringatan
    setelah submit. Form **Bayar Utang** sudah punya `SisaUtangUsahaInfo` dan
    tombol “isi sisa” (`src/renderer/components/TransaksiForm.tsx`, ~L285–291).
  - Dashboard menampilkan **Saldo Kas & Bank** yang memang tidak memasukkan
    `1050`, tetapi tidak menampilkan saldo piutang/kas belum disetor.
  - `auditIntegritas` tidak memeriksa saldo `1050` negatif, sehingga koreksi
    yang salah bisa lolos tanpa temuan.
- **Area:**
  - `src/renderer/components/TransaksiForm.tsx` — pemuat dan panel sisa
    piutang saat sumber `1050` dipilih; pola `buatPemuatSisaUtang` dan
    `SisaUtangUsahaInfo` bisa dipakai ulang.
  - `src/renderer/components/DashboardTab.tsx` /
    `src/features/dashboard/dashboard.ts` — kartu ringkas “Piutang / kas belum
    disetor” (opsional, tetapi disarankan karena ini use case utama).
  - `src/core/reports.ts` atau `src/db/integritas.ts` — temuan/peringatan
    non-blok untuk saldo `1050` negatif.
- **Acceptance:**
  - Saat sumber `1050` dipilih, form menampilkan saldo `1050` s/d tanggal
    transaksi; berubah saat tanggal diubah dan hasil lama tidak menimpa
    tanggal baru.
  - Bila nominal melebihi saldo, operator melihat petunjuk sebelum submit;
    peringatan backend T-PT01 tetap menjadi pengaman terakhir.
  - Saldo `1050` negatif terlihat di laporan atau audit integritas sebagai
    temuan non-blok (jangan memblokir tutup buku tanpa keputusan baru).
  - Perilaku sisa utang `2060` tidak berubah.
- **Catatan:** tetap tanpa subledger per petugas (D5); yang ditampilkan hanya
  saldo agregat.

---

## T-PT07 · Audit alasan jurnal manual `1050` + dokumentasi

- **Prioritas:** P3 — jejak audit dan kejelasan istilah, bukan kesalahan
  perhitungan.
- **Masalah:**
  - `peringatanAkunLama` untuk jurnal manual `1050` dibuat di IPC
    (`src/main/ipc.ts`, ~L737–747), bukan di `validasiJurnal`. Akibatnya
    `dataAuditJurnal` (`src/db/posting.ts`, ~L248–262) tidak menyimpan
    `peringatan`/`alasanPeringatan` bila jurnal itu tidak memicu peringatan
    validator lain. Alasan konfirmasi operator hilang dari audit.
  - `docs/panduan-pemeriksaan.md` (~L114–117) menyebut “saldo 1050 muncul di
    Arus Kas”; yang muncul adalah baris arus kas dengan lawan `1050`, bukan
    saldo akun.
  - Teks UI Catat Piutang masih “uangnya belum diterima”, sedangkan catatan
    instalasi memakai narasi “uang sudah diterima petugas, belum disetor”.
- **Perbaikan:**
  1. Teruskan peringatan jurnal manual `1050` ke lapisan posting/audit
     (mis. lewat `opsi.peringatanTambahan` atau bentuk hasil validasi yang
     sama) agar `alasanPeringatan` tercatat di `data_baru_json`.
  2. Perbaiki kalimat panduan pemeriksaan: Arus Kas menampilkan **transaksi
     pelunasan** dengan lawan `1050`, bukan saldo akun `1050`.
  3. Samakan narasi UI/panduan: `1050` adalah piutang petugas / kas belum
     disetor; label menu tetap **Catat Piutang** (D1).
- **Acceptance:**
  - Jurnal manual `1050` yang dikonfirmasi menyimpan `peringatan` dan
    `alasanPeringatan` di audit, meskipun tidak ada peringatan validator lain.
  - Dokumentasi tidak lagi menyiratkan saldo `1050` ada di Arus Kas.
  - Tidak ada perubahan label UI yang disepakati (D1).
- **Verifikasi:**
  - `tests/ipc-main.test.ts`: audit jurnal manual `1050`.
  - `tests/dokumentasi.test.ts` dan pemeriksaan teks panduan.
  - `npm test`, `npm run typecheck`, `npm run build` lolos.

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
