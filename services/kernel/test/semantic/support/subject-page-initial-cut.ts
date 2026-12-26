import { expect } from 'bun:test';
import type { Pool } from 'pg';
import { runCommand, type CommandTransaction } from '../../../src/command/command.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import {
  readSubjectPageGenerationWitnesses,
  readSubjectPageReplayWindow,
  recordSubjectPageTransition,
} from '../../../src/semantic/subject-page-publication-store.ts';

/** A receipt replay cannot expose conflicts between a retained opening and the first scalar edit. */
export async function checkInitialPageCut(
  pool: Pool,
  id: string,
  original: { transaction_id: string; statement_id: string },
  target: string,
) {
  const subject = { route: routeOf(id)!, id };
  const keys = [subject.route, id];
  const component = { kind: 'relation' as const, key: original.statement_id };
  const dependency = { kind: 'subject' as const, route: routeOf(target)!, key: target };
  const absent = { shown: false, digest: null };
  const read = (client: CommandTransaction, after = '0', limit = 8) =>
    readSubjectPageReplayWindow(client, { subject, after, limit, sentinel: true });
  const before = await read(pool);
  expect(before.hasMore).toBe(false);
  expect(before.changes.map((c) => c.position)).toEqual(['1', '2', '3']);
  for (const change of before.changes) {
    expect(change.before).toEqual(absent);
    expect(change.after).toEqual({ shown: true, digest: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(change.time).toEqual({ evidence: 'known', effectiveAt: before.changes[0]!.time.effectiveAt });
  }
  const relation = before.changes.find((c) => c.component?.kind === 'relation')!;
  expect(relation.component).toEqual(component);
  expect(relation.changeId).toBe(`${original.transaction_id}:relation:${component.key}`);
  const opening = await pool.query(
    `SELECT jsonb_array_length(initial_changes) AS width, public_effective_at=initial_effective_at AS timed,
            completed_position=change_position AND change_position=3 AS complete,
            (SELECT count(*)::int FROM semantic.subject_page_change WHERE (route,subject_id)=($1,$2)) AS changes,
            (SELECT count(*)::int FROM semantic.subject_page_component WHERE (route,subject_id)=($1,$2)) AS components
       FROM semantic.subject_page_publication WHERE (route,subject_id)=($1,$2)`,
    keys,
  );
  expect(opening.rows).toEqual([{ width: 3, timed: true, complete: true, changes: 0, components: 0 }]);
  const rollback = new Error('Roll back Page transitions');
  await expect(
    runCommand(
      pool,
      { maintenance: true, partition: partitionOf(subject.route), clock: () => new Date('2001-01-01T00:00:00Z') },
      async (tx) => {
        const show = (changeId: string) =>
          recordSubjectPageTransition(tx, {
            subject,
            changeId,
            outbox: [],
            components: [{ component, before: absent, after: relation.after, dependencies: [dependency] }],
          });
        await show(original.transaction_id);
        expect(await read(tx)).toEqual(before);
        expect(await readSubjectPageGenerationWitnesses(tx, subject, '1')).toContainEqual(component);
        await recordSubjectPageTransition(tx, {
          subject,
          changeId: 'withdraw',
          outbox: [],
          components: [{ component, before: relation.after, after: absent, dependencies: [] }],
        });
        expect(await readSubjectPageGenerationWitnesses(tx, subject, '1')).not.toContainEqual(component);
        expect(await readSubjectPageGenerationWitnesses(tx, subject, '2')).toEqual([]);
        const state = await tx.query(
          `SELECT c.source_version::int AS version,d.source_version::int AS edge,d.present,c.shown,
                c.last_change_position::int AS position,c.effective_at=p.initial_effective_at AS retained
           FROM semantic.subject_page_component c JOIN semantic.subject_page_publication p USING(route,subject_id)
           JOIN semantic.subject_page_dependency d USING(route,subject_id)
          WHERE (c.route,c.subject_id)=($1,$2) AND d.component_key=c.component_kind||':'||c.component_key`,
          keys,
        );
        expect(state.rows).toEqual([
          { version: 2, edge: 2, present: false, shown: false, position: 4, retained: true },
        ]);
        expect(await read(tx, '2', 1)).toEqual({ changes: [before.changes[2]!], hasMore: true });
        const crossed = await read(tx, '2', 2);
        expect(crossed.changes[0]).toEqual(before.changes[2]!);
        expect(crossed.changes[1]).toMatchObject({ position: '4', component, before: relation.after, after: absent });
        expect(crossed.hasMore).toBe(false);
        await show('restore');
        expect(
          (await readSubjectPageGenerationWitnesses(tx, subject, '1')).filter((c) => c.key === component.key),
        ).toEqual([component]);
        throw rollback;
      },
    ),
  ).rejects.toThrow(rollback.message);
  expect(await read(pool)).toEqual(before);
  await expect(
    pool.query(
      'UPDATE semantic.subject_page_publication SET initial_changes=NULL,initial_effective_at=NULL WHERE (route,subject_id)=($1,$2)',
      keys,
    ),
  ).rejects.toMatchObject({ code: '23514' });
  for (const [position, change] of [
    [1, 'colliding-position'],
    [4, relation.changeId],
  ]) {
    await expect(
      pool.query(
        `INSERT INTO semantic.subject_page_change(route,subject_id,position,change_id,before_state,after_state,evidence)
       VALUES ($1,$2,$3,$4,'{}','{}','missing')`,
        [...keys, position, change],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  }
}
