import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';

/** Durasi tampil bawaan: cukup untuk membaca pesan/path tanpa menghalangi. */
const DURASI_BAWAAN_MS = 10_000;

let wadahToast: HTMLElement | null = null;

/** Satu wadah tetap agar beberapa toast bertumpuk, bukan saling menimpa. */
function ambilWadahToast(): HTMLElement {
  if (wadahToast?.isConnected) return wadahToast;
  const el = document.createElement('div');
  el.setAttribute('data-toast-container', '');
  el.className =
    'pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-end gap-2 px-4';
  document.body.appendChild(el);
  wadahToast = el;
  return el;
}

/**
 * Notifikasi ringkas untuk feedback sementara (mis. "data tersimpan").
 *
 * Berbeda dari `InfoBox` yang menetap di alur konten, toast ini mengambang di
 * sudut bawah, hilang otomatis, dan bisa ditutup manual. Timer dijeda selama
 * kursor/fokus berada di dalam toast supaya pengguna sempat membaca path atau
 * menekan tombol aksi di dalamnya.
 */
export function Toast({
  pesan,
  children,
  onTutup,
  durasiMs = DURASI_BAWAAN_MS,
  tone = 'success',
  testId,
}: {
  pesan: ReactNode;
  /** Aksi tambahan, mis. tombol "Buka file" / "Tampilkan di folder". */
  children?: ReactNode;
  onTutup: () => void;
  durasiMs?: number;
  tone?: 'success' | 'info';
  testId?: string;
}) {
  const [jeda, setJeda] = useState(false);
  const tutupRef = useRef(onTutup);
  tutupRef.current = onTutup;

  useEffect(() => {
    if (jeda) return;
    const timer = setTimeout(() => tutupRef.current(), durasiMs);
    return () => clearTimeout(timer);
  }, [jeda, durasiMs, pesan]);

  const kartu = (
    <div
      {...(testId ? { 'data-testid': testId } : {})}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={() => setJeda(true)}
      onMouseLeave={() => setJeda(false)}
      onFocus={() => setJeda(true)}
      onBlur={(e) => {
        const berikut = e.relatedTarget;
        if (!(berikut instanceof Node) || !e.currentTarget.contains(berikut)) {
          setJeda(false);
        }
      }}
      className={clsx(
        'pointer-events-auto flex max-w-md items-start gap-3 rounded-lg border px-3 py-2 shadow-lg',
        tone === 'success'
          ? 'border-green-300 bg-green-50 text-green-800'
          : 'border-sky-300 bg-sky-50 text-sky-900',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="break-all text-[15px] font-semibold">{pesan}</div>
        {children && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">{children}</div>
        )}
      </div>
      <button
        type="button"
        aria-label="Tutup notifikasi"
        title="Tutup notifikasi"
        onClick={onTutup}
        className="-m-1 shrink-0 rounded-lg p-1 text-lg leading-none opacity-70 hover:bg-black/5 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );

  // renderToStaticMarkup tidak punya document; tetap hasilkan markup agar
  // kontrak toast bisa diuji tanpa DOM.
  if (typeof document === 'undefined') {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-end gap-2 px-4">
        {kartu}
      </div>
    );
  }
  return createPortal(kartu, ambilWadahToast());
}
