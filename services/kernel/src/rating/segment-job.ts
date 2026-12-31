import {
  declareVoterEvents,
  RetiredRatingProjection,
  voterProjectionAuthorization,
} from './history-voter-projection.ts';
import { jsonParameter } from '../database/json.ts';
import type { TerminalLease } from './erasure-dispatch.ts';
import lockTerminal from './erasure-dispatch-lock.sql';
import saveTerminal from './erasure-dispatch-save.sql';
import {
  runCommand,
  authoritativeTimeValue,
  type AuthoritativeTime,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import type { RatingCapabilities } from './contract/capabilities.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool, PoolClient } from 'pg';
import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { RatingCounter } from '../access/rating-counter.ts';
import { applyRatingSegmentPageEvent } from './aggregate-effect.ts';
import { withConnection } from '../database/pool.ts';
import type { CloudEvent } from '../events/log.ts';
import { MAX_HISTORY_PAYLOAD_BYTES } from '../history/contract/index.ts';
import { derivedId, partitionOf, routeOf } from '../route/route.ts';
import { ACCESS_EVENTS } from '../access/events.ts';
import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { RATING_EVENTS } from './events.ts';
import { isRatingEligibilityJob, readRatingEligibilityJob, type RatingEligibilityJob } from './eligibility.ts';
import { populationsForVoteKey } from './voter-realms.ts';
import recordErasurePage from './erasure-status-record.sql';
import { updatePopulation } from './population-reservation.ts';
import readRealm from './voter-realm-read.sql';
import readJob from './voter-realm-job-read.sql';
import updateRealm from './voter-realm-update.sql';
import pageVotes from './segment-votes-page.sql';
import readCapped from './voter-realms-capped.sql';
import ensureVoterState from './voter-state-ensure.sql';
import readVoterState from './voter-state-read.sql';
import updateVoterState from './voter-state-update.sql';
import deleteVotePage from './voter-votes-delete-page.sql';
import deletePersonalVotes from './erasure-delete-personal-votes.sql';
import deletePersonalQuestions from './erasure-delete-personal-questions.sql';
import deleteVoterRealms from './erasure-status-delete-realms.sql';
import { finishVoterRealmRemoval, type VoterRealmJob } from './voter-realms.ts';
import { reconcileMergedSubjectVote, resolveSubjectTarget } from './merge-job.ts';

export const RATING_SEGMENT_PAGE_SIZE = 100;
const REALM_CHANGED = 'com.rezics.rating.voter-realm.changed.v1';
const ELIGIBILITY_CHANGED = 'com.rezics.rating.eligibility.changed.v1';
const SEGMENT_PAGE = 'com.rezics.rating.segment.page.v1';
const COUNTER_CHANGED = 'com.rezics.access.rating-counter.changed.v1';

export type SegmentCursor = { questionId: string; targetId: string };
export type SegmentVote = SegmentCursor & {
  countedTargetId?: string | null;
  units: number | null;
  revision: number;
  populations: string[];
  changedAt?: string;
};
export type RatingRealmSegmentJob = {
  voterId: string;
  realmId: string;
  direction: 'adding' | 'removing';
  transitionId: string;
};
export type RatingRekeySegmentJob = {
  voterId: string;
  direction: 'rekey';
  transitionId: string;
  at: string;
  populations: string[];
};
export type RatingSegmentJob = RatingRealmSegmentJob | RatingEligibilityJob | RatingRekeySegmentJob;
export type SegmentPageEventData = {
  voterId: string;
  direction: 'adding' | 'removing' | 'rekey';
  at?: string;
  allowMissing?: boolean;
  erasurePageId?: string;
  votes: SegmentVote[];
};
export type SegmentPageResult = {
  cleanupId?: string;
  eventTime?: string;
  cursor: SegmentCursor | null;
  done: boolean;
  eventData: SegmentPageEventData;
  nextJobs: RatingSegmentJob[];
};

type RealmRow = {
  state: string;
  cursorQuestionId: string | null;
  cursorTargetId: string | null;
  limitQuestionId: string | null;
  limitTargetId: string | null;
  rejoin: boolean;
  transitionId: string;
};

type VotePageInput = {
  route: number;
  voterId: string;
  after: SegmentCursor | null;
  limit: number;
  direction: 'adding' | 'removing' | 'rekey';
  limitKey: SegmentCursor | null;
};
type StoredSegmentVote = SegmentCursor & {
  countedTargetId: string | null;
  units: number | null;
  revision: number;
  changedAt: string;
};

type Queryable = Pick<Pool | PoolClient, 'query'>;

function validId(value: string): boolean {
  return routeOf(value) !== null;
}

function compare(a: SegmentCursor, b: SegmentCursor): number {
  if (a.questionId !== b.questionId) return a.questionId < b.questionId ? -1 : 1;
  return a.targetId === b.targetId ? 0 : a.targetId < b.targetId ? -1 : 1;
}

function cursorOf(questionId: string | null, targetId: string | null): SegmentCursor | null {
  if (questionId === null || targetId === null) return null;
  return { questionId, targetId };
}

function isRatingRekeyJob(job: RatingSegmentJob): job is RatingRekeySegmentJob {
  return job.direction === 'rekey';
}

function validateJob(job: RatingSegmentJob): { voterRoute: number } {
  const voterRoute = routeOf(job.voterId);
  if (
    voterRoute === null ||
    !validId(job.transitionId) ||
    (job.direction !== 'adding' && job.direction !== 'removing' && job.direction !== 'rekey')
  )
    throw new TypeError('Invalid rating segment job');
  if (isRatingEligibilityJob(job)) {
    if (job.populations.length > 101 || job.populations.some((id) => !validId(id)))
      throw new TypeError('Invalid rating eligibility populations');
  } else if (isRatingRekeyJob(job)) {
    if (
      !Number.isFinite(Date.parse(job.at)) ||
      job.populations.length < 1 ||
      job.populations.length > 101 ||
      !job.populations.includes(GLOBAL_CONTEXT.id) ||
      job.populations.some((id) => !validId(id))
    )
      throw new TypeError('Invalid rating re-key populations or time');
  } else if (routeOf(job.realmId) === null) throw new TypeError('Invalid rating segment population');
  return { voterRoute };
}

function validateCursor(cursor: SegmentCursor | null): void {
  if (cursor !== null && (!validId(cursor.questionId) || !validId(cursor.targetId)))
    throw new TypeError('Invalid rating segment cursor');
}

// Both the receipt and the event must fit even if every vote belongs to
// Global and every capped Realm. Reserve 2 KiB for the wrapper and cursor,
// 512 bytes for each vote's identifiers, time, numbers and field names, and
// 40 bytes per quoted UUID with its separator. Recompute in the voter command.
function segmentVoteLimit(cappedRealms: number) {
  const perVote = 512 + 40 * (1 + cappedRealms);
  return Math.min(RATING_SEGMENT_PAGE_SIZE, Math.floor((MAX_HISTORY_PAYLOAD_BYTES - 2048) / perVote));
}

/** Read a bounded keyset page from the voter's partition without loading the member's full vote set. */
export async function readRatingSegmentVotes(client: Queryable, input: VotePageInput): Promise<StoredSegmentVote[]> {
  if (
    !Number.isSafeInteger(input.route) ||
    input.route < 0 ||
    input.route > 65535 ||
    routeOf(input.voterId) !== input.route ||
    !Number.isSafeInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > RATING_SEGMENT_PAGE_SIZE ||
    (input.direction !== 'adding' && input.direction !== 'removing' && input.direction !== 'rekey')
  )
    throw new TypeError('Invalid rating segment vote page');
  validateCursor(input.after);
  validateCursor(input.limitKey);
  if (input.direction === 'adding' && input.limitKey !== null)
    throw new TypeError('Adding segment pages cannot have an upper key');
  const rows = await pageVotes.run(client, {
    route: input.route,
    voter_id: input.voterId,
    after_question_id: input.after?.questionId ?? null,
    after_target_id: input.after?.targetId ?? null,
    limit_question_id: input.limitKey?.questionId ?? null,
    limit_target_id: input.limitKey?.targetId ?? null,
    limit: input.limit,
  });
  return rows.map((row) => ({
    questionId: row.questionId,
    targetId: row.targetId,
    countedTargetId: row.countedTargetId,
    units: row.units === null ? null : Number(row.units),
    revision: Number(row.revision),
    changedAt: row.changedAt,
  }));
}

/** Find the current transition without holding a voter connection while another partition is entered. */
export async function readRatingSegmentJob(
  pool: Pool,
  input: { voterId: string; realmId: string },
): Promise<RatingRealmSegmentJob | null> {
  const route = routeOf(input.voterId);
  if (route === null || routeOf(input.realmId) === null) throw new TypeError('Invalid voter Realm address');
  const row = await withConnection(pool, (client) =>
    readJob.run(client, {
      route,
      voter_id: input.voterId,
      realm_id: input.realmId,
    }),
  );
  if (!row || (row.state !== 'adding' && row.state !== 'removing')) return null;
  return {
    voterId: input.voterId,
    realmId: input.realmId,
    direction: row.state,
    transitionId: row.transitionId,
  };
}

function populationsForJob(job: RatingSegmentJob): string[] {
  return isRatingEligibilityJob(job) || isRatingRekeyJob(job) ? job.populations : [job.realmId];
}

async function changePopulationPending(
  pool: Pool,
  job: RatingSegmentJob,
  populationId: string,
  start: boolean,
  capabilities?: RatingCapabilities,
) {
  const route = routeOf(populationId);
  if (route === null) throw new TypeError('Invalid rating population address');
  // The same transition can be delivered by a removal handoff and a later
  // membership event. Use the same opaque UUIDv8 reservation on either path.
  const token = derivedId(job.transitionId, `rating.segment.population/v1/${populationId}`, route);
  await updatePopulation(pool, capabilities?.command ?? runCommand, token, populationId, start);
}

/** Mark each affected population as updating once for this durable transition. */
export async function beginRatingPopulationJob(
  pool: Pool,
  job: RatingSegmentJob,
  capabilities?: RatingCapabilities,
): Promise<void> {
  validateJob(job);
  for (const populationId of populationsForJob(job))
    await changePopulationPending(pool, job, populationId, true, capabilities);
}

/** Complete a Realm job once; replacement jobs are counted before the old transition is removed. */
export async function finishRatingPopulationJob(
  pool: Pool,
  job: RatingSegmentJob,
  nextJobs: readonly RatingSegmentJob[] = [],
  capabilities?: RatingCapabilities,
): Promise<void> {
  for (const next of new Map(nextJobs.map((item) => [item.transitionId, item])).values())
    await beginRatingPopulationJob(pool, next, capabilities);

  validateJob(job);
  for (const populationId of populationsForJob(job))
    await changePopulationPending(pool, job, populationId, false, capabilities);
}

/** Page in the voter home; production receipts replay the committed page until its aggregate delivery completes. */
export async function processRatingSegmentPage(
  pool: Pool,
  input: RatingSegmentJob & { after: SegmentCursor | null; cleanupId?: string },
  ratingCounter?: RatingCounter,
  capabilities?: RatingCapabilities,
  terminal?: TerminalLease,
): Promise<SegmentPageResult> {
  const { voterRoute } = validateJob(input);
  validateCursor(input.after);
  if (input.cleanupId !== undefined && (!isRatingEligibilityJob(input) || !validId(input.cleanupId)))
    throw new TypeError('Invalid rating erasure continuation');
  const data = (votes: SegmentVote[], allowMissing = true): SegmentPageEventData =>
    isRatingRekeyJob(input)
      ? { voterId: input.voterId, direction: 'rekey', at: input.at, allowMissing, votes }
      : { voterId: input.voterId, direction: input.direction, votes };
  if (
    terminal &&
    (ratingCounter ||
      !isRatingEligibilityJob(input) ||
      input.direction !== 'removing' ||
      terminal.route !== voterRoute ||
      terminal.voter_id !== input.voterId)
  )
    throw new TypeError('Invalid Rating terminal dispatch');
  const pageCommand = {
    maintenance: true as const,
    partition: partitionOf(voterRoute),
    ...(!terminal && { authorization: voterProjectionAuthorization(input.voterId) }),
  };
  const options = ratingCounter
    ? {
        ...pageCommand,
        principal: { kind: 'account' as const, id: input.voterId },
        receipt: {
          kind: 'rating.segment.page',
          key: input.cleanupId
            ? `${input.transitionId}:cleanup:${input.cleanupId}`
            : `${input.transitionId}:${input.after?.questionId ?? ''}:${input.after?.targetId ?? ''}`,
          digest: createHash('sha256').update(canonicalize(input)!).digest(),
        },
      }
    : pageCommand;
  const producePage = async (
    tx: CommandTransaction,
    command: { transactionId: string; time: AuthoritativeTime },
  ): Promise<{ value: SegmentPageResult; events: CommandEvent[] }> => {
    if (isRatingEligibilityJob(input)) {
      const row = await readVoterState.run(tx, { route: voterRoute, voter_id: input.voterId });
      const activeState = input.direction === 'removing' ? 'leaving' : 'returning';
      const empty = data([]);
      if (!row || row.transitionId !== input.transitionId || row.state !== activeState)
        return {
          value: { cursor: input.after, done: true, eventData: empty, nextJobs: [] },
          events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: empty }],
        };

      if (row.purgeVotes !== Boolean(terminal)) throw new TypeError('Rating purge requires its original source');
      const cursor = cursorOf(row.cursorQuestionId, row.cursorTargetId);
      if (cursor !== null && input.after !== null && compare(cursor, input.after) < 0)
        throw new Error('Rating eligibility checkpoint is ahead of its voter cursor');
      if (cursor !== null && (input.after === null || compare(cursor, input.after) > 0))
        return {
          value: { cursor, done: false, eventData: empty, nextJobs: [] },
          events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: empty }],
        };
      if (cursor === null && input.after !== null)
        throw new Error('Rating eligibility cursor was reset within one transition');

      const realms = await readCapped.run(tx, { route: voterRoute, voter_id: input.voterId });
      const votes = await readRatingSegmentVotes(tx, {
        route: voterRoute,
        voterId: input.voterId,
        after: cursor,
        // A terminal turn bounds destination work too, even for 100 Realms.
        limit: terminal
          ? Math.max(1, Math.floor(RATING_SEGMENT_PAGE_SIZE / input.populations.length))
          : segmentVoteLimit(realms.length),
        direction: input.direction,
        limitKey: null,
      });
      if (votes.length > 0) {
        const mergeEvents: CommandEvent[] = [];
        const page: SegmentVote[] = [];
        const resolvedTargets = new Map<string, string>();
        for (const vote of votes) {
          if (input.direction === 'adding') {
            let resolvedTarget = resolvedTargets.get(vote.targetId);
            if (resolvedTarget === undefined) {
              resolvedTarget = await resolveSubjectTarget(tx, vote.targetId);
              resolvedTargets.set(vote.targetId, resolvedTarget);
            }
            if (resolvedTarget !== vote.targetId) {
              mergeEvents.push(
                ...(await reconcileMergedSubjectVote(tx, {
                  route: voterRoute,
                  voterId: input.voterId,
                  questionId: vote.questionId,
                  sourceTargetId: vote.targetId,
                  survivorId: resolvedTarget,
                  mode: 'return',
                })),
              );
              continue;
            }
          }
          page.push({
            ...vote,
            populations: [GLOBAL_CONTEXT.id, ...populationsForVoteKey(vote, realms)],
          });
        }
        const last = votes.at(-1)!;
        if (row.purgeVotes) {
          await deleteVotePage.run(tx, {
            route: voterRoute,
            voter_id: input.voterId,
            after_question_id: cursor?.questionId ?? null,
            after_target_id: cursor?.targetId ?? null,
            through_question_id: last.questionId,
            through_target_id: last.targetId,
          });
        }
        await updateVoterState.run(tx, {
          route: voterRoute,
          voter_id: input.voterId,
          state: row.state,
          cursor_question_id: last.questionId,
          cursor_target_id: last.targetId,
          transition_id: row.transitionId,
          purge_votes: row.purgeVotes,
          populations: input.populations,
        });
        const eventData = data(page);
        if (row.purgeVotes) {
          eventData.erasurePageId = command.transactionId;
          await recordErasurePage.run(tx, {
            route: voterRoute,
            voter_id: input.voterId,
            page_id: command.transactionId,
            terminal: false,
            had_votes: false,
          });
        }
        return {
          value: {
            cursor: { questionId: last.questionId, targetId: last.targetId },
            done: false,
            eventData,
            nextJobs: [],
          },
          events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: eventData }, ...mergeEvents],
        };
      }

      if (row.purgeVotes) {
        // A full cleanup page leaves the vote cursor unchanged. The dispatch
        // turn still advances so the next worker can resume all three queues.
        const more = () => ({
          value: { cursor, cleanupId: command.transactionId, done: false, eventData: empty, nextJobs: [] },
          events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: empty }],
        });
        const owner = { route: voterRoute, voter_id: input.voterId };
        const personal = await deletePersonalVotes.run(tx, owner);
        const definitions =
          personal.length === RATING_SEGMENT_PAGE_SIZE
            ? []
            : await deletePersonalQuestions.run(tx, { owner_id: input.voterId });
        // Retain presence across pages. Completion also requires ineligible state,
        // empty account prefixes and every ordinary population acknowledgement.
        if (personal.length || definitions.length)
          await recordErasurePage.run(tx, { ...owner, page_id: row.transitionId, terminal: true, had_votes: true });
        if (personal.length === RATING_SEGMENT_PAGE_SIZE || definitions.length === RATING_SEGMENT_PAGE_SIZE)
          return more();
        const deleted = await deleteVoterRealms.run(tx, owner);
        if (deleted.length)
          await recordErasurePage.run(tx, { ...owner, page_id: row.transitionId, terminal: true, had_votes: true });
        if (deleted.length === RATING_SEGMENT_PAGE_SIZE) return more();
        await recordErasurePage.run(tx, {
          route: voterRoute,
          voter_id: input.voterId,
          page_id: row.transitionId,
          terminal: true,
          had_votes: row.cursorQuestionId !== null,
        });
      }
      await updateVoterState.run(tx, {
        route: voterRoute,
        voter_id: input.voterId,
        state: input.direction === 'removing' ? 'ineligible' : 'eligible',
        cursor_question_id: null,
        cursor_target_id: null,
        transition_id: row.transitionId,
        purge_votes: false,
        populations: [],
      });
      return {
        value: { cursor, done: true, eventData: empty, nextJobs: [] },
        events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: empty }],
      };
    }

    if (isRatingRekeyJob(input)) {
      const eligibility = await readVoterState.run(tx, { route: voterRoute, voter_id: input.voterId });
      const allowMissing = !eligibility || eligibility.state === 'eligible' || eligibility.state === 'returning';
      const realms = allowMissing ? await readCapped.run(tx, { route: voterRoute, voter_id: input.voterId }) : [];
      const votes = await readRatingSegmentVotes(tx, {
        route: voterRoute,
        voterId: input.voterId,
        after: input.after,
        limit: segmentVoteLimit(realms.length),
        direction: input.direction,
        limitKey: null,
      });
      if (votes.length === 0)
        return {
          value: { cursor: input.after, done: true, eventData: data([]), nextJobs: [] },
          events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: data([]) }],
        };

      const page = votes.map((vote) => ({
        ...vote,
        changedAt: vote.changedAt,
        populations: allowMissing ? [GLOBAL_CONTEXT.id, ...populationsForVoteKey(vote, realms)] : [],
      }));
      const last = votes.at(-1)!;
      const eventData = data(page, allowMissing);
      return {
        value: {
          cursor: { questionId: last.questionId, targetId: last.targetId },
          done: false,
          eventData,
          nextJobs: [],
        },
        events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: eventData }],
      };
    }

    const row = (await readRealm.run(tx, {
      route: voterRoute,
      voter_id: input.voterId,
      realm_id: input.realmId,
    })) as RealmRow | null;
    const empty = data([]);
    if (!row || row.transitionId !== input.transitionId || row.state !== input.direction)
      return {
        value: { cursor: input.after, done: true, eventData: empty, nextJobs: [] },
        events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: empty }],
      };

    const cursor = cursorOf(row.cursorQuestionId, row.cursorTargetId);
    if (cursor !== null && input.after !== null && compare(cursor, input.after) < 0)
      throw new Error('Rating segment checkpoint is ahead of its voter Realm cursor');
    if (cursor !== null && (input.after === null || compare(cursor, input.after) > 0))
      return {
        value: { cursor, done: false, eventData: empty, nextJobs: [] },
        events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: empty }],
      };
    if (cursor === null && input.after !== null)
      throw new Error('Rating segment cursor was reset within one transition');

    const limitKey = row.state === 'removing' ? cursorOf(row.limitQuestionId, row.limitTargetId) : null;
    const votes = await readRatingSegmentVotes(tx, {
      route: voterRoute,
      voterId: input.voterId,
      after: cursor,
      limit: RATING_SEGMENT_PAGE_SIZE,
      direction: input.direction,
      limitKey,
    });
    if (votes.length > 0) {
      const last = votes.at(-1)!;
      await updateRealm.run(tx, {
        route: voterRoute,
        voter_id: input.voterId,
        realm_id: input.realmId,
        state: input.direction,
        cursor_question_id: last.questionId,
        cursor_target_id: last.targetId,
        limit_question_id: row.limitQuestionId,
        limit_target_id: row.limitTargetId,
        rejoin: row.rejoin,
        transition_id: row.transitionId,
      });
      await ensureVoterState.run(tx, { route: voterRoute, voter_id: input.voterId });
      const eligibility = await readVoterState.run(tx, { route: voterRoute, voter_id: input.voterId });
      const allowAdding = eligibility?.state === 'eligible' || eligibility?.state === 'returning';
      const eventData = data(
        votes.map((vote) => ({
          ...vote,
          populations: input.direction === 'removing' || allowAdding ? [input.realmId] : [],
        })),
      );
      return {
        value: {
          cursor: { questionId: last.questionId, targetId: last.targetId },
          done: false,
          eventData,
          nextJobs: [],
        },
        events: [{ type: SEGMENT_PAGE, subject: input.voterId, data: eventData }],
      };
    }

    let nextJobs: VoterRealmJob[] = [];
    if (row.state === 'adding') {
      await updateRealm.run(tx, {
        route: voterRoute,
        voter_id: input.voterId,
        realm_id: input.realmId,
        state: 'counted',
        cursor_question_id: null,
        cursor_target_id: null,
        limit_question_id: null,
        limit_target_id: null,
        rejoin: false,
        transition_id: row.transitionId,
      });
    } else {
      nextJobs = await finishVoterRealmRemoval(tx, {
        route: voterRoute,
        voterId: input.voterId,
        realmId: input.realmId,
        transitionId: command.transactionId,
      });
    }
    const eventData = empty;
    return {
      value: { cursor, done: true, eventData, nextJobs },
      events: [
        { type: SEGMENT_PAGE, subject: input.voterId, data: eventData },
        ...nextJobs.map((next) => ({
          type: REALM_CHANGED,
          subject: input.voterId,
          data: { voterId: input.voterId, realmId: next.realmId },
        })),
      ],
    };
  };
  const outcome = await (capabilities?.command ?? runCommand)(pool, options, async (tx, command) => {
    if (terminal) {
      const state = await lockTerminal.run(tx, terminal);
      if (
        !state ||
        state.phase !== 'paging' ||
        state.delivery !== null ||
        state.transitionId !== input.transitionId ||
        state.questionId !== (input.after?.questionId ?? null) ||
        state.targetId !== (input.after?.targetId ?? null) ||
        !isRatingEligibilityJob(input) ||
        state.populations.length !== input.populations.length ||
        state.populations.some((id, index) => id !== input.populations[index])
      )
        throw new Error('Rating terminal claim changed');
    }
    const result = await producePage(tx, command);
    const eventTime = authoritativeTimeValue(command.time);
    if (terminal) {
      // A deleted user has no credential, replay receipt or private outbox
      // event. Keep the exact page at the source until every receiver commits.
      const page = result.value.eventData;
      if (
        result.events.length !== 1 ||
        result.events[0]?.type !== SEGMENT_PAGE ||
        (page.votes.length !== 0) !== (page.erasurePageId === command.transactionId) ||
        page.direction !== 'removing' ||
        page.voterId !== terminal.voter_id ||
        result.value.nextJobs.length
      )
        throw new Error('Unexpected Rating terminal page effects');
      const saved = await saveTerminal.run(tx, {
        ...terminal,
        phase: result.value.done ? 'finishing' : 'paging',
        population_index: 0,
        delivery: jsonParameter(page.votes.length ? page : null),
        delivery_at: page.votes.length ? eventTime : '',
      });
      if (!saved) throw new Error('Stale Rating terminal page');
      return {
        value: { ...result.value, eventTime },
        events: [{ type: 'com.rezics.rating.erasure-progressed.v1', data: {} }],
      };
    }
    await declareVoterEvents(tx, input.voterId, result.events, ratingCounter ? 'rating.segment.page' : undefined);
    return { ...result, value: { ...result.value, eventTime } };
  }).catch((error: unknown) => {
    if (!terminal && error instanceof RetiredRatingProjection) return null;
    throw error;
  });
  if (outcome === null) return { cursor: input.after, done: true, eventData: data([]), nextJobs: [] };
  if (!outcome) throw new Error('Voter partition is unavailable while paging rating votes');
  if (ratingCounter) {
    await applyRatingSegmentPageEvent(
      pool,
      ratingCounter,
      {
        specversion: '1.0',
        id: outcome.transactionId,
        source: `urn:rezics:log:${outcome.partition}.${outcome.epoch}`,
        sequence: outcome.position.toString().padStart(19, '0'),
        type: SEGMENT_PAGE,
        subject: input.voterId,
        time: outcome.value.eventTime!,
        datacontenttype: 'application/json',
        data: outcome.value.eventData,
      },
      capabilities,
    );
  }
  return outcome.value;
}

