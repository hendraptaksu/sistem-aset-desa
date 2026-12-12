# Audit Fitur Pinjaman LPD — 11 Desember 2026

**Status:** audit baca-saja (tidak ada perubahan kode/data).
**Tindak lanjut:** tiket perbaikan ada di
**`docs/tiket-pinjaman-perbaikan-2026-12.md`** (T-PJ09–T-PJ17).
**Cakupan:** `src/db/pinjaman.ts`, `src/db/pinjamanRekonsiliasi.ts`,
`src/core/pinjaman*.ts`, `src/core/forms.ts`, `src/core/posting.ts`,
IPC pinjaman, renderer `components/pinjaman/*`, laporan/ekspor, skema,
dokumen prinsip, dan test pinjaman.
**Tidak diaudit:** kesesuaian nominal dengan perjanjian LPD asli, rekening
koran/bank, kewajiban perpajakan, dan keputusan kebijakan akrual (masih
menunggu akuntan — T-PJ07).

---

## 1. Kesimpulan

**Aritmetika inti: aman.** Tidak ada floating point untuk uang, semua nominal
integer sen, total jadwal dijaga tepat, pembulatan hanya di baris terakhir,
outstanding selalu diturunkan dari jurnal, dan jurnal selalu seimbang.
Test suite penuh lulus, termasuk stress test acak untuk pembayaran, pembatalan,
rekonsiliasi, dan koreksi jadwal.

**Kepatuhan akuntansi dan kontrol: belum sepenuhnya aman.** Arsitektur
double-entry, kontrol akun 2050, reversal, audit trail, dan rekonsiliasi sudah
baik. Namun ada **2 temuan P1** dan **5 temuan P2** yang dapat membuat laporan
menyesatkan atau kontrol subledger hilang, meskipun jurnal tidak rusak.

| Tingkat | Jumlah | Ringkasan |
|---|---|---|
| P1 | 2 | Bunga/denda masih basis kas; pinjaman BERJALAN yang sudah punya pembayaran tidak bisa dikoreksi `sisa_pokok_awal`-nya |
| P2 | 5 | Hapus BERJALAN tidak memverifikasi sisa 2050; status “Lunas/aktif” hanya melihat pokok; Kartu Utang menampilkan saldo sebelum tanggal pencairan; akun bunga 5050 bertabrakan dengan denda; kunci periode tidak mencakup subledger pinjaman |
| P3 | 8 | Hardening API pustaka, hitungan “jumlah pembayaran”, tampilan sisa di dashboard, validasi tanggal BERJALAN, audit total jadwal, dan inkonsistensi dokumen |

**Jawaban langsung:**

- **Aman dari kesalahan hitung aritmetika?** Ya, untuk penjumlahan,
  pembulatan, tanggal, dan penurunan saldo dari jurnal.
- **Aman dari kesalahan hitung semantik/klasifikasi?** Belum. Temuan P1-02,
  P1-03, P2-01, P2-02, P2-03, dan P2-05 dapat menghasilkan angka yang secara
  aritmetika benar tetapi secara akuntansi menyesatkan.
- **Sesuai prinsip akuntansi?** Untuk double-entry, historical cost, kontrol
  akun, konsistensi, dan audit trail: ya. Untuk **accrual/matching** dan
  **kontrol subledger saat hapus**: belum.

---

## 2. Bukti pengujian

Dijalankan dari root repo pada branch `dev`:

| Perintah | Hasil |
|---|---|
| `npm test` | 106 file, **1.505 test lulus** |
| `npm run typecheck` | lulus |
| `npm run build` | lulus |
| 8 file test pinjaman inti (pembuatan, bayar, mutasi, rekonsiliasi, koreksi, hapus, pembatalan, regresi) | 118 test lulus |
| Stress generator jadwal (5.000 kombinasi target/tenor) | total pokok selalu tepat |
| Stress pembayaran/cicilan/pembatalan/rekonsiliasi (200 skenario acak) | header = mutasi = rekonsiliasi GL 2050; audit integritas bersih |
| Stress koreksi jadwal (300 skenario acak, 271 yang memenuhi guard) | outstanding tidak berubah; total pokok jadwal = `sisa_pokok_awal` |

Angka “1.505 test” adalah kondisi saat audit; jumlah dapat berubah bila ada
test baru.

---

## 3. Yang sudah benar (jangan diubah tanpa alasan)

1. **Double-entry konsisten.**
   - Pencairan: **D kas/bank / K 2050**.
   - Pembayaran: **D 2050 (pokok) + D akun bunga + D 5050 (denda) / K kas**.
   - Pembatalan: jurnal balik pada tanggal asli, bukan hapus jurnal.
2. **Jurnal adalah satu-satunya sumber angka.** `pinjaman_bayar` hanya
   menyimpan link; nominal pokok/bunga/denda/kas dibaca dari `jurnal_baris`.
   Tidak ada kolom saldo berjalan.
