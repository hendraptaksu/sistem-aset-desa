import type {
  Pinjaman,
  PinjamanAngsuran,
  PinjamanAngsuranStatus,
} from './types.js';

/**
 * UI-PJ06: turunan baca-saja untuk sub-tab Ringkasan pinjaman.
 *
 * Seluruh fungsi di sini murni (tanpa DB, IPC, atau DOM) agar batas akhir bulan,
 * status SEBAGIAN, dan pengecualian pinjaman DIBATALKAN mudah diuji. Saldo tetap
 * berasal dari `Pinjaman.outstanding` / `PinjamanAngsuran`, bukan angka baru.
 */

const POLA_BULAN = /^(\d{4})-(\d{2})/;

/** Tanggal terakhir bulan berjalan dari `YYYY-MM-DD` (`2026-02-14` → `2026-02-28`). */
export function akhirBulanBerjalan(sekarang: string): string {
  const m = POLA_BULAN.exec(String(sekarang ?? ''));
  if (!m) throw new RangeError('Tanggal acuan tidak valid.');
  const tahun = Number(m[1]);
  const bulan = Number(m[2]);
  if (
    !Number.isSafeInteger(tahun) ||
    !Number.isSafeInteger(bulan) ||
    tahun < 1900 ||
    tahun > 9999 ||
    bulan < 1 ||
    bulan > 12
  ) {
    throw new RangeError('Tanggal acuan tidak valid.');
  }
  const hari = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
  return `${m[1]}-${m[2]}-${String(hari).padStart(2, '0')}`;
}

/** Sisa pokok/bunga dan status satu baris angsuran, dari nominal turunan DB. */
export function sisaAngsuran(a: PinjamanAngsuran): {
  pokokDibayar: number;
  bungaDibayar: number;
  sisaPokok: number;
  sisaBunga: number;
  status: PinjamanAngsuranStatus;
} {
  const pokokDibayar = a.pokok_dibayar ?? (a.dibayar ? a.pokok : 0);
  const bungaDibayar = a.bunga_dibayar ?? (a.dibayar ? a.bunga : 0);
  const sisaPokok = a.sisa_pokok ?? Math.max(0, a.pokok - pokokDibayar);
  const sisaBunga = a.sisa_bunga ?? Math.max(0, a.bunga - bungaDibayar);
  return {
    pokokDibayar,
    bungaDibayar,
    sisaPokok,
    sisaBunga,
    status: a.status ?? (a.dibayar ? 'LUNAS' : 'BELUM'),
  };
}

/** T-PJ12: status pinjaman diturunkan dari outstanding dan seluruh angsuran. */
export type StatusPinjaman = 'Aktif' | 'Lunas' | 'Dibatalkan';

export type StatusPinjamanHitung = {
  status: StatusPinjaman;
  /**
   * True bila outstanding pokok sudah 0 tetapi jadwal masih punya kewajiban
   * bunga. Pinjaman seperti ini tetap **Aktif**; penanda dipakai UI untuk
   * menampilkan anotasi "Pokok lunas, bunga belum".
   */
  pokokLunasBungaBelum: boolean;
};

/**
 * `Lunas` hanya bila outstanding pokok 0 **dan** semua baris jadwal LUNAS
 * (atau tidak ada baris jadwal). Outstanding 0 dengan bunga yang belum dibayar
 * tetap `Aktif`. Aturan LUNAS per baris tetap milik `sisaAngsuran`; fungsi ini
 * tidak menghitung ulang nominal.
 */
export function statusPinjaman(p: Pinjaman): StatusPinjamanHitung {
  if (p.status === 'DIBATALKAN')
    return { status: 'Dibatalkan', pokokLunasBungaBelum: false };

  const outstanding = p.outstanding ?? p.sisa_pokok_awal;
  const belumLunas = (p.angsuran ?? [])
    .map((a) => sisaAngsuran(a))
    .filter((a) => a.status !== 'LUNAS');

  if (outstanding === 0 && belumLunas.length === 0)
    return { status: 'Lunas', pokokLunasBungaBelum: false };

  const pokokLunasBungaBelum =
    outstanding === 0 &&
    belumLunas.every((a) => a.sisaPokok === 0) &&
    belumLunas.some((a) => a.sisaBunga > 0);

  return { status: 'Aktif', pokokLunasBungaBelum };
}

export type AngsuranPerluDibayar = {
  pinjaman: Pinjaman;
  angsuran: PinjamanAngsuran;
  sisaPokok: number;
  sisaBunga: number;
  status: PinjamanAngsuranStatus;
};

/**
 * Angsuran belum lunas yang jatuh tempo paling lambat akhir bulan `sekarang`.
 * Termasuk tanggal yang sudah terlewat, status SEBAGIAN, dan tidak memasukkan
 * pinjaman DIBATALKAN maupun angsuran LUNAS. Urutan stabil menurut jatuh tempo;
 * tanggal yang sama mempertahankan urutan daftar asal.
 */
export function angsuranPerluDibayar(
  list: Pinjaman[],
  sekarang: string,
): AngsuranPerluDibayar[] {
  const batas = akhirBulanBerjalan(sekarang);
  const hasil: AngsuranPerluDibayar[] = [];
  for (const pinjaman of list) {
    if (pinjaman.status === 'DIBATALKAN') continue;
    for (const angsuran of pinjaman.angsuran ?? []) {
      const sisa = sisaAngsuran(angsuran);
      if (sisa.status === 'LUNAS') continue;
      if (!angsuran.jatuh_tempo || angsuran.jatuh_tempo > batas) continue;
      hasil.push({
        pinjaman,
        angsuran,
        sisaPokok: sisa.sisaPokok,
        sisaBunga: sisa.sisaBunga,
        status: sisa.status,
      });
    }
  }
  // Array.prototype.sort stabil: tanggal sama mempertahankan urutan asal.
  hasil.sort((a, b) => a.angsuran.jatuh_tempo.localeCompare(b.angsuran.jatuh_tempo));
  return hasil;
}

/** Jatuh tempo terdekat dari angsuran yang belum lunas; null bila sudah lunas. */
export function jatuhTempoBerikutnya(pinjaman: Pinjaman): string | null {
  const belumLunas = (pinjaman.angsuran ?? [])
    .filter((a) => sisaAngsuran(a).status !== 'LUNAS')
    .map((a) => a.jatuh_tempo)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  return belumLunas[0] ?? null;
}

export type RingkasanPinjaman = {
  totalSisaPokok: number;
  jumlahPinjamanAktif: number;
  jumlahAngsuranJatuhTempo: number;
  perluDibayar: AngsuranPerluDibayar[];
  pinjamanAktif: Pinjaman[];
};

/**
 * KPI Ringkasan + daftar aksi cepat. Pinjaman DIBATALKAN dan Lunas tidak
 * dihitung aktif (definisi `statusPinjaman` yang sama dengan dashboard);
 * total sisa pokok menjumlahkan `outstanding` pinjaman aktif.
 */
export function ringkasanPinjaman(
  list: Pinjaman[],
  sekarang: string,
): RingkasanPinjaman {
  const pinjamanAktif = list.filter(
    (p) => statusPinjaman(p).status === 'Aktif',
  );
  const perluDibayar = angsuranPerluDibayar(pinjamanAktif, sekarang);
  return {
    totalSisaPokok: pinjamanAktif.reduce((s, p) => s + (p.outstanding ?? 0), 0),
    jumlahPinjamanAktif: pinjamanAktif.length,
    jumlahAngsuranJatuhTempo: perluDibayar.length,
    perluDibayar,
    pinjamanAktif,
  };
}