type SegmentSource =
  | { action: 'realm'; voterId: string; realmId: string }
  | { action: 'eligibility'; voterId: string }
  | { action: 'rekey'; voterId: string; transitionId: string; at: string };

// The queue pins the original outbox position. Resolve the voter and exact
// transfer instant from that same event every time, including terminal retries.
function segmentSource(event: CloudEvent): SegmentSource {
  if (event.type === COUNTER_CHANGED && Value.Check(ACCESS_EVENTS()[COUNTER_CHANGED], event.data)) {
    const { accountId, at } = event.data;
    if (event.subject === accountId && validId(accountId) && validId(event.id) && Number.isFinite(Date.parse(at)))
      return { action: 'rekey', voterId: accountId, transitionId: event.id, at };
  } else if (event.type === REALM_CHANGED && Value.Check(RATING_EVENTS()[REALM_CHANGED], event.data)) {
    const { voterId, realmId } = event.data;
    if (event.subject === voterId && validId(voterId) && validId(realmId)) return { action: 'realm', voterId, realmId };
  } else if (event.type === ELIGIBILITY_CHANGED && Value.Check(RATING_EVENTS()[ELIGIBILITY_CHANGED], event.data)) {
    const { voterId } = event.data;
    if (event.subject === voterId && validId(voterId)) return { action: 'eligibility', voterId };
  }
  throw new TypeError('Invalid rating segment transition event');
}

