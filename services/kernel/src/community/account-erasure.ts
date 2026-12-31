import { jsonParameter } from '../database/json.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { acknowledgeErasure, resolveRetention, eraseAccountNoticesPage } from './domain-ports.ts';
import type { RetentionException } from '../access/erasure.ts';
import { authoritativeTimeValue, noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import type { NativeEffect } from '../events/effects.ts';
import { enqueueWorkIntent } from '../work/client.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import type { CommunityAmbient } from './ambient.ts';
import { readHistoryOwnerCoverage, verifyHistoryOwnerCoverage } from '../history/application/index.ts';
import { captureCommunitySources, communityEvidence } from './account-erasure-source.ts';
import { erasureEvent } from './erasure-event.ts';
import admit from './account-erasure-admit.sql';
import readJob from './account-erasure-job.sql';
import readStatus from './account-erasure-status.sql';
import save from './account-erasure-save.sql';
import { eraseAccountMembershipsPage, type MembershipErasureCursor } from './account-erasure-memberships.ts';
import { eraseAccountRevisionsPage } from './account-erasure-revisions.ts';
import {
  communityRecordKinds,
  eraseAccountCommunityRecordsPage,
  purgeAccountBanReasonsPage,
  type CommunityRecordsCursor,
} from './account-erasure-records.ts';
import type { NoticeErasureCursor } from '../content/notices.ts';
import { readRatingErasureDone, verifyRatingErasureDone } from '../rating/erasure-evidence.ts';
import nextDue from './account-erasure-records-next-due.sql';

const workflow = 'community.account-erasure.step';
const retentionWorkflow = 'community.account-erasure.retention';
const RETENTION_PURPOSE = 'Ban reasons kept for complaints by the banned person, open six months after each ban';
const RECHECK_DELAY_MS = 600_000;
const SHORT_RECHECK_MS = 5_000;

type Phase = 'close' | 'memberships' | 'revisions' | 'records' | 'notices' | 'rating' | 'proof' | 'complete';
type Cursor = MembershipErasureCursor | NoticeErasureCursor | CommunityRecordsCursor | string | null;
type Progress = {
  step: string;
  phase: Phase;
  cursor: Cursor;
  account_id: string;
  at: string;
  job_id: string;
  community_found: boolean;
  phase_pending: boolean;
  reasons_kept_until: Date | null;
  rating_had_votes: boolean;
};
type Continuation = {
  phase: Phase;
  step: number;
  delayMs?: number;
  ratingDueAt?: string;
  retentionAt?: string | null;
} | null;
type Page = {
  next: Cursor;
  found: number;
  pending: number;
  reasonsKeptUntil?: string | null;
  waitingForOwner?: boolean;
};

function homeRoute(accountId: string): number {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid community account-erasure identity');
  return route;
}

function workflowId(jobId: string, phase: Phase, step: number): string {
  return `community-account-erasure:${jobId}:${phase}:${step}`;
}

const phases: readonly string[] = [
  'close',
  'memberships',
  'revisions',
  'records',
  'notices',
  'rating',
  'proof',
  'complete',
];

function isRecordKind(value: string): value is CommunityRecordsCursor['kind'] {
  return (communityRecordKinds as readonly string[]).includes(value);
}

function isRecordsCursor(value: unknown): value is CommunityRecordsCursor {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    isRecordKind(value.kind) &&
    'dueAt' in value &&
    typeof value.dueAt === 'string' &&
    'ownerRoute' in value &&
    typeof value.ownerRoute === 'number' &&
    'ownerId' in value &&
    typeof value.ownerId === 'string' &&
    'key' in value &&
    typeof value.key === 'string'
  );
}

function pageCursor(value: unknown, label: string): Cursor {
  if (value === null || typeof value === 'string' || isRecordsCursor(value)) return value;
  throw new TypeError(`Invalid ${label} erasure cursor`);
}

function recordsCursor(value: Cursor): CommunityRecordsCursor | null {
  if (value === null) return null;
  if (!isRecordsCursor(value)) throw new TypeError('Invalid community records erasure cursor in progress');
  return value;
}

function stringCursor(value: Cursor, label: string): string | null {
  if (value === null || typeof value === 'string') return value;
  throw new TypeError(`Invalid ${label} erasure cursor in progress`);
}

