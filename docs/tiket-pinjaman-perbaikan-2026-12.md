# Tiket Perbaikan Pinjaman LPD — Desember 2026

Dokumen ini menindaklanjuti **`docs/audit-pinjaman-2026-12-11.md`**.
Fokusnya bukan menambah fitur baru, tetapi menutup temuan audit: kontrol
Saldo Awal 2050, kepatuhan akuntansi bunga/denda, koreksi data pinjaman
BERJALAN, dan konsistensi laporan/status.

Seri tiket: **T-PJ09–T-PJ17** (lanjutan seri T-PJ di
`docs/tiket-pinjaman-2026-12.md`). T-PJ07 yang sudah ada tetap menjadi payung
untuk keputusan akrual/denda; T-PJ10 di bawah ini menutup keputusan tersebut
dan implementasinya bila diperlukan.

Cara pakai: centang kolom Status saat mulai/selesai; kutip ID tiket di judul
commit, mis. `fix(pinjaman): koreksi Saldo Awal 2050 saat hapus BERJALAN (T-PJ09)`.

## Ringkasan

| ID | Prioritas | Ringkasan | Branch | Usaha | Status |
|----|-----------|-----------|--------|-------|--------|
| T-PJ09 | P1 | Hapus pinjaman BERJALAN harus menjaga/menjelaskan Saldo Awal 2050 | `fix/pinjaman-audit-2026-12` | M | ✅ |
| T-PJ10 | P1 | Keputusan dan penerapan basis bunga/denda: kas atau akrual | `docs/pinjaman-basis-bunga` | L | ⏸ |
| T-PJ11 | P1 | Koreksi `sisa_pokok_awal` pinjaman BERJALAN setelah ada pembayaran | `fix/pinjaman-audit-2026-12` | L | ✅ |
| T-PJ12 | P2 | Status Lunas/Aktif dan dashboard mengikuti seluruh angsuran | `fix/pinjaman-audit-2026-12` | M | ⬜ |
| T-PJ13 | P2 | Kartu Utang: saldo awal periode mengikuti tanggal pencairan | `fix/pinjaman-audit-2026-12` | M | ⬜ |
| T-PJ14 | P2 | Tolak akun bunga 5050 (tabrakan dengan akun denda) | `fix/pinjaman-audit-2026-12` | S | ⬜ |
| T-PJ15 | P2 | Kunci periode subledger pinjaman: default-tolak + konfirmasi + audit | `fix/pinjaman-audit-2026-12` | M | ✅ |
| T-PJ16 | P3 | Hardening API pustaka dan audit konsistensi jadwal | `fix/pinjaman-audit-2026-12` | M | ⬜ |
| T-PJ17 | P3 | Hitungan kecil, pesan UI, dan dokumentasi | `fix/pinjaman-audit-2026-12` | S | ⬜ |

Status: ⬜ belum · 🔶 berjalan · ✅ selesai · ⏸ menunggu keputusan · ⛔ batal.

Dependensi utama: **T-PJ10 → T-PJ11/T-PJ12** bila keputusan akrual;
**T-PJ09 → T-PJ11** untuk helper peringatan/koreksi Saldo Awal;
**T-PJ14 → T-PJ11** bila data lama 5050 perlu koreksi header. T-PJ15,
T-PJ16, dan T-PJ17 dapat dikerjakan independen. **T-PJ11 wajib memakai guard
periode tertutup dari T-PJ15** bila keduanya sudah ada.

## Pemetaan temuan audit → tiket

| Temuan audit | Tiket |
|---|---|
| P1-01 Hapus BERJALAN meninggalkan 2050 tanpa atribusi | T-PJ09 |
| P1-02 Bunga/denda basis kas, belum accrual (T-PJ07) | T-PJ10 |
| P1-03 `sisa_pokok_awal` BERJALAN tidak bisa dikoreksi setelah pembayaran | T-PJ11 |
| P2-01 Status Lunas/Aktif hanya melihat pokok | T-PJ12 |
| P2-02 Kartu Utang menampilkan saldo sebelum pencairan | T-PJ13 |
| P2-03 Akun bunga 5050 bertabrakan dengan denda | T-PJ14 |
| P2-04 Kunci periode/snapshot tidak mencakup subledger pinjaman | T-PJ15 |
| P3-01/P3-02/P3-05/P3-06 Hardening API, tanggal BERJALAN, audit jadwal | T-PJ16 |
| P3-03/P3-07/P3-08 Hitungan “jumlah pembayaran”, dokumen, pesan koreksi | T-PJ17 |
| P3-04 Dashboard menampilkan “sisa Rp 0” untuk tunggakan bunga | T-PJ12 |

## Aturan branch dan commit

- Branch dasar selalu **`dev`**; jangan commit di `main` (lihat `AGENTS.md`).
- Karena T-PJ09, T-PJ11–T-PJ17 banyak menyentuh file yang
  sama (`src/db/pinjaman.ts`, `usePinjamanTab.ts`, test, dan dokumen), gunakan
  **satu branch integrasi** `fix/pinjaman-audit-2026-12` dari `dev`.
  Satu tiket = satu commit; jangan campur beberapa tiket dalam satu commit.
- T-PJ10 (keputusan/dokumen) boleh memakai branch `docs/pinjaman-basis-bunga`.
  Bila keputusannya akrual dan implementasinya besar, pecah implementasi ke
  branch `feat/pinjaman-akrual-bunga` setelah keputusan.
- T-PJ15 **tidak** mengubah skema (hash subledger ditunda ke v2), jadi ikut
  branch integrasi. Bila v2 dikerjakan nanti, isolasi di branch tersendiri
  karena akan menambah tabel/kolom dan migrasi.
- Jangan push/merge ke `main` tanpa permintaan eksplisit.

## Definisi selesai (berlaku semua tiket)

- `npm run typecheck` lulus.
- `npm test` lulus; test baru ditambahkan untuk perilaku yang diubah.
- `npm run build` lulus.
- Tidak ada penghapusan/pelemahan assertion lama tanpa alasan.
- Perubahan skema (bila ada) menaikkan `SCHEMA_VERSION`, memperbarui
  `docs/skema.md`, dan menyertakan jalur backup/restore yang aman.
