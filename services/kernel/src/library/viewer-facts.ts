import type { Release } from '@rezics/definitions';
import type { Pool, PoolClient } from 'pg';
import { readAccount } from './access-port.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { AccessUnavailableError, CommandUnavailableError, classifyUnavailability } from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { ProblemError } from '../http/problem-error.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readVisibleRatingQuestion } from '../rating/index.ts';
import { ratingQuestionIdentity, ratingQuestionView } from '../rating/question-view.ts';
import {
  createOwnCountedVoteReader,
  type OwnCountedVotePreparation,
  type OwnCountedVoteReadResult,
  type OwnCountedVoteRequest,
} from '../rating/own-votes-counted.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { VOTE_SCOPE } from '../rating/own-votes-review.ts';
import type { IdentityMapping } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { observeIdentityMappingsForRecheck, readIdentityMappings } from '../semantic/identity-adapters/read.ts';
import { isCompletedBookState, readBookProfilePin, type BookProfilePin } from './viewer-book-completion.ts';
import { peekLibraryDomain } from './domain-binding.ts';
import viewerEntries from './viewer-facts-entries.sql';
import type { ViewerFact, ViewerFactInput, ViewerFactsPage, ViewerQuestion, ViewerVoteFact } from './contract/index.ts';
export type {
  ViewerEntryFact,
  ViewerFact,
  ViewerFactInput,
  ViewerFactsPage,
  ViewerQuestion,
  ViewerVoteFact,
} from './contract/index.ts';
import {
  MAX_VIEWER_FACTS_ROWS,
  MAX_VIEWER_FACTS_INPUT_BYTES,
  MAX_VIEWER_FACTS_RESPONSE_BYTES,
} from './viewer-facts-schema.ts';
export {
  MAX_VIEWER_FACTS_ROWS,
  MAX_VIEWER_FACTS_INPUT_BYTES,
  MAX_VIEWER_FACTS_RESPONSE_BYTES,
  viewerFactsResponseSchema,
} from './viewer-facts-schema.ts';
export const VIEWER_FACTS_SCOPE = 'library_entry:read';
const MAX_BOOK_COMPLETION_COLD_RELEASES = 4;

type Dependencies = { pool: Pool; access: Access; coLocatedHomes?: true; bookCompletion?: boolean };
type MappingRecord = Readonly<{ subjectId: string; mapping: IdentityMapping }>;
export type PreparedViewerFacts = Readonly<{
  accountId: string;
  actorIdentity: string;
  questionId: string;
  question: ViewerQuestion | null;
  mappings: readonly MappingRecord[];
  rows: readonly ViewerFactInput[];
  canReadEntries: boolean;
  canReadVotes: boolean;
  bookCompletion: boolean;
}>;

type EntryRow = Awaited<ReturnType<typeof viewerEntries.run>>[number];
type EntryReadStage = Readonly<{
  ids: readonly string[];
  fingerprint: string;
  books: readonly { index: number; pin: BookProfilePin; state: string }[];
}>;
// Native preparations belong to this reader instance and never cross the staged API as DTOs.
type NativeStage = {
  reader: ReturnType<typeof createOwnCountedVoteReader>;
  request: OwnCountedVoteRequest;
  preparation?: OwnCountedVotePreparation;
  read?: OwnCountedVoteReadResult;
  readStarted?: boolean;
};
const nativeStages = new WeakMap<PreparedViewerFacts, NativeStage>();
const mappingVisits = new WeakMap<PreparedViewerFacts, { pool: Pool; basis: string | null }>();
const entryReadStages = new WeakMap<PreparedViewerFacts, EntryReadStage>();

const readOptions = {
  deadlineError: () => new AccessUnavailableError('deadline'),
  mapError(error: unknown) {
    // Keep the causal failure even when transaction cleanup uses the remaining deadline.
    if (error instanceof AccessUnavailableError || error instanceof CommandUnavailableError) return error;
    const reason = classifyUnavailability(error);
    return reason === 'deadline' || reason === 'contention' || reason === 'overloaded'
      ? new AccessUnavailableError(reason)
      : error;
  },
  // The lifetime distinguishes settled PostgreSQL errors from uncertain native transport failures.
  isUncertainSettledQueryError: () => true,
};

function unavailable(reason: Extract<ViewerFactsPage, { state: 'unavailable' }>['reason']): ViewerFactsPage {
  return { state: 'unavailable', reason, retryable: reason !== 'response_limit' };
}

