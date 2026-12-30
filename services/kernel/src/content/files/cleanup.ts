import type { Pool } from 'pg';
import { withWritableNoticeRoute } from '../notices.ts';
import { query, read } from '../video/database.ts';
import due from './due.sql';
import dispose from './dispose.sql';
import homes from './due-homes.sql';

type Candidate = { id: string; route: number; version: boolean };

export async function maintainDrive(
  { pool, clock }: { pool: Pool; clock: () => Date },
  window: { first_home: number; last_home: number },
) {
  const at = clock().toISOString();
  const deadline = Date.now() + 20_000;
  for (let pass = 0; pass < 8 && Date.now() < deadline; pass++) {
    const rows = await read(pool, deadline, async (db) => {
      const batch = (await query<Candidate>(db)(due, { at })).rows;
      // Reserve a rotating window. A fenced or busy oldest partition cannot starve other homes.
      if (pass !== 0) return batch;
      const local = (await query<Candidate>(db)(homes, { ...window, at })).rows;
      return [...new Map([...local, ...batch].map((row) => [row.id, row])).values()];
    });
    if (!rows.length) return;
    for (const row of rows) {
      if (Date.now() >= deadline) return;
      await withWritableNoticeRoute(pool, row.route, (db) => query(db)(dispose, { ...row, at }), deadline);
    }
  }
}
