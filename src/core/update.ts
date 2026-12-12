// Status pembaruan aplikasi (auto-update) — kontrak bersama main/renderer.
//
// Modul ini sengaja murni (tanpa Electron/Node) agar teks status dan aturan
// tampilan bisa diuji tanpa runtime desktop. Main process mengisi status,
// renderer hanya menampilkannya.

export type VersiDasar = {
  /** Versi aplikasi yang sedang berjalan (`app.getVersion()`). */
  versiSaatIni: string;
};

export type StatusUpdate =
  | (VersiDasar & {
      jenis: 'tidak-didukung';
      /** Alasan ramah, mis. build portable atau mode pengembangan. */
      alasan: string;
    })
  | (VersiDasar & { jenis: 'idle' })
  | (VersiDasar & { jenis: 'memeriksa' })
  | (VersiDasar & { jenis: 'tersedia'; versiBaru: string })
  | (VersiDasar & {
      jenis: 'mengunduh';
      versiBaru: string;
      /** 0–100, sudah di-clamp. */
      persen: number;
      bytePerDetik: number;
      diunduh: number;
      total: number;
    })
  | (VersiDasar & { jenis: 'siap-pasang'; versiBaru: string })
  | (VersiDasar & { jenis: 'terbaru' })
  | (VersiDasar & {
      jenis: 'gagal';
      pesan: string;
      /** `true` bila kegagalan berasal dari aksi pengguna (bukan cek otomatis). */
      manual: boolean;
      versiBaru?: string;
    });

/** Antarmuka yang dipakai IPC; memudahkan test memakai layanan palsu. */
export interface LayananUpdateApi {
  status(): StatusUpdate;
  cek(manual?: boolean): Promise<StatusUpdate>;
  unduh(): Promise<StatusUpdate>;
  pasang(): Promise<StatusUpdate>;
}

/** Bulatkan persen unduhan ke bilangan bulat 0–100 dan buang NaN. */
export function persenUnduhan(nilai: unknown): number {
  const n = Number(nilai);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/**
 * Pesan ramah untuk kegagalan jaringan/update. Detail teknis tetap dicatat di
 * log main; renderer hanya menerima kalimat yang bisa ditindaklanjuti.
 */
export function pesanUpdateGagal(error: unknown): string {
  const teks =
    error instanceof Error
      ? `${error.message} ${String((error as { code?: unknown }).code ?? '')}`
      : String(error ?? '');
  if (/ENOTFOUND|ETIMEDOUT|ECONN|EAI_AGAIN|net::|network|internet/i.test(teks)) {
    return 'Tidak dapat memeriksa pembaruan. Periksa koneksi internet lalu coba lagi.';
  }
  if (/404|latest\.yml|app-update/i.test(teks)) {
    return 'Berkas pembaruan belum tersedia di server. Coba lagi beberapa saat lagi.';
  }
  return 'Pembaruan gagal diproses. Coba lagi nanti.';
}

/** Judul/keterangan ringkas untuk banner dan kartu Pengaturan. */
export function teksStatusUpdate(status: StatusUpdate): {
  judul: string;
  keterangan: string;
} {
  switch (status.jenis) {
    case 'tidak-didukung':
      return {
        judul: 'Pembaruan otomatis tidak tersedia',
        keterangan: status.alasan,
      };
    case 'idle':
      return {
        judul: 'Pembaruan aplikasi',
        keterangan: `Versi terpasang ${status.versiSaatIni}. Periksa apakah ada versi baru.`,
      };
    case 'memeriksa':
      return {
        judul: 'Memeriksa pembaruan…',
        keterangan: `Versi terpasang ${status.versiSaatIni}.`,
      };
    case 'tersedia':
      return {
        judul: `Versi ${status.versiBaru} tersedia`,
        keterangan:
          'Unduh pembaruan, lalu pasang saat siap. Data pembukuan tidak berubah.',
      };
    case 'mengunduh':
      return {
        judul: `Mengunduh versi ${status.versiBaru}…`,
        keterangan: `${status.persen}% selesai. Biarkan aplikasi terbuka sampai unduhan selesai.`,
      };
    case 'siap-pasang':
      return {
        judul: `Versi ${status.versiBaru} siap dipasang`,
        keterangan:
          'Aplikasi akan ditutup sebentar lalu dibuka kembali. Simpan pekerjaan yang sedang dikerjakan lebih dulu.',
      };
    case 'terbaru':
      return {
        judul: 'Aplikasi sudah versi terbaru',
        keterangan: `Versi terpasang ${status.versiSaatIni}.`,
      };
    case 'gagal':
      return {
        judul: 'Pembaruan gagal',
        keterangan: status.pesan,
      };
  }
}
