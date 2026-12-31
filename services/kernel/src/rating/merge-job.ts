import { canCountAt } from './question-target.ts';
import {
  MAX_COMMAND_EVENTS,
  noEffect,
  runCommand,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import type { RatingCapabilities } from './contract/capabilities.ts';
import type { Pool, PoolClient } from 'pg';
import { Value } from 'typebox/value';
import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import {
  beginTransaction,
  rollbackTransaction,
  withBoundedCommandConnection,
  withBoundedReadConnection,
} from '../database/pool.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import type { CloudEvent } from '../events/log.ts';
import { bindCommandHistoryEvidence, declareEventHistory, guardHistoryAccounts } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS, MAX_SCOPE_ACCOUNTS, type AccountReference } from '../history/contract/index.ts';
import { deadlineFor } from '../request/deadline.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { identityEpochStore } from './dependencies.ts';
import type { IdentityEpochState } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { SEMANTIC_EVENTS, SUBJECT_MERGED } from '../semantic/events.ts';
import { IDENTITY_RATING_VOTE_EVENT as VOTE_CHANGED } from './events.ts';
import { readVotePopulations } from './voter-realms.ts';
import claimStatement from './merge-claim.sql';
import openStatement from './merge-open.sql';
import pageStatement from './merge-page.sql';
import readStatement from './merge-read.sql';
import saveStatement from './merge-save.sql';
import voteLock from './vote-lock.sql';
import voteCountedTargetLock from './vote-counted-target-lock.sql';
import voteCountedTargetSet from './vote-counted-target-set.sql';
import resolveTarget from './subject-resolve-target.sql';

const RATING_SUBJECT_MERGE_PAGE_SIZE = 99;
const MERGE_CONSUMER = 'rating_subject_merge_job';

type RatingSubjectMergeJob = { id: string; survivor: string };

export class RatingSubjectTargetPendingError extends Error {
  readonly code: 'identity_epoch_pending' | 'identity_epoch_unavailable';
  readonly targetId: string;

  constructor(code: 'identity_epoch_pending' | 'identity_epoch_unavailable', targetId: string, detail: string) {
    super(`${code}: ${detail}`);
    this.name = 'RatingSubjectTargetPendingError';
    this.code = code;
    this.targetId = targetId;
  }
}

export type RatingIdentityEpochReader = (tx: CommandTransaction, partition: number) => Promise<IdentityEpochState>;
type MergeMode = 'merge' | 'return';

function validId(value: string): boolean {
  return routeOf(value) !== null;
}

function validateJob(job: RatingSubjectMergeJob): void {
  if (!job || !validId(job.id) || !validId(job.survivor) || job.id === job.survivor)
    throw new TypeError('Invalid rating subject merge job');
}

function voteEvent(input: {
  voterId: string;
  questionId: string;
  sourceTargetId: string;
  aggregateTargetId: string;
  previous: number | null;
  units: number | null;
  revision: number;
  populations: string[];
}): CommandEvent {
  return {
    type: VOTE_CHANGED,
    subject: input.voterId,
    data: {
      voterId: input.voterId,
      questionId: input.questionId,
      targetId: input.sourceTargetId,
      ...(input.sourceTargetId === input.aggregateTargetId ? {} : { aggregateTargetId: input.aggregateTargetId }),
      previous: input.previous,
      units: input.units,
      revision: input.revision,
      populations: input.populations,
    },
  };
}

function newerVote(
  candidate: { changedAt: string | null; targetId: string },
  current: { changedAt: string | null; targetId: string },
) {
  if (candidate.changedAt === null || current.changedAt === null) throw new Error('Rating vote has no change time');
  // Equal command times are resolved by target id so multiple source merges converge in either order.
  return (
    candidate.changedAt > current.changedAt ||
    (candidate.changedAt === current.changedAt && candidate.targetId < current.targetId)
  );
}

type Reconciliation = {
  route: number;
  voterId: string;
  questionId: string;
  sourceTargetId: string;
  survivorId: string;
  mode: MergeMode;
};
// A vote locked by cast target may be returning after it stopped counting.
type LockedVote = NonNullable<Awaited<ReturnType<typeof voteLock.run>>>;