3. **Outstanding diturunkan saat baca**:
   `sisa_pokok_awal − pokok pembayaran aktif`. Pembatalan mengurangi lewat
   reversal, bukan menghapus histori.
4. **Integer sen, tanpa floating point.** Pembulatan jadwal otomatis ke Rupiah
   penuh; sisa pembulatan masuk baris terakhir; total selalu tepat.
5. **Aritmetika tanggal aman.** `tambahBulanUtc` memakai UTC dan menjepit akhir
   bulan (31 Jan + 1 bulan → 28/29 Feb), tidak bergantung zona waktu.
6. **Guard pembayaran kuat.** Pokok melebihi sisa ditolak; bunga melebihi sisa
   wajib konfirmasi + alasan; cicilan sebagian didukung; satu jurnal hanya boleh
   ditautkan sekali; satu angsuran boleh menerima banyak pembayaran.
7. **Rekonsiliasi 2050 vs jadwal** memakai jurnal yang tertaut saja, bukan
   saldo total 2050; saldo awal BERJALAN dibaca dari GL `SALDO_AWAL`, bukan dari
   salinan `sisa_pokok_awal`.
8. **Klasifikasi arus kas benar.** Pokok pinjaman = PENDANAAN; bunga/denda =
   OPERASI. Pembatalan pada tanggal asli membuat arus kas neto nol.
9. **Atomicity.** Posting jurnal + insert pinjaman/pembayaran + audit berada
   dalam satu transaksi. Bila audit gagal, jurnal ikut batal.
10. **Audit trail.** `PINJAMAN-CREATE`, `PINJAMAN-PENCAIRAN`,
    `PINJAMAN-BAYAR`, `PINJAMAN-BAYAR-BATAL`, `PINJAMAN-BATAL`,
    `PINJAMAN-JADWAL-KOREKSI`, dan `PINJAMAN-HAPUS` tercatat.
11. **Reversal generik diblokir** untuk jurnal yang tertaut pinjaman; koreksi
    hanya lewat modul Pinjaman.
12. **Laporan layar dan PDF memakai sumber angka yang sama**
    (`laporanMutasiPinjaman`), sehingga tidak ada selisih layar vs cetak.

---

## 4. Temuan

### P2-05 — Hapus pinjaman BERJALAN tidak memverifikasi sisa 2050 (turun dari P1-01)

**Klarifikasi penting**

2050 adalah akun gabungan untuk pinjaman LPD dan utang non-LPD. Menghapus
baris subledger pinjaman **tidak seharusnya** mengubah jurnal/2050. Jadi
temuan ini **bukan** “hapus selalu salah”. Yang menjadi temuan adalah:

- setelah hapus, tidak ada verifikasi/peringatan apakah sisa 2050 yang
  tertinggal memang utang non-LPD yang sah, atau berasal dari Saldo Awal yang
  ikut salah saat pinjaman dicatat;
- `rekonsiliasiGl2050` hanya memeriksa **kekurangan**, sehingga kelebihan 2050
  selalu dianggap “cocok” dan tidak bisa membedakan dua kondisi itu;
- fitur ini dipakai untuk “salah ketik sisa pokok”, sehingga kasus Saldo Awal
  ikut salah adalah skenario yang realistis, bukan hipotetis.

**Kapan aman / kapan bermasalah**

- **Aman:** Saldo Awal 2050 sudah benar; pinjaman yang dihapus adalah duplikat
  atau salah alokasi; sisa 2050 memang utang non-LPD. Dalam kondisi ini
  menghapus subledger justru membersihkan atribusi yang salah dan GL tidak
  boleh berubah.
- **Bermasalah:** Saldo Awal 2050 ikut salah karena mengikuti
  `sisa_pokok_awal` yang salah. Hapus subledger tidak menghapus kewajiban di
  GL; sisa 2050 menjadi tidak terjelaskan, dan aplikasi tetap “cocok”.

**Bukti kode**

- `hapusPinjamanBerjalan` hanya menghapus baris `pinjaman` + `pinjaman_angsuran`
  (cascade), tanpa jurnal dan tanpa menyentuh Saldo Awal:
  `src/db/pinjaman.ts` fungsi `hapusPinjamanBerjalan` (~L2258–2329).
- `rekonsiliasiGl2050` sengaja hanya melaporkan **kekurangan** GL, bukan
  kelebihan; kelebihan dianggap utang non-LPD:
  `src/db/pinjamanRekonsiliasi.ts` (~L316–338) dan
  `src/db/integritas.ts` (~L1949–1992).
- Test justru mengunci perilaku ini: setelah hapus, `auditIntegritas` harus
  `ok: true, temuan: []` — `tests/pinjaman-hapus-berjalan.test.ts` (~L92–146).

**Reproduksi**

1. Saldo Awal 2050 kredit Rp 5.000.000; anggap seluruhnya milik pinjaman LPD
   yang dicatat dengan `sisa_pokok_awal` salah (mis. seharusnya Rp 3.000.000).
