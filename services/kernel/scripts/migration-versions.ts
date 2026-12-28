import { createHash } from 'node:crypto';
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const MIGRATION_HEADER_LIMIT_BYTES = 512;
const DBMATE_UP_MARKER = /^-- migrate:up(?:[ \t]+transaction:(?:true|false))?[ \t]*\r?$/m;
const kernelDirectory = resolve(import.meta.dir, '..');

function migrationUpMarkerProblem(file: string, directory: string): string | undefined {
  const descriptor = openSync(isAbsolute(file) ? file : resolve(directory, file), 'r');
  try {
    const size = fstatSync(descriptor).size;
    const bytesToRead = Math.min(size, MIGRATION_HEADER_LIMIT_BYTES);
    const header = Buffer.allocUnsafe(bytesToRead);
    const bytesRead = readSync(descriptor, header, 0, bytesToRead, 0);
    let text = header.toString('utf8', 0, bytesRead);
    const exceedsHeaderLimit = size > MIGRATION_HEADER_LIMIT_BYTES;
    if (exceedsHeaderLimit) {
      const lastLineBreak = text.lastIndexOf('\n');
      text = lastLineBreak < 0 ? '' : text.slice(0, lastLineBreak + 1);
    }
    if (DBMATE_UP_MARKER.test(text)) return undefined;
    if (exceedsHeaderLimit) {
      return (
        `${file}: no dbmate up marker found within the first ${MIGRATION_HEADER_LIMIT_BYTES} bytes; ` +
        `move \`-- migrate:up\` into that header window or increase the scan bound`
      );
    }
    return `${file}: missing dbmate up marker; add \`-- migrate:up\` before the up SQL`;
  } finally {
    closeSync(descriptor);
  }
}

/** Refuse future or duplicate versions and migrations without a readable dbmate up marker. */
export function validateMigrationVersions(migrationFiles: string[], now: Date, directory = kernelDirectory): void {
  const latestAllowed = new Date(now.getTime() + 5 * 60 * 1000).toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const versions = new Map<string, string[]>();
  const futureFiles: string[] = [];
  const migrationHeaderProblems: string[] = [];

  for (const file of migrationFiles) {
    const headerProblem = migrationUpMarkerProblem(file, directory);
    if (headerProblem) migrationHeaderProblems.push(headerProblem);

    const name = file.split(/[\\/]/).at(-1) ?? file;
    const version = name.match(/^(\d+)_/)?.[1];
    if (!version) continue;

    const files = versions.get(version) ?? [];
    files.push(file);
    versions.set(version, files);

    if (/^\d{14}$/.test(version) && version > latestAllowed) futureFiles.push(file);
  }

  const problems = [
    ...futureFiles.map((file) => `${file}: migration version is later than the current UTC time plus five minutes`),
    ...migrationHeaderProblems,
    ...Array.from(versions)
      .filter(([, files]) => files.length > 1)
      .map(([version, files]) => `version ${version} is used by ${files.join(', ')}`),
  ];
  if (problems.length) {
    throw new Error(
      `Migration version check failed:\n${problems.map((problem) => `- ${problem}`).join('\n')}\n` +
        'Name migrations with `date -u +%Y%m%d%H%M%S`.',
    );
  }
}

/** The Account and Platform jobs stage only these explicitly selected Kernel files. */
export function platformSharedMigrations(root: string): string[] {
  return parseSharedMigrations(readFileSync(resolve(root, '../platform/db/shared.txt'), 'utf8'));
}

export function parseSharedMigrations(contents: string): string[] {
  const shared = contents.trim().split('\n');
  const versions = new Set<string>();
  for (const path of shared) {
    const match = /^(?:(?:access|application_data)\/)?migrations\/(\d+)_[a-z0-9_]+\.sql$/.exec(path);
    if (!match || versions.has(match[1]!)) throw new Error(`Invalid shared Platform migration entry: ${path}`);
    versions.add(match[1]!);
  }
  return shared;
}

/** Exact SQL inputs, independent of checkout location. Derived database caches also bind the image. */
export function migrationFingerprint(files: readonly string[], root: string, image?: string): string {
  const hash = createHash('sha256');
  if (image !== undefined) hash.update(image).update('\0');
  for (const file of [...files].sort()) {
    const path = resolve(root, file);
    hash.update(relative(root, path).split(sep).join('/')).update('\0').update(readFileSync(path)).update('\0');
  }
  return hash.digest('hex');
}

/** Validate each file once. The compiler combines Main and Auth, and Platform reuses selected Main files. */
export function validateKernelMigrationVersions(kernelDirectory: string, now: Date) {
  const scan = (pattern: string) => new Bun.Glob(pattern).scanSync({ cwd: kernelDirectory });
  const main = new Set(scan('db/**/migrations/*.sql'));
  const auth = [...scan('../auth/db/migrations/*.sql')];
  const platform = [...scan('../platform/db/migrations/*.sql')];
  const shared = existsSync(resolve(kernelDirectory, '../platform/db'))
    ? platformSharedMigrations(kernelDirectory).map((path) => `db/${path}`)
    : [];
  for (const path of shared) {
    if (!main.has(path)) throw new Error(`Missing shared Platform migration: ${path}`);
  }
  validateMigrationVersions([...main, ...auth, ...platform], now, kernelDirectory);
  return { Main: [...main], Platform: [...shared, ...platform], Auth: auth };
}

if (import.meta.main) {
  const stores = validateKernelMigrationVersions(kernelDirectory, new Date());
  console.log('Main, Platform and Auth migration versions and up markers passed');
  for (const [store, files] of Object.entries(stores)) {
    console.log(`${store} migrations=${files.length} inputs-sha256=${migrationFingerprint(files, kernelDirectory)}`);
  }
}
