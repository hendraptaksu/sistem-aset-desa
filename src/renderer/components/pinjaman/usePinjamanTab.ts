import { useEffect, useMemo, useRef, useState } from 'react';
import { isAkunKasData } from '../../../db/coa.js';
import type { Coa } from '../../../db/coa.js';
import { adalahErrorSaldoAwal, opsiSaldoAwal } from '../../lib/saldoAwal.js';
import { tanggalKalenderValid } from '../../../core/posting.js';
import type { Pinjaman, PinjamanAngsuran, PinjamanBayar } from '../../../core/types.js';
import { buatJadwalAngsuranOtomatis, tambahBulanUtc } from '../../../core/pinjamanAngsuran.js';
import type { HasilRekonsiliasiPinjaman } from '../../../core/pinjamanRekonsiliasi.js';
import { formatRp } from '../../../utils/format.js';
import { tanggalLokal, tahunLokal } from '../../../utils/tanggal.js';
import {
  api,
  isPerluAlasan,
  isPerluKonfirmasi,
  type InfoHapusBerjalanApi,
  type InfoKoreksiHeaderPinjamanApi,
  type ModePinjamanApi,
} from '../../lib/api.js';
import {
  PESAN_ALASAN_PERINGATAN_MIN,
  alasanPeringatanCukup,
  rapikanAlasanPeringatan,
} from '../../lib/peringatan.js';
import { useTabGuard } from '../../lib/tabGuard.js';
import { PESAN_MUAT_GAGAL, pesanError } from '../../../utils/pesanError.js';
import {
  alasanLangkahData,
  alasanLangkahJadwal,
  barisBaru,
  batasPeriodeMutasi,
  bolehKoreksiHeaderPinjaman,
  bolehKoreksiJadwalSisa,
  buatJadwalKoreksiOtomatis,
  daftarAkunBunga,
  formBerisiData,
  hitungSisaKoreksi,
  jadwalBerisiData,
  jumlahBarisKoreksi,
  kunciTargetPembatalan,
  PESAN_TENOR_MELAMPAUI_BATAS,
  AKUN_BUNGA_PINJAMAN_UI,
  AKUN_DENDA_PINJAMAN_UI,
  perluMuatRekonsiliasi,
  pinjamanDibatalkan,
  sisaAngsuran,
  tanggalMinimalKoreksi,
  TENOR_AMBATANG_KONFIRMASI,
  TENOR_AWAL,
  TENOR_MAKS_GENERATOR,
  tenorMelampauiBatas,
  validasiJadwalKoreksi,
  type BarisJadwal,
  type FormBayar,
  type TargetPembatalan,
} from './bantuan.js';
import { bolehIsiJadwalOtomatis } from './jadwal.js';

/**
 * Seluruh state, efek pemuatan, guard isian, dan aksi tab Pinjaman LPD.
 * Dipisah dari `PinjamanTab` agar shell hanya menyusun kartu; perilaku sama
 * dengan implementasi satu-file sebelumnya.
 */
