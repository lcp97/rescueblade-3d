/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// On GitHub Pages the game lives under /<repo-name>/; CI passes BASE_PATH.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { environment: 'node' },
});
