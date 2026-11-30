import { expect, test } from 'bun:test';
import { nativeSourceQuery } from '../src/database/native-source-query.ts';
import { createPool, withConnection } from '../src/database/pool.ts';
import partition from '../src/partition/read.sql';

test('pool decodes PostgreSQL name arrays with escaped identifiers, nulls and empty arrays', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const names = ['partition_no', 'a,b', 'a"b', 'a\\b', 'NULL', '', null];
  try {
    const { rows } = await pool.query(
      'SELECT $1::name[] AS names, ARRAY[]::name[] AS empty, $1::text[] AS texts, 9223372036854775807::bigint AS position',
      [names],
    );
    expect(rows[0]).toEqual({ names, empty: [], texts: names, position: '9223372036854775807' });
  } finally {
    await pool.end();
  }
});

test('native declarations reuse the exact wire statement and bind each call on its current connection', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const declaration = { sql: partition.sql + ' /* declared partition read */', '~standard': partition['~standard'] };
  try {
    await withConnection(pool, async (client) => {
      for (const number of [0, 1, 0]) {
        const row = await nativeSourceQuery(client, declaration, { partition_no: number });
        expect(row?.partitionNo).toBe(number);
      }
      const compiled = await nativeSourceQuery(client, declaration, { partition_no: 1 }, 'compiled');
      expect(compiled?.partitionNo).toBe(1);
      await nativeSourceQuery(client, declaration, { partition_no: 0 }, { name: 'explicit_partition_read' });
      const plans = await client.query<{ name: string; statement: string }>(
        'SELECT name, statement FROM pg_prepared_statements WHERE statement = ANY($1::text[])',
        [[declaration.sql, declaration['~standard'].query.text]],
      );
      expect(plans.rows).toHaveLength(3);
      expect(plans.rows).toContainEqual({ name: 'explicit_partition_read', statement: declaration.sql });
      expect(new Set(plans.rows.map(({ name }) => name)).size).toBe(3);
    });
  } finally {
    await pool.end();
  }
});
