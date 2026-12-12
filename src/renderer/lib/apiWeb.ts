// Jembatan `window.api` untuk mode demo web.
//
// Di Electron, preload mengekspos `window.api.invoke`. Di web tidak ada
// preload, jadi modul ini memasang implementasi yang sama:
// - channel biasa dikirim ke server demo lewat POST /api/invoke;
// - simpan Excel/HTML dan cetak PDF dikerjakan di browser (unduh / dialog
//   print), karena server demo tidak punya filesystem atau Electron.
//
// Hanya dipasang bila `window.api` belum ada, sehingga aplikasi desktop tidak
// berubah.

type Hasil = { ok: true; data: unknown } | { ok: false; error: string };

const ok = (data: unknown): Hasil => ({ ok: true, data });
const fail = (error: string): Hasil => ({ ok: false, error });

const TIPE_MIME: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv;charset=utf-8',
  html: 'text/html;charset=utf-8',
  pdf: 'application/pdf',
  json: 'application/json;charset=utf-8',
  db: 'application/vnd.sqlite3',
  zip: 'application/zip',
};

function namaAman(nama: string): string {
  const bersih = String(nama ?? '').split(/[\\/]/).pop() ?? '';
  return bersih.trim() || 'unduhan';
}

function ekstensi(nama: string): string {
  const i = nama.lastIndexOf('.');
  return i >= 0 ? nama.slice(i + 1).toLowerCase() : '';
}

function b64KeByte(b64: string): Uint8Array {
  const biner = atob(b64);
  const byte = new Uint8Array(biner.length);
  for (let i = 0; i < biner.length; i += 1) byte[i] = biner.charCodeAt(i);
  return byte;
}

function unduh(b64: string, nama: string): void {
  const byte = b64KeByte(b64);
  const tipe = TIPE_MIME[ekstensi(nama)] ?? 'application/octet-stream';
  const url = URL.createObjectURL(new Blob([byte as BlobPart], { type: tipe }));
  const a = document.createElement('a');
  a.href = url;
  a.download = namaAman(nama);
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Beri waktu browser memulai unduhan sebelum URL dicabut.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Cetak HTML laporan lewat dialog print browser (pengguna memilih Save as PDF). */
function cetakHtml(htmlB64: string): void {
  const html = new TextDecoder().decode(b64KeByte(htmlB64));
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  let sudah = false;
  const bersihkan = (): void => {
    if (sudah) return;
    sudah = true;
    iframe.remove();
    URL.revokeObjectURL(url);
  };
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      // Browser yang memblokir print iframe: pengguna masih bisa memakai
      // tombol Pratinjau lalu cetak dari tab tersebut.
    }
    // Dialog print memblokir sebagian browser; jangan hapus dokumen sebelum
    // dialog selesai.
    setTimeout(bersihkan, 60_000);
  };
  document.body.appendChild(iframe);
  iframe.src = url;
}

async function panggilServer(channel: string, args: unknown[]): Promise<Hasil> {
  try {
    const res = await fetch('/api/invoke', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel, args }),
    });
    if (!res.ok) {
      return fail(`Server demo menolak permintaan (${res.status}). Coba lagi.`);
    }
    return (await res.json()) as Hasil;
  } catch {
    return fail('Tidak dapat menghubungi server demo. Periksa koneksi lalu coba lagi.');
  }
}

async function invoke(channel: string, ...args: unknown[]): Promise<Hasil> {
  switch (channel) {
    case 'file:save-buffer': {
      const req = (args[0] ?? {}) as { bufferB64?: unknown; defaultName?: unknown };
      const b64 = typeof req.bufferB64 === 'string' ? req.bufferB64 : '';
      const nama = typeof req.defaultName === 'string' ? req.defaultName : 'unduhan';
      if (!b64) return fail('Isi file kosong.');
      unduh(b64, nama);
      return ok({ saved: true, path: namaAman(nama) });
    }
    case 'file:save-pdf': {
      const req = (args[0] ?? {}) as { htmlB64?: unknown; defaultName?: unknown };
      const b64 = typeof req.htmlB64 === 'string' ? req.htmlB64 : '';
      if (!b64) return fail('HTML laporan kosong.');
      cetakHtml(b64);
      const nama = typeof req.defaultName === 'string' ? req.defaultName : 'laporan.pdf';
      return ok({ saved: true, path: namaAman(nama) });
    }
    case 'file:open-export':
    case 'file:show-export':
      // Tidak ada file manager; file sudah diunduh browser.
      return ok({ opened: true });
    case 'app:buka-folder':
      return ok({ opened: true, jenis: args[0], path: '(demo online)' });
    default:
      return panggilServer(channel, args);
  }
}

/** Pasang hanya bila belum ada jembatan Electron. Aman dipanggil berkali-kali. */
export function pasangApiWeb(): void {
  if (typeof window === 'undefined') return;
  const jembatan = (window as unknown as { api?: { invoke?: unknown } }).api;
  if (typeof jembatan?.invoke === 'function') return;
  window.api = { invoke } as unknown as Window['api'];
}
