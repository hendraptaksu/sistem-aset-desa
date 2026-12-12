// T-PJ08 — koreksi rencana jadwal sisa setelah ada pembayaran.
//
// Fokus:
// - hanya baris tanpa `pinjaman_bayar` (termasuk yang dibatalkan) yang diganti;
// - sisa = outstanding − Σ sisa_pokok baris terkunci;
// - outstanding, jurnal, `pinjaman_bayar`, 2050, dan `sisa_pokok_awal` tetap;
// - Σ pokok jadwal setelah koreksi = `sisa_pokok_awal`;
// - audit `PINJAMAN-JADWAL-KOREKSI` ditulis dalam transaksi yang sama;
// - seluruh guard menolak tanpa mengubah data.

import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import { openDb } from '../src/db/database.js';
import { postingJurnal } from '../src/db/posting.js';
import { simpanSaldoAwal } from '../src/db/saldoAwal.js';
import {
  batalkanPembayaranPinjaman,
  batalkanPinjaman,
  bayarAngsuranPinjaman,
  getPinjaman,
  koreksiJadwalSisaPinjaman,
  simpanPinjamanLpd,
  tautkanPembayaran,
} from '../src/db/pinjaman.js';
import { rekonsiliasiPinjaman } from '../src/db/pinjamanRekonsiliasi.js';
import { auditIntegritas } from '../src/db/integritas.js';
import { tambahBulanUtc } from '../src/core/pinjamanAngsuran.js';
import { tanggalLokal } from '../src/utils/tanggal.js';
import {
  barisBaru,
  bolehKoreksiJadwalSisa,
  buatJadwalKoreksiOtomatis,
  hitungSisaKoreksi,
  jumlahBarisKoreksi,
  tanggalMinimalKoreksi,
  validasiJadwalKoreksi,
} from '../src/renderer/components/pinjaman/bantuan.js';
import type { Pinjaman, PinjamanBayar } from '../src/core/types.js';

const RP = (n: number) => n * 100;
const HARI_INI = tanggalLokal();
const JATUH_TEMPO_PERTAMA = tambahBulanUtc(HARI_INI, 1);
const ID = 'loan-koreksi';
const dbs: Database.Database[] = [];

afterEach(() => dbs.splice(0).forEach((db) => db.close()));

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

