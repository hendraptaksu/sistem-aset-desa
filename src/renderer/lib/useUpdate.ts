// Hook status pembaruan aplikasi. Menjaga satu sumber status untuk banner dan
// kartu Pengaturan, serta polling cepat saat memeriksa/mengunduh.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { StatusUpdate } from '../../core/update.js';
import { api } from './api.js';
import { pesanError } from '../../utils/pesanError.js';

type AksiUpdate = 'cek' | 'unduh' | 'pasang';

export type HasilUseUpdate = {
  status: StatusUpdate | null;
  error: string | null;
  sibuk: AksiUpdate | null;
  cek: () => Promise<void>;
  unduh: () => Promise<void>;
  pasang: () => Promise<void>;
};

export function useUpdate(): HasilUseUpdate {
  const [status, setStatus] = useState<StatusUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState<AksiUpdate | null>(null);
  const hidup = useRef(true);

  useEffect(() => {
    hidup.current = true;
    return () => {
      hidup.current = false;
    };
  }, []);

  const muat = useCallback(async () => {
    try {
      const s = await api.updateStatus();
      if (hidup.current) setStatus(s);
    } catch (e) {
      if (hidup.current) setError(pesanError(e, 'Status pembaruan tidak bisa dimuat.'));
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  // Polling ringan: 1 detik saat proses berjalan, 20 detik saat diam agar
  // banner tetap muncul setelah cek otomatis di main.
  useEffect(() => {
    const cepat = status?.jenis === 'memeriksa' || status?.jenis === 'mengunduh';
    const t = setInterval(() => void muat(), cepat ? 1000 : 20_000);
    return () => clearInterval(t);
  }, [muat, status?.jenis]);

  const jalankan = useCallback(
    async (aksi: AksiUpdate, fn: () => Promise<StatusUpdate>) => {
      if (sibuk) return;
      setSibuk(aksi);
      setError(null);
      try {
        const s = await fn();
        if (hidup.current && s) setStatus(s);
      } catch (e) {
        if (hidup.current) setError(pesanError(e, 'Pembaruan gagal diproses.'));
      } finally {
        if (hidup.current) setSibuk(null);
      }
    },
    [sibuk],
  );

  const cek = useCallback(() => jalankan('cek', api.updateCek), [jalankan]);
  const unduh = useCallback(() => jalankan('unduh', api.updateUnduh), [jalankan]);
  const pasang = useCallback(() => jalankan('pasang', api.updatePasang), [jalankan]);

  return { status, error, sibuk, cek, unduh, pasang };
}
