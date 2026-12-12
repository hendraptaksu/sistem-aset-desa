# Tiket Audit Pinjaman LPD — Desember 2026

Hasil audit menyeluruh fitur Pinjaman LPD (DB-16b–16f): skema, core, IPC, UI,
rekonsiliasi, dan test. Kesimpulan audit: arsitektur "rencana vs realisasi"
benar, jurnal sebagai satu-satunya sumber angka dipatuhi konsisten, dan seluruh
1.419 test lolos (124 khusus pinjaman). Temuan berfokus pada **koreksi data** dan
**pelaporan**, bukan bug akuntansi. Seri tiket: **T-PJ**, mengikuti konvensi seri
repo (`T-B`, `UI-A`, `DB-`, `AUD2-`, …). T-PJ08 adalah lanjutan operasional
T-PJ01: menutup kasus pinjaman yang **sudah punya pembayaran** tetapi jadwal
sisanya salah.

Cara pakai: centang kolom Status saat mulai/selesai; kutip ID tiket di judul
commit, mis. `feat(pinjaman): izinkan koreksi pinjaman berjalan (T-PJ01)`.
T-PJ01, T-PJ02, dan T-PJ08 masing-masing punya branch dari `dev`.

| ID | Prioritas | Ringkasan | Branch | Usaha | Status |
|----|-----------|-----------|--------|-------|--------|
| T-PJ01 | P1 | Koreksi/batal pinjaman mode BERJALAN | `feat/pinjaman-koreksi-berjalan` | M | ✅ |
| T-PJ02 | P2 | Cetak/ekspor Kartu Utang + Rekonsiliasi | `feat/pinjaman-cetak-kartu` | M | ✅ |
| T-PJ03 | P3 | Baris DIBATALKAN tidak direduksi opacity (ternary mati) | — | S | ✅ |
| T-PJ04 | P3 | Typo "sisa pokok sisa pokok" di Kartu Utang | — | S | ✅ |
| T-PJ05 | P3 | Tanggal bayar tanpa batas hari ini; label "Pokok awal" BERJALAN menyesatkan | — | S | ✅ |
| T-PJ06 | P3 | Dashboard: outstanding pinjaman + peringatan angsuran jatuh tempo terlewat | — | M | ✅ |
| T-PJ07 | P3 | Denda otomatis + akrual bunga (menunggu keputusan akuntan) | — | L | ⛔ |
| T-PJ08 | P2 | Koreksi jadwal sisa pinjaman setelah ada pembayaran | `feat/pinjaman-koreksi-jadwal-sisa` | M | ✅ |

Status: ⬜ belum · 🔶 berjalan · ✅ selesai · ⛔ batal

---

## T-PJ01 · Koreksi/batal pinjaman mode BERJALAN

- **Prioritas:** P1 — satu-satunya temuan audit berdampak operasional nyata.
- **Area:**
  - `src/db/pinjaman.ts` — `batalkanCatatanPinjaman` (~L1834–1883) dan
    `batalkanPinjaman` (L1891); penolakan "Pinjaman berjalan berasal dari saldo
    awal. Koreksi saldo awal bersama akuntan pendamping." (L1852).
  - `src/main/ipc.ts` — channel pinjaman (L1302–1545): tidak ada edit/hapus.
  - `src/renderer/components/PinjamanTab.tsx` — blok pembatalan pencairan
    (~L1863–1871); mode BERJALAN tidak punya jalan keluar dari UI.
- **Masalah:** pinjaman mode `BERJALAN` (`jurnal_pencairan_id = NULL`) tidak bisa
  dikoreksi, dibatalkan, maupun dihapus dari aplikasi. Salah ketik sisa pokok,
  kreditur, atau jadwal saat input menetap selamanya. Bila nilainya jauh salah,
  temuan `REKONSILIASI_PINJAMAN_SELISIH` memblokir tutup buku tanpa jalur
  perbaikan dari UI (hanya SQL manual).
