import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { checkImmutableAssets } from '../scripts/immutable-assets.ts';

const asset = (fileName: string) => ({ type: 'asset', fileName }) as const;
const generatedChunk = {
  type: 'chunk',
  fileName: 'assets/index-DL78kaX3.js',
  preliminaryFileName: 'assets/index-!~{001}~.js',
} as const;

test('the immutable rule covers only generated production assets', () => {
  const rules = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  expect(rules).toEqual(['/assets/*', 'Cache-Control: public, max-age=31536000, immutable']);
  checkImmutableAssets(
    [
      generatedChunk,
      asset('assets/maplibre-gl-worker-BfbughZS.js'),
      asset('assets/archive.worker-DgYuM__7.js'),
      asset('assets/epub.worker-HgYv-01_.js'),
      asset('assets/manuscript-epub.worker-iV4pM5Ji.js'),
      asset('assets/manuscript-intake.worker-1By_2m-j.js'),
      asset('assets/styles-0Abcd_1-.css'),
      asset('assets/noto-sans-v9BfGOqr.woff2'),
      asset('assets/photo-BKuVAwL-.webp'),
      asset('assets/layout-MUjDe_Zm.wasm'),
      asset('assets/share-font-traditional-58f375b6ba2a0a80.woff2'),
      asset('studio-offline/index.html'),
      asset('favicon.svg'),
    ],
    false,
  );
});

test('a fixed filename or a copied public file cannot inherit a year of freshness', () => {
  for (const name of [
    'app.js',
    'styles.css',
    'index.html',
    'shared.png',
    'data-DL78kaX3.json',
    'inner/app-DL78kaX3.js',
    'maplibre-gl-worker.js',
    'archive.worker.js',
    'epub.worker.js',
    'manuscript-epub.worker.js',
    'manuscript-intake.worker.js',
    'unregistered.worker-DgYuM__7.js',
  ])
    expect(() => checkImmutableAssets([asset('assets/' + name)], false)).toThrow('Unversioned');
  const fixed = {
    ...generatedChunk,
    fileName: 'assets/site-settings.js',
    preliminaryFileName: 'assets/site-settings.js',
  };
  expect(() => checkImmutableAssets([fixed], false)).toThrow('Unversioned');
  expect(() => checkImmutableAssets([asset(fixed.fileName)], false)).toThrow('Unversioned');
  expect(() => checkImmutableAssets([generatedChunk], true)).toThrow('public/assets');
});
