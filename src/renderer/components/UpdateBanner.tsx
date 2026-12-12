// Banner pembaruan aplikasi: muncul saat versi baru tersedia, sedang diunduh,
// siap dipasang, atau gagal karena aksi pengguna. Tidak pernah memblokir
// pembukuan; operator boleh menutupnya untuk sesi ini.

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, RefreshCw, X } from 'lucide-react';
import { clsx } from 'clsx';
import {
  teksStatusUpdate,
  type StatusUpdate,
} from '../../core/update.js';
import { Button, KonfirmasiModal, RING_FOKUS } from './ui.js';

export function UpdateBanner({
  status,
  sibuk,
  onUnduh,
  onPasang,
  onCek,
}: {
  status: StatusUpdate;
  sibuk: 'cek' | 'unduh' | 'pasang' | null;
  onUnduh: () => void;
  onPasang: () => void;
  onCek: () => void;
}) {
  const kunci = status.jenis === 'tersedia' ? status.versiBaru : null;
  const [ditutup, setDitutup] = useState(false);
  const [konfirmasiPasang, setKonfirmasiPasang] = useState(false);

  // Banner yang ditutup muncul lagi untuk versi baru atau tahap berikutnya.
  useEffect(() => {
    setDitutup(false);
  }, [status.jenis, kunci]);

  const tampil =
    status.jenis === 'tersedia' ||
    status.jenis === 'mengunduh' ||
    status.jenis === 'siap-pasang' ||
    (status.jenis === 'gagal' && status.manual);
  if (!tampil || ditutup) return null;

  const { judul, keterangan } = teksStatusUpdate(status);
  const siap = status.jenis === 'siap-pasang';
  const unduh = status.jenis === 'mengunduh';
  const gagal = status.jenis === 'gagal';
  const Icon = gagal ? AlertTriangle : siap ? CheckCircle2 : Download;

  return (
    <>
      <section
        role="status"
        aria-live="polite"
        aria-label="Pembaruan aplikasi"
        data-testid="update-banner"
        className={clsx(
          'rounded-xl border p-4 shadow-sm',
          gagal
            ? 'border-amber-300 bg-amber-50 text-amber-950'
            : 'border-emerald-300 bg-emerald-50 text-emerald-950',
        )}
      >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 gap-3">
          <Icon size={22} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-base font-bold">{judul}</h2>
            <p className="mt-1 text-sm">{keterangan}</p>
            {unduh && (
              <div className="mt-2">
                <div
                  className="h-2 w-full max-w-md overflow-hidden rounded-full bg-emerald-200"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={status.persen}
                  aria-label="Progres unduhan pembaruan"
                >
                  <div
                    className="h-full rounded-full bg-emerald-700 transition-[width]"
                    style={{ width: `${status.persen}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-emerald-800">
                  {formatBytes(status.diunduh)} dari {formatBytes(status.total)}
                </p>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {status.jenis === 'tersedia' && (
                <Button onClick={onUnduh} disabled={sibuk !== null}>
                  {sibuk === 'unduh' ? 'Menyiapkan unduhan…' : 'Unduh update'}
                </Button>
              )}
              {siap && (
                <Button onClick={() => setKonfirmasiPasang(true)} disabled={sibuk !== null}>
                  {sibuk === 'pasang' ? 'Memasang…' : 'Pasang & mulai ulang'}
                </Button>
              )}
              {gagal && (
                <Button onClick={onCek} disabled={sibuk !== null}>
                  <RefreshCw size={16} aria-hidden="true" />
                  {sibuk === 'cek' ? 'Memeriksa…' : 'Coba lagi'}
                </Button>
              )}
              {!unduh && (
                <Button variant="ghost" onClick={() => setDitutup(true)}>
                  Nanti
                </Button>
              )}
            </div>
          </div>
        </div>
        {!unduh && (
          <button
            type="button"
            onClick={() => setDitutup(true)}
            aria-label="Tutup pemberitahuan pembaruan"
            className={clsx(
              'shrink-0 rounded-lg p-1.5 text-current/70 transition-colors hover:bg-black/5 hover:text-current',
              RING_FOKUS,
            )}
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      </section>
      {konfirmasiPasang && (
        <KonfirmasiModal
          judul="Pasang pembaruan dan mulai ulang?"
          deskripsi="Aplikasi akan ditutup sebentar untuk memasang versi baru, lalu dibuka kembali. Data pembukuan tetap tersimpan. Simpan dulu pekerjaan yang belum disimpan."
          labelYa="Pasang & mulai ulang"
          labelBatal="Batal"
          onBatal={() => setKonfirmasiPasang(false)}
          onKonfirmasi={() => {
            setKonfirmasiPasang(false);
            onPasang();
          }}
        />
      )}
    </>
  );
}

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 MB';
  const mb = n / 1024 / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