- **Batas desain (jangan dilanggar):**
  - Tidak mengubah bentuk tabel tanpa menaikkan `SCHEMA_VERSION`
    (`src/db/database.ts`, komentar `db/pinjaman.ts` L11–13).
  - Pembatalan satu pintu lewat `postingReversalTertaut`; histori tidak dihapus
    untuk catatan yang punya jurnal.
  - Audit `PINJAMAN-*` wajib untuk setiap perubahan.
- **Opsi perbaikan (putuskan saat mulai):**
  1. **Hapus aman pinjaman berjalan yang tak tersentuh** — bila `pinjaman_bayar`
     kosong dan tidak ada jurnal apa pun milik pinjaman, izinkan hard delete
     `pinjaman` + `pinjaman_angsuran` (FK sudah `ON DELETE CASCADE`) dengan
     alasan ≥5 karakter + audit `PINJAMAN-HAPUS` berisi snapshot lengkap.
     Menutup kasus "salah ketik saat input"; tidak perlu ubah skema.
  2. **Tombol koreksi terpandu** — hitung delta sisa pokok, tulis koreksi lewat
     `koreksiSaldoAwal` (`src/db/saldoAwal.ts` L380) untuk bagian 2050, lalu
     perbaiki header/jadwal. Lebih lengkap tapi menyentuh saldo awal; butuh
     guard rekonsiliasi ketat.
  3. **Kolom status/catatan pembatalan untuk BERJALAN** — paling jujur secara
     histori, tapi butuh bump `SCHEMA_VERSION`; simpan sebagai opsi terakhir.
- **Acceptance:**
  - Operator dapat membetulkan pinjaman BERJALAN yang salah ketik tanpa SQL.
  - Pinjaman yang sudah punya pembayaran **aktif** tetap tidak bisa dihapus.
    Membatalkan pembayaran **tidak** membuka hapus: baris `pinjaman_bayar`
    (termasuk yang dibatalkan) tetap ada dan mengunci lewat FK. Untuk kasus
    itu gunakan koreksi header (T-PJ11) atau jalur Saldo Awal 2050 yang
    dijelaskan T-PJ09.
  - Audit integritas tidak menambah temuan baru akibat jalur ini; test reg +
    test baru untuk guard "belum tersentuh".
- **Implementasi (2026-12-09):** Opsi 1 — `hapusPinjamanBerjalan` (DB), channel
  `pinjaman:hapus`, tombol "Hapus pinjaman berjalan" di UI. Guard: mode
  BERJALAN, nol baris `pinjaman_bayar` (termasuk yang dibatalkan), tanpa jurnal
  tertaut, alasan ≥5 karakter; snapshot lengkap dicatat sebagai audit
  `PINJAMAN-HAPUS`. Tidak ada perubahan skema/`SCHEMA_VERSION`.
- **Batas penting (T-PJ17):** jalur hapus ini **hanya** untuk pinjaman yang
  belum tersentuh sama sekali. Pembayaran yang sudah dibatalkan tetap
  mengunci baris/jadwal karena histori `pinjaman_bayar` tidak dihapus, jadi
  membatalkan pembayaran bukan cara membuka tombol hapus. Untuk pinjaman
  tersentuh, gunakan **Koreksi header** (T-PJ11) untuk `sisa_pokok_awal`/
  `kreditur`/`catatan`, dan **T-PJ09** untuk konsekuensi Saldo Awal 2050
  (konfirmasi + audit, koreksi 2050 lewat Wizard Koreksi Saldo Awal).

## T-PJ02 · Cetak/ekspor Kartu Utang + Rekonsiliasi pinjaman

