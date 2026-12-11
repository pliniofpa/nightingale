import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import legacy from '@vitejs/plugin-legacy';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { phoneTranslations } from './phone-build';

const host = process.env.TAURI_DEV_HOST;
const hasHost = typeof host === 'string' && host !== '';

const buildRoots: Record<string, string | undefined> = {
  android: path.resolve(__dirname, 'android'),
  phone: path.resolve(__dirname, 'android-remote'),
};
const buildOutputs: Record<string, string> = {
  android: 'dist-android',
  phone: 'dist-android/phone',
};

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  root: buildRoots[mode],
  build: {
    cssTarget: mode === 'android' ? 'chrome109' : undefined,
    outDir: path.resolve(__dirname, buildOutputs[mode] ?? 'dist'),
    rolldownOptions:
      mode === 'phone'
        ? { output: { entryFileNames: 'main.js', assetFileNames: 'style.css' } }
        : undefined,
    emptyOutDir: true,
  },
  plugins: [
    react(),
    mode === 'phone' && phoneTranslations(),
    tailwindcss(),
    mode === 'android' &&
      legacy({
        modernTargets: ['chrome >= 109'],
        modernPolyfills: ['es.array.to-sorted'],
        renderLegacyChunks: false,
      }),
  ],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: hasHost ? host : false,
    hmr: hasHost
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ['**/src-tauri/**'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}));
