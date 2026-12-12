// Posting layer (P0-4): aturan bisnis jurnal double-entry, satu pintu.
// Fungsi murni — tanpa DB/Electron. Pemanggil (main/IPC/test) menyiapkan `ctx`
// dari database: master akun, tahun tutup buku, nomor bukti terpakai, saldo kas.
//
// Prinsip:
// - Error = jurnal tidak boleh disimpan.
// - Peringatan = boleh disimpan, tetapi operator wajib konfirmasi (mis. kas minus).

import {
  AKUN_HUTANG,
  AKUN_HUTANG_USAHA,
  AKUN_PANJAR,
  AKUN_PIUTANG,
  PESAN_AKUN_LEGACY,
  POSISI_NORMAL,
  akunBolehDiposting,
  isAkunKas,
  isAkunKasData,
  type CoaTipe,
  type PosisiNormal,
} from '../db/coa.js';
import { validasiSimpanLonggar } from './periode.js';
import type { JurnalBarisInput, JurnalHeaderInput, JurnalJenis } from './types.js';
import { formatRp, formatTanggal } from '../utils/format.js';
import { PESAN_TANGGAL_TIDAK_VALID } from '../utils/pesanError.js';
import { jurnalKasMemilikiKomponenAmbigu, PESAN_ARUS_KAS_AMBIGU } from './reports.js';

export const JENIS_JURNAL: readonly JurnalJenis[] = [
  'UMUM',
  'TERIMA',
  'BAYAR',
  'TRANSFER',
  'PANJAR',
  'PIUTANG',
  'HUTANG',
  'SALDO_AWAL',
  'REVERSAL',
];

const TIPE_AKUN: readonly CoaTipe[] = ['AKTIVA', 'KEWAJIBAN', 'EKUITAS', 'PENDAPATAN', 'BEBAN'];

/** Akun master yang dipakai validator (bentuk aman untuk fungsi murni). */
export type AkunPosting = {
  kode: string;
  nama?: string;
  tipe: CoaTipe;
  posisi_normal?: PosisiNormal;
  aktif: boolean;
  /** DB-14: metadata opsional dari master akun. */
  is_kas?: boolean;
  kelompok?: string;
  sumber?: string;
};

/** Konteks DB yang dibutuhkan posting layer, sudah diambil pemanggil. */
export type PostingContext = {
  akun: AkunPosting[];
  /** Hanya layanan koreksi setelah memverifikasi grup saldo awal dari DB. */
  koreksiSaldoAwal?: boolean;
  /** Tahun yang sudah ditutup. Tanggal <= 31 Des tahun terakhir butuh alasan. */
  tutupBuku?: ReadonlyArray<{ tahun: number }>;
  /** Nomor bukti yang sudah dipakai (boleh kosong). */
  noBuktiTerpakai?: readonly string[];
  /** Saldo kas/bank saat ini dalam sen, per kode akun. */
  saldoKas?: Readonly<Record<string, number>>;
  /**
   * AUD2-10: saldo normal kredit akun 2060 HUTANG USAHA pada tanggal jurnal,
   * yaitu SUM(kredit - debit) s.d. tanggal jurnal (belum termasuk jurnal yang
   * sedang divalidasi). Kosong = pemeriksaan dilewati (kompatibel pemanggil
   * lama/fungsi murni).
   */
  saldoHutangUsaha?: number;
  /**
   * T-PT01: saldo normal debit akun 1050 PIUTANG LAIN LAIN pada tanggal jurnal,
   * yaitu SUM(debit - kredit) s.d. tanggal jurnal (belum termasuk jurnal yang
   * sedang divalidasi). Kosong = pemeriksaan dilewati (kompatibel pemanggil
   * lama/fungsi murni).
   */
  saldoPiutang?: number;
  /**
   * T-PT04: minimum cumulative sum (≤ 0) mutasi 1050 PIUTANG LAIN LAIN pada
   * tanggal SETELAH tanggal jurnal, sudah diagregasi per jurnal agar debit dan
   * kredit dalam satu jurnal tidak menghasilkan minus semu. Menunjukkan
   * tambahan terburuk yang bisa menimpa saldo pada tanggal jurnal (mis.
   * pelunasan backdate). Kosong = 0.
   */
  piutangMinimumSetelah?: number;
  /**
   * T-PT04: tanggal (YYYY-MM-DD) saat `piutangMinimumSetelah` tercapai, untuk
   * menyebut periode minus pada pesan peringatan. Kosong = tidak ada mutasi
   * 1050 setelah tanggal jurnal yang membuat saldo menurun.
   */
  piutangMinimumSetelahTanggal?: string;
  /**
   * AKT-04: minimum cumulative sum (≤ 0) mutasi kas pada tanggal SETELAH
   * tanggal jurnal, per kode akun kas. Menunjukkan tambahan terburuk yang bisa
   * menimpa saldo pada tanggal jurnal (mis. pengeluaran backdate). Kosong = 0.
   */
  kasMinimumSetelah?: Record<string, number>;
  /**
   * AKT-03: batas bawah tanggal jurnal (YYYY-MM-DD) dari pengaturan pembukuan.
   * Kosong/tidak valid = tidak ada batas (kompatibel data lama).
   */
  tanggalMulaiPembukuan?: string;
  /**
   * AKT-14: tanggal acuan "hari ini" (YYYY-MM-DD) untuk menolak jurnal di masa
   * depan. Kosong/tidak valid = pemeriksaan dilewati (kompatibel pemanggil lama
   * dan test murni). `buatKonteksPosting` mengisinya dengan `tanggalLokal()`.
   */
  sekarang?: string;
  /**
   * T-A04: pengecualian sempit untuk koreksi histori. Akun yang kodenya ada di
   * set ini boleh dipakai meski `aktif = 0`, tetapi aturan legacy/tipe tetap
   * berlaku. Jangan diisi oleh jalur input manual; hanya reversal/koreksi yang
   * sudah memverifikasi barisnya benar-benar cermin/persis jurnal asli.
   */
  akunNonaktifDiizinkan?: ReadonlySet<string>;
};

