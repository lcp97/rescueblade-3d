/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { workerSource } from './scripts/service-worker.ts';
import { defineConfig, type Plugin } from 'vite';

/** Every file under `dir`, as paths relative to it with forward slashes. */
function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path, root) : [relative(root, path).split('\\').join('/')];
  });
}

/** Short fingerprint of a file; the service worker works out the same one from its stored copy. */
const fingerprint = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex').slice(0, 16);

/**
 * Emits sw.js next to index.html: a small service worker that stores the whole
 * game (code, page, sounds, levels, icons) on install, so the installed app
 * starts without a connection. Its cache name hashes every file, so each new
 * deploy fills a fresh cache and drops the old one; whatever did not change
 * is copied over from the old one instead of being downloaded again. The page
 * itself is fetched network-first, so a phone that is online picks the update
 * up. The music is large: each piece is stored the first time it is played.
 */
function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      // After the page is written: its fingerprint must be that of what is served.
      order: 'post',
      handler(_options, bundle) {
        const files: [string, string][] = [];
        for (const file of Object.keys(bundle).sort()) {
          if (file.endsWith('.map')) continue;
          const out = bundle[file];
          files.push([file, fingerprint(out.type === 'chunk' ? out.code : out.source)]);
          if (file === 'index.html') files.unshift(['./', files.at(-1)![1]]);
        }
        const later: [string, string][] = [];
        for (const file of listFiles(publicDir).sort()) {
          if (file === 'sw.js') continue;
          (file.startsWith('music/') ? later : files).push([file, fingerprint(readFileSync(join(publicDir, file)))]);
        }
        const cacheName = `rescueblade-${fingerprint(JSON.stringify([files, later])).slice(0, 12)}`;
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: workerSource(cacheName, files, later) });
      },
    },
  };
}

// On GitHub Pages the game lives under /<repo-name>/; CI passes BASE_PATH.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  plugins: [serviceWorker()],
  test: { environment: 'node' },
});