function later(left: Date | null, right: string | null): Date | null {
  if (right === null) return left;
  const value = new Date(right);
  if (!Number.isFinite(value.getTime())) throw new TypeError('Invalid community ban-reason expiry');
  return left === null || value.getTime() > left.getTime() ? value : left;
}

async function readProgress(pool: Pool, jobId: string): Promise<Progress> {
  const row = await withConnection(pool, (tx) => readStatus.run(tx, { job_id: jobId }));
  if (!row || !phases.includes(row.phase) || row.version !== 1 ||
      (row.phase === 'complete') !== (row.outcome !== null) || (row.phase !== 'close' && !row.closed))
    throw new Error('Community erasure requires its native job and committed barrier');
  return {
    ...row,
    phase: row.phase as Phase,
    cursor: pageCursor(row.cursor, row.phase),
    reasons_kept_until: row.reasons_kept_until ? new Date(row.reasons_kept_until) : null,
  };
}

function address(progress: Progress) {
  return {
    account_id: progress.account_id,
    route: homeRoute(progress.account_id),
    job_id: progress.job_id,
    step: BigInt(progress.step),
    at: progress.at,
  };
}

function resume(progress: Progress): Continuation {
  const page = { phase: progress.phase, step: Number(progress.step) };
  if (progress.phase !== 'rating' || !progress.phase_pending) return page;
  // A crash may leave committed progress but no SDK step result or successor.
  const due = progress.cursor;
  if (typeof due !== 'string' || !Number.isFinite(Date.parse(due)) || new Date(due).toISOString() !== due)
    throw new TypeError('Invalid Rating erasure recheck time');
  return { ...page, ratingDueAt: due };
}

async function persist(
  context: WorkContext,
  progress: Progress,
  next: {
    phase: Phase;
    cursor: Cursor;
    found: boolean;
    pending: boolean;
    reasonsKeptUntil: Date | null;
    ratingHadVotes: boolean;
  },
): Promise<string | null> {
  const key = address(progress);
  const { value } = await runCommand(
    context.pool,
    { partition: partitionOf(key.route), maintenance: true, clock: context.clock },
    async (tx, command) => {
      const wait = progress.phase === 'rating' && !progress.phase_pending ? SHORT_RECHECK_MS : RECHECK_DELAY_MS;
      const ratingDueAt =
        next.phase === 'rating' && next.pending
          ? new Date(Date.parse(authoritativeTimeValue(command.time)) + wait).toISOString()
          : null;
      const updated = await save.run(tx, {
        ...key, phase: next.phase, cursor: jsonParameter(ratingDueAt ?? next.cursor),
        found: next.found, pending: next.pending, expiry: next.reasonsKeptUntil?.toISOString() ?? null,
        votes: next.ratingHadVotes,
      });
      if (!updated) throw new Error('Community account-erasure progress changed unexpectedly');
      return { value: ratingDueAt, events: [erasureEvent()] };
    },
  );
  return value;
}

async function phasePage(
  context: WorkContext,
  accountId: string,
  progress: Progress,
  ambient: CommunityAmbient,
): Promise<Page> {
  const { pool, clock } = context;
  if (progress.phase === 'memberships') {
    return eraseAccountMembershipsPage(
      { pool, access: context.getAuthorization().access, clock, deadlineNow: ambient.deadlineNow },
      accountId,
      stringCursor(progress.cursor, 'membership'),
    );
  }
  if (progress.phase === 'revisions')
    return eraseAccountRevisionsPage({ pool }, accountId, stringCursor(progress.cursor, 'revision'));
  if (progress.phase === 'records') {
    const result = await eraseAccountCommunityRecordsPage({ pool, clock }, accountId, {
      erasedAt: progress.at,
      after: recordsCursor(progress.cursor),
    });
    return {
      next: result.next,
      found: result.found,
      pending: result.pending,
      reasonsKeptUntil: result.reasonsKeptUntil,
    };
  }
  if (progress.phase === 'notices')
    return eraseAccountNoticesPage({ pool }, accountId, stringCursor(progress.cursor, 'notice'));
  throw new Error(`Community account-erasure phase ${progress.phase} is not a page phase`);
}

/** The preliminary read chooses a bounded repair. The acknowledgement repeats all
 * native checks under the barrier and commits the final cursor with its receipt. */