2. Buat pinjaman BERJALAN Rp 5.000.000, tanpa pembayaran.
3. Hapus pinjaman dengan alasan “salah input”, lalu buat ulang pinjaman
   BERJALAN Rp 3.000.000.
4. Hasil: daftar pinjaman Rp 3.000.000, tetapi Neraca 2050 tetap
   Rp 5.000.000; `rekonsiliasiGl2050` mengembalikan `gl_2050 = 5.000.000`,
   `outstanding_pinjaman = 3.000.000`, `kekurangan = 0`, `cocok = true`;
   `auditIntegritas` tetap `ok: true`. Selisih Rp 2.000.000 tidak terjelaskan.

**Dampak/risiko**

- Bila Saldo Awal 2050 memang benar dan kelebihan Rp 2.000.000 adalah utang
  non-LPD, hasil di atas **tidak salah**. Aplikasi memang tidak boleh
  mengubah GL hanya karena subledger dihapus.
- Risikonya adalah operator menganggap “hapus pinjaman” sekaligus
  “menghapus kewajiban”, padahal GL tidak berubah. Pada kasus salah ketik
  sisa pokok, sisa 2050 yang salah bisa tertinggal tanpa peringatan.
- Ini adalah **gap kontrol/UX dan keterlacakan**, bukan kepastian salah saji.
  Karena itu severity diturunkan dari P1 ke P2.

**Rekomendasi**

- Tambahkan peringatan/pernyataan di modal hapus: “Saldo Awal 2050 **tidak**
  berubah. Hapus ini hanya membersihkan subledger pinjaman. Jika Saldo Awal
  2050 ikut salah, koreksi lewat Wizard Saldo Awal 2050.”
- Minta konfirmasi eksplisit: “Saya sudah memeriksa bahwa sisa 2050 yang
  tertinggal adalah utang non-LPD / pinjaman lain.” Simpan di audit
  `PINJAMAN-HAPUS`.
- Opsional: tampilkan informasi non-blok “2050 GL Rp X, outstanding pinjaman
  Rp Y, selisih Rp Z” setelah hapus; jangan menyebutnya temuan keras karena
  selisih bisa sah.
- Alternatif jangka panjang: soft delete/status DIBATALKAN untuk BERJALAN
  (butuh perubahan skema), agar baris subledger tetap menjelaskan 2050.
- Test baru: hapus pinjaman BERJALAN, lalu pastikan UI/audit menampilkan
  peringatan bahwa 2050 tidak berubah; jangan hanya menguji “tidak ada temuan
  baru”.

---

### P1-02 — Bunga dan denda masih basis kas; belum accrual/matching (T-PJ07)

**Bukti kode/dokumen**

- Bunga baru diakui saat pembayaran: `bayarAngsuranPinjaman` membuat
  `D akun bunga / K kas` (`src/db/pinjaman.ts` ~L1545–1891).
- Tidak ada akun utang bunga (mis. 2055) dan tidak ada jurnal akrual di tutup
  buku. Pencarian `akrual`/`2055` tidak menemukan implementasi.
- `docs/tiket-pinjaman-2026-12.md` sudah mencatat T-PJ07 sebagai **ditunda**
  dan meminta keputusan akuntan (basis kas vs akrual).
- Aplikasi **mendukung accrual untuk utang usaha** (`D BEBAN / K 2060`,
  `src/core/forms.ts` `buatJurnalCatatUtangUsaha`), sehingga basisnya tidak
  seragam: beban usaha diakrual, bunga pinjaman tidak.

**Dampak**

- Pada tanggal laporan di antara dua angsuran, Beban Bunga dan Utang Bunga
  understated; laba/ekuitas overstated.
- Bunga yang sudah menjadi kewajiban tetapi belum dibayar tidak terlihat di
  Neraca; hanya jadwal rencana yang menampilkannya.
- Denda yang sudah terjadi tetapi belum dibayar juga tidak diakui.
- Jika kebijakan resmi memang **basis kas**, angka di atas konsisten; tetapi
  kebijakan itu belum dinyatakan di `docs/prinsip-akuntansi.md` dan tidak
  diungkapkan di laporan.

**Rekomendasi**

- Minta keputusan akuntan: basis kas atau akrual.
- Bila akrual:
  - tambah akun kewajiban bunga (mis. 2055) yang boleh diposting;
  - buat jurnal akrual periodik `D 5063 / K 2055` dan pembaliknya saat
    pembayaran/awal periode berikutnya;
  - sesuaikan tutup buku dan laporan;
  - test: saldo 2055 + 5063 = bunga terutang pada tanggal laporan.
- Bila basis kas: tulis eksplisit di `docs/prinsip-akuntansi.md` dan
  `docs/panduan-pengguna.md` bahwa bunga/denda diakui saat dibayar, serta
  tampilkan catatan itu di laporan.

