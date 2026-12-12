// T-PT06 — sisa piutang (1050) di form Terima Uang + pemeriksaan saldo negatif.
//
// Fokus test ini:
// - `muatSisaPiutang` membaca saldo 1050 s/d tanggal lewat laporan buku besar.
// - Kotak `SisaPiutangInfo` menampilkan saldo, status memuat/gagal/idle, tombol
//   pengisi nominal, dan petunjuk bila nominal melebihi saldo.
// - Pemuat tidak menimpa hasil tanggal lama dengan hasil tanggal baru.
// - Panel hanya muncul untuk Terima Uang dengan sumber 1050 (bukan sumber lain,
//   bukan Bayar Utang 2060 yang perilakunya harus tetap sama).
//
// Tidak ada DB/Electron di sini: hasil laporan dimock seperti AUD2-14.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AKUN_PIUTANG, COA } from '../src/db/coa.js';
import type { BukuBesarHasil } from '../src/core/reports.js';

const bukuBesar = vi.hoisted(() => vi.fn());

vi.mock('../src/renderer/lib/api.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../src/renderer/lib/api.js')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      laporanBukuBesar: bukuBesar,
    },
  };
});

import {
  FormTransaksiTerpandu,
  SisaPiutangInfo,
  buatPemuatSisaUtang,
  muatSisaPiutang,
  tampilkanSisaPiutang,
  type StatusSisaUtang,
} from '../src/renderer/components/TransaksiForm.js';

const RP = (rupiah: number): number => rupiah * 100;

function renderInfo(
  status: StatusSisaUtang,
  opsi: { nominal?: number; onIsi?: (nominal: number) => void } = {},
): string {
  return renderToStaticMarkup(
    createElement(SisaPiutangInfo, {
      status,
      onIsi: opsi.onIsi ?? (() => undefined),
      ...(opsi.nominal === undefined ? {} : { nominal: opsi.nominal }),
    }),
  );
}

function tertunda<T>(): {
  promise: Promise<T>;
  resolve: (nilai: T) => void;
  reject: (alasan: unknown) => void;
} {
  let resolve!: (nilai: T) => void;
  let reject!: (alasan: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  bukuBesar.mockReset();
});

describe('T-PT06 — kotak sisa piutang', () => {
  it('menampilkan saldo 1050 dan tombol pengisi nominal saat saldo > 0', () => {
    const html = renderInfo({ status: 'sukses', saldoAkhir: RP(1_500_000) });

    expect(html).toContain('data-testid="sisa-piutang"');
    expect(html).toContain('Sisa piutang (1050) saat ini: Rp 1.500.000');
    expect(html).toContain('>Isi sesuai sisa piutang</button>');
    expect(html).not.toContain('data-testid="peringatan-nominal-piutang"');
  });

  it('menjelaskan saldo nol tanpa tombol pengisi nominal', () => {
    const html = renderInfo({ status: 'sukses', saldoAkhir: 0 });

    expect(html).toContain('Sisa piutang (1050) saat ini: Rp 0');
    expect(html).toContain('Tidak ada sisa piutang (1050)');
    expect(html).not.toContain('Isi sesuai sisa piutang');
  });

  it('menandai saldo negatif sebagai masalah tanpa tombol pengisi', () => {
    const html = renderInfo({ status: 'sukses', saldoAkhir: RP(-150_000) });

    expect(html).toContain('Sisa piutang (1050) saat ini: (Rp 150.000)');
    expect(html).toContain('Saldo piutang (1050) negatif');
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Isi sesuai sisa piutang');
  });

  it('menampilkan status memuat, gagal, dan idle', () => {
    expect(renderInfo({ status: 'memuat' })).toContain(
      'Memuat sisa piutang (1050)…',
    );

    const gagal = renderInfo({
      status: 'gagal',
      pesan: 'Koneksi ke database terputus.',
    });
    expect(gagal).toContain('Sisa piutang (1050) gagal dimuat.');
    expect(gagal).toContain('Koneksi ke database terputus.');
    expect(gagal).toContain('Form tetap bisa diisi manual.');
    expect(gagal).not.toContain('Isi sesuai sisa piutang');

    expect(renderInfo({ status: 'idle' })).toContain(
      'Isi tanggal yang valid untuk melihat sisa piutang (1050).',
    );
  });

  it('memberi petunjuk sebelum submit bila nominal melebihi saldo', () => {
    const html = renderInfo(
      { status: 'sukses', saldoAkhir: RP(500_000) },
      { nominal: RP(600_000) },
    );

    expect(html).toContain('data-testid="peringatan-nominal-piutang"');
    expect(html).toContain(
      'Nominal melebihi sisa piutang (1050) Rp 500.000',
    );
    expect(html).toContain('saldo 1050 minus');
    // Tombol isi tetap tersedia; petunjuk bukan blokir.
    expect(html).toContain('>Isi sesuai sisa piutang</button>');
  });

  it('tidak memberi petunjuk bila nominal sama/kurang atau belum diisi', () => {
    expect(
      renderInfo(
        { status: 'sukses', saldoAkhir: RP(500_000) },
        { nominal: RP(500_000) },
      ),
    ).not.toContain('Nominal melebihi sisa piutang');

    expect(
      renderInfo(
        { status: 'sukses', saldoAkhir: RP(500_000) },
        { nominal: RP(100_000) },
      ),
    ).not.toContain('Nominal melebihi sisa piutang');

    expect(renderInfo({ status: 'sukses', saldoAkhir: RP(500_000) })).not.toContain(
      'Nominal melebihi sisa piutang',
    );
  });

  it('petunjuk juga muncul saat saldo negatif dan nominal diisi', () => {
    const html = renderInfo(
      { status: 'sukses', saldoAkhir: RP(-50_000) },
      { nominal: RP(10_000) },
    );

    expect(html).toContain('Nominal melebihi sisa piutang (1050) (Rp 50.000)');
  });
});

