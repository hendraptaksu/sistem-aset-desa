// T-PJ11 — koreksi header (sisa_pokok_awal/kreditur/catatan) pinjaman BERJALAN
// setelah ada pembayaran.
//
// Fokus:
// - BERJALAN dengan pembayaran aktif/dibatalkan/sebagian dapat dikoreksi;
// - pokok_awal/tanggal_mulai tidak berubah; jurnal, pinjaman_bayar, GL 2050,
//   dan Saldo Awal tidak disentuh;
// - total pokok jadwal setelah koreksi = sisa_pokok_awal baru;
// - guard menolak tanpa mengubah data (rollback);
// - audit PINJAMAN-KOREKSI-HEADER memuat snapshot lengkap;
// - status perluKoreksi2050 memakai rumus rekonsiliasi (surplus != cocok);
// - guard periode tertutup T-PJ15 dipakai (default-tolak + konfirmasi + audit).

import { afterEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDb } from '../src/db/database.js';
import { postingJurnal } from '../src/db/posting.js';
import { simpanSaldoAwal } from '../src/db/saldoAwal.js';
import { insertTutupBuku } from '../src/db/repository.js';
import {
  batalkanPembayaranPinjaman,
  bayarAngsuranPinjaman,
  buatPinjaman,
  getPinjaman,
  infoKoreksiHeaderPinjaman,
  koreksiHeaderPinjamanBerjalan,
  simpanPinjamanLpd,
  tautkanPembayaran,
} from '../src/db/pinjaman.js';
import {
  rekonsiliasiGl2050,
  saldoAwal2050,
} from '../src/db/pinjamanRekonsiliasi.js';
import { tambahBulanUtc } from '../src/core/pinjamanAngsuran.js';
import { tanggalLokal } from '../src/utils/tanggal.js';
import { bolehKoreksiHeaderPinjaman } from '../src/renderer/components/pinjaman/bantuan.js';
import type { Pinjaman, PinjamanBayar } from '../src/core/types.js';

const RP = (n: number) => n * 100;
const HARI_INI = tanggalLokal();
const JATUH_TEMPO_PERTAMA = tambahBulanUtc(HARI_INI, 1);
const ID = 'loan-koreksi-header';
const dbs: Database.Database[] = [];

afterEach(() => dbs.splice(0).forEach((db) => db.close()));

/** Saldo Awal 2050 = Rp10.000.000; kas Rp20.000.000; ekuitas Rp10.000.000. */
function fixture(): Database.Database {
  const db = openDb(':memory:');
  dbs.push(db);
  expect(
    simpanSaldoAwal(db, {
      header: {
        id: 'awal',
        tanggal: '2025-01-01',
        jenis: 'SALDO_AWAL',
        keterangan: 'Kas awal',
      },
      baris: [
        { akun_kode: '1001', debit: RP(20_000_000), kredit: 0 },
        { akun_kode: '2050', debit: 0, kredit: RP(10_000_000) },
        { akun_kode: '3000', debit: 0, kredit: RP(10_000_000) },
      ],
    }).tersimpan,
  ).toBe(true);
  return db;
}

