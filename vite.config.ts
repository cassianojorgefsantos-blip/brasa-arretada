import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'es2022', chunkSizeWarningLimit: 700, rolldownOptions: { input: { site: 'index.html', painel: 'painel/index.html' } } },
  server: { proxy: { '/api': 'http://localhost:3001' } }, // só usado com VITE_PAINEL=api
});
