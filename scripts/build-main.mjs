import { build } from 'esbuild';
import fs from 'node:fs';

const common = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  sourcemap: false,
  packages: 'external',
  external: ['electron'],
  logLevel: 'warning',
  legalComments: 'none',
};

fs.mkdirSync('dist-electron', { recursive: true });

await build({
  ...common,
  entryPoints: ['electron/main/index.ts'],
  outfile: 'dist-electron/main.js',
});

await build({
  ...common,
  entryPoints: ['electron/preload/index.ts'],
  outfile: 'dist-electron/preload.js',
});

await build({
  ...common,
  entryPoints: ['electron/preload/wizard.ts'],
  outfile: 'dist-electron/wizard-preload.js',
});

console.log('Main + preload built.');
