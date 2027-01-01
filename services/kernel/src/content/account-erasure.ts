import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { readHistoryOwnerCoverage, verifyHistoryOwnerCoverage } from '../history/application/index.ts';
import { purgeObject } from './erasure-job.ts';
import { erasureEvent } from './account-erasure-event.ts';
import admit from './account-erasure-admit.sql';
import status from './account-erasure-status.sql';
import save from './account-erasure-save.sql';
import closure from './account-erasure-closure.sql';
import coverage from './account-erasure-coverage.sql';
import expiry from './account-erasure-expiry.sql';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { acknowledgeErasure, resolveRetention } from './access-port.ts';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import type { Effect, NativeEffect } from '../events/effects.ts';
import { enqueueWorkIntent } from '../work/client.ts';
import type { CloudEvent } from '../events/log.ts';
import { eraseManuscriptPage } from './manuscript-protection-erasure.ts';
import { eraseManuscriptTitlePage } from './manuscript-title-erasure.ts';
import { closeErasureFence } from './erasure-fence.ts';
import { eraseAccountAuthoredPage, type AuthoredErasureCursor } from './account-erasure-authored.ts';
import {
  eraseAccountUploadsPage,
  type UploadErasureCursor,
} from './account-erasure-uploads.ts';
import { eraseAccountReactionsPage, type ReactionErasureCursor } from './account-erasure-reactions.ts';
import { eraseAccountFavoritesPage } from './account-erasure-favorites.ts';
import { eraseCommunityPollBallotsPage } from './community-poll-erasure.ts';
import { eraseAccountModerationPage, purgeAccountStatementsPage } from './account-erasure-moderation.ts';
import type { MediaStorage } from './media-storage.ts';
import { eraseFeedInboxPage } from './feed-activity.ts';
import { deadlineFor } from '../request/deadline.ts';
import { eraseAccountNoticesPage, type NoticeErasureCursor } from './notices.ts';
import { eraseBoardSlowModeAccountPage } from './board-slow.ts';
import { erasePublicationShadowAccountPage } from './publication-frequency-shadow-erasure.ts';
import { eraseVideoAccountPage, videoErasureComplete } from './video/erasure.ts';
import { advanceKnowledgeAccountErasure, isKnowledgeAccountErasureCursor } from './knowledge-account-erasure.ts';

const workflow = 'content.account-erasure.step';
const retentionWorkflow = 'content.account-erasure.retention';
type Phase =
  | 'close'
  | 'favorites'
  | 'slow-mode'
  | 'publication-shadow'
  | 'authored'
  | 'manuscripts'
  | 'knowledge'
  | 'video'
  | 'uploads'
  | 'reactions'
  | 'poll-ballots'
  | 'moderation'
  | 'notices'
  | 'proof'
  | 'complete';
type Progress = {
  account_id: string;
  job_id: string;
  at: string;
  step: string;
  phase: Phase;
  closed: boolean;
  outcome: string | null;
  delivery_outcome: string | null;
  cursor: unknown;
  erased_at: Date;
  content_found: boolean;
  delivery_found: boolean;
  phase_pending: boolean;
  statements_kept_until: Date | null;
};
type Continuation = { phase: Phase; step: number; delayMs?: number; retentionAt?: string | null } | null;

function route(accountId: string): number {
  const value = routeOf(accountId);
  if (value === null) throw new TypeError('Invalid content account-erasure identity');
  return value;
}

function workflowId(jobId: string, phase: Phase, step: number): string {
  return `content-account-erasure:${jobId}:${phase}:${step}`;
}

function key(progress: Progress) {
  return { route: route(progress.account_id), account_id: progress.account_id };
}

async function readProgress(tx: CommandTransaction, jobId: string): Promise<Progress> {
  const { rows: [row] } = await tx.query<Progress>(status.sql, nativeQueryValues(status, { job_id: jobId }));
  if (!row || (row.phase === 'complete') !== (row.outcome !== null) ||
      (row.phase !== 'close' && !row.closed) || (row.phase === 'complete' && !row.delivery_outcome))
    throw new Error('Content erasure requires the original fenced account and its native job');
  return row;
}

