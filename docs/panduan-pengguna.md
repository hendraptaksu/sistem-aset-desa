# Panduan Pengguna — Keuangan Pura Dalem Puri

**Versi aplikasi:** 2.2.0  
**Tanggal dokumen:** 2026-12-12  
**Untuk:** operator harian (pengurus/bendahara) dan akuntan pendamping

Panduan ini ditulis dengan bahasa sehari-hari. Istilah akuntansi hanya dipakai
di bagian yang memang untuk pemeriksaan. Semua angka laporan dihitung ulang dari
jurnal, jadi tidak ada saldo atau laba yang “disimpan mati”.

> Dokumen pendamping:
> - `docs/panduan-pemeriksaan.md` — untuk akuntan pendamping.
> - `docs/panduan-portable.md` — lokasi data installer vs portable dan cara pindah laptop.

---

## 1. Sebelum mulai

1. Buka aplikasi **Keuangan Pura Dalem Puri**.
2. Masukkan **PIN 6 digit**. Aplikasi selalu terkunci saat dibuka.
3. Bila PIN salah 5 kali, aplikasi menunggu 60 detik. Tunggu, jangan menutup
   paksa lewat Task Manager.
4. Bila lupa PIN, gunakan **kode darurat** yang tampil sekali saat PIN pertama
   dibuat dan sudah dicatat di dokumen fisik terpisah (bukan di folder laptop).
   Setelah masuk, buat PIN baru. Bila kode belum pernah diatur (instalasi lama),
   aplikasi menolak reset dan meminta mengaturnya lewat Pengaturan.

**Kunci otomatis:** aplikasi mengunci sendiri setelah tidak dipakai (bawaan 30 menit,
bisa diubah di **Pengaturan → Kunci otomatis**). Ini bukan error.

**Satu aplikasi saja:** buka aplikasi cukup sekali. Bila terasa “tidak terbuka”,
periksa taskbar — kemungkinan jendela lama hanya ter-minimize dan aplikasi
memfokuskannya kembali.

---

## 2. Alur harian (SOP singkat)

Prinsipnya: **catat saat kejadian**, lalu simpan bukti fisik di tempat aman.
Operator tidak perlu menghitung debit/kredit; sistem menyusun jurnalnya dan
menampilkan pratinjau sebelum menyimpan.

> **Peringatan wajib alasan.** Di form Transaksi, Jurnal Umum, Saldo Awal, dan
> Panjar, peringatan (mis. kas/bank akan minus, atau realisasi panjar melebihi
> panjar) hanya bisa dilanjutkan setelah menulis **alasan minimal 5 karakter**.
> Alasan tercatat di Riwayat Audit.

### 2.1 Terima Uang

Dipakai untuk uang masuk ke kas/bank: parkir, sesari, punia, kios, pelunasan
piutang, setoran modal, dan sejenisnya.

1. Buka **Transaksi** → pilih kartu **Terima Uang**.
2. Isi **Tanggal**, **Kas/Bank tujuan**, **akun lawan** (pendapatan,
   `1050 PIUTANG LAIN LAIN` bila menerima pelunasan piutang, atau `3000 MODAL`
   bila setoran modal), **Nominal**, dan **Keterangan**.
3. Periksa **pratinjau jurnal** di bawah form: sisi debit dan kredit harus sama.
4. Tekan **Simpan**. Nomor bukti dibuat otomatis dengan pola `JU-2026-0001`
   (boleh diubah, tetapi harus unik).
5. Bila muncul peringatan **kas akan minus**, baca dengan teliti. Bila memang
   benar (mis. kas belum tercatat), beri konfirmasi; bila salah, perbaiki dulu.

> **Pelunasan piutang.** Bila piutang sudah tercatat sebelumnya — lewat kartu
> **Catat Piutang**, saldo lama `1050`, atau jurnal akuntan **D 1050 /
> K pendapatan** — terima uangnya dengan memilih `1050 PIUTANG LAIN LAIN`
> sebagai sumber uang. Jurnal yang terbentuk adalah **D Kas / K 1050**;
> pendapatan **tidak** diakui lagi agar tidak terhitung dua kali.

### 2.2 Bayar / Beban

Dipakai untuk belanja, biaya listrik/telepon, upakara, dan perbaikan. Form ini
hanya menawarkan **akun beban** sebagai akun lawan.

1. Buka **Transaksi** → **Bayar**.
2. Isi tanggal, **Kas/Bank sumber**, **akun lawan** (akun beban), nominal, dan
   keterangan.
3. Periksa pratinjau: beban di debit, kas di kredit.
4. Simpan.

**Penting:** form Bayar tidak menawarkan `1040 UANG PANJAR`,
`2050 HUTANG LAIN-LAIN`, maupun `2060 HUTANG USAHA`. Untuk panjar gunakan menu
**Buku Panjar**; untuk utang usaha gunakan kartu **Catat Utang** dan
**Bayar Utang**. Akun `1050 PIUTANG LAIN LAIN` tidak ditawarkan di form Bayar;
pelunasan piutang dicatat lewat form **Terima Uang**. Jurnal Umum tetap boleh
memakai akun tersebut untuk koreksi oleh akuntan pendamping.

### 2.3 Pindah Dana

Dipakai untuk memindahkan uang antar dompet kas/bank, misalnya **LPD → Kas
Bendahara**. Ini **bukan pendapatan dan bukan beban**: tidak ada akun 4xxx/5xxx
yang dipakai, tidak masuk Laba Rugi, dan total kas seluruh dompet tidak
berubah. Yang berubah hanya saldo masing-masing dompet.

1. Buka **Transaksi** → pilih kartu **Pindah Dana**.
2. Isi **Tanggal**, **Dari** (dompet asal), **Ke** (dompet tujuan), **Nominal**,
   dan **Keterangan**.
3. Asal dan tujuan harus dua dompet berbeda. Bila sama, tombol simpan tetap
   nonaktif dan aplikasi menampilkan peringatan.
4. Periksa pratinjau: **debit = dompet tujuan**, **kredit = dompet asal**.
   Kedua sisi harus sama besar.
5. Tekan **Simpan Pindah Dana**.

**Contoh konkret.** Tanggal 31 Oktober 2026 Bendahara memindahkan Rp 250.000
dari LPD `1014 LPD 12.005150/DL/2020` ke kas tunai `1001 KAS`.

| Isian | Nilai |
|---|---|
| Tanggal | 2026-10-31 |
| Dari | `1014 — LPD 12.005150/DL/2020` |
| Ke | `1001 — KAS` |
| Nominal | Rp 250.000 |
| Keterangan | Pindah kas LPD ke Kas Bendahara |

Pratinjau jurnal yang disimpan:

| Akun | Debit | Kredit |
|---|---:|---:|
| `1001 KAS` (tujuan) | Rp 250.000 | — |
| `1014 LPD 12.005150/DL/2020` (asal) | — | Rp 250.000 |
| **Total** | **Rp 250.000** | **Rp 250.000** |

Setelah disimpan: saldo `1014` berkurang Rp 250.000, saldo `1001` bertambah
Rp 250.000, dan **total kas tetap**. Jurnal ini berjenis **Transfer** di daftar
jurnal.

**Dompet baru.** Rekening bank/LPD yang ditambahkan lewat **Daftar Akun**
dengan penanda kas/bank (`is_kas = 1`) otomatis muncul di pilihan **Dari** dan
**Ke** Pindah Dana. Akun yang dinonaktifkan tidak muncul di form baru, tetapi
saldo historisnya tetap terbaca di laporan.

### 2.4 Panjar (uang muka kegiatan)

Panjar dicatat dua tahap: saat uang diserahkan, lalu saat
pertanggungjawabannya.

1. Buka menu **Buku Panjar** → **Serah Panjar**. Isi penerima, jumlah, kas
   sumber, tanggal, dan keterangan. Simpan. Jurnalnya: `1040 UANG PANJAR` di
   debit, kas di kredit.
2. Setelah kegiatan selesai, pilih panjar tersebut → **Pertanggungjawaban**.
3. Isi rincian belanja **per nota**: nomor nota, tanggal nota, toko/penerima,
   akun beban, nominal, dan keterangan baris. Gunakan **+ Tambah baris nota**
   bila satu pertanggungjawaban memuat beberapa nota. Dua nota dengan akun beban
   yang sama tetap disimpan sebagai dua baris rincian; jurnal close tetap
   menggabungkan debit per akun agar tidak ada baris jurnal ganda. Detail nota
   bisa dibuka lewat **Lihat rincian** di daftar panjar.
4. Nomor nota maksimal 100 karakter, toko/penerima maksimal 200 karakter, dan
   keterangan baris maksimal 500 karakter. Tanggal nota tidak boleh setelah
   tanggal realisasi. Bila nota fisik tidak ada, field nota boleh dikosongkan
   (perilaku lama tetap sah).
5. Bila ada sisa uang, isi pengembalian ke kas. Bila kurang, sistem meminta
   konfirmasi dengan alasan minimal 5 karakter.
6. Periksa pratinjau lalu simpan. Saldo `1040` harus kembali nol setelah semua
   panjar dipertanggungjawabkan.

