import { expect, test } from 'bun:test';
import { readCollectionChanges } from '../../src/semantic/collection-changes.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { newId } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { openGrowthDatabase } from '../support/growth.ts';

test('ordered rating coverage retains both sides of a move and a completed pending interval', async () => {
  const db = await openGrowthDatabase();
  try {
    const route = 0x4321;
    const realm = newId(0x2154);
    const original = newId(route);
    const replacement = newId(route);
    const other = newId(0x2154);
    const read = async (after: string, rating: 'global' | { realm: string } = { realm }) => {
      let statements = 0;
      const result = await readCollectionChanges({
        statements: true,
        pool: db.pool,
        deadline: Date.now() + 5000,
        rating,
        after,
        limit: 101,
        charge: (work) => {
          statements += work.statements;
        },
      });
      expect(statements).toBe(1);
      expect(result.lineage).toHaveLength(64);
      return result.scores!;
    };
    // These fixture commands are serial, with no concurrent stamp holders.
    const cut = async () =>
      (await db.admin.query<{ stamp: string }>('SELECT semantic.collection_change_stamp()::text AS stamp')).rows[0]!
        .stamp;
    const before = await cut();
    await db.admin.query(
      `INSERT INTO rating.public_figure (route,question_id,population_id,subject_id,count,revision,pending_position)
       VALUES ($1,$2,$3,$4,4,1,1), ($1,$2,$5,$4,0,0,1)`,
      [route, STANDARD_QUESTION_ID, realm, original, other],
    );
    const first = await read(before);
    expect(first.changes.map(({ id }) => id)).toEqual([original]);
    expect(await read(before, 'global')).toEqual({ reset: false, changes: [] });
    const mark = first.changes[0]!.stamp;
    await db.admin.query(
      `UPDATE rating.public_figure SET subject_id=$5,pending_position=NULL
       WHERE route=$1 AND question_id=$2 AND population_id=$3 AND subject_id=$4`,
      [route, STANDARD_QUESTION_ID, realm, original, replacement],
    );
    const moved = await read(mark);
    expect(moved.changes.map(({ id }) => id).sort()).toEqual([original, replacement].sort());
    expect(BigInt(moved.changes[1]!.stamp)).toBeGreaterThan(BigInt(moved.changes[0]!.stamp));
    expect(await read(mark, { realm: other })).toEqual({ reset: false, changes: [] });

    const settled = await cut();
    await db.admin.query('INSERT INTO rating.population_pending VALUES ($1,$2,1)', [0x2154, realm]);
    await expect(read(await cut())).rejects.toMatchObject({ code: 'index_not_ready' });
    await db.admin.query('UPDATE rating.population_pending SET pending_jobs=0 WHERE route=$1 AND population_id=$2', [
      0x2154,
      realm,
    ]);
    expect((await read(settled)).reset).toBe(true);
    expect((await read(settled, { realm: other })).reset).toBe(false);
    const complete = await cut();
    await db.admin.query('DELETE FROM rating.collection_change WHERE route=$1 AND population_id=$2 AND subject_id=$3', [
      route,
      realm,
      original,
    ]);
    expect((await read(complete)).reset).toBe(true);

    // Deactivation changes the generation without allocating a new epoch.
    await db.admin.query(
      `INSERT INTO rating.population_prior_epoch
         (route,question_id,population_id,epoch,generation,start_count,m,c)
       VALUES (0,$1,$2,1,1,50,0,5)`,
      [STANDARD_QUESTION_ID, GLOBAL_CONTEXT],
    );
    const active = await cut();
    await db.admin.query(
      `UPDATE rating.population_prior_epoch SET generation=2,start_count=NULL,m=NULL,c=NULL
       WHERE route=0 AND question_id=$1 AND population_id=$2`,
      [STANDARD_QUESTION_ID, GLOBAL_CONTEXT],
    );
    expect((await read(active, 'global')).reset).toBe(true);
    expect((await read(active)).reset).toBe(false);
    expect(await read(await cut(), 'global')).toEqual({ reset: false, changes: [] });
  } finally {
    await db.close();
  }
});
