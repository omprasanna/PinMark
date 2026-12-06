import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      html2canvas: resolve(rootDir, 'src/utils/emptyOptionalStub.ts'),
      canvg: resolve(rootDir, 'src/utils/emptyOptionalStub.ts'),
      dompurify: resolve(rootDir, 'src/utils/emptyOptionalStub.ts'),
    },
  },
  build: {
    outDir: 'dist/.pages',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: {
        popup: resolve(rootDir, 'popup.html'),
        editor: resolve(rootDir, 'editor.html'),
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
});