**Membatalkan panjar OPEN (salah serah):** bila uang sudah diserahkan tetapi
panjar belum dipertanggungjawabkan, buka **Buku Panjar**, cari panjar berstatus
**Belum**, lalu klik **Batalkan**. Tulis alasan minimal 5 karakter dan konfirmasi.
Sistem membuat **jurnal balik** (kas sumber kembali di debit, `1040` di kredit),
menyimpan status **DIBATALKAN**, dan mencatat audit `PANJAR-BATAL`. Jurnal serah
asli tidak dihapus/diubah, dan panjar yang sudah dibatalkan tidak bisa
dipertanggungjawabkan atau dibatalkan ulang. Panjar yang sudah **Sudah**
(CLOSED) belum bisa dibatalkan lewat alur ini.

**Penting — koreksi panjar:** jurnal serah maupun pertanggungjawaban panjar
tidak bisa direversal dari **Jurnal Umum**. Sistem menolak agar status panjar
tidak basi (mis. panjar tetap CLOSED padahal `1040` sudah bersaldo lagi).
Gunakan modul **Buku Panjar**: **Batalkan** untuk panjar OPEN yang salah serah,
atau alur pertanggungjawaban untuk panjar yang benar-benar sudah dibelanjakan.

### 2.5 Utang Usaha

Tidak ada daftar pihak. Utang usaha non-LPD dicatat lewat dua form sederhana di
tab **Transaksi**. Nama kreditur (orang/toko/lembaga) cukup ditulis di
**Keterangan**; sistem tidak menyimpan daftar pihak.

| Form | Jurnal yang dibuat sistem |
|---|---|
| **Catat Utang Usaha** | Debit akun beban / Kredit `2060 HUTANG USAHA` |
| **Bayar Utang Usaha** | Debit `2060 HUTANG USAHA` / Kredit kas/bank |

**Catat Utang Usaha** dipakai untuk pembelian atau perbaikan yang dibayar
belakangan. Pilih akun beban (mis. `5003 BAGA WEWANGUNAN`), isi nominal, lalu
tulis nama kreditur di keterangan — misalnya “Perbaikan gedung — utang ke Toko
Bangunan Jaya”. Uang kas belum keluar dan modal `3000` tidak berubah.

**Bayar Utang Usaha** dipakai saat utang dilunasi. Pilih kas/bank sumber dan
tulis nama kreditur di keterangan — misalnya “Bayar utang bahan ke Toko
Bangunan Jaya”. Pembayaran `2060` masuk kelompok **Operasi** di laporan Arus
Kas.

Saldo `2060` dihitung dari jurnal dan bisa diperiksa di Buku Besar atau Neraca.
Tidak ada tabel saldo per pihak yang disimpan.

**Penting:** perbaikan gedung yang dibayar belakangan **tidak menambah modal**.
Yang naik adalah beban (Laba Rugi) dan Utang Usaha `2060` (Neraca). Modal hanya
berubah lewat setoran/penarikan modal atau wizard Saldo Awal.

`2050 HUTANG LAIN-LAIN` adalah pinjaman atau saldo lama; pembayarannya masuk
kelompok **Pendanaan**. Pinjaman LPD memakai menu **Pinjaman LPD** tersendiri,
dan angsuran dibayar lewat modal **Bayar Angsuran** dari sub-tab **Ringkasan**
atau halaman detail pinjaman.
Jangan membuat pinjaman baru lewat Jurnal Umum kecuali untuk koreksi
oleh akuntan pendamping; saldo 2050 lama tetap terbaca di laporan.

### 2.5a Pinjaman LPD (jadwal dan pembayaran)

Pinjaman LPD dipisahkan dari **rencana** dan **realisasi**:

- **Jadwal angsuran** adalah rencana dari perjanjian LPD: nomor angsuran,
  jatuh tempo, pokok, dan bunga. Total pokok jadwal harus sama dengan sisa
  pokok saat pinjaman mulai diinput.
- **Jurnal adalah realisasi.** Pembayaran angsuran memakai jurnal:
  **D 2050 HUTANG LAIN-LAIN (pokok) + D 5063 BEBAN BUNGA PINJAMAN (bunga)
  + D beban denda bila ada / K kas/bank**. Jangan mencatat seluruh angsuran
  ke 2050; bunga harus masuk Laba Rugi dan pokok saja yang mengurangi utang.
- Setiap pembayaran ditautkan ke angsuran dan memiliki jurnal tersendiri.
  Riwayat beberapa pembayaran untuk satu angsuran tetap ditampilkan satu per
  satu; nominal pokok, bunga, dan denda dibaca dari jurnal agar tidak ada angka
  ganda.
- **Sisa pokok pinjaman** dihitung dari `sisa pokok awal - total pokok yang
  dibayar menurut jurnal`, bukan dari kolom saldo tersimpan. Angsuran berstatus
  **BELUM**, **SEBAGIAN**, atau **LUNAS**. Angsuran yang dibayar sebagian dapat
  dilanjutkan; status **LUNAS** berarti seluruh sisa pokok dan bunga jadwal
  sudah dibayar.
- **Status pinjaman** mengikuti seluruh angsuran, bukan hanya pokok.
  **Aktif** berarti masih ada kewajiban pokok atau bunga; **Lunas** hanya bila
  sisa pokok sudah 0 **dan** semua angsuran berstatus LUNAS (atau pinjaman tidak
  punya baris jadwal); **Dibatalkan** berarti pencairannya sudah dibatalkan.
  Bila pokok sudah lunas tetapi bunga belum, status tetap **Aktif** dan diberi
  anotasi **Pokok lunas, bunga belum** — jangan hentikan pembayaran bunga hanya
  karena sisa pokok 0. Pinjaman seperti ini juga tetap muncul di **Perlu
  dibayar** dan peringatan jatuh tempo dashboard.
- Jika pinjaman **sudah berjalan** sebelum aplikasi dipakai, isi sisa pokok
  dan jadwalnya tanpa membuat jurnal pencairan baru. Sisa pokok itu harus sudah
  masuk sebagai **kredit 2050 di Saldo Awal**. Membuat jurnal pencairan baru
  akan membuat kas dan utang menjadi dobel.

#### Sub-tab Ringkasan, Daftar, dan Laporan

Menu **Pinjaman LPD** tetap satu menu di sidebar, tetapi halamannya dibagi
menjadi tiga sub-tab: **Ringkasan**, **Daftar**, dan **Laporan**. Tombol
**Catat Pinjaman Baru** dan **Periksa rekonsiliasi** selalu tersedia di header
halaman, di sub-tab mana pun.

- **Ringkasan** (default) — menjawab “apa yang perlu dibayar bulan ini”.
  Menampilkan KPI total sisa pokok pinjaman aktif, jumlah pinjaman aktif, dan
  jumlah angsuran jatuh tempo bulan ini/terlewat; tabel **Perlu dibayar**
  dengan tombol **Bayar** per angsuran; serta tabel pinjaman aktif dengan
  tombol **Detail**. Ada juga CTA **Catat Pinjaman Baru** dan tautan
  **Periksa rekonsiliasi**. **Perlu dibayar** memakai status angsuran: baris
  yang masih punya sisa pokok atau bunga tetap tampil walau sisa pokok
  pinjamannya sudah 0. **Pinjaman aktif** berarti masih punya kewajiban;
  pinjaman **Lunas** tidak dihitung di KPI maupun tabel ini.
- **Daftar** — tabel seluruh pinjaman beserta sisa pokok dan sumber jurnal.
  Gunakan filter status **Aktif** (default), **Lunas**, **Semua**, atau
  **Dibatalkan** dan kolom pencarian kreditur. **Aktif** berarti pinjaman yang
  masih punya kewajiban (termasuk pokok lunas tetapi bunga belum); pinjaman
  **Lunas** hanya muncul pada filter **Lunas** atau **Semua**. Tombol **Buka
  detail** membuka rincian pinjaman; tombol **Kartu utang** langsung membuka
  laporan pinjaman itu.
- **Laporan** — **Kartu Utang / Mutasi Bulanan**, tabel **Jadwal vs
  Realisasi**, dan tombol cetak/PDF. Bagian ini tidak dihitung ulang saat
  sub-tab lain aktif.

#### Langkah wizard Pinjaman LPD

Buka menu **Pinjaman LPD** (juga tersedia sebagai kartu di tab **Transaksi**),
lalu klik **Catat Pinjaman Baru**. Form pencairan tidak lagi permanen di
halaman; isian muncul sebagai wizard modal tiga langkah dengan tombol
**Kembali**, **Lanjut**, dan **Simpan Pinjaman**. Pindah langkah tidak
menghapus isian yang sudah diketik.

1. **Langkah 1 — Data pinjaman.** Pilih mode **Pencairan baru** atau **Sudah
   berjalan**, lalu isi tanggal, kreditur/LPD, pokok atau sisa pokok, akun
   kas/bank, akun bunga (default `5063 BEBAN BUNGA PINJAMAN`), tenor, catatan,
   dan no. bukti bila perlu.
   - **Akun bunga wajib 5063 (atau BEBAN lain yang aktif), bukan 5050.**
     `5050 BIAYA LAIN-LAIN` dipakai untuk komponen **denda** pembayaran
     pinjaman. Bila 5050 dipilih sebagai akun bunga, denda dapat terbaca
     sebagai bunga sehingga angsuran tampak lunas padahal bunga belum dibayar.
     Form dan server menolak 5050. Data lama yang sudah memakai 5050 tidak
     diubah otomatis; ganti akunnya lewat **Koreksi header pinjaman** (lihat
     panduan pemeriksaan).
   - **Pencairan baru** — saat disimpan, sistem membuat jurnal seimbang
     **D akun kas penerima / K 2050 HUTANG LAIN-LAIN** dengan keterangan yang
     memuat nama kreditur, lalu menyimpan pinjaman + jadwal secara atomik.
   - **Sudah berjalan** — mode ini **tidak** membuat jurnal pencairan baru.
     Pastikan sisa pokok sudah tercatat sebagai kredit 2050 di **Saldo Awal**;
     jika belum, isi Saldo Awal lebih dulu agar 2050 tidak dobel.
