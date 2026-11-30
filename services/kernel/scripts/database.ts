import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workerLocalContainerError } from '../../../scripts/stack-run.ts';
import { cgroupArgs, containerMemoryArgs } from './search.ts';
export { validateMigrationVersions } from './migration-versions.ts';

const directory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const POSTGRES_IMAGE = 'postgres:19.0@sha256:4ea94de574c17f0372722806c949757050fbb1cd7648410fe45d6bba275cc00e';
// src/events/effects.ts launches DBOS on this schema.
const DBOS_SCHEMA = 'dbos';
const container = process.env.KERNEL_DATABASE_CONTAINER ?? 'rezics-kernel-dev';
const volume = process.env.KERNEL_DATABASE_VOLUME ?? container;
const port = Number(process.env.KERNEL_DATABASE_PORT ?? '54329');

function command(
  program: string,
  args: string[],
  options: { input?: string; env?: NodeJS.ProcessEnv; cwd?: string; maxBuffer?: number } = {},
): string {
  const result = spawnSync(program, args, {
    cwd: options.cwd ?? directory,
    encoding: 'utf8',
    input: options.input,
    env: { ...process.env, ...options.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: options.maxBuffer,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${program} ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

function databaseUrl(databasePort: number): string {
  return `postgres://rezics:rezics@127.0.0.1:${databasePort}/rezics?sslmode=disable`;
}

/** Keep these secrets stable across restarts; a new route key would orphan receipts of retried creates. */
export function developmentEnv(existing: string, url: string, freshDatabase = false): string {
  const lines = existing.split('\n');
  if (lines.at(-1) === '') lines.pop();
  let hasDatabaseUrl = false;
  let hasRouteKey = false;
  let hasSessionKeys = false;
  let hasRatingCounterSecret = false;
  const defaults: Record<string, string> = {
    KERNEL_SEARCH_PREFIX: `local-${randomBytes(12).toString('hex')}-`,
    KERNEL_RECEIPT_KEYS: `1:${randomBytes(32).toString('base64url')}`,
    KERNEL_WRITE_RATE_SECRET: randomBytes(32).toString('base64url'),
    KERNEL_POOL_ACQUIRE_TIMEOUT_MS: '10000',
    KERNEL_WRITE_RATE_OVERRIDES: JSON.stringify({
      'new-account': { write: { maximum: 100000, seconds: 60 } },
      member: { write: { maximum: 100000, seconds: 60 } },
    }),
    AUTH_ISSUER: 'http://127.0.0.1:4200',
    AUTH_AUDIENCE: 'https://api.rezics.test',
    AUTH_JWKS_URL: 'http://127.0.0.1:4200/.well-known/jwks.json',
  };
  const updated = lines.map((line) => {
    if (freshDatabase && line.startsWith('KERNEL_SEARCH_PREFIX=')) {
      const prefix = defaults.KERNEL_SEARCH_PREFIX!;
      delete defaults.KERNEL_SEARCH_PREFIX;
      return `KERNEL_SEARCH_PREFIX=${prefix}`;
    }
    delete defaults[line.split('=')[0]!];
    if (line.startsWith('DATABASE_URL=')) {
      hasDatabaseUrl = true;
      return `DATABASE_URL=${url}`;
    }
    if (line.startsWith('KERNEL_ROUTE_KEY=')) hasRouteKey = true;
    if (line.startsWith('KERNEL_SESSION_KEYS=')) hasSessionKeys = true;
    if (line.startsWith('KERNEL_RATING_COUNTER_SECRET=')) hasRatingCounterSecret = true;
    return line;
  });
  if (!hasDatabaseUrl) updated.push(`DATABASE_URL=${url}`);
  if (!hasRouteKey) updated.push(`KERNEL_ROUTE_KEY=${randomBytes(32).toString('base64url')}`);
  if (!hasSessionKeys) updated.push(`KERNEL_SESSION_KEYS=1:${randomBytes(32).toString('base64url')}`);
  if (!hasRatingCounterSecret) updated.push(`KERNEL_RATING_COUNTER_SECRET=${randomBytes(32).toString('base64url')}`);
  for (const [name, value] of Object.entries(defaults)) updated.push(`${name}=${value}`);
  return `${updated.join('\n')}\n`;
}

function modules(root: string): string[] {
  const db = resolve(root, 'db');
  return readdirSync(db, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => {
      const migrations = resolve(db, entry.name, 'migrations');
      try {
        return statSync(migrations).isDirectory();
      } catch {
        return false;
      }
    })
    .map((entry) => {
      if (!/^[a-z][a-z0-9_]*$/.test(entry.name) || entry.name === 'migrations') {
        throw new Error(`Invalid database module name: ${entry.name}`);
      }
      return entry.name;
    })
    .sort();
}

export function moduleExtensionFiles(root = directory): string[] {
  return modules(root).flatMap((name) => {
    const relativeDirectory = `db/${name}/migrations`;
    return readdirSync(resolve(root, relativeDirectory), { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
      .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
      .filter((entry) =>
        /\bcreate\s+extension\b/i.test(
          readFileSync(resolve(root, relativeDirectory, entry.name), 'utf8').replace(/--[^\r\n]*/g, ''),
        ),
      )
      .map((entry) => `${relativeDirectory}/${entry.name}`);
  });
}

function dbmateBin(): string {
  return resolve(directory, 'node_modules/.bin/dbmate');
}

function migrationDirectories(root: string): string[] {
  return ['db/migrations', ...modules(root).map((name) => `db/${name}/migrations`)];
}

function dbmate(url: string, args: string[], root: string): string {
  return command(dbmateBin(), ['--url', url, '--no-dump-schema', ...args], { cwd: root });
}

/** Install or advance the SDK system schema. Extra repository indexes on those tables are left in place. */
export function installDbosSchema(url: string, root = directory): void {
  command(process.execPath, [resolve(directory, 'node_modules/.bin/dbos'), 'schema', url, '--schema', DBOS_SCHEMA], {
    cwd: root,
  });
}

function ensureDatabase(url: string, root: string): void {
  dbmate(url, ['wait'], root);
  try {
    dbmate(url, ['create'], root);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/already exists/i.test(message)) throw error;
  }
}

export function migrate(url: string, root = directory): void {
  ensureDatabase(url, root);
  installDbosSchema(url, root);
  dbmate(
    url,
    [...migrationDirectories(root).flatMap((path) => ['--migrations-dir', path]), '--migration-lock', 'up'],
    root,
  );
}

function readSchemaDumps(url: string, root: string, includeModules: boolean): Record<string, string> {
  const names = modules(root);
  const selections: Array<[string, string[]]> = [
    ['db/schema.sql', [...names, DBOS_SCHEMA].map((name) => `--exclude-schema=${name}`)],
  ];
  if (includeModules) {
    for (const name of names) selections.push([`db/${name}/schema.sql`, [`--schema=${name}`]]);
  }

  const container = process.env.KERNEL_DATABASE_CONTAINER;
  const database = new URL(url);
  if (container) {
    database.hostname = '127.0.0.1';
    database.port = '5432';
  }
  // All flags are built from validated module names. A SQL text dump cannot contain a NUL.
  // Reuse the same tool container for all selections, including direct TCP databases.
  const commands = selections.map(
    ([, flags]) => `pg_dump --schema-only --no-owner --no-privileges ${flags.join(' ')} "$PGDATABASE" && printf '\\000'`,
  );
  const envArgs = ['-e', 'PGPASSWORD=rezics', '-e', 'PGDATABASE'];
  const args = container
    ? ['exec', ...envArgs, container]
    : ['run', '--rm', '--network', 'host', ...envArgs, POSTGRES_IMAGE];
  const output = command('docker', [...args, 'sh', '-ec', commands.join(' &&\n')], {
    cwd: root,
    env: { PGDATABASE: database.href },
    maxBuffer: 64 * 1024 * 1024,
  });
  const parts = output.split('\0');
  if (parts.pop() !== '' || parts.length !== selections.length) throw new Error('Incomplete database schema dump');
  return Object.fromEntries(
    selections.map(([path], index) => [
      path,
      parts[index]!.split('\n')
        .filter((line) => !/^\\(?:un)?restrict\b/.test(line) && !/^-- Dumped (?:from|by)\b/.test(line))
        .join('\n'),
    ]),
  );
}

export function schemaDumps(url: string, root = directory): Record<string, string> {
  return readSchemaDumps(url, root, true);
}

export function schemaDump(url: string, root = directory): string {
  return readSchemaDumps(url, root, false)['db/schema.sql']!;
}

function docker(args: string[]): string {
  return command('docker', args);
}

const boundedPostgres = [
  '-c',
  'shared_buffers=32MB',
  '-c',
  'work_mem=2MB',
  '-c',
  'maintenance_work_mem=32MB',
  '-c',
  'huge_pages=off',
  '-c',
  'max_connections=50',
] as const;

/** Walk stacks cap anonymous memory and volume file cache so Postgres cannot fill the host run slice. */
export function databaseRunArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  return [
    'run',
    '-d',
    ...cgroupArgs(env),
    ...containerMemoryArgs(env.KERNEL_DATABASE_MEMORY, 'KERNEL_DATABASE_MEMORY'),
    '--name',
    container,
    '-p',
    `127.0.0.1:${port}:5432`,
    '-v',
    `${volume}:/var/lib/postgresql`,
    '-e',
    'POSTGRES_USER=rezics',
    '-e',
    'POSTGRES_PASSWORD=rezics',
    '-e',
    'POSTGRES_DB=rezics',
    POSTGRES_IMAGE,
    '-c',
    'wal_compression=lz4',
    ...(env.KERNEL_DATABASE_BOUNDED === '1' ? [...boundedPostgres] : []),
  ];
}

async function up(freshDatabase = false): Promise<void> {
  const refusal = await workerLocalContainerError(process.env, process.cwd());
  if (refusal) throw new Error(refusal);
  const existing = docker(['ps', '-aq', '--filter', `name=^${container}$`]).trim();
  if (existing) {
    const running = docker(['inspect', '-f', '{{.State.Running}}', container]).trim();
    if (running !== 'true') docker(['start', container]);
  } else {
    docker(['volume', 'create', volume]);
    docker(databaseRunArgs());
  }
  const url = databaseUrl(port);
  try {
    migrate(url);
  } catch (cause) {
    throw new Error(
      'Development database migration failed. If this database predates the rebuilt migrations, reset the local stack with `task dev:reset` (deletes local development data).',
      { cause },
    );
  }
  const envFile = resolve(directory, '.env');
  const existingEnv = (await Bun.file(envFile).exists()) ? await Bun.file(envFile).text() : '';
  const generated = developmentEnv(existingEnv, url, freshDatabase);
  if (generated !== existingEnv) await Bun.write(envFile, generated, { mode: 0o600 });
}

async function main(): Promise<void> {
  const action = process.argv[2] ?? 'up';
  if (action === 'up') await up();
  else if (action === 'down') {
    const found = docker(['ps', '-aq', '--filter', `name=^${container}$`]).trim();
    if (found) docker(['stop', container]);
  } else if (action === 'reset') {
    const found = docker(['ps', '-aq', '--filter', `name=^${container}$`]).trim();
    if (found) docker(['rm', '-f', '-v', container]);
    try {
      docker(['volume', 'rm', volume]);
    } catch {
      // A missing volume is already reset.
    }
    await up(true);
  } else if (action === 'dump') {
    const url = databaseUrl(port);
    process.env.KERNEL_DATABASE_CONTAINER ??= container;
    for (const [path, dump] of Object.entries(schemaDumps(url))) {
      await Bun.write(resolve(directory, path), dump);
    }
  } else throw new Error(`Unknown database action: ${action}`);
}

if (import.meta.main) {
  await main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