/** Segment membership can restore a vote by its original cast target. */
export async function reconcileMergedSubjectVote(
  tx: CommandTransaction,
  input: Reconciliation & { mode: 'return' },
): Promise<CommandEvent[]> {
  const source = await voteLock.run(tx, {
    route: input.route,
    voter_id: input.voterId,
    question_id: input.questionId,
    target_id: input.sourceTargetId,
  });
  return source ? reconcileLockedVote(tx, input, source) : [];
}

async function reconcileLockedVote(
  tx: CommandTransaction,
  input: Reconciliation,
  source: LockedVote,
): Promise<CommandEvent[]> {
  const key = { route: input.route, voter_id: input.voterId, question_id: input.questionId };
  const sourceTargetId = source.targetId;
  const sourceCountedTarget = source.countedTarget;
  if (input.mode === 'merge' && sourceCountedTarget !== input.sourceTargetId) return [];

  const survivorVote = await voteLock.run(tx, { ...key, target_id: input.survivorId });
  const currentCounted = await voteCountedTargetLock.run(tx, { ...key, counted_target: input.survivorId });
  const sourceRevision = Number(source.countedRevision);
  const sourcePopulations = await readVotePopulations(tx, {
    route: input.route,
    voterId: input.voterId,
    questionId: input.questionId,
    targetId: sourceTargetId,
    includeLeaving: input.mode === 'merge',
  });

  const clearSource = async (revision: number): Promise<void> => {
    const cleared = await voteCountedTargetSet.run(tx, {
      ...key,
      target_id: sourceTargetId,
      expected_counted_target: sourceCountedTarget,
      counted_target: null,
      counted_revision: revision,
    });
    if (!cleared) throw new Error('Rating vote count changed while its row was locked');
  };

  if (survivorVote || (source.units !== null && !(await canCountAt(tx, input.questionId, input.survivorId)))) {
    if (input.mode === 'merge' && sourceCountedTarget === input.sourceTargetId) {
      const revision = sourceRevision + 1;
      await clearSource(revision);
      return [
        voteEvent({
          voterId: input.voterId,
          questionId: input.questionId,
          sourceTargetId,
          aggregateTargetId: input.sourceTargetId,
          previous: source.units === null ? null : Number(source.units),
          units: null,
          revision,
          populations: sourcePopulations,
        }),
      ];
    }
    if (sourceCountedTarget !== null) await clearSource(sourceRevision + 1);
    return [];
  }

  const sourceIsCurrent = currentCounted?.targetId === sourceTargetId;
  const candidateWins = !currentCounted || sourceIsCurrent || newerVote(source, currentCounted);
  if (!candidateWins) {
    if (sourceCountedTarget !== null && !sourceIsCurrent) {
      const revision = sourceRevision + 1;
      await clearSource(revision);
      if (input.mode === 'merge')
        return [
          voteEvent({
            voterId: input.voterId,
            questionId: input.questionId,
            sourceTargetId,
            aggregateTargetId: input.sourceTargetId,
            previous: source.units === null ? null : Number(source.units),
            units: null,
            revision,
            populations: sourcePopulations,
          }),
        ];
    }
    return [];
  }

  if (input.mode === 'merge' && sourceCountedTarget !== input.sourceTargetId) return [];

  const events: CommandEvent[] = [];
  let destinationRevision: number;
  if (currentCounted && !sourceIsCurrent) {
    const currentRevision = Number(currentCounted.countedRevision);
    const removalRevision = currentRevision + 1;
    const oldPopulations = await readVotePopulations(tx, {
      route: input.route,
      voterId: input.voterId,
      questionId: input.questionId,
      targetId: currentCounted.targetId,
      includeLeaving: input.mode === 'merge',
    });
    const cleared = await voteCountedTargetSet.run(tx, {
      ...key,
      target_id: currentCounted.targetId,
      expected_counted_target: input.survivorId,
      counted_target: null,
      counted_revision: removalRevision,
    });
    if (!cleared) throw new Error('Current rating vote changed while its row was locked');
    events.push(
      voteEvent({
        voterId: input.voterId,
        questionId: input.questionId,
        sourceTargetId: currentCounted.targetId,
        aggregateTargetId: input.survivorId,
        previous: currentCounted.units === null ? null : Number(currentCounted.units),
        units: null,
        revision: removalRevision,
        populations: oldPopulations,
      }),
    );
    const oldRevision = Math.max(currentRevision, sourceRevision);
    destinationRevision = oldRevision + 2;
  } else if (sourceIsCurrent) {
    destinationRevision = sourceRevision + 1;
  } else destinationRevision = sourceRevision + 1;

  const set = await voteCountedTargetSet.run(tx, {
    ...key,
    target_id: sourceTargetId,
    expected_counted_target: sourceCountedTarget,
    counted_target: input.survivorId,
    counted_revision: destinationRevision,
  });
  if (!set) throw new Error('Merged rating vote changed while its row was locked');

  if (input.mode === 'merge') {
    const sourceRemovalRevision = sourceRevision + 1;
    if (sourceCountedTarget === input.sourceTargetId) {
      events.push(
        voteEvent({
          voterId: input.voterId,
          questionId: input.questionId,
          sourceTargetId,
          aggregateTargetId: input.sourceTargetId,
          previous: source.units === null ? null : Number(source.units),
          units: null,
          revision: sourceRemovalRevision,
          populations: sourcePopulations,
        }),
      );
    }
  }

  const newPopulations = sourcePopulations;
  events.push(
    voteEvent({
      voterId: input.voterId,
      questionId: input.questionId,
      sourceTargetId,
      aggregateTargetId: input.survivorId,
      previous: null,
      units: source.units === null ? null : Number(source.units),
      revision: destinationRevision,
      populations: newPopulations,
    }),
  );
  return events;
}