- Setiap perubahan data menulis audit yang memuat alasan, nilai lama/baru, dan
  `ref_type`/`ref_id` yang sesuai.
- Tidak ada jurnal yang diedit/dihapus; koreksi uang hanya lewat jurnal balik.
- Dokumen pengguna/pemeriksaan diperbarui bila perilaku atau istilah berubah.

## Non-goals seri

- Tidak merombak IA/sidebar Pinjaman; perubahan UI hanya modal/tombol/status
  yang diperlukan tiket.
- Tidak mengubah aturan posting jurnal, reversal, atau kunci periode untuk
  jurnal; T-PJ15 hanya menambah pengawasan subledger.
- Tidak menambah kolom/tabel kecuali T-PJ09 opsi 3, dengan `SCHEMA_VERSION`
  dan backup/restore. Hash subledger pinjaman (T-PJ15 v2) tidak dikerjakan di
  seri ini.
- Tidak mengubah `2050` menjadi akun bunga; 2050 tetap akun kontrol pinjaman.
- Tidak mengimplementasikan akrual bunga sebelum keputusan T-PJ10/T-PJ07.
- Tidak menghapus/mengedit jurnal atau `pinjaman_bayar` untuk “memperbaiki”
  data; koreksi uang tetap lewat jurnal balik.

## Urutan eksekusi yang disarankan

1. **T-PJ10** — minta keputusan akuntan lebih dulu. Ini menentukan apakah
   T-PJ11 (koreksi header + Saldo Awal) perlu menghitung bunga terutang atau
   tidak, dan apakah laporan harus menampilkan utang bunga.
2. **T-PJ09** — hentikan “cocok palsu” setelah hapus BERJALAN. Ini juga
   menyiapkan helper peringatan/koreksi Saldo Awal yang bisa dipakai T-PJ11.
3. **T-PJ11** — buka jalur koreksi `sisa_pokok_awal` setelah pembayaran.
4. **T-PJ12, T-PJ13, T-PJ14** — perbaikan laporan/status yang independen.
5. **T-PJ15** — guard default-tolak untuk aksi subledger di tahun tertutup;
   boleh paralel dengan 4 dan tidak menunggu skema.
6. **T-PJ16, T-PJ17** — hardening dan dokumentasi.

T-PJ10 berstatus ⏸ sampai ada keputusan. Tiket lain boleh dikerjakan tanpa
menunggu, tetapi **jangan mengimplementasikan akrual bunga** sebelum keputusan.

---

## T-PJ09 · Hapus pinjaman BERJALAN harus menjaga/menjelaskan Saldo Awal 2050

- **Prioritas:** P1 — dapat membuat Neraca 2050 dan laporan pinjaman
  saling bertentangan, sementara aplikasi tetap berkata “cocok”.
- **Temuan audit:** P1-01.
- **Area:**
  - `src/db/pinjaman.ts` — `hapusPinjamanBerjalan` (~L2258–2340).
  - `src/db/pinjamanRekonsiliasi.ts` — `rekonsiliasiGl2050` (~L316–338).
  - `src/db/integritas.ts` — ringkasan agregat (~L1949–1992).
  - `src/renderer/components/pinjaman/ModalHapusBerjalan.tsx`,
    `usePinjamanTab.ts` (`simpanHapusBerjalan`), `DetailPinjaman.tsx`.
  - `docs/panduan-pengguna.md`, `docs/panduan-pemeriksaan.md`,
    `docs/prinsip-akuntansi.md`.
- **Masalah:** `hapusPinjamanBerjalan` hanya menghapus baris `pinjaman` +
  `pinjaman_angsuran`. Tidak ada jurnal dan Saldo Awal 2050 tidak disentuh.
  Setelah pinjaman BERJALAN Rp 5.000.000 dihapus, GL 2050 tetap
  Rp 5.000.000, tetapi `rekonsiliasiGl2050` tetap `cocok` karena kelebihan
  2050 dianggap utang non-LPD. Pada kasus “salah ketik sisa pokok”, ini bisa
  menyesatkan: pengguna merasa pinjaman sudah hilang, padahal kewajiban masih
  ada di Neraca.
- **Batas desain:**
  - Jangan membuat jurnal koreksi otomatis yang mengubah ekuitas tanpa
    keputusan akuntan.
  - Jangan menghapus jurnal/pembayaran.
  - Jangan menambah kolom/tabel tanpa menaikkan `SCHEMA_VERSION`; opsi soft
    delete adalah follow-up, bukan default v1.
- **Opsi perbaikan (putuskan saat mulai):**
  1. **Wajib konfirmasi + peringatan (rekomendasi v1).**
     Modal hapus menampilkan `sisa_pokok_awal`, `saldoAwal2050`, dan
     `gl_2050` saat ini, serta peringatan: “Saldo Awal 2050 **tidak** berubah;
     koreksi lewat Wizard Saldo Awal bila pinjaman ini tidak pernah ada.”
     Tambah field konfirmasi
     + alasan; audit `PINJAMAN-HAPUS` menyimpan `konfirmasiSaldoAwal`,
     `saldoAwal2050SaatHapus`, dan `sisaPokokAwal`.
  2. **Temuan audit non-blok.**
     Tambah `PINJAMAN_HAPUS_SALDO_AWAL_BELUM_DIKOREKSI` bila ada
     `PINJAMAN-HAPUS` dan `gl_2050 > outstanding_pinjaman` minimal sebesar
     nilai snapshot, sampai ada koreksi Saldo Awal/pinjam pengganti. Pesan
     harus menyebut bahwa kelebihan 2050 bisa berasal dari utang non-LPD,
     jadi ini **peringatan periksa**, bukan vonis.
  3. **Soft delete/status DIBATALKAN (follow-up).**
     Pertahankan baris pinjaman agar 2050 tetap terjelaskan; kecualikan dari
     total aktif. Perlu perubahan skema, audit, dan migrasi. Jangan dikerjakan
     di v1 tanpa persetujuan.