type Next = {
  phase: Phase;
  cursor: unknown;
  contentFound: boolean;
  deliveryFound: boolean;
  pending: boolean;
  statementsKeptUntil: Date | null;
};

async function saveProgress(tx: CommandTransaction, progress: Progress, next: Next) {
  const result = await tx.query(save.sql, nativeQueryValues(save, {
    ...key(progress), job_id: progress.job_id, at: progress.at, step: BigInt(progress.step),
    expected_phase: progress.phase, phase: next.phase, cursor: jsonParameter(next.cursor),
    content_found: next.contentFound, delivery_found: next.deliveryFound,
    pending: next.pending, expiry: next.statementsKeptUntil?.toISOString() ?? null,
  }));
  if (result.rowCount !== 1) throw new Error('Content account-erasure progress changed unexpectedly');
}

async function persist(pool: Pool, accountId: string, progress: Progress, next: Next): Promise<void> {
  await runCommand(pool, { maintenance: true, partition: partitionOf(route(accountId)) }, async (tx) => {
    await saveProgress(tx, progress, next);
    return { value: null, events: [erasureEvent()] };
  });
}

async function retention(tx: CommandTransaction, progress: Progress) {
  const { rows: [row] } = await tx.query<{ earliest: string | null; latest: string | null }>(
    expiry.sql, nativeQueryValues(expiry, key(progress)),
  );
  if (!row || (row.earliest === null) !== (row.latest === null))
    throw new Error('Invalid Content retention frontier');
  return row;
}

async function evidence(tx: CommandTransaction, progress: Progress) {
  const placement = await tx.query<{ ready: boolean }>(coverage.sql);
  if (!placement.rows[0]?.ready) return null;
  const { rows: [proof] } = await tx.query<{
    referenced: boolean; report_staff: boolean;
    residual: boolean; uploads: boolean; late: boolean; storage: boolean; purging: boolean;
  }>(closure.sql, nativeQueryValues(closure, key(progress)));
  if (!proof) throw new Error('Content erasure evidence is unavailable');
  return { ...proof, video: await videoErasureComplete(tx, progress.account_id), ...await retention(tx, progress) };
}

/** The preliminary read chooses a bounded repair. Delivery and Content each
 * repeat all terminal checks under the Access barrier. Commit the final CAS
 * with the Content acknowledgement, including after a lost Delivery reply. */
async function prove(
  pool: Pool, progress: Progress,
): Promise<'wait' | 'uploads' | 'favorites' | 'video' | Exclude<Continuation, null>> {
  const { account_id: accountId, route: accountRoute } = key(progress);
  const barrier = { accountId, accountRoute, version: 1, at: progress.at };
  const { value: proof } = await runCommand(
    pool, { maintenance: true, partition: partitionOf(accountRoute) },
    async (tx) => noEffect(await evidence(tx, progress)),
  );
  if (!proof) return 'wait';
  if (proof.uploads) return 'uploads';
  if (proof.residual) return 'favorites';
  if (!proof.video) return progress.delivery_outcome ? 'wait' : 'video';
  if (proof.report_staff || proof.late || proof.storage || proof.purging) return 'wait';
  const history = await readHistoryOwnerCoverage({ pool }, barrier, 'content', { deadline: deadlineFor(5_000) });
  if (history.state === 'pending') return 'wait';
  const expiry = proof.latest ? new Date(proof.latest) : null;
  if (expiry?.getTime() !== progress.statements_kept_until?.getTime())
    throw new Error('Content retained statement frontier disagrees with durable progress');
  const retained = expiry ? [{
    store: 'content.moderation_decision',
    fields: ['statement'],
    purpose: 'Statements of reasons kept for complaints by the affected person, open six months after each decision',
    expiresAt: expiry,
  }] : [];
  const delivery = progress.delivery_found ? 'erased' : 'none';
  const applicable = progress.content_found || progress.delivery_found || proof.referenced || history.applicable || expiry !== null;
  const verify = async (tx: CommandTransaction) => {
    const current = await readProgress(tx, progress.job_id);
    const terminal = await evidence(tx, current);
    if (current.phase !== 'proof' || current.step !== progress.step || current.at !== progress.at ||
        current.account_id !== accountId || current.content_found !== progress.content_found ||
        current.delivery_found !== progress.delivery_found ||
        current.statements_kept_until?.getTime() !== expiry?.getTime() ||
        !terminal || terminal.report_staff || terminal.referenced !== proof.referenced ||
        terminal.uploads || terminal.residual || !terminal.video || terminal.late || terminal.storage || terminal.purging ||
        terminal.earliest !== proof.earliest || terminal.latest !== proof.latest ||
        !(await verifyHistoryOwnerCoverage(tx, barrier, 'content', history.coverage)))
      throw new Error('Content account-erasure proof changed during acknowledgement');
    return current;
  };
  await acknowledgeErasure(
    { pool, verify: async (tx) => { await verify(tx); } },
    { accountId, participant: 'delivery', outcome: delivery },
  );
  await acknowledgeErasure(
    {
      pool,
      async verify(tx) {
        const current = await verify(tx);
        if (current.delivery_outcome !== delivery) throw new Error('Missing Delivery acknowledgement');
        await saveProgress(tx, current, {
          phase: 'complete', cursor: null, contentFound: applicable, deliveryFound: progress.delivery_found,
          pending: false, statementsKeptUntil: expiry,
        });
      },
    },
    { accountId, participant: 'content', outcome: applicable ? 'erased' : 'none', retained },
  );
  return { phase: 'complete' as const, step: Number(progress.step) + 1,
    retentionAt: proof.earliest ? new Date(proof.earliest).toISOString() : null };
}