async function snapshotTransition(pool: Pool, source: SegmentSource): Promise<RatingSegmentJob | null> {
  if (source.action === 'realm') return readRatingSegmentJob(pool, source);
  if (source.action === 'eligibility') return readRatingEligibilityJob(pool, source);
  const { voterId, transitionId, at } = source;
  const realms = await withConnection(pool, (client) =>
    readCapped.run(client, { route: routeOf(voterId)!, voter_id: voterId }),
  );
  return {
    voterId,
    direction: 'rekey',
    transitionId,
    at,
    populations: [GLOBAL_CONTEXT.id, ...realms.map(({ realmId }) => realmId)],
  };
}

const segmentProgress = Type.Object(
  {
    action: Type.Union([Type.Literal('realm'), Type.Literal('eligibility'), Type.Literal('rekey')]),
    phase: Type.Union([Type.Literal('begin'), Type.Literal('page'), Type.Literal('finish')]),
    direction: Type.Union([Type.Literal('adding'), Type.Literal('removing'), Type.Literal('rekey')]),
    transitionId: Type.String(),
    populations: Type.Array(Type.String(), { maxItems: 101, uniqueItems: true }),
    after: Type.Union([
      Type.Null(),
      Type.Object({ questionId: Type.String(), targetId: Type.String() }, { additionalProperties: false }),
    ]),
    cleanupId: Type.Optional(Type.String()),
    replacing: Type.Optional(Type.String()),
  },
  { additionalProperties: false },
);
type SegmentProgress = Static<typeof segmentProgress>;