- **Acceptance:**
  - Modal hapus menampilkan nominal dan konsekuensi 2050 secara eksplisit.
  - Hapus tanpa konfirmasi ditolak bila `sisa_pokok_awal > 0` dan
    `saldoAwal2050 > 0`; dengan konfirmasi + alasan, hapus berhasil.
  - Audit `PINJAMAN-HAPUS` memuat snapshot + konfirmasi Saldo Awal.
  - Tidak ada jurnal baru; GL 2050 tidak berubah; test menegaskan hal ini.
  - Aplikasi tidak lagi melaporkan “semua cocok” tanpa peringatan setelah
    hapus pinjaman yang masih tercermin di 2050.
  - Guard lama (pembayaran/jurnal) tetap utuh.
- **Test:**
  - Baru: `tests/pinjaman-hapus-2050.test.ts` — hapus dengan/tanpa
    konfirmasi, snapshot audit, GL tetap, peringatan/temuan muncul.
  - Regresi: `tests/pinjaman-hapus-berjalan.test.ts` (ubah assertion “tanpa
    temuan” menjadi assertion yang menyadari 2050), `tests/audit-pinjaman-regresi.test.ts`.
  - UI/e2e: modal hapus menampilkan peringatan; alasan wajib.
- **Dokumentasi:** panduan pengguna (langkah hapus + peringatan), panduan
  pemeriksaan (cara membaca `PINJAMAN-HAPUS` dan 2050), prinsip akuntansi
  (batas hard delete), skema (jika opsi 3).

---

## T-PJ10 · Keputusan dan penerapan basis bunga/denda: kas atau akrual

- **Prioritas:** P1 — kepatuhan akuntansi; bukan bug aritmetika.
- **Status:** ⏸ menunggu keputusan akuntan. **T-PJ07** tetap menjadi payung
  untuk denda otomatis; tiket ini fokus pada **basis pengakuan** bunga/denda.
- **Temuan audit:** P1-02.
- **Area:**
  - `src/db/pinjaman.ts` — `bayarAngsuranPinjaman`, `rincianPembayaranDariJurnal`.
  - `src/core/forms.ts`, `src/core/pinjamanMutasi.ts`, laporan
    `labaRugi`/`neraca`, `src/db/tutup.ts`, `src/db/tutupSnapshot.ts`.
  - `src/db/coa.ts` dan seed COA bila menambah akun utang bunga.
  - `docs/prinsip-akuntansi.md`, `docs/panduan-pengguna.md`,
    `docs/panduan-pemeriksaan.md`, `docs/skema.md`.
- **Masalah:** bunga baru diakui saat dibayar (`D 5063 / K kas`); tidak ada
  akun utang bunga (mis. 2055) dan tidak ada jurnal akrual di tutup buku.
  Aplikasi justru sudah accrual untuk utang usaha (`D BEBAN / K 2060`),
  sehingga basisnya tidak seragam. Pada tanggal laporan di antara dua
  angsuran, Beban Bunga dan Utang Bunga understated; laba/ekuitas overstated.
  Denda yang sudah terjadi tetapi belum dibayar juga tidak diakui.
- **Keputusan yang diminta (prasyarat):**
  1. Apakah bunga LPD diakui **basis kas** (saat dibayar) atau **akrual**
     (saat terutang)?
  2. Bila akrual: akun apa untuk utang bunga (mis. 2055), bagaimana rumus
     akrual (dari jadwal bunga per bulan? proporsional harian?), siapa yang
     membuat jurnal penyesuaian di tutup buku, dan bagaimana pembaliknya?
  3. Apakah denda diakrual saat jatuh tempo, atau tetap basis kas karena
     besarnya baru pasti saat kesepakatan/pembayaran?
- **Opsi A — tetapkan basis kas (dokumentasi, tanpa perubahan akuntansi):**
  - Tulis eksplisit di `docs/prinsip-akuntansi.md` dan panduan pengguna:
    bunga/denda diakui saat dibayar.
  - Tambah catatan di laporan Laba Rugi/Neraca atau panduan pemeriksaan:
    “Beban bunga pinjaman diakui saat pembayaran; tidak ada utang bunga
    akrual.”
  - Tutup T-PJ07 sebagai “basis kas sesuai kebijakan”.
  - Acceptance: dokumen konsisten; test source-scanning dokumentasi; tidak
    ada perubahan angka.
- **Opsi B — terapkan akrual:**
  - Tambah akun utang bunga (mis. `2055 UTANG BUNGA PINJAMAN`) yang boleh
    diposting; ikuti pola akun tambahan/seed dan `SCHEMA_VERSION` bila perlu.
  - Jurnal akrual periodik: `D 5063 BEBAN BUNGA PINJAMAN / K 2055 UTANG BUNGA`
    untuk bunga yang sudah terutang pada periode.
  - Saat pembayaran: `D 2050 (pokok) + D 2055 (bunga terutang) +
    D 5063 (bunga belum terutang, bila ada) + D 5050 (denda) / K kas`.
    Jangan mencatat bunga dua kali.
  - `rincianPembayaranDariJurnal` harus membaca 2055/5063 sebagai komponen
    bunga; laporan mutasi perlu memisahkan “bunga dibayar” dan “bunga
    terutang”.
  - Tutup buku: pastikan saldo 2055 dan 5063 konsisten; jangan membuat jurnal
    penutup yang mencampur beban dengan ekuitas. Snapshot/hash harus
    mencakup 2055.
  - Acceptance: pada tanggal laporan sebelum pembayaran, saldo 2055 = bunga
    terutang; 5063 = beban periode; saat pembayaran, 2055 berkurang dan tidak
    ada beban ganda; Neraca/Laba Rugi/Arus Kas konsisten; tutup buku lulus.
- **Non-goals:** jangan mengubah jurnal lama; jangan mengenakan pajak/biaya
  administrasi LPD tanpa tiket terpisah; jangan mengubah `2050` menjadi akun
  bunga.
- **Test:**
  - Opsi A: test dokumentasi + seluruh suite tetap lulus.
  - Opsi B: `tests/pinjaman-akrual.test.ts` — akrual satu bulan, pembayaran
    sebagian, pembayaran penuh, pembatalan, tutup buku, rekonsiliasi 2050,
    dan laporan; pastikan tidak ada double counting.
- **Dokumentasi:** semua dokumen di atas; tambahkan bagian “Basis pengakuan
  bunga dan denda”.
