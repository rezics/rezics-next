import { requireEntryReviewer } from './entry-review-admission.ts';
import { createHash, randomUUID } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool, PoolClient } from 'pg';
import type { KernelClock } from '../clock.ts';
import { mintReadTime, noEffect } from '../command/command.ts';
import { readAccount } from './access-port.ts';
import accountShare from '../access/account-share.sql';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { ProblemError } from '../http/problem-error.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { tupleRoute } from '../content/imported-contract.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import { newId, partitionOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { readImportedSubjectClaim } from '../semantic/references.ts';
import { readLibraryProfileSourceObservation } from './profile-source.ts';
import type { LibraryProfileDescriptor, LibraryProfilePin } from './profile.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { LibraryNotFoundError, requireRoute } from './collection-command-work.ts';
import { createEntryCommands } from './entries.ts';
import { LibraryConflictError } from './entry-errors.ts';
import { readEntry } from './entry-store.ts';
import {
  createAniListLabelAdoption,
  type AniListLabelReview,
  type AniListLabelWork,
} from './list-import-anilist-labels.ts';
import { aniListLabelEvidence, ANILIST_LABEL_LIMITS } from './list-import-anilist-label-evidence.ts';
import { ANILIST_LIMITS, AniListInputError, parseAniList, type AniListRow } from './list-import-anilist-parser.ts';
import { createEntryPersonalCommands } from './entry-personal.ts';
import { createSessionCommands, ProgressConflictError, type ProgressSessionJournalAdmission } from './sessions.ts';
import {
  IMPORT_CONSUMPTION_LIMITS,
  aniListDateSource,
  applyImportConsumptionDateRows,
  executeImportConsumptionDateIntent,
  publicImportConsumptionDateReview,
  reviewImportConsumptionDates,
  type ImportConsumptionDateIntent,
  type ImportConsumptionDateReview,
  type ImportDateAction,
  type ImportDateField,
  type ImportDateSessionIdentity,
} from './import-consumption.ts';
import {
  createProviderVoteCommands,
  requireProviderVoteTarget,
  type PreparedPutVote,
  type RatingQuestion,
  type VoteCommandAdmission,
  type VoteReviewCurrentVote,
  type ReviewedVoteCommands as NativeVotes,
} from '../rating/provider-votes.ts';
import {
  RatingQuestionNotFoundError,
  RatingQuestionRetiredError,
  VoteReviewStaleError,
  VoteReviewUnavailableError,
  type VoteReviewGuard,
} from '../rating/own-votes-review.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import type { VoteObservation } from '../rating/index.ts';
import {
  ENTRY_IMPORT_METADATA_LIMITS,
  assertEntryImportMetadataHistorySize,
  entryImportMetadataDigest,
  entryPersonalMetadataDigest,
  type EntryImportMetadataOutcome,
  type EntryImportMetadataProposal,
  type EntryImportMetadataProposals,
  type EntryImportMetadataReview,
  type EntryImportMetadataView,
} from './list-import-entry-metadata.ts';
import {
  appendListImportMetadataReview,
  createListImportMetadataCoordinator,
} from './list-import-metadata-coordinator.ts';
import {
  confirmListImportMetadata,
  listImportMetadataFenceFacts,
  listImportMetadataOrConflict,
  persistListImportMetadata,
} from './list-import-metadata-core.ts';
import type { LabelCommandAdmission } from './label-command-admission.ts';
import {
  describeProgressSources,
  executeProgressAdoption,
  progressResults,
  reviewProgressAdoption,
  type ProgressAdoptionCheckpoint,
  type ProgressAdoptionInput,
  type ProgressAdoptionPlan,
  type ProgressProfileBinding,
  type ProgressSourceValue,
} from './list-import-progress-adoption.ts';

type Dependencies = {
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  routeKey: Uint8Array;
  clock?: KernelClock;
  votes?: NativeVotes;
};
export type AniListMatch = {
  state: 'matched' | 'ambiguous' | 'unmatched' | 'unavailable';
  candidates: string[];
  fingerprint: string;
};
export type AniListObservation = {
  subjectId: string;
  epoch: string;
  pin: LibraryProfilePin | null;
  proposedState: string | null;
  current: { state: string; revision: number; incarnationId: string | null } | null;
  states: { id: string; role?: string }[];
};
type InspectedAniListEntry = AniListObservation & {
  profile: LibraryProfileDescriptor | null;
  profileBinding: ProgressProfileBinding | null;
};
export type AniListReviewInput = {
  subjectId?: string;
  skip?: boolean;
  fields: string[];
  replace?: boolean;
  progress?: ProgressAdoptionInput;
  score?:
    | { action: 'vote'; questionId: string; questionRevision: number; units: number }
    | { action: 'clear'; questionId: string; questionRevision: number };
};
export type AniListNativeQuestion = Pick<
  RatingQuestion,
  | 'id'
  | 'revision'
  | 'meaning'
  | 'label'
  | 'grain'
  | 'minimumUnits'
  | 'maximumUnits'
  | 'stepUnits'
  | 'lifecycleState'
  | 'lifecycleRevision'
>;
export type AniListScoreReview = {
  source: {
    present: true;
    value: unknown;
    lexeme: string | null;
    scale: string | null;
    validity: 'valid' | 'unknown' | 'invalid';
    reason: string;
  };
  action: 'vote' | 'clear';
  units: number | null;
  conversion: 'owner-selected-native-units';
  native: {
    availability: 'available' | 'unavailable';
    reason?: string;
    guard?: VoteReviewGuard;
    question: AniListNativeQuestion;
    target: { subjectId: string; identityEpoch: string; matchFingerprint: string };
    currentVote: { status: 'current'; vote: VoteReviewCurrentVote } | { status: 'unavailable'; reason: string };
    commandKey: string;
    consentKey: string;
    consented: boolean;
  };
};
export type AniListScoreOutcome = {
  status: 'skipped' | 'stale' | 'unsupported' | 'failed' | 'unavailable' | 'applied';
  reason?: string;
};
export type AniListDateReviewInput = {
  ordinal: number;
  sourceReviewToken: string;
  occurrenceId: string;
  startAction?: ImportDateAction;
  finishAction?: ImportDateAction;
};
export type AniListDateApplyInput = {
  confirm: true;
  rows: { ordinal: number; version: string; fields: ImportDateField[] }[];
};
type AniListDateAdmissionIdentity = {
  provider: 'anilist';
  importId: string;
  ordinal: number;
  sourceReviewToken: string;
  dateReviewVersion: string;
  sourceFingerprint: string;
  matchFingerprint: string;
  subjectId: string;
  profileDigest: string;
  occurrence: ImportDateSessionIdentity;
  occurrenceProfileBinding: unknown;
  clientId: string;
  requestedBy: string | null;
};
type Review = {
  id: string;
  match: AniListMatch;
  observation: AniListObservation | null;
  input: AniListReviewInput;
  commandKey: string;
  clientId: string;
  requestedBy: string | null;
  sourceFingerprint: string;
  progress?: ProgressAdoptionPlan;
  score?: AniListScoreReview;
};
export type AniListOutcome = {
  ordinal: number;
  status: 'applied' | 'skipped' | 'stale' | 'unsupported' | 'failed' | 'unavailable';
  retained: string[];
  score?: AniListScoreOutcome;
  progress?: {
    occurrence: ProgressAdoptionCheckpoint['occurrence'];
    complete: boolean;
    measures: ReturnType<typeof progressResults>;
  };
};
export type AniListStored = {
  source: AniListRow;
  review?: Review;
  consumptionDateReview?: ImportConsumptionDateReview;
  consumptionDateIntent?: ImportConsumptionDateIntent;
  metadataReviews?: EntryImportMetadataReview[];
  started?: boolean;
  progress?: ProgressAdoptionCheckpoint;
  outcome?: AniListOutcome;
  labelReview?: AniListLabelReview;
  labelWork?: Record<number, AniListLabelWork>;
  scoreCommand?: PreparedPutVote;
  scoreCommandActor?: AccountActor;
  scoreObservation?: VoteObservation;
};
type Stored = AniListStored;
type Header = {
  document: ReturnType<typeof parseAniList>['document'];
  rawUpload: string;
  scoreFormat: string | null;
  count: number;
  cancelled: boolean;
};
const hash = (v: unknown) => createHash('sha256').update(canonicalize(v)!).digest('hex');
function nativeQuestion(question: RatingQuestion): AniListNativeQuestion {
  return {
    id: question.id,
    revision: question.revision,
    meaning: question.meaning,
    label: question.label,
    grain: question.grain,
    minimumUnits: question.minimumUnits,
    maximumUnits: question.maximumUnits,
    stepUnits: question.stepUnits,
    lifecycleState: question.lifecycleState,
    lifecycleRevision: question.lifecycleRevision,
  };
}
function nativeVoteObservation(question: AniListNativeQuestion, canonicalId: string): VoteObservation {
  return {
    subjectId: canonicalId,
    question: {
      id: question.id,
      revision: question.revision,
      grain: question.grain,
      meaning: question.meaning ?? question.label,
      scale: {
        min: question.minimumUnits,
        max: question.maximumUnits,
        displayStep: question.stepUnits,
      },
    },
  };
}
const role: Record<string, string> = {
  CURRENT: 'active',
  PLANNING: 'planned',
  COMPLETED: 'completed',
  DROPPED: 'dropped',
  PAUSED: 'paused',
};
function aniListProgressSources(row: AniListRow): ProgressSourceValue[] {
  const evidence = row.evidence;
  const media = evidence.media;
  const kind =
    media !== null && typeof media === 'object' && !Array.isArray(media)
      ? (media as Record<string, unknown>).type
      : null;
  const fields: [string, string | null][] =
    kind === 'ANIME'
      ? [
          ['progress', 'episode'],
          ...(Object.hasOwn(evidence, 'progressVolumes') ? [['progressVolumes', null] as [string, null]] : []),
        ]
      : kind === 'MANGA'
        ? [
            ['progress', 'chapter'],
            ['progressVolumes', 'volume'],
          ]
        : [
            ...(Object.hasOwn(evidence, 'progress') ? [['progress', null] as [string, null]] : []),
            ...(Object.hasOwn(evidence, 'progressVolumes') ? [['progressVolumes', null] as [string, null]] : []),
          ];
  return fields.map(([field, unit]) => {
    const present = Object.hasOwn(evidence, field);
    const validity = row.fields.find((item) => item.field === field)?.validity;
    const value = evidence[field];
    const state: ProgressSourceValue['state'] = !present
      ? 'missing'
      : validity === 'invalid'
        ? 'invalid'
        : validity === 'unknown'
          ? 'unknown'
          : typeof value === 'number' && Number.isSafeInteger(value) && value === 0
            ? 'zero'
            : validity === 'valid' && typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
              ? 'value'
              : 'invalid';
    return {
      field,
      unit,
      state,
      ...(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? { amount: String(value) } : {}),
    };
  });
}

function publicProgress(plan: ProgressAdoptionPlan, checkpoint: ProgressAdoptionCheckpoint | null | undefined) {
  return {
    occurrence: checkpoint?.occurrence ?? null,
    complete: checkpoint?.complete ?? false,
    measures: progressResults(plan, checkpoint),
  };
}

export function anilistMetadataProposals(row: AniListRow): EntryImportMetadataProposals {
  const evidence = row.evidence;
  const note: EntryImportMetadataProposal = !Object.hasOwn(evidence, 'notes')
    ? { state: 'absent', sourceField: null }
    : typeof evidence.notes !== 'string'
      ? {
          state: evidence.notes === null ? 'unknown' : 'invalid',
          sourceField: 'notes',
          sourceValue:
            typeof evidence.notes === 'number' || typeof evidence.notes === 'boolean' ? evidence.notes : null,
        }
      : evidence.notes === ''
        ? { state: 'empty', sourceField: 'notes', sourceValue: '' }
        : !evidence.notes.isWellFormed() || evidence.notes.includes('\0')
          ? { state: 'invalid', sourceField: 'notes', reason: 'The retained note is not valid text.' }
          : Buffer.byteLength(evidence.notes) > ENTRY_IMPORT_METADATA_LIMITS().noteBytes
            ? {
                state: 'unsupported',
                sourceField: 'notes',
                reason: 'The retained note exceeds the native 4,096-byte limit.',
              }
            : { state: 'value', sourceField: 'notes', value: evidence.notes };
  const priorityValue = evidence.priority;
  const priority: EntryImportMetadataProposal = !Object.hasOwn(evidence, 'priority')
    ? { state: 'absent', sourceField: null }
    : {
        state: 'unsupported',
        sourceField: 'priority',
        ...(typeof priorityValue === 'number' || typeof priorityValue === 'string'
          ? { sourceValue: priorityValue }
          : {}),
        reason: 'AniList priority has no installed, confirmed conversion to owner-local 1–100 positions.',
      };
  const privacy: EntryImportMetadataProposal = !Object.hasOwn(evidence, 'private')
    ? { state: 'absent', sourceField: null, value: { status: 'absent' } }
    : typeof evidence.private === 'boolean'
      ? {
          state: 'value',
          sourceField: 'private',
          sourceValue: evidence.private,
          value: { status: 'known', meaning: evidence.private ? 'private' : 'source_visible' },
        }
      : evidence.private === null
        ? { state: 'unknown', sourceField: 'private', sourceValue: null, value: { status: 'unknown' } }
        : { state: 'invalid', sourceField: 'private', reason: 'AniList private must be a retained boolean.' };
  const timestamp = (field: 'createdAt' | 'updatedAt'): EntryImportMetadataProposal => {
    if (!Object.hasOwn(evidence, field)) return { state: 'absent', sourceField: null, value: { status: 'absent' } };
    const value = evidence[field];
    if (value === null)
      return { state: 'unknown', sourceField: field, sourceValue: null, value: { status: 'unknown' } };
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return {
        state: 'unknown',
        sourceField: field,
        sourceValue: value,
        value: { status: 'unknown', sourceValue: String(value) },
      };
    if (
      typeof value === 'string' &&
      value.length > 0 &&
      Buffer.byteLength(value) <= ENTRY_IMPORT_METADATA_LIMITS().timestampBytes &&
      !/[\u0000-\u001f\u007f]/.test(value)
    )
      return {
        state: 'unknown',
        sourceField: field,
        sourceValue: value,
        value: { status: 'unknown', sourceValue: value },
      };
    return {
      state: 'unsupported',
      sourceField: field,
      reason: 'Only retained integer AniList timestamps fit the current native unknown-time contract.',
    };
  };
  return { note, priority, privacy, sourceCreated: timestamp('createdAt'), sourceUpdated: timestamp('updatedAt') };
}

/** This source composes existing account, identifier, profile and entry commands; it has no scheduler. */
export function createAniListImport(deps: Dependencies) {
  const { pool, access, clock } = deps;
  const runner = createLibraryCommandRunner(deps);
  const entries = createEntryCommands(deps);
  const personalEntries = createEntryPersonalCommands(deps);
  const sessions = createSessionCommands(deps);
  const votes = deps.votes ?? createProviderVoteCommands({ pool, access, ...(clock === undefined ? {} : { clock }) });
  async function readScoreQuestion(actor: Actor) {
    try {
      return nativeQuestion(await votes.readRatingQuestion(actor, STANDARD_QUESTION_ID));
    } catch (error) {
      if (error instanceof RatingQuestionNotFoundError) throw new LibraryConflictError();
      throw error;
    }
  }
  // Keep source payloads out of command receipts, events and exception text.
  async function snapshot<T>(
    actor: Actor,
    deadline: number,
    body: (client: PoolClient, account: AccountActor) => Promise<T>,
  ) {
    const account = requireEntryReviewer(actor),
      route = requireRoute(account.accountId);
    const check = await accessCheck(
      access,
      account,
      'library_entry:read',
      { route, id: account.accountId },
      { pool, deadline },
    );
    let transactionOpen = false;
    return withBoundedReadConnection(
      pool,
      deadline,
      async (client) => {
        await client.query('BEGIN');
        transactionOpen = true;
        try {
          await partitionReadClient(client, partitionOf(route));
          await accountShare.run(client, { route, account_id: account.accountId });
          const current = await readAccount(client, route, account.accountId);
          if (
            !current ||
            current.kind !== 'actor' ||
            current.state !== 'active' ||
            current.fenced ||
            !Number.isSafeInteger(account.authnEpoch) ||
            account.authnEpoch < 1 ||
            current.minimumAuthnEpoch > BigInt(account.authnEpoch) ||
            !(await check(client, await mintReadTime(client, clock)))
          )
            throw new GrantDeniedError();
          const result = await body(client, account);
          await client.query('COMMIT');
          transactionOpen = false;
          return result;
        } catch (error) {
          try {
            await client.query('ROLLBACK');
            transactionOpen = false;
          } catch {
            // Keep the source failure; the bounded owner retires an open transaction.
          }
          throw error;
        }
      },
      { isUncertainWorkError: () => transactionOpen },
    );
  }
  async function load<T = Stored>(actor: Actor, id: string, ordinal: number, deadline = deadlineFor(5000)): Promise<T> {
    requireRoute(id);
    return snapshot(actor, deadline, async (client, account) => {
      const row = (
        await client.query<{ payload: T }>(
          'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=$4',
          [requireRoute(account.accountId), account.accountId, id, ordinal],
        )
      ).rows[0];
      if (!row) throw new LibraryNotFoundError();
      return row.payload;
    });
  }
  async function match(actor: Actor, row: AniListRow, deadline = deadlineFor(5000)): Promise<AniListMatch> {
    const candidates: string[] = [],
      claims: unknown[] = [];
    let unavailable = false;
    for (const identifier of row.identifiers) {
      const route = tupleRoute(deps.routeKey, identifier.source, identifier.externalId);
      const claim = await withBoundedReadConnection(pool, deadline, async (client) => {
        await partitionReadClient(client, partitionOf(route));
        return readImportedSubjectClaim(client, {
          route,
          source: identifier.source,
          externalId: identifier.externalId,
        });
      });
      if (!claim) {
        claims.push([identifier, null]);
        continue;
      }
      const observed = await observe(actor, claim.subjectId, deadline);
      if (!observed) {
        unavailable = true;
        claims.push([identifier, 'unavailable']);
        continue;
      }
      candidates.push(observed.subjectId);
      claims.push([identifier, observed.subjectId, observed.epoch]);
    }
    const unique = [...new Set(candidates)].sort();
    const conflictingIds = row.identifiers.filter((i) => i.source === 'anilist').length > 1;
    return {
      state: unavailable
        ? 'unavailable'
        : unique.length > 1 || conflictingIds
          ? 'ambiguous'
          : unique.length
            ? 'matched'
            : 'unmatched',
      candidates: unique,
      fingerprint: hash(claims),
    };
  }
  async function observe(
    actor: Actor,
    subjectId: string,
    deadline = deadlineFor(5000),
  ): Promise<InspectedAniListEntry | null> {
    const at = await withBoundedReadConnection(pool, deadline, (client) => mintReadTime(client, clock));
    const observed = await readLibraryProfileSourceObservation({ pool, access, actor, at, deadline }, subjectId);
    if (!observed) return null;
    const { source, anchor } = observed;
    const current = await snapshot(actor, deadline, (client, account) =>
      readEntry(client, requireRoute(account.accountId), account.accountId, source.subjectId),
    );
    return {
      subjectId: source.subjectId,
      epoch: String(anchor.identityEpoch),
      pin: source.kind === 'supported' ? source.pin : null,
      current: current
        ? { state: current.state, revision: current.revision, incarnationId: current.incarnationId ?? null }
        : null,
      states:
        source.kind === 'supported'
          ? (source.profile.entryStateSet?.states ?? []).map((s) => ({ id: s.id, ...(s.role ? { role: s.role } : {}) }))
          : [],
      profile: source.kind === 'supported' ? source.profile : null,
      profileBinding:
        source.kind === 'supported'
          ? { pin: source.pin, epoch: String(anchor.identityEpoch), acceptingType: anchor.acceptingType }
          : null,
      proposedState: null,
    };
  }
  function propose(inspected: InspectedAniListEntry | null, row: AniListRow): AniListObservation | null {
    if (!inspected) return null;
    const { profile: _profile, profileBinding: _profileBinding, ...observation } = inspected;
    const desired = role[String(row.evidence.status)];
    const choices = observation.states.filter((s) => desired !== undefined && s.role === desired);
    return { ...observation, proposedState: choices.length === 1 ? choices[0]!.id : null };
  }
  async function save(
    actor: Actor,
    id: string,
    ordinal: number,
    kind: string,
    key: string,
    input: unknown,
    change: (stored: Stored, fence?: { cancelled: boolean }) => Stored,
  ) {
    const account = requireEntryReviewer(actor),
      route = requireRoute(account.accountId);
    return runner.ownAccount(
      actor,
      {
        action: 'library_entry:update',
        kind: `library.anilist.${kind}`,
        requestKey: key,
        input: { id, ordinal, input },
      },
      async (tx) => {
        let cancelled = false;
        if (kind === 'start' || kind === 'score-start' || kind === 'metadata-confirm' || kind === 'metadata-progress') {
          const header = (
            await tx.query<{ payload: Header }>(
              'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=-1 FOR SHARE',
              [route, account.accountId, id],
            )
          ).rows[0];
          if (!header) return noEffect({ reviewId: null });
          cancelled = header.payload.cancelled;
          if (cancelled && kind !== 'metadata-progress') return noEffect({ reviewId: null });
        }
        const row = (
          await tx.query<{ payload: Stored }>(
            'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=$4 FOR UPDATE',
            [route, account.accountId, id, ordinal],
          )
        ).rows[0];
        if (!row) throw new LibraryNotFoundError();
        const next = change(row.payload, { cancelled });
        await tx.query(
          'UPDATE library.list_import_anilist SET payload=$5 WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=$4',
          [route, account.accountId, id, ordinal, JSON.stringify(next)],
        );
        return {
          value: { reviewId: next.review?.id ?? null },
          events: [
            { type: 'com.rezics.library.anilist.changed.v1', subject: account.accountId, data: { importId: id } },
          ],
        };
      },
    );
  }

  function scoreAdmission(
    actor: AccountActor,
    id: string,
    ordinal: number,
    reviewId: string,
    commandKey: string,
  ): VoteCommandAdmission {
    const input = { provider: 'anilist', importId: id, ordinal, reviewId, commandKey };
    return {
      input,
      async prepare() {
        let sourceChanged = false;
        try {
          const stored = await load(actor, id, ordinal);
          sourceChanged =
            stored.review?.id !== reviewId ||
            stored.scoreCommand?.receipt.requestKey !== commandKey ||
            stored.review.score?.native.consented !== true;
        } catch (error) {
          if (!(error instanceof LibraryNotFoundError)) throw error;
          sourceChanged = true;
        }
        return async (tx) => {
          if (sourceChanged) throw new LibraryConflictError();
          const route = requireRoute(actor.accountId);
          const header = (
            await tx.query<{ payload: Header }>(
              'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=-1 FOR SHARE',
              [route, actor.accountId, id],
            )
          ).rows[0];
          const row = (
            await tx.query<{ payload: Stored }>(
              'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=$4 FOR UPDATE',
              [route, actor.accountId, id, ordinal],
            )
          ).rows[0];
          if (
            !header ||
            header.payload.cancelled ||
            !row ||
            row.payload.review?.id !== reviewId ||
            row.payload.review.score?.native.consented !== true ||
            row.payload.scoreCommand?.receipt.requestKey !== commandKey
          )
            throw new LibraryConflictError();
        };
      },
    };
  }

  function anilistMetadataFence(record: EntryImportMetadataReview, current: Stored, cancelled: boolean) {
    const review = current.review,
      observation = review?.observation;
    return listImportMetadataFenceFacts({
      cancelled,
      currentSourceReviewToken: review?.id,
      boundSourceReviewToken: record.sourceReviewToken,
      currentSourceDigest: entryImportMetadataDigest(current.source.evidence),
      boundSourceDigest: record.sourceDigest,
      currentProfileDigest:
        review && observation
          ? entryImportMetadataDigest({
              match: review.match.fingerprint,
              subjectId: observation.subjectId,
              epoch: observation.epoch,
              pin: observation.pin,
              current: observation.current,
            })
          : null,
      boundProfileDigest: record.profileDigest,
      currentIncarnationId: observation?.current?.incarnationId ?? null,
      boundIncarnationId: record.incarnationId,
    });
  }
  async function preview(actor: Actor, upload: string, scoreFormat: string | undefined, key: string) {
    const account = requireEntryReviewer(actor),
      parsed = parseAniList(upload, scoreFormat);
    const result = await runner.ownAccount(
      actor,
      {
        action: 'library_entry:update',
        kind: 'library.anilist.preview',
        requestKey: key,
        input: { digest: hash([upload, scoreFormat ?? null]) },
      },
      async (tx) => {
        const route = requireRoute(account.accountId),
          id = newId(route);
        await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
          `library.anilist:${account.accountId}`,
        ]);
        const count = (
          await tx.query(
            'SELECT count(*)::int AS n FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND ordinal=-1',
            [route, account.accountId],
          )
        ).rows[0].n;
        if (count >= ANILIST_LIMITS.uploads) throw new LibraryConflictError();
        const payloads = [
          {
            document: parsed.document,
            rawUpload: upload,
            scoreFormat: parsed.scoreFormat,
            count: parsed.rows.length,
            cancelled: false,
          },
          ...parsed.rows.map((source) => ({ source })),
        ];
        await tx.query(
          'INSERT INTO library.list_import_anilist(route,account_id,import_id,ordinal,payload) SELECT $1,$2,$3,ordinality-2,payload FROM jsonb_array_elements($4::jsonb) WITH ORDINALITY AS rows(payload,ordinality)',
          [route, account.accountId, id, JSON.stringify(payloads)],
        );
        return {
          value: { id, count: parsed.rows.length },
          events: [
            { type: 'com.rezics.library.anilist.changed.v1', subject: account.accountId, data: { importId: id } },
          ],
        };
      },
    );
    return result.value;
  }
  async function page(actor: Actor, id: string, after: number) {
    const deadline = deadlineFor(5000),
      header = await load<Header>(actor, id, -1, deadline);
    const raw = await snapshot(
      actor,
      deadline,
      async (client, account) =>
        (
          await client.query<{ ordinal: number; payload: Stored }>(
            'SELECT ordinal,payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal>$4 ORDER BY ordinal LIMIT 20',
            [requireRoute(account.accountId), account.accountId, id, after],
          )
        ).rows,
    );
    const rows = [];
    for (const row of raw) {
      let currentScore = null;
      if (row.payload.review?.score) {
        try {
          const native = await votes.readVoteReview(
            actor,
            STANDARD_QUESTION_ID,
            row.payload.review.score.native.target.subjectId,
          );
          currentScore = {
            status: 'current' as const,
            question: nativeQuestion(native.question),
            vote: native.currentVote,
          };
        } catch (error) {
          if (!(error instanceof VoteReviewUnavailableError)) throw error;
          currentScore = { status: 'unavailable' as const, reason: error.reason };
        }
      }
      const matching = await match(actor, row.payload.source, deadline);
      const inspected = matching.state === 'matched' ? await observe(actor, matching.candidates[0]!, deadline) : null;
      const { source, review, started, outcome, labelReview, labelWork } = row.payload;
      rows.push({
        ordinal: row.ordinal,
        source,
        ...(review && { review }),
        ...(started !== undefined && { started }),
        ...(outcome && { outcome }),
        ...(labelReview && { labelReview }),
        ...(labelWork && { labelWork }),
        currentScore,
        labelEvidence: aniListLabelEvidence(source),
        match: matching,
        proposal: propose(inspected, source),
        progressMeasures: describeProgressSources(inspected?.profile ?? null, aniListProgressSources(source)),
        progress: review?.progress ? publicProgress(review.progress, row.payload.progress) : null,
        consumptionDateReview: row.payload.consumptionDateReview
          ? publicImportConsumptionDateReview(row.payload.consumptionDateReview)
          : null,
        consumptionDateOutcome: row.payload.consumptionDateIntent?.outcome ?? null,
      });
    }
    await snapshot(actor, deadline, async () => undefined);
    const result = { header, rows, next: raw.length === 20 ? raw[raw.length - 1]!.ordinal : null };
    if (Buffer.byteLength(JSON.stringify(result)) > ANILIST_LABEL_LIMITS.pageBytes) throw new AniListInputError();
    return result;
  }
  async function review(actor: Actor, id: string, ordinal: number, input: AniListReviewInput, key: string) {
    if (input.fields.some((field) => !field.isWellFormed() || field.includes('\0'))) throw new AniListInputError();
    if (input.skip && (input.progress || input.score)) throw new AniListInputError();
    const deadline = deadlineFor(5000),
      account = requireEntryReviewer(actor),
      stored = await load(actor, id, ordinal, deadline);
    const matching = await match(actor, stored.source, deadline);
    const selected = input.subjectId ?? (matching.state === 'matched' ? matching.candidates[0] : undefined);
    if (!input.skip && !selected) throw new LibraryConflictError();
    const inspected = selected ? await observe(actor, selected, deadline) : null;
    const { profile, profileBinding } = inspected ?? {};
    const observation = propose(inspected, stored.source);
    if (selected && (!observation || selected !== observation.subjectId)) throw new LibraryConflictError();
    if (input.progress && (!selected || !profile || !profileBinding)) throw new LibraryConflictError();
    let score: AniListScoreReview | undefined;
    let scoreObservation: VoteObservation | undefined;
    if (input.score) {
      if (!selected || !observation || !Object.hasOwn(stored.source.evidence, 'score'))
        throw new LibraryConflictError();
      if (input.score.questionId !== STANDARD_QUESTION_ID || input.score.questionRevision < 1)
        throw new LibraryConflictError();
      const question = await readScoreQuestion(actor);
      if (
        question.id !== STANDARD_QUESTION_ID ||
        question.revision !== input.score.questionRevision ||
        question.minimumUnits !== 0 ||
        question.maximumUnits !== 20 ||
        question.stepUnits !== 1 ||
        question.lifecycleState !== 'active' ||
        (input.score.action === 'vote' &&
          (!Number.isSafeInteger(input.score.units) || input.score.units < 0 || input.score.units > 20))
      )
        throw new LibraryConflictError();
      let native: Awaited<ReturnType<typeof votes.readVoteReview>> | null = null;
      let unavailable: string | undefined;
      try {
        native = await votes.readVoteReview(actor, question.id, selected);
      } catch (error) {
        if (!(error instanceof VoteReviewUnavailableError)) throw error;
        unavailable = error.reason;
      }
      const redirected = !!native && native.guard.subject.canonicalId !== selected;
      if (redirected) unavailable = 'identity_observation_unavailable';
      const usable = native && !redirected ? native : null;
      if (usable)
        scoreObservation = nativeVoteObservation(nativeQuestion(usable.question), usable.guard.subject.canonicalId);
      const scoreField = stored.source.fields.find((field) => field.field === 'score');
      score = {
        source: {
          present: true,
          value: stored.source.evidence.score,
          lexeme: stored.source.scoreLexeme ?? null,
          scale: (await load<Header>(actor, id, -1, deadline)).scoreFormat,
          validity: scoreField?.validity ?? 'unknown',
          reason: scoreField?.reason ?? 'The source score value was retained without a field mapping.',
        },
        action: input.score.action,
        units: input.score.action === 'vote' ? input.score.units : null,
        conversion: 'owner-selected-native-units',
        native: {
          availability: usable ? 'available' : 'unavailable',
          ...(usable ? { guard: usable.guard } : { reason: unavailable! }),
          question: native ? nativeQuestion(native.question) : question,
          target: {
            subjectId: observation.subjectId,
            identityEpoch: observation.epoch,
            matchFingerprint: matching.fingerprint,
          },
          currentVote: native
            ? {
                status: 'current',
                vote: native.currentVote,
              }
            : { status: 'unavailable', reason: unavailable! },
          commandKey: randomUUID(),
          consentKey: randomUUID(),
          consented: false,
        },
      };
    }
    const progress = input.progress
      ? await reviewProgressAdoption(
          sessions,
          actor,
          selected!,
          profile!,
          profileBinding!,
          aniListProgressSources(stored.source),
          input.progress,
          `anilist-progress-start:${hash({ id, ordinal, commandKey: randomUUID() })}`,
        )
      : undefined;
    const value: Review = {
      id: randomUUID(),
      commandKey: randomUUID(),
      match: matching,
      observation,
      input,
      clientId: account.clientId,
      requestedBy: account.requestedBy ?? null,
      sourceFingerprint: hash(stored.source),
      ...(progress ? { progress } : {}),
      ...(score ? { score } : {}),
    };
    const saved = await save(actor, id, ordinal, 'review', key, input, (current) => {
      if (current.started) throw new LibraryConflictError();
      if (
        current.consumptionDateIntent?.patch &&
        (!current.consumptionDateIntent.outcome || current.consumptionDateIntent.outcome.status === 'failed')
      )
        throw new LibraryConflictError();
      if (current.metadataReviews?.some((item) => item.confirmation && !item.confirmation.outcome))
        throw new LibraryConflictError();
      const {
        progress: _progress,
        outcome: _outcome,
        consumptionDateReview: _consumptionDateReview,
        consumptionDateIntent: _consumptionDateIntent,
        scoreCommand: _scoreCommand,
        scoreCommandActor: _scoreCommandActor,
        scoreObservation: _scoreObservation,
        ...retained
      } = current;
      return {
        ...retained,
        review: value,
        ...(scoreObservation === undefined ? {} : { scoreObservation }),
      };
    });
    // Receipt replay refers to the stored review, never freshly computed operands.
    const current = await load(actor, id, ordinal);
    if (current.review?.id !== saved.value.reviewId) throw new LibraryConflictError();
    return { ordinal, review: current.review };
  }
  async function currentMetadataProfileDigest(
    actor: Actor,
    stored: Stored,
    sourceReviewToken: string,
    subjectId: string,
    deadline = deadlineFor(5000),
  ) {
    const review = stored.review,
      reviewed = review?.observation;
    if (!review || !reviewed || review.id !== sourceReviewToken || reviewed.subjectId !== subjectId) return null;
    const matching = await match(actor, stored.source, deadline),
      current = await observe(actor, subjectId, deadline);
    if (
      !current ||
      matching.fingerprint !== review.match.fingerprint ||
      !matching.candidates.includes(subjectId) ||
      current.subjectId !== reviewed.subjectId ||
      current.epoch !== reviewed.epoch ||
      hash(current.pin) !== hash(reviewed.pin) ||
      hash(current.current) !== hash(reviewed.current)
    )
      return null;
    return entryImportMetadataDigest({
      match: matching.fingerprint,
      subjectId: current.subjectId,
      epoch: current.epoch,
      pin: current.pin,
      current: current.current,
    });
  }
  async function metadataCurrent(actor: Actor, stored: Stored, metadata: EntryImportMetadataReview) {
    return (
      (await currentMetadataProfileDigest(actor, stored, metadata.sourceReviewToken, metadata.subjectId)) ===
      metadata.profileDigest
    );
  }
  const metadataCoordinator = createListImportMetadataCoordinator({
    provider: 'anilist',
    native: personalEntries,
    async prepareReview({ actor, id, ordinal, sourceReviewToken, key }) {
      const account = requireEntryReviewer(actor),
        stored = await load(actor, id, ordinal),
        review = stored.review;
      if (
        !review ||
        sourceReviewToken.length > 128 ||
        review.id !== sourceReviewToken ||
        review.input.skip ||
        !review.observation?.current?.incarnationId
      )
        throw new LibraryConflictError();
      const profileDigest = await currentMetadataProfileDigest(
        actor,
        stored,
        sourceReviewToken,
        review.observation.subjectId,
      );
      if (!profileDigest) throw new LibraryConflictError();
      const personal = await personalEntries.readPersonalEntry(actor, review.observation.subjectId);
      return {
        history: stored.metadataReviews ?? [],
        requestDigest: entryImportMetadataDigest({ sourceReviewToken, key }),
        identity: {
          sourceReviewToken,
          subjectId: review.observation.subjectId,
          clientId: account.clientId,
          requestedBy: account.requestedBy ?? null,
          annotationRevision: personal.annotationRevision,
          personalDigest: entryPersonalMetadataDigest(personal),
          sourceDigest: entryImportMetadataDigest(stored.source.evidence),
          profileDigest,
          incarnationId: review.observation.current.incarnationId,
        },
      };
    },
    async persistReview({ actor, id, ordinal, sourceReviewToken, key }, next) {
      const saved = await save(actor, id, ordinal, 'metadata-review', key, { sourceReviewToken }, (current) => {
        if (current.review?.id !== sourceReviewToken) throw new LibraryConflictError();
        return {
          ...current,
          metadataReviews: appendListImportMetadataReview(current.metadataReviews ?? [], next).history,
        };
      });
      const current = await load(actor, id, ordinal),
        record = current.metadataReviews?.find((item) => item.requestDigest === next.requestDigest);
      if (!record || saved.value.reviewId !== sourceReviewToken) throw new LibraryConflictError();
      return { ordinal, reviewToken: record.token };
    },
    async loadReview({ actor, id, ordinal }, reviewToken) {
      const stored = await load(actor, id, ordinal);
      return stored.metadataReviews?.find((item) => item.token === reviewToken) ?? null;
    },
    async readView({ actor, id, ordinal }, reviewToken) {
      const stored = await load(actor, id, ordinal),
        metadata = stored.metadataReviews?.find((item) => item.token === reviewToken);
      if (!metadata || !stored.review) throw new LibraryConflictError();
      const account = requireEntryReviewer(actor),
        personal = await personalEntries.readPersonalEntry(actor, metadata.subjectId),
        profileDigest = await currentMetadataProfileDigest(
          actor,
          stored,
          metadata.sourceReviewToken,
          metadata.subjectId,
        ),
        row = stored.source;
      return {
        review: metadata,
        observation: {
          sourceReviewToken: stored.review.id,
          subjectId: stored.review.observation?.subjectId ?? null,
          clientId: account.clientId,
          requestedBy: account.requestedBy ?? null,
          sourceDigest: entryImportMetadataDigest(row.evidence),
          profileDigest,
          incarnationId: stored.review.observation?.current?.incarnationId ?? null,
          personal,
          proposals: anilistMetadataProposals(row),
          recordId:
            typeof row.evidence.id === 'number' && Number.isSafeInteger(row.evidence.id) && row.evidence.id > 0
              ? String(row.evidence.id)
              : `${id}/${ordinal}`,
          providerCurrent: profileDigest !== null,
        },
      };
    },
    async confirm({ actor, id, ordinal }, reviewToken, proposed) {
      const saved = await save(
        actor,
        id,
        ordinal,
        'metadata-confirm',
        `${id}:${ordinal}:${reviewToken}:confirm`,
        { reviewToken, selectionDigest: proposed.selectionDigest },
        (current, fence) => {
          const record = current.metadataReviews?.find((item) => item.token === reviewToken);
          if (!record) throw new LibraryConflictError();
          const confirmation = listImportMetadataOrConflict(
              confirmListImportMetadata(
                record.confirmation,
                proposed,
                anilistMetadataFence(record, current, fence?.cancelled === true),
              ),
              () => {
                throw new LibraryConflictError();
              },
            ),
            next = {
              ...current,
              metadataReviews: current.metadataReviews!.map((item) =>
                item.token === reviewToken ? { ...item, confirmation } : item,
              ),
            };
          assertEntryImportMetadataHistorySize(next.metadataReviews);
          return next;
        },
      );
      if (saved.value.reviewId === null) throw new LibraryConflictError();
    },
    async persist({ actor, id, ordinal }, token, confirmation) {
      const stateDigest = entryImportMetadataDigest(confirmation);
      await save(
        actor,
        id,
        ordinal,
        'metadata-progress',
        `${id}:${ordinal}:${token}:progress:${stateDigest}`,
        { reviewToken: token, stateDigest },
        (current, fence) => {
          const record = current.metadataReviews?.find((item) => item.token === token);
          if (!record) throw new LibraryConflictError();
          const merged = listImportMetadataOrConflict(
              persistListImportMetadata(
                record.confirmation,
                confirmation,
                anilistMetadataFence(record, current, fence?.cancelled === true),
              ),
              () => {
                throw new LibraryConflictError();
              },
            ),
            next = {
              ...current,
              metadataReviews: current.metadataReviews!.map((item) =>
                item.token === token ? { ...item, confirmation: merged } : item,
              ),
            };
          assertEntryImportMetadataHistorySize(next.metadataReviews);
          return next;
        },
      );
    },
    async isCurrent({ actor, id, ordinal }, metadata) {
      try {
        return await metadataCurrent(actor, await load(actor, id, ordinal), metadata);
      } catch (error) {
        if (error instanceof LibraryNotFoundError) return false;
        throw error;
      }
    },
    async isCancelled({ actor, id }) {
      try {
        return (await load<Header>(actor, id, -1)).cancelled;
      } catch (error) {
        if (error instanceof LibraryNotFoundError) return true;
        throw error;
      }
    },
    admission: ({ actor, id, ordinal }, metadata): LabelCommandAdmission => ({
      input: undefined,
      async prepare() {
        // Release the local snapshot before observing matching and profile authority.
        const stored = await load(actor, id, ordinal);
        if (!(await metadataCurrent(actor, stored, metadata))) throw new LibraryConflictError();
        return async (tx) => {
          const account = requireEntryReviewer(actor),
            route = requireRoute(account.accountId),
            args = [route, account.accountId, id];
          const header = (
            await tx.query<{ payload: Header }>(
              'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=-1 FOR SHARE',
              args,
            )
          ).rows[0]?.payload;
          const current = (
              await tx.query<{ payload: Stored }>(
                'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=$4 FOR SHARE',
                [...args, ordinal],
              )
            ).rows[0]?.payload,
            record = current?.metadataReviews?.find((item) => item.token === metadata.token);
          if (
            !header ||
            header.cancelled ||
            !current ||
            current.review?.id !== metadata.sourceReviewToken ||
            hash(current.review) !== hash(stored.review) ||
            account.clientId !== metadata.clientId ||
            (account.requestedBy ?? null) !== metadata.requestedBy ||
            entryImportMetadataDigest(current.source.evidence) !== metadata.sourceDigest ||
            !record?.confirmation ||
            record.subjectId !== metadata.subjectId ||
            record.profileDigest !== metadata.profileDigest ||
            record.confirmation.selectionDigest !== metadata.confirmation!.selectionDigest ||
            (!record.confirmation.annotationStarted && !record.confirmation.provenanceStarted)
          )
            throw new LibraryConflictError();
          const entry = (
            await tx.query<{ incarnation_id: string; revision: number }>(
              'SELECT incarnation_id,revision FROM library.entry WHERE route=$1 AND account_id=$2 AND subject_id=$3 FOR UPDATE',
              [route, account.accountId, metadata.subjectId],
            )
          ).rows[0];
          if (
            entry?.incarnation_id !== metadata.incarnationId ||
            entry?.revision !== current.review.observation?.current?.revision
          )
            throw new LibraryConflictError();
        };
      },
    }),
  });
  async function reviewMetadata(actor: Actor, id: string, ordinal: number, sourceReviewToken: string, key: string) {
    return metadataCoordinator.review({ actor, id, ordinal, sourceReviewToken, key });
  }
  async function metadataView(
    actor: Actor,
    id: string,
    ordinal: number,
    reviewToken: string,
  ): Promise<EntryImportMetadataView> {
    return metadataCoordinator.view({ actor, id, ordinal, reviewToken });
  }
  async function applyMetadata(
    actor: Actor,
    id: string,
    ordinal: number,
    reviewToken: string,
    fields: unknown,
    signal?: AbortSignal,
  ): Promise<EntryImportMetadataOutcome> {
    return metadataCoordinator.apply({
      actor,
      id,
      ordinal,
      reviewToken,
      fields,
      ...(signal === undefined ? {} : { signal }),
    });
  }
  async function apply(
    actor: Actor,
    id: string,
    confirmations: { ordinal: number; reviewId: string; confirmNativeVoteEffects?: true }[],
    signal?: AbortSignal,
  ) {
    const account = requireEntryReviewer(actor),
      outcomes: AniListOutcome[] = [],
      deadline = deadlineFor(20_000);
    for (const confirmation of confirmations) {
      if (signal?.aborted || Date.now() >= deadline) break;
      const header = await load<Header>(actor, id, -1, deadline);
      if (header.cancelled) break;
      const stored = await load(actor, id, confirmation.ordinal, deadline);
      const reviewed = stored.review;
      if (
        !reviewed ||
        reviewed.id !== confirmation.reviewId ||
        reviewed.clientId !== account.clientId ||
        reviewed.requestedBy !== (account.requestedBy ?? null)
      ) {
        outcomes.push({
          ordinal: confirmation.ordinal,
          status: 'stale',
          retained: stored.source.fields.map((f) => f.field),
        });
        continue;
      }
      // Current native exposure is required even before replaying an importer result.
      if (reviewed.score)
        await requireProviderVoteTarget(
          deps,
          actor,
          {
            questionId: reviewed.score.native.question.id,
            targetId: reviewed.score.native.target.subjectId,
          },
          deadline,
        );
      let scoreCurrent: 'current' | 'stale' | null = null;
      if (reviewed.score && !reviewed.score.native.consented) {
        const question = await readScoreQuestion(actor);
        const current = await observe(actor, reviewed.score.native.target.subjectId, deadline);
        const matching = await match(actor, stored.source, deadline);
        scoreCurrent =
          hash(question) !== hash(reviewed.score.native.question) ||
          !current ||
          current.subjectId !== reviewed.score.native.target.subjectId ||
          current.epoch !== reviewed.score.native.target.identityEpoch ||
          matching.fingerprint !== reviewed.score.native.target.matchFingerprint
            ? 'stale'
            : 'current';
      }
      const scoreNeedsProcessing =
        !!reviewed.score &&
        (!stored.outcome?.score ||
          stored.outcome.score.status === 'unavailable' ||
          (confirmation.confirmNativeVoteEffects === true && !reviewed.score.native.consented));
      if (stored.outcome && (!reviewed.progress || stored.progress?.complete) && !scoreNeedsProcessing) {
        outcomes.push(stored.outcome);
        continue;
      }
      let retained = stored.source.fields
        .map((f) => f.field)
        .filter((f) => f !== 'status' || !reviewed.input.fields.includes('status'));
      let status: AniListOutcome['status'] = 'unsupported';
      if (hash(stored.source) !== reviewed.sourceFingerprint) status = 'stale';
      else if (reviewed.input.skip) status = 'skipped';
      let scoreOutcome: AniListScoreOutcome | undefined;
      if (reviewed.score) {
        if (scoreCurrent === 'stale') {
          scoreOutcome = { status: 'stale', reason: 'The reviewed question or target identity changed.' };
          if (status === 'unsupported') status = 'stale';
        } else if (confirmation.confirmNativeVoteEffects !== true) {
          scoreOutcome = { status: 'skipped', reason: 'Native vote effects were not separately confirmed.' };
          if (status === 'unsupported') status = 'skipped';
        } else if (!reviewed.score.native.guard) {
          scoreOutcome = {
            status: 'unavailable',
            ...(reviewed.score.native.reason === undefined ? {} : { reason: reviewed.score.native.reason }),
          };
        } else if (
          reviewed.score.action === 'vote' &&
          reviewed.score.native.currentVote.status === 'current' &&
          reviewed.score.native.currentVote.vote.state === 'counted' &&
          !reviewed.input.replace
        ) {
          scoreOutcome = {
            status: 'skipped',
            reason: 'The current native vote was preserved; replacement was not selected.',
          };
        } else {
          if (signal?.aborted || Date.now() >= deadline) break;
          const guard = reviewed.score.native.guard;
          let plan = stored.scoreCommand;
          let planActor = stored.scoreCommandActor;
          const retry = !!plan && reviewed.score.native.consented === true;
          if (!plan || !planActor) {
            planActor = structuredClone(account);
            plan = votes.preparePutVote(
              planActor,
              {
                questionId: reviewed.score.native.question.id,
                targetId: reviewed.score.native.target.subjectId,
                units: reviewed.score.units,
                guard,
                observation:
                  stored.scoreObservation ??
                  nativeVoteObservation(reviewed.score.native.question, guard.subject.canonicalId),
              },
              reviewed.score.native.commandKey,
              scoreAdmission(planActor, id, confirmation.ordinal, reviewed.id, reviewed.score.native.commandKey),
            );
          }
          const admission = await save(
            actor,
            id,
            confirmation.ordinal,
            'score-start',
            reviewed.score.native.consentKey,
            { reviewId: reviewed.id, confirmNativeVoteEffects: true },
            (row) => {
              if (row.review?.id !== reviewed!.id || !row.review.score || !row.review.score.native.guard)
                throw new LibraryConflictError();
              return {
                ...row,
                started: true,
                scoreCommand: plan,
                scoreCommandActor: planActor,
                review: {
                  ...row.review,
                  score: {
                    ...row.review.score,
                    native: { ...row.review.score.native, consented: true },
                  },
                },
              };
            },
          );
          if (admission.value.reviewId === null) break;
          try {
            const reconciled = retry ? await votes.reconcilePutVote(actor, plan.receipt) : null;
            if (!reconciled)
              await votes.putVoteOutcome(
                planActor,
                plan.input,
                plan.receipt.requestKey,
                scoreAdmission(planActor, id, confirmation.ordinal, reviewed.id, plan.receipt.requestKey),
              );
            scoreOutcome = { status: 'applied' };
          } catch (error) {
            if (error instanceof VoteReviewStaleError) scoreOutcome = { status: 'stale', reason: error.reason };
            else if (error instanceof VoteReviewUnavailableError)
              scoreOutcome = { status: 'unavailable', reason: error.reason };
            else if (
              error instanceof LibraryNotFoundError ||
              error instanceof RatingQuestionNotFoundError ||
              error instanceof RatingQuestionRetiredError
            )
              scoreOutcome = { status: 'stale', reason: 'native_target_or_question_unavailable' };
            else throw error;
          }
          if (status === 'unsupported') status = scoreOutcome.status;
        }
        if (scoreOutcome!.status === 'applied') retained = retained.filter((field) => field !== 'score');
      }
      const outcome: AniListOutcome = {
        ordinal: confirmation.ordinal,
        status,
        retained,
        ...(scoreOutcome ? { score: scoreOutcome } : {}),
      };
      let progressCheckpoint: ProgressAdoptionCheckpoint | undefined;
      if (reviewed.progress && hash(stored.source) === reviewed.sourceFingerprint) {
        progressCheckpoint = await executeProgressAdoption(actor, sessions, reviewed.progress, stored.progress, {
          async canceled() {
            return (await load<Header>(actor, id, -1, deadline)).cancelled;
          },
          async binding() {
            const matching = await match(actor, stored.source, deadline);
            const current = await observe(actor, reviewed.progress!.subjectId, deadline);
            if (
              matching.fingerprint !== reviewed.match.fingerprint ||
              !current ||
              current.subjectId !== reviewed.progress!.subjectId ||
              current.epoch !== reviewed.progress!.profile.epoch ||
              hash(current.pin) !== hash(reviewed.progress!.profile.pin)
            )
              return null;
            return current.profileBinding ?? null;
          },
          async save(checkpoint, admission = false) {
            const digest = hash(checkpoint);
            const saved = await save(
              actor,
              id,
              confirmation.ordinal,
              admission ? 'start' : 'finish',
              `anilist-progress:${hash({ reviewId: reviewed.id, admission, digest })}`,
              { reviewId: reviewed.id, admission, digest },
              (row) => {
                if (row.review?.id !== reviewed.id) throw new LibraryConflictError();
                return { ...row, progress: checkpoint, ...(admission ? { started: true } : {}) };
              },
            );
            if (saved.value.reviewId !== reviewed.id) return false;
            stored.progress = checkpoint;
            return true;
          },
        });
        stored.progress = progressCheckpoint;
        outcome.progress = publicProgress(reviewed.progress, progressCheckpoint);
        const measureStatuses = outcome.progress.measures.map((measure) => measure.status);
        if (measureStatuses.includes('stale')) status = 'stale';
        else if (
          status === 'unsupported' &&
          measureStatuses.some((value) => value === 'applied' || value === 'cleared')
        )
          status = 'applied';
        else if (measureStatuses.includes('failed')) status = 'failed';
        outcome.status = status;
      }
      if (
        status !== 'stale' &&
        status !== 'failed' &&
        !reviewed.input.skip &&
        reviewed.input.fields.includes('status') &&
        reviewed.observation?.proposedState
      ) {
        const observed = reviewed.observation;
        const current = await observe(actor, observed.subjectId, deadline),
          matching = await match(actor, stored.source, deadline);
        if (
          !current ||
          current.subjectId !== observed.subjectId ||
          current.epoch !== observed.epoch ||
          hash(current.pin) !== hash(observed.pin) ||
          matching.fingerprint !== reviewed.match.fingerprint
        )
          status = 'stale';
        else if (observed.current && !reviewed.input.replace) {
          if (status === 'unsupported') status = 'skipped';
        } else {
          if (signal?.aborted || Date.now() >= deadline) break;
          const admitted = await save(
            actor,
            id,
            confirmation.ordinal,
            'start',
            reviewed.commandKey,
            { reviewId: reviewed.id },
            (row) => {
              if (row.review?.id !== reviewed.id) throw new LibraryConflictError();
              return { ...row, started: true };
            },
          );
          if (admitted.value.reviewId === null) break;
          try {
            // Native receipt identity and every operand survive crashes, lost replies and repeat pages.
            await entries.putEntry(
              actor,
              observed.subjectId,
              {
                state: observed.proposedState,
                ...(observed.current
                  ? {
                      revision: observed.current.revision,
                      ...(observed.current.incarnationId ? { incarnationId: observed.current.incarnationId } : {}),
                    }
                  : {}),
              },
              reviewed.commandKey,
              { subjectId: observed.subjectId, pin: observed.pin, epoch: observed.epoch },
            );
            if (status !== 'unavailable') status = 'applied';
          } catch (e) {
            if (e instanceof GrantDeniedError) throw e;
            status = e instanceof LibraryConflictError ? 'stale' : 'failed';
          }
        }
      }
      if (status !== 'applied' && !retained.includes('status') && Object.hasOwn(stored.source.evidence, 'status'))
        retained.push('status');
      outcome.status = status;
      outcome.retained = retained;
      // Failed attempts remain retryable with the original command; stale reviews can be refreshed before starting.
      if (
        status !== 'failed' &&
        scoreOutcome?.status !== 'unavailable' &&
        scoreOutcome?.status !== 'skipped' &&
        (!reviewed.progress || progressCheckpoint?.complete)
      )
        await save(actor, id, confirmation.ordinal, 'finish', reviewed.commandKey, outcome, (row) => {
          if (row.review?.id !== reviewed.id) throw new LibraryConflictError();
          if (status === 'stale' && !row.started) {
            const { review: _review, started: _started, outcome: _outcome, ...retained } = row;
            return retained;
          }
          return { ...row, outcome };
        });
      outcomes.push(outcome);
    }
    return {
      outcomes,
      complete:
        outcomes.length === confirmations.length &&
        !outcomes.some((outcome) => outcome.score?.status === 'unavailable' || outcome.score?.status === 'skipped'),
    };
  }
  function dateAdmission(
    actor: Actor,
    identity: AniListDateAdmissionIdentity,
    deadline = deadlineFor(5000),
  ): ProgressSessionJournalAdmission {
    return {
      identity,
      assert: async (tx) => {
        const account = requireEntryReviewer(actor),
          route = requireRoute(account.accountId),
          header = (
            await tx.query<{ payload: Header }>(
              'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=-1',
              [route, account.accountId, identity.importId],
            )
          ).rows[0]?.payload,
          current = (
            await tx.query<{ payload: Stored }>(
              'SELECT payload FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=$4',
              [route, account.accountId, identity.importId, identity.ordinal],
            )
          ).rows[0]?.payload;
        if (
          !header ||
          header.cancelled ||
          !current ||
          current.review?.id !== identity.sourceReviewToken ||
          current.consumptionDateReview?.version !== identity.dateReviewVersion ||
          current.consumptionDateReview?.sourceFingerprint !== identity.sourceFingerprint ||
          current.consumptionDateReview?.matchFingerprint !== identity.matchFingerprint ||
          current.consumptionDateReview?.subjectId !== identity.subjectId ||
          hash(current.source) !== identity.sourceFingerprint
        )
          throw new LibraryConflictError();
        const matching = await match(actor, current.source, deadline);
        if (matching.fingerprint !== identity.matchFingerprint) throw new LibraryConflictError();
        const live = await observe(actor, String(identity.subjectId), deadline);
        if (
          !live ||
          live.subjectId !== identity.subjectId ||
          hash({ epoch: live.epoch, pin: live.pin, binding: live.profileBinding }) !== identity.profileDigest
        )
          throw new LibraryConflictError();
        if (account.clientId !== identity.clientId || (account.requestedBy ?? null) !== identity.requestedBy)
          throw new LibraryConflictError();
        const session = await tx.query<{
          subject_id: string;
          version_subject_id: string | null;
          started_at: Date | string;
          transaction_id: string;
          state: string;
          library_profile_pin: unknown;
        }>(
          `SELECT subject_id::text,version_subject_id::text,started_at,transaction_id,state,library_profile_pin
           FROM library.progress_session WHERE route=$1 AND account_id=$2 AND session_id=$3`,
          [route, account.accountId, identity.occurrence.sessionId],
        );
        const occurrence = session.rows[0];
        if (
          !occurrence ||
          occurrence.state === 'retired' ||
          occurrence.subject_id !== identity.occurrence.subjectId ||
          occurrence.version_subject_id !== identity.occurrence.versionSubjectId ||
          new Date(occurrence.started_at).toISOString() !== identity.occurrence.startedAt ||
          occurrence.transaction_id !== identity.occurrence.transactionId ||
          hash(occurrence.library_profile_pin) !== hash(identity.occurrenceProfileBinding)
        )
          throw new LibraryConflictError();
      },
    };
  }
  async function reviewConsumptionDates(actor: Actor, id: string, input: AniListDateReviewInput, key: string) {
    const deadline = deadlineFor(5000);
    requireEntryReviewer(actor);
    const stored = await load(actor, id, input.ordinal, deadline),
      sourceReview = stored.review;
    if (
      !sourceReview ||
      sourceReview.id !== input.sourceReviewToken ||
      sourceReview.input.skip ||
      !sourceReview.observation ||
      hash(stored.source) !== sourceReview.sourceFingerprint
    )
      throw new LibraryConflictError();
    const matching = await match(actor, stored.source, deadline),
      subjectId = sourceReview.observation.subjectId,
      live = await observe(actor, subjectId, deadline);
    if (
      matching.fingerprint !== sourceReview.match.fingerprint ||
      !live ||
      live.subjectId !== subjectId ||
      live.epoch !== sourceReview.observation.epoch ||
      hash(live.pin) !== hash(sourceReview.observation.pin)
    )
      throw new LibraryConflictError();
    const session = await sessions.readPresentedSession(actor, input.occurrenceId, async (value) => value),
      occurrenceFact = await sessions.inspectSession(actor, input.occurrenceId);
    if (session.subjectId !== subjectId || session.state === 'retired') throw new LibraryNotFoundError();
    if (
      occurrenceFact.session.id !== session.id ||
      occurrenceFact.session.startedAt !== session.startedAt ||
      occurrenceFact.session.transactionId !== session.transactionId ||
      occurrenceFact.session.versionSubjectId !== session.versionSubjectId
    )
      throw new LibraryConflictError();
    const journal = await sessions.readSessionJournal(actor, input.occurrenceId),
      version = randomUUID(),
      profileBinding = live.profileBinding ?? null,
      reviewed = reviewImportConsumptionDates({
        version,
        sourceReviewToken: sourceReview.id,
        sourceFingerprint: sourceReview.sourceFingerprint,
        matchFingerprint: matching.fingerprint,
        subjectId,
        profileDigest: hash({ epoch: live.epoch, pin: live.pin, binding: live.profileBinding }),
        profileBinding,
        occurrenceProfileBinding: occurrenceFact.pin,
        occurrence: {
          sessionId: session.id,
          subjectId: session.subjectId,
          versionSubjectId: session.versionSubjectId,
          startedAt: session.startedAt,
          transactionId: session.transactionId,
        },
        journal,
        start: aniListDateSource(stored.source.evidence, 'startedAt'),
        finish: aniListDateSource(stored.source.evidence, 'completedAt'),
        actions: {
          ...(input.startAction === undefined ? {} : { startDate: input.startAction }),
          ...(input.finishAction === undefined ? {} : { finishDate: input.finishAction }),
        },
        profileCurrent: !!live.profile && !!live.profileBinding,
      }),
      result = publicImportConsumptionDateReview(reviewed);
    if (Buffer.byteLength(JSON.stringify(result)) > IMPORT_CONSUMPTION_LIMITS.resultBytes)
      throw new AniListInputError();
    const saved = await save(actor, id, input.ordinal, 'consumption-dates-review', key, input, (current) => {
      if (
        current.review?.id !== sourceReview.id ||
        (current.consumptionDateIntent?.patch &&
          (!current.consumptionDateIntent.outcome || current.consumptionDateIntent.outcome.status === 'failed'))
      )
        throw new LibraryConflictError();
      const { consumptionDateIntent: _consumptionDateIntent, ...retained } = current;
      return { ...retained, consumptionDateReview: reviewed };
    });
    if (saved.value.reviewId !== sourceReview.id) throw new LibraryConflictError();
    const latest = await load(actor, id, input.ordinal);
    const published = latest.consumptionDateReview;
    if (!published || published.version !== reviewed.version) throw new LibraryConflictError();
    return publicImportConsumptionDateReview(published);
  }
  async function currentConsumptionDates(
    actor: Actor,
    id: string,
    ordinal: number,
    review: ImportConsumptionDateReview,
    deadline = deadlineFor(5000),
  ) {
    const header = await load<Header>(actor, id, -1, deadline),
      stored = await load(actor, id, ordinal, deadline);
    if (
      header.cancelled ||
      !stored.review ||
      stored.review.id !== review.sourceReviewToken ||
      hash(stored.source) !== review.sourceFingerprint ||
      stored.consumptionDateReview?.version !== review.version
    )
      return false;
    const matching = await match(actor, stored.source, deadline),
      live = await observe(actor, review.subjectId, deadline);
    if (
      matching.fingerprint !== review.matchFingerprint ||
      !live ||
      live.subjectId !== review.subjectId ||
      hash({ epoch: live.epoch, pin: live.pin, binding: live.profileBinding }) !== review.profileDigest
    )
      return false;
    try {
      const session = await sessions.readPresentedSession(actor, review.occurrence.sessionId, async (value) => value),
        occurrenceFact = await sessions.inspectSession(actor, review.occurrence.sessionId),
        journal = await sessions.readSessionJournal(actor, review.occurrence.sessionId);
      return (
        session.id === review.occurrence.sessionId &&
        session.subjectId === review.occurrence.subjectId &&
        session.versionSubjectId === review.occurrence.versionSubjectId &&
        session.startedAt === review.occurrence.startedAt &&
        session.transactionId === review.occurrence.transactionId &&
        session.state !== 'retired' &&
        hash(occurrenceFact.pin) === hash(review.occurrenceProfileBinding) &&
        journal.revision === review.journalRevision
      );
    } catch (error) {
      if (error instanceof LibraryNotFoundError) return false;
      throw error;
    }
  }
  async function applyConsumptionDates(
    actor: Actor,
    id: string,
    input: AniListDateApplyInput,
    signal?: AbortSignal,
    record?: (value: unknown) => void,
  ) {
    if (
      !input.confirm ||
      input.rows.length > IMPORT_CONSUMPTION_LIMITS.rows ||
      new Set(input.rows.map((row) => row.ordinal)).size !== input.rows.length
    )
      throw new AniListInputError();
    const account = requireEntryReviewer(actor),
      selected = input.rows,
      deadline = deadlineFor(20_000);
    const result = await applyImportConsumptionDateRows(
      selected,
      signal,
      async (item) => {
        const stored = await load(actor, id, item.ordinal, deadline),
          reviewed = stored.consumptionDateReview;
        if (!reviewed || reviewed.version !== item.version || stored.review?.id !== reviewed.sourceReviewToken) {
          return {
            version: item.version,
            status: 'stale' as const,
            fields: item.fields.map((field) => ({ field, status: 'stale' as const })),
            receipt: null,
          };
        }
        const previous = stored.consumptionDateIntent;
        if (previous && (previous.version !== item.version || previous.fields.join(',') !== item.fields.join(',')))
          throw new LibraryConflictError();
        const nativeRequestKey =
            previous?.nativeRequestKey ?? `anilist:${id}:${item.ordinal}:dates:${item.version}:journal`,
          identity: AniListDateAdmissionIdentity = (previous?.admissionIdentity as
            | AniListDateAdmissionIdentity
            | undefined) ?? {
            provider: 'anilist',
            importId: id,
            ordinal: item.ordinal,
            sourceReviewToken: reviewed.sourceReviewToken,
            dateReviewVersion: reviewed.version,
            sourceFingerprint: reviewed.sourceFingerprint,
            matchFingerprint: reviewed.matchFingerprint,
            subjectId: reviewed.subjectId,
            profileDigest: reviewed.profileDigest,
            occurrence: reviewed.occurrence,
            occurrenceProfileBinding: reviewed.occurrenceProfileBinding,
            clientId: account.clientId,
            requestedBy: account.requestedBy ?? null,
          },
          admission = dateAdmission(actor, identity, deadline),
          intent = await executeImportConsumptionDateIntent({
            review: reviewed,
            fields: item.fields,
            ...(previous ? { existing: previous } : {}),
            nativeRequestKey,
            admissionIdentity: identity,
            admission,
            isCurrent: () => currentConsumptionDates(actor, id, item.ordinal, reviewed, deadline),
            async persist(next) {
              try {
                await save(
                  actor,
                  id,
                  item.ordinal,
                  'consumption-dates-intent',
                  `anilist:${id}:${item.ordinal}:dates:${item.version}:${hash(next)}`,
                  { version: item.version, fields: item.fields, digest: hash(next) },
                  (current) => {
                    if (
                      current.review?.id !== reviewed.sourceReviewToken ||
                      current.consumptionDateReview?.version !== reviewed.version ||
                      hash(current.source) !== reviewed.sourceFingerprint ||
                      (current.consumptionDateIntent?.nativeRequestKey !== undefined &&
                        current.consumptionDateIntent.nativeRequestKey !== next.nativeRequestKey)
                    )
                      throw new LibraryConflictError();
                    return { ...current, started: true, consumptionDateIntent: next };
                  },
                );
                return true;
              } catch (error) {
                if (error instanceof LibraryConflictError) return false;
                throw error;
              }
            },
            patch: (sessionId, patch, requestKey, nativeAdmission) =>
              sessions.patchSessionJournal(actor, sessionId, patch, requestKey, nativeAdmission),
            ...(record ? { record } : {}),
            ...(signal ? { signal } : {}),
            isStaleError: (error) =>
              error instanceof ProgressConflictError ||
              error instanceof LibraryConflictError ||
              error instanceof LibraryNotFoundError ||
              (error instanceof ProblemError &&
                ['conflict', 'not_found', 'unsupported_library_profile'].includes(error.code)),
            rethrowError: (error) => error instanceof GrantDeniedError,
          });
        return (
          intent.outcome ?? {
            version: item.version,
            status: 'unattempted' as const,
            fields: item.fields.map((field) => ({ field, status: 'unattempted' as const })),
            receipt: null,
          }
        );
      },
      (item) => ({
        version: item.version,
        status: 'unattempted',
        fields: item.fields.map((field) => ({ field, status: 'unattempted' })),
        receipt: null,
      }),
    );
    const outcomes = result.outcomes.map((outcome, index) => ({ ordinal: selected[index]!.ordinal, ...outcome }));
    if (Buffer.byteLength(JSON.stringify(outcomes)) > IMPORT_CONSUMPTION_LIMITS.resultBytes)
      throw new AniListInputError();
    return { importId: id, outcomes, complete: result.complete };
  }
  async function cancel(actor: Actor, id: string, key: string, remove = false) {
    const account = requireEntryReviewer(actor),
      route = requireRoute(account.accountId);
    await runner.ownAccount(
      actor,
      { action: 'library_entry:update', kind: 'library.anilist.cancel', requestKey: key, input: { id, remove } },
      async (tx) => {
        const exists = await tx.query(
          'SELECT 1 FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=-1 FOR UPDATE',
          [route, account.accountId, id],
        );
        if (!exists.rowCount) throw new LibraryNotFoundError();
        if (remove)
          await tx.query('DELETE FROM library.list_import_anilist WHERE route=$1 AND account_id=$2 AND import_id=$3', [
            route,
            account.accountId,
            id,
          ]);
        else
          await tx.query(
            "UPDATE library.list_import_anilist SET payload=jsonb_set(payload,'{cancelled}','true') WHERE route=$1 AND account_id=$2 AND import_id=$3 AND ordinal=-1",
            [route, account.accountId, id],
          );
        return {
          value: { cancelled: true },
          events: [
            { type: 'com.rezics.library.anilist.changed.v1', subject: account.accountId, data: { importId: id } },
          ],
        };
      },
    );
    return { cancelled: true };
  }
  const labelAdoption = createAniListLabelAdoption({
    ...deps,
    load,
    snapshot: (actor, body) => snapshot(actor, deadlineFor(5000), body),
    match,
    observe,
  });
  return {
    preview,
    page,
    review,
    reviewMetadata,
    reviewConsumptionDates,
    applyConsumptionDates,
    metadata: metadataView,
    applyMetadata,
    apply,
    cancel,
    ...labelAdoption,
  };
}