/** AKT-14: pesan penolakan tanggal jurnal setelah hari ini. */
export const PESAN_TANGGAL_MASA_DEPAN = 'Tanggal jurnal tidak boleh di masa depan.';

/**
 * AKT-29: input yang tidak berbentuk objek jurnal ditolak lewat hasil validasi,
 * bukan exception, agar pemanggil IPC/UI tetap mendapat daftar error.
 */
export const PESAN_INPUT_JURNAL_TIDAK_VALID =
  'Data jurnal tidak valid: header jurnal wajib diisi.';

/** AKT-16: pesan penolakan jurnal penutup manual (P&L dicampur ekuitas). */
export const PESAN_JURNAL_PENUTUP_MANUAL =
  'Jurnal penutup manual tidak didukung. Kunci periode hanya penanda; gunakan menu Kunci Periode. Untuk pembayaran beban oleh pemilik, buat dua jurnal: beban/kas lalu kas/modal.';

/**
 * AUD2-04: 1040/2050 adalah akun kontrol subledger. Jurnal manual UMUM yang
 * menyentuhnya akan membuat saldo GL berbeda dari daftar Panjar/Pinjaman.
 * Jalur internal (PANJAR/HUTANG/SALDO_AWAL/REVERSAL) dan koreksi saldo awal
 * yang sudah memverifikasi grup pembukaan tetap diizinkan.
 */
export const PESAN_AKUN_KONTROL_PANJAR_UMUM =
  'Akun 1040 UANG PANJAR adalah akun kontrol panjar dan tidak boleh diposting lewat Jurnal Umum. Gunakan menu Buku Panjar.';

export const PESAN_AKUN_KONTROL_PINJAMAN_UMUM =
  'Akun 2050 HUTANG LAIN-LAIN adalah akun kontrol pinjaman dan tidak boleh diposting lewat Jurnal Umum. Gunakan menu Pinjaman LPD (atau 2060 HUTANG USAHA untuk utang usaha).';

/**
 * T-PT05: bentuk baku jurnal Piutang. Catat Piutang mengakui pendapatan tanpa
 * kas masuk, sehingga 1050 wajib di sisi debit dan lawannya wajib akun
 * PENDAPATAN di sisi kredit. Pesan ini ditempel pada setiap penolakan bentuk
 * agar operator langsung tahu jurnal yang benar.
 */
export const PESAN_BENTUK_JURNAL_PIUTANG =
  'Jurnal Piutang harus berbentuk D 1050 PIUTANG LAIN LAIN / K akun pendapatan.';

/** T-PT05 (opsional): pelunasan piutang hanya boleh D kas/bank / K 1050. */
export const PESAN_BENTUK_JURNAL_TERIMA_PIUTANG =
  'Jurnal Terima Uang yang memakai 1050 PIUTANG LAIN LAIN harus berbentuk D kas/bank / K 1050 PIUTANG LAIN LAIN.';

/** T-PT05 (opsional): pelunasan piutang bukan pengeluaran, jadi BAYAR dilarang. */
export const PESAN_BAYAR_MEMAKAI_PIUTANG =
  'Jurnal Bayar tidak boleh memakai akun 1050 PIUTANG LAIN LAIN. Pelunasan piutang dicatat lewat form Terima Uang (D kas/bank / K 1050).';

