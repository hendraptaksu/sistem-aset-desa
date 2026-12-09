import { useId, useState } from 'react';
import { SaldoAwalGuard } from './SaldoAwalGuard.js';
import {
  ALASAN_SIBUK,
  Badge,
  Button,
  InfoBox,
  KonfirmasiModal,
  PeringatanModal,
  SubTabs,
  idPanelSubTab,
  idTabSubTab,
  type SubTabItem,
} from './ui.js';
import { DaftarPinjaman } from './pinjaman/DaftarPinjaman.js';
import { RekonsiliasiModal } from './pinjaman/RekonsiliasiModal.js';
import { LaporanPinjaman } from './pinjaman/LaporanPinjaman.js';
import { RingkasanPinjaman } from './pinjaman/RingkasanPinjaman.js';
import { ModalPembatalan } from './pinjaman/ModalPembatalan.js';
import { ModalHapusBerjalan } from './pinjaman/ModalHapusBerjalan.js';
import { WizardPinjaman } from './pinjaman/WizardPinjaman.js';
import { BayarAngsuranModal } from './pinjaman/BayarAngsuranModal.js';
import { usePinjamanTab } from './pinjaman/usePinjamanTab.js';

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

  /**
   * UI-PJ06 sementara: Detail dari Ringkasan berpindah ke sub-tab Daftar lalu
   * membuka jadwal pinjaman tersebut. UI-PJ07 akan menggantinya dengan halaman
   * drill-down sendiri.
   */
  function bukaDetailDariRingkasan(id: string): void {
    pilihSubTab('daftar');
    if (p.detailId !== id) void p.toggleDetail(id);
  }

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
        <InfoBox testId="info-pinjaman">{p.info}</InfoBox>
      )}

      {/* UI-PJ06: hasil bayar terlihat di sub-tab mana pun (termasuk Ringkasan),
          bukan hanya di dalam detail Daftar. */}
      {p.infoBayar && (
        <InfoBox testId="info-bayar-pinjaman">{p.infoBayar}</InfoBox>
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
        <DaftarPinjaman
          list={p.list}
          memuatDaftar={p.memuatDaftar}
          errDaftar={p.errDaftar}
          daftarSiap={p.daftarSiap}
          detail={p.detail}
          pembayaran={p.pembayaran}
          detailId={p.detailId}
          detailBusy={p.detailBusy}
          errDetail={p.errDetail}
          infoBatal={p.infoBatal}
          bayar={p.bayar}
          bayarBusy={p.bayarBusy}
          batalBusy={p.batalBusy}
          hapusBerjalanBusy={p.hapusBerjalanBusy}
          sibukAksiDaftar={p.sibukAksiDaftar}
          mutasiPinjamanId={p.mutasiPinjamanId}
          labelAkun={p.labelAkun}
          onToggleDetail={p.toggleDetail}
          onMulaiBayar={p.mulaiBayar}
          onPilihKartuHutang={bukaKartuHutang}
          onBukaPembatalan={p.bukaPembatalan}
          onBukaHapusBerjalan={p.bukaHapusBerjalan}
          onCatatBaru={p.bukaWizard}
        />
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
          alasan={p.alasanHapusBerjalan}
          err={p.hapusBerjalanErr}
          busy={p.hapusBerjalanBusy}
          onTutup={p.tutupHapusBerjalan}
          onAlasan={p.setAlasanHapusBerjalan}
          onSimpan={p.simpanHapusBerjalan}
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