- **Prioritas:** P2 — kartu utang biasanya perlu dicetak untuk LPD/pemeriksa desa.
- **Area:**
  - `src/features/export/workbooks.ts` — pola yang sudah ada: `panjarToHtml`
    (L1230), `kopHtml`, `wrapPrintDocument`; belum ada padanan pinjaman
    (grep `pinjaman` di `src/features/export/*` = 0).
  - `src/features/export/printDoc.ts`, `printAdapters.ts`, IPC
    `…:printPdf`/save-dialog (`src/main/ipc.ts` ~L1751–1809).
  - `src/renderer/components/PinjamanTab.tsx` — Kartu Utang (~L2218–2585) dan
    Rekonsiliasi (~L2091–2213) belum punya tombol cetak/ekspor.
- **Masalah:** laporan pinjaman hanya tampilan layar; tidak bisa dicetak PDF
  maupun diekspor, berbeda dari panjar dan laporan GL.
- **Perbaikan:**
  1. Tambah `pinjamanMutasiToHtml` (Kartu Utang: saldo bulanan + jadwal vs
     realisasi) dan `rekonsiliasiPinjamanToHtml` di `workbooks.ts`, memakai
     `KOP_DEFAULT`/`kopPeriode` seperti panjar.
  2. Pasang tombol "Cetak / Simpan PDF" di kartu Kartu Utang dan Rekonsiliasi
     (pola `PratinjauCetakModal`); HTML dibangun di renderer, kirim base64 ke
     IPC printPdf yang sudah ada.
  3. Opsional: sheet XLSX daftar pinjaman (kolom sama dengan tabel Daftar).
- **Acceptance:**
  - PDF kartu utang memuat kop, periode, saldo awal/akhir per bulan, rincian
    bukti, dan tabel jadwal vs realisasi — angka identik dengan layar (sumber
    sama `laporanMutasiPinjaman`).
  - Rekonsiliasi ikut tercetak termasuk catatan "tidak mengoreksi otomatis".
  - Test: builder HTML (golden/properti sederhana) + regresi UI.
- **Implementasi (2026-12-09):** `pinjamanMutasiToHtml` +
  `rekonsiliasiPinjamanToHtml` di `workbooks.ts`; tombol Pratinjau Cetak /
  Simpan PDF di kartu Rekonsiliasi dan Kartu Utang memakai
  `PratinjauHtmlModal` + `file:save-pdf`. Kop dari pengaturan, fallback
  `KOP_DEFAULT`. Sheet XLSX daftar pinjaman (opsional) belum dikerjakan.

## T-PJ08 · Koreksi jadwal sisa pinjaman setelah ada pembayaran

- **Prioritas:** P2 — menutup celah T-PJ01. Saat ini jadwal pinjaman yang sudah
  pernah menerima pembayaran tidak bisa dikoreksi dari UI meski tenor/nominal
  rencananya salah; satu-satunya jalan adalah SQL manual.
- **Latar:** operator sering tidak tahu tenor persis saat mencatat pinjaman
  **Sudah berjalan**, sehingga ia mengisi tenor tebakan. Setelah beberapa
  pembayaran, baris angsuran tersisa tidak lagi sesuai kenyataan. Jurnal dan
  outstanding benar (dihitung dari pembayaran), tetapi **rencana** salah:
  pengingat jatuh tempo dan laporan Jadwal vs Realisasi menyesatkan. Menambal
  dengan angsuran fiktif justru mencatat kas keluar yang tidak terjadi.
- **Prinsip:** koreksi ini hanya memperbaiki **rencana**, bukan realisasi.
  Jurnal, `pinjaman_bayar`, akun `2050`, Saldo Awal, `pokok_awal`, dan
  `sisa_pokok_awal` **tidak berubah**. Outstanding tetap; total pokok seluruh
  baris setelah koreksi tetap sama dengan `sisa_pokok_awal`.