export async function resolveSubjectTarget(
  client: CommandTransaction,
  targetId: string,
  readEpoch: RatingIdentityEpochReader = (tx, partition) => identityEpochStore().readEpoch(tx, partition),
): Promise<string> {
  if (!validId(targetId)) throw new TypeError('Invalid rating vote target');
  const row = await resolveTarget.run(client, { subject_id: targetId });
  if (!row || typeof row.subjectId !== 'string')
    throw new RatingSubjectTargetPendingError(
      'identity_epoch_unavailable',
      targetId,
      'Semantic direct redirect lookup is unavailable',
    );
  if (row.targetRedirecting || !row.activeTerminal)
    throw new RatingSubjectTargetPendingError(
      'identity_epoch_pending',
      targetId,
      row.targetRedirecting ? 'The direct redirect target is not terminal' : 'The direct redirect target is not active',
    );

  const targetRoute = routeOf(targetId);
  const terminalRoute = routeOf(row.subjectId);
  if (targetRoute === null || terminalRoute === null)
    throw new RatingSubjectTargetPendingError('identity_epoch_unavailable', targetId, 'A route is unavailable');
  // This runs inside the voter command's serializable transaction. Pass native subject homes explicitly;
  // Semantic's default partition zero is topology compatibility, not currentness for these identities.
  const homes = [...new Set([partitionOf(targetRoute), partitionOf(terminalRoute)])].sort(
    (left, right) => left - right,
  );
  for (const home of homes) {
    const state = await readEpoch(client, home);
    if (state.state === 'pending')
      throw new RatingSubjectTargetPendingError(
        'identity_epoch_pending',
        targetId,
        `Semantic identity epoch ${state.job.jobId}@${state.job.epoch} is pending at home ${home}`,
      );
    if (state.state === 'unavailable')
      throw new RatingSubjectTargetPendingError(
        'identity_epoch_unavailable',
        targetId,
        `Semantic identity currentness is unavailable at home ${home} (${state.reason})`,
      );
  }
  return row.subjectId;
}

type MergeClaim = (typeof claimStatement)['~reylo']['input'];

/** Keep the lease, delivery and original event locked only while opening or
 * saving the checkpoint. Voter commands take independent short transactions. */