2. **Langkah 2 — Jadwal angsuran.** Isi jadwal manual per baris: nomor ke,
   jatuh tempo, pokok, bunga, dan catatan, atau pakai generator tenor untuk
   mengisi baris otomatis. Aplikasi tidak menghitung amortisasi sendiri. Total
   pokok semua baris wajib sama dengan pokok (mode pencairan) atau sisa pokok
   (mode berjalan); tanggal jatuh tempo tidak boleh mundur dan nomor ke tidak
   boleh ganda. Server menolak simpan bila aturan ini dilanggar.
3. **Langkah 3 — Periksa & simpan.** Periksa ringkasan mode, kreditur,
   nominal, jumlah angsuran, total pokok/bunga, jatuh tempo pertama/terakhir,
   dan konsekuensi jurnal (PENCAIRAN membuat jurnal; BERJALAN tidak). Klik
   **Simpan Pinjaman** untuk menyimpan.

Setelah tersimpan, modal tertutup, sub-tab **Daftar** aktif, dan halaman detail
pinjaman baru langsung terbuka dengan `InfoBox` nomor kreditur. Jurnal
pencairan bisa dibuka lewat menu **Jurnal Umum**; pinjaman mode berjalan
ditandai **Saldo awal** dan tidak memiliki jurnal pencairan.

#### Melihat daftar dan detail pinjaman

1. Buka sub-tab **Daftar**. Filter status **Aktif** (default) menampilkan
   pinjaman yang masih punya kewajiban dan menyembunyikan yang **Lunas** atau
   **Dibatalkan**; pilih **Lunas**, **Semua**, atau **Dibatalkan** untuk
   menampilkannya. Kolom **Cari kreditur** menyaring daftar berdasarkan nama.
2. Klik **Buka detail** pada baris pinjaman. Jadwal, riwayat pembayaran, dan
   tindakan pinjaman tidak lagi terbuka sebagai baris yang memanjang; halaman
   detail menggantikan daftar.
3. Halaman detail memuat kreditur, status (aktif/lunas/dibatalkan), tanggal
   mulai, pokok awal/sisa, sumber jurnal, **Jadwal angsuran** beserta
   status/sisa per baris, **Riwayat pembayaran**, serta tindakan **Bayar
   Angsuran**, **Koreksi jadwal sisa**, **Batalkan catatan pencairan**,
   **Hapus pinjaman berjalan**, dan **Batalkan catatan pembayaran** sesuai
   kondisinya. Pinjaman dengan pokok lunas tetapi bunga belum tetap berstatus
   **Aktif** dan menampilkan anotasi **Pokok lunas, bunga belum**.
4. Klik **← Daftar Pinjaman** untuk kembali. Filter dan posisi gulir daftar
   dipertahankan. Tautan **Lihat kartu utang pinjaman ini** memindahkan ke
   sub-tab **Laporan** dengan pinjaman tersebut terpilih.

#### Langkah membayar angsuran

1. Dari sub-tab **Ringkasan**, klik **Bayar** pada baris **Perlu dibayar**;
   atau buka detail pinjaman lalu klik **Bayar Angsuran** pada angsuran
   **BELUM**. Angsuran **SEBAGIAN** menampilkan **Lanjut Bayar**, sedangkan
   angsuran **LUNAS** tidak dapat dibayar lagi. Keduanya membuka modal yang
   sama.
2. Modal berjudul “Bayar angsuran ke-N — {kreditur}” menampilkan tanggal bayar,
   akun kas/bank aktif dari master akun, pokok, bunga, denda, dan catatan.
   Pokok serta bunga otomatis terisi sebesar sisa yang belum dibayar; denda
   default 0. Nominal yang lebih kecil boleh dicatat sebagai pembayaran
   sebagian. Setelah tersimpan, modal tertutup dan hasil tampil sebagai
   `InfoBox` di halaman asal berisi jumlah yang sudah dibayar dan sisa pokok.
3. Periksa total. Jurnal yang dibuat server selalu seimbang:
   **D 2050 HUTANG LAIN-LAIN sebesar pokok + D akun bunga pinjaman sebesar
   bunga + D 5050 BIAYA LAIN-LAIN sebesar denda / K akun kas/bank sebesar
   total**. Komponen boleh 0, tetapi total pembayaran harus lebih dari 0.
4. Pokok tidak boleh melebihi sisa pokok angsuran. Bunga yang melebihi sisa
   bunga meminta konfirmasi dan alasan minimal 5 karakter; pilih **Ya, bayar
   dengan konfirmasi** setelah memastikan jumlahnya benar. Pembayaran pokok
   atau bunga di bawah sisa tidak memerlukan konfirmasi. Jadwal rencana tidak
   berubah oleh pembayaran.
5. Setelah tersimpan, satu angsuran dapat tetap **SEBAGIAN** dan menerima
   pembayaran berikutnya. Outstanding pinjaman dihitung ulang dari pokok yang
   dibayar dan KPI **Ringkasan** ikut berubah; setiap catatan pembayaran
   memiliki jurnal sendiri yang dapat dibuka lewat **Jurnal Umum**.

#### Membetulkan catatan pembayaran atau pencairan

Gunakan **Batalkan catatan pembayaran** atau **Batalkan catatan pencairan**
hanya untuk membetulkan pencatatan yang keliru. Isi alasan minimal 5 karakter.
Sistem membuat jurnal balik pada tanggal jurnal asli, menyimpan jurnal dan
riwayat asal, lalu menandai catatan sebagai **DIBATALKAN**. Periksa alasan dan
konfirmasi peringatan posting bila muncul. Setelah catatan pembayaran yang salah
dibatalkan, masukkan kembali pembayaran yang benar melalui **Bayar Angsuran**.

> Pembatalan ini adalah pembetulan catatan, bukan bukti bahwa uang benar-benar
> dikembalikan. Jika uang memang diterima atau dibayar kembali, catat transaksi
> yang benar secara terpisah. Pencairan baru hanya dapat dibatalkan bila belum
> ada pembayaran aktif yang terkait. Pinjaman **Sudah berjalan** tidak memiliki
> jurnal pencairan baru untuk dibatalkan.

#### Menghapus pinjaman berjalan (salah ketik input)

Tombol **Hapus pinjaman berjalan** hanya untuk membetulkan salah ketik saat
mencatat pinjaman mode **Sudah berjalan** yang belum memiliki pembayaran
maupun jurnal. Pinjaman dengan pembayaran (termasuk yang sudah dibatalkan)
atau jurnal tertaut tidak dapat dihapus; membatalkan pembayaran **tidak**
membuka tombol hapus karena histori tetap mengunci. Untuk pinjaman yang sudah
tersentuh, gunakan **Koreksi header** (lihat bagian berikutnya) dan selesaikan
2050 lewat **Wizard Koreksi Saldo Awal**.

1. Buka detail pinjaman, lalu klik **Hapus pinjaman berjalan**.
2. Modal menampilkan **sisa pokok awal**, **Saldo Awal 2050 saat ini**, dan
   **GL 2050 saat ini**, disertai peringatan: **Saldo Awal 2050 tidak
   berubah** saat pinjaman dihapus. Bila `sisa_pokok_awal > 0` dan Saldo Awal
   2050 masih berisi, centang konfirmasi Saldo Awal.
3. Isi **alasan penghapusan** minimal 5 karakter, lalu klik **Hapus pinjaman**.
4. Setelah dihapus, periksa kembali 2050. Bila pinjaman ini ternyata **tidak
   pernah ada**, koreksi Saldo Awal melalui **Wizard Koreksi Saldo Awal**;
   bila pinjaman diganti, catat pinjaman pengganti. Jangan membiarkan 2050
   lebih besar dari daftar pinjaman tanpa penjelasan.

Penghapusan tidak membuat jurnal dan tidak menghapus kewajiban di Neraca.
Snapshot pinjaman, jadwal, nilai 2050 saat hapus, dan konfirmasi operator
tersimpan di audit `PINJAMAN-HAPUS`. Selama kelebihan 2050 belum dijelaskan,
audit integritas menampilkan peringatan
`PINJAMAN_HAPUS_SALDO_AWAL_BELUM_DIKOREKSI` (non-blok, tetapi wajib diperiksa).

#### Mengoreksi jadwal sisa setelah ada pembayaran

Gunakan tombol **Koreksi jadwal sisa** di halaman detail bila tenor atau nominal
rencana angsuran ternyata salah, misalnya tenor masih tebakan saat pinjaman
**Sudah berjalan** dicatat. Tombol hanya tampil bila koreksi memang aman
dilakukan.

