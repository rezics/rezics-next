import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

// Vite's generated names end in its eight-character digest. The share-card renderer emits its own SHA-256 prefix.
const generated = /^assets\/[^/]+-[\w-]{8}\.(?:m?js|css|woff2?|webp|svg|wasm)$/;
// Vite emits these workers as assets, including the video producer's nested AAC worker.
const generatedWorker =
  /^assets\/(?:maplibre-gl-worker|(?:archive|epub|manuscript-epub|manuscript-intake|producer|mediabunny-aac-encoder)\.worker)-[\w-]{8}\.js$/;
const videoProducerNotice = /^assets\/NOTICE-[\w-]{8}\.txt$/;
const shareFont = /^assets\/share-font-[a-z]+-[a-f0-9]{16}\.woff2$/;

type GeneratedFile = {
  fileName: string;
} & ({ type: 'asset' } | { type: 'chunk'; preliminaryFileName: string });

/** Static asset headers are directory-wide, so a copied or unversioned file must never enter this directory. */
export function checkImmutableAssets(files: Iterable<GeneratedFile>, copied: boolean) {
  if (copied) throw new Error('public/assets is reserved for generated Web assets. Put unversioned files outside it.');
  for (const output of files) {
    const file = output.fileName;
    if (!file.startsWith('assets/')) continue;
    // An explicitly named chunk can resemble an eight-character digest without a bundler hash placeholder.
    if (output.type === 'chunk' && file === output.preliminaryFileName)
      throw new Error(`Unversioned Web chunk under the immutable cache rule: ${file}`);
    if (output.type === 'asset' && /\.m?js$/.test(file) && !generatedWorker.test(file))
      throw new Error(`Unversioned script asset outside the generated chunk graph: ${file}`);
    if (!generated.test(file) && !shareFont.test(file) && !videoProducerNotice.test(file))
      throw new Error(`Unversioned or unknown Web asset under the immutable cache rule: ${file}`);
  }
}

export function immutableAssets(publicDir: string): Plugin {
  return {
    name: 'web-immutable-assets',
    apply: 'build',
    enforce: 'post',
    writeBundle(_options, bundle) {
      if (this.environment.name === 'client')
        checkImmutableAssets(Object.values(bundle), existsSync(join(publicDir, 'assets')));
    },
  };
}