---

### P1-03 — Pinjaman BERJALAN yang sudah punya pembayaran tidak bisa dikoreksi `sisa_pokok_awal`-nya

**Bukti kode**

- `hapusPinjamanBerjalan` menolak **semua** baris `pinjaman_bayar`, termasuk
  yang sudah dibatalkan (`src/db/pinjaman.ts` ~L2284–2292).
- `koreksiJadwalSisaPinjaman` hanya mengganti `pinjaman_angsuran` dan
  `tenor_bulan`; tidak mengubah `pokok_awal`, `sisa_pokok_awal`, atau
  `tanggal_mulai` (`src/db/pinjaman.ts` ~L2191–2207).
- Tidak ada channel IPC `pinjaman:update`/edit header
  (`src/main/ipc.ts` bagian Pinjaman LPD).
- T-PJ01 hanya menutup kasus “belum tersentuh”; T-PJ08 hanya memperbaiki
  **rencana**, bukan header.

**Dampak**

- Salah ketik `sisa_pokok_awal` pada pinjaman BERJALAN yang sudah pernah
  dibayar (bahkan setelah semua pembayaran dibatalkan) menetap. Outstanding
  dan rekonsiliasi 2050 ikut salah; temuan
  `REKONSILIASI_PINJAMAN_SELISIH` dapat memblokir tutup buku tanpa jalur
  perbaikan dari UI.
- Koreksi jadwal hanya membuat total jadwal mengikuti outstanding yang salah;
  ia tidak membetulkan utangnya.

**Rekomendasi**

- Tambah jalur koreksi terpandu untuk header BERJALAN:
  - hitung delta `sisa_pokok_awal` lama vs baru;
  - koreksi bagian 2050 lewat `koreksiSaldoAwal` (dengan guard rekonsiliasi);
  - update header + tulis audit `PINJAMAN-KOREKSI-HEADER`;
  - tolak bila ada pembayaran aktif yang tidak bisa dialokasikan.
- Atau beri opsi soft delete/void dengan status DIBATALKAN dan snapshot,
  sehingga histori pembayaran tetap aman tetapi pinjaman tidak aktif.
- Test: BERJALAN dengan pembayaran (aktif dan sudah dibatalkan) → koreksi
  header berhasil, outstanding/GL cocok, audit tercatat; guard menolak bila
  alokasi ambigu.

---

### P2-01 — Status “Lunas/aktif” hanya melihat pokok, bukan seluruh angsuran

**Bukti kode**

- `statusPinjamanTampil` mengembalikan `Lunas` bila
  `outstanding === 0` (`src/renderer/components/pinjaman/bantuan.ts` ~L387–393).
- Dashboard menghitung `jumlah_aktif` sebagai semua pinjaman yang tidak
  DIBATALKAN, termasuk yang sudah lunas
  (`src/db/pinjaman.ts` `ringkasanPinjamanDashboard` ~L1105–1141;
  `src/core/pinjamanRingkasan.ts` ~L120–133;
  `src/renderer/components/DashboardTab.tsx` ~L235–267).
- `ringkasanAngsuran` menghitung status dari pokok + bunga; denda diabaikan
  (`src/core/pinjamanAngsuran.ts` ~L120–149).

**Reproduksi**

- Pinjaman pokok Rp 1.000.000, bunga Rp 10.000.
- Bayar pokok penuh, bunga 0.
- Hasil: `outstanding = 0`, `statusPinjamanTampil = 'Lunas'`, tetapi
  `angsuran.status = 'SEBAGIAN'` dan `sisa_bunga = Rp 10.000`.
- Dashboard tetap menghitungnya sebagai “pinjaman aktif”; peringatan jatuh
  tempo menampilkan “sisa Rp 0” karena hanya menampilkan `sisa_pokok`.

**Dampak**

- Operator dapat berhenti membayar bunga karena detail berkata “Lunas”.
- Ringkasan/Dashboard dan jadwal saling bertentangan.
- Ini juga memperkuat P1-02: bunga yang belum dibayar tidak terlihat.

**Rekomendasi**

- Definisikan satu status:
  - `Dibatalkan` bila pinjaman dibatalkan;
  - `Lunas` hanya bila `outstanding === 0` **dan** semua angsuran LUNAS;
  - selain itu `Aktif` (atau “Pokok lunas, bunga belum”).
- Dashboard `jumlah_aktif` mengikuti definisi yang sama.
- Tampilkan `sisa_bunga` di peringatan dashboard, atau total sisa
  pokok+bunga; jangan hanya `sisa_pokok`.
- Test: pokok lunas + bunga belum → status bukan Lunas; dashboard tidak
  menghitungnya sebagai aktif penuh; peringatan menampilkan bunga.

---

### P2-02 — Kartu Utang menampilkan saldo penuh untuk periode sebelum pencairan

**Bukti kode**