1. Buka detail pinjaman, lalu klik **Koreksi jadwal sisa**.
2. Modal menampilkan **baris terkunci** — baris yang sudah pernah menerima
   pembayaran (termasuk pembayaran yang dibatalkan) — secara read-only. Baris
   inilah yang tidak boleh diubah atau dihapus.
3. Isi baris pengganti dengan salah satu cara:
   - **Isi tabel dari tenor**: isi tenor sisa (1–360 bulan), **jatuh tempo
     pertama**, bunga per angsuran, dan catatan opsional, lalu klik
     **Isi tabel dari tenor**. Generator hanya bantuan: pokok sisa dibagi rata
     ke Rupiah penuh dan sisa pembulatan masuk baris terakhir.
   - **Tabel manual**: ubah nomor ke, jatuh tempo, pokok, bunga, dan catatan
     per baris, atau tambah/hapus baris.
4. Periksa angka **Sisa pokok setelah baris terkunci** dan pastikan **total
   pokok baris baru** sama. Tombol simpan nonaktif selama total belum cocok.
5. Isi **alasan koreksi** minimal 5 karakter, lalu klik **Simpan koreksi
   jadwal**.

Batasan yang perlu dipahami:

- Koreksi hanya menyentuh **rencana** (`pinjaman_angsuran` dan `tenor_bulan`).
  Jurnal, catatan pembayaran, akun `2050`, Saldo Awal, `pokok_awal`, dan
  `sisa_pokok_awal` tidak berubah; **sisa pokok (outstanding) tetap**.
- Total pokok seluruh baris setelah koreksi tetap sama dengan `sisa_pokok_awal`.
- Jatuh tempo baris baru wajib **≥ hari ini** dan **≥ jatuh tempo terakhir
  baris terkunci**; tanggal tidak boleh mundur antarbaris.
- Nomor `ke` baris baru harus lanjut setelah baris terkunci terakhir.
- Koreksi ditolak bila seluruh baris sudah pernah menerima pembayaran, bila ada
  baris yang belum dibayar tetapi berada **sebelum** baris terkunci (lubang di
  tengah), atau bila ada pembayaran aktif tanpa jadwal (`angsuran_id` kosong).
  Untuk kasus terakhir, tautkan/benahi pembayaran itu lebih dulu; untuk kasus
  semua baris terkunci, hubungi akuntan pendamping.
- Setiap koreksi dicatat sebagai audit `PINJAMAN-JADWAL-KOREKSI` beserta alasan
  dan snapshot jadwal sebelum/sesudah.

#### Mengoreksi header pinjaman berjalan setelah pembayaran

Gunakan tombol **Koreksi header** di halaman detail bila **sisa pokok awal**,
kreditur, atau catatan pinjaman **Sudah berjalan** ternyata salah ketik,
termasuk setelah ada pembayaran (aktif, sebagian, maupun yang sudah
dibatalkan). Tombol ini hanya muncul untuk pinjaman BERJALAN yang masih AKTIF.

1. Buka detail pinjaman, lalu klik **Koreksi header**.
2. Periksa angka **sisa pokok awal sekarang**, **outstanding**, **GL 2050**,
   **Saldo Awal 2050**, dan **proyeksi selisih** yang ditampilkan modal.
3. Isi **sisa pokok awal baru**. Nilainya wajib lebih dari 0, tidak melebihi
   `pokok_awal`, dan tidak lebih kecil dari total pokok yang sudah dibayar
   aktif. `pokok_awal` dan tanggal mulai **tidak** dapat diubah dari modal ini.
4. Bila sisa pokok berubah, modal meminta **jadwal pengganti** untuk seluruh
   baris yang belum terkunci. Total pokok baris pengganti wajib sama dengan
   `sisa baru − total pokok baris terkunci`. Baris yang sudah pernah menerima
   pembayaran (termasuk yang dibatalkan) ditampilkan read-only dan tidak
   berubah. Gunakan **Isi tabel dari tenor** atau edit tabel manual.
5. Isi **alasan koreksi** minimal 5 karakter. Bila ada pembayaran aktif, atau
   baris pengganti hanya berupa bunga (pokok 0), centang konfirmasi ubah
   header sebelum menyimpan.
6. Klik **Simpan koreksi header**.

Batas yang perlu dipahami:

- Koreksi header **tidak** membuat, mengubah, atau menghapus jurnal dan
  catatan pembayaran. Akun `2050` dan Saldo Awal juga tidak disentuh.
- Total pokok seluruh baris jadwal setelah koreksi selalu sama dengan
  `sisa_pokok_awal` baru. Bila seluruh baris sudah terkunci, koreksi hanya
  boleh bila total pokok baris terkunci sama dengan sisa baru; bila tidak,
  hubungi akuntan pendamping.
- Bila outstanding pokok menjadi 0 tetapi masih ada bunga jadwal yang belum
  lunas, aplikasi menolak jalur ini. Koreksi header hanya untuk pokok;
  selesaikan bunga lewat pembayaran/koreksi jadwal bunga dan mintakan arahan
  akuntan.
- Setelah header berubah, **GL 2050 bisa tidak lagi sama** dengan total
  outstanding pinjaman. Modal menampilkan status **Perlu koreksi 2050** dan
  selisihnya. Selesaikan lewat **Wizard Koreksi Saldo Awal** (jalur resmi
  `koreksiSaldoAwal` dengan guard rekonsiliasi); jangan mengedit jurnal atau
  membuat jurnal koreksi “karangan”.
- Setiap koreksi dicatat sebagai audit `PINJAMAN-KOREKSI-HEADER` beserta
  snapshot header/jadwal, outstanding lama/baru, GL 2050, Saldo Awal 2050,
  selisih, dan status perlu koreksi 2050.

#### Batas kunci periode untuk pinjaman

Kunci periode menolak **jurnal** baru di tahun yang sudah ditutup. Aksi
subledger pinjaman yang tidak membuat jurnal — mencatat pinjaman **Sudah
berjalan**, **Koreksi jadwal sisa**, **Koreksi header**, dan **Hapus pinjaman
berjalan** — tidak dikunci keras, tetapi juga tidak boleh berubah diam-diam:

- Bila tanggal acuan aksi berada di tahun tertutup, aplikasi **menolak** lebih
  dulu. Operator harus mencentang **koreksi periode tertutup** dan mengisi
  alasan minimal 5 karakter. Ini bukan konfirmasi peringatan biasa; alasannya
  terpisah.
- Aksi di tahun terbuka berjalan seperti biasa tanpa centang tambahan.
- Setiap override dicatat di audit `PINJAMAN-PERIODE-TERTUTUP` beserta aksi,
  tahun, tanggal mulai, nilai lama/baru, dan alasan. Jurnal, GL, dan Saldo Awal
  2050 **tidak** berubah karena aksi ini.
- Laporan pinjaman periode tertutup tidak menjadi beku. Yang dijamin adalah
  setiap perubahan meninggalkan jejak audit, bukan reproduksi angka lama yang
  persis. **Jangan memalsukan `tanggal_mulai`** agar lolos guard; tanggal palsu
  merusak jadwal, Kartu Utang, dan atribusi 2050.

#### Kartu utang / mutasi bulanan

**Kartu Utang / Mutasi Bulanan** ada di sub-tab **Laporan** (dari daftar bisa
langsung lewat tombol **Kartu utang** atau tautan di halaman detail). Bagian ini
menampilkan mutasi pokok, bunga, denda, dan kas keluar setiap bulan. Pilih
pinjaman, tahun, dan bulan (kosongkan bulan untuk satu tahun penuh; default
tahun berjalan).

- **Saldo awal** periode mengikuti tanggal mulai pinjaman. Sebelum tanggal
  pencairan/pencatatan, saldo awal dan akhir **0** dan tidak ada baris
  pembayaran; laporan menampilkan pesan bahwa pinjaman belum mulai.
  - **Pinjaman pencairan baru** menampilkan kolom **Pencairan** sebesar sisa
    pokok awal pada bulan pencairan (saldo awal bulan itu 0), lalu saldo
    berantai bulan ke bulan.
  - **Pinjaman sudah berjalan** tidak punya arus kas pencairan. Kolom **Saldo
    awal tercatat** menampilkan snapshot sisa pokok pada bulan
    `tanggal_mulai` dengan catatan “bukan arus kas”; angka itu tidak dihitung
    sebagai pembayaran atau kas masuk.
  - **Saldo akhir** bulan = saldo awal + pencairan + saldo awal tercatat −
    pokok bulan itu; saldo berantai bulan ke bulan dan berakhir sama dengan
    outstanding pinjaman. Total pembayaran dan outstanding tidak berubah karena
    cara membaca saldo awal ini.
- **Pokok** di laporan adalah penurunan akun `2050 HUTANG LAIN-LAIN`;
  **bunga** adalah beban akun bunga pinjaman; **denda** adalah beban denda; dan
  **kas keluar** adalah kredit kas/bank pada jurnal pembayaran yang tertaut.
- Tabel **Jadwal vs Realisasi** membandingkan pokok/bunga jadwal dengan nominal
  jurnal per angsuran. Selisih negatif berarti kurang bayar. Jadwal tidak
  diubah oleh realisasi. Bila angsuran dicicil (lebih dari satu pembayaran),
  kolom jurnal menampilkan bukti pembayaran pertama ditambah penanda jumlah
  pembayaran.
