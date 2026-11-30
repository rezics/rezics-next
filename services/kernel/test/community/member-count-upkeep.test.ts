import { expect, test } from 'bun:test';
import { createPool, withConnection } from '../../src/database/pool.ts';
import { nextRealmMemberCountHome } from '../../src/community/member-count.ts';
import { newId } from '../../src/route/route.ts';

test('member count upkeep seeks both sparse native progress tables and stops after the last home', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  try {
    await withConnection(pool, async (tx) => {
      await tx.query('BEGIN');
      try {
        const first = 4089;
        const last = 4095;
        const id = newId(last * 16);
        await tx.query(
          `INSERT INTO community.realm_member_count_install(partition_no,cursor_route,cursor_id,frontier_route,frontier_id)
           VALUES($1,$2,$3,$2,$3) ON CONFLICT(partition_no) DO UPDATE SET complete=false`,
          [first, first * 16, newId(first * 16)],
        );
        await tx.query('INSERT INTO community.realm_member_count(route,realm_id,frontier) VALUES($1,$2,0)', [
          last * 16, id,
        ]);
        expect(await nextRealmMemberCountHome(tx, first - 1)).toBe(first);
        await tx.query('UPDATE community.realm_member_count_install SET complete=true WHERE partition_no=$1', [first]);
        expect(await nextRealmMemberCountHome(tx, first)).toBe(last);
        await tx.query('UPDATE community.realm_member_count SET initialized=true WHERE route=$1 AND realm_id=$2', [
          last * 16, id,
        ]);
        expect(await nextRealmMemberCountHome(tx, first)).toBe(4096);
      } finally {
        await tx.query('ROLLBACK');
      }
    });
  } finally {
    await pool.end();
  }
});