async function withMergeClaim<T>(pool: Pool, claim: MergeClaim, work: (tx: PoolClient) => Promise<T>) {
  return withBoundedCommandConnection(pool, deadlineFor(15_000), async (tx) => {
    await beginTransaction(tx, tx, 'BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      if (!(await claimStatement.run(tx, claim))) throw new Error('Rating merge delivery is not current');
      const result = await work(tx);
      await tx.query('COMMIT');
      return result;
    } catch (error) {
      await rollbackTransaction(tx);
      throw error;
    }
  });
}

type MergeVote = { questionId: string; voterId: string };

async function processVoterPartition(
  pool: Pool,
  job: RatingSubjectMergeJob,
  partition: number,
  votes: MergeVote[],
  capabilities?: RatingCapabilities,
): Promise<void> {
  // The union of the native parties of all events in a command must fit
  // History's account limit even when every row has a distinct owner.
  const votesPerCommand = MAX_SCOPE_ACCOUNTS - 1;
  for (let offset = 0; offset < votes.length; offset += votesPerCommand) {
    const batch = votes.slice(offset, offset + votesPerCommand);
    await (capabilities?.command ?? runCommand)(pool, { maintenance: true, partition }, async (tx) => {
      const locked: LockedVote[] = [];
      const owners = new Map<string, AccountReference>();
      for (const { voterId, questionId } of batch) {
        const source = await voteCountedTargetLock.run(tx, {
          route: routeOf(voterId)!,
          voter_id: voterId,
          question_id: questionId,
          counted_target: job.id,
        });
        if (!source) continue;
        locked.push(source);
        owners.set(source.voterId, {
          accountId: source.voterId,
          accountRoute: source.route,
          roles: ACCOUNT_ROLE_BITS.voter,
        });
      }
      // An already removed source is a replay. Never mint a fresh guard for
      // such a voter, or modify any still-present vote behind a closed seal.
      if (!locked.length) return noEffect(null);
      await guardHistoryAccounts(tx, partition, [...owners.values()]);
      const events: CommandEvent[] = [];
      for (const source of locked) {
        const moved = await reconcileLockedVote(
          tx,
          {
            route: source.route,
            voterId: source.voterId,
            questionId: source.questionId,
            sourceTargetId: job.id,
            survivorId: job.survivor,
            mode: 'merge',
          },
          source,
        );
        events.push(...moved);
      }
      // The locked counted_target transition and its outbox commit atomically.
      // A retry after any subset of partitions committed sees those rows as absent.
      if (events.length === 0) return noEffect(null);
      // This is a service command. Every changed vote comes from the locked
      // voter row and has its own original account locator.
      bindCommandHistoryEvidence(tx, []);
      await declareEventHistory(
        tx,
        events.map((event) => {
          const owner = event.subject && owners.get(event.subject);
          if (event.type !== VOTE_CHANGED || !owner) throw new Error('Missing merge vote owner');
          return { artifactType: 'outbox-event/v1', accounts: [owner] };
        }),
      );
      return { value: null, events };
    });
  }
}

const tokenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function progressToken(progress: unknown) {
  if (progress === null) return null;
  if (
    !progress ||
    typeof progress !== 'object' ||
    Array.isArray(progress) ||
    Object.keys(progress).length !== 1 ||
    !Object.hasOwn(progress, 'token') ||
    !('token' in progress) ||
    typeof progress.token !== 'string' ||
    !tokenPattern.test(progress.token)
  )
    throw new TypeError('Invalid rating merge progress');
  return progress.token;
}

/** Only the random delivery token crosses a page boundary. The disposable,
 * FK-backed first unprocessed vote stays in the owning database. */