- Tombol **Lihat jurnal** per bulan menampilkan nomor bukti, tanggal jurnal,
  tanggal link pembayaran, dan ID jurnal untuk drill-down. Semua angka dibaca
  dari baris jurnal; total bulanan/saldo **tidak disimpan** di tabel pembayaran.

#### Rekonsiliasi 2050 vs jadwal pinjaman

Klik **Periksa rekonsiliasi** di header halaman (tersedia di semua sub-tab)
untuk membuka modal baca-saja. Modal menampilkan status setiap pinjaman:
**Cocok** atau **Selisih**, beserta outstanding menurut jurnal **2050 HUTANG
LAIN-LAIN**, outstanding menurut jadwal, dan nominal selisihnya. Rekonsiliasi
tidak lagi dirender permanen di halaman dan hanya dimuat saat tombol diklik.

- Untuk pinjaman **pencairan baru**, outstanding GL dihitung dari kredit 2050
  pada jurnal pencairan dikurangi debit 2050 pada jurnal pembayaran yang
  tertaut. Untuk pinjaman **sudah berjalan**, saldo awalnya adalah sisa pokok
  awal yang sudah tercatat di **Saldo Awal 2050**.
- Outstanding jadwal dihitung dari sisa pokok awal dikurangi pokok aktual pada
  jurnal pembayaran yang tertaut. Bila jurnal pembayaran tidak memakai akun
  2050 (mis. pokok salah akun), selisihnya akan terlihat.
- Perbandingan **hanya memakai jurnal yang tertaut ke pinjaman itu**. Saldo
  2050 untuk utang non-LPD dan jurnal 2050 yang belum ditautkan tidak ikut
  dibandingkan; link pembayaran yang hilang tidak terdeteksi oleh pemeriksaan
  per pinjaman ini.
- Bila muncul **Selisih**, periksa jurnal pencairan, jurnal pembayaran (akun
  pokok dan link `pinjaman_bayar`), atau Saldo Awal 2050. Aplikasi
  **tidak mengoreksi otomatis** dan tidak menyediakan tombol koreksi di modal
  ini. Koreksi data lama dilakukan lewat jurnal koreksi/reversal oleh akuntan
  pendamping. Pinjaman yang bersih tidak menampilkan peringatan.

### 2.5b Piutang petugas (kas sudah diterima petugas, belum disetor)

Pada instalasi ini `1050 PIUTANG LAIN LAIN` dipakai untuk **kas yang sudah
diterima petugas tetapi belum disetor** ke kas pura: pendapatan sudah diakui
saat petugas melaporkan, sedangkan kas pura baru bertambah ketika petugas
menyetor. Tidak ada daftar pihak/debitur; tulis nama petugas di **Keterangan**.

| Tahap | Form | Jurnal yang dibuat sistem |
|---|---|---|
| Petugas melaporkan penerimaan | **Catat Piutang** | Debit `1050 PIUTANG LAIN LAIN` / Kredit akun pendapatan |
| Petugas menyetor ke kas pura | **Terima Uang**, sumber `1050` | Debit kas/bank / Kredit `1050 PIUTANG LAIN LAIN` |

1. Buka **Transaksi** → **Catat Piutang**. Pilih tanggal, akun pendapatan
   (mis. `4050 PENDAPATAN LAIN LAIN`), nominal, dan keterangan berisi nama
   petugas. Kas pura belum bertambah (uang masih di petugas) dan piutang `1050`
   bertambah.
2. Saat petugas menyetor, buka **Transaksi** → **Terima Uang**, pilih
   kas/bank tujuan dan sumber `1050 PIUTANG LAIN LAIN`. **Jangan** memilih akun
   pendapatan lagi karena pendapatan sudah diakui pada langkah 1.
3. Pembayaran sebagian juga boleh. Setiap pelunasan mengurangi saldo `1050`;
   sisanya tetap terlihat di Buku Besar dan Neraca.
4. Pembentukan piutang tidak mengubah kas. Pelunasan/setoran `1050` tampil di
   Arus Kas kelompok **Operasi**, karena pada instalasi ini `1050` dipakai untuk
   kas belum disetor dari pendapatan operasional. Total kas dan saldo akhir
   tidak berubah oleh klasifikasi ini.
5. Koreksi piutang lama atau jurnal yang salah tetap lewat Jurnal Umum oleh
   akuntan pendamping.

> **Catatan pemakaian di instalasi ini.** Fitur ini dipakai untuk **kas belum
> disetor**: uang yang sudah diterima petugas tetapi belum disetor ke pengurus.
> **Catat Piutang** mengakui pendapatan saat petugas melaporkan, sedangkan
> **Terima Uang**/setoran hanya melunasi `1050` dan tidak mengakui pendapatan
> kedua kali. Tidak ada rincian per petugas — tulis nama petugas di
> **Keterangan**. Label menu tetap **Catat Piutang**.

### 2.6 Jurnal Umum (untuk akuntan pendamping)

> **Mode lanjutan.** Menu **Jurnal Umum** tidak tampil untuk operator
> harian. Akuntan/pendamping membukanya lewat **Pengaturan → Mode lanjutan**,
> lalu menekan **Aktifkan mode lanjutan** dan menyetujui konfirmasi. Setelah
> aktif, menu Jurnal Umum muncul di grup **Data & Sistem**. Ini adalah tampilan
> debit/kredit mentah untuk pemeriksaan, bukan menu input harian. Mematikan
> mode menyembunyikan menu lagi; bila tab Jurnal Umum sedang terbuka, aplikasi
> kembali ke Dashboard. Pilihan tersimpan per profil di perangkat ini.

Menu **Jurnal Umum** dipakai bila transaksi tidak cocok dengan form terpandu,
atau untuk pemeriksaan. Di sini debit/kredit diisi manual:

> **Jenis jurnal di layar ini selalu `UMUM`.** Transaksi harian (Terima Uang,
> Bayar, Pindah Dana, Catat/Bayar Utang Usaha, Catat Piutang) harus lewat tab
> **Transaksi**;
> panjar lewat **Buku Panjar**; koreksi lewat tombol **Koreksi**; dan saldo awal
> lewat **Wizard Saldo Awal**. Aplikasi menolak jenis dokumen lain dari layar
> Jurnal Umum.

1. Pilih tanggal, isi keterangan dan nomor bukti (opsional; sistem menyarankan
   `JU-...`).
2. Tambah baris akun, isi debit **atau** kredit. Total debit dan kredit tampil
   langsung.
3. Tombol simpan hanya aktif bila total debit = total kredit.
4. Gunakan **Koreksi** untuk memperbaiki jurnal yang sudah tersimpan. Jangan
   pernah menghapus jurnal. Koreksi membuat jurnal balik + alasan, lalu
   menawarkan **Koreksi & isi ulang** dengan data lama sebagai awalan.

**Tanggal koreksi:** jurnal balik otomatis memakai **tanggal jurnal asli**, bukan
tanggal hari ini, supaya koreksi tidak memindahkan laba ke tahun yang salah.
Tanggal balik boleh diubah secara eksplisit, termasuk ke tahun berbeda; aplikasi
tidak memblokir, tetapi menampilkan peringatan kuning bila tanggal balik dan
tanggal pengganti jatuh di tahun berbeda. Baca peringatan itu sebelum melanjutkan.

### 2.7 Mulai pembukuan di tengah tahun (cut-over)

Tahun buku tetap **Januari–Desember**. Bila pura mulai memakai aplikasi pada
1 Juli 2026, jangan membuat tahun buku fiskal Juli–Juni dan jangan memasukkan
transaksi pendapatan/beban Januari–Juni 2026. Cut-over hanya membutuhkan dua hal:

1. **Tanggal mulai pembukuan** = tanggal cut-over, misalnya `2026-07-01`.
2. **Saldo awal aset, kewajiban, dan ekuitas** per tanggal itu. Selisih otomatis
   menjadi `3000 MODAL`, jadi operator tidak perlu menghitung debit/kredit.

Saldo awal **hanya berisi akun neraca** (kas/bank, panjar, aset lain, dan
hutang). Jangan memasukkan akun pendapatan `4xxx` atau beban `5xxx` ke Saldo
Awal. Laba sebelum cut-over tidak boleh dicatat sebagai pendapatan/beban 2026;
hasil usaha sebelum cut-over sudah menjadi bagian ekuitas/modal awal. Setelah
cut-over, catat pendapatan dan beban mulai tanggal tersebut lewat form harian.

**Contoh jurnal saldo awal per 2026-07-01:**

| Akun | Debit | Kredit |
|---|---:|---:|
| `1001 KAS` | Rp 25.000.000 | — |
| `1029 BANK` (contoh) | Rp 75.000.000 | — |
| `2050 HUTANG LAIN-LAIN` | — | Rp 20.000.000 |
| `3000 MODAL` (selisih) | — | Rp 80.000.000 |
| **Total** | **Rp 100.000.000** | **Rp 100.000.000** |

Laba 2026 adalah **tahun pertama (parsial)**: hanya transaksi
`2026-07-01` s/d `2026-12-31`. Ini **normal, bukan error**. Laba tersebut juga
yang akan terlihat saat **Kunci Periode 2026** dilakukan pada 2027. Kunci
periode tetap tidak membuat jurnal penutup dan tidak memindahkan P&L ke modal.