async function prove(context: WorkContext, progress: Progress, hadVotes: boolean, ambient: CommunityAmbient) {
  const { pool, clock } = context;
  const key = address(progress);
  const { account_id: accountId, route: accountRoute, at } = key;
  const barrier = { accountId, accountRoute, version: 1, at };
  const { value: evidence } = await runCommand(
    pool,
    { partition: partitionOf(accountRoute), maintenance: true, clock },
    async (tx) => noEffect(await communityEvidence(tx, key)),
  );
  if (evidence.roles.length || evidence.memberships || evidence.revisions || evidence.records || evidence.notices)
    return 'repair' as const;
  if (evidence.late) return 'wait' as const;
  // Retained keys survive a lost page reply and carry their own exact expiry.
  const expiry = evidence.latest ? new Date(evidence.latest) : null;
  if (evidence.earliest && (!expiry || Date.parse(evidence.earliest) <= Date.parse(at)))
    throw new Error('Invalid Community retention frontier');

  const community = await readHistoryOwnerCoverage({ pool }, barrier, 'community', { deadline: ambient.deadlineNow() + 5000 });
  if (community.state === 'pending') return 'wait' as const;
  const rating = await readHistoryOwnerCoverage({ pool }, barrier, 'rating', { deadline: ambient.deadlineNow() + 5000 });
  if (rating.state === 'pending') return 'wait' as const;
  const applicable = progress.community_found || progress.rating_had_votes || hadVotes || evidence.applicable ||
    community.applicable || rating.applicable;
  const retained: readonly RetentionException[] = expiry
    ? [{ store: 'community.realm_ban', fields: ['reason'], purpose: RETENTION_PURPOSE, expiresAt: expiry }]
    : [];

  await acknowledgeErasure(
    {
      pool, clock,
      async verify(tx) {
        const current = await readStatus.run(tx, key);
        if (!current || current.account_id !== accountId || current.phase !== 'proof' || current.step !== progress.step ||
            current.at !== at || !current.closed || current.outcome !== null ||
            current.community_found !== progress.community_found || current.rating_had_votes !== progress.rating_had_votes)
          throw new Error('Community erasure lost its exact pending step');
        const proof = await communityEvidence(tx, key);
        const terminal = await verifyRatingErasureDone(tx, accountId);
        if (!terminal.done || terminal.hadVotes !== hadVotes || proof.late || proof.roles.length ||
            proof.memberships || proof.revisions || proof.records || proof.notices ||
            proof.earliest !== evidence.earliest || proof.latest !== evidence.latest ||
            !(await verifyHistoryOwnerCoverage(tx, barrier, 'community', community.coverage)) ||
            !(await verifyHistoryOwnerCoverage(tx, barrier, 'rating', rating.coverage)) ||
            !(await save.run(tx, {
              ...key, phase: 'complete', cursor: null, found: applicable, pending: false,
              expiry: expiry?.toISOString() ?? null, votes: hadVotes,
            }))) throw new Error('Community erasure disposition changed during acknowledgement');
      },
    },
    { accountId, participant: 'community', outcome: applicable ? 'erased' : 'none', retained },
  );
  return { phase: 'complete' as const, step: Number(progress.step) + 1,
    retentionAt: evidence.earliest ? new Date(evidence.earliest).toISOString() : null };
}

function validateRatingStatus(value: unknown): { done: boolean; hadVotes: boolean } {
  if (
    !value ||
    typeof value !== 'object' ||
    !('done' in value) ||
    typeof value.done !== 'boolean' ||
    !('hadVotes' in value) ||
    typeof value.hadVotes !== 'boolean'
  )
    throw new TypeError('Rating erasure status is invalid');
  return { done: value.done, hadVotes: value.hadVotes };
}

