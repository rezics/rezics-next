import { expect, test } from 'bun:test';
import pg from 'pg';
import { withBoundedReadConnection } from '../src/database/pool.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the native test database');

test.each([
  { batch: 'SELECT 1; BEGIN', failure: 'manual transaction still open' },
  { batch: 'SELECT 1; BEGIN; SELECT 1 / 0', failure: '22012' },
])('a bounded batch releases an idle PostgreSQL session after $batch', async ({ batch, failure }) => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    const first = await pool.query('SELECT pg_backend_pid() AS pid');
    const read = withBoundedReadConnection(pool, Date.now() + 1000, (client) => client.query(batch));
    if (failure === '22012') await expect(read).rejects.toMatchObject({ code: failure });
    else await expect(read).rejects.toThrow(failure);

    const next = await pool.connect();
    try {
      expect(next.getTransactionStatus()).toBe('I');
      expect((await next.query('SELECT pg_backend_pid() AS pid')).rows).toEqual(first.rows);
    } finally {
      next.release();
    }
  } finally {
    await pool.end();
  }
});
