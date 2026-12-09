import { SaldoAwalGuard } from './SaldoAwalGuard.js';
import { KonfirmasiModal, PeringatanModal } from './ui.js';
import { FormPinjaman } from './pinjaman/FormPinjaman.js';
import { DaftarPinjaman } from './pinjaman/DaftarPinjaman.js';
import { RekonsiliasiPinjaman } from './pinjaman/RekonsiliasiPinjaman.js';
import { KartuUtangPinjaman } from './pinjaman/KartuUtangPinjaman.js';
import { ModalPembatalan } from './pinjaman/ModalPembatalan.js';
import { ModalHapusBerjalan } from './pinjaman/ModalHapusBerjalan.js';
import { usePinjamanTab } from './pinjaman/usePinjamanTab.js';

export { bolehIsiJadwalOtomatis, KontrolJadwalOtomatis } from './pinjaman/jadwal.js';

export function PinjamanTab() {
  const p = usePinjamanTab();
  const tenor = p.tenor;

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Pinjaman LPD</h1>
      <FormPinjaman
        mode={p.mode}
        onUbahMode={p.ubahMode}
        busy={p.busy}
        err={p.err}
        info={p.info}
        tanggal={p.tanggal}
        onTanggal={p.setTanggal}
        kreditur={p.kreditur}
        onKreditur={p.setKreditur}
        pokok={p.pokok}
        onPokok={p.setPokok}
        sisaPokok={p.sisaPokok}
        onSisaPokok={p.setSisaPokok}
        akunKas={p.akunKas}
        onAkunKas={p.setAkunKas}
        akunBunga={p.akunBunga}
        onAkunBunga={p.setAkunBunga}
        tenor={p.tenor}
        onTenor={p.setTenor}
        catatan={p.catatan}
        onCatatan={p.setCatatan}
        noBukti={p.noBukti}
        onNoBukti={p.setNoBukti}
        kasList={p.kasList}
        bungaList={p.bungaList}
        jadwal={p.jadwal}
        onUbahJadwal={p.ubahJadwal}
        onTambahJadwal={p.tambahJadwal}
        onHapusJadwal={p.hapusJadwal}
        targetPokok={p.targetPokok}
        totalPokokJadwal={p.totalPokokJadwal}
        cocokPokok={p.cocokPokok}
        bungaRencana={p.bungaRencana}
        onBungaRencana={p.setBungaRencana}
        infoJadwal={p.infoJadwal}
        onMintaIsiJadwal={p.mintaIsiJadwalOtomatis}
        alasanSimpan={p.alasanSimpanPinjaman}
        onSimpan={p.simpan}
      />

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
        bayarAlasan={p.bayarAlasan}
        bayarPerluKonfirmasi={p.bayarPerluKonfirmasi}
        bayarErr={p.bayarErr}
        bayarBusy={p.bayarBusy}
        batalBusy={p.batalBusy}
        hapusBerjalanBusy={p.hapusBerjalanBusy}
        sibukAksiDaftar={p.sibukAksiDaftar}
        mutasiPinjamanId={p.mutasiPinjamanId}
        kasList={p.kasList}
        labelAkun={p.labelAkun}
        onToggleDetail={p.toggleDetail}
        onMulaiBayar={p.mulaiBayar}
        onPilihKartuHutang={p.pilihKartuHutang}
        onBukaPembatalan={p.bukaPembatalan}
        onBukaHapusBerjalan={p.bukaHapusBerjalan}
        onUbahBayar={p.ubahBayar}
        onBayarAlasan={p.setBayarAlasan}
        onBayarAlasanSentuh={p.tandaiBayarTersentuh}
        onBayarPerluKonfirmasi={p.setBayarPerluKonfirmasi}
        onBayarErr={p.setBayarErr}
        onSimpanBayar={p.simpanBayar}
        onBatalBayar={p.batalBayar}
      />

      <RekonsiliasiPinjaman
        list={p.list}
        rekonsiliasi={p.rekonsiliasi}
        rekonsiliasiBusy={p.rekonsiliasiBusy}
        rekonsiliasiErr={p.rekonsiliasiErr}
        memuatDaftar={p.memuatDaftar}
        jumlahSelisihRekonsiliasi={p.jumlahSelisihRekonsiliasi}
      />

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
      {p.tutupDetailTunda && (
        <KonfirmasiModal
          judul="Tutup form pembayaran?"
          deskripsi="Isian pembayaran angsuran yang belum disimpan akan hilang."
          labelYa="Ya, tutup"
          labelBatal="Kembali ke form"
          onBatal={p.batalTutupDetail}
          onKonfirmasi={p.konfirmasiTutupDetail}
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
