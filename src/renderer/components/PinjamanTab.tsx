import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { SaldoAwalGuard } from './SaldoAwalGuard.js';
import {
  ALASAN_SIBUK,
  Badge,
  Button,
  KonfirmasiModal,
  PeringatanModal,
  SubTabs,
  idPanelSubTab,
  idTabSubTab,
  type SubTabItem,
} from './ui.js';
import { DaftarPinjaman } from './pinjaman/DaftarPinjaman.js';
import { DetailPinjaman } from './pinjaman/DetailPinjaman.js';
import {
  filterDaftarPinjaman,
  type FilterStatusPinjaman,
} from './pinjaman/bantuan.js';
import { RekonsiliasiModal } from './pinjaman/RekonsiliasiModal.js';
import { LaporanPinjaman } from './pinjaman/LaporanPinjaman.js';
import { RingkasanPinjaman } from './pinjaman/RingkasanPinjaman.js';
import { ModalPembatalan } from './pinjaman/ModalPembatalan.js';
import { ModalHapusBerjalan } from './pinjaman/ModalHapusBerjalan.js';
import { ModalKoreksiJadwal } from './pinjaman/ModalKoreksiJadwal.js';
import { ModalKoreksiHeader } from './pinjaman/ModalKoreksiHeader.js';
import { WizardPinjaman } from './pinjaman/WizardPinjaman.js';
import { BayarAngsuranModal } from './pinjaman/BayarAngsuranModal.js';
import { usePinjamanTab } from './pinjaman/usePinjamanTab.js';
import { Toast } from './Toast.js';

export { bolehIsiJadwalOtomatis, KontrolJadwalOtomatis } from './pinjaman/jadwal.js';

type SubTabPinjaman = 'ringkasan' | 'daftar' | 'laporan';

const SUB_TAB_PINJAMAN: readonly SubTabItem<SubTabPinjaman>[] = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'daftar', label: 'Daftar' },
  { id: 'laporan', label: 'Laporan' },
];