> Bila aplikasi sudah terlanjur memakai tanggal mulai 1 Januari, jangan
> mengubahnya menjadi tanggal setelah jurnal pertama. Untuk data yang sudah
> berjalan, mulai tengah tahun hanya dilakukan pada database baru sebelum ada
> jurnal, lalu isi Saldo Awal.

### 2.8 Daftar Akun (tambah/ubah/nonaktifkan akun)

Menu **Daftar Akun** menampilkan seluruh COA yang dipakai aplikasi. Di sini
operator dapat mengelola akun **Beban**, **Pendapatan**, atau **Kas/Bank/LPD**
baru tanpa menunggu update aplikasi:

1. Buka **Daftar Akun**.
2. Isi **Kode akun** 4 digit yang belum dipakai:
   - Beban `5xxx`, mis. `5011`;
   - Pendapatan `4xxx`, mis. `4043`;
   - Kas/Bank/LPD baru wajib di rentang khusus **`1100`–`1199`**, mis. `1101`.
3. Pilih **Jenis akun**. Untuk **Aktiva** (kas/bank/LPD), pilih **Kelompok
   akun** (`Kas`, `Bank`, atau `LPD`) dan pastikan **Dompet kas/bank (is_kas)**
   tercentang. Akun kas/bank baru otomatis bersaldo normal **Debit**.
4. Isi **Nama akun**, lalu tekan **Tambah Akun**. Akun langsung muncul di form
   **Transaksi**, **Pindah Dana**, **Buku Panjar**, pembayaran, **Jurnal Umum**,
   dan laporan.
5. Setiap penambahan tercatat di **Riwayat Audit** dengan aksi **Tambah akun**.

Akun kas/bank/LPD baru langsung ikut dihitung di **total kas** dan muncul di
pilihan dompet. Kode `1100`–`1199` dicadangkan agar tidak bentrok dengan akun
client di `KODE AKUN.csv`. Jangan memakai kode itu untuk beban/pendapatan.

Enam akun hasil persetujuan 2026-10-30 sudah tersedia otomatis dan **tidak
menggantikan** akun lama:

- **5060 PENGELUARAN AIR, LISTRIK, TELEPON (OPERASIONAL)** — Beban. Akun lama
  **5010 BAGA SUAR (TELPON, LISTRIK, PDAM)** tetap aktif.
- **5061 PENGELUARAN ARTOS (UPACARA)** — Beban. Akun lama **5050 BIAYA
  LAIN-LAIN** tetap aktif.
- **5062 PENGELUARAN BANTEN RUTIN (HARIAN)** — Beban. Akun lama **5004 BAGA
  UPAKARA** tetap aktif.
- **5063 BEBAN BUNGA PINJAMAN** — Beban. Akun lama **5050 BIAYA LAIN-LAIN**
  tetap aktif. 5063 adalah akun bunga pinjaman LPD dan merupakan pilihan
  default akun bunga di form pinjaman LPD; 5050 tetap untuk biaya lain-lain
  dan **denda**, sehingga tidak boleh dipakai sebagai akun bunga.
- **4060 PENDAPATAN WEWEDALAN (UPACARA)** — Pendapatan. Akun lama **4008
  PENDAPATAN PUNIA** dan **4041 PENDAPATAN SESARI** tetap aktif.
- **4006 PENDAPATAN PARKIR BPD (KHUSUS)** — Pendapatan. Akun lama **4005
  PENDAPATAN PARKIR** tetap aktif.

Pilih akun yang paling spesifik untuk transaksi baru. Jangan menonaktifkan akun
lama hanya karena akun baru tersedia; keduanya boleh dipakai sesuai kebutuhan.

Untuk akun yang sudah ada:

- **Ubah** — memperbaiki nama akun **tambahan**. Kode dan jenis akun tetap agar
  histori jurnal tidak berubah. Perubahan nama tercatat di audit.
- **Nonaktifkan** — akun tidak muncul lagi di form input baru, tetapi jurnal
  dan laporan lama tetap utuh. Akun bisa **diaktifkan kembali**. Akun
  **bawaan** juga boleh dinonaktifkan (mis. `5010` yang digantikan `5060`),
  tanpa mengubah namanya.
- **Hapus** — hanya untuk akun **tambahan** dan hanya berhasil bila akun belum
  pernah dipakai di jurnal atau panjar. Bila sudah dipakai, sistem menolak dan
  menyarankan **Nonaktifkan** agar histori tidak hilang.

Contoh: `5011 PENGELUARAN ARTOS` (Beban), `4043 PENDAPATAN WEWEDALAN`
(Pendapatan), atau `1101 BANK BPD REKENING BARU` (Kas/Bank, kelompok Bank).

Akun bawaan **tidak bisa diubah namanya atau dihapus**, tetapi status aktifnya
boleh diubah. Empat akun sistem tetap tidak bisa dinonaktifkan karena dibutuhkan
wizard/alur: **3000 MODAL** (penyeimbang Saldo Awal), **1040 UANG PANJAR**
(jurnal panjar), **1050 PIUTANG** (pelunasan piutang dan data lama), dan
**2050 HUTANG LAIN-LAIN** (utang/pinjaman). Akun sistem ini ditandai **Sistem**
di tabel dan tidak menampilkan tombol Nonaktifkan.

Setiap perubahan status aktif/nonaktif dicatat di **Riwayat Audit** sebagai
**Nonaktifkan akun** atau **Aktifkan akun** beserta alasannya. Akun nonaktif
tetap tampil di jurnal, Buku Besar, Neraca Saldo, Laba Rugi, Neraca, dan Arus
Kas historis beserta saldonya; akun itu hanya hilang dari pilihan input baru.

Setiap akun menyimpan metadata **is_kas** (dompet kas/bank), **kelompok**
(`KAS`, `BANK`, `LPD`, `PANJAR`, `PIUTANG`, `HUTANG`, `EKUITAS`, `PENDAPATAN`,
`BEBAN`), dan **sumber** (`BAWAAN` dari CSV/COA atau `TAMBAHAN` buatan
operator). Akun `TAMBAHAN` tidak pernah ditimpa saat aplikasi membuka database
atau memperbarui COA bawaan.

---

## 3. Rutinitas mingguan dan bulanan

### Mingguan

- Buka **Dashboard**, periksa **Saldo Kas & Bank**, **Laba/Rugi tahun berjalan**,
  dan badge **Neraca Saldo: Seimbang**.
- Periksa **Jurnal Terakhir** dan **Backup Terakhir**.
- Lakukan **Backup Lengkap** ke flashdisk/Drive — ini jalur yang disarankan.
  **Backup file .db** hanya untuk kebutuhan lanjutan (satu file database,
  tanpa manifest).

### Bulanan

1. Periksa laporan **Buku Besar** dan **Neraca Saldo** (akuntan pendamping).
   Di Neraca Saldo, pilih **Tahun berjalan** (default) untuk trial balance tahun
   buku saja, atau **Kumulatif sejak awal** untuk seluruh riwayat. Pada mode
   tahun berjalan, laba tahun sebelumnya diringkas pada baris
   **Laba ditahan sebelum periode** — baris ini bukan akun yang bisa diposting.
2. Periksa **Laba Rugi**, **Neraca**, dan **Arus Kas**.
3. Buat **Backup Lengkap** dalam satu folder bertanggal,
   misalnya `backup-2026-10-31`. Ini jalur utama; jangan mengandalkan satu file
   **Backup file .db** kecuali diminta pendamping.
4. Catatan: **kunci periode hanya untuk tahun yang sudah selesai**, bukan
   penutupan bulanan. Tidak ada penutupan bulanan di aplikasi ini.

---

## 4. Pembaruan aplikasi (khusus versi installer)

Versi **installer** bisa memperbarui dirinya sendiri tanpa membuka browser:

1. Saat ada versi baru, muncul banner **“Versi x.y.z tersedia”** di bagian atas
   layar. Banner juga bisa dibuka lewat **Pengaturan → Pembaruan Aplikasi**.
2. Tekan **Unduh update**. Progres unduhan terlihat di banner; aplikasi boleh
   tetap dipakai.
3. Setelah unduhan selesai, tekan **Pasang & mulai ulang** dan setujui
   konfirmasi. Aplikasi ditutup sebentar, installer dipasang, lalu aplikasi
   dibuka kembali.
4. Data pembukuan **tidak berubah**: yang diganti hanya file program. Sebelum
   memasang, aplikasi tetap membuat backup harian dan menutup file data dengan
   rapi.

Catatan:

- Pembaruan memerlukan **koneksi internet**. Bila gagal, banner menampilkan
  pesan yang bisa dicoba lagi; pembukuan tetap berjalan normal.
- Versi **portable tidak mendukung pembaruan otomatis**. Unduh installer/exe
  portable terbaru dari halaman rilis lalu ganti file lamanya (lihat
  `panduan-portable.md`).
- Jangan menutup paksa aplikasi saat proses **Memasang…** berjalan.

## 5. Kunci periode tahunan

Kunci periode adalah **penanda tahun selesai + kunci tanggal + catatan**. Ini
bukan jurnal penutup dan bukan tempat menyimpan angka laba: laba dan laba
ditahan selalu dihitung ulang dari jurnal.

Kunci periode **tidak membuat jurnal penutup** dan tidak memindahkan
pendapatan/beban ke modal. Jangan membuat jurnal penutup manual; aplikasi menolak
jurnal yang mencampur akun pendapatan/beban dengan ekuitas dalam satu jurnal
(kecuali jurnal **Saldo Awal** dari wizard).