- **Catatan:** jangan implementasi Opsi B sebelum keputusan tertulis. Bila
  keputusan akrual, pecah implementasi menjadi sub-tiket (akun+form,
  akrual+tutup, laporan+test) agar review akuntan mudah.

---

## T-PJ11 · Koreksi `sisa_pokok_awal` pinjaman BERJALAN setelah ada pembayaran

- **Prioritas:** P1 — salah ketik sisa pokok dapat memblokir tutup buku.
- **Temuan audit:** P1-03.
- **Area:**
  - `src/db/pinjaman.ts` — fungsi baru `koreksiHeaderPinjamanBerjalan`
    (nama dapat disesuaikan) di dekat `koreksiJadwalSisaPinjaman`.
  - `src/main/validation.ts`, `src/main/ipc.ts` — channel
    `pinjaman:koreksi-header`.
  - `src/renderer/components/pinjaman/` — tombol/modal baru,
    `usePinjamanTab.ts`, `DetailPinjaman.tsx`.
  - `docs/panduan-pengguna.md`, `docs/panduan-pemeriksaan.md`,
    `docs/prinsip-akuntansi.md`.
- **Masalah:** pinjaman BERJALAN yang sudah punya pembayaran (termasuk yang
  sudah dibatalkan) tidak bisa dihapus dan `koreksiJadwalSisaPinjaman` hanya
  mengubah jadwal, bukan `sisa_pokok_awal`/`pokok_awal`. Salah ketik header
  menetap; outstanding dan rekonsiliasi 2050 ikut salah.
- **Batas desain:**
  - Jangan menghapus/mengedit jurnal atau `pinjaman_bayar`.
  - Jangan membuat jurnal koreksi “karangan” yang mengubah ekuitas tanpa
    keputusan akuntan. Gunakan jalur Saldo Awal resmi
    (`koreksiSaldoAwal`) atau tampilkan selisih yang harus diselesaikan.
  - Jangan mengubah `sisa_pokok_awal` tanpa menjaga total pokok jadwal dan
    outstanding.
- **Lingkup v1 (rekomendasi):**
  1. Koreksi `sisa_pokok_awal` (wajib) dan `kreditur`/`catatan` (opsional);
     `pokok_awal`/`tanggal_mulai` hanya bila benar-benar diperlukan dan
     dampaknya dijelaskan.
  2. Guard:
     - pinjaman BERJALAN (`jurnal_pencairan_id` null) dan status AKTIF;
     - alasan ≥5 karakter;
     - `0 < sisa_baru <= pokok_awal`;
     - `sisa_baru >= total pokok pembayaran aktif` (outstanding baru ≥ 0);
     - `sisa_baru >= Σ pokok baris terkunci` bila ada baris pengganti;
       bila sama, baris pengganti hanya boleh berupa bunga (pokok 0) dan harus
       disetujui operator;
     - baris terkunci (punya `pinjaman_bayar`, termasuk batal) tetap;
     - total pokok baris pengganti = `sisa_baru − Σ pokok baris terkunci`;
     - tidak ada lubang (baris dapat diganti harus di akhir, seperti T-PJ08);
     - bila tidak ada baris dapat diganti, hanya boleh bila total pokok baris
       terkunci = `sisa_baru`.
  3. Jadwal: setelah header berubah, gunakan modal T-PJ08 untuk membagi ulang
     baris sisa, atau sertakan tabel jadwal di modal yang sama. Jangan
     menyimpan header baru bila total jadwal belum cocok.
  4. Saldo Awal 2050:
     - tampilkan `GL 2050` vs `outstanding baru` vs `saldoAwal2050`;
     - bila perlu koreksi, arahkan ke Wizard Saldo Awal / `koreksiSaldoAwal`
       dengan guard rekonsiliasi;
     - sampai koreksi Saldo Awal selesai, tampilkan status “perlu koreksi
       2050” dan jangan menyatakan rekonsiliasi cocok.
  5. Audit `PINJAMAN-KOREKSI-HEADER <id>` berisi alasan, header lama/baru,
     jadwal lama/baru, outstanding, saldo 2050, dan `ref_type = 'pinjaman'`.
  6. IPC + validasi bentuk + API renderer + tombol detail; konfirmasi ulang
     bila ada pembayaran aktif.
- **Kasus khusus yang perlu diputuskan saat mulai:**
  - Pinjaman outstanding 0 tetapi masih ada angsuran bunga belum lunas:
    saat ini `koreksiJadwalSisaPinjaman` menolak `outstanding <= 0`.
    Rekomendasi: izinkan koreksi baris bunga yang belum dibayar dengan guard
    terpisah, atau jelaskan bahwa jalur ini hanya untuk pokok.
  - Pinjaman dengan semua baris terkunci: hanya boleh koreksi header bila
    total pokok terkunci = sisa baru; jika tidak, arahkan ke akuntan.
  - Pinjaman dengan pembayaran aktif `angsuran_id` NULL: tolak (alokasi
    ambigu), sama seperti T-PJ08.
- **Acceptance:**
  - BERJALAN dengan pembayaran aktif/canceled/partial dapat dikoreksi dari
    UI; setelah koreksi + Saldo Awal, outstanding, jadwal, dan rekonsiliasi
    2050 cocok.
  - Guard di atas menolak dengan pesan jelas; tidak ada perubahan data saat
    gagal.
  - Audit memuat snapshot lengkap; tidak ada jurnal baru/dihapus.
  - Tidak ada regresi T-PJ08 (baris terkunci tetap, total jadwal, audit).
- **Test:**
  - Baru: `tests/pinjaman-koreksi-header.test.ts` — delta naik/turun,
    pembayaran aktif, pembayaran dibatalkan, pembayaran sebagian, semua baris
    terkunci, jadwal tidak cocok, alasan kurang, outstanding 0 + bunga,
    rekonsiliasi 2050, audit.
  - Regresi: `tests/pinjaman-koreksi-jadwal.test.ts`,
    `tests/pinjaman-hapus-berjalan.test.ts`, `tests/audit-pinjaman-regresi.test.ts`.
- **Dokumentasi:** panduan pengguna (langkah koreksi header + batas Saldo
  Awal), panduan pemeriksaan (cara membaca `PINJAMAN-KOREKSI-HEADER`),
  prinsip akuntansi (koreksi header tidak mengubah jurnal; Saldo Awal lewat
  jalur resmi).