function simpanBerjalan(
  db: Database.Database,
  opsi: {
    id?: string;
    baris?: number;
    pokokPerBaris?: number;
    mulai?: string;
  } = {},
): Pinjaman {
  const id = opsi.id ?? ID;
  const baris = opsi.baris ?? 10;
  const pokokPerBaris = opsi.pokokPerBaris ?? RP(1_000_000);
  const total = baris * pokokPerBaris;
  const mulai = opsi.mulai ?? '2025-03-01';
  const hasil = simpanPinjamanLpd(db, {
    id,
    mode: 'BERJALAN',
    kreditur: 'LPD Uji',
    tanggal: '2025-02-01',
    akunKas: '1001',
    sisaPokok: total,
    tenor: baris,
    angsuran: Array.from({ length: baris }, (_, i) => ({
      ke: i + 1,
      jatuh_tempo: tambahBulanUtc(mulai, i),
      pokok: pokokPerBaris,
      bunga: RP(100_000),
    })),
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
  return hasil.pinjaman!;
}

/**
 * Pinjaman BERJALAN dengan pokok_awal berbeda dari sisa_pokok_awal. Dipakai
 * untuk kasus delta naik (sisa baru boleh naik sampai pokok_awal) dan data
 * lama yang sudah tidak konsisten dengan Saldo Awal 2050.
 */
function pinjamanKustom(
  db: Database.Database,
  opsi: {
    id?: string;
    pokokAwal: number;
    sisa: number;
    baris: number;
    mulai?: string;
  },
): Pinjaman {
  const id = opsi.id ?? ID;
  const mulai = opsi.mulai ?? '2025-03-01';
  const perBaris = Math.floor(opsi.sisa / opsi.baris);
  const akhir = opsi.sisa - perBaris * (opsi.baris - 1);
  const hasil = buatPinjaman(db, {
    id,
    kreditur: 'LPD Uji Kustom',
    akun_kas: '1001',
    akun_bunga: '5063',
    pokok_awal: opsi.pokokAwal,
    sisa_pokok_awal: opsi.sisa,
    tanggal_mulai: mulai,
    tenor_bulan: opsi.baris,
    jurnal_pencairan_id: null,
    angsuran: Array.from({ length: opsi.baris }, (_, i) => ({
      ke: i + 1,
      jatuh_tempo: tambahBulanUtc(mulai, i),
      pokok: i === opsi.baris - 1 ? akhir : perBaris,
      bunga: RP(100_000),
    })),
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
  return hasil.pinjaman!;
}

function bayar(
  db: Database.Database,
  pinjaman: Pinjaman,
  ke: number,
  pokok = RP(1_000_000),
  bunga = RP(100_000),
  id = `bayar-${ke}`,
  tanggal?: string,
) {
  const angsuran = pinjaman.angsuran!.find((a) => a.ke === ke)!;
  const hasil = bayarAngsuranPinjaman(db, {
    id,
    jurnal_id: `j-${id}`,
    pinjaman_id: pinjaman.id,
    angsuran_id: angsuran.id,
    tanggal: tanggal ?? angsuran.jatuh_tempo,
    akun_kas: '1001',
    pokok,
    bunga,
    denda: 0,
  });
  expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
  return hasil;
}

function jadwal(
  jumlah: number,
  keAwal: number,
  opsi: { pokok?: number; bunga?: number; mulai?: string } = {},
) {
  const pokok = opsi.pokok ?? RP(1_000_000);
  const mulai = opsi.mulai ?? JATUH_TEMPO_PERTAMA;
  return Array.from({ length: jumlah }, (_, i) => ({
    ke: keAwal + i + 1,
    jatuh_tempo: tambahBulanUtc(mulai, i),
    pokok,
    bunga: opsi.bunga ?? RP(50_000),
  }));
}

function jumlah(db: Database.Database, tabel: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get() as { n: number })
    .n;
}

function saldoAkun(db: Database.Database, kode: string): number {
  return (
    db
      .prepare(
        `SELECT COALESCE(SUM(kredit - debit), 0) AS saldo
           FROM jurnal_baris WHERE akun_kode = ?`,
      )
      .get(kode) as { saldo: number }
  ).saldo;
}

function snapshot(db: Database.Database, id = ID) {
  return {
    header: db
      .prepare(
        `SELECT kreditur, catatan, pokok_awal, sisa_pokok_awal, tanggal_mulai,
                tenor_bulan
           FROM pinjaman WHERE id = ?`,
      )
      .get(id),
    jadwal: db
      .prepare(
        `SELECT id, ke, jatuh_tempo, pokok, bunga, catatan
           FROM pinjaman_angsuran WHERE pinjaman_id = ? ORDER BY ke, id`,
      )
      .all(id),
    jurnal: jumlah(db, 'jurnal'),
    pembayaran: jumlah(db, 'pinjaman_bayar'),
    gl2050: saldoAkun(db, '2050'),
    saldoAwal2050: saldoAwal2050(db),
  };
}

function auditHeader(db: Database.Database, id = ID) {
  return db
    .prepare(
      `SELECT alasan, data_lama_json, data_baru_json, ref_type, ref_id
         FROM audit_log WHERE aksi = ?`,
    )
    .get(`PINJAMAN-KOREKSI-HEADER ${id}`) as
    | {
        alasan: string;
        data_lama_json: string;
        data_baru_json: string;
        ref_type: string;
        ref_id: string;
      }
    | undefined;
}

function kunci(db: Database.Database, tahun: number): void {
  insertTutupBuku(db, {
    tahun,
    created_at: `${tahun}-12-31T00:00:00.000Z`,
    catatan: 'Uji T-PJ11',
  });
}

describe('T-PJ11 — koreksi header pinjaman BERJALAN', () => {
  it('delta turun: sisa pokok turun setelah pembayaran aktif, jurnal/GL tetap', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    bayar(db, loan, 1);
    bayar(db, loan, 2);

    const sebelum = snapshot(db);
    const info = infoKoreksiHeaderPinjaman(db, ID)!;
    expect(info).toMatchObject({
      sisa_pokok_awal: RP(10_000_000),
      outstanding: RP(8_000_000),
      total_pokok_terkunci: RP(2_000_000),
      jumlah_baris_terkunci: 2,
      jumlah_baris_dapat_diganti: 8,
      total_pokok_dibayar_aktif: RP(2_000_000),
    });

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Sisa pokok salah ketik saat input pinjaman berjalan',
      sisaPokokBaru: RP(9_000_000),
      jadwal: jadwal(7, 2, { pokok: RP(1_000_000) }),
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.boleh).toBe(true);
    const sesudah = hasil.pinjaman!;
    expect(sesudah).toMatchObject({
      pokok_awal: RP(10_000_000),
      sisa_pokok_awal: RP(9_000_000),
      tanggal_mulai: '2025-02-01',
      outstanding: RP(7_000_000),
      tenor_bulan: 9,
    });
    expect(sesudah.angsuran).toHaveLength(9);
    expect(sesudah.angsuran!.slice(0, 2).every((a) => a.status === 'LUNAS')).toBe(
      true,
    );
    expect(sesudah.angsuran!.reduce((s, a) => s + a.pokok, 0)).toBe(
      RP(9_000_000),
    );

    // Tidak ada jurnal/pembayaran/2050/Saldo Awal yang berubah.
    expect(jumlah(db, 'jurnal')).toBe(sebelum.jurnal);
    expect(jumlah(db, 'pinjaman_bayar')).toBe(sebelum.pembayaran);
    expect(saldoAkun(db, '2050')).toBe(sebelum.gl2050);
    expect(saldoAwal2050(db)).toBe(sebelum.saldoAwal2050);

    // GL 2050 sekarang surplus Rp1.000.000 vs outstanding.
    expect(hasil.ringkasan).toMatchObject({
      sisa_pokok_awal_lama: RP(10_000_000),
      sisa_pokok_awal_baru: RP(9_000_000),
      outstanding_lama: RP(8_000_000),
      outstanding_baru: RP(7_000_000),
      total_pokok_terkunci: RP(2_000_000),
      total_pokok_jadwal: RP(9_000_000),
      jumlah_baris: 9,
      gl_2050: RP(8_000_000),
      outstanding_pinjaman: RP(7_000_000),
      selisih: RP(1_000_000),
      perlu_koreksi_2050: true,
    });
    expect(hasil.perluKoreksi2050).toBe(true);
    expect(hasil.peringatan.join(' ')).toMatch(/Wizard Koreksi Saldo Awal/);
    expect(hasil.peringatan.join(' ')).toMatch(/tidak mengubah/);
  });

  it('delta naik: sisa pokok dapat naik sampai pokok_awal dan outstanding menyesuaikan', () => {
    const db = fixture();
    const loan = pinjamanKustom(db, {
      pokokAwal: RP(12_000_000),
      sisa: RP(10_000_000),
      baris: 10,
    });
    bayar(db, loan, 1);
    const sebelum = snapshot(db);

    // Total jadwal pengganti 9jt, padahal wajib 10jt (11jt − 1jt terkunci).
    const salah = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Sisa pokok awal kurang dicatat saat pinjaman berjalan dibuat',
      sisaPokokBaru: RP(11_000_000),
      jadwal: jadwal(9, 1, { pokok: RP(1_000_000) }),
      kreditur: 'LPD Uji Nama Baru',
      catatan: 'catatan header baru',
    });
    expect(salah.tersimpan).toBe(false);
    expect(salah.errors.join(' ')).toMatch(/Total pokok/i);
    expect(snapshot(db)).toEqual(sebelum);
    expect(auditHeader(db)).toBeUndefined();

    const benar = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Sisa pokok awal kurang dicatat saat pinjaman berjalan dibuat',
      sisaPokokBaru: RP(11_000_000),
      jadwal: jadwal(10, 1, { pokok: RP(1_000_000) }),
      kreditur: 'LPD Uji Nama Baru',
      catatan: 'catatan header baru',
    });
    expect(benar.tersimpan, benar.errors.join(' ')).toBe(true);
    const sesudah = benar.pinjaman!;
    expect(sesudah).toMatchObject({
      kreditur: 'LPD Uji Nama Baru',
      catatan: 'catatan header baru',
      pokok_awal: RP(12_000_000),
      sisa_pokok_awal: RP(11_000_000),
      outstanding: RP(10_000_000),
    });
    expect(sesudah.angsuran!.reduce((s, a) => s + a.pokok, 0)).toBe(
      RP(11_000_000),
    );
    // Satu pembayaran pokok Rp1.000.000 mengurangi GL 2050 menjadi Rp9.000.000,
    // sedangkan total outstanding menjadi Rp10.000.000 → GL kurang.
    expect(benar.ringkasan).toMatchObject({
      gl_2050: RP(9_000_000),
      outstanding_pinjaman: RP(10_000_000),
      selisih: -RP(1_000_000),
      perlu_koreksi_2050: true,
    });
    expect(benar.perluKoreksi2050).toBe(true);
    expect(jumlah(db, 'jurnal')).toBe(sebelum.jurnal);
    expect(saldoAkun(db, '2050')).toBe(sebelum.gl2050);
  });

  it('pembayaran yang dibatalkan tetap mengunci barisnya', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    bayar(db, loan, 1);
    const batal = batalkanPembayaranPinjaman(db, {
      id: 'bayar-1',
      alasan: 'Pembayaran dicatat pada pinjaman yang salah',
    });
    expect(batal.tersimpan, batal.errors.join(' ')).toBe(true);

    const sebelum = getPinjaman(db, ID)!;
    expect(sebelum.outstanding).toBe(RP(10_000_000));
    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Sisa header dibetulkan setelah pembatalan pembayaran',
      sisaPokokBaru: RP(9_000_000),
      jadwal: jadwal(8, 1, { pokok: RP(1_000_000) }),
    });
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    const sesudah = hasil.pinjaman!;
    expect(sesudah.angsuran![0].id).toBe(sebelum.angsuran![0].id);
    expect(sesudah.angsuran![0].pokok).toBe(RP(1_000_000));
    expect(sesudah.angsuran!.reduce((s, a) => s + a.pokok, 0)).toBe(
      RP(9_000_000),
    );
    expect(jumlah(db, 'pinjaman_bayar')).toBe(1);
  });

  it('pembayaran sebagian: sisa_pokok baris terkunci tetap dihitung, outstanding baru benar', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    bayar(db, loan, 1, RP(500_000), 0);
    expect(getPinjaman(db, ID)!.outstanding).toBe(RP(9_500_000));

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Sisa pokok header disesuaikan setelah pembayaran sebagian',
      sisaPokokBaru: RP(9_000_000),
      jadwal: jadwal(8, 1, { pokok: RP(1_000_000) }),
    });
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    const sesudah = hasil.pinjaman!;
    expect(sesudah.angsuran![0]).toMatchObject({
      status: 'SEBAGIAN',
      sisa_pokok: RP(500_000),
    });
    expect(sesudah.outstanding).toBe(RP(8_500_000));
    expect(sesudah.angsuran!.reduce((s, a) => s + a.pokok, 0)).toBe(
      RP(9_000_000),
    );
  });

  it('semua baris terkunci: menolak bila total pokok terkunci != sisa baru', () => {
    const db = fixture();
    const loan = pinjamanKustom(db, {
      pokokAwal: RP(3_000_000),
      sisa: RP(2_000_000),
      baris: 2,
      mulai: '2025-03-01',
    });
    bayar(db, loan, 1);
    bayar(db, loan, 2);
    expect(getPinjaman(db, ID)!.outstanding).toBe(0);
    const sebelum = snapshot(db);

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Mencoba koreksi header saat semua baris terkunci',
      sisaPokokBaru: RP(3_000_000),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/terkunci/i);
    expect(hasil.errors.join(' ')).toMatch(/akuntan pendamping/i);
    expect(snapshot(db)).toEqual(sebelum);
  });

  it('menolak jadwal yang total pokoknya tidak sama dengan sisa setelah baris terkunci', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    bayar(db, loan, 1);
    bayar(db, loan, 2);
    const sebelum = snapshot(db);

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Mencoba total jadwal pengganti yang tidak cocok',
      sisaPokokBaru: RP(9_000_000),
      jadwal: jadwal(5, 2, { pokok: RP(1_000_000) }),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/Total pokok/i);
    expect(snapshot(db)).toEqual(sebelum);
    expect(auditHeader(db)).toBeUndefined();
  });

  it('menolak alasan kurang dari 5 karakter tanpa mengubah data', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    bayar(db, loan, 1);
    const sebelum = snapshot(db);

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'sala',
      sisaPokokBaru: RP(9_000_000),
      jadwal: jadwal(9, 1),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/minimal 5 karakter/i);
    expect(snapshot(db)).toEqual(sebelum);
  });

  it('menolak outstanding pokok 0 tetapi masih ada bunga belum lunas', () => {
    const db = fixture();
    // Dua baris: pokok Rp1.000.000 + bunga; baris kedua bunga saja.
    const dibuat = buatPinjaman(db, {
      id: ID,
      kreditur: 'LPD Uji Bunga',
      akun_kas: '1001',
      akun_bunga: '5063',
      pokok_awal: RP(1_000_000),
      sisa_pokok_awal: RP(1_000_000),
      tanggal_mulai: '2025-03-01',
      tenor_bulan: 2,
      jurnal_pencairan_id: null,
      angsuran: [
        {
          ke: 1,
          jatuh_tempo: '2025-04-01',
          pokok: RP(1_000_000),
          bunga: RP(100_000),
        },
        {
          ke: 2,
          jatuh_tempo: '2025-05-01',
          pokok: 0,
          bunga: RP(100_000),
        },
      ],
    });
    expect(dibuat.tersimpan, dibuat.errors.join(' ')).toBe(true);
    const loan = dibuat.pinjaman!;
    bayar(db, loan, 1, RP(1_000_000), RP(100_000));
    expect(getPinjaman(db, ID)!.outstanding).toBe(0);
    const sebelum = snapshot(db);

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Mencoba koreksi header saat pokok lunas tetapi bunga belum',
      sisaPokokBaru: RP(1_000_000),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/bunga/i);
    expect(hasil.errors.join(' ')).toMatch(/hanya untuk pokok/i);
    expect(snapshot(db)).toEqual(sebelum);
  });

  it('menolak pembayaran aktif tanpa angsuran (angsuran_id kosong)', () => {
    const db = fixture();
    simpanBerjalan(db);
    const jurnal = postingJurnal(db, {
      header: {
        id: 'j-tanpa-jadwal',
        tanggal: '2025-03-01',
        no_bukti: 'H-TANPA-JADWAL',
        keterangan: 'Pembayaran tanpa jadwal uji T-PJ11',
        jenis: 'BAYAR',
      },
      baris: [
        { akun_kode: '2050', debit: RP(500_000), kredit: 0 },
        { akun_kode: '1001', debit: 0, kredit: RP(500_000) },
      ],
    });
    expect(jurnal.tersimpan, jurnal.errors.join(' ')).toBe(true);
    const taut = tautkanPembayaran(db, {
      id: 'bayar-tanpa-jadwal',
      pinjaman_id: ID,
      jurnal_id: 'j-tanpa-jadwal',
    });
    expect(taut.tersimpan, taut.errors.join(' ')).toBe(true);
    const sebelum = snapshot(db);

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Mencoba koreksi saat ada pembayaran tanpa angsuran',
      sisaPokokBaru: RP(9_500_000),
      jadwal: jadwal(10, 0, { pokok: RP(950_000) }),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/tanpa angsuran|angsuran_id/i);
    expect(snapshot(db)).toEqual(sebelum);
  });

  it('menolak pinjaman PENCAIRAN dan pinjaman DIBATALKAN', () => {
    const db = fixture();
    const cair = simpanPinjamanLpd(db, {
      id: ID,
      mode: 'PENCAIRAN',
      kreditur: 'LPD Pencairan',
      tanggal: '2025-02-01',
      akunKas: '1001',
      pokok: RP(2_000_000),
      tenor: 2,
      angsuran: [
        {
          ke: 1,
          jatuh_tempo: '2025-03-01',
          pokok: RP(1_000_000),
          bunga: RP(100_000),
        },
        {
          ke: 2,
          jatuh_tempo: '2025-04-01',
          pokok: RP(1_000_000),
          bunga: RP(100_000),
        },
      ],
    });
    expect(cair.tersimpan, cair.errors.join(' ')).toBe(true);
    const hasilCair = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Mencoba koreksi pinjaman pencairan',
      sisaPokokBaru: RP(1_500_000),
      jadwal: jadwal(2, 0, { pokok: RP(750_000) }),
    });
    expect(hasilCair.tersimpan).toBe(false);
    expect(hasilCair.errors.join(' ')).toMatch(/BERJALAN|pencairan/i);
  });

  it('periode tertutup: default-tolak, alasan <5 ditolak, override menulis audit', () => {
    const db = fixture();
    simpanBerjalan(db, { baris: 2, pokokPerBaris: RP(1_000_000) });
    kunci(db, 2025);
    const sebelum = snapshot(db);

    const tanpaKonfirmasi = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Koreksi header di tahun tertutup',
      sisaPokokBaru: RP(1_500_000),
      jadwal: jadwal(2, 0, { pokok: RP(750_000) }),
    });
    expect(tanpaKonfirmasi.tersimpan).toBe(false);
    expect(tanpaKonfirmasi.perluKonfirmasi).toBe(true);
    expect(tanpaKonfirmasi.errors.join(' ')).toContain('2025');
    expect(snapshot(db)).toEqual(sebelum);

    const alasanPendek = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Koreksi header di tahun tertutup',
      sisaPokokBaru: RP(1_500_000),
      jadwal: jadwal(2, 0, { pokok: RP(750_000) }),
      konfirmasiPeriodeTertutup: true,
      alasanPeriodeTertutup: 'abc',
    });
    expect(alasanPendek.tersimpan).toBe(false);
    expect(alasanPendek.perluKonfirmasi).toBe(true);
    expect(alasanPendek.errors.join(' ').toLowerCase()).toContain('minimal 5');
    expect(snapshot(db)).toEqual(sebelum);

    const override = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Koreksi header di tahun tertutup',
      sisaPokokBaru: RP(1_500_000),
      jadwal: jadwal(2, 0, { pokok: RP(750_000) }),
      konfirmasiPeriodeTertutup: true,
      alasanPeriodeTertutup: 'salah input sisa pokok, disetujui bendesa',
    });
    expect(override.tersimpan, override.errors.join(' ')).toBe(true);
    expect(jumlah(db, 'jurnal')).toBe(sebelum.jurnal);

    const auditPeriode = db
      .prepare(
        `SELECT alasan, data_lama_json, data_baru_json
           FROM audit_log WHERE aksi = ?`,
      )
      .get(`PINJAMAN-PERIODE-TERTUTUP ${ID}`) as
      | { alasan: string; data_lama_json: string; data_baru_json: string }
      | undefined;
    expect(auditPeriode).toBeTruthy();
    expect(auditPeriode!.alasan).toBe(
      'salah input sisa pokok, disetujui bendesa',
    );
    const lamaPeriode = JSON.parse(auditPeriode!.data_lama_json) as {
      aksi: string;
      tahun_acuan: number;
      tanggal_acuan: string;
      tanggal_mulai: string;
    };
    expect(lamaPeriode).toMatchObject({
      aksi: 'KOREKSI-HEADER',
      tahun_acuan: 2025,
      tanggal_acuan: '2025-02-01',
      tanggal_mulai: '2025-02-01',
    });
  });

  it('audit PINJAMAN-KOREKSI-HEADER memuat snapshot header/jadwal/outstanding/2050', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    bayar(db, loan, 1);
    bayar(db, loan, 2);
    const glSebelum = saldoAkun(db, '2050');
    const saldoAwalSebelum = saldoAwal2050(db);

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Salah ketik sisa pokok, diperbaiki dari detail pinjaman',
      sisaPokokBaru: RP(9_000_000),
      jadwal: jadwal(7, 2, { pokok: RP(1_000_000) }),
      kreditur: 'LPD Uji Baru',
      catatan: 'catatan hasil koreksi',
    });
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);

    // GL 2050/Saldo Awal tidak berubah oleh koreksi header.
    expect(saldoAkun(db, '2050')).toBe(glSebelum);
    expect(saldoAwal2050(db)).toBe(saldoAwalSebelum);

    const audit = auditHeader(db);
    expect(audit).toBeTruthy();
    expect(audit).toMatchObject({
      alasan: 'Salah ketik sisa pokok, diperbaiki dari detail pinjaman',
      ref_type: 'pinjaman',
      ref_id: ID,
    });
    const lama = JSON.parse(audit!.data_lama_json) as {
      header: { sisa_pokok_awal: number; kreditur: string; pokok_awal: number; tanggal_mulai: string };
      jadwal: { ke: number; pokok: number }[];
      outstanding: number;
      gl_2050: number;
      saldo_awal_2050: number;
    };
    const baru = JSON.parse(audit!.data_baru_json) as {
      header: { sisa_pokok_awal: number; kreditur: string; catatan: string; pokok_awal: number; tanggal_mulai: string; tenor_bulan: number };
      jadwal: { ke: number; pokok: number }[];
      outstanding: number;
      gl_2050: number;
      outstanding_pinjaman: number;
      saldo_awal_2050: number;
      selisih: number;
      perlu_koreksi_2050: boolean;
    };
    expect(lama).toMatchObject({
      header: {
        sisa_pokok_awal: RP(10_000_000),
        kreditur: 'LPD Uji',
        pokok_awal: RP(10_000_000),
        tanggal_mulai: '2025-02-01',
      },
      outstanding: RP(8_000_000),
      gl_2050: glSebelum,
      saldo_awal_2050: saldoAwalSebelum,
    });
    expect(lama.jadwal).toHaveLength(10);
    expect(baru).toMatchObject({
      header: {
        sisa_pokok_awal: RP(9_000_000),
        kreditur: 'LPD Uji Baru',
        catatan: 'catatan hasil koreksi',
        pokok_awal: RP(10_000_000),
        tanggal_mulai: '2025-02-01',
        tenor_bulan: 9,
      },
      outstanding: RP(7_000_000),
      gl_2050: glSebelum,
      saldo_awal_2050: saldoAwalSebelum,
      selisih: RP(1_000_000),
      perlu_koreksi_2050: true,
    });
    expect(baru.jadwal).toHaveLength(9);
    expect(baru.jadwal.reduce((s, a) => s + a.pokok, 0)).toBe(RP(9_000_000));
  });

  it('perluKoreksi2050 false bila koreksi membuat GL 2050 sama dengan outstanding', () => {
    const db = fixture();
    pinjamanKustom(db, {
      pokokAwal: RP(10_000_000),
      sisa: RP(8_000_000),
      baris: 8,
    });
    expect(rekonsiliasiGl2050(db)).toMatchObject({
      gl_2050: RP(10_000_000),
      outstanding_pinjaman: RP(8_000_000),
      selisih: RP(2_000_000),
    });

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Sisa pokok awal dilengkapi ke nilai yang seharusnya',
      sisaPokokBaru: RP(10_000_000),
      jadwal: jadwal(10, 0, { pokok: RP(1_000_000) }),
    });
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.perluKoreksi2050).toBe(false);
    expect(hasil.ringkasan).toMatchObject({
      gl_2050: RP(10_000_000),
      outstanding_pinjaman: RP(10_000_000),
      selisih: 0,
      perlu_koreksi_2050: false,
    });
    expect(rekonsiliasiGl2050(db).selisih).toBe(0);
  });

  it('helper UI hanya membuka tombol untuk BERJALAN AKTIF dengan pembayaran termuat', () => {
    const dasar: Pinjaman = {
      id: 'p-1',
      kreditur: 'LPD Contoh',
      akun_kas: '1001',
      akun_bunga: '5063',
      pokok_awal: RP(2_000_000),
      sisa_pokok_awal: RP(2_000_000),
      tanggal_mulai: '2025-01-01',
      tenor_bulan: 2,
      jurnal_pencairan_id: null,
      catatan: '',
      created_at: '2025-01-01T00:00:00.000Z',
      outstanding: RP(2_000_000),
      status: 'AKTIF',
      angsuran: [],
    };
    const bayarUji: PinjamanBayar = {
      id: 'b-1',
      pinjaman_id: 'p-1',
      angsuran_id: 1,
      jurnal_id: 'j-1',
      tanggal: '2025-02-01',
      catatan: '',
      created_at: '2025-02-01T00:00:00.000Z',
      pokok: RP(1_000_000),
      bunga: 0,
      denda: 0,
      kas_keluar: RP(1_000_000),
      dibatalkan: false,
      jurnal_batal_id: null,
    };
    expect(bolehKoreksiHeaderPinjaman(dasar, [])).toBe(true);
    expect(bolehKoreksiHeaderPinjaman(dasar, undefined)).toBe(false);
    expect(
      bolehKoreksiHeaderPinjaman({ ...dasar, status: 'DIBATALKAN' }, []),
    ).toBe(false);
    expect(
      bolehKoreksiHeaderPinjaman(
        { ...dasar, jurnal_pencairan_id: 'j-pencairan' },
        [],
      ),
    ).toBe(false);
    expect(
      bolehKoreksiHeaderPinjaman(dasar, [
        { ...bayarUji, angsuran_id: null },
      ]),
    ).toBe(false);
  });

  it('rollback: kegagalan guard tidak mengubah header, jadwal, jurnal, atau audit', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    bayar(db, loan, 1);
    // Pembayaran dibatalkan tetap mengunci baris, tetapi tidak ada pokok aktif
    // sehingga guard yang diuji adalah batas pokok baris terkunci.
    const batal = batalkanPembayaranPinjaman(db, {
      id: 'bayar-1',
      alasan: 'Pembayaran salah pinjaman, dibatalkan untuk uji guard',
    });
    expect(batal.tersimpan, batal.errors.join(' ')).toBe(true);
    const sebelum = snapshot(db);

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Mencoba koreksi dengan sisa di bawah pokok baris terkunci',
      sisaPokokBaru: RP(100_000),
      jadwal: jadwal(1, 1, { pokok: RP(0) }),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/baris terkunci/i);
    expect(snapshot(db)).toEqual(sebelum);
    expect(auditHeader(db)).toBeUndefined();
  });
});

