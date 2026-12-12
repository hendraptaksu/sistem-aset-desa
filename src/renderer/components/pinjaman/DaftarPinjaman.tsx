import type { Pinjaman } from '../../../core/types.js';
import { formatRp, formatTanggal } from '../../../utils/format.js';
import {
  alasanTombolNonaktif,
  Badge,
  Button,
  Card,
  ErrorBox,
  Field,
  Select,
  TextInput,
} from '../ui.js';
import {
  ANOTASI_POKOK_LUNAS_BUNGA_BELUM,
  PILIHAN_FILTER_PINJAMAN,
  pinjamanDibatalkan,
  statusPinjaman,
  type FilterStatusPinjaman,
} from './bantuan.js';

export type DaftarPinjamanProps = {
  list: Pinjaman[];
  /** Baris yang lolos filter status + pencarian kreditur (UI-PJ07). */
  tampil: Pinjaman[];
  memuatDaftar: boolean;
  errDaftar: string | null;
  daftarSiap: boolean;
  filterStatus: FilterStatusPinjaman;
  cari: string;
  sibukAksiDaftar: boolean;
  mutasiPinjamanId: string;
  labelAkun: (kode: string) => string;
  /** UI-PJ07: membuka drill-down detail, bukan expand baris. */
  onBukaDetail: (id: string) => void;
  onUbahFilter: (filter: FilterStatusPinjaman) => void;
  onUbahCari: (cari: string) => void;
  onPilihKartuHutang: (id: string) => void;
  /** UI-PJ02: CTA di empty state membuka wizard catat pinjaman. */
  onCatatBaru: () => void;
};

/**
 * UI-PJ07 — daftar pinjaman tanpa expand inline. Baris hanya memuat ringkasan
 * dan tombol "Buka detail"; jadwal, riwayat, dan aksi sensitif hidup di
 * `DetailPinjaman`.
 */