- `hitungMutasiPinjaman` menetapkan
  `saldo = sisa_pokok_awal − pokok sebelum periode` dan tidak memakai
  `pinjaman.tanggal_mulai`
  (`src/core/pinjamanMutasi.ts` ~L386–393).
- Adapter mengirim `sisa_pokok_awal` dan `tanggal_mulai`, tetapi
  `tanggal_mulai` tidak dipakai dalam perhitungan
  (`src/db/pinjaman.ts` `laporanMutasiPinjaman` ~L1268–1288).
- UI mengizinkan tahun/bulan apa pun (`batasPeriodeMutasi`,
  `src/renderer/components/pinjaman/bantuan.ts` ~L437–453).

**Reproduksi**

- Pinjaman PENCAIRAN Rp 10.000.000 tanggal 15 Juni 2025.
- Buka Kartu Utang periode Mei 2025 (sebelum pencairan).
- Hasil: `saldo_awal = 10.000.000`, `saldo_akhir = 10.000.000`,
  `outstanding = 10.000.000`; seolah pinjaman sudah ada sebulan sebelum
  dicairkan.
- Pada bulan pencairan, saldo awal juga langsung 10.000.000, bukan 0 + mutasi
  pencairan.

**Dampak**

- Laporan periode lampau/sebelum pinjaman menyesatkan; total saldo bulanan
  tidak dapat dipakai apa adanya untuk audit cut-off.
- Untuk pinjaman BERJALAN, `tanggal_mulai` adalah “tanggal mulai jadwal”,
  bukan tanggal utang asli, sehingga interpretasi saldo sebelum tanggal itu
  juga ambigu.

**Rekomendasi**

- Untuk PENCAIRAN: hitung saldo 0 sebelum `tanggal_mulai`; tampilkan baris
  “Pencairan” pada bulan berjalan, atau mulai laporan dari tanggal pencairan.
- Untuk BERJALAN: dokumentasikan bahwa `sisa_pokok_awal` adalah snapshot saat
  pencatatan, bukan saldo historis; batasi periode minimal ke `tanggal_mulai`
  atau beri label “saldo awal tercatat”.
- Test: periode sebelum pencairan = 0; bulan pencairan memuat mutasi
  pencairan; BERJALAN sebelum tanggal catat tidak menampilkan saldo penuh
  tanpa penjelasan.

---

### P2-03 — Akun bunga 5050 bertabrakan dengan akun denda; denda bisa dihitung sebagai bunga

**Bukti kode**

- `buatPinjaman` menerima **semua** akun BEBAN aktif sebagai `akun_bunga`
  (`src/db/pinjaman.ts` ~L652–663).
- UI `bungaList` juga memuat semua BEBAN, termasuk 5050
  (`src/renderer/components/pinjaman/usePinjamanTab.ts` ~L181–184).
- `rincianPembayaranDariJurnal` memprioritaskan `kode === akunBunga` sebagai
  bunga; denda hanya untuk BEBAN **lain**
  (`src/db/pinjaman.ts` ~L450–457).
- Denda default tetap 5050 (`AKUN_DENDA_PINJAMAN_DEFAULT`).

**Reproduksi**

- Buat pinjaman dengan `akunBunga = '5050'`, bunga rencana Rp 10.000.
- Bayar pokok penuh, bunga 0, denda Rp 10.000.
- Jurnal: D 2050 + D 5050 / K kas.
- Hasil: `rincian.bunga = Rp 10.000`, `rincian.denda = 0`;
  angsuran menjadi **LUNAS** meskipun bunga sebenarnya belum dibayar.

**Dampak**

- Laporan bunga/denda salah klasifikasi; status angsuran bisa LUNAS palsu.
- Total beban dan kas benar, jadi tidak terlihat di Neraca; hanya salah di
  Laba Rugi rincian dan status pinjaman.

**Rekomendasi**

- Tolak `akun_bunga === 5050` di `buatPinjaman` dan `bayarAngsuranPinjaman`
  (atau keluarkan 5050 dari `bungaList`).
- Bila ingin fleksibel, pisahkan komponen denda berdasarkan **konteks baris**
  atau akun denda khusus, bukan hanya “BEBAN lain”.
- Test: `akunBunga = 5050` ditolak; atau bila tetap diizinkan, denda tidak
  boleh menutup bunga.

---

### P2-04 — Kunci periode dan snapshot tutup buku tidak mencakup perubahan subledger pinjaman

**Bukti kode**

- `hitungHashJurnalTahun` hanya mem-hash `jurnal` + `jurnal_baris`
  (`src/db/tutupSnapshot.ts` ~L123–170).
- Perubahan subledger berikut tidak membuat jurnal baru:
  - `simpanPinjamanLpd` mode BERJALAN;
  - `koreksiJadwalSisaPinjaman`;
  - `hapusPinjamanBerjalan`.
