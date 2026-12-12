// T-PJ12: modul publik definisi status pinjaman.
//
// Implementasi tinggal di `pinjamanRingkasan.ts` agar dapat memakai
// `sisaAngsuran` tanpa impor melingkar; modul ini menjadi jalur impor tunggal
// untuk detail/daftar/filter/dashboard.
export { statusPinjaman } from './pinjamanRingkasan.js';
export type {
  StatusPinjaman,
  StatusPinjamanHitung,
} from './pinjamanRingkasan.js';
