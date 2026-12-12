// Build renderer untuk mode demo web (tanpa Electron).
//
// Sengaja terpisah dari `electron.vite.config.ts` agar demo web tidak
// bergantung pada build main process/Electron. Output tetap ke `out/renderer`
// dan memakai CSP produksi yang sama dengan aplikasi desktop.

import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cspUntukMode, terapkanCsp } from './src/renderer/lib/csp';

function cspPlugin(): Plugin {
  return {
    name: 'pura-csp-html-web',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        return terapkanCsp(html, cspUntukMode(ctx.server ? 'development' : 'production'));
      },
    },
  };
}

export default defineConfig({
  root: 'src/renderer',
  // Path aset relatif agar HTML bisa disajikan dari root domain mana pun.
  base: './',
  plugins: [cspPlugin(), react(), tailwindcss()],
  build: {
    outDir: '../../out/renderer',
    emptyOutDir: true,
  },
  server: {
    port: 5174,
  },
});
