import type { RatingCapabilities } from './contract/capabilities.ts';
import { ratingCapabilities } from './adapters/ambient.ts';
import type { Pool, PoolClient } from 'pg';
import {
  readAccount,
  readAccountDiscoveryBindings,
  readPublicViews,
  GrantDeniedError,
  LibraryNotFoundError,
  readableSubjects,
  SubjectIdentityUnavailableError,
  identityEpochStore,
  admitIdentityRatingEffect,
  withReadTransaction,
  activeRelease,
  readSubjectSummaryObservation,
  type SubjectSummary,
} from './dependencies.ts';

import { AccessUnavailableError } from '../access/unavailable.ts';
import type { KernelClock } from '../clock.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { readPartition, type Partition } from '../partition/partition.ts';

import commandGate from '../library/shelf-maintenance-gate-read.sql';
import { ProblemError } from '../http/problem-error.ts';

import type { Access, AccountActor, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { IdentityMapping } from '../semantic/identity-adapters/identity-epoch-contract.ts';

import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { requireGlobalQuestionRead, requireRealmQuestionRead } from './question-directory.ts';
import { ratingQuestionView, type RatingQuestionView } from './question-view.ts';
import { prepareVoteTarget, type VoteAudience } from './votes.ts';
import { RatingQuestionNotFoundError, VOTE_SCOPE, VoteInvalidError } from './own-votes-review.ts';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import selectAudiencePage from './own-votes-audience-page.sql';
import selectPage from './own-votes-page.sql';
import selectCurrent from './own-votes-current.sql';
import selectQuestions from './own-votes-questions.sql';

export const OWN_VOTES_PAGE_SIZE = 20;
const first = '00000000-0000-0000-0000-000000000000';
type Key = { questionId: string; targetId: string };
export type VoteInventoryDependencies = {
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  routeKey: Uint8Array;
  capabilities?: RatingCapabilities;
  clock?: KernelClock;
};
type Dependencies = VoteInventoryDependencies;
type CommandLinks = { clear: string; readback: string };
export type OwnVoteActions =
  | (CommandLinks & { state: 'editable'; put: string })
  | (CommandLinks & { state: 'retired'; reason: 'question_retired' })
  | (CommandLinks & { state: 'clear_only'; reason: 'target_changed' })
  | {
      state: 'unavailable';
      reason: 'merged_source' | 'identity_pending' | 'read_only';
    };
export type OwnVoteEntry = {
  /** Exact stored source key, even when its permitted navigation points at a terminal. */
  targetId: string;
  questionId: string;
  subject: SubjectSummary;
  subjectHref: string;
  question: RatingQuestionView;
  /** Current admitted title of question.realmId, only in the owner inventory. */
  realmTitle?: string;
  own: { audience: VoteAudience; units: number; revision: number; at: string };
  actions: OwnVoteActions;
};
export type OwnVotesPage = {
  viewer: { accountId: string };
  votes: OwnVoteEntry[];
  next: string | null;
};

export function ownerOf(actor: Actor): AccountActor {
  if (actor.kind !== 'account' || !actor.scopes.includes(VOTE_SCOPE) || routeOf(actor.accountId) === null)
    throw new GrantDeniedError();
  return actor;
}

export async function currentAccount(client: Pick<PoolClient, 'query'>, owner: AccountActor): Promise<void> {
  const row = await readAccount(client, routeOf(owner.accountId)!, owner.accountId);
  if (
    !row ||
    row.kind !== 'actor' ||
    row.state !== 'active' ||
    row.fenced ||
    !Number.isSafeInteger(owner.authnEpoch) ||
    owner.authnEpoch < 1 ||
    row.minimumAuthnEpoch > BigInt(owner.authnEpoch)
  )
    throw new GrantDeniedError();
}

/** Raw selection is a single account-home prefix. Cleared rows are outside its partial index. */
export async function readOwnVotesRawPage(client: Pick<PoolClient, 'query'>, actor: Actor, after: Key | null) {
  const owner = ownerOf(actor);
  if (after && (routeOf(after.questionId) === null || routeOf(after.targetId) === null))
    throw new VoteInvalidError('after');
  await currentAccount(client, owner);
  return rawPage(client, owner.accountId, after);
}

async function rawPage(
  client: Pick<PoolClient, 'query'>,
  accountId: string,
  after: Key | null,
  audience?: VoteAudience,
) {
  const input = {
    route: routeOf(accountId)!,
    voter_id: accountId,
    after_question: after?.questionId ?? first,
    after_target: after?.targetId ?? first,
  };
  const rows = audience
    ? await selectAudiencePage.run(client, { ...input, audience })
    : await selectPage.run(client, input);
  const votes = rows.slice(0, OWN_VOTES_PAGE_SIZE);
  const last = votes.at(-1);
  return {
    votes,
    after: last ? { questionId: last.questionId, targetId: last.targetId } : null,
    hasMore: rows.length > OWN_VOTES_PAGE_SIZE,
  };
}

export function mappingKey(mapping: IdentityMapping): string | null {
  if (mapping.state === 'unavailable') throw new AccessUnavailableError('contention');
  return mapping.state === 'mapped' ? `${mapping.original}:${mapping.terminal}:${mapping.epoch}` : null;
}
function key(row: Key) {
  return `${row.questionId}:${row.targetId}`;
}

export async function visibleSources(deps: Dependencies, actor: Actor, sources: readonly string[]) {
  try {
    return new Set(await readableSubjects(deps, actor, sources));
  } catch (error) {
    if (error instanceof SubjectIdentityUnavailableError) throw new AccessUnavailableError('contention');
    throw error;
  }
}

export async function observeVoteSummaries(
  deps: Dependencies,
  actor: Actor,
  mappings: readonly IdentityMapping[],
  visible: ReadonlySet<string>,
  deadline: number,
) {
  const terminals = [
    ...new Set(
      mappings.flatMap((mapping) =>
        mapping.state === 'mapped' && visible.has(mapping.original) ? [mapping.terminal] : [],
      ),
    ),
  ];
  // Missing release authority is dependency failure, never a deliberately empty summary batch.
  const requireRelease = () =>
    withReadTransaction(
      deps.pool,
      async (client) => {
        await partitionReadClient(client, 0);
        if (!(await activeRelease(client))) throw new AccessUnavailableError('contention');
      },
      deadline,
    );
  await requireRelease();
  const observation = await readSubjectSummaryObservation({ ...deps, actor, deadline }, terminals);
  return {
    summaries: observation.summaries,
    async current() {
      await requireRelease();
      return observation.current();
    },
  };
}

export async function voteWritesOpen(client: PoolClient, state: Partition, accountId: string) {
  // An absent Library gate is initialized on entry. An installed closed gate cannot execute.
  const gate = await commandGate.run(client, { route: routeOf(accountId)!, account_id: accountId });
  return state.writeState === 'active' && (!gate || gate.mode === 'open');
}

async function commandPreparation(deps: Dependencies, actor: Actor, slot: Key, deadline: number) {
  try {
    return await prepareVoteTarget(deps, actor, slot, deadline);
  } catch (error) {
    if (
      error instanceof LibraryNotFoundError ||
      error instanceof RatingQuestionNotFoundError ||
      (error instanceof ProblemError && error.code === 'not_found')
    )
      return null;
    if (error instanceof SubjectIdentityUnavailableError) throw new AccessUnavailableError('contention');
    throw error;
  }
}

/** Supplied exact keys only; each question home is released before native Realm Access preparation. */
async function questions(
  deps: Dependencies,
  actor: Actor,
  ids: readonly string[],
  deadline: number,
  publicPage: boolean,
) {
  const groups = new Map<number, string[]>();
  for (const id of new Set(ids)) {
    const home = partitionOf(routeOf(id)!);
    groups.set(home, [...(groups.get(home) ?? []), id]);
  }
  const rows: Awaited<ReturnType<typeof selectQuestions.run>> = [];
  for (const [home, ids] of groups) {
    rows.push(
      ...(await withReadTransaction(
        deps.pool,
        async (client) => {
          await partitionReadClient(client, home);
          return selectQuestions.run(client, { ids });
        },
        deadline,
      )),
    );
  }
  const realmTitles = new Map<string, string>();
  for (const realmId of new Set(rows.flatMap((row) => (row.realmId ? [row.realmId] : [])))) {
    try {
      realmTitles.set(realmId, await requireRealmQuestionRead(deps, actor, realmId, deadline));
    } catch (error) {
      // A deliberate native denial suppresses metadata; failed authority remains retryable failure.
      if (!(error instanceof ProblemError && error.code === 'not_found')) throw error;
    }
  }
  // Only private inventory shares vote admission's exemption from Global definitions authority.
  let global = !publicPage;
  if (publicPage && rows.some((row) => row.realmId === null)) {
    try {
      await requireGlobalQuestionRead(deps, actor, deadline);
      global = true;
    } catch (error) {
      if (!(error instanceof ProblemError && error.code === 'not_found')) throw error;
    }
  }
  return new Map(
    rows
      .filter((row) => (row.realmId === null ? global : realmTitles.has(row.realmId)))
      // Include the title in the owner's existing two-pass question comparison.
      .map((row) => [
        row.id,
        { ...row, realmTitle: publicPage || row.realmId === null ? undefined : realmTitles.get(row.realmId) },
      ]),
  );
}

/** Account-home native inventory. No mounted point GET calls, refill loop or secondary writer. */
export function createOwnVotesReader(deps: Dependencies) {
  type Input = { cursor?: string; audience?: VoteAudience };
  async function read(actor: Actor, input: Input, deadline: number, profile?: string) {
    const owner = profile === undefined ? ownerOf(actor) : null;
    const accountId = owner?.accountId ?? profile!;
    const route = routeOf(accountId);
    if (route === null) throw new ProblemError('not_found');
    const audience = owner ? input.audience : 'public';
    const profileIdentity: { handle: string | null } = { handle: null };
    const home = partitionOf(route);
    let epoch: number | undefined;
    const accountRead = <T>(read: (client: PoolClient, state: Partition) => Promise<T>) =>
      withReadTransaction(
        deps.pool,
        async (client) => {
          await partitionReadClient(client, home);
          const state = await readPartition(client, home);
          if (!state || (epoch !== undefined && state.epoch !== epoch)) throw new AccessUnavailableError('contention');
          epoch = state.epoch;
          if (owner) await currentAccount(client, owner);
          else {
            const views = await readPublicViews(client, [accountId]);
            if (views.get(accountId)?.collections !== true) throw new ProblemError('not_found');
            const bindings = await readAccountDiscoveryBindings(deps.pool, home, [accountId], client);
            const identity = bindings.get(accountId);
            if (!identity?.handle || (profileIdentity.handle !== null && profileIdentity.handle !== identity.handle))
              throw new ProblemError('not_found');
            profileIdentity.handle = identity.handle;
          }
          return read(client, state);
        },
        deadline,
      );
    const binding: CursorBinding = {
      operation: owner ? 'rating.own-votes-page' : 'rating.public-votes-page',
      parameters: {
        account: accountId,
        audience: audience ?? 'all',
        viewer: actor.kind === 'account' ? actor.accountId : null,
        client: actor.kind === 'account' ? actor.clientId : null,
        delegator: actor.kind === 'account' ? actor.requestedBy : null,
        scopes: actor.kind === 'account' ? JSON.stringify([...new Set(actor.scopes)].sort()) : null,
        authnEpoch: actor.kind === 'account' ? actor.authnEpoch : null,
        selection: 'current-native',
        order: 'question-target.v1',
      },
    };
    const now = () => ratingCapabilities(deps).clock().getTime();
    // Cursor admission and selection share one authorized account snapshot.
    const page = await accountRead(async (client, state) => {
      let after: Key | null = null;
      if (input.cursor !== undefined) {
        const cursor = decodeCursor(deps.tokens, binding, input.cursor, now());
        if (
          !cursor.ok ||
          cursor.epoch !== state.epoch ||
          cursor.after.length !== 2 ||
          cursor.after.some((value) => typeof value !== 'string' || routeOf(value) === null)
        )
          throw new ProblemError('invalid_cursor');
        after = {
          questionId: cursor.after[0] as string,
          targetId: cursor.after[1] as string,
        };
      }
      return rawPage(client, accountId, after, audience);
    });
    if (!page.votes.length)
      return {
        handle: profileIdentity.handle,
        viewer: { accountId },
        votes: [],
        next: null,
      };
    const sources = [...new Set(page.votes.map((row) => row.targetId))];
    const questionIds = [...new Set(page.votes.map((row) => row.questionId))];
    const mappings = await identityEpochStore().readMappings(deps.pool, sources);
    const initial = new Map(sources.map((id, i) => [id, mappings[i]!]));
    // Force typed identity failures to fail the whole page, including withheld-only batches.
    for (const mapping of mappings) mappingKey(mapping);
    const visible = await visibleSources(deps, actor, sources);
    const initialQuestions = await questions(deps, actor, questionIds, deadline, !owner);
    const prepared = new Map<string, Awaited<ReturnType<typeof commandPreparation>>>();
    for (const slot of page.votes) {
      const mapping = initial.get(slot.targetId)!;
      if (
        owner &&
        visible.has(slot.targetId) &&
        mapping.state === 'mapped' &&
        mapping.terminal === slot.targetId &&
        initialQuestions.has(slot.questionId)
      )
        prepared.set(key(slot), await commandPreparation(deps, actor, slot, deadline));
    }
    const summaryObservation = await observeVoteSummaries(deps, actor, mappings, visible, deadline);
    const finalQuestions = await questions(deps, actor, questionIds, deadline, !owner);
    const finalVisible = await visibleSources(deps, actor, sources);
    const finalMappings = await identityEpochStore().readMappings(deps.pool, sources);
    const final = new Map(sources.map((id, i) => [id, finalMappings[i]!]));
    for (const mapping of finalMappings) mappingKey(mapping);
    const commandReady = new Set<string>();
    for (const slot of page.votes) {
      const before = prepared.get(key(slot));
      if (!before) continue;
      const latest = await commandPreparation(deps, actor, slot, deadline);
      if (!latest || JSON.stringify(before) !== JSON.stringify(latest)) throw new AccessUnavailableError('contention');
      const question = finalQuestions.get(slot.questionId);
      if (
        question &&
        question.revision === latest.question.revision &&
        question.lifecycleState === latest.question.lifecycleState &&
        Number(question.lifecycleRevision) === latest.question.lifecycleRevision &&
        latest.target.subjectId === slot.targetId
      )
        commandReady.add(key(slot));
    }
    if (!(await summaryObservation.current())) throw new AccessUnavailableError('contention');
    const { current, admitted, writable } = await accountRead(async (client, state) => {
      const admitted = new Map<string, string>();
      for (const id of sources) {
        const mapping = final.get(id)!;
        if (mapping.state !== 'mapped' || mapping.terminal !== id || !finalVisible.has(id)) continue;
        const admission = await admitIdentityRatingEffect(client, {
          requestedTargetId: id,
          resolvedTargetId: id,
        });
        if (admission.status === 'admitted') admitted.set(id, admission.subjectType);
      }
      const current = await selectCurrent.run(client, {
        route,
        voter_id: accountId,
        keys: page.votes.map((row) => ({
          question_id: row.questionId,
          target_id: row.targetId,
        })),
      });
      if (!owner) return { current, admitted, writable: false };
      return { current, admitted, writable: await voteWritesOpen(client, state, accountId) };
    });
    const byKey = new Map(current.map((row) => [key(row), row]));
    const votes: OwnVoteEntry[] = [];
    for (const selected of page.votes) {
      const row = byKey.get(key(selected));
      const before = initial.get(selected.targetId)!;
      const latest = final.get(selected.targetId)!;
      if (
        !row ||
        (audience && row.audience !== audience) ||
        (!owner && (row.countedTarget !== row.targetId || !admitted.has(row.targetId))) ||
        before.state !== 'mapped' ||
        latest.state !== 'mapped' ||
        mappingKey(before) !== mappingKey(latest) ||
        !visible.has(row.targetId) ||
        !finalVisible.has(row.targetId)
      )
        continue;
      const subject = summaryObservation.summaries.get(latest.terminal);
      const question = finalQuestions.get(row.questionId);
      const previousQuestion = initialQuestions.get(row.questionId);
      if (!subject || !question || !previousQuestion || (!owner && question.lifecycleState !== 'active')) continue;
      if (
        JSON.stringify(question) !== JSON.stringify(previousQuestion) ||
        row.audience !== selected.audience ||
        row.revision !== selected.revision ||
        row.units !== selected.units ||
        row.countedTarget !== selected.countedTarget
      )
        throw new AccessUnavailableError('contention');
      if (row.units === null) continue;
      if (row.changedAt === null) throw new Error('Rating vote has no change time');
      const path = `/v1/subjects/${row.targetId}/ratings/${row.questionId}/vote`;
      const incompatible =
        admitted.has(row.targetId) && ratingTargetGrain(admitted.get(row.targetId)!) !== question.grain;
      if (!owner && incompatible) continue;
      let actions: OwnVoteActions;
      if (row.targetId !== latest.terminal) actions = { state: 'unavailable', reason: 'merged_source' };
      else if (!writable) actions = { state: 'unavailable', reason: 'read_only' };
      else if (
        (row.countedTarget !== row.targetId && !(incompatible && row.countedTarget === null)) ||
        !admitted.has(row.targetId) ||
        !commandReady.has(key(row))
      )
        actions = { state: 'unavailable', reason: 'identity_pending' };
      else if (incompatible) actions = { state: 'clear_only', reason: 'target_changed', clear: path, readback: path };
      else if (question.lifecycleState === 'retired')
        actions = {
          state: 'retired',
          reason: 'question_retired',
          clear: path,
          readback: path,
        };
      else
        actions = {
          state: 'editable',
          put: path,
          clear: path,
          readback: path,
        };
      votes.push({
        targetId: row.targetId,
        questionId: row.questionId,
        subject,
        subjectHref: `/v1/subjects/${latest.terminal}`,
        question: ratingQuestionView(question),
        ...(question.realmTitle !== undefined && { realmTitle: question.realmTitle }),
        own: {
          audience: row.audience === 'public' ? 'public' : 'private',
          units: Number(row.units),
          revision: Number(row.revision),
          at: new Date(row.changedAt).toISOString(),
        },
        actions,
      });
    }
    return {
      handle: profileIdentity.handle,
      viewer: { accountId },
      votes,
      next:
        page.hasMore && page.after
          ? encodeCursor(
              deps.tokens,
              binding,
              {
                epoch: epoch!,
                after: [page.after.questionId, page.after.targetId],
              },
              now(),
            )
          : null,
    };
  }

  return {
    async page(actor: Actor, input: Input, deadline: number): Promise<OwnVotesPage> {
      const { viewer, votes, next } = await read(actor, input, deadline);
      return { viewer, votes, next };
    },
    async publicPage(actor: Actor, accountId: string, input: { cursor?: string }, deadline: number) {
      const { handle, votes, next } = await read(actor, input, deadline, accountId);
      if (!handle) throw new ProblemError('not_found');
      return {
        account: { accountId, handle },
        votes: votes.map(({ subject, question, own }) => ({ subject, question, units: own.units })),
        next,
      };
    },
  };
}
