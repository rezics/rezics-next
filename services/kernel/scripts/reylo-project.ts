import { createHash } from 'node:crypto';
import { readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Writes the Reylo project file that points every analysis at `analysisUrl`, in `directory`, which then holds `reylo/.cache/`.
 * Reylo keys its entries by database name, so analysing in each file's own copy re-describes every statement there.
 */
export function writeReyloProject(directory: string, analysisUrl: string): string {
  const file = resolve(directory, '.reylo.yaml');
  writeFileSync(file, `direct_url: ${JSON.stringify(analysisUrl)}\n`);
  return file;
}

/** Populate the same analysis entries used by the Bun loader and TypeScript mapper. */
export function reyloAnalysisCommand(files: readonly string[]): [string, ...string[]] {
  return [
    process.execPath,
    '--preload',
    'reylo/register',
    '-e',
    `import { join, resolve } from 'node:path';
for (const file of process.argv.slice(1)) await import(resolve(file));`,
    ...files,
  ];
}

/** Reylo hashes an empty server name when the compiler or test process reads its project offline. */
export function rekeyEntries(queries: string, database: URL | null): void {
  const identity = database ? `${database.protocol}//${database.username}@${database.host}${database.pathname}` : '';
  const server = createHash('sha256').update(identity).digest('hex').slice(0, 16);
  let names: string[];
  try {
    names = readdirSync(queries);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return;
    throw error;
  }
  for (const name of names.sort()) {
    const match = /^([0-9a-f]{32})-([0-9a-f]{16})\.json$/.exec(name);
    if (match && match[2] !== server) renameSync(join(queries, name), join(queries, `${match[1]}-${server}.json`));
  }
}