---

## T-PJ12 · Status Lunas/Aktif dan dashboard mengikuti seluruh angsuran

- **Prioritas:** P2 — dapat membuat operator berhenti membayar bunga.
- **Temuan audit:** P2-01, P3-04.
- **Area:**
  - `src/renderer/components/pinjaman/bantuan.ts` — `statusPinjamanTampil`.
  - `src/db/pinjaman.ts` — `ringkasanPinjamanDashboard`,
    `AngsuranLewatDashboard`.
  - `src/core/pinjamanRingkasan.ts` — `ringkasanPinjaman`,
    `angsuranPerluDibayar`.
  - `src/renderer/components/DashboardTab.tsx`,
    `RingkasanPinjaman.tsx`, `DaftarPinjaman.tsx`, `DetailPinjaman.tsx`.
  - Test: `tests/pinjaman-daftar-filter.test.ts`,
    `tests/pinjaman-ringkasan.test.ts`, `tests/t-pj06-dashboard-pinjaman.test.ts`.
- **Masalah:** `statusPinjamanTampil` mengembalikan `Lunas` hanya dari
  `outstanding === 0` (pokok). Jika pokok sudah lunas tetapi bunga belum,
  detail berkata “Lunas” padahal angsuran masih `SEBAGIAN`; dashboard tetap
  menghitungnya sebagai “pinjaman aktif”, dan peringatan jatuh tempo
  menampilkan “sisa Rp 0” karena hanya membawa `sisa_pokok`.
- **Keputusan definisi (rekomendasi):**
  - `Dibatalkan` bila status pinjaman DIBATALKAN.
  - `Lunas` hanya bila `outstanding === 0` **dan** semua angsuran berstatus
    LUNAS (atau tidak ada baris jadwal).
  - Selain itu `Aktif`; bila pokok 0 tetapi bunga belum, tampilkan label
    khusus “Pokok lunas, bunga belum” (boleh sebagai badge/anotasi) agar
    operator tidak bingung.
- **Lingkup:**
  1. Satukan definisi status di helper murni; gunakan di detail/daftar.
  2. Dashboard `jumlah_aktif` mengikuti definisi yang sama: jangan menghitung
     pinjaman Lunas sebagai aktif. Pinjaman pokok 0 + bunga belum tetap aktif.
  3. Tambah `sisa_bunga` pada `AngsuranLewatDashboard`; tampilkan total sisa
     atau dua komponen (“pokok Rp 0, bunga Rp X”) di peringatan.
  4. Selaraskan filter daftar: “Aktif” harus konsisten dengan status. Bila
     “Aktif” tetap berarti “tidak dibatalkan”, ganti labelnya atau tambah
     filter “Lunas”; jangan biarkan label dan isi bertentangan.
  5. Ringkasan “Perlu dibayar” tetap memakai status angsuran (sudah benar);
     pastikan angkanya sama dengan dashboard.
- **Acceptance:**
  - Pokok lunas + bunga belum → status bukan Lunas; dashboard tidak
    menghitungnya sebagai aktif penuh; peringatan menampilkan sisa bunga.
  - Semua angsuran LUNAS + outstanding 0 → Lunas; tidak dihitung aktif;
    tidak muncul di “Perlu dibayar”.
  - Pinjaman DIBATALKAN tetap Dibatalkan dan tidak dihitung.
  - Tidak ada perubahan angka pokok/GL; hanya status/tampilan.
- **Test:** tambah kasus pokok-lunas-bunga-belum, semua-lunas, DIBATALKAN,
  dan dashboard `sisa_bunga`; regresi ringkasan.
- **Dokumentasi:** panduan pengguna (arti status dan “Perlu dibayar”),
  panduan pemeriksaan (status Lunas vs angsuran).

---

## T-PJ13 · Kartu Utang: saldo awal periode mengikuti tanggal pencairan

- **Prioritas:** P2 — laporan periode lampau/sebelum pencairan menyesatkan.
- **Temuan audit:** P2-02.
- **Area:**
  - `src/core/pinjamanMutasi.ts` — `hitungMutasiPinjaman`,
    `MutasiPinjamanBulanan`, `MutasiPinjamanInput`.
  - `src/db/pinjaman.ts` — `laporanMutasiPinjaman` (kirim `tanggal_mulai`,
    `jurnal_pencairan_id`/sumber).
  - `src/renderer/components/pinjaman/LaporanPinjaman.tsx`,
    `src/features/export/workbooks.ts` (HTML/PDF), test `db-16e`.
- **Masalah:** `hitungMutasiPinjaman` memakai `sisa_pokok_awal − pokok sebelum
  periode` dan tidak memakai `tanggal_mulai`. Pinjaman yang dicairkan
  15 Juni 2025 tetap menampilkan saldo Rp 10.000.000 pada laporan Mei 2025;
  pada bulan pencairan, saldo awal juga langsung penuh, bukan 0 + mutasi
  pencairan.
- **Rancangan (rekomendasi):**
  - Tambah sumber pinjaman pada input mutasi: `PENCAIRAN` (punya
    `jurnal_pencairan_id`) atau `BERJALAN`.
  - Untuk PENCAIRAN:
    - periode yang berakhir sebelum `tanggal_mulai`: saldo awal/akhir 0,
      tanpa baris pembayaran;
    - bulan pencairan: saldo awal = 0 (bila periode mulai sebelum tanggal
      pencairan) dan tambahkan komponen `pencairan` sebesar `sisa_pokok_awal`
      pada tanggal `tanggal_mulai`; `saldo_akhir = saldo_awal + pencairan −
      pokok`.
    - Tambah field `pencairan` (dan `total_pencairan`) pada hasil bulanan/
      ringkasan; tampilkan di layar dan PDF.
  - Untuk BERJALAN:
    - `sisa_pokok_awal` adalah snapshot saat pencatatan; sebelum
      `tanggal_mulai`, tampilkan 0 atau beri catatan “saldo awal tercatat”;
      jangan menampilkan saldo penuh tanpa penjelasan.
  - Jaga rantai `saldo_awal`/`saldo_akhir`, `outstanding`, dan total
    pokok/bunga/denda/kas tetap sama.
