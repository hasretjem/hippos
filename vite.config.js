import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Hippos yapım numarası: canlıya her alışta değişir. Açık ekranlar /surum.json'a bakıp yeni sürümü
// fark eder, siteye eski bilgi yazmayı bırakır ve boşta kendini yeniler (src/services/surum.js).
const SURUM = String(Date.now());
const surumDosyasi = {
  name: 'hippos-surum',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'surum.json', source: JSON.stringify({ surum: SURUM }) });
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), surumDosyasi],
  define: { __HIPPOS_SURUM__: JSON.stringify(SURUM) },
  server: {
    host: '0.0.0.0', // Codespaces dış erişimi için şart
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  }
})