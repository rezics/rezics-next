import { storedProfilePinSql } from './support/stored-profile.ts';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { prepareViewerFactsForRecheck, readViewerFacts, viewerFactsCurrent } from '../../src/library/viewer-facts.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { createSourceStatisticLifecycleFixture } from '../rating/source-statistic-lifecycle-fixture.ts';

test('co-located viewer facts recheck native identity after reading the original and duplicate rows', async () => {
  const fixture = await createSourceStatisticLifecycleFixture();
  try {
    const deadline = () => Date.now() + 30_000;
    const pool = fixture.database.pool;
    pool.options.max = 1;
    const deps = { pool, access: fixture.access, coLocatedHomes: true as const };
    const actor = await fixture.access.authenticate(await fixture.bearerForScopes(['library_entry:read']), {
      pool,
      deadline: deadline(),
    });
    if (actor.kind !== 'account') throw new Error('Expected an authenticated library reader');
    const original = await fixture.createSubject();
    const survivor = await fixture.createSubject();
    const missing = newId(routeOf(original)! ^ 0x10);
    const rows = [original, survivor, missing, original].map((subjectId, index) => ({
      subjectId,
      rowKey: String(index),
    }));
    await fixture.database.admin.query(
      `INSERT INTO library.entry
         (library_profile_pin,route,account_id,subject_id,state,revision,created_at,updated_at,transaction_id,incarnation_id)
       VALUES (${storedProfilePinSql},$1,$2,$3,'planned',1,now(),now(),$4,$5)`,
      [routeOf(actor.accountId), actor.accountId, original, randomUUID(), randomUUID()],
    );
    const observe = async () => {
      const prepared = await prepareViewerFactsForRecheck(deps, actor, rows, STANDARD_QUESTION_ID, deadline());
      const page = await withReadTransaction(pool, (client) => readViewerFacts(client, actor, prepared), deadline());
      expect(page).toMatchObject({
        state: 'current',
        rows: [
          { rowKey: '0', subjectId: original, entry: { entryState: 'planned' } },
          { rowKey: '1', subjectId: survivor, entry: { state: 'absent' } },
          { rowKey: '2', subjectId: missing, entry: { state: 'absent' } },
          { rowKey: '3', subjectId: original, entry: { entryState: 'planned' } },
        ],
      });
      return prepared;
    };
    const prepared = await observe();
    const snapshots: string[][] = [];
    const current = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _, dispatch) {
          if (sql.startsWith('BEGIN ISOLATION LEVEL REPEATABLE READ')) snapshots.push([]);
          snapshots.at(-1)?.push(sql);
          return dispatch();
        },
      },
      () => viewerFactsCurrent(deps, actor, prepared, deadline()),
    );
    expect(current).toBe(true);
    const accountSnapshot = snapshots.find((sql) => sql.some((part) => part.includes('FROM access.account')));
    expect(accountSnapshot?.some((part) => part.includes('FROM library.entry'))).toBe(true);
    expect(snapshots.filter((sql) => sql.some((part) => part.includes('FROM library.entry')))).toHaveLength(1);
    expect(await viewerFactsCurrent({ pool, access: fixture.access }, actor, prepared, deadline())).toBe(false);

    const beforeEntryChange = await observe();
    const updateEntry = (state: string, revision: number) =>
      fixture.database.admin.query(
        'UPDATE library.entry SET state=$3,revision=$4 WHERE account_id=$1 AND subject_id=$2',
        [actor.accountId, original, state, revision],
      );
    await updateEntry('paused', 2);
    try {
      expect(await viewerFactsCurrent(deps, actor, beforeEntryChange, deadline())).toBe(false);
    } finally {
      await updateEntry('planned', 3);
    }

    const beforeMerge = await observe();
    await fixture.merge(original, survivor);
    expect(await viewerFactsCurrent(deps, actor, beforeMerge, deadline())).toBe(false);
  } finally {
    await fixture.close();
  }
}, 120_000);