- Akibatnya laporan Pinjaman periode yang sudah ditutup dapat berubah, tetapi
  `tutupBuku` tidak melihat “snapshot berubah” karena total aset/kewajiban dan
  hash jurnal tidak berubah.

**Dampak**

- Kartu Utang / jadwal vs realisasi / daftar pinjaman periode tertutup bisa
  berbeda saat dicetak ulang, tanpa peringatan tutup ulang.
- Audit log mencatat aksinya, tetapi pemeriksaan snapshot tidak.
- Ini juga memperkuat klaim dokumen “laporan periode lampau tidak berubah”
  yang terlalu luas untuk laporan subledger.

**Rekomendasi**

- **Keputusan 2026-12-12 (lihat T-PJ15):** pakai **default-tolak + konfirmasi
  + audit**, bukan hash subledger. Alasannya: larangan mutlak mendorong
  operator memalsukan `tanggal_mulai`, dan hash menambah skema/migrasi untuk
  manfaat yang tidak sepadan pada aplikasi satu operator.
- Hash subledger pinjaman (header + jadwal) tetap dicatat sebagai opsi v2 bila
  nanti ada kebutuhan audit formal/multi-operator.
- Dokumentasikan bahwa kunci periode hanya mengunci jurnal; perubahan rencana
  pinjaman tetap diizinkan tetapi wajib beralasan dan meninggalkan audit.
- Test: tutup 2025 → aksi pinjaman 2025 tanpa konfirmasi ditolak; dengan
  konfirmasi berhasil dan audit `PINJAMAN-PERIODE-TERTUTUP` tercatat.

---

### P3-01 — `buatPinjaman` (API pustaka) tidak memeriksa komposisi jurnal pencairan

**Bukti**

- `buatPinjaman` hanya memeriksa jurnal ada, seimbang, dan belum dipakai
  (`src/db/pinjaman.ts` ~L689–708). Tidak memeriksa bahwa jurnal berisi
  **D kas / K 2050** sebesar pokok.
- Jalur produksi `simpanPinjamanLpd` memakai `buatJurnalPinjamanPencairan`
  yang benar (`src/core/forms.ts` ~L270–286), sehingga UI aman.
- Namun API pustaka dapat menautkan jurnal `D 4008 / K 2050`; pinjaman
  diterima, dan rekonsiliasi per pinjaman tetap `cocok` karena kredit 2050
  cocok, meski kas tidak pernah masuk.

**Dampak**

- Hanya relevan untuk import/script/backup lama yang memanggil `buatPinjaman`
  langsung; bukan jalur UI. Tetapi ini melemahkan klaim “jurnal pencairan
  selalu D kas / K 2050”.

**Rekomendasi**

- Validasi jurnal pencairan: debit neto akun `is_kas` = nominal, kredit neto
  2050 = nominal, tanpa akun lain yang tidak diharapkan.
- Test: jurnal `D 4008 / K 2050` ditolak; jurnal `D kas / K 2050` diterima.

---

### P3-02 — `tautkanPembayaran` (API pustaka) menerima komponen bunga/denda negatif dan jenis jurnal non-pembayaran

**Bukti**

- `validasiJurnalPembayaran` hanya mewajibkan jurnal seimbang, debit 2050 > 0,
  dan kredit kas > 0; tidak memeriksa tanda bunga/denda
  (`src/db/pinjaman.ts` ~L462–513).
- `rincianPembayaranDariJurnal` memakai neto debit−kredit, sehingga jurnal
  `D 2050 + D 5050 / K 5063 + K kas` dapat menghasilkan `bunga = −100.000`,
  `denda = +100.000`; angsuran menjadi SEBAGIAN dengan sisa bunga lebih besar
  dari rencana.
- Tidak ada pemeriksaan `jenis` jurnal (HUTANG vs jenis lain) selain
  `reversal_of` dan jurnal yang sudah dibatalkan.
- Jalur ini tidak diekspos di IPC/UI; hanya API pustaka/import.

**Rekomendasi**

- Wajibkan `bunga >= 0`, `denda >= 0`, dan `jenis` jurnal yang sah untuk
  pembayaran (HUTANG atau penanda `PINJAMAN_BAYAR`).
- Tolak jurnal yang memuat kredit ke akun bunga/denda.
- Test: jurnal dengan komponen negatif ditolak; jurnal SALDO_AWAL/PANJAR
  tidak bisa ditautkan sebagai pembayaran.

---

### P3-03 — `jumlah_pembayaran` di Kartu Utang menghitung baris reversal

**Bukti**

- `laporanMutasiPinjaman` menambahkan baris pembatalan sebagai pembayaran
  tersendiri (`src/db/pinjaman.ts` ~L1253–1266).
- `hitungMutasiPinjaman` mengisi `jumlah_pembayaran: daftar.length` dari semua
  baris, termasuk reversal (`src/core/pinjamanMutasi.ts` ~L425–470).