function actorIdentity(actor: AccountActor): string {
  return JSON.stringify([
    actor.accountId,
    actor.clientId,
    actor.authnEpoch,
    actor.requestedBy,
    [...actor.scopes].sort(),
  ]);
}

function validAccount(actor: Actor): actor is AccountActor {
  return (
    actor.kind === 'account' &&
    routeOf(actor.accountId) !== null &&
    Number.isSafeInteger(actor.authnEpoch) &&
    actor.authnEpoch > 0
  );
}

function questionView(question: NonNullable<Awaited<ReturnType<typeof readVisibleRatingQuestion>>>) {
  const view = ratingQuestionView(question);
  return {
    id: view.id,
    revision: view.revision,
    grain: view.grain,
    scale: view.scale,
    meaning: question.meaning ?? view.label,
  } satisfies ViewerQuestion;
}

function validateInput(rows: readonly ViewerFactInput[], questionId: string): ViewerFactInput[] {
  if (!Array.isArray(rows) || rows.length > MAX_VIEWER_FACTS_ROWS || routeOf(questionId) === null)
    throw new RangeError('Viewer facts require an explicit routed question and at most 100 rows');
  const copied = rows.map((row) => {
    if (
      !row ||
      typeof row.rowKey !== 'string' ||
      row.rowKey.length === 0 ||
      typeof row.subjectId !== 'string' ||
      routeOf(row.subjectId) === null
    )
      throw new TypeError('Viewer facts rows require a row key and routed subject identity');
    return Object.freeze({ rowKey: row.rowKey, subjectId: row.subjectId });
  });
  const bytes = new TextEncoder().encode(JSON.stringify({ questionId, rows: copied })).byteLength;
  if (bytes > MAX_VIEWER_FACTS_INPUT_BYTES) throw new RangeError('Viewer facts input exceeds 16384 encoded bytes');
  return copied;
}

function mappingMarker(mapping: IdentityMapping): string {
  if (mapping.state === 'mapped') return JSON.stringify(['mapped', mapping.terminal, mapping.epoch.toString()]);
  if (mapping.state === 'absent') return '["absent"]';
  return JSON.stringify([mapping.state, mapping.state === 'pending' ? mapping.job.jobId : mapping.reason]);
}

function canonicalTarget(mapping: IdentityMapping, original: string): string | null {
  if (mapping.state === 'mapped') return mapping.terminal;
  if (mapping.state === 'absent') return original;
  return null;
}

function entryFingerprint(prepared: PreparedViewerFacts, rows: readonly EntryRow[]): string {
  const bySubject = new Map(rows.map((row) => [row.subjectId, row]));
  const mappings = new Map(prepared.mappings.map(({ subjectId, mapping }) => [subjectId, mapping]));
  return JSON.stringify(
    prepared.rows.map(({ rowKey, subjectId }) => {
      const target = canonicalTarget(mappings.get(subjectId)!, subjectId)!;
      const selected = bySubject.get(subjectId) ?? bySubject.get(target);
      return [
        rowKey,
        subjectId,
        selected?.subjectId ?? null,
        selected?.incarnationId ?? null,
        selected?.state ?? null,
        selected?.audience ?? null,
        selected ? Number(selected.revision) : null,
        selected?.profilePin ?? null,
      ];
    }),
  );
}

function readEntries(
  client: Pick<PoolClient, 'query'>,
  prepared: PreparedViewerFacts,
  ids: readonly string[],
): Promise<EntryRow[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return viewerEntries.run(client, {
    route: routeOf(prepared.accountId)!,
    account_id: prepared.accountId,
    subject_ids: [...ids],
    include_book_completion: prepared.bookCompletion,
  });
}

async function currentAccount(client: Pick<PoolClient, 'query'>, actor: AccountActor) {
  const route = routeOf(actor.accountId)!;
  await partitionReadClient(client, partitionOf(route));
  const account = await readAccount(client, route, actor.accountId);
  return Boolean(
    account &&
    account.kind === 'actor' &&
    account.state === 'active' &&
    !account.fenced &&
    account.minimumAuthnEpoch <= BigInt(actor.authnEpoch),
  );
}

async function visibleQuestion(dependencies: Dependencies, actor: Actor, questionId: string, deadline: number) {
  try {
    return await readVisibleRatingQuestion(dependencies, actor, questionId, deadline);
  } catch (error) {
    // A token can read its Library without having access to the rating definition.
    // In that case keep the Entry and omit the question and any score advice.
    if (error instanceof ProblemError && error.code === 'not_found') return null;
    throw error;
  }
}