1. Pastikan laporan tahun tersebut sudah diperiksa dan **Neraca Saldo seimbang**.
2. Buka menu **Kunci Periode**.
3. Isi **Tahun** yang akan dikunci. Hanya tahun yang sudah selesai yang boleh
   (mis. pada 2026 hanya sampai 2025). Tahun berjalan ditolak.
4. Tekan **Pratinjau laba**, periksa laba dan laba ditahan.
5. Tekan **Backup otomatis & lanjut** — sistem membuat backup `.db` lebih dulu.
6. Isi catatan (opsional), lalu **Konfirmasi kunci periode**.

Riwayat kunci periode menampilkan **tahun**, **laba yang dihitung ulang**, dan
**catatan**. Lokasi file backup tidak disimpan di riwayat; backup otomatis tetap
dibuat sebagai berkas terpisah di folder `backups`.

Setelah kunci periode, tanggal pada tahun tersebut terkunci. Koreksi masih boleh,
tetapi wajib memberi **alasan** dan tercatat di **Riwayat Audit**. Mengunci ulang
tahun yang sama juga tercatat sebagai `TUTUP-ULANG`.

Bila pembukuan dimulai di tengah tahun (mis. `2026-07-01`), tahun itu adalah
**tahun pertama (parsial)**. Laba yang ditampilkan dan dikunci hanya laba sejak
tanggal mulai sampai 31 Desember, dan itu memang benar. Tidak ada jurnal penutup
yang dibuat untuk tahun parsial ini.

---

## 6. Backup, restore, dan ganti laptop

### 6.1 Apa yang harus dibackup

| Yang dibackup | Letaknya | Backup Lengkap (disarankan) | Backup file `.db` (lanjutan) |
|---|---|---|---|
| Database | file `pura.db` | ya | ya — hanya database |
| Manifest | file `manifest.json` | ya | tidak ada |
| Backup otomatis | folder `backups` | bukan sumber data, hanya salinan | bukan sumber data, hanya salinan |

- **Backup otomatis harian:** aplikasi membuat satu file `auto-YYYY-MM-DD.db`
  di folder `backups` saat dibuka (dan saat aplikasi dibiarkan terbuka),
  menyimpan 7 file terakhir. Backup ini **sengaja berupa satu file database**
  karena aplikasi tidak lagi menyimpan file bukti terpisah; tidak ada folder
  lain yang perlu ikut disalin. Backup otomatis adalah jaring pemulihan cepat,
  **bukan pengganti Backup Lengkap**.
- **Backup Lengkap (disarankan):** **Dashboard → Backup Lengkap**, lalu pilih
  folder induk. Aplikasi membuat satu folder berisi `pura.db` dan
  `manifest.json`. Pakai cara ini untuk arsip jangka panjang, pindah laptop,
  atau sebelum perubahan besar.
- **Backup file .db (lanjutan):** **Dashboard → Backup file .db**, lalu
  pilih lokasi penyimpanan (flashdisk/Drive). File ini hanya berisi database
  dan **tidak punya manifest**. Gunakan hanya bila diminta pendamping.

Simpan backup dalam **satu folder bertanggal**. Backup **tidak terenkripsi**;
simpan di media yang aman dan pisahkan dari laptop.

> **Penting — file backup tidak terenkripsi, dan PIN bukan enkripsi.** PIN hanya
> mengunci aplikasi di layar; PIN **tidak** mengunci isi file `pura.db` maupun
> backup-nya. Siapa pun yang menemukan file backup dapat membukanya dengan alat
> SQLite biasa, tanpa PIN. Untuk rilis ini aplikasi belum menyediakan enkripsi
> backup (opsi enkripsi penuh/arsip berpassword akan dibahas sebagai tiket
> terpisah).
>
> Langkah praktis:
> 1. Simpan backup di **laptop sendiri** atau **disk/flashdisk yang terenkripsi**
>    (mis. BitLocker di Windows atau FileVault di macOS). Bila media tidak bisa
>    dienkripsi, simpan di tempat terkunci dan jangan dibawa sembarangan.
> 2. **Jangan unggah ke cloud publik** atau mengirim lewat chat/email. Bila perlu
>    cloud, gunakan penyimpanan pribadi yang terenkripsi dan batasi aksesnya.
> 3. **Hapus salinan lama** yang tidak lagi dipakai, termasuk di flashdisk dan
>    folder unduhan, agar tidak ada salinan data yang terlupakan.
> 4. Jangan menyalin file `pura.db`/backup ke komputer bersama atau warnet.
> 5. Ganti PIN secara berkala dan aktifkan auto-kunci; ingat bahwa itu hanya
>    melindungi aplikasi yang sedang terbuka, **bukan** file yang disalin.

### 6.2 Restore database

Ada dua pilihan di **Dashboard**:

- **Pulihkan Lengkap (disarankan)** — pilih folder hasil **Backup Lengkap** yang
  berisi `manifest.json` dan `pura.db`. Manifest diperiksa lebih dulu, sehingga
  aplikasi tahu folder itu memang backup lengkap.
- **Pulihkan file .db (lanjutan/berisiko)** — memulihkan database dari satu
  file `.db`. Jalur ini **hanya memulihkan database**, **tidak memvalidasi
  manifest.json**, dan selalu meminta dua konfirmasi. Gunakan hanya bila folder
  Backup Lengkap tidak tersedia atau Anda diminta pendamping.

Langkah umum:

1. Tutup pekerjaan lain; jangan menutup aplikasi saat restore berjalan.
2. Buka **Dashboard** dan pilih **Pulihkan Lengkap** (disarankan). Untuk file
   `.db`, pilih **Pulihkan file .db** dan baca peringatan lanjutannya.
3. Baca peringatan, lalu pilih folder backup lengkap atau file `.db`.
4. Sistem memvalidasi isi backup sebelum menyentuh data aktif: file SQLite
   terbaca, `integrity_check` lolos, tidak ada baris foreign key yatim,
   **skema harus baseline v2**, 12 tabel wajib tersedia, dan audit akuntansi
   tidak menemukan masalah. Pulihkan Lengkap juga memeriksa `manifest.json`;
   Pulihkan file .db tidak. Setelah lolos, sistem membuat cadangan data lama
   (`pre-restore-<waktu>.db`) lalu mengganti data aktif.
5. Setelah selesai, periksa **Dashboard**, **Neraca Saldo**, dan beberapa jurnal.

**Hanya backup dengan skema baseline v2 yang didukung.** Backup dari skema lama
ditolak; tidak ada migrasi atau pre-upgrade. Bila aplikasi menolak database lama
saat dibuka, jangan menimpa file lama: pulihkan backup v2 yang sehat. Untuk DB
dev, gunakan `npm run db:reset-dev` yang memindahkan file lama lebih dulu.
Jangan menimpa backup yang sah.

### 6.3 Ganti laptop

**Cara paling aman (installer):**

1. Di laptop lama: buka **Dashboard → Backup Lengkap** dan simpan foldernya ke
   flashdisk/Drive.
2. Di laptop baru: pasang aplikasi, buat PIN, lalu
   **Dashboard → Pulihkan Lengkap** dan pilih folder backup tadi.
3. Buka aplikasi dan periksa beberapa jurnal serta **Neraca Saldo**.

Bila terpaksa memakai **Backup file .db**, ingat bahwa restore hanya
memulihkan database dari file tersebut: manifest tidak ada, tidak ada validasi
manifest, dan aplikasi meminta konfirmasi tambahan. Jalur **Backup Lengkap →
Pulihkan Lengkap** tetap yang paling aman.

**Cara portable:** tutup aplikasi, lalu salin **seluruh folder portable**
(file `.exe`, `data`, `backups`) ke flashdisk/laptop baru. Jangan hanya
menyalin file `.exe`.

---

## 7. PIN dan auto-kunci

- PIN terdiri dari **6 digit**. Ganti di **Pengaturan → Kunci Aplikasi (PIN)**.
- PIN lama wajib benar saat mengganti PIN.
- **Kode darurat** dibuat acak per-install saat PIN pertama dibuat dan tampil
  **sekali** dalam modal “Simpan kode darurat ini”. Catat di kertas/dokumen
  fisik, simpan terpisah dari laptop, dan jangan kirim lewat chat. Database hanya
  menyimpan hash+salt — kode tidak bisa dibaca ulang dari aplikasi.
- Ganti kode darurat di **Pengaturan → Kode Darurat** (butuh PIN terbuka). Kode
  baru tampil sekali; kode lama langsung tidak berlaku. Instalasi lama yang
  belum punya kode akan diminta mengaturnya di sana.
- Kunci otomatis diatur di **Pengaturan → Kunci otomatis** (batas yang
  diizinkan ditampilkan di layar).
- Aplikasi selalu terkunci saat dibuka ulang. Ini disengaja.

> **Penting — PIN bukan enkripsi.** PIN hanya kunci akses aplikasi; isi
> `pura.db` tidak dienkripsi. Siapa pun yang memegang file `pura.db` atau
> backup-nya bisa membuka dan membaca data dengan alat SQLite biasa, tanpa PIN.
> Kunci otomatis hanya menghalangi orang yang memakai aplikasi yang sedang terbuka,
> bukan orang yang menyalin file. Lindungi laptop dengan akun Windows dan
> enkripsi disk (mis. BitLocker), dan simpan media backup di tempat aman.