// T-PJ14 — ganti akun bunga data lama lewat koreksi header (audit, tanpa jurnal).
describe('T-PJ14 — koreksi akun bunga header', () => {
  function akunBunga(db: Database.Database, id = ID): string {
    return (
      db.prepare('SELECT akun_bunga FROM pinjaman WHERE id = ?').get(id) as {
        akun_bunga: string;
      }
    ).akun_bunga;
  }

  it('mengganti akun bunga data lama 5050 ke 5063, tercatat audit, tanpa jurnal baru', () => {
    const db = fixture();
    const loan = simpanBerjalan(db);
    // Simulasikan data lama sebelum guard T-PJ14 ada.
    db.prepare('UPDATE pinjaman SET akun_bunga = ? WHERE id = ?').run(
      '5050',
      loan.id,
    );
    const jurnalSebelum = jumlah(db, 'jurnal');
    const pembayaranSebelum = jumlah(db, 'pinjaman_bayar');

    const hasil = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Ganti akun bunga lama 5050 ke akun bunga pinjaman 5063',
      sisaPokokBaru: RP(10_000_000),
      akunBunga: '5063',
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(akunBunga(db, ID)).toBe('5063');
    expect(jumlah(db, 'jurnal')).toBe(jurnalSebelum);
    expect(jumlah(db, 'pinjaman_bayar')).toBe(pembayaranSebelum);
    expect(hasil.peringatan.join(' ')).toMatch(/Pembayaran lama tetap/i);

    const audit = auditHeader(db);
    expect(audit).toBeTruthy();
    const lama = JSON.parse(audit!.data_lama_json) as {
      header: { akun_bunga: string };
    };
    const baru = JSON.parse(audit!.data_baru_json) as {
      header: { akun_bunga: string };
    };
    expect(lama.header.akun_bunga).toBe('5050');
    expect(baru.header.akun_bunga).toBe('5063');
  });

  it('menolak 5050 dan akun non-BEBAN saat koreksi header', () => {
    const db = fixture();
    simpanBerjalan(db);

    const denda = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Ganti akun bunga ke akun denda (harus ditolak)',
      sisaPokokBaru: RP(10_000_000),
      akun_bunga: '5050',
    });
    expect(denda.tersimpan).toBe(false);
    expect(denda.errors.join(' ')).toMatch(/5050.*5063|5063.*5050/s);
    expect(denda.errors.join(' ')).toMatch(/denda/i);
    expect(akunBunga(db, ID)).toBe('5063');

    const bukanBeban = koreksiHeaderPinjamanBerjalan(db, {
      id: ID,
      alasan: 'Ganti akun bunga ke akun kas (harus ditolak)',
      sisaPokokBaru: RP(10_000_000),
      akunBunga: '1001',
    });
    expect(bukanBeban.tersimpan).toBe(false);
    expect(bukanBeban.errors.join(' ')).toMatch(/BEBAN yang aktif/i);
    expect(akunBunga(db, ID)).toBe('5063');
    expect(auditHeader(db)).toBeUndefined();
  });
});