/** Capture bounded Content identity and question meaning before the consumer checks out its read client. */
export function prepareViewerFacts(
  dependencies: Dependencies,
  actor: Actor,
  inputRows: readonly ViewerFactInput[],
  questionId: string,
  deadline: number,
): Promise<PreparedViewerFacts> {
  return prepareFacts(false, dependencies, actor, inputRows, questionId, deadline);
}

/** A co-located consumer must finish the independent native mapping visit before publishing its private page. */
export function prepareViewerFactsForRecheck(...args: Parameters<typeof prepareViewerFacts>) {
  return prepareFacts(true, ...args);
}

async function prepareFacts(
  recheckMapping: boolean,
  dependencies: Dependencies,
  actor: Actor,
  inputRows: readonly ViewerFactInput[],
  questionId: string,
  deadline: number,
): Promise<PreparedViewerFacts> {
  if (!validAccount(actor)) throw new GrantDeniedError();
  const rows = validateInput(inputRows, questionId);
  const canReadEntries = actor.scopes.includes(VIEWER_FACTS_SCOPE) || actor.scopes.includes('library_entry:list');
  const canReadVotes = actor.scopes.includes(VOTE_SCOPE);
  const originals = [...new Set(rows.map((row) => row.subjectId))];
  const paired = recheckMapping && dependencies.coLocatedHomes;
  const [observation, question] = await Promise.all([
    withRequestDeadline(deadline, async () => {
      if (paired) return observeIdentityMappingsForRecheck(dependencies.pool, originals);
      return { basis: null, mappings: await readIdentityMappings(dependencies.pool, originals) };
    }),
    canReadVotes ? visibleQuestion(dependencies, actor, questionId, deadline) : Promise.resolve(null),
  ]);
  const records = originals.map((subjectId, index) => ({ subjectId, mapping: observation.mappings[index]! }));
  const prepared = Object.freeze({
    accountId: actor.accountId,
    actorIdentity: actorIdentity(actor),
    questionId,
    question: question ? questionView(question) : null,
    mappings: Object.freeze(records),
    rows: Object.freeze(rows),
    canReadEntries,
    canReadVotes,
    bookCompletion: dependencies.bookCompletion === true,
  });
  if (paired) mappingVisits.set(prepared, { pool: dependencies.pool, basis: observation.basis });
  if (canReadVotes && questionId === STANDARD_QUESTION_ID && question) {
    const reader = createOwnCountedVoteReader(dependencies);
    const request = Object.freeze({ actor, targetIds: Object.freeze(originals) });
    const result = await reader.prepare(request, deadline);
    nativeStages.set(prepared, {
      reader,
      request,
      ...(result.status === 'prepared' ? { preparation: result.preparation } : {}),
    });
  }
  return prepared;
}

