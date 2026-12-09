import { SaldoAwalGuard } from './SaldoAwalGuard.js';
import {
  ALASAN_SIBUK,
  Badge,
  Button,
  InfoBox,
  KonfirmasiModal,
  PeringatanModal,
} from './ui.js';
import { DaftarPinjaman } from './pinjaman/DaftarPinjaman.js';
import { RekonsiliasiModal } from './pinjaman/RekonsiliasiModal.js';
import { KartuUtangPinjaman } from './pinjaman/KartuUtangPinjaman.js';
import { ModalPembatalan } from './pinjaman/ModalPembatalan.js';
import { ModalHapusBerjalan } from './pinjaman/ModalHapusBerjalan.js';
import { WizardPinjaman } from './pinjaman/WizardPinjaman.js';
import { BayarAngsuranModal } from './pinjaman/BayarAngsuranModal.js';
import { usePinjamanTab } from './pinjaman/usePinjamanTab.js';

export { bolehIsiJadwalOtomatis, KontrolJadwalOtomatis } from './pinjaman/jadwal.js';

export function PinjamanTab() {
  const p = usePinjamanTab();
  const tenor = p.tenor;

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

      {p.info && (
        <InfoBox testId="info-pinjaman">{p.info}</InfoBox>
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
        infoBayar={p.infoBayar}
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
        onPilihKartuHutang={p.pilihKartuHutang}
        onBukaPembatalan={p.bukaPembatalan}
        onBukaHapusBerjalan={p.bukaHapusBerjalan}
        onCatatBaru={p.bukaWizard}
      />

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

      <KartuUtangPinjaman
        list={p.list}
        mutasiPinjamanId={p.mutasiPinjamanId}
        mutasiTahun={p.mutasiTahun}
        mutasiBulan={p.mutasiBulan}
        mutasi={p.mutasi}
        mutasiBusy={p.mutasiBusy}
        mutasiErr={p.mutasiErr}
        mutasiBuka={p.mutasiBuka}
        batasMutasi={p.batasMutasi}
        onPilihKartuHutang={p.pilihKartuHutang}
        onUbahTahun={p.setMutasiTahun}
        onUbahBulan={p.setMutasiBulan}
        onToggleBulan={p.toggleMutasiBulan}
      />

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
