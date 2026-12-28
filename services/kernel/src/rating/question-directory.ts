import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { deadlineClient, readRealm, accessCheck, type Access, type Actor } from './dependencies.ts';
import { AccessUnavailableError, requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { GLOBAL_CONTEXT_RESOURCE as GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';

import { withBoundedReadConnection } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';

import { partitionOf, routeOf } from '../route/route.ts';
import {
  ratingVoteSemantic,
  standardDefinitions,
  type RatingVoteSemantic,
  type StandardRow,
} from './adapters/vote-semantic.ts';
import directory from './question-directory.sql';
import realmDirectory from './question-directory-realm.sql';
import nameDirectory from './question-directory-names.sql';
import lifecycleGenerationRead from './question-lifecycle-generation-read.sql';
import questionRead from './question-read.sql';
import type { QuestionGrain } from './question-authoring.ts';

type Dependencies = { pool: Pool; access: Access; deadlineNow?: () => number; semantic?: RatingVoteSemantic };
export type QuestionMetadata = NonNullable<Awaited<ReturnType<typeof questionRead.run>>>;

/** Bind every verified credential field. Scope order and multiplicity confer no authority. */
export function questionDirectoryAuthority(actor: Actor) {
  const authority = actor.kind === 'anonymous' ? actor : { ...actor, scopes: [...new Set(actor.scopes)].sort() };
  return createHash('sha256').update(JSON.stringify(authority)).digest('hex');
}

export type RatingQuestionView = {
  id: string;
  revision: number;
  label: string;
  grain: QuestionGrain;
  scale: { min: number; max: number; displayStep: number };
  realmId?: string;
  meaning?: string;
  canonicalLabel?: string;
  labelRevision?: number;
  lifecycle?: { state: 'active' | 'retired'; revision: number };
};

/** Keep the legacy wire shape exact. Realm definitions add explicit provenance and
 * meaning; ownerId is the authoring account and is never used as a Realm selector. */
export function ratingQuestionView(row: {
  id: string;
  revision: number;
  label: string;
  grain: string;
  minimumUnits: number;
  maximumUnits: number;
  stepUnits: number;
  realmId?: string | null;
  meaning?: string | null;
  presentationLabel?: string | null;
  labelRevision?: number | null;
  lifecycleState?: string | null;
  lifecycleRevision?: number | null;
}): RatingQuestionView {
  const grain = row.grain;
  if (grain !== 'work' && grain !== 'release' && grain !== 'episode' && grain !== 'character')
    throw new Error('Unknown rating question grain');
  const lifecycleState = row.lifecycleState ?? 'active';
  if (lifecycleState !== 'active' && lifecycleState !== 'retired')
    throw new Error('Unknown rating question lifecycle state');
  return {
    id: row.id,
    revision: row.revision,
    label: row.presentationLabel ?? row.label,
    grain,
    scale: { min: row.minimumUnits, max: row.maximumUnits, displayStep: row.stepUnits },
    ...(row.realmId == null
      ? {}
      : {
          realmId: row.realmId,
          meaning: row.meaning!,
          canonicalLabel: row.label,
          labelRevision: row.labelRevision ?? 1,
          lifecycle: {
            state: lifecycleState,
            revision: row.lifecycleRevision ?? 1,
          },
        }),
  };
}

export function requireRealmQuestionView(view: RatingQuestionView) {
  if (
    view.realmId === undefined ||
    view.meaning === undefined ||
    view.canonicalLabel === undefined ||
    view.labelRevision === undefined ||
    view.lifecycle === undefined
  )
    throw new AccessUnavailableError('overloaded');
  return {
    ...view,
    realmId: view.realmId,
    meaning: view.meaning,
    canonicalLabel: view.canonicalLabel,
    labelRevision: view.labelRevision,
    lifecycle: view.lifecycle,
  };
}

/** Existing Global definitions authority, with no held connection during preparation. */
export async function requireGlobalQuestionRead(deps: Dependencies, actor: Actor, deadline: number): Promise<void> {
  const eligibility = (deps.semantic ?? ratingVoteSemantic()).definitionsEligibility();
  const decide = await prepareGlobalRead(deps, actor, deadline, eligibility);
  await decide();
}

/** Select before any I/O. Only an unsupported port returns undefined. Keep
 * metadata failures ahead of the grant check, even if the Context is absent. */
export async function readStandardDefinition<T extends object>(
  deps: Dependencies,
  actor: Actor,
  deadline: number,
  validate: (row: StandardRow) => T,
): Promise<T | undefined> {
  if (deps.semantic) return undefined;
  let observed: T | undefined;
  let failure: unknown;
  const eligibility = standardDefinitions(deps.access, actor, deps.pool, accessCheck, (row) => {
    try {
      observed = validate(row);
      return true;
    } catch (error) {
      failure = error;
      return false;
    }
  });
  if (!eligibility) return undefined;
  const decide = await prepareGlobalRead(deps, actor, deadline, eligibility);
  if (failure) {
    throwAccessUnavailable(failure);
    throw failure;
  }
  if (!observed) throw new ProblemError('not_found');
  await decide();
  return observed;
}

async function prepareGlobalRead(
  deps: Dependencies,
  actor: Actor,
  deadline: number,
  eligibility: ReturnType<RatingVoteSemantic['definitionsEligibility']>,
) {
  const check = await accessCheck(
    deps.access,
    actor,
    'definitions:read',
    {
      route: GLOBAL_CONTEXT.route,
      id: GLOBAL_CONTEXT.id,
      eligibility,
    },
    { pool: deps.pool, deadline },
  );
  return async () => {
    let admitted: boolean;
    try {
      admitted = await withBoundedReadConnection(deps.pool, deadline, (client) =>
        check(deadlineClient(client, deadline)),
      );
    } catch (error) {
      throwAccessUnavailable(error, deadline);
      throw error;
    }
    if (!admitted) throw new ProblemError('not_found');
  };
}

/** Native Realm readability includes protected grants, host state and current bans.
 * Return only the admitted title so the private inventory can reuse this observation. */
export async function requireRealmQuestionRead(
  deps: Dependencies,
  actor: Actor,
  realmId: string,
  deadline: number,
): Promise<string> {
  requireAccessDeadline(deadline);
  if (routeOf(realmId) === null || realmId === GLOBAL_CONTEXT.id) throw new ProblemError('not_found');
  const realm = await readRealm(deps, actor, realmId, { deadline });
  requireAccessDeadline(deadline);
  if (!realm) throw new ProblemError('not_found');
  return realm.title;
}

/** Exactly one question-home observation followed by one current authority check.
 * The metadata connection is released before Access prepares any native evidence.
 * No row, label or grain crosses the boundary until its provenance is readable. */
export async function readVisibleRatingQuestion(
  deps: Dependencies,
  actor: Actor,
  questionId: string,
  deadline: number,
  globalAuthority = true,
): Promise<QuestionMetadata | null> {
  const route = routeOf(questionId);
  if (route === null) return null;
  const row = await (deps.semantic ?? ratingVoteSemantic()).snapshot(
    deps.pool,
    async (client) => {
      const bounded = deadlineClient(client, deadline);
      await partitionReadClient(bounded, partitionOf(route));
      return questionRead.run(bounded, { question_id: questionId });
    },
    deadline,
  );
  if (!row) return null;
  if (row.realmId !== null) await requireRealmQuestionRead(deps, actor, row.realmId, deadline);
  else if (globalAuthority) await requireGlobalQuestionRead(deps, actor, deadline);
  return row;
}

type DirectoryInput = {
  after: string | null;
  limit: number;
  realmId?: string;
  names?: { grain: QuestionGrain | null; prefix: string; afterName: string | null };
};

/** One bounded range per requested grain and one unconsumed page lookahead.
 * Explicit Realm selection prevents protected rows entering the Global directory.
 * Consumed raw keys drive progress even if a later visibility observation denies. */
export async function readRatingQuestionDirectory(client: Pick<PoolClient, 'query'>, input: DirectoryInput) {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 20)
    throw new RangeError('Invalid rating question page limit');
  const parameters = {
    after_id: input.after ?? '00000000-0000-0000-0000-000000000000',
    limit: input.limit,
  };
  const named =
    input.names && input.realmId !== undefined
      ? await nameDirectory.run(client, {
          ...parameters,
          realm_id: input.realmId,
          grains: input.names.grain ? [input.names.grain] : ['work', 'release', 'episode', 'character'],
          prefix: input.names.prefix,
          after_name: input.names.afterName,
        })
      : undefined;
  const rows =
    named ??
    (input.realmId === undefined
      ? await directory.run(client, parameters)
      : await realmDirectory.run(client, { ...parameters, realm_id: input.realmId }));
  const consumed = rows.slice(0, input.limit);
  const ratingQuestions = consumed
    .map(ratingQuestionView)
    .filter((question) => input.realmId === undefined || question.lifecycle?.state !== 'retired');
  return {
    ratingQuestions,
    after: consumed.at(-1)?.id ?? null,
    afterName: named?.[consumed.length - 1]?.sortKey ?? null,
    hasMore: rows.length > input.limit,
  };
}

async function directoryGenerations(client: Pick<PoolClient, 'query'>, realmId?: string) {
  const row = realmId === undefined ? null : await lifecycleGenerationRead.run(client, { realm_id: realmId });
  return { lifecycleGeneration: row?.generation ?? '0', labelGeneration: row?.labelGeneration ?? '0' };
}

/** Selection is explicit, never inferred from owner_id or from a filtered page.
 * Every Realm page has at most 21 definitions, 20 metadata views and two native Realm
 * reads, with all checkouts released between metadata and authority observations. */
export async function readSelectedQuestionDirectory(
  deps: Dependencies,
  actor: Actor,
  input: DirectoryInput & { lifecycleGeneration?: string; labelGeneration?: string },
  deadline: number,
) {
  if (input.names && input.realmId === undefined) throw new ProblemError('invalid_request');
  const authorize = () =>
    input.realmId === undefined
      ? requireGlobalQuestionRead(deps, actor, deadline)
      : requireRealmQuestionRead(deps, actor, input.realmId, deadline);
  await authorize();
  const page = await (deps.semantic ?? ratingVoteSemantic()).snapshot(
    deps.pool,
    async (client) => {
      const bounded = deadlineClient(client, deadline);
      // A selected Realm and every question it creates share one native home.
      const partition = partitionOf(input.realmId === undefined ? 0 : routeOf(input.realmId)!);
      await partitionReadClient(bounded, partition);
      const generations = await directoryGenerations(bounded, input.realmId);
      if (
        (input.lifecycleGeneration !== undefined && input.lifecycleGeneration !== generations.lifecycleGeneration) ||
        (input.labelGeneration !== undefined && input.labelGeneration !== generations.labelGeneration)
      )
        throw new ProblemError('invalid_cursor');
      return { ...(await readRatingQuestionDirectory(bounded, input)), ...generations };
    },
    deadline,
  );
  // Requalify the caller after reading question metadata, including on Global pages.
  // For Realm pages, observe the source again after that foreign authorization so a
  // retirement or caption move during Access preparation cannot release a stale name page.
  await authorize();
  if (input.realmId !== undefined) {
    const latest = await (deps.semantic ?? ratingVoteSemantic()).snapshot(
      deps.pool,
      async (client) => {
        const bounded = deadlineClient(client, deadline);
        await partitionReadClient(bounded, partitionOf(routeOf(input.realmId!)!));
        return directoryGenerations(bounded, input.realmId);
      },
      deadline,
    );
    if (
      latest.lifecycleGeneration !== page.lifecycleGeneration ||
      (input.names && latest.labelGeneration !== page.labelGeneration)
    )
      throw new ProblemError('invalid_cursor');
  }
  return page;
}

/** Exact released measurement identity; labels do not change the measurement. */
export function ratingQuestionIdentity(question: {
  revision: number;
  grain: string;
  minimumUnits: number;
  maximumUnits: number;
  stepUnits: number;
}): string {
  return JSON.stringify([
    question.revision,
    question.grain,
    question.minimumUnits,
    question.maximumUnits,
    question.stepUnits,
  ]);
}

/** The released vote/event contract admits integer units in 0..20. */
export function realmRankQuestionEligible(question: {
  minimumUnits: number;
  maximumUnits: number;
  stepUnits: number;
}): boolean {
  return question.minimumUnits >= 0 && question.maximumUnits <= 20 && question.stepUnits > 0;
}
