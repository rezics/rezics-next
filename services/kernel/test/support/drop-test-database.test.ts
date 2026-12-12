import { afterAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { closeDatabaseResources, dropTestDatabase } from './drop-test-database.ts';

const base = process.env.DATABASE_URL;
if (!base) throw new Error('DATABASE_URL must name the migrated test database');
const adminUrl = new URL(base);
adminUrl.pathname = '/postgres';
const admin = new Pool({ connectionString: adminUrl.toString(), max: 1 });
const created: string[] = [];
const left: Pool[] = [];
afterAll(async () => {
  await closeDatabaseResources(
    ...left.map((pool) => () => pool.end()),
    ...created.map((name) => () => dropTestDatabase(admin, name)),
    () => admin.end(),
  );
});

async function create(): Promise<string> {
  const name = `drop_probe_${Bun.randomUUIDv7().replaceAll('-', '')}`;
  await admin.query(`CREATE DATABASE ${name}`);
  created.push(name);
  return name;
}

function open(name: string, options: { applicationName?: string; max?: number } = {}): Pool {
  const url = new URL(base!);
  url.pathname = `/${name}`;
  return new Pool({
    connectionString: url.toString(),
    max: options.max ?? 4,
    application_name: options.applicationName,
  });
}

test('dropTestDatabase drops a database whose pools were just ended without any client receiving 57P01', async () => {
  const errors: unknown[] = [];
  for (let round = 0; round < 5; round++) {
    const name = await create();
    const pools = [open(name), open(name)];
    for (const pool of pools) {
      pool.on('error', (error) => errors.push(error));
      pool.on('connect', (client) => client.on('error', (error) => errors.push(error)));
    }
    await Promise.all(pools.flatMap((pool) => Array.from({ length: 4 }, () => pool.query('SELECT pg_sleep(0.02)'))));
    await Promise.all(pools.map((pool) => pool.end()));
    await dropTestDatabase(admin, name);
    const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    expect(found.rowCount).toBe(0);
  }
  // A late FATAL would arrive as a socket event after the drop.
  await new Promise((done) => setTimeout(done, 200));
  expect(errors).toEqual([]);
});

test('a held database reports the blocking client at the deadline and still releases its sibling', async () => {
  const sibling = await create();
  const name = await create();
  const pool = open(name, { applicationName: 'drop_probe_holder', max: 1 });
  left.push(pool);
  const { rows } = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
  const pid = rows[0]!.pid;
  const started = Date.now();
  let waited = 0;
  const failure = await closeDatabaseResources(
    () => dropTestDatabase(admin, name, { boundMs: 300, pollMs: 20 }),
    () => {
      waited = Date.now() - started;
      return dropTestDatabase(admin, sibling);
    },
  ).then(
    () => undefined,
    (error: Error) => error,
  );
  expect(failure).toBeInstanceOf(Error);
  expect(waited).toBeGreaterThanOrEqual(300);
  const message = failure!.message;
  expect(message).toContain(name);
  expect(message).toContain(`pid ${pid}`);
  expect(message).toContain('drop_probe_holder');
  expect(message).toContain('idle');
  expect(message).toContain('SELECT pg_backend_pid() AS pid');
  const found = await admin.query('SELECT datname FROM pg_database WHERE datname IN ($1, $2)', [name, sibling]);
  expect(found.rows).toEqual([{ datname: name }]);
  await pool.end();
  left.pop();
  await dropTestDatabase(admin, name);
});

const testRoot = resolve(import.meta.dir, '..');
const forcedDrop = /\bDROP\s+DATABASE\b[^;]*?\bWITH\s*\(\s*FORCE\s*\)/i;
const helper = ['support/drop-test-database.ts', 'support/drop-test-database.test.ts'];

test('only the database cleanup helper can force a database drop', () => {
  expect(forcedDrop.test('DROP DATABASE IF EXISTS "fixture" WITH (FORCE)')).toBe(true);
  expect(forcedDrop.test('DROP DATABASE "fixture"')).toBe(false);
  const raw: string[] = [];
  for (const file of new Bun.Glob('**/*.ts').scanSync({ cwd: testRoot })) {
    if (!helper.includes(file) && forcedDrop.test(readFileSync(resolve(testRoot, file), 'utf8'))) raw.push(file);
  }
  expect(raw.sort()).toEqual([]);
});
