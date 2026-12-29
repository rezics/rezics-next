import { Client, type QueryConfig } from 'pg';
import { and, join, or, pg } from '../../src/database/pg-fragment.ts';
import { appendSql, bindSqlOperands, correlateSql, sqlParameter } from '../../src/database/pg-parameters.ts';
import { jsonParameter } from '../../src/database/json.ts';
import { expect, test } from 'bun:test';
import { defineQuery, type Json } from 'reylo';
import { resolve } from 'node:path';
import { SQL_COMMENT_BYTE_BOUND, statementBytes } from '../../src/database/statement-bytes.ts';
import fence from '../../src/command/fence.sql';
import noEffectFence from '../../src/command/no-effect-fence.sql';

test('nested PostgreSQL predicates keep an owner guard and share only reused fragments', () => {
  const value = "x' OR TRUE -- $1";
  const owner = pg`owner=${value}`;
  const key = Buffer.from([0, 255]);
  const filter = and([owner, or([pg`flag=${false}`, pg`n=${0}`])]);
  const query = pg`WHERE ${filter} AND key>${key} UNION ALL SELECT ${join([pg`${null}`, pg`${value}`])} WHERE ${owner}`;
  expect(query.compile()).toEqual({
    text: 'WHERE ((owner=$1) AND (((flag=$2) OR (n=$3)))) AND key>$4 UNION ALL SELECT $5, $6 WHERE owner=$1',
    values: [value, false, 0, key, null, value],
  });
  expect(() => or([])).toThrow();
  expect(() => and([])).toThrow();
  expect(() => pg`WHERE owner=$1`.compile()).toThrow();
  expect(() => pg`SELECT '${value}'`.compile()).toThrow();
  expect(() => pg`SELECT 1 -- ${value}`.compile()).toThrow();
  expect(() => pg`SELECT ${value}2`.compile()).toThrow();
  expect(() => pg`SELECT ${undefined as never}`).toThrow();
});

test('only live PostgreSQL slots move when a compiled statement is embedded', () => {
  const quoted = String.raw`'can''t $2', E'it\'s $1', "a""$3", demo$4, 列9$2$3, NAME'\', $tag$ $5 $tag$, $$ $6 $$
    -- don't move $7
    /* $8 /* $9 */ $10 */`;
  const values: unknown[] = ['outer'];
  const local = Array.from({ length: 10 }, (_, i) => i);
  expect(appendSql(values, `${quoted}, $10, $1, $10`, local)).toBe(`${quoted}, $11, $2, $11`);
  expect(values).toEqual(['outer', ...local]);
  expect(bindSqlOperands('$2, $1, $2', ['x.id', '$1::uuid'])).toBe('$1::uuid, x.id, $1::uuid');
  const fixed = { sql: 'SELECT $2, $1, $2;', params: ['id', 'route'] };
  expect(sqlParameter(fixed, 'route')).toBe('$2');
  expect(() => sqlParameter(fixed, 'unknown')).toThrow();
  expect(correlateSql(fixed, { route: 'p.route', id: 'p.id' })).toBe('SELECT p.route, p.id, p.route');
  expect(() => correlateSql(fixed, { route: 'p.route' })).toThrow();
  for (const text of ['$0', '$2', '$1word', '/* $1', '$tag$ $1', "'$1", '-- $1']) {
    expect(() => appendSql(values, text, ['unused'])).toThrow();
  }
  expect(values).toEqual(['outer', ...local]);
});

test('SQL work bounds include the comment Reylo adds only at dispatch', async () => {
  for (const source of ["src/é'--query.sql", 'src/plain.sql']) {
    const query = defineQuery<{}, { answer: number }, 'one', 'postgres'>({
      dialect: 'postgres',
      sql: 'SELECT 7 AS answer; -- trailing comment',
      params: [],
      cardinality: 'one',
      source,
      sqlcommenter: true,
    });
    let sent = '';
    const client = new Client();
    client.query = (async ({ text }: QueryConfig) => {
      sent = text;
      return { rows: [{ answer: 7 }], fields: [] };
    }) as Client['query'];
    expect(await query.run(client, {})).toEqual({ answer: 7 });
    expect(query.sql).not.toContain('/*file=');
    expect(sent).toContain('/*file=');
    expect(statementBytes(query)).toBeGreaterThanOrEqual(Buffer.byteLength(sent));
    expect(statementBytes(query.sql)).toBeGreaterThanOrEqual(Buffer.byteLength(sent));
  }
  const root = resolve(import.meta.dir, '../..');
  for (const file of new Bun.Glob('src/**/*.sql').scanSync({ cwd: root })) {
    // Analysis projects live below .temp; include their relative-path prefix.
    const source = `../../../../../../${file}`;
    expect(Buffer.byteLength(` /*file='${encodeURIComponent(source)}'*/`)).toBeLessThan(SQL_COMMENT_BYTE_BOUND);
  }
});

test('the server SQL import graph loads against the migrated check database', async () => {
  const { startServer } = await import('../../src/server.ts');
  expect(typeof startServer).toBe('function');
}, 300_000);

// The runtime driver, SQL mapper and native engine must agree on JSON and parameter subscripts.
test('JSON wire values and parameter subscripts survive a PostgreSQL round trip', async () => {
  const transport = defineQuery<{ body: Json; index: number }, { body: Json; tag: string | null }, 'one', 'postgres'>({
    dialect: 'postgres',
    sql: "SELECT $1::jsonb AS body, (ARRAY['first', 'second'])[($2::int)] AS tag;",
    params: ['body', 'index'],
    cardinality: 'one',
  });
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const input = Object.freeze({ refs: Object.freeze([{ label: "é'", omitted: undefined }]), missing: null });
    const tricky = "literal '$1' --";
    const bound = pg`${tricky}::text`;
    const fragment = pg`SELECT ${bound} AS answer WHERE ${or([pg`false`, pg`${bound}=${tricky}`])}`;
    expect((await client.query(fragment.compile())).rows).toEqual([{ answer: tricky }]);
    const row = await transport.run(client, { body: jsonParameter(input), index: 2 });
    expect(row).toEqual({ body: { refs: [{ label: "é'" }], missing: null }, tag: 'second' });
  } finally {
    await client.end();
  }
});

test('absent command metadata writes neither a receipt nor an editorial basis', async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN');
    const metadata = () =>
      client.query(`SELECT
      (SELECT count(*) FROM core.receipt WHERE partition_no = 4095) AS receipts,
      (SELECT count(*) FROM editorial.write_basis WHERE partition_no = 4095) AS bases`);
    const before = await metadata();
    const input = { partition_no: 4095, transaction_id: Bun.randomUUIDv7(), receipt: null };
    expect(await fence.run(client, { ...input, events: [], basis: null })).toHaveLength(1);
    expect(await noEffectFence.run(client, input)).toMatchObject({
      epoch: expect.any(Number),
      position: expect.anything(),
    });
    expect((await metadata()).rows).toEqual(before.rows);
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