- **Definisi baris:**
  - **Baris terkunci** — punya minimal satu baris `pinjaman_bayar` (termasuk
    yang sudah dibatalkan), karena FK `pinjaman_bayar.angsuran_id` tidak
    memakai cascade. Baris ini tidak boleh diubah atau dihapus.
  - **Baris dapat diganti** — belum punya baris `pinjaman_bayar` sama sekali.
  - Koreksi hanya boleh bila seluruh baris dapat diganti berada **setelah**
    baris terkunci (tidak ada lubang di tengah). Bila tidak, tolak dengan pesan
    yang menjelaskan baris mana yang menghalangi.
- **Isian (v1: generator + tabel manual, pola sama dengan input awal):**
  - tenor sisa (1..360), jatuh tempo pertama, bunga per angsuran (sen; boleh 0),
    catatan opsional, dan **alasan ≥5 karakter**;
  - tombol pengisi otomatis membagi pokok rata ke Rupiah penuh, sisa
    pembulatan ke baris terakhir (pola `isiJadwalDariTenor` di
    `src/renderer/components/pinjaman/jadwal.tsx`);
  - tabel baris baru **dapat diedit per baris** (ke, jatuh tempo, pokok, bunga,
    catatan) serta tambah/hapus baris, memakai pola `LangkahJadwal.tsx` saat
    input awal; generator hanya bantuan, bukan satu-satunya cara;
  - baris terkunci ditampilkan **read-only** (tidak bisa diedit/dihapus);
  - jatuh tempo pertama wajib `≥ hari ini` dan `≥ jatuh tempo terakhir baris
    terkunci` (tanggal jadwal tidak boleh mundur);
  - pratinjau/validasi total sebelum simpan.
- **Nominal:** `sisa = outstanding − Σ sisa_pokok baris terkunci`, lalu total
  pokok baris baru = `sisa` (harus > 0). Bunga hanya rencana dan tidak
  memengaruhi outstanding. Baris baru memakai `ke` lanjutan setelah baris
  terkunci agar `UNIQUE(pinjaman_id, ke)` dan urutan tanggal tetap terjaga.
- **Header:** `tenor_bulan` diperbarui menjadi jumlah baris total setelah
  koreksi (baris terkunci + baris baru) agar konsisten dengan jadwal. Kolom
  lain tidak disentuh.
- **Guard/tolak:** pinjaman `DIBATALKAN`; outstanding ≤ 0; tidak ada baris
  dapat diganti (mis. semua baris sudah pernah menerima pembayaran); baris
  dapat diganti tidak berada di akhir; tenor/tanggal/bunga tidak valid; total
  pokok baru tidak sama dengan `sisa`; alasan <5 karakter.
- **Audit:** `PINJAMAN-JADWAL-KOREKSI <id>` berisi alasan, `lama` (tenor dan
  seluruh baris jadwal sebelum), `baru` (tenor dan seluruh baris sesudah +
  outstanding), `ref_type = 'pinjaman'`, `ref_id = id`. Ditulis dalam transaksi
  yang sama dengan perubahan jadwal.
- **Area:**
  - `src/db/pinjaman.ts` — fungsi baru `koreksiJadwalSisaPinjaman` di dekat
    `hapusPinjamanBerjalan` (~L1993), transaksional; pakai ulang pola validasi
    jadwal L665–790 dan helper `daftarAngsuran`/`barisPembayaran`.
  - `src/main/ipc.ts` — channel `pinjaman:koreksi-jadwal` di dekat
    `pinjaman:hapus` (~L1509–1534), validasi bentuk input dan pemetaan error.
  - `src/renderer/components/pinjaman/usePinjamanTab.ts` — aksi + state
    `koreksiBusy`/`koreksiErr`, muat ulang detail dan daftar setelah sukses.
  - `src/renderer/components/pinjaman/DetailPinjaman.tsx` — tombol **Koreksi
    jadwal sisa** di dekat tindakan pembatalan (~L386), hanya saat memenuhi
    guard.
  - `src/renderer/components/pinjaman/ModalKoreksiJadwal.tsx` — modal baru,
    pola `ModalPembatalan.tsx` (Field, tabel edit, ErrorBox, busy). Bila
    praktis, ekstrak tabel baris `LangkahJadwal.tsx` menjadi komponen bersama
    agar generator + edit manual tidak diduplikasi; bila ekstraksi berisiko,
    tiru polanya di modal ini.
  - `src/renderer/components/pinjaman/bantuan.ts` — helper murni kelayakan
    (`bolehKoreksiJadwalSisa`), pembagi pokok otomatis, dan validasi total
    tabel agar mudah diuji.
