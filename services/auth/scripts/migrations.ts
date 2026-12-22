import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { resolveBinary } from 'dbmate';

/** Run the Auth schema independently of Kernel DBOS and the local fixture runner. */
export function migrate(url: string, migrationsDirectory = 'db/migrations'): void {
  apply(url, migrationsDirectory, 'up');
}

export function migrateExisting(url: string): void {
  apply(url, 'db/migrations', 'migrate');
}

function apply(url: string, migrationsDirectory: string, command: 'up' | 'migrate') {
  const result = spawnSync(
    resolveBinary(),
    ['--migrations-dir', migrationsDirectory, '--no-dump-schema', '--migration-lock', '--wait', command],
    {
      cwd: resolve(import.meta.dir, '..'),
      env: { ...process.env, DATABASE_URL: url },
      encoding: 'utf8',
      timeout: 120_000,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `Auth migration failed: ${result.stderr.trim().replace(/postgres(?:ql)?:\/\/\S+/gi, '[database]')}`,
    );
}