/**
 * T-A05: jurnal pembukaan bukan operasi laba rugi. Akun PENDAPATAN/BEBAN
 * ditolak untuk SALDO_AWAL (termasuk pemanggilan langsung `postingSaldoAwal`)
 * dan untuk koreksi saldo awal, agar Laba Rugi tahun pertama tidak memuat
 * angka fiktif. Hanya AKTIVA, KEWAJIBAN, dan EKUITAS (modal penyeimbang) sah.
 */
export const PESAN_SALDO_AWAL_HANYA_NERACA =
  'Saldo awal hanya boleh memakai akun AKTIVA, KEWAJIBAN, dan EKUITAS (modal penyeimbang).';

/** T-A05: pesan koreksi saldo awal yang memuat akun PENDAPATAN/BEBAN. */
export const PESAN_KOREKSI_SALDO_AWAL_HANYA_NERACA =
  'Koreksi saldo awal hanya boleh memakai akun aset, kewajiban, dan ekuitas.';

export type JurnalInput = {
  header: JurnalHeaderInput;
  baris: JurnalBarisInput[];
  /** Wajib diisi bila tanggal berada di periode yang sudah ditutup. */
  alasan?: string;
  /**
   * DB-16d: penanda internal untuk pembayaran angsuran pinjaman yang hanya
   * berisi bunga/denda (pokok 0). Jurnal HUTANG tanpa akun 2050/2060 hanya sah
   * untuk konteks ini; jalur IPC form manual tidak pernah mengirim field ini.
   */
  konteks?: 'PINJAMAN_BAYAR';
};

export type HasilValidasiJurnal = {
  /** true bila tidak ada error (peringatan tetap boleh). */
  boleh: boolean;
  errors: string[];
  peringatan: string[];
  /** true bila ada peringatan yang wajib dikonfirmasi sebelum simpan. */
  perluKonfirmasi: boolean;
};

const TGL = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Tanggal kalender sungguhan (YYYY-MM-DD). Bukan sekadar regex/Date.parse:
 * `2026-02-31` ditolak, `2028-02-29` diterima (tahun kabisat).
 */
export function tanggalKalenderValid(tanggal: string): boolean {
  const m = TGL.exec(String(tanggal ?? ''));
  if (!m) return false;
  const tahun = Number(m[1]);
  const bulan = Number(m[2]);
  const hari = Number(m[3]);
  if (tahun < 1900 || tahun > 9999 || bulan < 1 || bulan > 12 || hari < 1) return false;
  const d = new Date(Date.UTC(tahun, bulan - 1, hari));
  return (
    d.getUTCFullYear() === tahun && d.getUTCMonth() === bulan - 1 && d.getUTCDate() === hari
  );
}

const labelAkun = (a: AkunPosting | undefined, kode: string): string =>
  a?.nama ? `${kode} ${a.nama}` : kode;

/**
 * Validasi lengkap satu jurnal sebelum disimpan.
 *
 * Urutan aturan:
 * 1. Tanggal kalender nyata, tidak sebelum tanggal mulai pembukuan (kecuali
 *    SALDO_AWAL), tidak setelah hari ini (AKT-14), keterangan, minimal 2 baris.
 * 2. Akun ada, aktif, bukan akun legacy 3001/3002, tipe/posisi normal
 *    konsisten, nominal sen valid.
 * 3. Jenis jurnal konsisten dengan akun (TRANSFER kas/bank; PANJAR 1040;
 *    PIUTANG 1050; HUTANG 2050 pinjaman atau 2060 utang usaha). UMUM tidak
 *    boleh memakai akun kontrol 1040/2050, kecuali konteks koreksiSaldoAwal.
 *    T-PT05: jenis PIUTANG wajib berbentuk D 1050 / K akun PENDAPATAN; TERIMA
 *    yang memakai 1050 wajib D kas/bank / K 1050, dan BAYAR tidak boleh
 *    memakai 1050.
 * 4. Jurnal penutup manual (P&L + ekuitas) ditolak, kecuali SALDO_AWAL.
 * 4a. SALDO_AWAL dan koreksi saldo awal hanya boleh memakai akun AKTIVA,
 *    KEWAJIBAN, dan EKUITAS; akun PENDAPATAN/BEBAN ditolak (T-A05).
 * 4b. Jurnal ber-kas yang memuat 2050 dan 2060 sekaligus ditolak agar tidak
 *    ada satu jurnal dengan dua kelompok arus kas; reklasifikasi non-kas tetap
 *    diperbolehkan (AKT-20).
 * 5. Total debit = total kredit dan > 0.
 * 6. Periode terkunci wajib alasan >= 5 karakter.
 * 7. Kas/bank akan minus -> peringatan (bukan error).
 * 7b. Utang usaha (2060) akan minus -> peringatan (bukan error).
 * 7c. Piutang (1050) akan minus -> peringatan (bukan error).
 * 8. Nomor bukti duplikat ditolak.
 */