/** Read all private facts on the consumer's already-owned repeatable-read client. */
export async function readViewerFacts(
  client: Pick<PoolClient, 'query'>,
  actor: AccountActor,
  prepared: PreparedViewerFacts,
): Promise<ViewerFactsPage> {
  if (
    actor.accountId !== prepared.accountId ||
    actorIdentity(actor) !== prepared.actorIdentity ||
    routeOf(actor.accountId) === null
  )
    return unavailable('currentness');
  if (prepared.mappings.some(({ mapping }) => mapping.state === 'pending' || mapping.state === 'unavailable'))
    return unavailable('identity');
  if (!(await currentAccount(client, actor))) throw new GrantDeniedError();

  const mappingByOriginal = new Map(prepared.mappings.map(({ subjectId, mapping }) => [subjectId, mapping]));
  const targets = [
    ...new Set(prepared.rows.map((row) => canonicalTarget(mappingByOriginal.get(row.subjectId)!, row.subjectId))),
  ];
  if (targets.some((target) => target === null)) return unavailable('identity');
  const canonicalIds = targets as string[];
  const entryIds = [...new Set([...prepared.rows.map((row) => row.subjectId), ...canonicalIds])];
  const entryRows = prepared.canReadEntries ? await readEntries(client, prepared, entryIds) : [];
  if (entryRows.some((entry) => entry.audience !== 'private' && entry.audience !== 'public'))
    return unavailable('currentness');
  const entries = new Map(entryRows.map((row) => [row.subjectId, row]));

  const native = nativeStages.get(prepared);
  if (prepared.canReadVotes && prepared.questionId === STANDARD_QUESTION_ID && prepared.question && !native)
    return unavailable('currentness');
  if (native && (!native.preparation || actor !== native.request.actor)) return unavailable('currentness');
  if (native?.preparation) {
    if (native.preparation.targets.some((target) => 'state' in target)) return unavailable('identity');
    if (native.readStarted) return unavailable('currentness');
    native.readStarted = true;
    native.read = await native.reader.read(client, native.request, native.preparation);
    if (native.read.status !== 'read') return unavailable('currentness');
  }
  const nativeTargets = new Map(native?.preparation?.targets.map((target) => [target.requestedTargetId, target]));
  const nativeRows = new Map(
    native?.read?.status === 'read' ? native.read.rows.map((row) => [row.countingTargetId, row]) : [],
  );

  const books: EntryReadStage['books'][number][] = [];
  const rows = prepared.rows.map((input, index): ViewerFact => {
    const mapping = mappingByOriginal.get(input.subjectId)!;
    const target = canonicalTarget(mapping, input.subjectId)!;
    const rowEntry = entries.get(input.subjectId) ?? entries.get(target);
    if (prepared.bookCompletion && rowEntry?.state) {
      const pin = readBookProfilePin(rowEntry.profilePin);
      if (pin) books.push({ index, pin, state: rowEntry.state });
    }
    const entry = !prepared.canReadEntries
      ? ({ state: 'unavailable', reason: 'scope' } as const)
      : rowEntry
        ? (() => {
            const row = rowEntry;
            return {
              state: 'present',
              incarnationId: row.incarnationId,
              entryState: row.state,
              audience: row.audience === 'public' ? 'public' : 'private',
              revision: Number(row.revision),
            } as const;
          })()
        : ({ state: 'absent' } as const);
    const vote: ViewerVoteFact = !prepared.canReadVotes
      ? { state: 'unavailable', reason: 'scope' }
      : !native?.preparation || !prepared.question
        ? { state: 'unavailable', reason: 'question' }
        : (() => {
            const target = nativeTargets.get(input.subjectId);
            if (!target || 'state' in target) return { state: 'unavailable', reason: 'question' } as const;
            const question = prepared.question!;
            const own = nativeRows.get(target.countingTargetId);
            // Clear remains an absent score on the established wire. The native read retains
            // its tombstone, original/counted revisions and fingerprint for finish's comparison.
            return !own || own.units === null
              ? ({ state: 'absent', questionId: question.id, questionRevision: question.revision } as const)
              : ({
                  state: 'present',
                  questionId: question.id,
                  questionRevision: question.revision,
                  units: own.units,
                  audience: own.audience,
                  revision: own.revision,
                } as const);
          })();
    return { rowKey: input.rowKey, subjectId: input.subjectId, entry, vote };
  });
  if (prepared.canReadEntries)
    entryReadStages.set(prepared, { ids: entryIds, fingerprint: entryFingerprint(prepared, entryRows), books });
  const page: ViewerFactsPage = { state: 'current', question: prepared.question, rows };
  if (new TextEncoder().encode(JSON.stringify(page)).byteLength > MAX_VIEWER_FACTS_RESPONSE_BYTES)
    return unavailable('response_limit');
  return page;
}

/** Resolve the page's already-accepted Book releases after the owner snapshot closes. */
export async function attachViewerBookCompletion(
  pool: Pool,
  prepared: PreparedViewerFacts,
  facts: Extract<ViewerFactsPage, { state: 'current' }>,
  resourceTypes: readonly string[],
  deadline: number,
) {
  const disclosure = peekLibraryDomain()?.identityDisclosure;
  const books = entryReadStages.get(prepared)?.books;
  if (!disclosure?.readBaseReleases || !books?.length) return facts;
  const candidates = books.filter(({ index, pin }) => resourceTypes[index] === pin.acceptingType);
  if (!candidates.length) return facts;
  const digests = [...new Set(candidates.map(({ pin }) => pin.releaseDigest))];
  let releases: ReadonlyMap<string, unknown>;
  try {
    const readBaseReleases = disclosure.readBaseReleases;
    releases = await withRequestDeadline(deadline, () =>
      readBaseReleases(pool, digests, MAX_BOOK_COMPLETION_COLD_RELEASES),
    );
  } catch {
    // An unavailable original release withholds completion evidence.
    return facts;
  }
  const completed = new Set(
    candidates.flatMap(({ index, pin, state }) => {
      const release = releases.get(pin.releaseDigest);
      return release && isCompletedBookState({ digest: pin.releaseDigest, release: release as Release }, pin, state)
        ? [index]
        : [];
    }),
  );
  return {
    ...facts,
    rows: facts.rows.map((fact, index): ViewerFact =>
      completed.has(index) && fact.entry.state === 'present'
        ? { ...fact, entry: { ...fact.entry, bookCompleted: true } }
        : fact,
    ),
  };
}