- **Non-goals:** mengubah/menghapus jurnal atau catatan pembayaran; mengoreksi
  `sisa_pokok_awal`/Saldo Awal (jalur akuntan pendamping); pelunasan dipercepat
  atau lump-sum; denda/akrual bunga (T-PJ07); mengedit/menghapus baris yang
  sudah punya pembayaran; perubahan skema atau `SCHEMA_VERSION`.
- **Acceptance:**
  1. Kasus utama: pinjaman BERJALAN dengan 10 baris, 5 sudah dibayar penuh,
     sisa 5 baris dapat diganti. Koreksi ke 5 baris → 5 baris lama tetap
     LUNAS, 5 baris baru terbentuk; outstanding, `2050`, dan seluruh jurnal
     tidak berubah; Σ pokok jadwal = `sisa_pokok_awal`; rekonsiliasi tetap
     tanpa temuan.
  2. Pembayaran sebagian: baris **SEBAGIAN** diperlakukan sebagai baris
     terkunci; hanya baris setelahnya yang diganti, dan sisa pokok baris
     tersebut tetap dihitung.
  3. Pembayaran yang dibatalkan tetap mengunci barisnya (histori FK aman).
  4. Guard di atas ditolak dengan pesan jelas; tidak ada perubahan data saat
     gagal.
  5. Tabel manual: tambah/hapus/edit baris baru berfungsi; total pokok harus
     sama dengan `sisa`; baris terkunci tidak bisa diedit; generator tetap
     tersedia sebagai bantuan.
  6. Audit `PINJAMAN-JADWAL-KOREKSI` tercatat; detail dan Ringkasan langsung
     mengikuti jadwal baru; tidak ada jurnal baru sehingga jurnal, outstanding,
     Neraca, dan kunci periode tidak berubah. Laporan **jadwal vs realisasi**
     periode lampau dapat berubah karena baris rencana diganti — yang dibatasi
     “tidak berubah” adalah jurnal/outstanding/Neraca, bukan tampilan rencana.
  7. `npm run typecheck`, `npm test`, dan `npm run build` lulus.
- **Test:**
  - Baru: `tests/pinjaman-koreksi-jadwal.test.ts` — happy path BERJALAN dan
    PENCAIRAN, pembayaran sebagian, pembayaran dibatalkan, tabel manual
    (tambah/hapus/edit dan total tidak cocok), semua guard, isi audit,
    outstanding/GL tetap, rekonsiliasi bersih.
  - Regresi: `tests/db-16f-pinjaman-rekonsiliasi.test.ts`,
    `tests/db-16d-pinjaman-bayar.test.ts`,
    `tests/pinjaman-hapus-berjalan.test.ts` (pola guard/audit), dan helper UI
    di `tests/pinjaman-daftar-filter.test.ts` bila helper ditaruh di
    `bantuan.ts`.
- **Dokumentasi:** `docs/panduan-pengguna.md` bagian 2.5a (langkah koreksi +
  batasannya), `docs/prinsip-akuntansi.md` bagian 9 (koreksi rencana tidak
  menyentuh jurnal/outstanding), dan `docs/panduan-pemeriksaan.md` (cara
  membaca audit `PINJAMAN-JADWAL-KOREKSI`). `docs/skema.md` tidak berubah
  karena tidak ada perubahan skema.