- **Acceptance:**
  - Laporan sebelum pencairan = 0/empty state jelas.
  - Bulan pencairan menampilkan pencairan dan saldo akhir yang benar.
  - Bulan berikutnya berantai; total pembayaran dan outstanding tidak berubah.
  - Cetak/PDF menampilkan angka yang sama dengan layar.
  - BERJALAN tidak menampilkan saldo historis fiktif tanpa catatan.
- **Test:** perbarui `tests/db-16e-pinjaman-mutasi.test.ts` (fixture mulai
  2 Jan akan berubah: Jan harus memuat pencairan), tambah kasus periode
  sebelum pencairan, bulan pencairan, dan BERJALAN; test builder HTML/PDF.
- **Dokumentasi:** panduan pengguna (cara membaca Kartu Utang), panduan
  pemeriksaan (saldo awal periode), `docs/skema.md` model pinjaman.

---

## T-PJ14 · Tolak akun bunga 5050 (tabrakan dengan akun denda)

- **Prioritas:** P2 — denda bisa dihitung sebagai bunga dan membuat LUNAS palsu.
- **Temuan audit:** P2-03.
- **Area:**
  - `src/db/pinjaman.ts` — `buatPinjaman`, `bayarAngsuranPinjaman`,
    `rincianPembayaranDariJurnal`.
  - `src/renderer/components/pinjaman/usePinjamanTab.ts` — `bungaList`.
  - `src/db/integritas.ts` — temuan data lama.
  - Test pinjaman.
- **Masalah:** `buatPinjaman` menerima semua BEBAN aktif sebagai
  `akun_bunga`, termasuk 5050 BIAYA LAIN-LAIN. Denda default juga 5050.
  `rincianPembayaranDariJurnal` memprioritaskan `kode === akunBunga` sebagai
  bunga, sehingga denda 5050 dihitung sebagai bunga; angsuran bisa LUNAS
  meski bunga belum dibayar.
- **Lingkup:**
  1. Tolak `akun_bunga === AKUN_DENDA_PINJAMAN_DEFAULT` (5050) di
     `buatPinjaman` dan `simpanPinjamanLpd`, dengan pesan yang menyarankan
     5063 BEBAN BUNGA PINJAMAN.
  2. Keluarkan 5050 dari `bungaList` UI (atau tampilkan nonaktif dengan
     alasan).
  3. Data lama dengan `akun_bunga = 5050`: tambah temuan audit
     `PINJAMAN_AKUN_BUNGA_DENDA` (non-blok) yang menjelaskan risiko
     klasifikasi. Jangan mengubah `akun_bunga` otomatis karena jurnal lama
     tetap memakai 5050; arahkan ke akuntan/T-PJ11 untuk koreksi header.
  4. Bila T-PJ11 tersedia, izinkan ganti `akun_bunga` dengan audit; jelaskan
     bahwa pembayaran lama tetap perlu reklasifikasi manual bila perlu.
- **Acceptance:**
  - Pinjaman baru dengan akun bunga 5050 ditolak; UI tidak menawarkannya.
  - Pinjaman normal 5063 tetap lulus.
  - Data lama 5050 muncul sebagai temuan; tidak ada perubahan otomatis.
  - Test: buat pinjaman 5050 ditolak; UI list; audit finding untuk data lama.
- **Dokumentasi:** panduan pengguna (pilih akun bunga 5063), panduan
  pemeriksaan (temuan `PINJAMAN_AKUN_BUNGA_DENDA`), prinsip akuntansi
  (5050 untuk denda, 5063 untuk bunga).

---

## T-PJ15 · Kunci periode subledger pinjaman: default-tolak + konfirmasi + audit

- **Prioritas:** P2 — laporan periode tertutup bisa berubah tanpa peringatan.
- **Temuan audit:** P2-04.
- **Keputusan desain (2026-12-12):** **default-tolak, bukan tolak mutlak.**
  Aksi subledger yang menyentuh tahun tertutup ditolak kecuali operator
  menyalakan konfirmasi “koreksi periode tertutup” + alasan; setiap override
  menulis audit `PINJAMAN-PERIODE-TERTUTUP`. **Hash subledger per tahun tidak
  dikerjakan di seri ini** (dipindah ke v2, lihat “Ditunda”).
  Alasan memilih ini: larangan mutlak mendorong operator memalsukan
  `tanggal_mulai` agar lolos (data jadi salah dan guard tidak berguna), dan
  mencabut kemampuan atribusi 2050 lama yang justru dibutuhkan T-PJ09;
  sedangkan hash menambah tabel/kolom, `SCHEMA_VERSION`, migrasi, dan
  backup/restore untuk manfaat yang tidak sepadan. Yang wajib dijamin bukan
  “laporan beku”, melainkan **tidak ada perubahan senyap**.
- **Area:**
  - `src/db/pinjaman.ts` — `simpanPinjamanLpd` (cabang BERJALAN),
    `koreksiJadwalSisaPinjaman`, `hapusPinjamanBerjalan`; tipe
    `OpsiSimpanPinjamanLpd`, `KoreksiJadwalSisaPinjamanInput`,
    `HapusPinjamanBerjalanInput`.
  - `src/core/periode.ts` — **pakai ulang** `isPeriodeTerkunci` dan
    `validasiSimpanLonggar` yang sudah ada; jangan membuat konsep “tahun
    tertutup” baru.
  - `src/renderer/components/pinjaman/` — `LangkahDataPinjaman.tsx`,
    `LangkahPeriksa.tsx`, `WizardPinjaman.tsx`, `ModalKoreksiJadwal.tsx`,
    `ModalHapusBerjalan.tsx`, `usePinjamanTab.ts`.
  - `src/main/validation.ts`, `src/main/ipc.ts` — field konfirmasi baru.
  - `src/db/integritas.ts` — temuan non-blok opsional (langkah 5).
  - `docs/panduan-pengguna.md`, `docs/panduan-pemeriksaan.md`,
    `docs/prinsip-akuntansi.md`.