- UI menampilkan “dibayar dalam N catatan pembayaran” bila N > 1
  (`src/renderer/components/pinjaman/LaporanPinjaman.tsx` ~L478–481).

**Reproduksi**

- Bayar satu angsuran, lalu batalkan.
- Hasil: status BELUM, realisasi 0, tetapi `jumlah_pembayaran = 2` dan UI
  menulis “dibayar dalam 2 catatan pembayaran”.

**Rekomendasi**

- Hitung hanya pembayaran aktif (neto bukan pasangan reversal), atau tambahkan
  flag `dibatalkan` pada `PembayaranMutasiPinjaman` dan tampilkan terpisah.
- Test: satu pembayaran dibatalkan → `jumlah_pembayaran = 0`.

---

### P3-04 — Peringatan dashboard menampilkan “sisa Rp 0” untuk tunggakan bunga

**Bukti**

- `AngsuranLewatDashboard` hanya membawa `pokok` dan `sisa_pokok`
  (`src/db/pinjaman.ts` ~L1074–1093).
- Dashboard menampilkan `a.sisa_pokok ?? a.pokok`
  (`src/renderer/components/DashboardTab.tsx` ~L280–284).
- Bila pokok sudah lunas tetapi bunga belum, `sisa_pokok = 0`, sehingga
  peringatan “angsuran lewat jatuh tempo” menampilkan “sisa Rp 0”.

**Rekomendasi**

- Tambahkan `sisa_bunga` dan tampilkan total sisa atau dua komponen.
- Test: angsuran pokok 0/bunga >0 yang lewat tempo menampilkan sisa bunga.

---

### P3-05 — Mode BERJALAN menerima tanggal masa depan di lapisan DB

**Bukti**

- `simpanPinjamanLpd` mode BERJALAN tidak memposting jurnal, sehingga guard
  tanggal masa depan di `postingJurnal` tidak berjalan.
- `buatPinjaman` hanya memvalidasi format tanggal, bukan `<= hari ini`
  (`src/db/pinjaman.ts` ~L676–679).
- UI membatasi `max={tanggalLokal()}`
  (`src/renderer/components/pinjaman/LangkahDataPinjaman.tsx` ~L111–115),
  tetapi API/import dapat melewatinya.

**Rekomendasi**

- Tolak `tanggal_mulai` masa depan di `buatPinjaman`/`simpanPinjamanLpd`
  (kecuali ada alasan eksplisit), atau dokumentasikan sebagai batas UI.
- Test: BERJALAN dengan tanggal besok ditolak.

---

### P3-06 — Tidak ada pemeriksaan audit untuk total pokok jadwal dan tenor

**Bukti**

- `auditIntegritas` memeriksa rekonsiliasi GL vs `sisa_pokok_awal` dan temuan
  T-B09, tetapi tidak memeriksa
  `SUM(pinjaman_angsuran.pokok) = sisa_pokok_awal` atau
  `tenor_bulan = jumlah baris` (`src/db/integritas.ts` ~L1900–2033).
- Service `buatPinjaman`/`koreksiJadwalSisaPinjaman` sudah menegakkan invariant
  ini, jadi data normal aman. Celah hanya untuk SQL langsung/import/backup
  yang tidak konsisten.

**Dampak**

- Jadwal bisa kurang dari outstanding; semua angsuran LUNAS tetapi pinjaman
  masih aktif dengan sisa pokok, tanpa temuan audit.

**Rekomendasi**

- Tambah temuan non-blok `PINJAMAN_JADWAL_TIDAK_SESUAI`:
  total pokok jadwal ≠ `sisa_pokok_awal`, tenor ≠ jumlah baris, atau tidak ada
  baris jadwal untuk pinjaman aktif.
- Test: data dengan jadwal kurang dari sisa memunculkan temuan; data normal
  tidak.

---

### P3-07 — Inkonsistensi dokumen

1. `docs/skema.md` (~L673–677) menyatakan pembayaran **wajib** memuat debit
   2050. Implementasi dan test justru mengizinkan pembayaran bunga/denda saja
   (pokok 0) lewat `konteks: PINJAMAN_BAYAR`
   (`src/db/pinjaman.ts` ~L1536–1543; test `db-16d` “bunga saja”).
2. `docs/prinsip-akuntansi.md` (~L261–272) dan acceptance T-PJ08
   (`docs/tiket-pinjaman-2026-12.md` ~L197–200) menyatakan “laporan periode
   lampau tidak berubah”. Yang benar: **jurnal, outstanding, dan Neraca** tidak
   berubah; **laporan jadwal vs realisasi** periode lampau bisa berubah karena
   `pinjaman_angsuran` diganti.
3. T-PJ01 acceptance menyebut “harus batalkan pembayaran dulu” seolah setelah
   pembayaran dibatalkan pinjaman bisa dihapus; implementasi tetap menolak
   karena ada baris `pinjaman_bayar` (termasuk batal), demi menjaga FK/histori.
