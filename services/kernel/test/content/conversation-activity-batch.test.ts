import { expect, test } from 'bun:test';
import { completedFrontiers, seedActivityFrontiers, seedRetiredFrontiers } from './support/activity-history.ts';
import { fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import {
  createConversationActivityBatch,
  repairConversationActivityPage,
} from '../../src/content/conversation-activity.ts';
import threadBatch from '../../src/content/conversation-activity-batch.sql';
import boardBatch from '../../src/content/conversation-activity-boards.sql';
import { newId, partitionOf } from '../../src/route/route.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { observeSql, type SqlExecution } from './support/sql-observer.ts';

const deadline = () => Date.now() + 30_000;
const measure = process.env.REZICS_DISCUSSION_TIMING === '1';

type Plan = {
  'Relation Name'?: string;
  'Index Cond'?: string;
  'Actual Rows': number;
  'Rows Removed by Filter'?: number;
  'Actual Loops': number;
  'Shared Hit Blocks': number;
  'Shared Read Blocks': number;
  Plans?: Plan[];
};

function nodes(plan: Plan): Plan[] {
  return [plan, ...(plan.Plans ?? []).flatMap(nodes)];
}

async function explain(pool: Pool, execution: SqlExecution, relation: string, scale: number) {
  const result = await pool.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + execution.statement, [
    ...execution.parameters,
  ]);
  const root = result.rows[0]['QUERY PLAN'][0].Plan as Plan;
  const scans = nodes(root).filter((plan) => plan['Relation Name'] === relation);
  expect(scans).toHaveLength(1);
  const scan = scans[0]!;
  const filter = scan['Index Cond'] ?? '';
  expect(filter).toContain('route');
  expect(filter).toContain(relation.endsWith('episode') ? 'thread_id' : 'board_id');
  expect(scan['Actual Rows'] + (scan['Rows Removed by Filter'] ?? 0)).toBeLessThanOrEqual(1);
  if (measure)
    console.info(
      'activity-plans',
      JSON.stringify({
        relation,
        scale,
        completed: relation.endsWith('episode') ? 0 : completedFrontiers,
        keys: scan['Actual Loops'],
        rows: scan['Actual Rows'],
        filter,
        blocks: scan['Shared Hit Blocks'] + scan['Shared Read Blocks'],
      }),
    );
}