export function DaftarPinjaman({
  list,
  tampil,
  memuatDaftar,
  errDaftar,
  daftarSiap,
  filterStatus,
  cari,
  sibukAksiDaftar,
  mutasiPinjamanId,
  labelAkun,
  onBukaDetail,
  onUbahFilter,
  onUbahCari,
  onPilihKartuHutang,
  onCatatBaru,
}: DaftarPinjamanProps) {
  const jumlahTeks =
    tampil.length === list.length
      ? `${tampil.length} pinjaman`
      : `${tampil.length} dari ${list.length} pinjaman`;

  return (
    <Card>
      {/* UI-PJ07: filter menempel di kanan judul hanya saat layar cukup lebar
          (`2xl`). Di bawahnya filter berada di barisnya sendiri agar lebar
          teks jumlah yang berubah tidak pernah memindahkan baris filter. */}
      <div className="mb-3 flex flex-col gap-3 2xl:flex-row 2xl:items-start 2xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">Daftar Pinjaman LPD</h2>
            {/* UI-A14: jumlah pinjaman hanya diklaim setelah daftar termuat.
                UI-PJ07: angka mengikuti filter/pencarian yang aktif. Badge
                duduk di baris judul (pola kartu ringkasan) agar tidak perlu
                disejajarkan dengan tinggi kontrol filter. */}
            <Badge tone="stone">
              {memuatDaftar ? 'Memuat…' : errDaftar ? '—' : jumlahTeks}
            </Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            Sisa pokok dihitung dari sisa pokok awal dikurangi pokok
            yang sudah dibayar menurut jurnal. Jadwal adalah rencana, bukan saldo.
            Buka detail untuk melihat jadwal, riwayat, dan tindakan pinjaman.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2 2xl:shrink-0 2xl:flex-nowrap">
          <Field label="Filter status pinjaman" className="w-40 shrink-0">
            <Select
              aria-label="Filter status pinjaman"
              value={filterStatus}
              onChange={(e) => onUbahFilter(e.target.value as FilterStatusPinjaman)}
            >
              {PILIHAN_FILTER_PINJAMAN.map((pilihan) => (
                <option key={pilihan.id} value={pilihan.id}>
                  {pilihan.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cari kreditur" className="w-48 shrink-0">
            <TextInput
              type="search"
              value={cari}
              placeholder="Nama kreditur/LPD"
              onChange={(e) => onUbahCari(e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[15px]">
          {/* UI-A21: caption sr-only tanpa mengubah tampilan. */}
          <caption className="sr-only">Daftar pinjaman dan sisa pokok</caption>
          <thead>
            <tr className="border-b text-stone-500">
              <th scope="col" className="py-2 pr-3">Tanggal mulai</th>
              <th scope="col" className="py-2 pr-3">Kreditur / LPD</th>
              <th scope="col" className="py-2 pr-3">Kas</th>
              {/* T-PJ05: mode BERJALAN mengisi kolom ini dengan sisa awal,
                  jadi header menyebut keduanya. */}
              <th scope="col" className="py-2 pr-3 text-right">
                Pokok awal / sisa
              </th>
              <th scope="col" className="py-2 pr-3 text-right">Sisa awal</th>
              <th scope="col" className="py-2 pr-3 text-right">Sisa pokok</th>
              <th scope="col" className="py-2 pr-3">Sumber jurnal</th>
              <th scope="col" className="py-2">Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {memuatDaftar && (
              <tr>
                <td colSpan={8} className="py-4 text-center text-stone-500">
                  Memuat daftar pinjaman…
                </td>
              </tr>
            )}
            {!memuatDaftar && errDaftar && (
              <tr>
                <td colSpan={8} className="py-2">
                  {/* UI-A14: gagal muat daftar tampil di kartu ini sendiri,
                      bukan di kartu form. */}
                  <ErrorBox msg={errDaftar} />
                </td>
              </tr>
            )}
            {daftarSiap && tampil.map((p) => {
              const pinjamanBatal = pinjamanDibatalkan(p);
              const status = statusPinjaman(p);
              return (
                // UI-A26: pinjaman dibatalkan direduksi seluruh barisnya
                // (pola opacity seperti tabel laporan lain); badge
                // DIBATALKAN tetap terbaca.
                <tr
                  key={p.id}
                  className={`border-b align-top last:border-0 ${
                    pinjamanBatal ? 'opacity-60' : ''
                  }`}
                >
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {formatTanggal(p.tanggal_mulai)}
                  </td>
                  <td className="py-2 pr-3">
                    <div className="font-semibold">{p.kreditur}</div>
                    {status.status !== 'Aktif' && (
                      <Badge tone={status.status === 'Lunas' ? 'stone' : 'red'}>
                        {status.status}
                      </Badge>
                    )}
                    {status.pokokLunasBungaBelum && (
                      <div className="mt-1 text-helper text-amber-800">
                        {ANOTASI_POKOK_LUNAS_BUNGA_BELUM}
                      </div>
                    )}
                    {p.catatan && (
                      <div className="text-helper text-stone-500">{p.catatan}</div>
                    )}
                  </td>
                  <td className="py-2 pr-3">{labelAkun(p.akun_kas)}</td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">
                    {formatRp(p.pokok_awal)}
                    {/* T-PJ05: untuk mode BERJALAN, kolom ini berisi sisa
                        awal (bukan pokok awal semula); beri anotasi teks
                        agar tidak menyesatkan, bukan hanya warna. */}
                    {!p.jurnal_pencairan_id && (
                      <div className="text-helper font-normal text-stone-500">
                        sisa awal, bukan pokok awal
                      </div>
                    )}
                  </td>
                  {/* "Sisa awal" pinjaman dibatalkan bukan angka yang masih
                      berlaku — tampilkan abu/netral agar tidak dibaca
                      sebagai saldo aktif. */}
                  <td
                    className={
                      pinjamanBatal
                        ? 'py-2 pr-3 text-right whitespace-nowrap text-stone-500'
                        : 'py-2 pr-3 text-right whitespace-nowrap'
                    }
                  >
                    {formatRp(p.sisa_pokok_awal)}
                  </td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">
                    {formatRp(p.outstanding ?? p.sisa_pokok_awal)}
                  </td>
                  <td className="py-2 pr-3">
                    <Badge tone={p.jurnal_pencairan_id ? 'green' : 'amber'}>
                      {p.jurnal_pencairan_id ? 'Dari pencairan' : 'Dari saldo awal'}
                    </Badge>
                    <div className="mt-1 text-helper text-stone-500">
                      {p.jurnal_pencairan_id
                        ? 'Jurnal pencairan otomatis'
                        : 'tanpa jurnal pencairan'}
                    </div>
                    {p.jurnal_batal_id && (
                      <div className="mt-1 text-helper text-stone-500">
                        Sudah ada jurnal balik
                      </div>
                    )}
                  </td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-1">
                      <Button
                        variant="ghost"
                        disabled={sibukAksiDaftar}
                        title={alasanTombolNonaktif({ sibuk: sibukAksiDaftar })}
                        onClick={() => onBukaDetail(p.id)}
                      >
                        Buka detail
                      </Button>
                      {/* UI-A07: tombol pinjaman yang kartunya sedang
                          tampil disorot agar jelas kartu milik baris mana;
                          pilihan lain otomatis kembali ke ghost. */}
                      <Button
                        variant={mutasiPinjamanId === p.id ? 'primary' : 'ghost'}
                        disabled={sibukAksiDaftar}
                        title={alasanTombolNonaktif({ sibuk: sibukAksiDaftar })}
                        onClick={() => onPilihKartuHutang(p.id)}
                      >
                        Kartu utang
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {daftarSiap && list.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-stone-500">
                  <p>Belum ada pinjaman LPD.</p>
                  <Button className="mt-3" onClick={onCatatBaru}>
                    Catat Pinjaman Baru
                  </Button>
                </td>
              </tr>
            )}
            {daftarSiap && list.length > 0 && tampil.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-stone-500">
                  Tidak ada pinjaman yang cocok dengan filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
