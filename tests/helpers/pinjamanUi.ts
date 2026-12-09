import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Membaca seluruh sumber UI Pinjaman LPD sebagai satu string deterministik:
 * shell `PinjamanTab.tsx` diikuti file-file di `components/pinjaman/` yang
 * diurutkan menurut nama file. Test source-scanning memakai helper ini agar
 * tetap memindai komponen yang sudah dipecah per seksi.
 */
export function bacaPinjamanUi(): string {
  const shell = readFileSync(
    join(ROOT, 'src/renderer/components/PinjamanTab.tsx'),
    'utf8',
  );
  const dir = join(ROOT, 'src/renderer/components/pinjaman');
  const files = readdirSync(dir)
    .filter((nama) => nama.endsWith('.ts') || nama.endsWith('.tsx'))
    .sort();
  return [
    shell,
    ...files.map((nama) => readFileSync(join(dir, nama), 'utf8')),
  ].join('\n');
}