async function step(
  context: WorkContext,
  jobId: string,
  expectedStep: number,
  ambient: CommunityAmbient,
): Promise<Continuation> {
  const { pool, clock } = context;
  const progress = await readProgress(pool, jobId);
  const accountId = progress.account_id;
  if (progress.phase === 'complete') {
    // Recover a lost DBOS reply after the acknowledgement transaction.
    const due = await withConnection(pool, (tx) => nextDue.run(tx, address(progress)));
    return { phase: 'complete', step: Number(progress.step),
      retentionAt: due ? new Date(due.due_at).toISOString() : null };
  }
  if (Number(progress.step) !== expectedStep) return resume(progress);

  let nextPhase: Phase = progress.phase;
  let nextCursor = pageCursor(progress.cursor, progress.phase);
  let found = false;
  let pending = false;
  let reasonsKeptUntil: Date | null = progress.reasons_kept_until;
  let ratingHadVotes = false;
  let delayMs: number | undefined;

  try {
    if (progress.phase === 'close') {
      await captureCommunitySources(pool, address(progress), clock);
      nextPhase = 'memberships';
      // A repair sweep already exhausted the immutable owner inventory.
      nextCursor = progress.cursor === 'repair' ? '00000000-0000-0000-0000-000000000000' : null;
    } else if (
      progress.phase === 'memberships' ||
      progress.phase === 'revisions' ||
      progress.phase === 'records' ||
      progress.phase === 'notices'
    ) {
      const page = await phasePage(context, accountId, progress, ambient);
      found = page.found > 0;
      // The membership page rechecks all outstanding intents and retained
      // locators at EOF. A previously pending owner may have settled on wrap.
      // Notice pending also describes only its next page.
      const carry = progress.phase === 'records' || progress.phase === 'revisions';
      const seenPending = page.pending > 0 || (carry && progress.phase_pending);
      if (progress.phase === 'records') reasonsKeptUntil = later(reasonsKeptUntil, page.reasonsKeptUntil ?? null);
      if (page.next !== null) {
        nextCursor = page.next;
        pending = seenPending;
        // Yield the governance worker while waiting for account or role
        // evidence. A moving candidate cursor can continue immediately.
        if (page.waitingForOwner) delayMs = SHORT_RECHECK_MS;
      } else if (seenPending) {
        nextCursor = null;
        pending = false;
        delayMs = RECHECK_DELAY_MS;
      } else {
        nextCursor = null;
        pending = false;
        nextPhase =
          progress.phase === 'memberships'
            ? 'revisions'
            : progress.phase === 'revisions'
              ? 'records'
              : progress.phase === 'records'
                ? 'notices'
                : 'rating';
      }
    } else if (progress.phase === 'rating' || progress.phase === 'proof') {
      const rating = validateRatingStatus(await readRatingErasureDone({ pool }, accountId));
      ratingHadVotes = rating.hadVotes;
      if (!rating.done) {
        nextPhase = 'rating';
        nextCursor = null;
        pending = true;
      } else if (progress.phase === 'rating') {
        nextPhase = 'proof';
        nextCursor = null;
      } else {
        const result = await prove(context, progress, rating.hadVotes, ambient);
        if (typeof result !== 'string') return result;
        nextPhase = result === 'repair' ? 'close' : 'proof';
        nextCursor = result === 'repair' ? 'repair' : null;
        if (result === 'wait') delayMs = SHORT_RECHECK_MS;
      }
    } else {
      throw new Error(`Unknown community account-erasure phase ${progress.phase}`);
    }
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'CommunityErasureProducerUnavailableError') throw error;
    nextPhase = progress.phase;
    nextCursor = progress.cursor;
    pending = false;
    delayMs = RECHECK_DELAY_MS;
  }

  const ratingDueAt = await persist(context, progress, {
    phase: nextPhase,
    cursor: nextCursor,
    found,
    pending,
    reasonsKeptUntil,
    ratingHadVotes,
  });
  return {
    phase: nextPhase,
    step: expectedStep + 1,
    ...(delayMs ? { delayMs } : {}),
    ...(ratingDueAt ? { ratingDueAt } : {}),
  };
}

async function enqueueRetention(context: WorkContext, jobId: string, step: number, dueAt: string) {
  await context.client.enqueue(
    {
      workflowName: retentionWorkflow,
      queueName: 'governance',
      workflowID: `${workflowId(jobId, 'complete', step)}:retention:${dueAt}`,
      workflowIDReusePolicy: 'return-existing',
      delaySeconds: Math.max(0, Date.parse(dueAt) - context.clock().getTime()) / 1000,
    },
    jobId,
    dueAt,
  );
}

async function enqueue(context: WorkContext, jobId: string, next: Exclude<Continuation, null>) {
  const remaining = next.ratingDueAt
    ? Math.max(0, Date.parse(next.ratingDueAt) - context.clock().getTime())
    : next.delayMs;
  await context.client.enqueue(
    {
      workflowName: workflow,
      queueName: 'governance',
      workflowID: workflowId(jobId, next.phase, next.step),
      workflowIDReusePolicy: 'return-existing',
      // Persist the wait on the successor so this page can release its governance slot.
      ...(remaining ? { delaySeconds: remaining / 1000 } : {}),
    },
    jobId,
    next.step,
  );
}