/** Recheck every authority term after the caller releases its account-home snapshot. */
export async function viewerFactsCurrent(
  dependencies: Dependencies,
  actor: Actor,
  prepared: PreparedViewerFacts,
  deadline: number,
): Promise<boolean> {
  if (!validAccount(actor) || actor.accountId !== prepared.accountId || actorIdentity(actor) !== prepared.actorIdentity)
    return false;
  const accountAndEntriesCurrent = await withBoundedReadOnlyTransaction(
    dependencies.pool,
    deadline,
    async (client) => {
      if (!(await currentAccount(client, actor))) return false;
      if (!prepared.canReadEntries) return true;
      const stage = entryReadStages.get(prepared);
      if (!stage) return false;
      const rows = await readEntries(client, prepared, stage.ids);
      return entryFingerprint(prepared, rows) === stage.fingerprint;
    },
    readOptions,
  );
  if (!accountAndEntriesCurrent) return false;
  const native = nativeStages.get(prepared);
  if (prepared.canReadVotes && prepared.questionId === STANDARD_QUESTION_ID && prepared.question && !native)
    return false;
  if (native) {
    if (actor !== native.request.actor || !native.preparation || !native.read) return false;
    const result = await native.reader.finish(native.request, native.preparation, native.read, deadline);
    if (result.status !== 'current') return false;
  }

  const originals = prepared.mappings.map(({ subjectId }) => subjectId);
  const visit = mappingVisits.get(prepared);
  if (visit && (!dependencies.coLocatedHomes || dependencies.pool !== visit.pool)) return false;
  const observed = await withRequestDeadline(deadline, async () => {
    if (visit) return observeIdentityMappingsForRecheck(visit.pool, originals);
    return { basis: null, mappings: await readIdentityMappings(dependencies.pool, originals) };
  });
  if (visit && visit.basis !== observed.basis) return false;
  const mappings = observed.mappings;
  if (
    mappings.length !== prepared.mappings.length ||
    mappings.some(
      (mapping, index) =>
        mapping.state === 'pending' ||
        mapping.state === 'unavailable' ||
        mappingMarker(mapping) !== mappingMarker(prepared.mappings[index]!.mapping),
    )
  )
    return false;

  if (prepared.question) {
    const latest = await visibleQuestion(dependencies, actor, prepared.questionId, deadline);
    if (!latest) return false;
    const current = questionView(latest);
    if (
      ratingQuestionIdentity({
        revision: current.revision,
        grain: current.grain,
        minimumUnits: current.scale.min,
        maximumUnits: current.scale.max,
        stepUnits: current.scale.displayStep,
      }) !==
        ratingQuestionIdentity({
          revision: prepared.question.revision,
          grain: prepared.question.grain,
          minimumUnits: prepared.question.scale.min,
          maximumUnits: prepared.question.scale.max,
          stepUnits: prepared.question.scale.displayStep,
        }) ||
      current.id !== prepared.question.id ||
      current.meaning !== prepared.question.meaning
    )
      return false;
  }
  return true;
}

/** Convenience for Library and Collection consumers; Search can use the staged API above. */
export async function readViewerFactsPage(
  dependencies: Dependencies,
  actor: Actor,
  rows: readonly ViewerFactInput[],
  questionId: string,
  deadline: number,
): Promise<ViewerFactsPage> {
  if (!validAccount(actor)) throw new GrantDeniedError();
  const prepared = await prepareViewerFacts(dependencies, actor, rows, questionId, deadline);
  const page = await withBoundedReadOnlyTransaction(
    dependencies.pool,
    deadline,
    (client) => readViewerFacts(client, actor, prepared),
    readOptions,
  );
  if (page.state !== 'current') return page;
  // Final authority observations start only after the source snapshot commits and releases.
  return (await viewerFactsCurrent(dependencies, actor, prepared, deadline)) ? page : unavailable('currentness');
}