export function usePinjamanTab() {
  const [coa, setCoa] = useState<Coa[]>([]);
  const [list, setList] = useState<Pinjaman[]>([]);
  // UI-A14: status memuat + gagal muat daftar tampil di kartu Daftar Pinjaman
  // sendiri, bukan di kartu form; empty state hanya setelah muat sukses.
  const [memuatDaftar, setMemuatDaftar] = useState(true);
  const [errDaftar, setErrDaftar] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // UI-A15: penahan klik-ganda untuk simpan() sama seperti form lain — state
  // `busy` saja tidak cukup cepat untuk klik ganda sebelum render ulang.
  const busyRef = useRef(false);
  const [mode, setMode] = useState<ModePinjamanApi>('PENCAIRAN');
  const [tanggal, setTanggal] = useState(tanggalLokal());
  const [kreditur, setKreditur] = useState('');
  const [pokok, setPokok] = useState(0);
  const [sisaPokok, setSisaPokok] = useState(0);
  const [akunKas, setAkunKas] = useState('');
  const [akunBunga, setAkunBunga] = useState(AKUN_BUNGA_PINJAMAN_UI);
  const [tenor, setTenor] = useState('12');
  const [catatan, setCatatan] = useState('');
  const [noBukti, setNoBukti] = useState('');
  const [jadwal, setJadwal] = useState<BarisJadwal[]>([barisBaru(1)]);
  const [bungaRencana, setBungaRencana] = useState(0);
  const [konfirmasiJadwalOtomatis, setKonfirmasiJadwalOtomatis] = useState(false);
  // UI-A25: konfirmasi terpisah untuk tenor besar (61..360 baris) sebelum
  // generator benar-benar merender baris jadwalnya.
  const [konfirmasiJadwalBesar, setKonfirmasiJadwalBesar] = useState(false);
  // UI-PJ02 — wizard modal "Catat Pinjaman Baru".
  const [wizardBuka, setWizardBuka] = useState(false);
  const [langkahWizard, setLangkahWizard] = useState<1 | 2 | 3>(1);
  const [konfirmasiBuangIsian, setKonfirmasiBuangIsian] = useState(false);
  // UI-A25: hasil sukses generator diumumkan inline di dekat seksi jadwal,
  // bukan lewat info simpan di kepala form.
  const [infoJadwal, setInfoJadwal] = useState<string | null>(null);
  const [pesanKonfirmasi, setPesanKonfirmasi] = useState<string | null>(null);
  const [errorKonfirmasi, setErrorKonfirmasi] = useState<string | null>(null);
  // T-PJ15: override subledger BERJALAN di tahun tertutup. Checkbox baru
  // muncul setelah backend menolak, dan alasannya terpisah dari peringatan
  // posting agar tidak menjadi fallback diam-diam.
  const [perluKonfirmasiPeriode, setPerluKonfirmasiPeriode] = useState(false);
  const [konfirmasiPeriodeTertutup, setKonfirmasiPeriodeTertutup] =
    useState(false);
  const [alasanPeriodeTertutup, setAlasanPeriodeTertutup] = useState('');
  const [detailId, setDetailId] = useState('');
  const [detail, setDetail] = useState<Record<string, Pinjaman>>({});
  const [pembayaran, setPembayaran] = useState<Record<string, PinjamanBayar[]>>({});
  const [detailBusy, setDetailBusy] = useState('');
  // UI-A06 — feedback aksi di seksi detail (gagal muat, bayar angsuran,
  // pembatalan) dirender di seksi detail, bukan di kartu Catat Pinjaman atas.
  const [errDetail, setErrDetail] = useState<string | null>(null);
  const [infoBayar, setInfoBayar] = useState<string | null>(null);
  const [infoBatal, setInfoBatal] = useState<string | null>(null);
  const [bayar, setBayar] = useState<FormBayar | null>(null);
  const [bayarAlasan, setBayarAlasan] = useState('');
  const [bayarPerluKonfirmasi, setBayarPerluKonfirmasi] = useState(false);
  const [bayarErr, setBayarErr] = useState<string | null>(null);
  const [bayarBusy, setBayarBusy] = useState(false);
  const bayarBusyRef = useRef(false);
  /**
   * UI-A12: form bayar dianggap "berisi" begitu operator mengubah salah satu
   * isian dari prefill (pokok/bunga sisa, tanggal hari ini, akun kas bawaan).
   * Prefill murni tidak dihitung isian sehingga pindah target tanpa mengedit
   * tetap langsung. `bayarTunda` menampung target baru yang menunggu
   * konfirmasi penggantian.
   */
  const [bayarTersentuh, setBayarTersentuh] = useState(false);
  const [bayarTunda, setBayarTunda] = useState<{
    pinjaman: Pinjaman;
    angsuran: PinjamanAngsuran;
  } | null>(null);
  /**
   * UI-PJ03: form bayar kini modal, bukan bagian dari detail. Penutupan modal
   * yang masih berisi isian ditunda sampai operator mengonfirmasi.
   */
  const [tutupBayarTunda, setTutupBayarTunda] = useState(false);
  const [saldoAwalOpen, setSaldoAwalOpen] = useState(false);
  const mulaiTanpaSaldoAwalRef = useRef(false);
  const [targetPembatalan, setTargetPembatalan] = useState<TargetPembatalan | null>(null);
  const [alasanPembatalan, setAlasanPembatalan] = useState('');
  const [batalPerluKonfirmasi, setBatalPerluKonfirmasi] = useState(false);
  const [batalErr, setBatalErr] = useState<string | null>(null);
  const [batalBusy, setBatalBusy] = useState(false);
  const batalBusyRef = useRef(false);
  // T-PJ01: hard delete khusus pinjaman BERJALAN yang belum tersentuh.
  // T-PJ09: hard delete tidak mengurangi Saldo Awal 2050; angka 2050 dimuat
  // baca-saja saat modal dibuka dan konfirmasi operator wajib bila relevan.
  const [targetHapusBerjalan, setTargetHapusBerjalan] = useState<Pinjaman | null>(null);
  const [alasanHapusBerjalan, setAlasanHapusBerjalan] = useState('');
  const [infoHapusBerjalan, setInfoHapusBerjalan] =
    useState<InfoHapusBerjalanApi | null>(null);
  const [infoHapusBerjalanBusy, setInfoHapusBerjalanBusy] = useState(false);
  const [konfirmasiSaldoAwalHapus, setKonfirmasiSaldoAwalHapus] = useState(false);
  // T-PJ15: override hapus pinjaman yang tanggal mulainya di tahun tertutup.
  const [perluKonfirmasiPeriodeHapus, setPerluKonfirmasiPeriodeHapus] =
    useState(false);
  const [konfirmasiPeriodeTertutupHapus, setKonfirmasiPeriodeTertutupHapus] =
    useState(false);
  const [alasanPeriodeTertutupHapus, setAlasanPeriodeTertutupHapus] =
    useState('');
  const [hapusBerjalanErr, setHapusBerjalanErr] = useState<string | null>(null);
  const [hapusBerjalanBusy, setHapusBerjalanBusy] = useState(false);
  const hapusBerjalanBusyRef = useRef(false);
  const hapusBerjalanInfoRef = useRef<string | null>(null);
  const perluKonfirmasiSaldoAwalHapus =
    (infoHapusBerjalan?.sisa_pokok_awal ?? targetHapusBerjalan?.sisa_pokok_awal ?? 0) >
      0 &&
    (infoHapusBerjalan?.saldo_awal_2050 ?? 0) > 0;
  // T-PJ08: koreksi rencana jadwal sisa setelah ada pembayaran.
  const [targetKoreksiJadwal, setTargetKoreksiJadwal] = useState<Pinjaman | null>(null);
  const [jadwalKoreksi, setJadwalKoreksi] = useState<BarisJadwal[]>([]);
  const [tenorKoreksi, setTenorKoreksi] = useState('1');
  const [mulaiKoreksi, setMulaiKoreksi] = useState('');
  const [bungaKoreksi, setBungaKoreksi] = useState(0);
  const [catatanKoreksi, setCatatanKoreksi] = useState('');
  const [alasanKoreksi, setAlasanKoreksi] = useState('');
  // T-PJ15: override koreksi jadwal yang mengganti baris di tahun tertutup.
  const [perluKonfirmasiPeriodeKoreksi, setPerluKonfirmasiPeriodeKoreksi] =
    useState(false);
  const [konfirmasiPeriodeTertutupKoreksi, setKonfirmasiPeriodeTertutupKoreksi] =
    useState(false);
  const [alasanPeriodeTertutupKoreksi, setAlasanPeriodeTertutupKoreksi] =
    useState('');
  const [koreksiErr, setKoreksiErr] = useState<string | null>(null);
  const [koreksiBusy, setKoreksiBusy] = useState(false);
  const koreksiBusyRef = useRef(false);
  // T-PJ11: koreksi header (sisa_pokok_awal/kreditur/catatan) pinjaman
  // BERJALAN yang sudah punya pembayaran. Angka 2050 dimuat baca-saja.
  const [targetKoreksiHeader, setTargetKoreksiHeader] =
    useState<Pinjaman | null>(null);
  const [infoKoreksiHeader, setInfoKoreksiHeader] =
    useState<InfoKoreksiHeaderPinjamanApi | null>(null);
  const [infoKoreksiHeaderBusy, setInfoKoreksiHeaderBusy] = useState(false);
  const infoKoreksiHeaderRef = useRef<string | null>(null);
  const [sisaPokokHeader, setSisaPokokHeader] = useState(0);
  const [krediturHeader, setKrediturHeader] = useState('');
  const [catatanHeader, setCatatanHeader] = useState('');
  // T-PJ14: akun bunga header; data lama 5050 dimulai kosong agar operator
  // wajib memilih pengganti, bukan menyimpan 5050 diam-diam.
  const [akunBungaHeader, setAkunBungaHeader] = useState('');
  const [alasanHeader, setAlasanHeader] = useState('');
  const [jadwalHeader, setJadwalHeader] = useState<BarisJadwal[]>([]);
  const [tenorHeader, setTenorHeader] = useState('1');
  const [mulaiHeader, setMulaiHeader] = useState('');
  const [bungaHeader, setBungaHeader] = useState(0);
  const [catatanBarisHeader, setCatatanBarisHeader] = useState('');
  const [perluKonfirmasiPeriodeHeader, setPerluKonfirmasiPeriodeHeader] =
    useState(false);
  const [konfirmasiPeriodeTertutupHeader, setKonfirmasiPeriodeTertutupHeader] =
    useState(false);
  const [alasanPeriodeTertutupHeader, setAlasanPeriodeTertutupHeader] =
    useState('');
  const [konfirmasiUbahHeader, setKonfirmasiUbahHeader] = useState(false);
  const [koreksiHeaderErr, setKoreksiHeaderErr] = useState<string | null>(null);
  const [koreksiHeaderBusy, setKoreksiHeaderBusy] = useState(false);
  const koreksiHeaderBusyRef = useRef(false);
  /**
   * UI-A12: alasan pembatalan tinggal di state tab dan tidak dibuang saat
   * modal ditutup lewat latar/Escape/Tutup. Ref ini mengingat target terakhir
   * yang dibuka, sehingga membuka ulang modal untuk target yang sama
   * mempertahankan alasan, sementara target berbeda tetap mulai kosong.
   */
  const kunciTargetBatalRef = useRef<string | null>(null);
  // DB-16e — kartu utang / mutasi bulanan. Hasil muat mutasi hidup di
  // `LaporanPinjaman` (UI-PJ05) agar tab Daftar tidak memanggil API mutasi.
  const [mutasiPinjamanId, setMutasiPinjamanId] = useState('');
  const [mutasiTahun, setMutasiTahun] = useState(String(tahunLokal()));
  const [mutasiBulan, setMutasiBulan] = useState('');
  const [mutasiBuka, setMutasiBuka] = useState<Record<string, boolean>>({});
  // DB-16f — rekonsiliasi 2050 vs jadwal (baca-saja). UI-PJ04: data hanya
  // dimuat saat modal "Periksa rekonsiliasi" dibuka, bukan saat halaman
  // dipasang. `daftarRekonsiliasiRef` mencatat daftar yang dipakai saat hasil
  // dimuat sehingga cache otomatis batal setelah `refresh()`.
  const [rekonsiliasiBuka, setRekonsiliasiBuka] = useState(false);
  const [rekonsiliasi, setRekonsiliasi] = useState<HasilRekonsiliasiPinjaman[]>([]);
  const [rekonsiliasiSudahDimuat, setRekonsiliasiSudahDimuat] = useState(false);
  const [rekonsiliasiBusy, setRekonsiliasiBusy] = useState(false);
  const [rekonsiliasiErr, setRekonsiliasiErr] = useState<string | null>(null);
  const daftarRekonsiliasiRef = useRef<Pinjaman[] | null>(null);
  const rekonsiliasiBusyRef = useRef(false);
  const { setDirty } = useTabGuard();

  const kasList = useMemo(
    () => coa.filter((c) => isAkunKasData(c) && c.aktif !== false),
    [coa],
  );
  const bungaList = useMemo(
    () => daftarAkunBunga(coa),
    [coa],
  );
  const namaAkun = useMemo(
    () => new Map(coa.map((c) => [c.kode, c.nama])),
    [coa],
  );
  const labelAkun = (kode: string): string => namaAkun.get(kode) ?? kode;
  const targetPokok = mode === 'PENCAIRAN' ? pokok : sisaPokok;
  const totalPokokJadwal = jadwal.reduce((s, r) => s + (r.pokok || 0), 0);
  const cocokPokok =
    targetPokok > 0 && Number.isSafeInteger(targetPokok) && totalPokokJadwal === targetPokok;
  const alasanSimpanPinjaman = !kreditur.trim()
    ? 'Nama kreditur/LPD belum diisi.'
    : !tanggalKalenderValid(tanggal)
      ? 'Tanggal pinjaman belum diisi atau tidak valid.'
      : tanggal > tanggalLokal()
        ? 'Tanggal pinjaman tidak boleh melewati hari ini.'
        : mode === 'PENCAIRAN' && !akunKas
          ? 'Akun kas penerima pinjaman belum dipilih.'
          : !akunBunga
            ? 'Akun bunga pinjaman belum dipilih.'
            : jadwal.some((r) => !r.jatuh_tempo)
              ? 'Setiap baris jadwal wajib memiliki tanggal jatuh tempo.'
              : !cocokPokok
                ? 'Total pokok jadwal belum sama dengan target pokok.'
                : null;
  const alasanLangkahSatu = alasanLangkahData({
    mode,
    tanggal,
    kreditur,
    pokok,
    sisaPokok,
    akunKas,
    akunBunga,
    tenor,
  });
  const alasanLangkahDua = alasanLangkahJadwal({
    mode,
    targetPokok,
    totalPokokJadwal,
    cocokPokok,
    jadwal,
  });
  const batasMutasi = batasPeriodeMutasi(mutasiTahun, mutasiBulan);
  const jumlahSelisihRekonsiliasi = rekonsiliasi.filter((r) => !r.cocok).length;
  // Cache rekonsiliasi hanya sah bila daftar pinjaman belum berubah sejak
  // hasil dimuat. Badge di header tidak boleh menampilkan angka basi.
  const rekonsiliasiCacheValid =
    rekonsiliasiSudahDimuat && daftarRekonsiliasiRef.current === list;
  // UI-A14: baris daftar hanya dirender setelah muat sukses dan tidak gagal.
  const daftarSiap = !memuatDaftar && !errDaftar;
  // UI-A23: flag sibuk gabungan untuk aksi daftar (buka jadwal, kartu utang);
  // selama simpan pinjaman, bayar angsuran, atau pembatalan berjalan, aksi
  // daftar mati dengan alasan jelas, bukan diabaikan diam-diam.
  const sibukAksiDaftar =
    busy ||
    bayarBusy ||
    batalBusy ||
    hapusBerjalanBusy ||
    koreksiBusy ||
    koreksiHeaderBusy;
  // T-PJ08: angka turunan untuk modal koreksi (baris terkunci + sisa).
  const pembayaranKoreksi = targetKoreksiJadwal
    ? pembayaran[targetKoreksiJadwal.id]
    : undefined;
  const hitungKoreksi = targetKoreksiJadwal
    ? hitungSisaKoreksi(targetKoreksiJadwal, pembayaranKoreksi)
    : { sisa: 0, terkunci: [] as PinjamanAngsuran[] };
  const keAwalKoreksi = hitungKoreksi.terkunci.reduce(
    (maks, a) => Math.max(maks, a.ke),
    0,
  );
  const tanggalMinKoreksi = targetKoreksiJadwal
    ? tanggalMinimalKoreksi(targetKoreksiJadwal, pembayaranKoreksi)
    : tanggalLokal();
  // T-PJ11: angka turunan modal koreksi header.
  const pembayaranHeader = targetKoreksiHeader
    ? pembayaran[targetKoreksiHeader.id]
    : undefined;
  const hitungHeader = targetKoreksiHeader
    ? hitungSisaKoreksi(targetKoreksiHeader, pembayaranHeader)
    : { sisa: 0, terkunci: [] as PinjamanAngsuran[] };
  const totalPokokTerkunciHeader = hitungHeader.terkunci.reduce(
    (s, a) => s + a.pokok,
    0,
  );
  const keAwalHeader = hitungHeader.terkunci.reduce(
    (maks, a) => Math.max(maks, a.ke),
    0,
  );
  const sisaPenggantiHeader = Math.max(
    0,
    sisaPokokHeader - totalPokokTerkunciHeader,
  );
  const perluJadwalHeader =
    Boolean(infoKoreksiHeader) &&
    (infoKoreksiHeader?.jumlah_baris_dapat_diganti ?? 0) > 0 &&
    sisaPokokHeader !== (infoKoreksiHeader?.sisa_pokok_awal ?? 0);
  const perluKonfirmasiUbahHeader =
    (infoKoreksiHeader?.ada_pembayaran_aktif ?? false) ||
    (perluJadwalHeader &&
      (infoKoreksiHeader?.jumlah_baris_dapat_diganti ?? 0) > 0 &&
      sisaPenggantiHeader === 0);
  // UI-A24: flag dirty tab adalah derivasi isi form, bukan status yang diset
  // manual di banyak titik. Form pinjaman utama dihitung dari field-fieldnya
  // (formBerisiData); form bayar ikut dihitung hanya saat operator mengubah
  // isian dari prefill (prefill murni tidak dihitung isian — UI-A12).
  const isianFormPinjaman = {
    mode,
    tanggal,
    kreditur,
    pokok,
    sisaPokok,
    tenor,
    catatan,
    noBukti,
    bungaRencana,
    jadwal,
  };
  const dirtyKini =
    formBerisiData(isianFormPinjaman) || (bayar !== null && bayarTersentuh);

  useEffect(() => {
    setDirty(dirtyKini);
  }, [dirtyKini, setDirty]);

  useEffect(() => {
    let aktif = true;
    void (async () => {
      try {
        const [c, p] = await Promise.all([
          api.coa(),
          // UI-A14: gagal muat daftar ditandai di kartu daftar sendiri, bukan
          // di kartu form.
          api.pinjamanList().catch((e) => {
            if (aktif) setErrDaftar(pesanError(e, PESAN_MUAT_GAGAL));
            return null;
          }),
        ]);
        if (!aktif) return;
        setCoa(c);
        if (p !== null) setList(p);
      } catch (e) {
        if (aktif) setErr(pesanError(e, PESAN_MUAT_GAGAL));
      } finally {
        if (aktif) setMemuatDaftar(false);
      }
    })();
    return () => {
      aktif = false;
    };
  }, []);

  useEffect(() => {
    if (coa.length === 0) return;
    const kasPertama = kasList[0]?.kode ?? '';
    setAkunKas((sebelum) =>
      sebelum && kasList.some((k) => k.kode === sebelum) ? sebelum : kasPertama,
    );
    setAkunBunga((sebelum) => {
      if (bungaList.some((b) => b.kode === sebelum)) return sebelum;
      if (bungaList.some((b) => b.kode === AKUN_BUNGA_PINJAMAN_UI))
        return AKUN_BUNGA_PINJAMAN_UI;
      return bungaList[0]?.kode ?? '';
    });
  }, [coa, kasList, bungaList]);

  useEffect(() => {
    setMutasiPinjamanId((sebelum) => {
      if (sebelum && list.some((p) => p.id === sebelum)) return sebelum;
      return list[0]?.id ?? '';
    });
  }, [list]);

  // UI-A24: nilai dirty sudah disinkronkan derivasi di atas; yang tersisa
  // hanyalah membersihkan status saat tab di-unmount agar tidak bocor ke tab
  // lain (pola yang sama dengan PanjarTab dan TransaksiForm).
  useEffect(() => () => setDirty(false), [setDirty]);

  async function refresh(): Promise<void> {
    // UI-A14: memuat ulang daftar setelah aksi menampilkan status memuat dan
    // gagal muat di kartu daftar sendiri, bukan di kartu form.
    setMemuatDaftar(true);
    try {
      setList(await api.pinjamanList());
      setErrDaftar(null);
      setErr(null);
    } catch (e) {
      setErrDaftar(pesanError(e, PESAN_MUAT_GAGAL));
    } finally {
      setMemuatDaftar(false);
    }
  }

  /** UI-PJ04: tombol "Periksa rekonsiliasi" — satu-satunya pemicu muat data. */
  function bukaRekonsiliasi(): void {
    setRekonsiliasiBuka(true);
    if (rekonsiliasiBusyRef.current) return;
    const perlu = perluMuatRekonsiliasi({
      buka: true,
      daftarBerubah: daftarRekonsiliasiRef.current !== list,
      sudahAdaHasil: rekonsiliasiSudahDimuat,
    });
    if (perlu) void muatRekonsiliasi();
  }

  async function muatRekonsiliasi(): Promise<void> {
    if (rekonsiliasiBusyRef.current) return;
    rekonsiliasiBusyRef.current = true;
    // Simpan daftar saat permintaan dimulai: bila daftar berubah sebelum
    // hasil tiba, cache tidak boleh dianggap sah untuk daftar baru.
    const daftarSaatMuat = list;
    setRekonsiliasiBusy(true);
    setRekonsiliasiErr(null);
    try {
      const hasil = await api.pinjamanRekonsiliasiSemua();
      setRekonsiliasi(hasil);
      setRekonsiliasiSudahDimuat(true);
      daftarRekonsiliasiRef.current = daftarSaatMuat;
    } catch (e) {
      setRekonsiliasi([]);
      setRekonsiliasiSudahDimuat(false);
      daftarRekonsiliasiRef.current = null;
      setRekonsiliasiErr(pesanError(e, PESAN_MUAT_GAGAL));
    } finally {
      rekonsiliasiBusyRef.current = false;
      setRekonsiliasiBusy(false);
    }
  }

  /** UI-PJ04: tutup modal tanpa menghapus hasil agar bisa dibuka lagi. */
  function tutupRekonsiliasi(): void {
    if (rekonsiliasiBusy) return;
    setRekonsiliasiBuka(false);
  }

  async function muatDetail(id: string): Promise<void> {
    const [d, bayarList] = await Promise.all([
      api.pinjamanDetail(id),
      api.pinjamanPembayaran(id),
    ]);
    setDetail((prev) => ({ ...prev, [id]: d }));
    setPembayaran((prev) => ({ ...prev, [id]: bayarList }));
  }

  function resetForm(): void {
    setKreditur('');
    setPokok(0);
    setSisaPokok(0);
    setCatatan('');
    setNoBukti('');
    // Kembalikan juga default tanggal/tenor: keduanya ikut dihitung dirty,
    // sehingga nilai lama (mis. tanggal mundur) tidak memicu guard palsu.
    setTanggal(tanggalLokal());
    setTenor(TENOR_AWAL);
    setJadwal([barisBaru(1)]);
    setBungaRencana(0);
    setKonfirmasiJadwalOtomatis(false);
    setKonfirmasiJadwalBesar(false);
    setInfoJadwal(null);
    setPesanKonfirmasi(null);
    setErrorKonfirmasi(null);
    setPerluKonfirmasiPeriode(false);
    setKonfirmasiPeriodeTertutup(false);
    setAlasanPeriodeTertutup('');
    // UI-A24: dirty tidak direset manual; setelah state kosong, derivasi
    // formBerisiData otomatis menandai tab bersih.
  }

  // UI-PJ02 — navigasi wizard modal. Pindah langkah hanya mengubah indeks;
  // seluruh isian tetap di state hook ini sehingga tidak ada yang hilang.
  function bukaWizard(): void {
    setWizardBuka(true);
    setLangkahWizard(1);
    setErr(null);
    setInfo(null);
    setInfoJadwal(null);
    setPesanKonfirmasi(null);
    setErrorKonfirmasi(null);
    setPerluKonfirmasiPeriode(false);
    setKonfirmasiPeriodeTertutup(false);
    setAlasanPeriodeTertutup('');
    setKonfirmasiBuangIsian(false);
  }

  function tutupWizardTanpaKonfirmasi(): void {
    setWizardBuka(false);
    setLangkahWizard(1);
    setKonfirmasiBuangIsian(false);
    setErr(null);
    setInfoJadwal(null);
  }

  function tutupWizardMinta(): void {
    if (busy) return;
    if (formBerisiData(isianFormPinjaman)) {
      setKonfirmasiBuangIsian(true);
      return;
    }
    tutupWizardTanpaKonfirmasi();
  }

  function batalTutupWizard(): void {
    setKonfirmasiBuangIsian(false);
  }

  function konfirmasiTutupWizard(): void {
    resetForm();
    setErr(null);
    tutupWizardTanpaKonfirmasi();
  }

  function lanjutWizard(): void {
    if (langkahWizard === 1) {
      if (alasanLangkahSatu) {
        setErr(alasanLangkahSatu);
        return;
      }
      setErr(null);
      setLangkahWizard(2);
      return;
    }
    if (langkahWizard === 2) {
      if (alasanLangkahDua) {
        setErr(alasanLangkahDua);
        return;
      }
      setErr(null);
      setLangkahWizard(3);
    }
  }

  function kembaliWizard(): void {
    setErr(null);
    setLangkahWizard((sebelum) => (sebelum === 3 ? 2 : 1));
  }

  async function simpan(alasanPeringatan?: string): Promise<void> {
    if (busyRef.current) return;
    // Form bayar yang sudah diedit tidak boleh hilang diam-diam saat form
    // pinjaman disimpan (detail ditutup dan form bayar ikut tidak tampil).
    if (bayarTersentuh) {
      setErr('Selesaikan atau tutup form pembayaran angsuran dulu sebelum menyimpan pinjaman.');
      return;
    }
    const konfirmasi = alasanPeringatan !== undefined;
    setErr(null);
    setInfo(null);
    if (!konfirmasi) {
      setPesanKonfirmasi(null);
      setErrorKonfirmasi(null);
    }
    if (!kreditur.trim()) {
      setErr('Nama kreditur/LPD wajib diisi.');
      return;
    }
    if (mode === 'PENCAIRAN' && !akunKas) {
      setErr('Akun kas penerima pinjaman wajib dipilih.');
      return;
    }
    if (!akunBunga) {
      setErr('Akun bunga pinjaman wajib dipilih.');
      return;
    }
    if (!cocokPokok) {
      setErr(
        `Total pokok jadwal (${formatRp(totalPokokJadwal)}) harus sama dengan ` +
          `${mode === 'PENCAIRAN' ? 'pokok pinjaman' : 'sisa pokok'} ` +
          `(${formatRp(targetPokok)}).`,
      );
      return;
    }
    if (jadwal.some((r) => !r.jatuh_tempo)) {
      setErr('Setiap baris jadwal wajib memiliki tanggal jatuh tempo.');
      return;
    }
    const tenorAngka = tenor.trim() ? Number(tenor) : null;
    if (tenorAngka !== null && (!Number.isSafeInteger(tenorAngka) || tenorAngka <= 0)) {
      setErr('Tenor pinjaman harus bilangan bulat lebih dari 0 bulan.');
      return;
    }

    const alasanBersih = rapikanAlasanPeringatan(alasanPeringatan);
    if (konfirmasi && !alasanPeringatanCukup(alasanBersih)) {
      setPesanKonfirmasi(
        (sebelum) => sebelum ?? PESAN_ALASAN_PERINGATAN_MIN,
      );
      setErrorKonfirmasi(PESAN_ALASAN_PERINGATAN_MIN);
      return;
    }
    const alasanPeriode = alasanPeriodeTertutup.trim();
    if (konfirmasiPeriodeTertutup && alasanPeriode.length < 5) {
      setErr('Alasan koreksi periode tertutup wajib diisi minimal 5 karakter.');
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const r = await api.pinjamanSimpan(
        {
          mode,
          kreditur: kreditur.trim(),
          tanggal,
          ...(mode === 'PENCAIRAN' ? { akunKas, pokok } : { sisaPokok }),
          akunBunga,
          tenor: tenorAngka,
          catatan: catatan.trim(),
          ...(mode === 'PENCAIRAN' && noBukti.trim()
            ? { noBukti: noBukti.trim() }
            : {}),
          angsuran: jadwal.map((row) => ({
            ke: row.ke,
            jatuh_tempo: row.jatuh_tempo,
            pokok: row.pokok,
            bunga: row.bunga,
            catatan: row.catatan.trim(),
          })),
        },
        {
          ...(konfirmasi
            ? {
                konfirmasiPeringatan: true,
                alasanPeringatan: alasanBersih,
              }
            : {}),
          ...(konfirmasiPeriodeTertutup
            ? {
                konfirmasiPeriodeTertutup: true,
                alasanPeriodeTertutup: alasanPeriode,
              }
            : {}),
          ...opsiSaldoAwal(mulaiTanpaSaldoAwalRef.current),
        },
      );
      mulaiTanpaSaldoAwalRef.current = false;
      setPesanKonfirmasi(null);
      setErrorKonfirmasi(null);
      setInfo(
        `${mode === 'PENCAIRAN' ? 'Pencairan' : 'Pinjaman berjalan'} ` +
          `${r.pinjaman.kreditur} tersimpan` +
          `${r.jurnal?.no_bukti ? ` (${r.jurnal.no_bukti})` : ''}\n` +
          `${formatRp(r.pinjaman.sisa_pokok_awal)}. ` +
          // UI-A26: sebut keterangan yang disimpan agar operator bisa
          // mencocokkan catatan yang baru diketik tanpa membuka detail.
          (r.pinjaman.catatan.trim()
            ? `Keterangan tercatat: “${r.pinjaman.catatan.trim()}”. `
            : '') +
          (r.jurnal
            ? 'Jurnal pencairan otomatis sudah dibuat: kas bertambah dan utang pinjaman (2050) bertambah.'
            : 'Tidak ada jurnal pencairan baru; sisa pokok memakai Saldo Awal 2050.'),
      );
      resetForm();
      // UI-PJ02: modal wizard menutup setelah sukses; hasil simpan tampil
      // sebagai toast di halaman (bukan hanya di dalam modal).
      setWizardBuka(false);
      setLangkahWizard(1);
      setKonfirmasiBuangIsian(false);
      setBayar(null);
      setBayarTersentuh(false);
      await refresh();
      // UI-PJ07: setelah wizard sukses langsung buka detail pinjaman baru.
      // Shell memindahkan sub-tab ke Daftar lewat efek `detailId`; toast
      // hasil simpan tetap tampil di atas panel.
      await bukaDetail(r.pinjaman.id);
    } catch (e) {
      const pesan = pesanError(e);
      // T-PJ15: guard subledger periode tertutup punya alasan sendiri; jangan
      // memakai modal peringatan jurnal agar alasannya tidak tercampur.
      if (pesan.toLowerCase().includes('periode tertutup')) {
        setPesanKonfirmasi(null);
        setErrorKonfirmasi(null);
        setPerluKonfirmasiPeriode(true);
        setErr(pesan);
      } else if (isPerluKonfirmasi(e) || isPerluAlasan(e)) {
        // Kunci periode jurnal memakai kanal alasan yang sama dengan peringatan
        // posting: alasan yang diisi operator diteruskan sebagai alasan jurnal.
        setPesanKonfirmasi((sebelum) => sebelum ?? pesan);
        // Penolakan "alasan kurang" tetap di dalam modal agar bisa diperbaiki.
        setErrorKonfirmasi(konfirmasi ? pesan : null);
      } else if (adalahErrorSaldoAwal(e)) {
        setPesanKonfirmasi(null);
        setErrorKonfirmasi(null);
        setErr(null);
        setSaldoAwalOpen(true);
      } else {
        setPesanKonfirmasi(null);
        setErrorKonfirmasi(null);
        setErr(pesanError(e));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function ubahMode(berikut: ModePinjamanApi): void {
    setMode(berikut);
    setErr(null);
    setInfo(null);
    setInfoJadwal(null);
    setPesanKonfirmasi(null);
    setErrorKonfirmasi(null);
    setPerluKonfirmasiPeriode(false);
    setKonfirmasiPeriodeTertutup(false);
    setAlasanPeriodeTertutup('');
    // UI-A24: ganti mode tidak lagi memalsukan dirty; flag mengikuti isi form
    // lewat formBerisiData sehingga form kosong tetap bersih.
  }

  function ubahJadwal(i: number, patch: Partial<BarisJadwal>): void {
    setJadwal((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function tambahJadwal(): void {
    setJadwal((rows) => {
      const ke = rows.reduce((maks, r) => Math.max(maks, r.ke), 0) + 1;
      return [...rows, barisBaru(ke)];
    });
  }

  function hapusJadwal(i: number): void {
    setJadwal((rows) => rows.filter((_, j) => j !== i));
  }

  function terapkanJadwalOtomatis(): void {
    const n = Number(tenor);
    setInfoJadwal(null);
    if (!bolehIsiJadwalOtomatis(targetPokok, tenor)) {
      // UI-A25: jalur modal bisa tercapai meski tombol nonaktif (tenor berubah
      // selagi modal terbuka), jadi batas keras dicek ulang dengan pesan pas.
      setErr(
        tenorMelampauiBatas(tenor)
          ? PESAN_TENOR_MELAMPAUI_BATAS
          : 'Isi pokok pinjaman (atau sisa pokok) dan tenor minimal 1 bulan sebelum mengisi jadwal otomatis.',
      );
      setKonfirmasiJadwalOtomatis(false);
      setKonfirmasiJadwalBesar(false);
      return;
    }
    if (!tanggal) {
      setErr('Tanggal mulai jadwal wajib diisi sebelum mengisi jadwal otomatis.');
      setKonfirmasiJadwalOtomatis(false);
      setKonfirmasiJadwalBesar(false);
      return;
    }
    try {
      setJadwal(
        buatJadwalAngsuranOtomatis({
          targetPokok,
          tenor: n,
          tanggal,
          bunga: bungaRencana,
        }),
      );
      setErr(null);
      setInfoJadwal(
        `Jadwal ${n} baris berhasil diisi.\nPeriksa tanggal dan bunga sebelum menyimpan.`,
      );
    } catch (e) {
      setErr(pesanError(e));
    } finally {
      setKonfirmasiJadwalOtomatis(false);
      setKonfirmasiJadwalBesar(false);
    }
  }

  function mintaIsiJadwalOtomatis(): void {
    const n = Number(tenor);
    // UI-A25: tenor besar (61..360) dikonfirmasi dulu agar UI tidak seketika
    // merender ratusan baris tanpa persetujuan operator.
    if (n > TENOR_AMBATANG_KONFIRMASI && n <= TENOR_MAKS_GENERATOR) {
      setKonfirmasiJadwalBesar(true);
      return;
    }
    if (jadwalBerisiData(jadwal)) {
      setKonfirmasiJadwalOtomatis(true);
      return;
    }
    terapkanJadwalOtomatis();
  }

  /** UI-A25: lanjut setelah konfirmasi tenor besar; peringatan ganti jadwal
   * yang sudah berisi tetap ditanyakan sebelum generator menimpanya. */
  function lanjutSetelahKonfirmasiJadwalBesar(): void {
    setKonfirmasiJadwalBesar(false);
    if (jadwalBerisiData(jadwal)) {
      setKonfirmasiJadwalOtomatis(true);
      return;
    }
    terapkanJadwalOtomatis();
  }

  /**
   * UI-PJ07 — buka drill-down detail satu pinjaman. Pengganti `toggleDetail`:
   * daftar tidak lagi memperluas baris, sehingga membuka/menutup detail
   * adalah dua aksi eksplisit.
   */
  async function bukaDetail(id: string): Promise<void> {
    if (!id || detailId === id) return;
    setDetailId(id);
    // UI-A06: buka seksi detail selalu mulai bersih agar hasil aksi pinjaman
    // lain tidak ikut tampil di seksi ini.
    setErrDetail(null);
    setInfoBayar(null);
    setInfoBatal(null);
    if (detail[id] && pembayaran[id]) return;
    setDetailBusy(id);
    try {
      await muatDetail(id);
    } catch (e) {
      setErrDetail(pesanError(e, PESAN_MUAT_GAGAL));
    } finally {
      setDetailBusy('');
    }
  }

  /** UI-PJ07 — kembali ke daftar; filter dan posisi gulir diurus shell. */
  function tutupDetail(): void {
    setDetailId('');
  }

  function mulaiBayar(p: Pinjaman, a: PinjamanAngsuran): void {
    if (pinjamanDibatalkan(p) || sisaAngsuran(a).status === 'LUNAS') return;
    // Klik ulang target yang sama hanya mempertahankan isian; jangan reset.
    if (bayar?.pinjaman.id === p.id && bayar?.angsuran.id === a.id) return;
    // UI-A12: form bayar yang sudah diedit tidak boleh ditimpa diam-diam saat
    // operator klik "Bayar Angsuran" baris lain; minta konfirmasi dulu.
    if (
      bayar &&
      bayarTersentuh &&
      (bayar.pinjaman.id !== p.id || bayar.angsuran.id !== a.id)
    ) {
      setBayarTunda({ pinjaman: p, angsuran: a });
      return;
    }
    isiFormBayar(p, a);
  }

  function isiFormBayar(p: Pinjaman, a: PinjamanAngsuran): void {
    const sisa = sisaAngsuran(a);
    const akun =
      kasList.some((k) => k.kode === p.akun_kas)
        ? p.akun_kas
        : (kasList[0]?.kode ?? '');
    setBayar({
      id: globalThis.crypto.randomUUID(),
      pinjaman: p,
      angsuran: a,
      tanggal: tanggalLokal(),
      akunKas: akun,
      pokok: sisa.sisaPokok,
      bunga: sisa.sisaBunga,
      denda: 0,
      catatan: '',
    });
    setBayarAlasan('');
    setBayarPerluKonfirmasi(false);
    setBayarErr(null);
    setBayarTersentuh(false);
    setInfoBayar(null);
    setInfoBatal(null);
    // UI-A24: membuka form bayar tidak lagi menandai tab dirty; prefill murni
    // bukan isian (UI-A12) dan derivasi dirty mengikuti bayarTersentuh.
  }

  function batalBayar(): void {
    setBayar(null);
    setBayarAlasan('');
    setBayarPerluKonfirmasi(false);
    setBayarErr(null);
    setBayarTersentuh(false);
    setTutupBayarTunda(false);
    // UI-A24: pembatalan form bayar tidak boleh menghapus guard isian form
    // pinjaman utama yang belum disimpan; derivasi dirty yang memutuskan.
  }

  function ubahBayar(patch: Partial<FormBayar>): void {
    setBayar((b) => (b ? { ...b, ...patch } : b));
    setBayarTersentuh(true);
    setBayarPerluKonfirmasi(false);
    setBayarErr(null);
  }

  async function simpanBayar(konfirmasi = false): Promise<void> {
    if (!bayar || bayarBusyRef.current) return;
    setBayarErr(null);
    setInfoBayar(null);
    setInfoBatal(null);
    const { pokok, bunga, denda } = bayar;
    if (
      !Number.isSafeInteger(pokok) ||
      !Number.isSafeInteger(bunga) ||
      !Number.isSafeInteger(denda) ||
      pokok < 0 ||
      bunga < 0 ||
      denda < 0
    ) {
      setBayarErr('Pokok, bunga, dan denda harus bilangan bulat ≥ 0.');
      return;
    }
    const total = pokok + bunga + denda;
    if (total <= 0) {
      setBayarErr('Total pembayaran (pokok + bunga + denda) harus lebih dari 0.');
      return;
    }
    if (!bayar.akunKas) {
      setBayarErr('Akun kas/bank pembayaran wajib dipilih.');
      return;
    }
    if (!bayar.tanggal) {
      setBayarErr('Tanggal pembayaran wajib diisi.');
      return;
    }
    const sisa = sisaAngsuran(bayar.angsuran);
    if (pokok > sisa.sisaPokok) {
      setBayarErr(
        `Pokok tidak boleh melebihi sisa angsuran ${formatRp(sisa.sisaPokok)}.`,
      );
      return;
    }
    const bungaMelebihiSisa = bunga > sisa.sisaBunga;
    const alasan = bayarAlasan.trim();
    if (konfirmasi && (bungaMelebihiSisa || bayarPerluKonfirmasi) && alasan.length < 5) {
      setBayarErr('Alasan konfirmasi wajib diisi minimal 5 karakter.');
      return;
    }

    bayarBusyRef.current = true;
    setBayarBusy(true);
    const idPinjaman = bayar.pinjaman.id;
    const ke = bayar.angsuran.ke;
    try {
      const r = await api.pinjamanBayar(
        {
          id: bayar.id,
          pinjamanId: idPinjaman,
          angsuranId: bayar.angsuran.id,
          tanggal: bayar.tanggal,
          akunKas: bayar.akunKas,
          pokok,
          bunga,
          denda,
          catatan: bayar.catatan.trim(),
        },
        konfirmasi
          ? {
              ...(bungaMelebihiSisa
                ? { konfirmasiSelisih: true, alasanSelisih: alasan }
                : {}),
              ...(bayarPerluKonfirmasi
                ? { konfirmasiPeringatan: true, alasanPeringatan: alasan }
                : {}),
              // T-B06: debit beban non-bunga dihitung denda; konfirmasi
              // operator diteruskan (server hanya menghormati flag bila
              // debitnya benar-benar ada pada jurnal pembayaran).
              ...(bayarPerluKonfirmasi
                ? { konfirmasiDendaLain: true, alasanDendaLain: alasan }
                : {}),
            }
          : {},
      );
      setInfoBatal(null);
      setInfoBayar(
        `Bayar angsuran ke-${ke} ${bayar.pinjaman.kreditur} tersimpan ` +
          `(${r.jurnal.no_bukti || 'tanpa nomor bukti'})\n${formatRp(total)}. ` +
          `Sisa pokok sekarang ${formatRp(r.pinjaman?.outstanding ?? 0)}.`,
      );
      // UI-A06: form bayar (posisi operator saat ini) menutup setelah tersimpan;
      // gulir ke banner hasil di seksi detail agar konfirmasi terlihat dan
      // operator tidak mencatat pembayaran dua kali.
      if (typeof document !== 'undefined') {
        document
          .getElementById(`pinjaman-detail-${idPinjaman}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setBayar(null);
      setBayarAlasan('');
      setBayarPerluKonfirmasi(false);
      setBayarTersentuh(false);
      setTutupBayarTunda(false);
      // UI-A24: dirty tidak direset manual di sini; form utama yang masih
      // berisi tetap terjaga oleh derivasi formBerisiData.
      await refresh();
      try {
        await muatDetail(idPinjaman);
      } catch {
        /* daftar sudah diperbarui; detail akan dimuat lagi saat dibuka */
      }
    } catch (e) {
      // Peringatan posting dan koreksi periode terkunci sama-sama meminta
      // konfirmasi + alasan; alasan itu diteruskan sebagai alasan jurnal.
      if (isPerluKonfirmasi(e) || isPerluAlasan(e)) {
        setBayarPerluKonfirmasi(true);
        setBayarErr(pesanError(e));
      } else {
        setBayarErr(pesanError(e));
      }
    } finally {
      bayarBusyRef.current = false;
      setBayarBusy(false);
    }
  }

  function bukaPembatalan(target: TargetPembatalan): void {
    const kunci = kunciTargetPembatalan(target);
    const samaTarget = kunciTargetBatalRef.current === kunci;
    kunciTargetBatalRef.current = kunci;
    setTargetPembatalan(target);
    // Target sama: pertahankan alasan yang sudah diketik. Target lain:
    // alasan milik target lama tidak boleh terbawa.
    if (!samaTarget) setAlasanPembatalan('');
    setBatalPerluKonfirmasi(false);
    setBatalErr(null);
    setInfoBayar(null);
    setInfoBatal(null);
  }

  async function simpanPembatalan(konfirmasi = false): Promise<void> {
    if (!targetPembatalan || batalBusyRef.current) return;
    const alasan = alasanPembatalan.trim();
    setBatalErr(null);
    if (alasan.length < 5) {
      setBatalErr('Alasan pembatalan wajib diisi minimal 5 karakter.');
      return;
    }
    batalBusyRef.current = true;
    setBatalBusy(true);
    const idPinjaman = targetPembatalan.pinjaman.id;
    try {
      if (targetPembatalan.jenis === 'pembayaran') {
        const r = await api.pinjamanBayarBatal(
          targetPembatalan.pembayaran.id,
          alasan,
          konfirmasi
            ? { konfirmasiPeringatan: true, alasanPeringatan: alasan }
            : {},
        );
        // UI-A16: tampilkan nomor angsuran (ke-N), bukan ID baris DB mentah.
        const angsuranId = targetPembatalan.pembayaran.angsuran_id;
        const keAngsuran =
          targetPembatalan.pinjaman.angsuran?.find((a) => a.id === angsuranId)
            ?.ke ?? angsuranId;
        setInfoBatal(
          `Catatan pembayaran angsuran ${keAngsuran == null ? 'tanpa jadwal' : `ke-${keAngsuran}`} ` +
            `dibatalkan.\nJurnal balik ${r.jurnal.no_bukti || 'tanpa nomor bukti'} dibuat pada tanggal jurnal asli; ` +
            'jurnal dan riwayat asal tetap tersimpan. Catat ulang pembayaran yang benar bila diperlukan.',
        );
      } else {
        const r = await api.pinjamanBatal(
          idPinjaman,
          alasan,
          konfirmasi
            ? { konfirmasiPeringatan: true, alasanPeringatan: alasan }
            : {},
        );
        setInfoBatal(
          `Catatan pencairan ${r.pinjaman.kreditur} dibatalkan.\nJurnal balik ` +
            `${r.jurnal.no_bukti || 'tanpa nomor bukti'} dibuat pada tanggal jurnal asli; ` +
            'jurnal dan riwayat asal tetap tersimpan.',
        );
      }
      setInfoBayar(null);
      // UI-A06: modal pembatalan menutup setelah sukses; gulir ke banner hasil
      // di seksi detail (dekat tombol pembatalan) agar operator melihatnya.
      if (typeof document !== 'undefined') {
        document
          .getElementById(`pinjaman-detail-${idPinjaman}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setTargetPembatalan(null);
      setAlasanPembatalan('');
      // Target sudah berhasil dibatalkan; alasan tidak boleh terbawa ke
      // pembukaan modal berikutnya untuk catatan lain.
      kunciTargetBatalRef.current = null;
      setBatalPerluKonfirmasi(false);
      await refresh();
      try {
        await muatDetail(idPinjaman);
      } catch {
        /* daftar sudah diperbarui; detail dan pembayaran dimuat saat dibuka */
      }
    } catch (e) {
      if (isPerluKonfirmasi(e)) {
        setBatalPerluKonfirmasi(true);
        setBatalErr(pesanError(e));
      } else {
        setBatalErr(pesanError(e));
      }
    } finally {
      batalBusyRef.current = false;
      setBatalBusy(false);
    }
  }

  // T-PJ01/T-PJ09 — hapus aman pinjaman BERJALAN yang belum tersentuh.
  function bukaHapusBerjalan(p: Pinjaman): void {
    setTargetHapusBerjalan(p);
    setAlasanHapusBerjalan('');
    setHapusBerjalanErr(null);
    setInfoHapusBerjalan(null);
    setKonfirmasiSaldoAwalHapus(false);
    setPerluKonfirmasiPeriodeHapus(false);
    setKonfirmasiPeriodeTertutupHapus(false);
    setAlasanPeriodeTertutupHapus('');
    hapusBerjalanInfoRef.current = p.id;
    setInfoHapusBerjalanBusy(true);
    void (async () => {
      try {
        const info = await api.pinjamanInfoHapus(p.id);
        if (hapusBerjalanInfoRef.current === p.id) setInfoHapusBerjalan(info);
      } catch (e) {
        if (hapusBerjalanInfoRef.current === p.id)
          setHapusBerjalanErr(
            `Gagal memuat angka Saldo Awal 2050: ${pesanError(e)}`,
          );
      } finally {
        if (hapusBerjalanInfoRef.current === p.id)
          setInfoHapusBerjalanBusy(false);
      }
    })();
  }

  async function simpanHapusBerjalan(): Promise<void> {
    if (!targetHapusBerjalan || hapusBerjalanBusyRef.current) return;
    const alasan = alasanHapusBerjalan.trim();
    setHapusBerjalanErr(null);
    if (alasan.length < 5) {
      setHapusBerjalanErr('Alasan penghapusan wajib diisi minimal 5 karakter.');
      return;
    }
    if (perluKonfirmasiSaldoAwalHapus && !konfirmasiSaldoAwalHapus) {
      setHapusBerjalanErr(
        'Centang konfirmasi Saldo Awal 2050: saldo pembukaan tidak ikut berubah saat pinjaman dihapus.',
      );
      return;
    }
    const alasanPeriode = alasanPeriodeTertutupHapus.trim();
    if (konfirmasiPeriodeTertutupHapus && alasanPeriode.length < 5) {
      setHapusBerjalanErr(
        'Alasan koreksi periode tertutup wajib diisi minimal 5 karakter.',
      );
      return;
    }
    hapusBerjalanBusyRef.current = true;
    setHapusBerjalanBusy(true);
    const id = targetHapusBerjalan.id;
    const kreditur = targetHapusBerjalan.kreditur;
    try {
      await api.pinjamanHapusBerjalan(id, alasan, {
        konfirmasiSaldoAwal: konfirmasiSaldoAwalHapus,
        ...(konfirmasiPeriodeTertutupHapus
          ? {
              konfirmasiPeriodeTertutup: true,
              alasanPeriodeTertutup: alasanPeriode,
            }
          : {}),
      });
      hapusBerjalanInfoRef.current = null;
      setTargetHapusBerjalan(null);
      setAlasanHapusBerjalan('');
      setInfoHapusBerjalan(null);
      setKonfirmasiSaldoAwalHapus(false);
      setPerluKonfirmasiPeriodeHapus(false);
      setKonfirmasiPeriodeTertutupHapus(false);
      setAlasanPeriodeTertutupHapus('');
      setInfo(
        `Pinjaman berjalan ${kreditur} dihapus. Saldo Awal 2050 dan GL ` +
          'TIDAK berubah; bila pinjaman ini tidak pernah ada, koreksi lewat ' +
          'Wizard Koreksi Saldo Awal. Snapshot dan konfirmasi tersimpan di ' +
          'audit PINJAMAN-HAPUS untuk penelusuran.',
      );
      // Baris detail pinjaman yang sudah tidak ada tidak boleh tersisa di cache.
      setDetail((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setPembayaran((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setDetailId((prev) => (prev === id ? '' : prev));
      setBayar(null);
      setBayarTersentuh(false);
      await refresh();
    } catch (e) {
      const pesan = pesanError(e);
      if (pesan.toLowerCase().includes('periode tertutup'))
        setPerluKonfirmasiPeriodeHapus(true);
      setHapusBerjalanErr(pesan);
    } finally {
      hapusBerjalanBusyRef.current = false;
      setHapusBerjalanBusy(false);
    }
  }

  // T-PJ08 — koreksi rencana jadwal sisa setelah pembayaran.
  function bukaKoreksiJadwal(p: Pinjaman): void {
    if (!bolehKoreksiJadwalSisa(p, pembayaran[p.id])) return;
    const { terkunci } = hitungSisaKoreksi(p, pembayaran[p.id]);
    const idTerkunci = new Set(terkunci.map((a) => a.id));
    const barisLama = (p.angsuran ?? [])
      .filter((a) => !idTerkunci.has(a.id))
      .map((a) => ({
        ke: a.ke,
        jatuh_tempo: a.jatuh_tempo,
        pokok: a.pokok,
        bunga: a.bunga,
        catatan: a.catatan,
      }));
    setTargetKoreksiJadwal(p);
    setJadwalKoreksi(barisLama);
    setTenorKoreksi(String(barisLama.length || 1));
    setMulaiKoreksi(barisLama[0]?.jatuh_tempo || tambahBulanUtc(tanggalLokal(), 1));
    setBungaKoreksi(barisLama[0]?.bunga ?? 0);
    setCatatanKoreksi('');
    setAlasanKoreksi('');
    setPerluKonfirmasiPeriodeKoreksi(false);
    setKonfirmasiPeriodeTertutupKoreksi(false);
    setAlasanPeriodeTertutupKoreksi('');
    setKoreksiErr(null);
  }

  function ubahJadwalKoreksi(i: number, patch: Partial<BarisJadwal>): void {
    setJadwalKoreksi((rows) =>
      rows.map((r, j) => (j === i ? { ...r, ...patch } : r)),
    );
    setKoreksiErr(null);
  }

  function tambahJadwalKoreksi(): void {
    setJadwalKoreksi((rows) => {
      const ke = rows.reduce((maks, r) => Math.max(maks, r.ke), keAwalKoreksi) + 1;
      const tanggal =
        rows[rows.length - 1]?.jatuh_tempo ||
        mulaiKoreksi ||
        tambahBulanUtc(tanggalLokal(), 1);
      return [...rows, barisBaru(ke, tanggal)];
    });
    setKoreksiErr(null);
  }

  function hapusJadwalKoreksi(i: number): void {
    setJadwalKoreksi((rows) => rows.filter((_, j) => j !== i));
    setKoreksiErr(null);
  }

  /** Generator bantuan: pokok dibagi rata, sisanya ke baris terakhir. */
  function terapkanKoreksiOtomatis(): void {
    if (!targetKoreksiJadwal) return;
    setKoreksiErr(null);
    try {
      const rows = buatJadwalKoreksiOtomatis({
        sisa: hitungKoreksi.sisa,
        tenor: Number(tenorKoreksi),
        jatuhTempoPertama: mulaiKoreksi,
        bunga: bungaKoreksi,
        keAwal: keAwalKoreksi,
      }).map((r) => ({ ...r, catatan: catatanKoreksi.trim() }));
      setJadwalKoreksi(rows);
    } catch (e) {
      setKoreksiErr(pesanError(e));
    }
  }

  function tutupKoreksiJadwal(): void {
    if (koreksiBusy) return;
    setTargetKoreksiJadwal(null);
    setPerluKonfirmasiPeriodeKoreksi(false);
    setKonfirmasiPeriodeTertutupKoreksi(false);
    setAlasanPeriodeTertutupKoreksi('');
    setKoreksiErr(null);
  }

  async function simpanKoreksiJadwal(): Promise<void> {
    if (!targetKoreksiJadwal || koreksiBusyRef.current) return;
    const id = targetKoreksiJadwal.id;
    const alasan = alasanKoreksi.trim();
    setKoreksiErr(null);
    if (!bolehKoreksiJadwalSisa(targetKoreksiJadwal, pembayaran[id])) {
      setKoreksiErr(
        'Jadwal sisa pinjaman ini tidak dapat dikoreksi. Muat ulang detail ' +
          'pinjaman lalu periksa baris terkunci dan sisa pokok.',
      );
      return;
    }
    if (alasan.length < 5) {
      setKoreksiErr('Alasan koreksi wajib diisi minimal 5 karakter.');
      return;
    }
    const alasanPeriode = alasanPeriodeTertutupKoreksi.trim();
    if (konfirmasiPeriodeTertutupKoreksi && alasanPeriode.length < 5) {
      setKoreksiErr(
        'Alasan koreksi periode tertutup wajib diisi minimal 5 karakter.',
      );
      return;
    }
    const salah = validasiJadwalKoreksi({
      jadwal: jadwalKoreksi,
      sisa: hitungKoreksi.sisa,
      keAwal: keAwalKoreksi,
      tanggalMinimal: tanggalMinKoreksi,
    });
    if (salah) {
      setKoreksiErr(salah);
      return;
    }

    koreksiBusyRef.current = true;
    setKoreksiBusy(true);
    const jumlahBaris = jumlahBarisKoreksi(
      hitungKoreksi.terkunci,
      jadwalKoreksi,
    );
    try {
      const r = await api.pinjamanKoreksiJadwal({
        id,
        alasan,
        ...(konfirmasiPeriodeTertutupKoreksi
          ? {
              konfirmasiPeriodeTertutup: true,
              alasanPeriodeTertutup: alasanPeriode,
            }
          : {}),
        jadwal: jadwalKoreksi.map((row) => ({
          ke: row.ke,
          jatuh_tempo: row.jatuh_tempo,
          pokok: row.pokok,
          bunga: row.bunga,
          catatan: row.catatan.trim(),
        })),
      });
      setTargetKoreksiJadwal(null);
      setJadwalKoreksi([]);
      setAlasanKoreksi('');
      setPerluKonfirmasiPeriodeKoreksi(false);
      setKonfirmasiPeriodeTertutupKoreksi(false);
      setAlasanPeriodeTertutupKoreksi('');
      setKoreksiErr(null);
      setInfo(
        `Jadwal sisa ${r.pinjaman.kreditur} dikoreksi menjadi ${jumlahBaris} baris. ` +
          'Hanya rencana yang berubah: jurnal, pembayaran, dan sisa pokok tetap.',
      );
      await refresh();
      try {
        await muatDetail(id);
      } catch {
        /* daftar sudah diperbarui; detail dimuat lagi saat dibuka */
      }
    } catch (e) {
      const pesan = pesanError(e);
      if (pesan.toLowerCase().includes('periode tertutup'))
        setPerluKonfirmasiPeriodeKoreksi(true);
      setKoreksiErr(pesan);
    } finally {
      koreksiBusyRef.current = false;
      setKoreksiBusy(false);
    }
  }

  // T-PJ11 — koreksi header pinjaman BERJALAN setelah pembayaran.
  function bukaKoreksiHeader(p: Pinjaman): void {
    if (!bolehKoreksiHeaderPinjaman(p, pembayaran[p.id])) return;
    const { terkunci } = hitungSisaKoreksi(p, pembayaran[p.id]);
    const idTerkunci = new Set(terkunci.map((a) => a.id));
    const barisLama = (p.angsuran ?? [])
      .filter((a) => !idTerkunci.has(a.id))
      .map((a) => ({
        ke: a.ke,
        jatuh_tempo: a.jatuh_tempo,
        pokok: a.pokok,
        bunga: a.bunga,
        catatan: a.catatan,
      }));
    setTargetKoreksiHeader(p);
    setInfoKoreksiHeader(null);
    setSisaPokokHeader(p.sisa_pokok_awal);
    setKrediturHeader(p.kreditur);
    setCatatanHeader(p.catatan);
    setAkunBungaHeader(
      p.akun_bunga === AKUN_DENDA_PINJAMAN_UI ? '' : p.akun_bunga,
    );
    setAlasanHeader('');
    setJadwalHeader(barisLama);
    setTenorHeader(String(barisLama.length || 1));
    setMulaiHeader(
      barisLama[0]?.jatuh_tempo || tambahBulanUtc(tanggalLokal(), 1),
    );
    setBungaHeader(barisLama[0]?.bunga ?? 0);
    setCatatanBarisHeader('');
    setPerluKonfirmasiPeriodeHeader(false);
    setKonfirmasiPeriodeTertutupHeader(false);
    setAlasanPeriodeTertutupHeader('');
    setKonfirmasiUbahHeader(false);
    setKoreksiHeaderErr(null);
    infoKoreksiHeaderRef.current = p.id;
    setInfoKoreksiHeaderBusy(true);
    void (async () => {
      try {
        const info = await api.pinjamanInfoKoreksiHeader(p.id);
        if (infoKoreksiHeaderRef.current === p.id)
          setInfoKoreksiHeader(info);
      } catch (e) {
        if (infoKoreksiHeaderRef.current === p.id)
          setKoreksiHeaderErr(
            `Gagal memuat angka header/2050: ${pesanError(e)}`,
          );
      } finally {
        if (infoKoreksiHeaderRef.current === p.id)
          setInfoKoreksiHeaderBusy(false);
      }
    })();
  }

  function tutupKoreksiHeader(): void {
    if (koreksiHeaderBusy) return;
    infoKoreksiHeaderRef.current = null;
    setTargetKoreksiHeader(null);
    setInfoKoreksiHeader(null);
    setInfoKoreksiHeaderBusy(false);
    setKonfirmasiUbahHeader(false);
    setPerluKonfirmasiPeriodeHeader(false);
    setKonfirmasiPeriodeTertutupHeader(false);
    setAlasanPeriodeTertutupHeader('');
    setKoreksiHeaderErr(null);
  }

  function ubahJadwalHeader(i: number, patch: Partial<BarisJadwal>): void {
    setJadwalHeader((rows) =>
      rows.map((r, j) => (j === i ? { ...r, ...patch } : r)),
    );
    setKoreksiHeaderErr(null);
  }

  function tambahJadwalHeader(): void {
    setJadwalHeader((rows) => {
      const ke =
        rows.reduce((maks, r) => Math.max(maks, r.ke), keAwalHeader) + 1;
      const tanggal =
        rows[rows.length - 1]?.jatuh_tempo ||
        mulaiHeader ||
        tambahBulanUtc(tanggalLokal(), 1);
      return [...rows, barisBaru(ke, tanggal)];
    });
    setKoreksiHeaderErr(null);
  }

  function hapusJadwalHeader(i: number): void {
    setJadwalHeader((rows) => rows.filter((_, j) => j !== i));
    setKoreksiHeaderErr(null);
  }

  function terapkanJadwalHeaderOtomatis(): void {
    setKoreksiHeaderErr(null);
    if (!targetKoreksiHeader || !infoKoreksiHeader) return;
    try {
      const rows = buatJadwalKoreksiOtomatis({
        sisa: sisaPenggantiHeader,
        tenor: Number(tenorHeader),
        jatuhTempoPertama: mulaiHeader,
        bunga: bungaHeader,
        keAwal: keAwalHeader,
      }).map((r) => ({ ...r, catatan: catatanBarisHeader.trim() }));
      setJadwalHeader(rows);
    } catch (e) {
      setKoreksiHeaderErr(pesanError(e));
    }
  }

  async function simpanKoreksiHeader(): Promise<void> {
    if (!targetKoreksiHeader || koreksiHeaderBusyRef.current) return;
    const id = targetKoreksiHeader.id;
    const info = infoKoreksiHeader;
    const alasan = alasanHeader.trim();
    setKoreksiHeaderErr(null);
    if (!bolehKoreksiHeaderPinjaman(targetKoreksiHeader, pembayaran[id])) {
      setKoreksiHeaderErr(
        'Header pinjaman ini tidak dapat dikoreksi. Muat ulang detail lalu ' +
          'periksa status pembayaran dan jurnal pencairan.',
      );
      return;
    }
    if (!info) {
      setKoreksiHeaderErr(
        'Angka header/2050 belum termuat. Tutup modal lalu buka ulang.',
      );
      return;
    }
    if (alasan.length < 5) {
      setKoreksiHeaderErr('Alasan koreksi wajib diisi minimal 5 karakter.');
      return;
    }
    if (!Number.isSafeInteger(sisaPokokHeader) || sisaPokokHeader <= 0) {
      setKoreksiHeaderErr(
        'Sisa pokok baru wajib bilangan bulat lebih dari 0.',
      );
      return;
    }
    if (sisaPokokHeader > info.pokok_awal) {
      setKoreksiHeaderErr(
        `Sisa pokok baru tidak boleh melebihi pokok awal (${formatRp(info.pokok_awal)}).`,
      );
      return;
    }
    if (!krediturHeader.trim()) {
      setKoreksiHeaderErr('Nama kreditur tidak boleh kosong.');
      return;
    }
    const akunBungaDipilih = akunBungaHeader.trim();
    if (!akunBungaDipilih) {
      setKoreksiHeaderErr(
        'Akun bunga pinjaman wajib dipilih. Data lama dengan 5050 harus ' +
          'diganti ke akun BEBAN lain, mis. 5063 BEBAN BUNGA PINJAMAN.',
      );
      return;
    }
    if (akunBungaDipilih === AKUN_DENDA_PINJAMAN_UI) {
      setKoreksiHeaderErr(
        'Akun 5050 BIAYA LAIN-LAIN dipakai untuk denda dan tidak dapat ' +
          'dipilih sebagai akun bunga. Pilih 5063 BEBAN BUNGA PINJAMAN atau ' +
          'akun BEBAN lain yang aktif.',
      );
      return;
    }
    const outstandingBaru =
      sisaPokokHeader - info.total_pokok_dibayar_aktif;
    if (outstandingBaru < 0) {
      setKoreksiHeaderErr(
        'Sisa pokok baru lebih kecil dari total pokok pembayaran aktif; ' +
          'outstanding tidak boleh negatif.',
      );
      return;
    }
    const alasanPeriode = alasanPeriodeTertutupHeader.trim();
    if (konfirmasiPeriodeTertutupHeader && alasanPeriode.length < 5) {
      setKoreksiHeaderErr(
        'Alasan koreksi periode tertutup wajib diisi minimal 5 karakter.',
      );
      return;
    }
    if (perluKonfirmasiUbahHeader && !konfirmasiUbahHeader) {
      setKoreksiHeaderErr(
        'Centang konfirmasi ubah header: pinjaman sudah memiliki pembayaran ' +
          'dan/atau baris pengganti hanya berupa bunga.',
      );
      return;
    }
    if (perluJadwalHeader) {
      const salah = validasiJadwalKoreksi({
        jadwal: jadwalHeader,
        sisa: sisaPenggantiHeader,
        keAwal: keAwalHeader,
        tanggalMinimal: tanggalMinimalKoreksi(
          targetKoreksiHeader,
          pembayaran[id],
        ),
      });
      if (salah) {
        setKoreksiHeaderErr(salah);
        return;
      }
    }

    koreksiHeaderBusyRef.current = true;
    setKoreksiHeaderBusy(true);
    try {
      const r = await api.pinjamanKoreksiHeader({
        id,
        alasan,
        sisaPokokBaru: sisaPokokHeader,
        ...(krediturHeader.trim() !== info.kreditur
          ? { kreditur: krediturHeader.trim() }
          : {}),
        ...(catatanHeader.trim() !== info.catatan
          ? { catatan: catatanHeader.trim() }
          : {}),
        ...(akunBungaDipilih !== info.akun_bunga
          ? { akunBunga: akunBungaDipilih }
          : {}),
        ...(perluJadwalHeader
          ? {
              jadwal: jadwalHeader.map((row) => ({
                ke: row.ke,
                jatuh_tempo: row.jatuh_tempo,
                pokok: row.pokok,
                bunga: row.bunga,
                catatan: row.catatan.trim(),
              })),
            }
          : {}),
        ...(konfirmasiPeriodeTertutupHeader
          ? {
              konfirmasiPeriodeTertutup: true,
              alasanPeriodeTertutup: alasanPeriode,
            }
          : {}),
        ...(konfirmasiUbahHeader
          ? { konfirmasiUbahHeader: true }
          : {}),
      });
      infoKoreksiHeaderRef.current = null;
      setTargetKoreksiHeader(null);
      setInfoKoreksiHeader(null);
      setInfoKoreksiHeaderBusy(false);
      setAlasanHeader('');
      setKonfirmasiUbahHeader(false);
      setPerluKonfirmasiPeriodeHeader(false);
      setKonfirmasiPeriodeTertutupHeader(false);
      setAlasanPeriodeTertutupHeader('');
      setKoreksiHeaderErr(null);
      const pesan2050 = r.perluKoreksi2050
        ? ' GL 2050 belum cocok dengan total outstanding pinjaman; selesaikan ' +
          'lewat Wizard Koreksi Saldo Awal (jangan mengedit jurnal).'
        : ' GL 2050 dan total outstanding pinjaman sudah sejalan.';
      setInfo(
        `Header ${r.pinjaman.kreditur} dikoreksi: sisa pokok awal ` +
          `${formatRp(r.pinjaman.sisa_pokok_awal)}, outstanding ` +
          `${formatRp(r.pinjaman.outstanding ?? 0)}.` +
          pesan2050,
      );
      await refresh();
      try {
        await muatDetail(id);
      } catch {
        /* daftar sudah diperbarui; detail dimuat lagi saat dibuka */
      }
    } catch (e) {
      const pesan = pesanError(e);
      if (pesan.toLowerCase().includes('periode tertutup'))
        setPerluKonfirmasiPeriodeHeader(true);
      setKoreksiHeaderErr(pesan);
    } finally {
      koreksiHeaderBusyRef.current = false;
      setKoreksiHeaderBusy(false);
    }
  }

  function toggleMutasiBulan(bulan: string): void {
    setMutasiBuka((prev) => ({ ...prev, [bulan]: !prev[bulan] }));
  }

  function pilihKartuHutang(id: string): void {
    setMutasiPinjamanId(id);
    setMutasiBuka({});
    // UI-A07: kartu mutasi berada jauh di bawah daftar pinjaman; tanpa gulir,
    // klik tombol "Kartu utang" terasa tidak bereaksi. Tunggu commit render
    // dulu (requestAnimationFrame, pola pilihJenis di TransaksiTab) agar
    // posisi kartu sudah terukur, lalu gulir ke sana dengan menghormati
    // preferensi reduced-motion.
    if (typeof document === 'undefined') return;
    window.requestAnimationFrame(() => {
      const target = document.getElementById('kartu-hutang');
      if (!target) return;
      const halus = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: halus ? 'smooth' : 'auto', block: 'start' });
    });
  }

  function tandaiBayarTersentuh(): void {
    setBayarTersentuh(true);
  }

  function batalPeringatan(): void {
    setPesanKonfirmasi(null);
    setErrorKonfirmasi(null);
  }

  function batalKonfirmasiJadwalOtomatis(): void {
    setKonfirmasiJadwalOtomatis(false);
  }

  function batalKonfirmasiJadwalBesar(): void {
    setKonfirmasiJadwalBesar(false);
  }

  function batalBayarTunda(): void {
    setBayarTunda(null);
  }

  function konfirmasiBayarTunda(): void {
    const tunda = bayarTunda;
    setBayarTunda(null);
    if (!tunda) return;
    isiFormBayar(tunda.pinjaman, tunda.angsuran);
  }

  /** UI-PJ03: tutup modal bayar; isian yang sudah diubah minta konfirmasi. */
  function tutupBayarMinta(): void {
    if (bayarBusy) return;
    if (bayarTersentuh) {
      setTutupBayarTunda(true);
      return;
    }
    batalBayar();
  }

  function batalTutupBayar(): void {
    setTutupBayarTunda(false);
  }

  function konfirmasiTutupBayar(): void {
    setTutupBayarTunda(false);
    batalBayar();
  }

  function tutupPembatalan(): void {
    setTargetPembatalan(null);
    setBatalErr(null);
    setBatalPerluKonfirmasi(false);
  }

  function simpanPembatalanDariModal(): void {
    void simpanPembatalan(batalPerluKonfirmasi);
  }

  function tutupHapusBerjalan(): void {
    if (hapusBerjalanBusy) return;
    hapusBerjalanInfoRef.current = null;
    setTargetHapusBerjalan(null);
    setInfoHapusBerjalan(null);
    setInfoHapusBerjalanBusy(false);
    setKonfirmasiSaldoAwalHapus(false);
    setPerluKonfirmasiPeriodeHapus(false);
    setKonfirmasiPeriodeTertutupHapus(false);
    setAlasanPeriodeTertutupHapus('');
    setHapusBerjalanErr(null);
  }

  function batalSaldoAwal(): void {
    setSaldoAwalOpen(false);
  }

  function mulaiTanpaSaldoAwal(): void {
    setSaldoAwalOpen(false);
    mulaiTanpaSaldoAwalRef.current = true;
    void simpan();
  }

  function saldoAwalTersimpan(pesan: string): void {
    setSaldoAwalOpen(false);
    setInfo(pesan);
    // Form masih utuh; ulangi simpan agar operator tidak perlu klik dua kali.
    void simpan();
  }

  return {
    // state & turunan
    coa,
    list,
    memuatDaftar,
    errDaftar,
    err,
    info,
    busy,
    mode,
    tanggal,
    kreditur,
    pokok,
    sisaPokok,
    akunKas,
    akunBunga,
    tenor,
    catatan,
    noBukti,
    jadwal,
    bungaRencana,
    konfirmasiJadwalOtomatis,
    konfirmasiJadwalBesar,
    wizardBuka,
    langkahWizard,
    konfirmasiBuangIsian,
    infoJadwal,
    pesanKonfirmasi,
    errorKonfirmasi,
    perluKonfirmasiPeriode,
    konfirmasiPeriodeTertutup,
    alasanPeriodeTertutup,
    detailId,
    detail,
    pembayaran,
    detailBusy,
    errDetail,
    infoBayar,
    infoBatal,
    bayar,
    bayarAlasan,
    bayarPerluKonfirmasi,
    bayarErr,
    bayarBusy,
    bayarTunda,
    tutupBayarTunda,
    saldoAwalOpen,
    targetPembatalan,
    alasanPembatalan,
    batalPerluKonfirmasi,
    batalErr,
    batalBusy,
    targetHapusBerjalan,
    alasanHapusBerjalan,
    infoHapusBerjalan,
    infoHapusBerjalanBusy,
    konfirmasiSaldoAwalHapus,
    perluKonfirmasiSaldoAwalHapus,
    perluKonfirmasiPeriodeHapus,
    konfirmasiPeriodeTertutupHapus,
    alasanPeriodeTertutupHapus,
    hapusBerjalanErr,
    hapusBerjalanBusy,
    targetKoreksiJadwal,
    jadwalKoreksi,
    tenorKoreksi,
    mulaiKoreksi,
    bungaKoreksi,
    catatanKoreksi,
    alasanKoreksi,
    perluKonfirmasiPeriodeKoreksi,
    konfirmasiPeriodeTertutupKoreksi,
    alasanPeriodeTertutupKoreksi,
    koreksiErr,
    koreksiBusy,
    sisaKoreksi: hitungKoreksi.sisa,
    terkunciKoreksi: hitungKoreksi.terkunci,
    keAwalKoreksi,
    tanggalMinKoreksi,
    targetKoreksiHeader,
    infoKoreksiHeader,
    infoKoreksiHeaderBusy,
    sisaPokokHeader,
    krediturHeader,
    catatanHeader,
    akunBungaHeader,
    alasanHeader,
    jadwalHeader,
    tenorHeader,
    mulaiHeader,
    bungaHeader,
    catatanBarisHeader,
    perluKonfirmasiPeriodeHeader,
    konfirmasiPeriodeTertutupHeader,
    alasanPeriodeTertutupHeader,
    perluKonfirmasiUbahHeader,
    konfirmasiUbahHeader,
    koreksiHeaderErr,
    koreksiHeaderBusy,
    keAwalHeader,
    sisaPenggantiHeader,
    perluJadwalHeader,
    mutasiPinjamanId,
    mutasiTahun,
    mutasiBulan,
    mutasiBuka,
    rekonsiliasi,
    rekonsiliasiBusy,
    rekonsiliasiErr,
    rekonsiliasiBuka,
    rekonsiliasiCacheValid,
    kasList,
    bungaList,
    labelAkun,
    targetPokok,
    totalPokokJadwal,
    cocokPokok,
    alasanSimpanPinjaman,
    batasMutasi,
    jumlahSelisihRekonsiliasi,
    daftarSiap,
    sibukAksiDaftar,
    // setter
    setTanggal,
    setKreditur,
    setPokok,
    setSisaPokok,
    setAkunKas,
    setAkunBunga,
    setTenor,
    setCatatan,
    setNoBukti,
    setBungaRencana,
    setBayarAlasan,
    setBayarPerluKonfirmasi,
    setBayarErr,
    setInfo,
    setInfoBayar,
    setInfoJadwal,
    setInfoBatal,
    setMutasiTahun,
    setMutasiBulan,
    setAlasanPembatalan,
    setAlasanHapusBerjalan,
    setKonfirmasiSaldoAwalHapus,
    setKonfirmasiPeriodeTertutup,
    setAlasanPeriodeTertutup,
    setKonfirmasiPeriodeTertutupHapus,
    setAlasanPeriodeTertutupHapus,
    setTenorKoreksi,
    setMulaiKoreksi,
    setBungaKoreksi,
    setCatatanKoreksi,
    setAlasanKoreksi,
    setKonfirmasiPeriodeTertutupKoreksi,
    setAlasanPeriodeTertutupKoreksi,
    setSisaPokokHeader,
    setKrediturHeader,
    setCatatanHeader,
    setAkunBungaHeader,
    setAlasanHeader,
    setTenorHeader,
    setMulaiHeader,
    setBungaHeader,
    setCatatanBarisHeader,
    setKonfirmasiPeriodeTertutupHeader,
    setAlasanPeriodeTertutupHeader,
    setKonfirmasiUbahHeader,
    // aksi
    bukaWizard,
    tutupWizardMinta,
    batalTutupWizard,
    konfirmasiTutupWizard,
    lanjutWizard,
    kembaliWizard,
    ubahMode,
    ubahJadwal,
    tambahJadwal,
    hapusJadwal,
    terapkanJadwalOtomatis,
    mintaIsiJadwalOtomatis,
    lanjutSetelahKonfirmasiJadwalBesar,
    simpan,
    bukaDetail,
    tutupDetail,
    mulaiBayar,
    ubahBayar,
    batalBayar,
    simpanBayar,
    bukaPembatalan,
    simpanPembatalan,
    bukaHapusBerjalan,
    simpanHapusBerjalan,
    bukaKoreksiJadwal,
    ubahJadwalKoreksi,
    tambahJadwalKoreksi,
    hapusJadwalKoreksi,
    terapkanKoreksiOtomatis,
    tutupKoreksiJadwal,
    simpanKoreksiJadwal,
    bukaKoreksiHeader,
    tutupKoreksiHeader,
    ubahJadwalHeader,
    tambahJadwalHeader,
    hapusJadwalHeader,
    terapkanJadwalHeaderOtomatis,
    simpanKoreksiHeader,
    toggleMutasiBulan,
    pilihKartuHutang,
    bukaRekonsiliasi,
    tutupRekonsiliasi,
    tandaiBayarTersentuh,
    batalPeringatan,
    batalKonfirmasiJadwalOtomatis,
    batalKonfirmasiJadwalBesar,
    batalBayarTunda,
    konfirmasiBayarTunda,
    tutupBayarMinta,
    batalTutupBayar,
    konfirmasiTutupBayar,
    tutupPembatalan,
    simpanPembatalanDariModal,
    tutupHapusBerjalan,
    batalSaldoAwal,
    mulaiTanpaSaldoAwal,
    saldoAwalTersimpan,
  };
}

export type PinjamanTabModel = ReturnType<typeof usePinjamanTab>;