- **Masalah:** hash snapshot tutup buku hanya mencakup `jurnal` +
  `jurnal_baris` (`src/db/tutupSnapshot.ts` L120–170). Tiga aksi subledger
  pinjaman tidak membuat jurnal, sehingga tidak terlihat oleh kunci periode
  maupun snapshot:

  | Aksi | Bikin jurnal | Dicek kunci periode | Terdeteksi snapshot |
  |---|---|---|---|
  | `simpanPinjamanLpd` PENCAIRAN | ya | ya | ya |
  | `bayarAngsuranPinjaman` / pembatalan | ya | ya | ya |
  | `simpanPinjamanLpd` **BERJALAN** | tidak | **tidak** | **tidak** |
  | `koreksiJadwalSisaPinjaman` | tidak | **tidak** | **tidak** |
  | `hapusPinjamanBerjalan` | tidak | **tidak** | **tidak** |

  Dampaknya terbatas pada laporan subledger: Kartu Utang, daftar outstanding
  per periode, atribusi Saldo Awal 2050, dan `rekonsiliasiGl2050`. Jurnal,
  GL, Laba Rugi, Neraca, dan laba ditahan **tidak berubah** karena aksi ini
  tidak memposting jurnal.
- **Aturan guard (berlaku di ketiga fungsi):**
  1. Tentukan tanggal acuan aksi:
     - BERJALAN baru: `tanggal_mulai`;
     - `koreksiJadwalSisaPinjaman`: baris yang **diganti** (bukan yang
       terkunci) — guard aktif bila ada `jatuh_tempo` di tahun tertutup;
     - `hapusPinjamanBerjalan`: `pinjaman.tanggal_mulai`. Bila T-PJ13 belum
       selesai, Kartu Utang masih menampilkan saldo di semua periode, jadi
       guard aktif bila sudah ada tahun tertutup.
  2. Bila `isPeriodeTerkunci(tanggalAcuan, listTutupBuku(db))` dan override
     belum diberikan: kembalikan `boleh: false` + `perluKonfirmasi: true`
     dengan pesan yang menyebut tahun tertutup dan menjelaskan bahwa
     perubahan hanya menyentuh subledger pinjaman, bukan jurnal.
  3. Override hanya lewat field eksplisit `konfirmasiPeriodeTertutup: true`
     + `alasanPeriodeTertutup` ≥ 5 karakter. Jangan memakai `alasan` umum
     atau `alasanPeringatan` jurnal sebagai fallback diam-diam.
  4. Saat override dipakai, tulis audit `PINJAMAN-PERIODE-TERTUTUP <id>`
     berisi aksi, tahun acuan, `tanggal_mulai`, nilai lama/baru, dan alasan;
     `ref_type = 'pinjaman'`.
  5. (Opsional, non-blok) `auditIntegritas` menampilkan ringkasan override
     terakhir per tahun agar pemeriksa bisa menelusuri. Bila dibuat, masukkan
     ke `TEMUAN_KONTROL_NON_BLOK`; jangan memblokir tutup buku.
  6. **Jangan** memajukan/mengubah `tanggal_mulai` untuk lolos guard.
     Tanggal yang dipalsukan merusak jadwal, Kartu Utang, dan T-PJ13.
- **Batas yang harus jujur didokumentasikan:** laporan pinjaman periode
  tertutup **tidak** menjadi immutable. Yang dijamin: perubahan apa pun
  meninggalkan audit dan tidak terjadi diam-diam. Jangan menulis di dokumen
  bahwa laporan 2023 bisa direproduksi persis dari snapshot.
- **Acceptance:**
  - Membuat BERJALAN dengan `tanggal_mulai` di tahun tertutup **ditolak**
    tanpa konfirmasi; dengan konfirmasi + alasan berhasil dan menulis audit.
  - `koreksiJadwalSisaPinjaman` yang mengganti baris bertahun tertutup
    ditolak tanpa konfirmasi; yang hanya menyentuh baris tahun terbuka lolos
    tanpa konfirmasi.
  - `hapusPinjamanBerjalan` untuk pinjaman bertahun tertutup ditolak tanpa
    konfirmasi.
  - Aksi di tahun terbuka tidak berubah perilakunya dan tidak memunculkan
    konfirmasi.
  - Jurnal, GL, 2050, dan laporan keuangan tidak berubah karena guard ini;
    tidak ada kolom/tabel/`SCHEMA_VERSION` baru.
- **Test:**
  - Baru: `tests/pinjaman-periode-tertutup.test.ts` — matriks 3 aksi ×
    (tahun tertutup, tahun terbuka) × (tanpa konfirmasi, dengan konfirmasi,
    alasan < 5 karakter), plus audit dan regresi 2050.
  - Regresi: `tests/pinjaman-koreksi-jadwal.test.ts`,
    `tests/pinjaman-hapus-berjalan.test.ts`, test tutup buku.
- **Dokumentasi:** batas kunci periode (hanya jurnal yang dikunci keras;
  subledger = izin dengan alasan + audit), cara membaca
  `PINJAMAN-PERIODE-TERTUTUP`, dan peringatan agar tidak memalsukan
  `tanggal_mulai`.
- **Ditunda (v2):** hash subledger pinjaman (header + jadwal) per tahun.
  Bila nanti dibutuhkan: tabel/hash baru, `SCHEMA_VERSION`, migrasi,
  backup/restore, dan perbandingan di `tutupBuku`/`auditIntegritas`. Jangan
  dikerjakan sebelum ada kebutuhan audit formal atau pemakaian multi-operator.
- **Ketergantungan:** T-PJ11 wajib memakai guard yang sama untuk koreksi
  header; sediakan helper bersama agar T-PJ11 tidak menduplikasi logika.

---

## T-PJ16 · Hardening API pustaka dan audit konsistensi jadwal

- **Prioritas:** P3 — bukan jalur UI normal, tetapi melemahkan klaim kontrol.
- **Temuan audit:** P3-01, P3-02, P3-05, P3-06.
- **Area:**
  - `src/db/pinjaman.ts` — `buatPinjaman`, `validasiJurnalPembayaran`,
    `tautkanPembayaran`, `simpanPinjamanLpd`.
  - `src/db/integritas.ts`, `src/db/tutup.ts` (daftar temuan).
  - `src/main/validation.ts` bila bentuk input berubah.