// Use one native source, two publication policies and independently routed thread, account and policy homes.
test('conversation selection stays indexed as history grows and reopens after a policy move', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const { pool } = world.system.database;
  const target = world.mainTarget;
  try {
    const other = await world.createRealmTarget('A second discussion venue', 'public');
    const boardHome = partitionOf(target.boardRoute);
    let independent = await world.createThread(target.boardId, 'Another opening');
    for (
      let i = 0;
      i < 8 && [boardHome, partitionOf(target.threadRoute)].includes(partitionOf(independent.threadRoute));
      i++
    )
      independent = await world.createThread(target.boardId, `Another independent opening ${i}`);
    expect(partitionOf(independent.threadRoute)).not.toBe(boardHome);
    expect(partitionOf(independent.threadRoute)).not.toBe(partitionOf(target.threadRoute));
    await world.command('POST', `/v1/threads/${target.threadId}/posts`, {
      body: fromPlainText('First response'),
      licence: 'CC0-1.0',
      subjectIds: [],
    });
    const entries = [target, independent, other];
    const homes = new Set(entries.map(({ threadRoute }) => partitionOf(threadRoute)));
    for (const home of homes) {
      for (let pages = 0; pages < 10; pages++) {
        const result = await repairConversationActivityPage(pool, home, deadline());
        if (result.kind === 'idle') break;
      }
    }

    const batch = createConversationActivityBatch(pool);
    const missing = newId(target.threadRoute);
    const ids = entries.map(({ threadId }) => threadId);
    const select = () => batch.select([...ids, missing, target.threadId], deadline());
    const selected = await select();
    expect(selected.map(({ threadId }) => threadId)).toEqual([...ids, missing]);
    for (const [index, entry] of entries.entries()) {
      expect(selected[index]).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: index === 0 ? 1 : 0 },
        witness: { boardId: entry.boardId, source: { partition: { partitionNo: partitionOf(entry.threadRoute) } } },
      });
    }
    expect(selected.at(-1)).toEqual({ threadId: missing, status: 'withheld', reason: 'missing' });
    expect(await batch.select([], deadline())).toEqual([]);
    await expect(batch.select(Array(101).fill(missing), deadline())).rejects.toThrow(RangeError);

    const trace = observeSql(pool);
    try {
      expect(await select()).toEqual(selected);
      expect(await batch.confirm(selected, deadline())).toEqual(selected);
    } finally {
      await trace.close();
    }
    const requests = (statement: string) => trace.records.filter((row) => row.statement === statement);
    const threads = requests(threadBatch.sql);
    const policies = requests(boardBatch.sql);
    expect(threads).toHaveLength(2);
    expect(policies).toHaveLength(2);
    const anchorReads = trace.records.filter(({ statement }) => /FROM\s+core\.partition\b/i.test(statement));
    expect(anchorReads.length).toBeGreaterThanOrEqual(2);
    expect(anchorReads.length).toBeLessThanOrEqual(4);
    expect(trace.records.length).toBeLessThanOrEqual(12);
    for (const row of policies) expect(JSON.parse(String(row.parameters[0]))).toHaveLength(2);
    if (measure)
      console.info(
        'activity-sql',
        JSON.stringify({
          cards: ids.length,
          homes: homes.size,
          statements: trace.records.length,
          partitions: anchorReads.length,
        }),
      );

    // Grow removed replies to a selected thread, then unrelated invalidations on the same policy route.
    for (const episodes of [true, false]) {
      const route = episodes ? target.threadRoute : target.boardRoute;
      const added: string[] = [];
      for (const scale of [256, 1024, 4096]) {
        const ids = Array.from({ length: scale - added.length }, () => newId(route));
        added.push(...ids);
        if (episodes) {
          await pool.query(
            `INSERT INTO content.conversation_activity_episode
                 (route, post_id, thread_id, opening, native_eligible, security_revision, source_epoch, source_position)
               SELECT $1, id, $2, false, false, 1, 1, 1 FROM unnest($3::uuid[]) AS id`,
            [route, target.threadId, ids],
          );
          await pool.query('ANALYZE content.conversation_activity_episode');
          await explain(pool, threads[0]!, 'conversation_activity_episode', scale);
        } else {
          if (scale === 256) await seedRetiredFrontiers(pool, route);
          await seedActivityFrontiers(pool, route, ids, false);
          await pool.query('ANALYZE content.conversation_activity_board_frontier');
          await explain(pool, policies[0]!, 'conversation_activity_board_frontier', scale);
        }
        expect(await select()).toEqual(selected);
      }
    }

    // A policy home is independent even when only one thread is requested.
    const single = await batch.select([independent.threadId], deadline());
    await pool.query(
      "UPDATE core.partition SET write_state='moved', moved_to='new-policy-host' WHERE partition_no=$1",
      [boardHome],
    );
    try {
      await expect(batch.confirm(single, deadline())).rejects.toThrow(
        `partition ${boardHome}: moved (new-policy-host)`,
      );
    } finally {
      await pool.query("UPDATE core.partition SET write_state='active', moved_to=NULL WHERE partition_no=$1", [
        boardHome,
      ]);
    }
    expect(await batch.confirm(single, deadline())).toEqual(single);
    const key = crypto.randomUUID();
    const retract = () =>
      world.command(
        'POST',
        `/v1/threads/${target.threadId}:takeDown`,
        { reason: 'Withdraw after selection' },
        {
          key,
          bearer: world.governance.bearer,
          expectedStatus: 200,
        },
      );
    const withdrawn = await retract();
    const generations = async () =>
      (
        await pool.query(
          'SELECT intent, generation, phase FROM content.realm_discovery_operation WHERE route=$1 AND target_id=$2',
          [target.threadRoute, target.threadId],
        )
      ).rows;
    const applied = await generations();
    expect(applied).toMatchObject([{ phase: 'applied' }]);
    expect(await retract()).toEqual(withdrawn);
    expect(await generations()).toEqual(applied);
    const confirmed = await batch.confirm(selected, deadline());
    expect(confirmed[0]).toEqual({ threadId: target.threadId, status: 'withheld', reason: 'stale' });
    expect(confirmed[1]).toMatchObject({ threadId: independent.threadId, status: 'current' });
  } finally {
    await world.system.close();
  }
}, 180_000);