---

## 8. Arti pesan penting

| Pesan | Artinya | Yang harus dilakukan |
|---|---|---|
| **Kas akan minus** | Transaksi membuat saldo kas/bank di akun itu negatif (kas minus). | Periksa saldo awal dan tanggal. Bila memang benar (kas belum tercatat), isi alasan minimal 5 karakter lalu konfirmasi; bila ragu, jangan simpan. |
| **Periode sudah terkunci** | Tanggal transaksi berada di tahun yang sudah ditutup. | Bila koreksi memang perlu, isi **alasan** minimal 5 karakter. Koreksi tercatat di audit. |
| **Nomor bukti sudah dipakai** | Nomor `JU-...` sudah ada. | Ganti nomor atau kosongkan agar sistem membuat nomor berikutnya. |
| **Neraca Saldo: Selisih** | Ada jurnal yang tidak seimbang (seharusnya tidak terjadi). | Jangan kunci periode. Periksa Jurnal Umum dan hubungi pendamping. |
| **Aplikasi terkunci** | Sesi PIN habis karena idle. | Masukkan PIN kembali. |
| **Terlalu banyak salah** | PIN salah 5 kali. | Tunggu 60 detik, lalu coba lagi dengan hati-hati. |
| **Backup gagal** | Media penyimpanan penuh/tidak bisa ditulis. | Ganti lokasi simpan, pastikan flashdisk tidak dikunci, coba lagi. |
| **Database tidak kompatibel** | File database/backup memakai skema lama atau bukan skema baseline v2. | Pindahkan atau hapus file database lama, lalu jalankan aplikasi lagi. Untuk backup, pilih backup berskema v2 buatan aplikasi versi ini. |
| **Tahun belum boleh dikunci** | Kunci periode hanya untuk tahun yang sudah selesai. | Kunci tahun lalu lebih dulu; tahun berjalan jangan dikunci. |

---

## 9. Cetak, pratinjau, dan PDF

Semua laporan memakai alur yang sama:

1. Buka laporan (mis. **Jurnal Umum**, **Buku Besar**, **Neraca Saldo**,
   **Laba Rugi**, **Neraca**, **Arus Kas**, atau **Buku Panjar**).
2. Atur periode/akun/cut-off.
3. Tekan **Pratinjau Cetak**. Periksa kop, periode, kolom, dan nomor halaman.
4. Tekan **Cetak** untuk printer, atau **Simpan PDF** untuk file PDF.
5. **Ekspor Excel** tetap tersedia bila perlu diolah lagi.

Setelah file tersimpan, kotak hijau menampilkan lokasi file beserta tombol
**Buka file** (membuka Excel/PDF dengan aplikasi bawaan) dan **Tampilkan di
folder** (membuka Finder/Explorer dan menyorot filenya). Kedua tombol bekerja
di Windows, macOS, dan Linux, dan hanya bisa membuka file yang baru saja
diekspor dari aplikasi pada sesi yang sama.

Template sudah A4 dan otomatis memilih orientasi: portrait untuk laporan biasa,
landscape untuk Buku Besar. Header tabel diulang di halaman berikutnya. Tidak
perlu mengatur ukuran kertas manual.

---

## 10. Troubleshooting singkat

| Masalah | Solusi |
|---|---|
| Aplikasi seolah tidak terbuka saat diklik dua kali | Periksa taskbar. Aplikasi hanya boleh satu instance; jendela lama difokuskan. |
| Layar minta PIN terus | PIN salah/blokir sementara, atau auto-kunci terlalu pendek. Tunggu, lalu ubah idle di Pengaturan. |
| Laporan tidak berubah setelah input | Pastikan tanggal jurnal masuk rentang/cut-off laporan, lalu muat ulang laporan. |
| Angka kas berbeda dengan uang fisik | Periksa Buku Besar akun kas, cari jurnal yang salah, lalu gunakan **Koreksi** (bukan hapus). |
| Restore berhenti di tengah | Jangan tutup aplikasi. Tunggu; bila gagal, aplikasi otomatis memakai data lama dan menampilkan pesan. |
| Portable dipindah ke laptop lain tetapi data kosong | Yang disalin hanya `.exe`. Salin seluruh folder portable (`data`, `backups`). |
| Aplikasi portable tidak bisa menulis | Jangan taruh di folder read-only seperti `Program Files` atau folder jaringan. Pindahkan ke folder biasa, mis. `D:\Keuangan Pura`. |
| Komputer mati saat input | Buka aplikasi lagi; data yang sudah tersimpan ada di `pura.db`, data yang belum ditekan Simpan tidak tersimpan. |

Bila masalah tidak selesai: **jangan menghapus `pura.db`**. Backup dulu file
`.db`, lalu hubungi akuntan pendamping/pengembang.

---

## 11. Runbook singkat (pemulihan)

Tiga masalah di bawah ini butuh langkah berbeda. Bila ragu, salin dulu file
`pura.db` ke tempat aman dan hubungi pendamping; **jangan menghapus atau
menimpa database aktif**.

### 11.1 Saldo awal salah

1. Buka tab **Transaksi**.
2. Pada kartu **Saldo Awal**, tekan **Koreksi Saldo Awal**. Tombol ini tersedia
   karena saldo awal sudah pernah disimpan; form saldo awal biasa tetap terkunci
   agar tidak ada saldo awal kedua.
3. Form terisi saldo saat ini. Perbaiki nominal/tanggal/keterangan sesuai
   kondisi sebenarnya.
4. Tulis **alasan koreksi minimal 5 karakter**, misalnya “Kas awal kurang catat
   Rp 500.000”.
5. Periksa pratinjau: selisih dan baris penyeimbang `3000 MODAL`. Tekan
   **Simpan**.
6. Buka **Neraca Saldo**, **Neraca**, dan **Buku Besar** untuk memastikan laporan
   memakai angka baru.

Jurnal lama **tidak dihapus dan tidak diedit**. Sistem membuat jurnal balik +
jurnal penyesuaian, mencatat audit **KOREKSI-SALDO-AWAL**, dan semua laporan
menghitung ulang dari jurnal sehingga memakai angka baru. Jurnal lama tetap
terlihat di audit dan Buku Besar. Bila hasilnya masih salah, ulangi langkah yang
sama dengan alasan baru; koreksi berikutnya membalik penyesuaian terakhir, bukan
saldo awal asli.

### 11.2 Backup dan restore

**Membuat backup**

1. Buka **Dashboard**.
2. Tekan **Backup Lengkap** (disarankan) dan pilih folder induk. Hasilnya satu
   folder berisi `pura.db` + `manifest.json`.
3. **Backup file .db** hanya untuk kebutuhan lanjutan: satu file database,
   tanpa manifest.
4. Simpan di **media/disk terenkripsi**, pisahkan dari laptop, dan hapus salinan
   lama yang tidak dipakai. Backup **tidak terenkripsi**; **PIN bukan enkripsi**
   dan tidak melindungi isi file.

**Memulihkan**

1. Tutup pekerjaan lain dan jangan menutup aplikasi saat restore berjalan.
2. **Dashboard → Pulihkan Lengkap** (disarankan) lalu pilih folder Backup Lengkap;
   atau **Pulihkan file .db** untuk satu file `.db` (jalur lanjutan, baca
   peringatannya).
3. Konfirmasi. Sistem memeriksa backup (SQLite terbaca, integritas, foreign key,
   skema v2, 12 tabel wajib) sebelum menyentuh data aktif.
4. Sistem membuat cadangan otomatis **`pre-restore-<waktu>.db`** berisi data
   lama, lalu mengganti data aktif.
5. Setelah selesai aplikasi **terkunci** dan meminta **PIN**. PIN tidak berubah
   karena restore database; masukkan PIN yang biasa dipakai.
6. Periksa **Dashboard**, **Neraca Saldo**, dan beberapa jurnal.

### 11.3 Database ditolak (skema tidak kompatibel / tabel atau kolom hilang)

Pesan seperti “skema tidak kompatibel”, “versi database tidak didukung”, atau
yang menyebut **tabel/kolom wajib hilang** berarti aplikasi menolak file sebelum
mengubahnya.

1. **Jangan membuat DB baru** dan **jangan menimpa atau menghapus** file database
   yang ditolak. Jangan mencoba menambal tabel/kolom dengan alat SQLite.
2. Tutup aplikasi. Salin file database yang bermasalah ke tempat aman, misalnya
   `pura-rusak-<tanggal>.db`.
3. **Pulihkan dari backup sehat** lewat **Dashboard → Pulihkan Lengkap** atau
   **Pulihkan file .db**. Ini jalur yang disarankan.
4. Bila tidak ada backup sehat atau restore juga ditolak, **hubungi pendamping**.
   Aplikasi tidak memigrasikan dan tidak membuat ulang tabel/kolom yang hilang.

Database v2 yang tidak lengkap **harus dipulihkan dari backup**, bukan dibuat
ulang. Membuat database baru hanya untuk file skema lain/asing yang memang tidak
didukung, dan hanya setelah file lama dipindahkan (bukan ditimpa) serta
dipastikan tidak ada data yang perlu diselamatkan.

**PIN bukan enkripsi** dan **backup tidak terenkripsi** — perlindungan file
adalah tanggung jawab akun OS dan enkripsi disk.