export function validasiJurnal(
  input: JurnalInput | null | undefined,
  ctx: PostingContext,
): HasilValidasiJurnal {
  const errors: string[] = [];
  const peringatan: string[] = [];
  const konteks = (ctx ?? {}) as PostingContext;
  const headerMentah = input?.header;
  const headerObj =
    headerMentah !== null && typeof headerMentah === 'object'
      ? (headerMentah as Partial<JurnalHeaderInput>)
      : null;
  if (!headerObj) errors.push(PESAN_INPUT_JURNAL_TIDAK_VALID);
  const header: Partial<JurnalHeaderInput> = headerObj ?? {};
  const tanggal = String(header.tanggal ?? '').trim();
  const jenis = String(header.jenis ?? 'UMUM') as JurnalJenis;
  const baris = Array.isArray(input?.baris) ? input.baris : [];
  const alasan = String(input?.alasan ?? '').trim();

  // ---- 1. Kepala jurnal ----
  if (!tanggalKalenderValid(tanggal))
    errors.push(PESAN_TANGGAL_TIDAK_VALID);

  // AKT-03: tanggal mulai pembukuan adalah batas bawah. SALDO_AWAL dikecualikan
  // agar wizard tetap bisa memakai tanggal yang berbeda; setting kosong/tidak
  // valid tidak membatasi apa pun (kompatibel data lama).
  const tanggalMulai = String(konteks.tanggalMulaiPembukuan ?? '').trim();
  if (
    jenis !== 'SALDO_AWAL' &&
    tanggalKalenderValid(tanggalMulai) &&
    tanggalKalenderValid(tanggal) &&
    tanggal < tanggalMulai
  ) {
    errors.push(
      `Tanggal jurnal sebelum tanggal mulai pembukuan (${tanggalMulai}).`,
    );
  }

  // AKT-14: tanggal setelah hari ini ditolak. Perbandingan string aman karena
  // keduanya sudah lolos validasi kalender berformat YYYY-MM-DD. Tanggal hari
  // ini tetap diterima; ctx.sekarang kosong (pemanggil lama/fungsi murni) tidak
  // membatasi apa pun.
  const sekarang = String(konteks.sekarang ?? '').trim();
  if (
    tanggalKalenderValid(sekarang) &&
    tanggalKalenderValid(tanggal) &&
    tanggal > sekarang
  ) {
    errors.push(PESAN_TANGGAL_MASA_DEPAN);
  }

  if (!String(header.keterangan ?? '').trim()) errors.push('Keterangan wajib diisi.');
  if (baris.length < 2)
    errors.push('Jurnal wajib memiliki minimal 2 baris (satu debit dan satu kredit).');

  const daftarAkun = Array.isArray(konteks.akun) ? konteks.akun : [];
  const petaAkun = new Map(daftarAkun.map((a) => [a.kode, a]));
  // DB-14: dompet ditentukan oleh `is_kas` dari master DB; objek lama tanpa
  // penanda itu tetap memakai daftar statis (fallback aman).
  const kasDi = (kode: string): boolean => {
    const data = petaAkun.get(kode);
    return data ? isAkunKasData(data) : isAkunKas(kode);
  };

  const deltaKas = new Map<string, number>();
  let deltaHutangUsaha = 0;
  let deltaPiutang = 0;
  let totalDebit = 0;
  let totalKredit = 0;
  let adaNominalSalah = false;

  // ---- 2. Baris: akun, tipe, nominal ----
  baris.forEach((b, i) => {
    const no = i + 1;
    // AKT-29: baris null/undefined tidak boleh membuat validator melempar.
    const item = b !== null && typeof b === 'object' ? b : ({} as JurnalBarisInput);
    const kode = String(item.akun_kode ?? '').trim();
    const akunBaris = petaAkun.get(kode);
    // T-A04: akun nonaktif hanya boleh dipakai bila kodenya secara eksplisit
    // diizinkan (reversal/koreksi baris historis yang persis sama). Untuk
    // pengecekan legacy, akun yang diizinkan diperlakukan seperti aktif agar
    // 3001/3002 tetap ditolak.
    const diizinkanNonaktif =
      akunBaris !== undefined &&
      !akunBaris.aktif &&
      konteks.akunNonaktifDiizinkan?.has(kode) === true;

    if (!kode) errors.push(`Baris ${no}: akun belum dipilih.`);
    else if (!akunBaris) errors.push(`Baris ${no}: akun ${kode} tidak dikenal.`);
    else if (!akunBaris.aktif && !diizinkanNonaktif)
      errors.push(`Baris ${no}: akun ${labelAkun(akunBaris, kode)} sudah tidak aktif.`);
    else if (
      !akunBolehDiposting(kode, akunBaris.aktif || diizinkanNonaktif, { dikenal: true })
    )
      errors.push(`Baris ${no}: akun ${labelAkun(akunBaris, kode)} ${PESAN_AKUN_LEGACY}`);

    if (akunBaris) {
      if (!TIPE_AKUN.includes(akunBaris.tipe))
        errors.push(`Baris ${no}: jenis akun ${labelAkun(akunBaris, kode)} tidak dikenal.`);
      else if (
        akunBaris.posisi_normal &&
        akunBaris.posisi_normal !== POSISI_NORMAL[akunBaris.tipe]
      )
        errors.push(
          `Baris ${no}: posisi normal akun ${labelAkun(akunBaris, kode)} tidak sesuai jenisnya.`,
        );
    }

    const debit = item.debit;
    const kredit = item.kredit;
    const debitOk = Number.isSafeInteger(debit) && debit >= 0;
    const kreditOk = Number.isSafeInteger(kredit) && kredit >= 0;
    if (!debitOk) errors.push(`Baris ${no}: debit harus bilangan bulat ≥ 0.`);
    if (!kreditOk) errors.push(`Baris ${no}: kredit harus bilangan bulat ≥ 0.`);

    if (!debitOk || !kreditOk) {
      adaNominalSalah = true;
      return;
    }
    if (debit > 0 && kredit > 0) {
      errors.push(`Baris ${no}: isi salah satu saja — debit ATAU kredit.`);
      adaNominalSalah = true;
      return;
    }
    if (debit === 0 && kredit === 0) {
      errors.push(`Baris ${no}: nominal debit/kredit harus lebih dari 0.`);
      adaNominalSalah = true;
      return;
    }

    totalDebit += debit;
    totalKredit += kredit;
    if (akunBaris && kasDi(kode))
      deltaKas.set(kode, (deltaKas.get(kode) ?? 0) + debit - kredit);
    if (kode === AKUN_HUTANG_USAHA) deltaHutangUsaha += kredit - debit;
    if (kode === AKUN_PIUTANG) deltaPiutang += debit - kredit;
  });

  // ---- 3. Jenis jurnal konsisten dengan akun yang dipakai ----
  if (!JENIS_JURNAL.includes(jenis)) {
    errors.push('Jenis jurnal tidak dikenal.');
  } else {
    const kodeSah = baris
      .map((b) => String(b?.akun_kode ?? '').trim())
      .filter((kode) => petaAkun.has(kode));

    // Rincian baris hanya dipakai pemeriksaan bentuk T-PT05. Nilainya aman
    // dibaca karena pemeriksaan detail dilewati saat ada nominal salah (error
    // umum sudah dilaporkan lebih dulu).
    const rincianNominal = () =>
      baris.map((b, i) => {
        const item = b !== null && typeof b === 'object' ? b : ({} as JurnalBarisInput);
        return {
          no: i + 1,
          kode: String(item.akun_kode ?? '').trim(),
          debit: item.debit,
          kredit: item.kredit,
        };
      });

    if (jenis === 'TRANSFER') {
      const bukanKas = kodeSah.filter((kode) => !kasDi(kode));
      if (bukanKas.length > 0)
        errors.push('Jurnal Pindah Dana hanya boleh memakai akun kas/bank.');
      const kasUnik = new Set(kodeSah.filter((kode) => kasDi(kode)));
      if (kasUnik.size < 2)
        errors.push('Pindah Dana harus memakai dua akun kas/bank yang berbeda.');
    }
    if (jenis === 'PANJAR' && !kodeSah.includes('1040'))
      errors.push('Jurnal Panjar wajib memakai akun 1040 UANG PANJAR (KAS DI MUKA).');

    // T-PT05: bentuk jurnal Piutang ditegakkan di backend, bukan hanya di form.
    // Jurnal ini mengakui pendapatan tanpa kas masuk, sehingga 1050 wajib debit
    // dan setiap akun lawan wajib PENDAPATAN di sisi kredit. Jalur UMUM tidak
    // diubah: koreksi data lama tetap boleh lewat Jurnal Umum dengan konfirmasi.
    if (jenis === 'PIUTANG') {
      if (!kodeSah.includes(AKUN_PIUTANG)) {
        errors.push(
          `Jurnal Piutang wajib memakai akun ${AKUN_PIUTANG} PIUTANG LAIN LAIN. ${PESAN_BENTUK_JURNAL_PIUTANG}`,
        );
      } else if (!adaNominalSalah) {
        const rincian = rincianNominal();
        if (!rincian.some((r) => r.kode === AKUN_PIUTANG && r.debit > 0))
          errors.push(
            `Jurnal Piutang wajib mendebit akun ${AKUN_PIUTANG} PIUTANG LAIN LAIN. ${PESAN_BENTUK_JURNAL_PIUTANG}`,
          );
        if (rincian.some((r) => r.kode === AKUN_PIUTANG && r.kredit > 0))
          errors.push(
            `Jurnal Piutang tidak boleh mengkredit akun ${AKUN_PIUTANG} PIUTANG LAIN LAIN. ${PESAN_BENTUK_JURNAL_PIUTANG}`,
          );
        for (const r of rincian) {
          if (r.kode === AKUN_PIUTANG) continue;
          const akunBaris = petaAkun.get(r.kode);
          if (!akunBaris) continue;
          if (r.kredit <= 0)
            errors.push(
              `Baris ${r.no}: akun ${labelAkun(akunBaris, r.kode)} harus berada di sisi kredit. ${PESAN_BENTUK_JURNAL_PIUTANG}`,
            );
          else if (akunBaris.tipe !== 'PENDAPATAN')
            errors.push(
              `Baris ${r.no}: akun ${labelAkun(akunBaris, r.kode)} harus bertipe PENDAPATAN. ${PESAN_BENTUK_JURNAL_PIUTANG}`,
            );
        }
      }
    }

    // T-PT05 (opsional): kalau 1050 muncul di TERIMA, satu-satunya bentuk sah
    // adalah pelunasan piutang D kas/bank / K 1050. BAYAR tidak boleh memakai
    // 1050 karena pelunasan piutang bukan pengeluaran.
    if (jenis === 'TERIMA' && kodeSah.includes(AKUN_PIUTANG) && !adaNominalSalah) {
      const rincian = rincianNominal();
      const adaDebitKas = rincian.some((r) => r.debit > 0 && kasDi(r.kode));
      const adaKredit1050 = rincian.some(
        (r) => r.kode === AKUN_PIUTANG && r.kredit > 0,
      );
      const adaDebit1050 = rincian.some(
        (r) => r.kode === AKUN_PIUTANG && r.debit > 0,
      );
      if (!adaDebitKas || !adaKredit1050 || adaDebit1050)
        errors.push(PESAN_BENTUK_JURNAL_TERIMA_PIUTANG);
    }
    if (jenis === 'BAYAR' && kodeSah.includes(AKUN_PIUTANG) && !adaNominalSalah)
      errors.push(PESAN_BAYAR_MEMAKAI_PIUTANG);

    if (jenis === 'HUTANG' && !kodeSah.includes(AKUN_HUTANG) && !kodeSah.includes(AKUN_HUTANG_USAHA)) {
      // DB-16d: pembayaran angsuran bunga/denda (tanpa pokok) tidak menyentuh
      // 2050, tetapi tetap jurnal HUTANG. Hanya service pinjaman yang boleh
      // memakai penanda ini; jurnal manual tidak punya akses ke `konteks`.
      if (input?.konteks !== 'PINJAMAN_BAYAR')
        errors.push(
          'Jurnal Hutang wajib memakai akun 2050 HUTANG LAIN-LAIN (pinjaman) atau 2060 HUTANG USAHA (utang usaha).',
        );
    }

    // AUD2-04: akun kontrol subledger hanya boleh disentuh jalur internal yang
    // menulis subledgernya. Jurnal manual UMUM dilarang agar saldo GL 1040/2050
    // tidak bercabang dari daftar Panjar/Pinjaman. `koreksiSaldoAwal` adalah
    // pengecualian karena service koreksi sudah memverifikasi grup pembukaan.
    if (jenis === 'UMUM' && konteks.koreksiSaldoAwal !== true) {
      if (kodeSah.includes(AKUN_PANJAR))
        errors.push(PESAN_AKUN_KONTROL_PANJAR_UMUM);
      if (kodeSah.includes(AKUN_HUTANG))
        errors.push(PESAN_AKUN_KONTROL_PINJAMAN_UMUM);
    }
  }

  // ---- 3a. Jurnal campuran 2050 + 2060 (AKT-20) ----
  // Satu jurnal ber-kas tidak boleh memuat dua kelompok arus kas sekaligus.
  // Jurnal reklasifikasi D 2050 / K 2060 tanpa kas tetap diperbolehkan.
  if (jenis !== 'SALDO_AWAL' && konteks.koreksiSaldoAwal !== true) {
    const kodeSah = baris
      .map((b) => String(b?.akun_kode ?? '').trim())
      .filter((kode) => petaAkun.has(kode));
    const adaKas = kodeSah.some((kode) => kasDi(kode));
    if (
      adaKas &&
      kodeSah.includes(AKUN_HUTANG) &&
      kodeSah.includes(AKUN_HUTANG_USAHA)
    )
      errors.push(
        'Satu jurnal tidak boleh memuat 2050 (pinjaman) dan 2060 (utang usaha) sekaligus bila ada kas. ' +
          'Pisahkan pembayaran utang usaha dan pinjaman ke jurnal terpisah.',
      );
  }

  // Satu bukti tidak boleh menggabungkan penerimaan dan penggunaan kas dari
  // kategori berbeda; Arus Kas tidak dapat memasangkan nilainya dengan pasti.
  // Tolak saat validasi supaya laporan tidak baru gagal setelah jurnal tersimpan.
  if (
    jenis !== 'SALDO_AWAL' &&
    konteks.koreksiSaldoAwal !== true &&
    jurnalKasMemilikiKomponenAmbigu(baris, daftarAkun, kasDi)
  ) {
    errors.push(PESAN_ARUS_KAS_AMBIGU);
  }
  // ---- 3a-2. Saldo awal/koreksi hanya akun neraca (T-A05) ----
  // SALDO_AWAL dikecualikan dari larangan jurnal penutup di atas, jadi aturan
  // ini wajib berdiri sendiri dan tidak boleh bergantung pada `koreksiSaldoAwal`
  // saja: `postingSaldoAwal()` dan `simpanSaldoAwal()` sama-sama melewati
  // validator ini, termasuk saat dipanggil langsung tanpa wizard. Koreksi
  // saldo awal memakai jenis UMUM + `koreksiSaldoAwal`, sehingga tetap
  // diperiksa oleh aturan yang sama (tanpa pesan ganda).
  if (jenis === 'SALDO_AWAL' || konteks.koreksiSaldoAwal === true) {
    const adaAkunLabaRugi = baris.some((b) => {
      const tipe = petaAkun.get(String(b?.akun_kode ?? '').trim())?.tipe;
      return tipe === 'PENDAPATAN' || tipe === 'BEBAN';
    });
    if (adaAkunLabaRugi) {
      if (jenis === 'SALDO_AWAL') {
        baris.forEach((b, i) => {
          const kodeBaris = String(b?.akun_kode ?? '').trim();
          const akunBaris = petaAkun.get(kodeBaris);
          if (akunBaris?.tipe !== 'PENDAPATAN' && akunBaris?.tipe !== 'BEBAN')
            return;
          errors.push(
            `Baris ${i + 1}: akun ${labelAkun(akunBaris, kodeBaris)} bertipe ${akunBaris.tipe} tidak boleh dipakai di saldo awal. ${PESAN_SALDO_AWAL_HANYA_NERACA}`,
          );
        });
      } else {
        errors.push(PESAN_KOREKSI_SALDO_AWAL_HANYA_NERACA);
      }
    }
  }

  // ---- 3b. Larangan jurnal penutup manual (AKT-16) ----
  // P&L dan ekuitas dalam satu jurnal adalah bentuk penutup manual: laba tahun
  // berjalan dan riwayat tutup buku menjadi 0 walau neraca tetap balance.
  // SALDO_AWAL dikecualikan karena bukan operasi P&L (saldo awal ekuitas tetap
  // sah). Bila nanti dibutuhkan alur penutup resmi, tambahkan jenis `PENUTUP`
  // tersendiri — jangan melonggarkan aturan ini diam-diam.
  if (jenis !== 'SALDO_AWAL') {
    const tipeDipakai = new Set<CoaTipe>();
    for (const b of baris) {
      const akunBaris = petaAkun.get(String(b?.akun_kode ?? '').trim());
      if (akunBaris) tipeDipakai.add(akunBaris.tipe);
    }
    const adaLabaRugi = tipeDipakai.has('PENDAPATAN') || tipeDipakai.has('BEBAN');
    if (adaLabaRugi && tipeDipakai.has('EKUITAS'))
      errors.push(PESAN_JURNAL_PENUTUP_MANUAL);
  }

  // ---- 4. Keseimbangan ----
  if (!adaNominalSalah && baris.length >= 2) {
    if (totalDebit !== totalKredit)
      errors.push(
        `Jurnal tidak seimbang: total debit ${formatRp(totalDebit)} ≠ total kredit ${formatRp(totalKredit)}.`,
      );
    else if (totalDebit <= 0) errors.push('Total jurnal harus lebih dari 0.');
  }

  // ---- 5. Kunci periode (longgar: alasan >= 5 karakter) ----
  if (tanggalKalenderValid(tanggal)) {
    const kunci = validasiSimpanLonggar(tanggal, konteks.tutupBuku ?? [], alasan);
    if (!kunci.boleh && kunci.error) errors.push(kunci.error);
  }

  // ---- 6. Kas/bank minus: peringatan, bukan error ----
  // AKT-04: yang dinilai adalah saldo TERBURUK, yaitu saldo pada tanggal jurnal
  // ditambah minimum cumulative sum mutasi setelah tanggal itu. Dengan begitu
  // jurnal backdate tetap diperingatkan bila membuat kas minus di tanggal
  // berikutnya, dan hanya ada satu pesan per akun (nominal minus terburuk).
  if (konteks.saldoKas) {
    for (const [kode, delta] of deltaKas) {
      const saldoAwal = konteks.saldoKas[kode];
      if (saldoAwal === undefined || delta === 0) continue;
      const saldoTerburuk = saldoAwal + delta + (konteks.kasMinimumSetelah?.[kode] ?? 0);
      if (saldoTerburuk < 0) {
        peringatan.push(
          `Kas/Bank ${labelAkun(petaAkun.get(kode), kode)} akan minus ${formatRp(-saldoTerburuk)}. Periksa kembali — boleh lanjut dengan konfirmasi.`,
        );
      }
    }
  }

  // ---- 6b. Utang usaha minus: peringatan, bukan error (AUD2-10) ----
  // Pembayaran utang usaha (D 2060) yang melebihi utang tercatat membuat
  // kewajiban di Neraca negatif. Saldo awal berasal dari DB pada tanggal jurnal
  // (belum termasuk jurnal ini), lalu ditambah delta kredit - debit 2060.
  if (konteks.saldoHutangUsaha !== undefined && deltaHutangUsaha !== 0) {
    const saldoAkhir = konteks.saldoHutangUsaha + deltaHutangUsaha;
    if (saldoAkhir < 0) {
      peringatan.push(
        `Utang Usaha (2060) akan menjadi minus ${formatRp(-saldoAkhir)}. Pastikan utang sudah dicatat lewat Catat Utang Usaha sebelum dibayar.`,
      );
    }
  }

  // ---- 6c. Piutang minus: peringatan, bukan error (T-PT01) ----
  // Pelunasan/setoran (D kas / K 1050) yang melebihi piutang tercatat membuat
  // saldo piutang negatif. Saldo awal berasal dari DB pada tanggal jurnal
  // (belum termasuk jurnal ini), lalu ditambah delta debit - kredit 1050.
  // T-PT04: backdate/koreksi juga bisa membuat saldo tanggal SETELAH jurnal
  // minus walau saldo pada tanggal jurnal masih positif, jadi yang dinilai
  // adalah saldo terburuk (tanggal jurnal + minimum mutasi setelahnya).
  if (konteks.saldoPiutang !== undefined && deltaPiutang !== 0) {
    const saldoPadaTanggal = konteks.saldoPiutang + deltaPiutang;
    const minimumSetelah = konteks.piutangMinimumSetelah ?? 0;
    const saldoTerburuk = saldoPadaTanggal + minimumSetelah;
    if (saldoTerburuk < 0) {
      const tanggalSetelah = String(konteks.piutangMinimumSetelahTanggal ?? '').trim();
      // Tanggal hanya disebut bila titik terburuk memang terjadi setelah tanggal
      // jurnal; pesan T-PT01 pada tanggal jurnal tetap sama persis.
      const keteranganTanggal =
        saldoTerburuk < saldoPadaTanggal && tanggalSetelah
          ? ` pada ${formatTanggal(tanggalSetelah)}`
          : '';
      peringatan.push(
        `Piutang (1050) akan menjadi minus ${formatRp(-saldoTerburuk)}${keteranganTanggal}. Pastikan piutang sudah dicatat lewat Catat Piutang sebelum menerima pelunasan/setoran.`,
      );
    }
  }

  // ---- 7. Nomor bukti unik ----
  const noBukti = String(header.no_bukti ?? '').trim();
  if (noBukti) {
    const dipakai = new Set(
      (konteks.noBuktiTerpakai ?? []).map((n) => String(n).trim().toLowerCase()),
    );
    if (dipakai.has(noBukti.toLowerCase()))
      errors.push(`Nomor bukti ${noBukti} sudah dipakai. Gunakan nomor bukti lain.`);
  }

  return {
    boleh: errors.length === 0,
    errors,
    peringatan,
    perluKonfirmasi: peringatan.length > 0,
  };
}
