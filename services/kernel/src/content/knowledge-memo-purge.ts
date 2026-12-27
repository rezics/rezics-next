import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue, CommandUnavailableError, noEffect, runCommand } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { partitionOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { lockAccountAuthority } from './access-port.ts';
import { KNOWLEDGE_RESTORE_WINDOW_MS } from './knowledge-lifecycle.ts';
import { drainLockedKnowledgeMemos } from './knowledge-memo-erasure.ts';
import due from './knowledge-memo-purge-due.sql';
import lock from './knowledge-memo-purge-lock.sql';

const workflow = 'content.knowledge.memo.purge';
const SEGMENT_PAGES = 64;

// Only this independent ordering key crosses a durable boundary. The native row owns the binding.
type Cursor = { cutoff: string; through: string; after_route: number; after_order: string };
type Candidate = {
  route: number;
  owner_account_id: string;
  memo_id: string;
  version_id: string;
  through: string;
  purge_order: string;
};

function cutoff(at: Date) {
  return new Date(at.getTime() - KNOWLEDGE_RESTORE_WINDOW_MS).toISOString();
}

/** An interrupted page can restart from the due index, including after a lost commit response. */
export async function purgeKnowledgeMemoPage(pool: Pool, clock: KernelClock, cursor?: Cursor): Promise<Cursor | null> {
  const position = cursor ?? {
    cutoff: cutoff(clock()),
    through: '-infinity',
    after_route: -1,
    after_order: '00000000-0000-0000-0000-000000000000',
  };
  const deadline = Date.now() + 5_000;
  const candidate = await withBoundedReadConnection(pool, deadline, async (client) => {
    const result = await client.query<Candidate>(due.sql, nativeQueryValues(due, position));
    return result.rows[0];
  });
  if (!candidate) return null;
  const { route, memo_id, owner_account_id: owner, version_id, through, purge_order } = candidate;
  try {
    const result = await runCommand(
      pool,
      { maintenance: true, partition: partitionOf(route), deadline, clock },
      async (tx, { time }) => {
        // Lock in command order. Once terminal, only the participant may remove the evidence of ownership.
        const account = await lockAccountAuthority(tx, route, owner);
        if (!account || account.state === 'deleted') return noEffect(false);
        const at = authoritativeTimeValue(time);
        const selected = await tx.query(
          lock.sql,
          nativeQueryValues(lock, { route, memo_id, owner, version_id, cutoff: cutoff(new Date(at)) }),
        );
        if (!selected.rowCount) return noEffect(false);
        const page = await drainLockedKnowledgeMemos(tx, { route, owner, ids: [memo_id], at }, 100);
        return noEffect(page.finished === 0);
      },
    );
    if (result.value) return position;
  } catch (error) {
    // Another home owns a moved partition. A later scheduled pass retries a fenced one.
    if (!(error instanceof CommandUnavailableError && (error.reason === 'fenced' || error.reason === 'moved')))
      throw error;
  }
  return { cutoff: position.cutoff, through, after_route: route, after_order: purge_order };
}

export async function registerKnowledgeMemoPurge(context: WorkContext) {
  const advance = DBOS.registerStep((cursor?: Cursor) => purgeKnowledgeMemoPage(context.pool, context.clock, cursor), {
    name: `${workflow}.page`,
  });
  const resume = DBOS.registerStep(
    async (cursor: Cursor, root: string, segment: number) => {
      await context.client.enqueue(
        {
          workflowName: `${workflow}.resume`,
          workflowID: `${root}:${segment}`,
          workflowIDReusePolicy: 'return-existing',
          queueName: 'maintenance',
        },
        cursor,
        root,
        segment,
      );
    },
    { name: `${workflow}.continue` },
  );
  async function sweep(start: Cursor | undefined, root: string, segment: number) {
    let cursor = start;
    for (let page = 0; page < SEGMENT_PAGES; page++) {
      const next = await advance(cursor);
      if (!next) return;
      cursor = next;
    }
    await resume(cursor!, root, segment + 1);
  }
  DBOS.registerWorkflow(async () => sweep(undefined, DBOS.workflowID!, 0), { name: workflow });
  DBOS.registerWorkflow(sweep, { name: `${workflow}.resume` });
  await context.client.applySchedules([
    {
      scheduleName: `${workflow}.hourly`,
      workflowName: workflow,
      schedule: '0 * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}
