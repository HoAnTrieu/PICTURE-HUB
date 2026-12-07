import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'src',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../dist-admin',
    emptyOutDir: true,
    assetsDir: 'assets',
    target: 'chrome130',
    sourcemap: false,
  },
  server: { port: 5173, strictPort: true },
});