describe('T-PT06 — pemuatan saldo piutang 1050', () => {
  it('memanggil laporan buku besar 1050 sampai tanggal yang dipilih', async () => {
    bukuBesar.mockResolvedValueOnce({
      kode: AKUN_PIUTANG,
      saldoAkhir: RP(400_000),
    } as unknown as BukuBesarHasil);

    await expect(muatSisaPiutang('2026-12-02')).resolves.toBe(RP(400_000));
    expect(bukuBesar).toHaveBeenCalledWith({
      akun_kode: '1050',
      sampai: '2026-12-02',
    });
  });

  it('pemuat tidak menimpa hasil tanggal lama dengan hasil tanggal baru', async () => {
    const lama = tertunda<number>();
    const baru = tertunda<number>();
    bukuBesar.mockImplementation(
      (arg: { sampai: string }) =>
        (arg.sampai === '2026-12-01' ? lama.promise : baru.promise).then(
          (saldoAkhir) =>
            ({ kode: AKUN_PIUTANG, saldoAkhir }) as unknown as BukuBesarHasil,
        ),
    );

    const pemuat = buatPemuatSisaUtang(muatSisaPiutang);
    const hasilLama = pemuat.muat('2026-12-01');
    const hasilBaru = pemuat.muat('2026-12-03');

    baru.resolve(RP(900_000));
    await expect(hasilBaru).resolves.toBe(RP(900_000));

    lama.resolve(RP(100_000));
    await expect(hasilLama).resolves.toBeNull();

    expect(bukuBesar.mock.calls.map(([arg]) => arg.sampai)).toEqual([
      '2026-12-01',
      '2026-12-03',
    ]);
  });
});

describe('T-PT06 — panel hanya untuk sumber 1050 di Terima Uang', () => {
  it('menampilkan panel hanya saat Terima Uang memakai akun 1050', () => {
    expect(tampilkanSisaPiutang('TERIMA', AKUN_PIUTANG)).toBe(true);
    expect(tampilkanSisaPiutang('TERIMA', '4005')).toBe(false);
    expect(tampilkanSisaPiutang('TERIMA', '3000')).toBe(false);
    expect(tampilkanSisaPiutang('BAYAR', AKUN_PIUTANG)).toBe(false);
    expect(tampilkanSisaPiutang('CATAT_PIUTANG', AKUN_PIUTANG)).toBe(false);
    expect(tampilkanSisaPiutang('BAYAR_UTANG', AKUN_PIUTANG)).toBe(false);
  });

  it('form Terima Uang default (pendapatan) tidak menampilkan panel piutang', () => {
    const html = renderToStaticMarkup(
      createElement(FormTransaksiTerpandu, {
        jenis: 'TERIMA',
        coa: COA,
        memuat: false,
      }),
    );

    expect(html).not.toContain('data-testid="sisa-piutang"');
    expect(html).not.toContain('Sisa piutang (1050)');
  });

  it('form Bayar Utang tetap hanya menampilkan sisa utang 2060', () => {
    const html = renderToStaticMarkup(
      createElement(FormTransaksiTerpandu, {
        jenis: 'BAYAR_UTANG',
        coa: COA,
        memuat: false,
      }),
    );

    expect(html).toContain('data-testid="sisa-utang-usaha"');
    expect(html).not.toContain('data-testid="sisa-piutang"');
  });
});