- **Lingkup:**
  1. **Validasi jurnal pencairan di `buatPinjaman`** (API pustaka):
     - debit neto akun `is_kas` = `pokok_awal`;
     - kredit neto 2050 = `pokok_awal`;
     - tidak ada akun lain yang tidak diharapkan (atau minimal total
       debit/kredit lain = 0);
     - tanggal jurnal = `tanggal_mulai` (bila disepakati);
     - akun kas jurnal = `akun_kas` pinjaman.
     Jalur UI `simpanPinjamanLpd` tetap memakai builder yang sama.
  2. **Validasi `tautkanPembayaran`**:
     - `bunga >= 0`, `denda >= 0` (pokok sudah >0);
     - tolak jurnal dengan kredit ke akun bunga/denda;
     - batasi jenis jurnal yang boleh (HUTANG/penanda `PINJAMAN_BAYAR`);
       tolak SALDO_AWAL/PANJAR/TRANSFER;
     - tetap izinkan data lama yang sudah tertaut? Bila perlu, hanya blokir
       tautan baru; data lama ditangani temuan audit.
  3. **Tanggal BERJALAN**:
     - tolak `tanggal_mulai` masa depan di `buatPinjaman`/`simpanPinjamanLpd`
       (kecuali ada opsi eksplisit), dengan `sekarang` untuk test.
  4. **Audit konsistensi jadwal**:
     - temuan non-blok `PINJAMAN_JADWAL_TIDAK_SESUAI`: total pokok jadwal ≠
       `sisa_pokok_awal`, `tenor_bulan` ≠ jumlah baris, atau pinjaman aktif
       tanpa baris jadwal;
     - masukkan ke `TEMUAN_KONTROL_NON_BLOK` bila tidak memblokir tutup buku;
       bila ingin memblokir, jelaskan alasannya.
- **Acceptance:**
  - Jurnal pencairan `D 4008 / K 2050` ditolak; `D kas / K 2050` diterima.
  - Jurnal pembayaran dengan bunga/denda negatif ditolak.
  - BERJALAN bertanggal besok ditolak di service.
  - Data dengan jadwal kurang/tenor salah memunculkan temuan; data normal
    tidak.
  - Jalur UI normal tidak berubah.
- **Test:**
  - `tests/pinjaman-hardening.test.ts` (baru) untuk semua guard;
  - `tests/audit-pinjaman-regresi.test.ts` untuk temuan jadwal;
  - regresi `tests/db-16d-pinjaman-bayar.test.ts`,
    `tests/pinjaman.test.ts`, `tests/pinjaman-koreksi-jadwal.test.ts`.
- **Dokumentasi:** `docs/skema.md` (validasi jurnal), `docs/prinsip-akuntansi.md`
  (batas API pustaka), `docs/panduan-pemeriksaan.md` (temuan jadwal).

---

## T-PJ17 · Hitungan kecil, pesan UI, dan dokumentasi

- **Prioritas:** P3 — tidak mengubah uang, tetapi mengurangi kebingungan.
- **Temuan audit:** P3-03, P3-07, P3-08.
- **Area:**
  - `src/core/pinjamanMutasi.ts` — `jumlah_pembayaran`.
  - `src/renderer/components/pinjaman/LaporanPinjaman.tsx` — teks cicilan.
  - `src/renderer/components/pinjaman/usePinjamanTab.ts` — pesan jumlah
    baris koreksi.
  - `docs/skema.md`, `docs/prinsip-akuntansi.md`,
    `docs/tiket-pinjaman-2026-12.md`, `docs/panduan-pengguna.md`,
    `docs/panduan-pemeriksaan.md`.
- **Lingkup:**
  1. `jumlah_pembayaran` hanya menghitung pembayaran aktif, bukan baris
     reversal. Tambahkan flag `dibatalkan` pada data mutasi bila perlu, atau
     hitung dari pasangan jurnal asli/reversal. UI “dibayar dalam N catatan”
     tidak boleh muncul untuk pembayaran yang sudah dibatalkan.
  2. Pesan sukses koreksi jadwal memakai
     `terkunci.length + jadwal.length`, bukan `keAwal + jadwal.length`.
  3. Dokumen:
     - `docs/skema.md`: pembayaran bunga/denda saja **boleh** tanpa debit
       2050; jelaskan pengecualian `konteks: PINJAMAN_BAYAR`.
     - `docs/prinsip-akuntansi.md` + T-PJ08: “laporan periode lampau tidak
       berubah” dibatasi ke jurnal/outstanding/Neraca; laporan jadwal vs
       realisasi dapat berubah karena rencana diganti.
     - T-PJ01: jelaskan bahwa hapus hanya untuk pinjaman belum tersentuh;
       pembayaran yang sudah dibatalkan tetap mengunci; arahkan ke T-PJ09/
       T-PJ11 untuk kasus lain.
     - Panduan pengguna/pemeriksaan: tambahkan peringatan Saldo Awal 2050
       pada hapus (lihat T-PJ09) dan cara membaca `PINJAMAN-KOREKSI-HEADER`.
- **Acceptance:**
  - Satu pembayaran dibatalkan → `jumlah_pembayaran = 0`/tidak tampil
    “2 catatan”.
  - Pesan koreksi sesuai `tenor_bulan` baru untuk `ke` tidak kontigu.
  - Dokumen tidak lagi menyatakan aturan yang bertentangan dengan kode.
  - Test source-scanning dokumentasi diperbarui.
- **Test:** `tests/db-16e-pinjaman-mutasi.test.ts` (pembatalan),
  `tests/pinjaman-koreksi-jadwal.test.ts` (pesan), test dokumentasi yang ada.
- **Dokumentasi:** seluruh dokumen di atas.

---

## Lampiran: checklist verifikasi akhir

Sebelum menutup seri T-PJ09–T-PJ17:

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `node --test e2e/pinjaman.test.mjs` (untuk tiket UI)
- [ ] Semua temuan P1/P2 di `docs/audit-pinjaman-2026-12-11.md` punya tiket
      atau alasan tertulis bila ditunda.
- [ ] Tidak ada perubahan di `main`; semua commit di `dev`/branch kerja.
- [ ] Setiap tiket menulis audit dan test regresi.
- [ ] Dokumen pengguna tidak menyebut tombol/alur yang belum ada.
- [ ] Bila T-PJ10 memilih akrual, keputusan akuntan tertulis disimpan sebelum
      implementasi.