async function step(
  pool: Pool,
  storage: MediaStorage,
  routeKey: Uint8Array,
  jobId: string,
  expectedStep: number,
): Promise<Continuation> {
  const progress = await withConnection(pool, (tx) => readProgress(tx, jobId));
  const accountId = progress.account_id;
  const home = route(accountId);
  if (progress.phase === 'complete') {
    const due = await withConnection(pool, (tx) => retention(tx, progress));
    return { phase: 'complete', step: Number(progress.step),
      retentionAt: due.earliest ? new Date(due.earliest).toISOString() : null };
  }
  if (Number(progress.step) !== expectedStep) return { phase: progress.phase, step: Number(progress.step) };
  const currentPhase = progress.phase as Phase;
  let nextPhase: Phase = progress.phase;
  let nextCursor: unknown = progress.cursor;
  let found = 0;
  let pendingNow = false;
  let statementsKeptUntil: Date | null = progress.statements_kept_until;
  let delayMs: number | undefined;

  if (currentPhase === 'close') {
    await runCommand(pool, { maintenance: true, partition: partitionOf(home) }, async (tx) => {
      await closeErasureFence(tx, accountId);
      const inventory = await evidence(tx, progress);
      await saveProgress(tx, progress, {
        phase: inventory ? 'favorites' : 'close', cursor: null,
        contentFound: !!inventory && (inventory.residual || inventory.referenced || inventory.report_staff || inventory.uploads ||
          inventory.purging || !inventory.video),
        deliveryFound: !!inventory?.storage, pending: !inventory, statementsKeptUntil: null,
      });
      return { value: null, events: [erasureEvent()] };
    });
    const current = await withConnection(pool, (tx) => readProgress(tx, jobId));
    return { phase: current.phase, step: Number(current.step), ...(current.phase === 'close' ? { delayMs: 5000 } : {}) };
  } else if (currentPhase === 'favorites') {
    const page = await eraseAccountFavoritesPage(pool, accountId);
    found = page.removed;
    if (!page.more) nextPhase = 'slow-mode';
  } else if (currentPhase === 'slow-mode') {
    const readyAt = progress.erased_at.getTime() + 30_000;
    if (Date.now() < readyAt) {
      delayMs = readyAt - Date.now();
    } else {
      const page = await eraseBoardSlowModeAccountPage(pool, routeKey, accountId, undefined, deadlineFor(120_000));
      if (page.pending) {
        pendingNow = true;
        delayMs = 60_000;
      } else if (page.more) {
        nextCursor = null;
      } else {
        nextPhase = 'publication-shadow';
        nextCursor = null;
      }
    }
  } else if (currentPhase === 'publication-shadow') {
    const page = await erasePublicationShadowAccountPage(pool, accountId);
    if (page.more) {
      delayMs = page.delayMs || undefined;
    } else {
      nextPhase = 'authored';
      nextCursor = null;
    }
  } else if (currentPhase === 'authored') {
    const feedRows = await eraseFeedInboxPage(pool, accountId, deadlineFor(5000));
    if (feedRows > 0) {
      await persist(pool, accountId, progress, {
        phase: 'authored',
        cursor: progress.cursor,
        contentFound: true,
        deliveryFound: false,
        pending: false,
        statementsKeptUntil,
      });
      return { phase: 'authored', step: expectedStep + 1 };
    }
    const page = await eraseAccountAuthoredPage({ pool }, accountId, progress.cursor as AuthoredErasureCursor | null);
    found = page.found;
    if (page.next) nextCursor = page.next;
    else {
      nextPhase = 'manuscripts';
      nextCursor = null;
    }
  } else if (currentPhase === 'manuscripts') {
    const page = await eraseManuscriptPage(pool, accountId, expectedStep, progress.cursor);
    found = page.found;
    nextCursor = page.next;
    if (!found) {
      const titles = await eraseManuscriptTitlePage(pool, accountId, expectedStep);
      if (!titles.more) nextPhase = 'knowledge';
      else if (titles.pending) {
        pendingNow = true;
        delayMs = 60_000;
      }
    }
  } else if (currentPhase === 'knowledge') {
    if (progress.cursor !== null && !isKnowledgeAccountErasureCursor(progress.cursor))
      throw new TypeError('Invalid Knowledge account-erasure cursor');
    const { value: next } = await runCommand(
      pool,
      { maintenance: true, partition: partitionOf(home), deadline: deadlineFor(120_000) },
      async (tx) => {
        const current = await readProgress(tx, jobId);
        if (current.phase !== 'knowledge' || current.step !== progress.step)
          throw new Error('Knowledge account erasure requires its current committed participant step');
        const result = await advanceKnowledgeAccountErasure(tx, accountId, current.cursor, 100);
        const phase = result.pending || result.next !== null ? ('knowledge' as const) : ('video' as const);
        await saveProgress(tx, current, {
          phase,
          cursor: result.next,
          contentFound: result.found > 0,
          deliveryFound: !!result.purgeMediaId,
          pending: result.pending === true,
          statementsKeptUntil,
        });
        return {
          value: {
            phase,
            step: expectedStep + 1,
            purgeMediaId: result.purgeMediaId,
            ...(result.pending ? { delayMs: 60_000 } : {}),
          },
          events: [erasureEvent()],
        };
      },
    );
    // Keep the article as the durable retry locator until storage confirms the whole prefix.
    if (next.purgeMediaId) {
      const result = await purgeObject(pool, storage, next.purgeMediaId, true);
      if (result.outcome !== 'purged') return { phase: next.phase, step: next.step, delayMs: 60_000 };
    }
    return { phase: next.phase, step: next.step, ...(next.delayMs ? { delayMs: next.delayMs } : {}) };
  } else if (currentPhase === 'video') {
    const page = await eraseVideoAccountPage(pool, accountId, expectedStep);
    pendingNow = page.pending;
    if (pendingNow) delayMs = 60_000;
    else if (!page.more) nextPhase = 'uploads';
  } else if (currentPhase === 'uploads') {
    const page = await eraseAccountUploadsPage(
      { pool, storage },
      accountId,
      progress.cursor as UploadErasureCursor | null,
    );
    found = page.found;
    pendingNow = page.pending > 0;
    const seenPending = progress.phase_pending || pendingNow;
    if (page.next) {
      nextCursor = page.next;
      pendingNow = seenPending;
    } else if (seenPending) {
      nextCursor = null;
      pendingNow = false;
      delayMs = 600_000;
    } else {
      nextPhase = 'reactions';
      nextCursor = null;
    }
  } else if (currentPhase === 'reactions') {
    const page = await eraseAccountReactionsPage({ pool }, accountId, progress.cursor as ReactionErasureCursor | null);
    found = page.found;
    if (page.next) nextCursor = page.next;
    else {
      nextPhase = 'poll-ballots';
      nextCursor = null;
    }
  } else if (currentPhase === 'poll-ballots') {
    const page = await eraseCommunityPollBallotsPage(pool, accountId);
    if (page.more) {
      if (page.delayMs > 0) delayMs = page.delayMs;
    } else {
      nextPhase = 'moderation';
      nextCursor = null;
    }
  } else if (currentPhase === 'moderation') {
    const page = await eraseAccountModerationPage({ pool }, accountId, {
      erasedAt: progress.erased_at,
      after: typeof progress.cursor === 'string' ? progress.cursor : null,
    });
    found = page.found;
    pendingNow = page.pending > 0;
    if (page.statementsKeptUntil) statementsKeptUntil = page.statementsKeptUntil;
    const seenPending = progress.phase_pending || pendingNow;
    if (page.next) {
      nextCursor = page.next;
      pendingNow = seenPending;
    } else if (seenPending) {
      nextCursor = null;
      pendingNow = false;
      delayMs = 600_000;
    } else {
      nextPhase = 'notices';
      nextCursor = null;
    }
  } else if (currentPhase === 'notices') {
    const page = await eraseAccountNoticesPage(
      { pool },
      accountId,
      typeof progress.cursor === 'string' ? (progress.cursor as NoticeErasureCursor) : null,
    );
    found = page.found;
    if (page.next) nextCursor = page.next;
    else {
      nextPhase = 'proof';
      nextCursor = null;
    }
  } else if (currentPhase === 'proof') {
    const proof = await prove(pool, progress);
    if (typeof proof !== 'string') return proof;
    if (proof === 'wait') {
      pendingNow = true;
      delayMs = 5000;
    } else {
      nextPhase = proof;
      nextCursor = null;
    }
  } else {
    throw new Error('Unexpected Content account-erasure phase');
  }

  await persist(pool, accountId, progress, {
    phase: nextPhase,
    cursor: nextCursor,
    contentFound: found > 0,
    deliveryFound:
      found > 0 &&
      currentPhase === 'uploads' &&
      ((progress.cursor as UploadErasureCursor | null)?.phase ?? 'media') === 'media',
    pending: pendingNow,
    statementsKeptUntil,
  });
  return { phase: nextPhase, step: expectedStep + 1, ...(delayMs ? { delayMs } : {}) };
}

