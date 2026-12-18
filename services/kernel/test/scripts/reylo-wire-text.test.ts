import { expect, test } from 'bun:test';
import { checks, defineQuery } from 'reylo';
import { Client, type QueryConfig } from 'pg';
import { transactionQueries } from '../../src/database/transaction-queries.ts';

test('fixed SQL keeps exact source attribution and binds every concurrent input independently', async () => {
  const query = defineQuery<{ id: string }, { id: string }, 'one', 'postgres'>({
    dialect: 'postgres',
    sql: 'SELECT $1::text AS id -- origin\n; ',
    params: ['id'],
    columns: [['id', 'text']],
    cardinality: 'one',
    source: "src/é'notes.sql",
    sqlcommenter: true,
  });
  const expected = "SELECT $1::text AS id -- origin\n/*file='src%2F%C3%A9\\'notes.sql'*/;";
  const ids = ['first', "quote'--", 'third'];
  const sent: string[] = [];
  const connection = new Client();
  connection.query = (async ({ text, values, types }: QueryConfig) => {
    expect(typeof types?.getTypeParser).toBe('function');
    sent.push(text);
    await Promise.resolve();
    return { rows: [{ id: values![0] }], fields: [] };
  }) as Client['query'];
  const client = transactionQueries(connection);
  expect('release' in client).toBe(false);
  expect('connect' in client).toBe(false);
  const results = await Promise.all(ids.map((id) => query.run(client, { id })));
  expect(results).toEqual(ids.map((id) => ({ id })));
  expect(sent).toEqual(ids.map(() => expected));
  expect(query.sql).toBe('SELECT $1::text AS id -- origin\n; ');
  expect(query['~standard'].query.text).toBe(expected);
  expect(ids.map((id) => query['~standard'].query.encode({ id }))).toEqual(ids.map((id) => [id]));
});

test('a structured insert retains the SQL variant and bound values for each call', async () => {
  type Row = { a: string; b?: string };
  const sql = 'INSERT INTO t (a, b) SELECT a, b FROM source(?)';
  const field = (name: string, optional: boolean) => ({
    name,
    ...(optional ? { optional: true as const } : {}),
    written: 'text',
    type: { kind: 'string' as const },
  });
  const lists = [sql.indexOf('a, b'), sql.lastIndexOf('a, b')].map((start) => ({
    start,
    end: start + 4,
    entries: ['a', 'b'],
  }));
  const query = defineQuery<{ row: Row }, never, 'none', 'mysql'>({
    dialect: 'mysql',
    sql,
    text: sql,
    params: ['row'],
    order: ['row'],
    cardinality: 'none',
    source: 'insert.sql',
    sqlcommenter: true,
    structured: [{ name: 'row', lists }],
    checks,
    inputs: {
      row: {
        type: { kind: 'struct', fields: [field('a', false), field('b', true)] },
        members: [{ written: 'text' }, { written: 'text' }],
      },
    },
  });
  const sent: { text: string; values: string[] }[] = [];
  const client = {
    async execute(text: string, values: string[] = []) {
      sent.push({ text, values });
      return { rows: [], statement: text };
    },
  };
  const rows: Row[] = [{ a: '1' }, { a: '2', b: 'other' }, { a: '3' }];
  await Promise.all(rows.map((row) => query.run(client, { row })));
  expect(sent).toEqual(
    rows.map((row) => ({
      text: (row.b ? sql : 'INSERT INTO t (a) SELECT a FROM source(?)') + " /*file='insert.sql'*/",
      values: [JSON.stringify(row)],
    })),
  );
  expect(() => query['~standard'].query.encode({ row: rows[0]! })).toThrow('depends on its input');
});

test('separate query definitions keep their own wire attribution after reuse', () => {
  const definition = { dialect: 'postgres' as const, sql: 'SELECT 1;', params: [], sqlcommenter: true };
  const before = defineQuery({ ...definition, source: 'before.sql' });
  const after = defineQuery({ ...definition, source: 'after.sql' });
  const plain = defineQuery({ ...definition, source: 'before.sql', sqlcommenter: false });
  const wire = (query: typeof before) => query['~standard'].query.text;
  expect([before, plain, after, before].map(wire)).toEqual([
    "SELECT 1 /*file='before.sql'*/;",
    'SELECT 1;',
    "SELECT 1 /*file='after.sql'*/;",
    "SELECT 1 /*file='before.sql'*/;",
  ]);
});