4. `docs/panduan-pengguna.md` dan `docs/tiket-pinjaman-2026-12.md` menyebut
   “hapus aman” tanpa peringatan bahwa Saldo Awal 2050 tidak ikut berubah
   (P2-05).

**Rekomendasi**

- Perbaiki teks agar sesuai implementasi; tambahkan peringatan 2050 pada
  panduan hapus dan panduan pemeriksaan.

---

### P3-08 — Pesan jumlah baris koreksi memakai `keAwal + jumlah baris baru`

**Bukti**

- `usePinjamanTab.simpanKoreksiJadwal` menghitung
  `jumlahBaris = keAwalKoreksi + jadwalKoreksi.length`
  (`src/renderer/components/pinjaman/usePinjamanTab.ts` ~L1168), padahal
  backend memakai `terkunci.length + jadwal.length`.
- Bila nomor `ke` baris terkunci tidak kontigu (mis. ke-1 dan ke-5), pesan
  sukses bisa menyebut jumlah baris yang berbeda dari `tenor_bulan` baru.

**Rekomendasi**

- Gunakan `hitungKoreksi.terkunci.length + jadwalKoreksi.length`; tambahkan
  test bila nomor `ke` tidak kontigu.

---

## 5. Batas validasi yang perlu diketahui pengguna

1. **Tidak ada mesin amortisasi.** Bunga adalah input rencana; generator
   mengisi bunga yang sama ke setiap baris. Jika perjanjian LPD memakai bunga
   menurun, operator harus mengedit setiap baris. Aplikasi tidak menghitung
   bunga dari tarif, jadi tidak bisa mencegah salah input bunga.
2. **Tidak ada pelunasan dipercepat/lump-sum di UI.** Pembayaran harus
   menunjuk satu angsuran; pelunasan beberapa angsuran dilakukan dengan
   beberapa pembayaran.
3. **Denda tidak dihitung otomatis.** Denda hanya diisi manual; T-PJ07.
4. **Tidak ada pemisahan utang jangka pendek/panjang** di Neraca; semua 2050
   disajikan sebagai kewajiban.
5. **Tidak ada pajak/administrasi LPD** sebagai komponen tersendiri; biaya
   lain dapat dicatat sebagai beban terpisah, tetapi tidak masuk jadwal
   pinjaman.
6. **Rekonsiliasi tidak membandingkan total 2050 dengan utang non-LPD**;
   kelebihan 2050 sengaja tidak dianggap temuan. Ini yang membuat P2-05 tidak
   terdeteksi.

---

## 6. Rencana perbaikan yang disarankan

| Urutan | Tindakan | Menutup |
|---|---|---|
| 1 | Putuskan basis bunga/denda (kas vs akrual); bila akrual, desain akun 2055 + jurnal akrual + tutup buku | P1-02 |
| 2 | Perbaiki hapus BERJALAN: peringatan/konfirmasi bahwa 2050 tidak berubah, atau temuan audit non-blok; jangan biarkan “cocok” disalahartikan | P2-05 |
| 3 | Tambah koreksi header BERJALAN (`sisa_pokok_awal`) setelah pembayaran, dengan guard + audit | P1-03 |
| 4 | Satukan definisi Lunas/Aktif; perbaiki dashboard count dan sisa bunga | P2-01, P3-04 |
| 5 | Perbaiki saldo awal Kartu Utang untuk periode sebelum pencairan | P2-02 |
| 6 | Tolak 5050 sebagai akun bunga; test | P2-03 |
| 7 | Kunci periode subledger pinjaman: default-tolak + konfirmasi + audit (hash ditunda v2) | P2-04 |
| 8 | Hardening `buatPinjaman`/`tautkanPembayaran`, audit total jadwal, validasi tanggal BERJALAN | P3-01, P3-02, P3-05, P3-06 |
| 9 | Perbaiki hitungan `jumlah_pembayaran`, pesan koreksi, dan dokumen | P3-03, P3-07, P3-08 |

---

## 7. Verdict

- **Kesalahan hitung aritmetika:** rendah. Integer sen, total tepat,
  pembulatan terkendali, tanggal aman, dan stress test lulus.
- **Kesalahan hitung semantik:** masih ada. P1-02, P1-03, P2-01, P2-02,
  P2-03, dan P2-05 dapat menghasilkan laporan/status yang menyesatkan tanpa
  jurnal menjadi tidak seimbang.
- **Prinsip akuntansi:** double-entry dan kontrol subledger dasar sudah baik;
  **accrual/matching** belum, dan **kontrol subledger saat hapus** perlu
  peringatan/konfirmasi.
- **Rekomendasi:** jangan menganggap fitur “selesai penuh” sebelum P1-02
  diputuskan/diperbaiki dan P2-05 diberi peringatan yang jelas. P1-03
  sebaiknya masuk backlog operasional berikutnya. P2/P3 dapat dikerjakan
  bertahap dengan test regresi.