- **Implementasi (2026-12-11):** `koreksiJadwalSisaPinjaman` (DB,
  transaksional), channel `pinjaman:koreksi-jadwal` + validasi bentuk,
  `pinjamanKoreksiJadwal` (API), dan `ModalKoreksiJadwal` + aksi
  `usePinjamanTab`/tombol detail. Baris terkunci (punya `pinjaman_bayar`,
  termasuk batal) read-only; baris pengganti memakai `ke` lanjutan, generator
  tenor + tabel manual, total pokok = `outstanding − Σ sisa_pokok baris
  terkunci`. Guard tambahan: tolak pembayaran aktif tanpa `angsuran_id`.
  Audit `PINJAMAN-JADWAL-KOREKSI` berisi snapshot lama/baru + outstanding.
  Tidak ada perubahan skema. Test `tests/pinjaman-koreksi-jadwal.test.ts`
  (19 test); total suite 1.499 lulus, build + e2e pinjaman lulus. Commit
  `ee8b7d3`.
- **Keputusan yang perlu dikonfirmasi saat mulai:**
  1. v1 memakai generator **dan** tabel manual yang bisa diedit, sama seperti
     pola input awal; generator hanya bantuan — rekomendasi: ya.
  2. Berlaku untuk mode BERJALAN **dan** PENCAIRAN dengan aturan sama —
     rekomendasi: ya.
  3. Jatuh tempo baru wajib ≥ hari ini agar rencana periode lampau/terkunci
     tidak berubah — rekomendasi: ya.
  4. `tenor_bulan` header ikut diperbarui — rekomendasi: ya.
  5. Bila semua baris sudah pernah menerima pembayaran, koreksi ditolak dan
     diteruskan ke akuntan pendamping — rekomendasi: ya (v2 dapat menambah
     koreksi baris SEBAGIAN).

---

## Backlog (T-PJ03–T-PJ07)

- **T-PJ03** ✅ `PinjamanTab.tsx`: ternary mati dihapus; baris DIBATALKAN kini
  memakai `opacity-60` (badge tetap terbaca). Commit `3e03f77`.
- **T-PJ04** ✅ Caption Kartu Utang menjadi "sisa pokok seluruh riwayat".
  Commit `9583e14`.
- **T-PJ05** ✅ (a) input "Tanggal bayar" memakai `max={tanggalLokal()}`;
  (b) header menjadi "Pokok awal / sisa" + anotasi "sisa awal, bukan pokok
  awal" pada baris BERJALAN. Commit `3803da8`.
- **T-PJ06** ✅ Dashboard menampilkan kartu "Pinjaman LPD" (jumlah aktif,
  outstanding) + peringatan `role="alert"` untuk angsuran lewat jatuh tempo,
  dengan pintasan ke tab Pinjaman. Commit `c30d7c6`.
- **T-PJ07** ⛔ **Ditunda** — keputusan akuntan diperlukan (lihat pertanyaan di
  bawah); belum ada kode yang diubah. Setelah diputuskan, barulah desain fitur
  denda otomatis/akrual bunga.

### Pertanyaan untuk akuntan pendamping (prasyarat T-PJ07)

1. Apakah pembukuan LPD ini cukup memakai **basis kas** untuk beban bunga
   (bunga dicatat saat dibayar), ataukah beban bunga harus diakrual per periode
   (diakui saat terutang walau belum dibayar)?
2. Bila akrual diperlukan: akun apa untuk utang bunga yang belum dibayar
   (mis. akun baru 2055), dan siapa yang mencatat jurnal penyesuaian di tutup
   tahun (D 5063 / K utang bunga) beserta lawannya awal tahun berikutnya?
   Catat: Jurnal Umum aplikasi memblokir akun 2050 (akun kontrol), sehingga
   opsi akrual butuh akun baru yang boleh diposting atau dukungan modul.
3. Apakah denda keterlambatan dihitung per kesepakatan LPD (tarif %/hari) dan
   perlu dihitung otomatis dari tanggal jatuh tempo, atau cukup input manual
   seperti sekarang?
