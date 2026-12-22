/** Shared by the deployment job and local CLI. No test placement, Docker or listener imports. */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, resolve } from 'node:path';
import { resolveBinary } from 'dbmate';
import { Client } from 'pg';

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

// Check the installation before DBOS or dbmate can write to a misconfigured store.
async function checkTarget(url: string, target: 'platform' | 'main') {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, query_timeout: 5000 });
  try {
    await client.connect();
    const {
      rows: [state],
    } = await client.query(`SELECT
     to_regclass('platform_control.installation') IS NOT NULL AS platform,
     to_regclass('semantic.subject') IS NOT NULL AS main,
     to_regclass('public."user"') IS NOT NULL OR to_regclass('public.vault_sessions') IS NOT NULL AS foreign_store`);
    if (state.foreign_store || (target === 'platform' ? state.main : state.platform))
      throw Error('Mismatched migration target');
  } finally {
    await client.end();
  }
}

// Platform selects immutable shared DDL explicitly. A new Main migration never joins
// an Account deploy through directory discovery. Its own migrations live outside Kernel.
export async function migratePlatform(url: string, root = directory): Promise<void> {
  await checkTarget(url, 'platform');
  const database = resolve(root, '../platform/db');
  const shared = readFileSync(resolve(database, 'shared.txt'), 'utf8').trim().split('\n');
  const stage = mkdtempSync(resolve(tmpdir(), 'rezics-platform-'));
  try {
    const versions = new Set<string>();
    for (const path of shared) {
      const match = /^(?:(?:access|application_data)\/)?migrations\/(\d+)_[a-z0-9_]+\.sql$/.exec(path);
      if (!match || versions.has(match[1]!)) throw Error('Invalid shared Platform migration entry');
      versions.add(match[1]!);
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
    const target = process.argv[2];
    if (
      !url ||
      process.env.NODE_ENV !== 'production' ||
      (target !== 'platform' && target !== 'main') ||
      process.argv.length !== 3
    )
      throw new Error('Invalid migration environment');
    if (target === 'platform') await migratePlatform(url);
    else {
      await checkTarget(url, 'main');
      migrateExisting(url);
    }
  } catch {
    console.error('Kernel migration failed. Check DATABASE_URL, database permissions and the selected image.');
    process.exitCode = 1;
  }
}
