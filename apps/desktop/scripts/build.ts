import { mkdir, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readMark, writeIcon } from '@rezics/brand-tools';
import { nativePageStyles, readPageFont } from '@rezics/brand-tools/native-page';
import { windowIcon } from '../src/identity';

const desktopRoot = resolve(import.meta.dirname, '..');
const output = resolve(desktopRoot, '.temp/app');
const development = process.argv.includes('--dev');
const origins = development
  ? {
      webOrigin: developmentOrigin('REZICS_DESKTOP_WEB_ORIGIN', 'http://127.0.0.1:3000'),
      authOrigin: developmentOrigin('REZICS_DESKTOP_AUTH_ORIGIN', 'http://127.0.0.1:4200'),
    }
  : undefined;

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

await Promise.all([
  bundle('main.ts', 'main.mjs', 'node', 'esm'),
  bundle('preload.ts', 'preload.cjs', 'node', 'cjs'),
  bundle('offline-book-preload.ts', 'offline-book-preload.cjs', 'node', 'cjs'),
  bundle('shell.ts', 'shell.js', 'browser', 'esm'),
  buildOfflineReader(),
  writeIcon('rezics', resolve(output, windowIcon), 512),
  Bun.write(
    resolve(output, 'shell.html'),
    (await readFile(resolve(desktopRoot, 'src/shell.html'), 'utf8')).replace(
      '{{REZICS_MARK}}',
      readMark('rezics').toString(),
    ),
  ),
  Bun.write(
    resolve(output, 'shell.css'),
    nativePageStyles('file') + (await readFile(resolve(desktopRoot, 'src/shell.css'), 'utf8')),
  ),
  Bun.write(resolve(output, 'manrope.woff2'), readPageFont()),
  ...(origins ? [Bun.write(resolve(output, 'origins.json'), JSON.stringify(origins))] : []),
]);

async function buildOfflineReader(): Promise<void> {
  const web = resolve(desktopRoot, '../web');
  const child = Bun.spawn(
    [
      process.execPath,
      'run',
      '--bun',
      'vite',
      'build',
      '--config',
      'vite.mobile-offline.config.ts',
      '--outDir',
      resolve(output, 'offline-reader'),
    ],
    { cwd: web, stdout: 'inherit', stderr: 'inherit' },
  );
  if ((await child.exited) !== 0) throw new Error('Could not build the packaged Web reader.');
}

function developmentOrigin(variable: string, fallback: string): string {
  const value = process.env[variable] ?? fallback;
  if (!/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?\/?$/u.test(value)) {
    throw new Error(`${variable} must be a loopback HTTP or HTTPS origin.`);
  }
  return new URL(value).origin;
}

async function bundle(source: string, name: string, target: 'node' | 'browser', format: 'cjs' | 'esm'): Promise<void> {
  const result = await Bun.build({
    entrypoints: [resolve(desktopRoot, 'src', source)],
    target,
    format,
    external: ['electron'],
    sourcemap: development ? 'inline' : 'none',
  });
  const entry = result.outputs.find((file) => file.kind === 'entry-point');
  if (!result.success || !entry) throw new AggregateError(result.logs, `Could not bundle ${source}.`);
  await Bun.write(resolve(output, name), entry);
}
