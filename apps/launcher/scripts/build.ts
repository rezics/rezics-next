import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, rm } from 'node:fs/promises';
import { build } from 'vite';

const output = '.temp/app';
const debug = process.argv.includes('--debug');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

await Promise.all([
  ...(debug && process.argv.includes('--desktop-only') ? [] : [build()]),
  promisify(execFile)('node', ['scripts/icons.mjs']),
  buildDesktop('src/main/main.ts', `${output}/main.mjs`, 'esm'),
  buildDesktop('src/main/preload.ts', `${output}/preload.cjs`, 'cjs'),
  buildDesktop('../../packages/launcher-core/src/extensions/provider-child.ts', `${output}/provider-child.cjs`, 'cjs'),
  ...(process.platform === 'linux'
    ? [buildDesktop('scripts/rename-directory.ts', `${output}/rename-directory.mjs`, 'esm', 'bun')]
    : []),
]);

if (debug) await Bun.write(output + '/debug-check.json', JSON.stringify({ debug: true }));

async function buildDesktop(
  entrypoint: string,
  output: string,
  format: 'cjs' | 'esm',
  target: 'node' | 'bun' = 'node',
) {
  const result = await Bun.build({
    entrypoints: [entrypoint],
    target,
    format,
    external: ['electron'],
    sourcemap: debug ? 'inline' : 'none',
    define: { __REZICS_LAUNCHER_DEBUG__: JSON.stringify(debug) },
  });
  const bundle = result.outputs.find((file) => file.kind === 'entry-point');
  if (!result.success || !bundle) throw new AggregateError(result.logs, `Could not bundle ${entrypoint}.`);
  await Bun.write(output, bundle);
}