function resumeTransition(source: SegmentSource, progress: SegmentProgress): RatingSegmentJob {
  const { voterId } = source;
  const { action, phase, direction, transitionId, populations, after, cleanupId, replacing } = progress;
  if (
    action !== source.action ||
    (phase !== 'page' && (after !== null || cleanupId !== undefined)) ||
    (cleanupId !== undefined && (action !== 'eligibility' || direction !== 'removing' || !validId(cleanupId))) ||
    (replacing !== undefined &&
      (action !== 'realm' || direction !== 'adding' || !validId(replacing) || replacing === transitionId)) ||
    [transitionId, ...populations, after?.questionId, after?.targetId, cleanupId, replacing].includes(voterId)
  )
    throw new TypeError('Invalid rating segment checkpoint');
  validateCursor(after);
  let job: RatingSegmentJob;
  if (source.action === 'rekey') {
    if (direction !== 'rekey' || transitionId !== source.transitionId)
      throw new TypeError('Invalid rating re-key transition');
    job = { voterId, direction, transitionId, populations, at: source.at };
  } else {
    if (direction === 'rekey') throw new TypeError('Invalid rating segment direction');
    if (source.action === 'realm') {
      if (populations.length !== 1 || (replacing === undefined && populations[0] !== source.realmId))
        throw new TypeError('Invalid rating Realm transition');
      job = { voterId, direction, transitionId, realmId: populations[0]! };
    } else job = { voterId, direction, transitionId, eligibility: true, populations };
  }
  validateJob(job);
  return job;
}

