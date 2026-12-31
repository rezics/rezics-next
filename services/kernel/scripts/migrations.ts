/** Shared by the deployment job and local CLI. No test placement, Docker or listener imports. */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, resolve } from 'node:path';
import { resolveBinary } from 'dbmate';
import { Client } from 'pg';
import { platformSharedMigrations, validateKernelMigrationVersions } from './migration-versions.ts';

const directory = resolve(import.meta.dir, '..');
// src/events/effects.ts launches DBOS on this schema.
export const DBOS_SCHEMA = 'dbos';

export function databaseCommand(
  program: string,
  args: string[],
  options: { input?: string; env?: NodeJS.ProcessEnv; cwd?: string; maxBuffer?: number } = {},
): string {
  const result = spawnSync(program, args, {
    cwd: options.cwd ?? directory,
    encoding: 'utf8',
    ...(options.maxBuffer === undefined ? {} : { maxBuffer: options.maxBuffer }),
    input: options.input,
    env: { ...process.env, ...options.env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${program} failed: ${result.stderr.trim().replace(/postgres(?:ql)?:\/\/\S+/gi, '[database]')}`);
  return result.stdout;
}

export function modules(root: string): string[] {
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

function migrationDirectories(root: string): string[] {
  return ['db/migrations', ...modules(root).map((name) => `db/${name}/migrations`)];
}

function dbmate(url: string, args: string[], root: string): string {
  return databaseCommand(resolveBinary(), ['--url', url, '--no-dump-schema', ...args], { cwd: root });
}

/** Install or advance the SDK system schema. Extra repository indexes on those tables are left in place. */
export function installDbosSchema(url: string, root = directory): void {
  databaseCommand(
    process.execPath,
    [resolve(directory, 'node_modules/.bin/dbos'), 'schema', url, '--schema', DBOS_SCHEMA],
    {
      cwd: root,
      env: { DBOS_WORKFLOW_HISTORY: 'v1' },
    },
  );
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
  migrateExisting(url, root);
}

/** Production database owners can migrate their own store without cluster-wide CREATEDB. */
export function migrateExisting(url: string, root = directory): void {
  installDbosSchema(url, root);
  dbmate(
    url,
    [...migrationDirectories(root).flatMap((path) => ['--migrations-dir', path]), '--migration-lock', 'migrate'],
    root,
  );
}

type Store = 'platform' | 'main' | 'auth';

// Installation runs before the application schema and SQL loader are available.
async function inspectTarget(url: string, target: Store, versions?: string[]) {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, query_timeout: 5000 });
  try {
    await client.connect();
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {
      rows: [state],
    } = await client.query(`SELECT
      to_regclass('platform_control.installation') IS NOT NULL AS platform,
      to_regclass('semantic.subject') IS NOT NULL AS main,
      to_regclass('public."user"') IS NOT NULL AS auth,
      to_regclass('public.vault_sessions') IS NOT NULL AS vault,
      to_regclass('public.schema_migrations') IS NOT NULL AS ledger`);
    if (['platform', 'main', 'auth', 'vault'].some((store) => store !== target && state[store]))
      throw Error('Mismatched migration target');
    if (!versions || !state.ledger) return 0;
    // Check every selected version. A higher entry cannot prove a late lower version applied.
    const { rows } = await client.query(
      'SELECT version FROM public.schema_migrations WHERE version = ANY($1::text[])',
      [versions],
    );
    if (rows.length === versions.length && !state[target]) throw Error('Missing store installation marker');
    return rows.length;
  } finally {
    await client.end();
  }
}

export async function migrationLedger(url: string, store: Store) {
  const inputs = validateKernelMigrationVersions(directory, new Date());
  const files = store === 'main' ? inputs.Main : store === 'platform' ? inputs.Platform : inputs.Auth;
  const versions = files.map((path) => {
    const version = /^(\d+)_/.exec(basename(path))?.[1];
    if (!version) throw Error('Missing migration version');
    return version;
  });
  if (!versions.length) throw Error('Missing migration inputs');
  return { store, applied: await inspectTarget(url, store, versions), expected: versions.length };
}

// Platform selects immutable shared DDL explicitly. A new Main migration never joins
// an Account deploy through directory discovery. Its own migrations live outside Kernel.
export async function migratePlatform(url: string, root = directory): Promise<void> {
  await inspectTarget(url, 'platform');
  const database = resolve(root, '../platform/db');
  const shared = platformSharedMigrations(root);
  const stage = mkdtempSync(resolve(tmpdir(), 'rezics-platform-'));
  try {
    for (const path of shared) {
      copyFileSync(resolve(root, 'db', path), resolve(stage, basename(path)));
    }
    installDbosSchema(url, root);
    dbmate(
      url,
      ['--migrations-dir', stage, '--migrations-dir', resolve(database, 'migrations'), '--migration-lock', 'migrate'],
      root,
    );
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

// Standalone deployment job for Platform and Main. It has no access to the Auth store.
if (import.meta.main) {
  try {
    const url = process.env.DATABASE_URL;
    const ledger = process.argv[2] === 'ledger';
    const target = process.argv[ledger ? 3 : 2];
    if (
      !url ||
      process.env.NODE_ENV !== 'production' ||
      (target !== 'platform' && target !== 'main') ||
      process.argv.length !== (ledger ? 4 : 3)
    )
      throw new Error('Invalid migration environment');
    if (ledger) console.log(JSON.stringify(await migrationLedger(url, target)));
    else if (target === 'platform') await migratePlatform(url);
    else {
      await inspectTarget(url, 'main');
      migrateExisting(url);
    }
  } catch {
    console.error('Kernel migration failed. Check DATABASE_URL, database permissions and the selected image.');
    process.exitCode = 1;
  }
}
