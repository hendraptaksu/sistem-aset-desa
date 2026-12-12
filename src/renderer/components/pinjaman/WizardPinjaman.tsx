import {
  ALASAN_SIBUK,
  Button,
  ErrorBox,
  Modal,
} from '../ui.js';
import type { PinjamanTabModel } from './usePinjamanTab.js';
import { LangkahDataPinjaman } from './LangkahDataPinjaman.js';
import { LangkahJadwal } from './LangkahJadwal.js';
import { LangkahPeriksa } from './LangkahPeriksa.js';

const LANGKAH = [
  { nomor: 1, label: 'Data pinjaman' },
  { nomor: 2, label: 'Jadwal angsuran' },
  { nomor: 3, label: 'Periksa & simpan' },
] as const;

function IndikatorLangkah({ aktif }: { aktif: 1 | 2 | 3 }) {
  return (
    <ol
      className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
      aria-label="Langkah wizard catat pinjaman"
    >
      {LANGKAH.map((l) => (
        <li
          key={l.nomor}
          aria-current={aktif === l.nomor ? 'step' : undefined}
          className="flex items-center gap-1"
        >
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
              aktif === l.nomor
                ? 'bg-emerald-700 text-white'
                : aktif > l.nomor
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-stone-200 text-stone-600'
            }`}
          >
            {l.nomor}
          </span>
          <span
            className={
              aktif === l.nomor ? 'font-semibold text-stone-900' : 'text-stone-600'
            }
          >
            {l.label}
          </span>
          {l.nomor < LANGKAH.length && (
            <span aria-hidden="true" className="px-1 text-stone-400">
              /
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * UI-PJ02 — wizard modal "Catat Pinjaman Baru".
 *
 * Semua isian dan navigasi langkah dikelola hook `usePinjamanTab`; komponen
 * ini hanya merender langkah aktif. Isian tidak hilang saat pindah langkah
 * karena nilai tetap berada di state hook, bukan di state lokal form.
 */
export function WizardPinjaman({ p }: { p: PinjamanTabModel }) {
  if (!p.wizardBuka) return null;

  return (
    <Modal
      judul="Catat Pinjaman Baru"
      deskripsi="Lengkapi pinjaman dalam tiga langkah. Pindah langkah tidak menghapus isian yang sudah diketik."
      maxWidth="56rem"
      sibuk={p.busy}
      onTutup={p.tutupWizardMinta}
    >
      <IndikatorLangkah aktif={p.langkahWizard} />

      {p.langkahWizard === 1 && (
        <LangkahDataPinjaman
          mode={p.mode}
          onUbahMode={p.ubahMode}
          busy={p.busy}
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
        />
      )}

      {p.langkahWizard === 2 && (
        <LangkahJadwal
          mode={p.mode}
          targetPokok={p.targetPokok}
          totalPokokJadwal={p.totalPokokJadwal}
          cocokPokok={p.cocokPokok}
          tenor={p.tenor}
          bungaRencana={p.bungaRencana}
          busy={p.busy}
          jadwal={p.jadwal}
          infoJadwal={p.infoJadwal}
          onTutupInfoJadwal={() => p.setInfoJadwal(null)}
          onBungaRencana={p.setBungaRencana}
          onMintaIsiJadwal={p.mintaIsiJadwalOtomatis}
          onUbahJadwal={p.ubahJadwal}
          onTambahJadwal={p.tambahJadwal}
          onHapusJadwal={p.hapusJadwal}
        />
      )}

      {p.langkahWizard === 3 && (
        <LangkahPeriksa
          mode={p.mode}
          kreditur={p.kreditur}
          tanggal={p.tanggal}
          pokok={p.pokok}
          sisaPokok={p.sisaPokok}
          akunKas={p.akunKas}
          akunBunga={p.akunBunga}
          jadwal={p.jadwal}
          totalPokokJadwal={p.totalPokokJadwal}
          labelAkun={p.labelAkun}
          alasanSimpan={p.alasanSimpanPinjaman}
          perluKonfirmasiPeriode={p.perluKonfirmasiPeriode}
          konfirmasiPeriodeTertutup={p.konfirmasiPeriodeTertutup}
          alasanPeriodeTertutup={p.alasanPeriodeTertutup}
          onKonfirmasiPeriodeTertutup={p.setKonfirmasiPeriodeTertutup}
          onAlasanPeriodeTertutup={p.setAlasanPeriodeTertutup}
        />
      )}

      <div className="mt-4">
        <ErrorBox msg={p.err} />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-3">
        <span className="text-sm text-stone-500">
          Langkah {p.langkahWizard} dari {LANGKAH.length}
        </span>
        <div className="flex flex-wrap justify-end gap-2">
          {p.langkahWizard === 1 ? (
            <Button variant="ghost" disabled={p.busy} onClick={p.tutupWizardMinta}>
              Batal
            </Button>
          ) : (
            <Button variant="ghost" disabled={p.busy} onClick={p.kembaliWizard}>
              Kembali
            </Button>
          )}
          {p.langkahWizard < 3 ? (
            <Button
              disabled={p.busy}
              title={p.busy ? ALASAN_SIBUK : undefined}
              onClick={p.lanjutWizard}
            >
              Lanjut
            </Button>
          ) : (
            <Button
              disabled={p.busy || p.alasanSimpanPinjaman !== null}
              title={
                p.busy
                  ? ALASAN_SIBUK
                  : (p.alasanSimpanPinjaman ?? undefined)
              }
              onClick={() => void p.simpan()}
            >
              {p.busy ? 'Menyimpan…' : 'Simpan Pinjaman'}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