async function enqueueRetention(context: WorkContext, jobId: string, dueAt: string) {
  await context.client.enqueue(
    {
      workflowName: retentionWorkflow,
      queueName: 'governance',
      workflowID: `content-account-erasure:${jobId}:retention:${dueAt}`,
      workflowIDReusePolicy: 'return-existing',
      delaySeconds: Math.max(0, Date.parse(dueAt) - context.clock().getTime()) / 1000,
    },
    jobId,
    dueAt,
  );
}

async function enqueue(context: Pick<WorkContext, 'client'>, jobId: string, next: Exclude<Continuation, null>) {
  await context.client.enqueue(
    {
      workflowName: workflow,
      queueName: 'governance',
      workflowID: workflowId(jobId, next.phase, next.step),
      workflowIDReusePolicy: 'return-existing',
      // Persist the wait on the successor so this page can release its governance slot.
      ...(next.delayMs ? { delaySeconds: next.delayMs / 1000 } : {}),
    },
    jobId,
    next.step,
  );
}

async function admitJob(tx: CommandTransaction, event: CloudEvent) {
  const accountId = (event.data as { accountId?: unknown }).accountId;
  const source = /^urn:rezics:log:([0-9]+)\.([1-9][0-9]*)$/.exec(event.source);
  if (event.type !== 'com.rezics.access.account-tombstoned.v1' || typeof accountId !== 'string' ||
      event.subject !== accountId || !source || !/^[0-9]{19}$/.test(event.sequence))
    throw new TypeError('Invalid Content account-erasure tombstone');
  const home = route(accountId);
  const partition = partitionOf(home);
  if (Number(source[1]) !== partition) throw new TypeError('Invalid Content tombstone partition');
  const job = await tx.query<{ job_id: string; phase: string }>(admit.sql, nativeQueryValues(admit, {
    route: home, account_id: accountId, partition, position: BigInt(event.sequence), event_id: event.id,
    event_epoch: Number(source[2]), data: jsonParameter(event.data), time: event.time,
  }));
  if (job.rowCount !== 1) throw new Error('Content erasure requires the original committed tombstone');
  return job.rows[0]!;
}