export function PinjamanTab() {
  const p = usePinjamanTab();
  const tenor = p.tenor;
  // UI-PJ06: Ringkasan menjadi sub-tab default karena menjawab “apa yang perlu
  // dibayar bulan ini” sebelum operator memindai daftar.
  const [subTab, setSubTab] = useState<SubTabPinjaman>('ringkasan');
  const idSubTab = useId();

  // UI-PJ07 — filter daftar hidup di shell agar tidak hilang saat detail
  // menggantikan daftar. Posisi gulir area utama juga diingat saat membuka
  // detail dan dipulihkan saat kembali.
  const [filterStatus, setFilterStatus] = useState<FilterStatusPinjaman>('aktif');
  const [cariKreditur, setCariKreditur] = useState('');
  const scrollDaftarRef = useRef(0);
  const tampilDaftar = useMemo(
    () => filterDaftarPinjaman(p.list, filterStatus, cariKreditur),
    [p.list, filterStatus, cariKreditur],
  );

  /**
   * Ganti sub-tab dan kembalikan area gulir utama (`<main>` di App) ke atas.
   * Reset hanya terjadi saat tab benar-benar berganti, bukan saat modal atau
   * detail dibuka/ditutup.
   */
  function pilihSubTab(id: SubTabPinjaman): void {
    if (id === subTab) return;
    setSubTab(id);
    if (typeof document === 'undefined') return;
    const main = document.getElementById('main-content');
    if (main) main.scrollTop = 0;
  }

  /** "Kartu utang" dari daftar: pindah ke Laporan lalu sorot pinjaman itu. */
  function bukaKartuHutang(id: string): void {
    pilihSubTab('laporan');
    p.pilihKartuHutang(id);
  }

  function simpanPosisiGulirDaftar(): void {
    if (typeof document === 'undefined') return;
    scrollDaftarRef.current =
      document.getElementById('main-content')?.scrollTop ?? 0;
  }

  /** UI-PJ07 — buka detail sambil mengingat posisi gulir daftar. */
  function bukaDetail(id: string): void {
    simpanPosisiGulirDaftar();
    void p.bukaDetail(id);
  }

  /** UI-PJ07 — kembali ke daftar; filter tetap dan gulir dipulihkan. */
  function tutupDetail(): void {
    p.tutupDetail();
    if (typeof window === 'undefined') return;
    // Dua frame: tunggu daftar kembali ter-commit dan ter-layout sebelum
    // memulihkan posisi gulir area utama.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const main = document.getElementById('main-content');
        if (main) main.scrollTop = scrollDaftarRef.current;
      });
    });
  }

  /**
   * UI-PJ07: Detail dari Ringkasan berpindah ke sub-tab Daftar lalu membuka
   * halaman drill-down pinjaman tersebut.
   */
  function bukaDetailDariRingkasan(id: string): void {
    if (subTab !== 'daftar') pilihSubTab('daftar');
    bukaDetail(id);
  }

  // UI-PJ02/07: wizard menyimpan pinjaman baru lalu membuka detailnya; shell
  // memastikan sub-tab Daftar aktif tanpa mereset posisi gulir. Efek hanya
  // bereaksi saat detail BARU terbuka, bukan saat operator pindah sub-tab
  // dari halaman detail (mis. ke Laporan lewat tautan kartu utang).
  const detailSebelumnyaRef = useRef('');
  useEffect(() => {
    const detailBaru =
      p.detailId !== '' && p.detailId !== detailSebelumnyaRef.current;
    detailSebelumnyaRef.current = p.detailId;
    if (detailBaru && subTab !== 'daftar') setSubTab('daftar');
  }, [p.detailId, subTab]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Pinjaman LPD</h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            Catat pinjaman dari LPD, pantau sisa pokok, dan bayar angsuran.
            Pencairan baru membuat jurnal otomatis; pinjaman yang sudah berjalan
            memakai Saldo Awal 2050.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            disabled={p.busy}
            title={p.busy ? ALASAN_SIBUK : undefined}
            onClick={p.bukaRekonsiliasi}
          >
            <span className="inline-flex items-center gap-2">
              Periksa rekonsiliasi
              {/* UI-PJ04: badge hanya dari cache yang masih sah; angka lama
                  tidak ditampilkan setelah daftar pinjaman berubah. */}
              {p.rekonsiliasiCacheValid && p.jumlahSelisihRekonsiliasi > 0 && (
                <Badge tone="amber">
                  {p.jumlahSelisihRekonsiliasi} selisih
                </Badge>
              )}
            </span>
          </Button>
          <Button
            disabled={p.busy}
            title={p.busy ? ALASAN_SIBUK : undefined}
            onClick={p.bukaWizard}
          >
            Catat Pinjaman Baru
          </Button>
        </div>
      </header>

      <SubTabs
        idDasar={idSubTab}
        label="Bagian Pinjaman LPD"
        items={SUB_TAB_PINJAMAN}
        aktif={subTab}
        onPilih={pilihSubTab}
      />

      {p.info && (
        <Toast
          pesan={p.info}
          onTutup={() => p.setInfo(null)}
          testId="info-pinjaman"
          durasiMs={15_000}
        />
      )}

      {/* UI-PJ06: hasil bayar terlihat di sub-tab mana pun (termasuk Ringkasan),
          bukan hanya di dalam detail Daftar. */}
      {p.infoBayar && (
        <Toast
          pesan={p.infoBayar}
          onTutup={() => p.setInfoBayar(null)}
          testId="info-bayar-pinjaman"
          durasiMs={15_000}
        />
      )}

      <WizardPinjaman p={p} />

      {p.bayar && (
        <BayarAngsuranModal
          bayar={p.bayar}
          alasan={p.bayarAlasan}
          perluKonfirmasi={p.bayarPerluKonfirmasi}
          err={p.bayarErr}
          busy={p.bayarBusy}
          kasList={p.kasList}
          onUbah={p.ubahBayar}
          onAlasan={p.setBayarAlasan}
          onAlasanSentuh={p.tandaiBayarTersentuh}
          onPerluKonfirmasi={p.setBayarPerluKonfirmasi}
          onErr={p.setBayarErr}
          onSimpan={p.simpanBayar}
          onTutup={p.tutupBayarMinta}
        />
      )}

      <div
        role="tabpanel"
        id={idPanelSubTab(idSubTab, 'ringkasan')}
        aria-labelledby={idTabSubTab(idSubTab, 'ringkasan')}
        hidden={subTab !== 'ringkasan'}
      >
        <RingkasanPinjaman
          list={p.list}
          memuatDaftar={p.memuatDaftar}
          errDaftar={p.errDaftar}
          daftarSiap={p.daftarSiap}
          sibukAksi={p.sibukAksiDaftar}
          onCatatBaru={p.bukaWizard}
          onBukaRekonsiliasi={p.bukaRekonsiliasi}
          onMulaiBayar={p.mulaiBayar}
          onBukaDetail={(pinjaman) => bukaDetailDariRingkasan(pinjaman.id)}
        />
      </div>

      <div
        role="tabpanel"
        id={idPanelSubTab(idSubTab, 'daftar')}
        aria-labelledby={idTabSubTab(idSubTab, 'daftar')}
        hidden={subTab !== 'daftar'}
      >
        {p.detailId ? (
          <DetailPinjaman
            pinjaman={
              p.detail[p.detailId] ??
              p.list.find((pinjaman) => pinjaman.id === p.detailId)
            }
            pembayaran={p.pembayaran[p.detailId]}
            memuatDetail={p.detailBusy === p.detailId}
            errDetail={p.errDetail}
            infoBatal={p.infoBatal}
            onTutupInfoBatal={() => p.setInfoBatal(null)}
            bayar={p.bayar}
            bayarBusy={p.bayarBusy}
            batalBusy={p.batalBusy}
            hapusBerjalanBusy={p.hapusBerjalanBusy}
            koreksiBusy={p.koreksiBusy}
            koreksiHeaderBusy={p.koreksiHeaderBusy}
            onTutup={tutupDetail}
            onMulaiBayar={p.mulaiBayar}
            onBukaPembatalan={p.bukaPembatalan}
            onBukaHapusBerjalan={p.bukaHapusBerjalan}
            onBukaKoreksiJadwal={p.bukaKoreksiJadwal}
            onBukaKoreksiHeader={p.bukaKoreksiHeader}
            onLihatKartuUtang={bukaKartuHutang}
          />
        ) : (
          <DaftarPinjaman
            list={p.list}
            tampil={tampilDaftar}
            memuatDaftar={p.memuatDaftar}
            errDaftar={p.errDaftar}
            daftarSiap={p.daftarSiap}
            filterStatus={filterStatus}
            cari={cariKreditur}
            sibukAksiDaftar={p.sibukAksiDaftar}
            mutasiPinjamanId={p.mutasiPinjamanId}
            labelAkun={p.labelAkun}
            onBukaDetail={bukaDetail}
            onUbahFilter={setFilterStatus}
            onUbahCari={setCariKreditur}
            onPilihKartuHutang={bukaKartuHutang}
            onCatatBaru={p.bukaWizard}
          />
        )}
      </div>

      <div
        role="tabpanel"
        id={idPanelSubTab(idSubTab, 'laporan')}
        aria-labelledby={idTabSubTab(idSubTab, 'laporan')}
        hidden={subTab !== 'laporan'}
      >
        {/* Hanya dipasang saat tab Laporan aktif agar efek `pinjamanMutasi`
            tidak berjalan di tab Daftar. */}
        {subTab === 'laporan' && (
          <LaporanPinjaman
            list={p.list}
            mutasiPinjamanId={p.mutasiPinjamanId}
            mutasiTahun={p.mutasiTahun}
            mutasiBulan={p.mutasiBulan}
            mutasiBuka={p.mutasiBuka}
            batasMutasi={p.batasMutasi}
            onPilihKartuHutang={p.pilihKartuHutang}
            onUbahTahun={p.setMutasiTahun}
            onUbahBulan={p.setMutasiBulan}
            onToggleBulan={p.toggleMutasiBulan}
          />
        )}
      </div>

      {p.rekonsiliasiBuka && (
        <RekonsiliasiModal
          list={p.list}
          rekonsiliasi={p.rekonsiliasi}
          rekonsiliasiBusy={p.rekonsiliasiBusy}
          rekonsiliasiErr={p.rekonsiliasiErr}
          memuatDaftar={p.memuatDaftar}
          jumlahSelisihRekonsiliasi={p.jumlahSelisihRekonsiliasi}
          onTutup={p.tutupRekonsiliasi}
        />
      )}

      {p.konfirmasiBuangIsian && (
        <KonfirmasiModal
          judul="Buang isian pinjaman?"
          deskripsi="Isian pinjaman dan jadwal angsuran yang belum disimpan akan hilang."
          labelYa="Ya, buang isian"
          labelBatal="Lanjut mengisi"
          sibuk={p.busy}
          onBatal={p.batalTutupWizard}
          onKonfirmasi={p.konfirmasiTutupWizard}
        />
      )}

      {p.pesanKonfirmasi && (
        <PeringatanModal
          pesan={p.pesanKonfirmasi}
          pesanError={p.errorKonfirmasi}
          sibuk={p.busy}
          onCancel={p.batalPeringatan}
          onSubmit={p.simpan}
        />
      )}

      {p.konfirmasiJadwalOtomatis && (
        <KonfirmasiModal
          judul="Ganti jadwal angsuran yang sudah ada?"
          deskripsi={
            <>
              Jadwal yang sekarang berisi {p.jadwal.length} baris akan diganti
              dengan <b>{Number(tenor)} baris</b> baru dari tenor. Perubahan
              manual yang belum disimpan akan hilang.
            </>
          }
          labelYa="Ya, isi ulang jadwal"
          labelBatal="Batal"
          variant="danger"
          sibuk={p.busy}
          onBatal={p.batalKonfirmasiJadwalOtomatis}
          onKonfirmasi={p.terapkanJadwalOtomatis}
        />
      )}

      {p.konfirmasiJadwalBesar && (
        <KonfirmasiModal
          judul={`Buat ${Number(tenor)} baris jadwal?`}
          deskripsi={`Jadwal angsuran akan dibuat sebanyak ${Number(tenor)} baris. Periksa kembali sebelum melanjutkan.`}
          labelYa="Ya, buat jadwal"
          labelBatal="Batal"
          variant="primary"
          sibuk={p.busy}
          onBatal={p.batalKonfirmasiJadwalBesar}
          onKonfirmasi={p.lanjutSetelahKonfirmasiJadwalBesar}
        />
      )}

      {p.bayarTunda && (
        <KonfirmasiModal
          judul="Ganti target bayar angsuran?"
          deskripsi={`Form bayar angsuran yang sedang diisi akan ditimpa dengan target baru: angsuran ke-${p.bayarTunda.angsuran.ke} ${p.bayarTunda.pinjaman.kreditur}. Isian yang belum disimpan akan hilang.`}
          labelYa="Ya, ganti target"
          sibuk={p.bayarBusy}
          onBatal={p.batalBayarTunda}
          onKonfirmasi={p.konfirmasiBayarTunda}
        />
      )}
      {p.tutupBayarTunda && (
        <KonfirmasiModal
          judul="Tutup form pembayaran?"
          deskripsi="Isian pembayaran angsuran yang belum disimpan akan hilang."
          labelYa="Ya, tutup"
          labelBatal="Kembali ke form"
          sibuk={p.bayarBusy}
          onBatal={p.batalTutupBayar}
          onKonfirmasi={p.konfirmasiTutupBayar}
        />
      )}
      {p.targetPembatalan && (
        <ModalPembatalan
          target={p.targetPembatalan}
          alasan={p.alasanPembatalan}
          perluKonfirmasi={p.batalPerluKonfirmasi}
          err={p.batalErr}
          busy={p.batalBusy}
          onTutup={p.tutupPembatalan}
          onAlasan={p.setAlasanPembatalan}
          onSimpan={p.simpanPembatalanDariModal}
        />
      )}
      {p.targetHapusBerjalan && (
        <ModalHapusBerjalan
          target={p.targetHapusBerjalan}
          info={p.infoHapusBerjalan}
          infoBusy={p.infoHapusBerjalanBusy}
          alasan={p.alasanHapusBerjalan}
          konfirmasiSaldoAwal={p.konfirmasiSaldoAwalHapus}
          perluKonfirmasiSaldoAwal={p.perluKonfirmasiSaldoAwalHapus}
          perluKonfirmasiPeriode={p.perluKonfirmasiPeriodeHapus}
          konfirmasiPeriodeTertutup={p.konfirmasiPeriodeTertutupHapus}
          alasanPeriodeTertutup={p.alasanPeriodeTertutupHapus}
          err={p.hapusBerjalanErr}
          busy={p.hapusBerjalanBusy}
          onTutup={p.tutupHapusBerjalan}
          onAlasan={p.setAlasanHapusBerjalan}
          onKonfirmasiSaldoAwal={p.setKonfirmasiSaldoAwalHapus}
          onKonfirmasiPeriodeTertutup={p.setKonfirmasiPeriodeTertutupHapus}
          onAlasanPeriodeTertutup={p.setAlasanPeriodeTertutupHapus}
          onSimpan={p.simpanHapusBerjalan}
        />
      )}
      {p.targetKoreksiJadwal && (
        <ModalKoreksiJadwal
          target={p.targetKoreksiJadwal}
          terkunci={p.terkunciKoreksi}
          sisa={p.sisaKoreksi}
          keAwal={p.keAwalKoreksi}
          tanggalMinimal={p.tanggalMinKoreksi}
          jadwal={p.jadwalKoreksi}
          tenor={p.tenorKoreksi}
          mulai={p.mulaiKoreksi}
          bunga={p.bungaKoreksi}
          catatan={p.catatanKoreksi}
          alasan={p.alasanKoreksi}
          perluKonfirmasiPeriode={p.perluKonfirmasiPeriodeKoreksi}
          konfirmasiPeriodeTertutup={p.konfirmasiPeriodeTertutupKoreksi}
          alasanPeriodeTertutup={p.alasanPeriodeTertutupKoreksi}
          err={p.koreksiErr}
          busy={p.koreksiBusy}
          onTutup={p.tutupKoreksiJadwal}
          onTenor={p.setTenorKoreksi}
          onMulai={p.setMulaiKoreksi}
          onBunga={p.setBungaKoreksi}
          onCatatan={p.setCatatanKoreksi}
          onAlasan={p.setAlasanKoreksi}
          onKonfirmasiPeriodeTertutup={p.setKonfirmasiPeriodeTertutupKoreksi}
          onAlasanPeriodeTertutup={p.setAlasanPeriodeTertutupKoreksi}
          onUbahBaris={p.ubahJadwalKoreksi}
          onTambahBaris={p.tambahJadwalKoreksi}
          onHapusBaris={p.hapusJadwalKoreksi}
          onGenerate={p.terapkanKoreksiOtomatis}
          onSimpan={p.simpanKoreksiJadwal}
        />
      )}
      {p.targetKoreksiHeader && (
        <ModalKoreksiHeader
          target={p.targetKoreksiHeader}
          info={p.infoKoreksiHeader}
          infoBusy={p.infoKoreksiHeaderBusy}
          sisaPokok={p.sisaPokokHeader}
          kreditur={p.krediturHeader}
          catatan={p.catatanHeader}
          akunBunga={p.akunBungaHeader}
          bungaList={p.bungaList}
          alasan={p.alasanHeader}
          jadwal={p.jadwalHeader}
          tenor={p.tenorHeader}
          mulai={p.mulaiHeader}
          bunga={p.bungaHeader}
          catatanBaris={p.catatanBarisHeader}
          perluKonfirmasiPeriode={p.perluKonfirmasiPeriodeHeader}
          konfirmasiPeriodeTertutup={p.konfirmasiPeriodeTertutupHeader}
          alasanPeriodeTertutup={p.alasanPeriodeTertutupHeader}
          perluKonfirmasiUbah={p.perluKonfirmasiUbahHeader}
          konfirmasiUbahHeader={p.konfirmasiUbahHeader}
          err={p.koreksiHeaderErr}
          busy={p.koreksiHeaderBusy}
          onTutup={p.tutupKoreksiHeader}
          onSisaPokok={p.setSisaPokokHeader}
          onKreditur={p.setKrediturHeader}
          onCatatan={p.setCatatanHeader}
          onAkunBunga={p.setAkunBungaHeader}
          onAlasan={p.setAlasanHeader}
          onTenor={p.setTenorHeader}
          onMulai={p.setMulaiHeader}
          onBunga={p.setBungaHeader}
          onCatatanBaris={p.setCatatanBarisHeader}
          onKonfirmasiPeriodeTertutup={p.setKonfirmasiPeriodeTertutupHeader}
          onAlasanPeriodeTertutup={p.setAlasanPeriodeTertutupHeader}
          onKonfirmasiUbahHeader={p.setKonfirmasiUbahHeader}
          onUbahBaris={p.ubahJadwalHeader}
          onTambahBaris={p.tambahJadwalHeader}
          onHapusBaris={p.hapusJadwalHeader}
          onGenerate={p.terapkanJadwalHeaderOtomatis}
          onSimpan={p.simpanKoreksiHeader}
        />
      )}
      <SaldoAwalGuard
        terbuka={p.saldoAwalOpen}
        coa={p.coa}
        onBatal={p.batalSaldoAwal}
        onMulaiTanpa={p.mulaiTanpaSaldoAwal}
        onSaldoAwalTersimpan={p.saldoAwalTersimpan}
      />
    </div>
  );
}
