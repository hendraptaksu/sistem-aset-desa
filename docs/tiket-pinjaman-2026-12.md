# Tiket Audit Pinjaman LPD — Desember 2026

Hasil audit menyeluruh fitur Pinjaman LPD (DB-16b–16f): skema, core, IPC, UI,
rekonsiliasi, dan test. Kesimpulan audit: arsitektur "rencana vs realisasi"
benar, jurnal sebagai satu-satunya sumber angka dipatuhi konsisten, dan seluruh
1.419 test lolos (124 khusus pinjaman). Temuan berfokus pada **koreksi data** dan
**pelaporan**, bukan bug akuntansi. Seri tiket: **T-PJ**, mengikuti konvensi seri
repo (`T-B`, `UI-A`, `DB-`, `AUD2-`, …).

Cara pakai: centang kolom Status saat mulai/selesai; kutip ID tiket di judul
commit, mis. `feat(pinjaman): izinkan koreksi pinjaman berjalan (T-PJ01)`.
T-PJ01/T-PJ02 masing-masing punya branch dari `dev`.

| ID | Prioritas | Ringkasan | Branch | Usaha | Status |
|----|-----------|-----------|--------|-------|--------|
| T-PJ01 | P1 | Koreksi/batal pinjaman mode BERJALAN | `feat/pinjaman-koreksi-berjalan` | M | ✅ |
| T-PJ02 | P2 | Cetak/ekspor Kartu Utang + Rekonsiliasi | `feat/pinjaman-cetak-kartu` | M | ✅ |
| T-PJ03 | P3 | Baris DIBATALKAN tidak direduksi opacity (ternary mati) | — | S | ⬜ |
| T-PJ04 | P3 | Typo "sisa pokok sisa pokok" di Kartu Utang | — | S | ⬜ |
| T-PJ05 | P3 | Tanggal bayar tanpa batas hari ini; label "Pokok awal" BERJALAN menyesatkan | — | S | ⬜ |
| T-PJ06 | P3 | Dashboard: outstanding pinjaman + peringatan angsuran jatuh tempo terlewat | — | M | ⬜ |
| T-PJ07 | P3 | Denda otomatis + akrual bunga (menunggu keputusan akuntan) | — | L | ⬜ |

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
  - Pinjaman yang sudah punya pembayaran aktif tetap tidak bisa dihapus
    (harus batalkan pembayaran dulu — pola yang sama dengan pencairan).
  - Audit integritas tidak menambah temuan baru akibat jalur ini; test reg +
    test baru untuk guard "belum tersentuh".
- **Implementasi (2026-12-09):** Opsi 1 — `hapusPinjamanBerjalan` (DB), channel
  `pinjaman:hapus`, tombol "Hapus pinjaman berjalan" di UI. Guard: mode
  BERJALAN, nol baris `pinjaman_bayar` (termasuk yang dibatalkan), tanpa jurnal
  tertaut, alasan ≥5 karakter; snapshot lengkap dicatat sebagai audit
  `PINJAMAN-HAPUS`. Tidak ada perubahan skema/`SCHEMA_VERSION`.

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

---

## Backlog (T-PJ03–T-PJ07)

- **T-PJ03** `PinjamanTab.tsx` ~L1554–1559: kedua cabang ternary menghasilkan
  className identik; baris DIBATALKAN tidak direduksi opacity seperti klaim
  komentarnya. Sederhanakan atau terapkan opacity.
- **T-PJ04** `PinjamanTab.tsx` ~L2316: caption "sisa pokok sisa pokok seluruh
  riwayat" — hapus dobel.
- **T-PJ05** (a) input "Tanggal bayar" pada form bayar tanpa `max=tanggalLokal()`
  (penolakan tanggal masa depan baru muncul dari server); (b) untuk mode
  BERJALAN, kolom "Pokok awal" menampilkan sisa pokok (header `pokok_awal` diisi
  sisa) — relabel atau tampilkan beda label bila `jurnal_pencairan_id` null.
- **T-PJ06** Dashboard tidak menampilkan outstanding pinjaman; tidak ada tanda
  angsuran lewat jatuh tempo (tunggakan) di daftar/dashboard.
- **T-PJ07** Keputusan akuntan diperlukan (lihat pertanyaan di bawah); setelah
  diputuskan, barulah desain fitur denda otomatis/akrual bunga.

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