export function createCommunityAccountErasureEffect(context: Pick<WorkContext, 'client'>): NativeEffect {
  return {
    name: 'community_account_erasure',
    types: ['com.rezics.access.account-tombstoned.v1'],
    delivery: 'native',
    async admit(tx, event) {
      const accountId = (event.data as { accountId?: unknown }).accountId;
      const source = /^urn:rezics:log:([0-9]+)\.([1-9][0-9]*)$/.exec(event.source);
      if (event.type !== 'com.rezics.access.account-tombstoned.v1' || typeof accountId !== 'string' ||
          event.subject !== accountId || !source || !/^[0-9]{19}$/.test(event.sequence))
        throw new TypeError('Invalid community account-erasure tombstone event');
      const route = homeRoute(accountId);
      const partition = partitionOf(route);
      if (Number(source[1]) !== partition) throw new TypeError('Invalid Community tombstone partition');
      const key = { route, account_id: accountId };
      await admit.run(tx, {
        ...key, partition, position: BigInt(event.sequence), event_id: event.id,
        event_epoch: Number(source[2]), data: jsonParameter(event.data), time: event.time,
      });
      const job = await readJob.run(tx, key);
      if (!job) throw new Error('Community erasure requires the original committed tombstone');
      if (job.phase === 'complete') return;
      await enqueueWorkIntent(context.client, tx, {
        queue: 'governance', workflowName: workflow, workflowId: workflowId(job.job_id, 'close', 0),
        input: { accounts: [], job: job.job_id }, arguments: [job.job_id, 0],
      });
    },
  };
}

/** The SDK only receives opaque job IDs, step numbers and scheduling times.
 * Account IDs and private cursors stay in the owner transaction. */
export function registerCommunityAccountErasureWork(context: WorkContext, ambient: CommunityAmbient): void {
  if (!context.addNativeEffects) throw new Error('Community erasure requires native admission');
  context.addNativeEffects([createCommunityAccountErasureEffect(context)]);
  const run = DBOS.registerStep(
    async (jobId: string, expectedStep: number) => step(context, jobId, expectedStep, ambient),
    { name: 'community.account-erasure.run', retriesAllowed: true, maxAttempts: 10, intervalSeconds: 1 },
  );
  DBOS.registerWorkflow(
    async (jobId: string, expectedStep: number) => {
      const next = await run(jobId, expectedStep);
      if (!next) return;
      if (next.phase === 'complete') {
        if (next.retentionAt) await enqueueRetention(context, jobId, next.step, next.retentionAt);
        return;
      }
      await enqueue(context, jobId, next);
    },
    { name: workflow },
  );

  const purge = DBOS.registerStep(
    async (jobId: string, asOf: string) => {
      const progress = await readProgress(context.pool, jobId);
      if (progress.phase !== 'complete' || !progress.reasons_kept_until)
        throw new Error('Missing Community ban retention authority');
      const page = await purgeAccountBanReasonsPage(
        { pool: context.pool, clock: context.clock }, progress.account_id, { asOf },
      );
      if (!page.nextDueAt) {
        await resolveRetention(
          { pool: context.pool, clock: context.clock },
          { accountId: progress.account_id, participant: 'community', store: 'community.realm_ban' },
        );
      }
      return page.nextDueAt;
    },
    { name: 'community.account-erasure.retention-page', retriesAllowed: true, maxAttempts: 10, intervalSeconds: 1 },
  );
  DBOS.registerWorkflow(
    async (jobId: string, firstDueAt: string) => {
      let dueAt = firstDueAt;
      for (;;) {
        const waitMs = Date.parse(dueAt) - context.clock().getTime();
        if (waitMs > 0) await DBOS.sleep(waitMs);
        const next = await purge(jobId, context.clock().toISOString());
        if (next === null) return;
        if (Date.parse(next) > context.clock().getTime()) {
          await enqueueRetention(context, jobId, 0, next);
          return;
        }
        dueAt = next;
      }
    },
    { name: retentionWorkflow },
  );
}
