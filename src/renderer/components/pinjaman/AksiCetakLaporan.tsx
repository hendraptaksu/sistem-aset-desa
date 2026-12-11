import { useRef, useState } from 'react';
import { api, strToB64 } from '../../lib/api.js';
import {
  KOP_DEFAULT,
  wrapPrintDocument,
} from '../../../features/export/workbooks.js';
import { kopDariPengaturan, type KopOrganisasi } from '../../../core/pengaturan.js';
import { pesanError } from '../../../utils/pesanError.js';
import { Button, ErrorBox } from '../ui.js';
import { Toast } from '../Toast.js';
import { PratinjauHtmlModal } from '../PratinjauHtmlModal.js';

/**
 * T-PJ02: aksi Pratinjau Cetak + Simpan PDF untuk laporan pinjaman.
 * Body dibangun builder HTML murni di `workbooks.ts`; kop diambil dari
 * pengaturan saat aksi dijalankan (fallback `KOP_DEFAULT`). Pratinjau memakai
 * `PratinjauHtmlModal`; PDF disimpan lewat IPC `file:save-pdf`.
 */
export function AksiCetakLaporan({
  judul,
  namaDasar,
  nonaktif,
  alasanNonaktif,
  buatBody,
}: {
  judul: string;
  namaDasar: string;
  nonaktif: boolean;
  alasanNonaktif?: string;
  buatBody: (kop: KopOrganisasi) => string;
}) {
  const [sibuk, setSibuk] = useState<'pratinjau' | 'pdf' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pratinjau, setPratinjau] = useState<string | null>(null);
  const busyRef = useRef(false);
  const nonaktifSemua = nonaktif || sibuk !== null;

  async function kopSaatIni(): Promise<KopOrganisasi> {
    try {
      return kopDariPengaturan(await api.pengaturanGet());
    } catch {
      return KOP_DEFAULT;
    }
  }

  async function bukaPratinjau(): Promise<void> {
    if (nonaktifSemua || busyRef.current) return;
    busyRef.current = true;
    setErr(null);
    setInfo(null);
    setSibuk('pratinjau');
    try {
      const kop = await kopSaatIni();
      setPratinjau(buatBody(kop));
    } catch (e) {
      setErr(
        pesanError(
          e,
          'Gagal membuat pratinjau cetak. Coba lagi; bila tetap gagal, hubungi pendamping.',
        ),
      );
    } finally {
      busyRef.current = false;
      setSibuk(null);
    }
  }

  async function simpanPdf(): Promise<void> {
    if (nonaktifSemua || busyRef.current) return;
    busyRef.current = true;
    setErr(null);
    setInfo(null);
    setSibuk('pdf');
    try {
      const kop = await kopSaatIni();
      const html = wrapPrintDocument(judul, buatBody(kop), { autoPrint: false });
      const hasil = await api.savePdf({
        htmlB64: strToB64(html),
        defaultName: `${namaDasar}.pdf`,
      });
      setInfo(
        hasil.saved ? `Tersimpan\n${hasil.path}` : 'Penyimpanan dibatalkan.',
      );
    } catch (e) {
      setErr(
        pesanError(
          e,
          'Gagal menyiapkan dokumen PDF. Coba lagi; bila tetap gagal, hubungi pendamping.',
        ),
      );
    } finally {
      busyRef.current = false;
      setSibuk(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          disabled={nonaktifSemua}
          title={nonaktifSemua ? alasanNonaktif : undefined}
          onClick={() => void bukaPratinjau()}
        >
          {sibuk === 'pratinjau' ? 'Menyiapkan pratinjau…' : 'Pratinjau Cetak'}
        </Button>
        <Button
          variant="ghost"
          disabled={nonaktifSemua}
          title={nonaktifSemua ? alasanNonaktif : undefined}
          onClick={() => void simpanPdf()}
        >
          {sibuk === 'pdf' ? 'Menyiapkan PDF…' : 'Simpan PDF'}
        </Button>
      </div>
      {info && (
        <Toast
          pesan={info}
          onTutup={() => setInfo(null)}
          testId="cetak-laporan-toast"
        />
      )}
      <ErrorBox msg={err} />
      {pratinjau !== null && (
        <PratinjauHtmlModal
          judul={judul}
          body={pratinjau}
          onClose={() => setPratinjau(null)}
        />
      )}
    </div>
  );
}