export async function advanceRatingMerge(
  pool: Pool,
  event: CloudEvent,
  progress: unknown,
  capabilities: RatingCapabilities | undefined,
  { eventSeq, lease }: { eventSeq: number; lease: string },
): Promise<{ done: boolean; progress: object | null }> {
  if (
    event.specversion !== '1.0' ||
    event.datacontenttype !== 'application/json' ||
    event.type !== SUBJECT_MERGED ||
    !Value.Check(SEMANTIC_EVENTS[SUBJECT_MERGED], event.data)
  )
    throw new TypeError('Invalid subject merge event');
  const job = event.data as RatingSubjectMergeJob;
  validateJob(job);
  const source = /^urn:rezics:log:(0|[1-9][0-9]{0,3})\.([1-9][0-9]{0,9})$/.exec(event.source);
  if (
    event.subject !== job.id ||
    typeof event.source !== 'string' ||
    !source ||
    Number(source[1]) >= PARTITIONS ||
    Number(source[2]) > 2147483647 ||
    typeof event.id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(event.id) ||
    typeof event.time !== 'string' ||
    typeof event.sequence !== 'string' ||
    !/^[0-9]{19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > 9223372036854775807n ||
    !Number.isInteger(eventSeq) ||
    eventSeq < 0 ||
    eventSeq >= MAX_COMMAND_EVENTS ||
    typeof lease !== 'string' ||
    !tokenPattern.test(lease)
  )
    throw new TypeError('Invalid rating merge delivery');
  const token = progressToken(progress);
  const slot = { partition_no: Number(source[1]), position: BigInt(event.sequence), event_seq: eventSeq };
  const target = { route: routeOf(job.id)!, target_id: job.id };
  const population = { ...target, population_id: GLOBAL_CONTEXT.id };
  const epoch = Number(source[2]);
  const workflow_id = effectWorkflowId(
    { partition: slot.partition_no, position: slot.position, epoch },
    eventSeq,
    MERGE_CONSUMER,
  );
  const claim = {
    ...slot,
    token,
    lease,
    epoch,
    workflow_id,
    event_id: event.id,
    event_time: event.time,
    target_id: job.id,
    survivor_id: job.survivor,
  };
  const anchor = await withMergeClaim(pool, claim, async (tx) => {
    if (token === null) await openStatement.run(tx, { ...slot, ...population });
    return readStatement.run(tx, { ...slot, ...target, token });
  });
  if (!anchor) throw new Error('Rating merge checkpoint is unavailable');
  if (anchor.done) return { done: true, progress: null };

  const votes = await withBoundedReadConnection(pool, deadlineFor(15_000), (tx) =>
    pageStatement.run(tx, {
      ...population,
      voter_id: anchor.voterId,
      question_id: anchor.questionId,
      page_size: RATING_SUBJECT_MERGE_PAGE_SIZE,
    }),
  );
  const groups = new Map<number, MergeVote[]>();
  for (const vote of votes) {
    const route = routeOf(vote.voterId);
    if (route === null || !validId(vote.questionId)) throw new Error('Invalid rating merge vote');
    const home = partitionOf(route);
    const group = groups.get(home) ?? [];
    group.push(vote);
    groups.set(home, group);
  }
  const settled = await Promise.allSettled(
    [...groups].map(([partition, rows]) => processVoterPartition(pool, job, partition, rows, capabilities)),
  );
  for (const result of settled) if (result.status === 'rejected') throw result.reason;

  const last = votes.at(-1);
  const saved = await withMergeClaim(pool, claim, async (tx) => {
    const saved = await saveStatement.run(tx, {
      ...population,
      token: anchor.token,
      revision: BigInt(anchor.revision),
      full: votes.length === RATING_SUBJECT_MERGE_PAGE_SIZE,
      voter_id: last?.voterId ?? null,
      question_id: last?.questionId ?? null,
    });
    if (saved) return saved;
    // Deleting a pending Global vote can move or finish the checkpoint
    // while these commands run. Accept only a newer marker for this lease.
    const current = await readStatement.run(tx, { ...slot, ...target, token: anchor.token });
    if (!current || BigInt(current.revision) <= BigInt(anchor.revision))
      throw new Error('Rating merge checkpoint changed');
    return current;
  });
  if (typeof saved.done !== 'boolean') throw new Error('Rating merge checkpoint is unavailable');
  return { done: saved.done, progress: saved.done ? null : { token: anchor.token } };
}