function simpanPinjaman(
  db: Database.Database,
  opsi: {
    mode?: 'BERJALAN' | 'PENCAIRAN';
    baris?: number;
    pokokPerBaris?: number;
    mulai?: string;
    tenor?: number;
  } = {},
): Pinjaman {
  const mode = opsi.mode ?? 'BERJALAN';
  const baris = opsi.baris ?? 10;
  const pokokPerBaris = opsi.pokokPerBaris ?? RP(1_000_000);
  const total = baris * pokokPerBaris;
  const mulai = opsi.mulai ?? '2025-03-01';
  const hasil = simpanPinjamanLpd(db, {
    id: ID,
    mode,
    kreditur: 'LPD Uji',
    tanggal: '2025-02-01',
    akunKas: '1001',
    ...(mode === 'BERJALAN' ? { sisaPokok: total } : { pokok: total }),
    tenor: opsi.tenor ?? baris,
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
  opsi: {
    pokok?: number;
    mulai?: string;
    bunga?: number;
  } = {},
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
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(kredit - debit), 0) AS saldo
         FROM jurnal_baris WHERE akun_kode = ?`,
    )
    .get(kode) as { saldo: number };
  return row.saldo;
}

function snapshotJadwal(db: Database.Database, id: string) {
  return {
    tenor: db.prepare('SELECT tenor_bulan FROM pinjaman WHERE id = ?').get(id),
    baris: db
      .prepare(
        `SELECT id, ke, jatuh_tempo, pokok, bunga, catatan
           FROM pinjaman_angsuran WHERE pinjaman_id = ? ORDER BY ke, id`,
      )
      .all(id),
  };
}

function auditKoreksi(db: Database.Database) {
  return db
    .prepare(
      `SELECT alasan, data_lama_json, data_baru_json, ref_type, ref_id
         FROM audit_log WHERE aksi = ?`,
    )
    .get(`PINJAMAN-JADWAL-KOREKSI ${ID}`) as
    | {
        alasan: string;
        data_lama_json: string;
        data_baru_json: string;
        ref_type: string;
        ref_id: string;
      }
    | undefined;
}

describe('T-PJ08 — koreksi jadwal sisa pinjaman', () => {
  it('happy path BERJALAN: baris terbayar tetap, baris sisa diganti, outstanding/jurnal tidak berubah', () => {
    const db = fixture();
    const loan = simpanPinjaman(db);
    for (let ke = 1; ke <= 5; ke += 1) bayar(db, loan, ke);

    const sebelum = getPinjaman(db, ID)!;
    expect(sebelum.outstanding).toBe(RP(5_000_000));
    const idTerkunci = sebelum.angsuran!.slice(0, 5).map((a) => a.id);
    const jurnalSebelum = jumlah(db, 'jurnal');
    const bayarSebelum = jumlah(db, 'pinjaman_bayar');
    const gl2050Sebelum = saldoAkun(db, '2050');
    const sisaPokokAwal = sebelum.sisa_pokok_awal;

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Tenor tebakan saat input, sisa jadwal tidak sesuai kesepakatan',
      jadwal: jadwal(5, 5),
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.boleh).toBe(true);

    const sesudah = hasil.pinjaman!;
    expect(sesudah.outstanding).toBe(RP(5_000_000));
    expect(sesudah.tenor_bulan).toBe(10);
    expect(sesudah.angsuran).toHaveLength(10);
    // Lima baris lama tetap dengan id yang sama dan status LUNAS.
    expect(sesudah.angsuran!.slice(0, 5).map((a) => a.id)).toEqual(idTerkunci);
    expect(sesudah.angsuran!.slice(0, 5).every((a) => a.status === 'LUNAS')).toBe(
      true,
    );
    // Lima baris baru mulai ke-6 dan belum dibayar.
    expect(sesudah.angsuran!.slice(5).map((a) => a.ke)).toEqual([6, 7, 8, 9, 10]);
    expect(
      sesudah.angsuran!.slice(5).every((a) => a.status === 'BELUM'),
    ).toBe(true);
    // Σ pokok seluruh jadwal tetap = sisa_pokok_awal.
    expect(sesudah.angsuran!.reduce((s, a) => s + a.pokok, 0)).toBe(sisaPokokAwal);

    // Tidak ada jurnal/pembayaran/2050 yang berubah.
    expect(jumlah(db, 'jurnal')).toBe(jurnalSebelum);
    expect(jumlah(db, 'pinjaman_bayar')).toBe(bayarSebelum);
    expect(saldoAkun(db, '2050')).toBe(gl2050Sebelum);
    expect(getPinjaman(db, ID)!.sisa_pokok_awal).toBe(sisaPokokAwal);

    const rekonsiliasi = rekonsiliasiPinjaman(db, ID)!;
    expect(rekonsiliasi.cocok).toBe(true);
    expect(rekonsiliasi.selisih).toBe(0);
    expect(auditIntegritas(db)).toMatchObject({ ok: true, temuan: [] });

    const audit = auditKoreksi(db);
    expect(audit).toBeTruthy();
    expect(audit).toMatchObject({
      alasan: 'Tenor tebakan saat input, sisa jadwal tidak sesuai kesepakatan',
      ref_type: 'pinjaman',
      ref_id: ID,
    });
    const lama = JSON.parse(audit!.data_lama_json) as {
      tenor_bulan: number;
      angsuran: { ke: number }[];
    };
    const baru = JSON.parse(audit!.data_baru_json) as {
      tenor_bulan: number;
      angsuran: { ke: number }[];
      outstanding: number;
    };
    expect(lama.tenor_bulan).toBe(10);
    expect(lama.angsuran.map((a) => a.ke)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(baru.tenor_bulan).toBe(10);
    expect(baru.angsuran.map((a) => a.ke)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(baru.outstanding).toBe(RP(5_000_000));
  });

  it('happy path PENCAIRAN: aturan sama dan jurnal pencairan tidak berubah', () => {
    const db = fixture();
    const loan = simpanPinjaman(db, { mode: 'PENCAIRAN' });
    for (let ke = 1; ke <= 5; ke += 1) bayar(db, loan, ke);
    const jurnalSebelum = jumlah(db, 'jurnal');
    const glSebelum = saldoAkun(db, '2050');

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Sisa jadwal terlalu panjang, disepakati 5 angsuran',
      jadwal: jadwal(5, 5),
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    expect(hasil.pinjaman!.jurnal_pencairan_id).toBeTruthy();
    expect(hasil.pinjaman!.tenor_bulan).toBe(10);
    expect(jumlah(db, 'jurnal')).toBe(jurnalSebelum);
    expect(saldoAkun(db, '2050')).toBe(glSebelum);
    expect(rekonsiliasiPinjaman(db, ID)!.cocok).toBe(true);
    expect(auditIntegritas(db)).toMatchObject({ ok: true, temuan: [] });
  });

  it('pembayaran sebagian: baris SEBAGIAN terkunci dan sisa pokoknya ikut dihitung', () => {
    const db = fixture();
    const loan = simpanPinjaman(db);
    // Baris ke-1 baru dibayar 500rb dari 1jt → SEBAGIAN, tetap terkunci.
    bayar(db, loan, 1, RP(500_000), 0);

    const sebelum = getPinjaman(db, ID)!;
    expect(sebelum.angsuran![0].status).toBe('SEBAGIAN');
    expect(sebelum.angsuran![0].sisa_pokok).toBe(RP(500_000));
    expect(sebelum.outstanding).toBe(RP(9_500_000));

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Sisa angsuran disesuaikan setelah pembayaran sebagian',
      jadwal: jadwal(9, 1),
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    const sesudah = hasil.pinjaman!;
    // Baris ke-1 tidak berubah.
    expect(sesudah.angsuran![0].id).toBe(sebelum.angsuran![0].id);
    expect(sesudah.angsuran![0].sisa_pokok).toBe(RP(500_000));
    expect(sesudah.angsuran![1].ke).toBe(2);
    expect(sesudah.angsuran![1].pokok).toBe(RP(1_000_000));
    expect(sesudah.tenor_bulan).toBe(10);
    expect(sesudah.outstanding).toBe(RP(9_500_000));
    expect(sesudah.angsuran!.reduce((s, a) => s + a.pokok, 0)).toBe(
      sesudah.sisa_pokok_awal,
    );
    expect(auditIntegritas(db)).toMatchObject({ ok: true, temuan: [] });
  });

  it('pembayaran yang dibatalkan tetap mengunci barisnya', () => {
    const db = fixture();
    const loan = simpanPinjaman(db);
    bayar(db, loan, 1);
    const batal = batalkanPembayaranPinjaman(db, {
      id: 'bayar-1',
      alasan: 'Pembayaran tercatat pada pinjaman yang salah',
    });
    expect(batal.tersimpan, batal.errors.join(' ')).toBe(true);
    expect(jumlah(db, 'pinjaman_bayar')).toBe(1);

    const sebelum = getPinjaman(db, ID)!;
    expect(sebelum.outstanding).toBe(RP(10_000_000));

    // Baris ke-1 tetap terkunci karena histori FK, jadi hanya ke-2..ke-10
    // yang dapat diganti (sisa = 10jt − 1jt sisa pokok baris ke-1).
    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Jadwal sisa dibetulkan setelah pembatalan pembayaran',
      jadwal: jadwal(9, 1),
    });

    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    const sesudah = hasil.pinjaman!;
    expect(sesudah.angsuran![0].id).toBe(sebelum.angsuran![0].id);
    expect(sesudah.angsuran!.slice(1).map((a) => a.ke)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(sesudah.angsuran!.reduce((s, a) => s + a.pokok, 0)).toBe(
      sesudah.sisa_pokok_awal,
    );
    expect(jumlah(db, 'pinjaman_bayar')).toBe(1);
  });

  it('tabel manual: total tidak cocok ditolak tanpa mengubah data, total cocok diterima', () => {
    const db = fixture();
    const loan = simpanPinjaman(db);
    for (let ke = 1; ke <= 5; ke += 1) bayar(db, loan, ke);
    const sebelum = snapshotJadwal(db, ID);

    const gagal = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba tabel manual dengan total salah',
      jadwal: [
        { ke: 6, jatuh_tempo: JATUH_TEMPO_PERTAMA, pokok: RP(2_000_000), bunga: 0 },
        { ke: 7, jatuh_tempo: tambahBulanUtc(JATUH_TEMPO_PERTAMA, 1), pokok: RP(2_000_000), bunga: 0 },
      ],
    });
    expect(gagal.tersimpan).toBe(false);
    expect(gagal.errors.join(' ')).toMatch(/Total pokok/i);
    expect(snapshotJadwal(db, ID)).toEqual(sebelum);

    // Edit manual tiga baris (2jt + 2jt + 1jt) dengan catatan per baris.
    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Tabel manual diedit: 2jt, 2jt, lalu 1jt',
      jadwal: [
        { ke: 6, jatuh_tempo: JATUH_TEMPO_PERTAMA, pokok: RP(2_000_000), bunga: RP(25_000), catatan: 'sisa 1' },
        { ke: 7, jatuh_tempo: tambahBulanUtc(JATUH_TEMPO_PERTAMA, 1), pokok: RP(2_000_000), bunga: 0, catatan: 'sisa 2' },
        { ke: 8, jatuh_tempo: tambahBulanUtc(JATUH_TEMPO_PERTAMA, 2), pokok: RP(1_000_000), bunga: 0, catatan: 'penutup' },
      ],
    });
    expect(hasil.tersimpan, hasil.errors.join(' ')).toBe(true);
    const sesudah = hasil.pinjaman!;
    expect(sesudah.tenor_bulan).toBe(8);
    expect(sesudah.angsuran!.slice(5).map((a) => a.pokok)).toEqual([
      RP(2_000_000),
      RP(2_000_000),
      RP(1_000_000),
    ]);
    expect(sesudah.angsuran!.slice(5).map((a) => a.catatan)).toEqual([
      'sisa 1',
      'sisa 2',
      'penutup',
    ]);
  });

  it('menolak pinjaman DIBATALKAN', () => {
    const db = fixture();
    const loan = simpanPinjaman(db, { mode: 'PENCAIRAN' });
    const batal = batalkanPinjaman(db, {
      id: loan.id,
      alasan: 'Pencairan dibatalkan karena salah input',
    });
    expect(batal.tersimpan, batal.errors.join(' ')).toBe(true);

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba koreksi pinjaman yang sudah dibatalkan',
      jadwal: jadwal(1, 0),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/dibatalkan/i);
  });

  it('menolak outstanding ≤ 0', () => {
    const db = fixture();
    const loan = simpanPinjaman(db, { baris: 2 });
    for (let ke = 1; ke <= 2; ke += 1) bayar(db, loan, ke);
    expect(getPinjaman(db, ID)!.outstanding).toBe(0);
    const sebelum = snapshotJadwal(db, ID);

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba koreksi pinjaman yang sudah lunas',
      jadwal: jadwal(1, 2),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/sudah 0|sisa pokok/i);
    expect(snapshotJadwal(db, ID)).toEqual(sebelum);
  });

  it('menolak bila seluruh baris sudah pernah menerima pembayaran', () => {
    const db = fixture();
    const loan = simpanPinjaman(db, { baris: 2 });
    bayar(db, loan, 1, RP(100_000), 0);
    bayar(db, loan, 2, RP(100_000), 0);
    expect(getPinjaman(db, ID)!.outstanding).toBe(RP(1_800_000));

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba koreksi ketika semua baris terkunci',
      jadwal: jadwal(1, 2, { pokok: RP(1_800_000) }),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/akuntan pendamping/i);
  });

  it('menolak bila ada baris dapat diganti sebelum baris terkunci (lubang di tengah)', () => {
    const db = fixture();
    const loan = simpanPinjaman(db, { baris: 5 });
    bayar(db, loan, 1);
    bayar(db, loan, 3);
    const sebelum = snapshotJadwal(db, ID);

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba koreksi dengan lubang di tengah jadwal',
      jadwal: jadwal(2, 3),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/ke-2/);
    expect(hasil.errors.join(' ')).toMatch(/sebelum baris terkunci/i);
    expect(snapshotJadwal(db, ID)).toEqual(sebelum);
  });

  it('menolak tanggal mundur dan tanggal sebelum hari ini', () => {
    const db = fixture();
    const loan = simpanPinjaman(db);
    for (let ke = 1; ke <= 5; ke += 1) bayar(db, loan, ke);
    const sebelum = snapshotJadwal(db, ID);

    const lampau = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba tanggal lampau untuk jadwal baru',
      jadwal: jadwal(5, 5, { mulai: '2000-01-01' }),
    });
    expect(lampau.tersimpan).toBe(false);
    expect(lampau.errors.join(' ')).toMatch(/sebelum hari ini/i);

    const mundur = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba tanggal mundur di baris kedua',
      jadwal: [
        { ke: 6, jatuh_tempo: JATUH_TEMPO_PERTAMA, pokok: RP(2_500_000), bunga: 0 },
        { ke: 7, jatuh_tempo: tambahBulanUtc(JATUH_TEMPO_PERTAMA, -1), pokok: RP(2_500_000), bunga: 0 },
      ],
    });
    expect(mundur.tersimpan).toBe(false);
    expect(mundur.errors.join(' ')).toMatch(/tidak boleh mundur/i);
    expect(snapshotJadwal(db, ID)).toEqual(sebelum);
  });

  it('menolak jatuh tempo pertama sebelum jatuh tempo terakhir baris terkunci', () => {
    const db = fixture();
    // Jadwal berada di masa depan agar baris terkunci > hari ini.
    const loan = simpanPinjaman(db, {
      baris: 3,
      mulai: tambahBulanUtc(HARI_INI, 1),
    });
    // Jatuh tempo baris terkunci di masa depan, tetapi pembayaran dilakukan
    // hari ini agar aturan "tanggal jurnal tidak boleh di masa depan" terpenuhi.
    bayar(db, loan, 1, RP(1_000_000), RP(100_000), 'bayar-1', HARI_INI);
    const sebelum = snapshotJadwal(db, ID);
    const terkunci = getPinjaman(db, ID)!.angsuran![0];

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba jatuh tempo sebelum baris terkunci',
      jadwal: [
        {
          ke: 2,
          jatuh_tempo: HARI_INI,
          pokok: RP(2_000_000),
          bunga: 0,
        },
      ],
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(
      new RegExp(`sebelum jatuh tempo terakhir baris terkunci \\(${terkunci.jatuh_tempo}\\)`),
    );
    expect(snapshotJadwal(db, ID)).toEqual(sebelum);
  });

  it('menolak alasan kurang dari 5 karakter tanpa mengubah data', () => {
    const db = fixture();
    const loan = simpanPinjaman(db);
    bayar(db, loan, 1);
    const sebelum = snapshotJadwal(db, ID);

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'sala',
      jadwal: jadwal(9, 1),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/minimal 5 karakter/i);
    expect(snapshotJadwal(db, ID)).toEqual(sebelum);
  });

  it('menolak pembayaran aktif tanpa angsuran (angsuran_id kosong)', () => {
    const db = fixture();
    const loan = simpanPinjaman(db);
    const jurnal = postingJurnal(db, {
      header: {
        id: 'j-tanpa-jadwal',
        tanggal: '2025-03-01',
        no_bukti: 'H-TANPA-JADWAL',
        keterangan: 'Pembayaran tanpa jadwal uji',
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
    const sebelum = snapshotJadwal(db, ID);

    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: ID,
      alasan: 'Coba koreksi saat ada pembayaran tanpa jadwal',
      jadwal: jadwal(10, 0, { pokok: RP(950_000) }),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/tanpa angsuran|angsuran_id/i);
    expect(snapshotJadwal(db, ID)).toEqual(sebelum);
  });

  it('menolak pinjaman yang tidak ditemukan', () => {
    const db = fixture();
    const hasil = koreksiJadwalSisaPinjaman(db, {
      id: 'tidak-ada',
      alasan: 'Pinjaman tidak ada',
      jadwal: jadwal(1, 0),
    });
    expect(hasil.tersimpan).toBe(false);
    expect(hasil.errors.join(' ')).toMatch(/tidak ditemukan/i);
  });
});

// ---------------------------------------------------------------------------
// Helper UI (bantuan.ts) — kelayakan, pembagi pokok, validasi tabel
// ---------------------------------------------------------------------------

function pinjamanUji(ubah: Partial<Pinjaman> = {}): Pinjaman {
  const dasar: Pinjaman = {
    id: 'p-1',
    kreditur: 'LPD Contoh',
    akun_kas: '1001',
    akun_bunga: '5063',
    pokok_awal: RP(3_000_000),
    sisa_pokok_awal: RP(3_000_000),
    tanggal_mulai: '2026-01-01',
    tenor_bulan: 3,
    jurnal_pencairan_id: 'j-1',
    catatan: '',
    created_at: '2026-01-01T00:00:00.000Z',
    outstanding: RP(2_500_000),
    status: 'AKTIF',
    angsuran: [1, 2, 3].map((ke) => ({
      id: ke,
      pinjaman_id: 'p-1',
      ke,
      jatuh_tempo: tambahBulanUtc('2026-01-01', ke),
      pokok: RP(1_000_000),
      bunga: 0,
      catatan: '',
      status: ke === 1 ? 'SEBAGIAN' : 'BELUM',
      dibayar: false,
      pinjaman_bayar_id: ke === 1 ? 'b-1' : null,
      tanggal_bayar: null,
      jurnal_id: null,
      pokok_dibayar: ke === 1 ? RP(500_000) : 0,
      bunga_dibayar: 0,
      sisa_pokok: ke === 1 ? RP(500_000) : RP(1_000_000),
      sisa_bunga: 0,
    })),
    ...ubah,
  };
  return dasar;
}

function pembayaranUji(ubah: Partial<PinjamanBayar> = {}): PinjamanBayar {
  return {
    id: 'b-1',
    pinjaman_id: 'p-1',
    angsuran_id: 1,
    jurnal_id: 'j-bayar',
    tanggal: '2026-02-01',
    catatan: '',
    created_at: '2026-02-01T00:00:00.000Z',
    pokok: RP(500_000),
    bunga: 0,
    denda: 0,
    kas_keluar: RP(500_000),
    dibatalkan: false,
    jurnal_batal_id: null,
    ...ubah,
  };
}

describe('T-PJ08 — helper UI koreksi jadwal', () => {
  it('menghitung sisa setelah baris terkunci dan mendeteksi kelayakan', () => {
    const p = pinjamanUji();
    const bayarList = [pembayaranUji()];
    const { sisa, terkunci } = hitungSisaKoreksi(p, bayarList);
    expect(terkunci.map((a) => a.ke)).toEqual([1]);
    expect(sisa).toBe(RP(2_000_000));
    expect(tanggalMinimalKoreksi(p, bayarList)).toBe(
      HARI_INI > p.angsuran![0].jatuh_tempo ? HARI_INI : p.angsuran![0].jatuh_tempo,
    );
    expect(bolehKoreksiJadwalSisa(p, bayarList)).toBe(true);
  });

  it('menolak kelayakan saat detail belum termuat, dibatalkan, lunas, atau ada pembayaran tanpa jadwal', () => {
    const p = pinjamanUji();
    expect(bolehKoreksiJadwalSisa(p, undefined)).toBe(false);
    expect(
      bolehKoreksiJadwalSisa(pinjamanUji({ status: 'DIBATALKAN' }), [
        pembayaranUji(),
      ]),
    ).toBe(false);
    expect(
      bolehKoreksiJadwalSisa(pinjamanUji({ outstanding: 0 }), [pembayaranUji()]),
    ).toBe(false);
    expect(
      bolehKoreksiJadwalSisa(p, [pembayaranUji({ angsuran_id: null })]),
    ).toBe(false);
    // Semua baris terkunci.
    expect(
      bolehKoreksiJadwalSisa(p, [
        pembayaranUji(),
        pembayaranUji({ id: 'b-2', angsuran_id: 2 }),
        pembayaranUji({ id: 'b-3', angsuran_id: 3 }),
      ]),
    ).toBe(false);
  });

  it('menolak kelayakan bila baris dapat diganti berada sebelum baris terkunci', () => {
    const p = pinjamanUji();
    // Baris ke-2 belum dibayar, baris ke-3 sudah → lubang di tengah.
    const bayarList = [pembayaranUji({ angsuran_id: 3 })];
    expect(bolehKoreksiJadwalSisa(p, bayarList)).toBe(false);
  });

  it('T-PJ17: jumlah baris koreksi menghitung baris, bukan nomor ke terakhir', () => {
    // Data lama bisa punya nomor `ke` tidak kontigu (mis. 1 dan 5). Jumlah
    // baris setelah koreksi = 2 terkunci + 2 baru = 4, bukan max(ke) + 2 = 7.
    const dasar = pinjamanUji().angsuran![0];
    const terkunci = [dasar, { ...dasar, id: 5, ke: 5 }];
    const jadwal = [barisBaru(6, '2026-02-01'), barisBaru(7, '2026-03-01')];
    expect(jumlahBarisKoreksi(terkunci, jadwal)).toBe(4);
    expect(
      terkunci.reduce((maks, a) => Math.max(maks, a.ke), 0) + jadwal.length,
    ).toBe(7);

    // Pesan sukses di hook memakai helper ini, bukan pola max(ke) lama.
    const root = fileURLToPath(new URL('../', import.meta.url));
    const tab = readFileSync(
      join(root, 'src/renderer/components/pinjaman/usePinjamanTab.ts'),
      'utf8',
    );
    expect(tab).toContain('jumlahBarisKoreksi(');
    expect(tab).not.toContain('keAwalKoreksi + jadwalKoreksi.length');
  });

  it('generator membagi pokok rata ke Rupiah penuh dan menggeser ke setelah baris terkunci', () => {
    const rows = buatJadwalKoreksiOtomatis({
      sisa: RP(1_000_000),
      tenor: 3,
      jatuhTempoPertama: '2026-01-31',
      bunga: RP(10_000),
      keAwal: 3,
    });
    const pokokBaris = Math.floor(RP(1_000_000) / 3 / 100) * 100;
    expect(rows.map((r) => r.ke)).toEqual([4, 5, 6]);
    expect(rows.map((r) => r.jatuh_tempo)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
    expect(rows.map((r) => r.pokok)).toEqual([
      pokokBaris,
      pokokBaris,
      RP(1_000_000) - 2 * pokokBaris,
    ]);
    expect(rows.reduce((s, r) => s + r.pokok, 0)).toBe(RP(1_000_000));
    expect(rows.every((r) => r.bunga === RP(10_000))).toBe(true);
  });

  it('validasi tabel menolak total tidak cocok, ke ganda, tanggal mundur, dan baris kosong', () => {
    const dasar = {
      sisa: RP(3_000_000),
      keAwal: 3,
      tanggalMinimal: '2026-01-01',
    };
    const rows = [
      { ...barisBaru(4, '2026-01-15'), pokok: RP(1_500_000), bunga: RP(10_000) },
      { ...barisBaru(5, '2026-02-15'), pokok: RP(1_500_000), bunga: 0 },
    ];
    expect(validasiJadwalKoreksi({ ...dasar, jadwal: rows })).toBeNull();

    expect(
      validasiJadwalKoreksi({
        ...dasar,
        jadwal: [rows[0], { ...rows[1], pokok: RP(1_000_000) }],
      }),
    ).toMatch(/Total pokok/i);

    expect(
      validasiJadwalKoreksi({
        ...dasar,
        jadwal: [rows[0], { ...rows[1], ke: 4 }],
      }),
    ).toMatch(/nomor ke harus naik/i);

    expect(
      validasiJadwalKoreksi({
        ...dasar,
        jadwal: [rows[0], { ...rows[1], jatuh_tempo: '2025-12-01' }],
      }),
    ).toMatch(/tidak boleh mundur/i);

    expect(
      validasiJadwalKoreksi({
        ...dasar,
        jadwal: [{ ...rows[0], pokok: 0, bunga: 0 }, rows[1]],
      }),
    ).toMatch(/tidak boleh sama-sama 0/i);

    expect(
      validasiJadwalKoreksi({
        ...dasar,
        jadwal: [rows[0], { ...rows[1], jatuh_tempo: '2025-12-01' }].map((r) =>
          r === rows[0] ? { ...r, jatuh_tempo: '2025-12-01' } : r,
        ),
      }),
    ).toMatch(/minimal 2026-01-01/i);
  });
});