/** Transfer the committed tombstone to its opaque governance job in the relay transaction. */
export function createAccountErasureEffect(
  context: Pick<WorkContext, 'client' | 'pool'>,
): NativeEffect & Pick<Effect, 'run'> {
  return {
    name: 'content_account_erasure',
    types: ['com.rezics.access.account-tombstoned.v1'],
    delivery: 'native',
    async admit(tx, event) {
      const job = await admitJob(tx, event);
      if (job.phase === 'complete') return;
      await enqueueWorkIntent(context.client, tx, {
        queue: 'governance',
        workflowName: workflow,
        workflowId: workflowId(job.job_id, 'close', 0),
        input: { accounts: [], job: job.job_id },
        arguments: [job.job_id, 0],
      });
    },
    async run(event) {
      const job = await withConnection(context.pool, (tx) => admitJob(tx, event));
      if (job.phase !== 'complete') await enqueue(context, job.job_id, { phase: 'close', step: 0 });
    },
  };
}

/** Registers the content participant and its expiry purge as durable platform work. */
export function registerAccountErasureWork(context: WorkContext, storage: MediaStorage, routeKey: Uint8Array): void {
  const run = DBOS.registerStep(
    async (jobId: string, expectedStep: number) => step(context.pool, storage, routeKey, jobId, expectedStep),
    { name: 'content.account-erasure.run', retriesAllowed: true, maxAttempts: 10, intervalSeconds: 1 },
  );
  DBOS.registerWorkflow(
    async (jobId: string, expectedStep: number) => {
      const next = await run(jobId, expectedStep);
      if (!next) return;
      if (next.phase === 'complete') {
        if (next.retentionAt) await enqueueRetention(context, jobId, next.retentionAt);
        return;
      }
      await enqueue(context, jobId, next);
    },
    { name: workflow },
  );
  const purge = DBOS.registerStep(
    async (jobId: string, asOf: string) => {
      const { pool } = context;
      const progress = await withConnection(pool, (tx) => readProgress(tx, jobId));
      if (progress.phase !== 'complete' || progress.outcome !== 'erased')
        throw new Error('Retention requires a completed Content erasure job');
      const accountId = progress.account_id;
      // The durable owner keys shrink. Never return the account or decision cursor to DBOS.
      const page = await purgeAccountStatementsPage({ pool }, accountId, { asOf: new Date(asOf), after: null });
      if (!page.nextDueAt)
        await resolveRetention({ pool }, { accountId, participant: 'content', store: 'content.moderation_decision' });
      return page.nextDueAt?.toISOString() ?? null;
    },
    { name: 'content.account-erasure.retention-page', retriesAllowed: true, maxAttempts: 10, intervalSeconds: 1 },
  );
  DBOS.registerWorkflow(
    async (jobId: string, dueAt: string) => {
      for (;;) {
        const waitMs = Date.parse(dueAt) - context.clock().getTime();
        if (waitMs > 0) await DBOS.sleep(waitMs);
        const next = await purge(jobId, context.clock().toISOString());
        if (!next) return;
        if (Date.parse(next) > context.clock().getTime()) {
          await enqueueRetention(context, jobId, next);
          return;
        }
      }
    },
    { name: retentionWorkflow },
  );
  if (!context.addNativeEffects) throw new Error('Content account erasure requires native effects admission');
  context.addNativeEffects([createAccountErasureEffect(context)]);
}