// Project only anonymous transition coordinates. Never serialize a native
// page result, callback error or successor job into queue progress.
function checkpoint(
  source: SegmentSource,
  job: RatingSegmentJob,
  phase: SegmentProgress['phase'],
  replacing?: string,
  cursor?: SegmentCursor | null,
  cleanupId?: string,
) {
  const progress: SegmentProgress = {
    action: source.action,
    phase,
    direction: job.direction,
    transitionId: job.transitionId,
    populations: populationsForJob(job),
    after: cursor ? { questionId: cursor.questionId, targetId: cursor.targetId } : null,
    ...(replacing !== undefined && { replacing }),
    ...(cleanupId !== undefined && { cleanupId }),
  };
  if (job.voterId !== source.voterId || !Value.Check(segmentProgress, progress))
    throw new TypeError('Invalid rating segment transition');
  resumeTransition(source, progress);
  return { done: false, progress };
}

/** One durable boundary. Snapshot before the first pending write so a lost
 * reply cannot swap a partially counted transition for a newer membership.
 * Page receipts remain authoritative through foreground aggregate delivery. */
export async function advanceRatingSegment(
  pool: Pool,
  event: CloudEvent,
  progress: unknown,
  counter: RatingCounter,
  capabilities?: RatingCapabilities,
): Promise<{ done: boolean; progress: object | null }> {
  const source = segmentSource(event);
  if (typeof counter !== 'function') throw new TypeError('Missing rating counter');
  if (progress === null) {
    const job = await snapshotTransition(pool, source);
    return job ? checkpoint(source, job, 'begin') : { done: true, progress: null };
  }
  if (!Value.Check(segmentProgress, progress)) throw new TypeError('Invalid rating segment progress');
  const job = resumeTransition(source, progress);
  const { phase, after, cleanupId, replacing } = progress;
  if (phase === 'begin') {
    if (replacing !== undefined && source.action === 'realm') {
      const previous: RatingRealmSegmentJob = {
        voterId: source.voterId,
        realmId: source.realmId,
        transitionId: replacing,
        direction: 'removing',
      };
      await finishRatingPopulationJob(pool, previous, [job], capabilities);
    } else await beginRatingPopulationJob(pool, job, capabilities);
    return checkpoint(source, job, 'page', replacing);
  }
  if (phase === 'finish') {
    await finishRatingPopulationJob(pool, job, [], capabilities);
    return { done: true, progress: null };
  }
  const page = await processRatingSegmentPage(
    pool,
    { ...job, after, ...(cleanupId !== undefined && { cleanupId }) },
    counter,
    capabilities,
  );
  if (!page.done) return checkpoint(source, job, 'page', replacing, page.cursor, page.cleanupId);
  if (!page.nextJobs.length) return checkpoint(source, job, 'finish', replacing);
  // A removal can promote or rejoin one Realm. Own its pages until settlement:
  // the later membership event may already see a superseding transition. Both
  // paths share the same transition/cursor receipts and pending counters.
  const next = page.nextJobs[0]!;
  if (
    source.action !== 'realm' ||
    job.direction !== 'removing' ||
    page.nextJobs.length !== 1 ||
    !('realmId' in next) ||
    next.direction !== 'adding'
  )
    throw new TypeError('Invalid rating Realm handoff');
  return checkpoint(source, next, 'begin', job.transitionId);
}
