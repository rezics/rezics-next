import { LABEL_SUBJECT_RESERVATIONS } from './label-operation-bounds.ts';
import { memoizedValue } from '../memoized.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool } from 'pg';

import { readAccount, admitGroup } from './access-port.ts';
import { LifecycleDeniedError } from '../access/contract/errors.ts';
import {
  authoritativeTimeValue,
  commandTime,
  mintReadTime,
  noEffect,
  principalCommandIdentity,
  releaseOperationalTime,
  type CommandTransaction,
} from '../command/command.ts';
import { runOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { withConnection } from '../database/pool.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor, AccountActor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { deadlineFor } from '../request/deadline.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkClient } from '../work/client.ts';
import { libraryCommandAuthorization, createLibraryCommandRunner } from './command-support.ts';
import { LibraryNotFoundError } from './collection-command-work.ts';
import { WORK_STEP_DEADLINE_MS } from './work-step-deadline.ts';
import {
  archiveMergeSections,
  ArchiveValidationError,
  decodeLibraryArchive,
  LIBRARY_ARCHIVE_LIMITS,
  type ArchiveCoverage,
  type ArchiveRecord,
} from './library-archive.ts';
import { createEntryCommands } from './entries.ts';
import { LibraryConflictError, SourceObservationCapacityError } from './entry-errors.ts';

import { createEntryPersonalCommands } from './entry-personal.ts';
import {
  parsePersonalNote,
  parsePersonalPriority,
  parsePrivacyValue,
  parseProviderKey,
  parseProviderRecordId,
  parseTimestampValue,
  type PersonalEntryArchiveObservationGuard,
  type PersonalEntryObservation,
  type PrivacyFact,
  type TimestampFact,
} from './entry-personal-model.ts';
import { createPersonalLabelCommands } from './label-commands.ts';
import { createLabelAssignmentCommands, type AssignmentReviewGuard } from './label-assignment-commands.ts';
import { normalizePersonalLabelName } from './label-store.ts';
import { hasEntryState, type LibraryProfilePin } from './profile.ts';
import {
  readLibraryProfileAnchor,
  readLibraryProfileSourceObservation,
  type LibraryProfileAnchor,
} from './profile-source.ts';
import { parseProgressSessionJournalPatch } from './progress-journal.ts';
import { createSessionCommands, ProgressConflictError, ProgressInvalidError } from './sessions.ts';
import {
  historyDifferences,
  historyEvidence,
  readArchivedHistory,
  readCurrentHistory,
  validHistoryTimeline,
  type HistoryEvidence,
  type HistoryPreflightMapping,
} from './personal-migration-preview/history.ts';

export function LIBRARY_ARCHIVE_MERGE_LIMITS() {
  return memoizedValue(
    LIBRARY_ARCHIVE_MERGE_LIMITS,
    () =>
      ({
        ...LIBRARY_ARCHIVE_LIMITS(),
        page: 100,
        reviewItems: 20,
        applyItems: 20,
        selectedJournalFields: 4,
        cleanupItems: 100,
        lifetimeDays: 7,
      }) as const,
  );
}

export type LibraryArchiveMergeDependencies = {
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  workClient: WorkClient | (() => Promise<WorkClient>);
  journalCommands?: Pick<
    ReturnType<typeof createSessionCommands>,
    'readSession' | 'readSessionJournal' | 'patchSessionJournal'
  >;
  clock?: KernelClock;
};

export type ArchiveMergeReviewInput =
  | {
      ordinal: number;
      kind: 'entry';
      subjectId: string;
      action: 'create' | 'update' | 'preserve';
      stateId?: string;
    }
  | {
      ordinal: number;
      kind: 'label';
      target: { mode: 'existing'; labelId: string } | { mode: 'create' };
    }
  | {
      ordinal: number;
      kind: 'assignment';
      subjectId: string;
      action: 'assign' | 'preserve';
    }
  | {
      ordinal: number;
      kind: 'annotation';
      subjectId: string;
      incarnationId: string;
      fields: { note?: ArchiveFieldChoice; priority?: ArchiveFieldChoice };
    }
  | {
      ordinal: number;
      kind: 'journal';
      subjectId: string;
      sessionId: string;
      fields: {
        startDate?: ArchiveFieldChoice;
        finishDate?: ArchiveFieldChoice;
        reflection?: ArchiveFieldChoice;
        assessment?: ArchiveFieldChoice;
      };
    }
  | {
      ordinal: number;
      kind: 'observation';
      subjectId: string;
      provider: string;
      recordId: string;
      action: 'admit';
      fields: {
        privacy: Exclude<ArchiveFieldChoice, 'preserve'>;
        sourceCreated: Exclude<ArchiveFieldChoice, 'preserve'>;
        sourceUpdated: Exclude<ArchiveFieldChoice, 'preserve'>;
      };
    }
  | {
      ordinal: number;
      kind: 'observation';
      subjectId: string;
      provider: string;
      recordId: string;
      action: 'correct';
      revision: number;
      fields: {
        privacy?: ArchiveFieldChoice;
        sourceCreated?: ArchiveFieldChoice;
        sourceUpdated?: ArchiveFieldChoice;
      };
    };

export type ArchiveMergeSelection = { ordinal: number; reviewRevision: number };
export type ArchiveMergePreflightInput = { ordinal: number } | ArchiveMergeReviewInput | HistoryPreflightMapping;

export type ArchiveFieldChoice = 'preserve' | 'set' | 'clear';

type EntryAction = 'library_entry:read' | 'library_entry:update';
type Action = EntryAction | 'progress_session:read';
type ItemStatus =
  | 'unresolved'
  | 'unsupported'
  | 'create'
  | 'already_equal'
  | 'current_conflict'
  | 'mapped'
  | 'preserved'
  | 'applying'
  | 'acknowledged';
type Upload = {
  upload_id: string;
  manifest: Record<string, unknown>;
  coverage: ArchiveCoverage[];
  row_count: number;
  record_bytes: number;
  created_at: string;
  expires_at: string;
  cancelled_at: string | null;
};
type Item = {
  ordinal: number;
  section: string;
  source_subject_id: string | null;
  source_label_id: string | null;
  record_json: string;
  status: ItemStatus;
  review: Record<string, unknown> | null;
  review_revision: number;
  native_command_kind: string | null;
  native_request_key: string | null;
  native_operands: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
};
type Effect = {
  kind: 'entry' | 'label' | 'assignment' | 'annotation' | 'journal' | 'observation';
  key: string;
  operands: Record<string, unknown>;
};

const missing = () => new ProblemError('not_found');
const conflict = () => new ProblemError('conflict');
const isRoutedId = (value: unknown): value is string => typeof value === 'string' && routeOf(value) !== null;
const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

function account(actor: Actor, action: Action): AccountActor {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (routeOf(actor.accountId) === null || !actor.scopes.includes(action)) throw new ProblemError('forbidden');
  return actor;
}

function uploadState(upload: Upload, now: number) {
  if (now >= Date.parse(upload.expires_at)) return 'expired' as const;
  return upload.cancelled_at === null ? ('ready' as const) : ('cancelled' as const);
}

function uploadView(upload: Upload, now: number) {
  return {
    uploadId: upload.upload_id,
    createdAt: upload.created_at,
    expiresAt: upload.expires_at,
    state: uploadState(upload, now),
    rows: upload.row_count,
    recordBytes: upload.record_bytes,
    coverage: upload.coverage,
  };
}

function decodeRecord(item: Item): ArchiveRecord {
  return JSON.parse(item.record_json) as ArchiveRecord;
}

function commandKey(uploadId: string, ordinal: number, revision: number) {
  return `archive-merge-${uploadId.replaceAll('-', '')}-${ordinal}-${revision}`;
}

function sameIdentity(left: string | null, right: unknown): left is string {
  return left !== null && left === right;
}

function isPersonalRecovery(section: string) {
  return section === 'annotations' || section === 'journals' || section === 'provenance';
}

function personalOutcome(section: string, status: string, result: Record<string, unknown> | null) {
  if (!isPersonalRecovery(section)) return status;
  if (typeof result?.outcome === 'string') return result.outcome;
  if (status === 'mapped' || status === 'applying') return status;
  if (status === 'already_equal' || status === 'preserved') return 'unchanged';
  if (status === 'unsupported') return 'unsupported';
  if (status === 'unresolved' || status === 'current_conflict') return 'stale';
  return 'failed';
}

function archivedComponent(component: LibraryProfileAnchor['component']) {
  return { partition: component.partition, epoch: component.epoch, position: component.position.toString() };
}

function sameJson(left: unknown, right: unknown) {
  return canonicalize(left) === canonicalize(right);
}

type PreflightClassification = 'unbound' | 'unsupported' | 'conflict' | 'exact_match' | 'new';
type PreflightComparison = {
  classification: PreflightClassification;
  reasons: string[];
  history?: {
    source: HistoryEvidence;
    current?: Omit<HistoryEvidence, 'editionId'> & { editionId?: string | null };
  };
};

function comparison(classification: PreflightClassification, ...reasons: string[]): PreflightComparison {
  return { classification, reasons };
}

function compareReviewedRecord(
  evidence: ArchiveRecord,
  decision: ArchiveMergeReviewInput,
  status: ItemStatus,
  review: Record<string, unknown>,
): PreflightComparison {
  const reason = typeof review.reason === 'string' ? review.reason : null;
  if (status === 'unsupported') return comparison('unsupported', reason ?? 'unsupported-value');
  if (status === 'unresolved') return comparison('unbound', reason ?? 'target-unavailable');
  if ('subjectId' in decision && review.targetSubjectId && review.targetSubjectId !== decision.subjectId)
    return comparison('conflict', 'target-not-canonical');
  if (status === 'create') return comparison('new');
  const current = object(review.current);
  if (status === 'current_conflict' && reason !== 'observation-already-exists')
    return comparison('conflict', reason ?? `${decision.kind}-changed`);

  let differences: string[];
  switch (decision.kind) {
    case 'entry':
      differences = evidence.state === current?.state ? [] : ['entry-state'];
      break;
    case 'label':
      differences = evidence.normalized_name === review.name ? [] : ['label-name'];
      break;
    case 'assignment':
      differences = status === 'already_equal' ? [] : ['assignment-membership'];
      break;
    case 'annotation': {
      const fields = ['note', 'priority'] as const;
      for (const field of fields) {
        if (!Object.hasOwn(evidence, field) || evidence[field] === null) continue;
        try {
          if (field === 'note') parsePersonalNote(evidence[field]);
          else parsePersonalPriority(evidence[field]);
        } catch {
          return comparison('unsupported', field);
        }
      }
      differences = fields.filter(
        (field) => Object.hasOwn(evidence, field) && !sameJson(evidence[field], current?.[field]),
      );
      break;
    }
    case 'journal': {
      const source = object(evidence.journal);
      if (!source || !supportedArchiveAssessment(source.assessment)) return comparison('unsupported', 'assessment');
      const fields = ['startDate', 'finishDate', 'reflection'] as const;
      const values: Record<string, unknown> = { revision: 0 };
      for (const field of fields) if (Object.hasOwn(source, field)) values[field] = source[field];
      const validated = parseProgressSessionJournalPatch(values);
      if (!validated.ok) return comparison('unsupported', validated.field);
      const currentAssessment = object(current?.assessment);
      differences = fields.filter((field) => Object.hasOwn(source, field) && !sameJson(source[field], current?.[field]));
      if (
        source.assessment.meaningRevision !== currentAssessment?.meaningRevision ||
        source.assessment.units !== currentAssessment?.units
      )
        differences.push('assessment');
      break;
    }
    case 'observation': {
      const parsed = parseArchiveObservation(evidence.observation);
      if (!('value' in parsed)) return comparison('unsupported', parsed.reason ?? 'unsupported-source-observation');
      if (current?.status === 'absent') return comparison('new');
      const { value } = parsed;
      differences = observationFieldNames.filter((field) => !sameJson(value[field], current?.[field]));
      break;
    }
  }
  return differences.length ? comparison('conflict', ...differences) : comparison('exact_match');
}

const observationFieldNames = ['privacy', 'sourceCreated', 'sourceUpdated'] as const;
type ObservationField = (typeof observationFieldNames)[number];
type ParsedArchiveObservation = {
  provider: string;
  recordId: string;
  privacy: PrivacyFact;
  sourceCreated: TimestampFact;
  sourceUpdated: TimestampFact;
};

function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).length === keys.length && Object.keys(value).every((key) => keys.includes(key));
}

function parseArchivePrivacy(value: unknown): { value?: PrivacyFact; reason?: string } {
  const record = object(value);
  if (!record) return { reason: 'unsupported-privacy-value' };
  if (record.status === 'cleared' && exactKeys(record, ['status'])) return { value: { status: 'cleared' } };
  try {
    return { value: parsePrivacyValue(record) };
  } catch {
    return { reason: 'unsupported-privacy-value' };
  }
}

function parseArchiveTimestamp(value: unknown): { value?: TimestampFact; reason?: string } {
  const record = object(value);
  if (!record) return { reason: 'unsupported-timestamp-value' };
  if (record.status === 'cleared' && exactKeys(record, ['status'])) return { value: { status: 'cleared' } };
  try {
    if (record.status === 'known') {
      if (!exactKeys(record, ['status', 'value', 'precision', 'zone']))
        return { reason: 'unsupported-timestamp-value' };
      const parsed = parseTimestampValue({ status: 'known', value: record.value });
      if (parsed.status !== 'known') return { reason: 'unsupported-timestamp-value' };
      if (record.precision !== parsed.precision) return { reason: 'declared-timestamp-precision-mismatch' };
      if (record.zone !== parsed.zone) return { reason: 'declared-timestamp-zone-mismatch' };
      return { value: parsed };
    }
    return { value: parseTimestampValue(record) };
  } catch {
    return { reason: 'unsupported-timestamp-value' };
  }
}

function parseArchiveObservation(
  value: unknown,
): { value: ParsedArchiveObservation } | { reason: string; field?: string } {
  const record = object(value);
  if (
    !record ||
    !exactKeys(record, [
      'provider',
      'recordId',
      'revision',
      'privacy',
      'sourceCreated',
      'sourceUpdated',
      'recordedAt',
    ]) ||
    !Number.isSafeInteger(record.revision) ||
    (record.revision as number) < 1 ||
    typeof record.recordedAt !== 'string'
  )
    return { reason: 'invalid-source-observation' };
  let provider: string;
  let recordId: string;
  try {
    provider = parseProviderKey(record.provider);
  } catch {
    return { reason: 'unsupported-provider', field: 'provider' };
  }
  try {
    recordId = parseProviderRecordId(record.recordId);
  } catch {
    return { reason: 'unsupported-record-address', field: 'recordId' };
  }
  const privacy = parseArchivePrivacy(record.privacy);
  if (!privacy.value) return { reason: privacy.reason ?? 'unsupported-privacy-value', field: 'privacy' };
  const sourceCreated = parseArchiveTimestamp(record.sourceCreated);
  if (!sourceCreated.value)
    return { reason: sourceCreated.reason ?? 'unsupported-timestamp-value', field: 'sourceCreated' };
  const sourceUpdated = parseArchiveTimestamp(record.sourceUpdated);
  if (!sourceUpdated.value)
    return { reason: sourceUpdated.reason ?? 'unsupported-timestamp-value', field: 'sourceUpdated' };
  return {
    value: {
      provider,
      recordId,
      privacy: privacy.value,
      sourceCreated: sourceCreated.value,
      sourceUpdated: sourceUpdated.value,
    },
  };
}

function observationChoices(value: unknown, action: 'admit' | 'correct') {
  const choices = selectedFields(value, observationFieldNames);
  if (action === 'admit') {
    if (!exactKeys(choices, observationFieldNames) || Object.values(choices).some((choice) => choice === 'preserve'))
      throw new ProblemError('invalid_request');
  }
  return choices as Partial<Record<ObservationField, ArchiveFieldChoice>>;
}

function canonicalArchiveValue(value: PrivacyFact | TimestampFact) {
  return value;
}

function observationChange(value: PrivacyFact | TimestampFact, choice: ArchiveFieldChoice | undefined) {
  if (choice === undefined || choice === 'preserve') return { op: 'unchanged' };
  if (choice === 'clear') return { op: 'clear' };
  if (value.status === 'cleared') throw new ProblemError('invalid_request');
  return { op: 'set', value: canonicalArchiveValue(value) };
}

function admittedObservationValue(value: PrivacyFact | TimestampFact, choice: ArchiveFieldChoice) {
  if (choice === 'clear') {
    if (value.status !== 'cleared') throw new ProblemError('invalid_request');
    return { status: 'cleared' };
  }
  if (value.status === 'cleared') throw new ProblemError('invalid_request');
  return canonicalArchiveValue(value);
}

function nativeObservationInput(value: unknown, timestamp: boolean, correction: boolean) {
  const field = object(value);
  const publicValue = (candidate: unknown) => {
    const record = object(candidate);
    if (timestamp && record?.status === 'known') return { status: 'known', value: record.value };
    if (record?.status === 'cleared') return { op: 'clear' };
    return candidate;
  };
  if (correction) {
    if (!field || !['unchanged', 'clear', 'set'].includes(String(field.op)))
      throw new Error('Archive observation field binding is invalid');
    if (field.op === 'set') return { op: 'set', value: publicValue(field.value) };
    return { op: field.op };
  }
  return publicValue(value);
}

function sourceFingerprint(item: Item) {
  return createHash('sha256').update(item.record_json).digest('hex');
}

function selectedFields(value: unknown, allowed: readonly string[]): Record<string, ArchiveFieldChoice> {
  const fields = object(value);
  const fieldLimit = allowed.includes('assessment')
    ? LIBRARY_ARCHIVE_MERGE_LIMITS().selectedJournalFields
    : allowed.length;
  if (
    !fields ||
    Object.keys(fields).length < 1 ||
    Object.keys(fields).length > fieldLimit ||
    Object.keys(fields).some((key) => !allowed.includes(key))
  )
    throw new ProblemError('invalid_request');
  const result: Record<string, ArchiveFieldChoice> = {};
  for (const [key, choice] of Object.entries(fields)) {
    if (choice !== 'preserve' && choice !== 'set' && choice !== 'clear') throw new ProblemError('invalid_request');
    result[key] = choice;
  }
  return result;
}

function supportedArchiveAssessment(value: unknown): value is { meaningRevision: 1; units: number | null } {
  const assessment = object(value);
  return Boolean(
    assessment &&
    Object.keys(assessment).length === 2 &&
    assessment.meaningRevision === 1 &&
    (assessment.units === null ||
      (Number.isSafeInteger(assessment.units) &&
        (assessment.units as number) >= 0 &&
        (assessment.units as number) <= 20)),
  );
}

function nativeChange(choice: ArchiveFieldChoice, value: unknown) {
  if (choice === 'preserve') return { op: 'unchanged' };
  if (choice === 'clear') return { op: 'clear' };
  return { op: 'set', value };
}

function unchangedPersonalResult(item: Item): Record<string, unknown> {
  const review = item.review ?? {};
  const choices = object(review.fields) ?? {};
  if (item.section === 'provenance')
    return {
      outcome: 'unchanged',
      visibility: 'private',
      fields: Object.fromEntries(
        observationFieldNames
          .filter((field) => choices[field] !== undefined)
          .map((field) => [field, choices[field] === 'preserve' ? 'preserved' : 'unchanged']),
      ),
    };
  if (item.section === 'annotations')
    return {
      outcome: 'unchanged',
      visibility: 'private',
      fields: {
        note: choices.note === undefined || choices.note === 'preserve' ? 'preserved' : 'unchanged',
        priority: choices.priority === undefined || choices.priority === 'preserve' ? 'preserved' : 'unchanged',
      },
    };
  const fields = Object.fromEntries(
    ['startDate', 'finishDate', 'reflection']
      .filter((field) => choices[field] !== undefined)
      .map((field) => [field, choices[field] === 'preserve' ? 'preserved' : 'unchanged']),
  );
  return { outcome: 'unchanged', fields };
}

function reviewedPersonalRefusal(item: Item): Record<string, unknown> {
  const review = item.review ?? {};
  return {
    outcome: personalOutcome(item.section, item.status, null),
    ...(item.section === 'provenance' ? { visibility: 'private' } : {}),
    ...(typeof review.reason === 'string' ? { reason: review.reason } : {}),
    ...(typeof review.field === 'string' ? { field: review.field } : {}),
  };
}

/** Private bounded archive retention. Effects are delegated to the installed Library command owners. */
export function createLibraryArchiveMerge(deps: LibraryArchiveMergeDependencies) {
  const clock = deps.clock ?? systemClock;
  const runner = createLibraryCommandRunner({ ...deps, clock });
  const entries = () => createEntryCommands({ pool: deps.pool, access: deps.access, tokens: deps.tokens, clock });
  const personal = () => createEntryPersonalCommands({ pool: deps.pool, access: deps.access, clock });
  const sessionCommands = () =>
    deps.journalCommands ?? createSessionCommands({ pool: deps.pool, access: deps.access, tokens: deps.tokens, clock });
  const labels = () => createPersonalLabelCommands({ pool: deps.pool, tokens: deps.tokens, clock });
  const assignments = () =>
    createLabelAssignmentCommands({ pool: deps.pool, access: deps.access, tokens: deps.tokens, clock });

  async function operation<T>(
    actor: Actor,
    action: Action,
    signal: AbortSignal | undefined,
    body: (tx: OperationalTransaction, route: number, accountId: string, now: number) => Promise<T>,
  ) {
    const owner = account(actor, action);
    const route = routeOf(owner.accountId)!;
    const deadline = deadlineFor(5000);
    await admitGroup({
      pool: deps.pool,
      access: () => deps.access,
      actor,
      group: action === 'progress_session:read' ? 'reading_progress' : 'personal_library',
      clientAction: action,
      deadline,
      clock,
    });
    const authorization = await libraryCommandAuthorization(
      deps.access,
      owner,
      action,
      { route, id: owner.accountId },
      { pool: deps.pool, deadline },
      () => new ProblemError('forbidden'),
    );
    try {
      return await runOperationalTransaction(
        deps.pool,
        {
          mode: 'request',
          ...principalCommandIdentity(owner),
          partition: partitionOf(route),
          kind: 'library.archive-merge',
          accounts: [owner.accountId],
          workClient: typeof deps.workClient === 'function' ? await deps.workClient() : deps.workClient,
          authorization,
          clock,
          deadline,
        },
        async (tx) => {
          signal?.throwIfAborted();
          const current = await readAccount(tx, route, owner.accountId);
          if (
            !current ||
            current.kind !== 'actor' ||
            current.state !== 'active' ||
            current.fenced ||
            !Number.isSafeInteger(owner.authnEpoch) ||
            owner.authnEpoch < 1 ||
            current.minimumAuthnEpoch > BigInt(owner.authnEpoch)
          )
            throw new ProblemError('forbidden');
          const time = commandTime(tx);
          if (!time) throw new ProblemError('dependency_unavailable');
          const result = await body(tx, route, owner.accountId, Date.parse(authoritativeTimeValue(time)));
          signal?.throwIfAborted();
          return result;
        },
      );
    } catch (error) {
      if (error instanceof LifecycleDeniedError) throw new ProblemError('forbidden');
      throw error;
    }
  }

  async function readUpload(
    tx: Pick<OperationalTransaction, 'query'>,
    route: number,
    accountId: string,
    id: string,
    lock = false,
  ): Promise<Upload> {
    if (routeOf(id) !== route) throw missing();
    const result = await tx.query<Upload>(
      `SELECT upload_id::text,manifest,coverage,row_count,record_bytes,created_at::text,expires_at::text,
        cancelled_at::text FROM library.library_archive_merge_upload
      WHERE route=$1 AND account_id=$2 AND upload_id=$3 ${lock ? 'FOR UPDATE' : ''}`,
      [route, accountId, id],
    );
    if (!result.rows[0]) throw missing();
    return result.rows[0];
  }

  function requireLive(upload: Upload, now: number) {
    if (uploadState(upload, now) === 'expired') throw missing();
  }

  async function readItem(
    tx: Pick<OperationalTransaction, 'query'>,
    route: number,
    accountId: string,
    uploadId: string,
    ordinal: number,
    lock = false,
  ): Promise<Item> {
    const result = await tx.query<Item>(
      `SELECT ordinal,section,source_subject_id::text,source_label_id::text,record_json,status,review,
        review_revision,native_command_kind,native_request_key,native_operands,result
      FROM library.library_archive_merge_item
      WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4 ${lock ? 'FOR UPDATE' : ''}`,
      [route, accountId, uploadId, ordinal],
    );
    if (!result.rows[0]) throw missing();
    return result.rows[0];
  }

  async function upload(actor: Actor, bytes: Uint8Array, requestKey: string, signal?: AbortSignal) {
    // Current account and exposure admission precede archive parsing and retention.
    await operation(actor, 'library_entry:update', signal, async () => undefined);
    let parsed;
    try {
      parsed = decodeLibraryArchive(bytes);
    } catch (error) {
      if (error instanceof ArchiveValidationError) throw new ProblemError('invalid_request');
      throw error;
    }
    const owner = account(actor, 'library_entry:update');
    const route = routeOf(owner.accountId)!;
    signal?.throwIfAborted();
    const result = await runner.ownAccount(
      actor,
      {
        action: 'library_entry:update',
        kind: 'library.archive-merge.upload',
        requestKey,
        input: { digest: createHash('sha256').update(bytes).digest('hex') },
      },
      async (tx, command) => {
        signal?.throwIfAborted();
        const uploadId = newId(route);
        const now = Date.parse(authoritativeTimeValue(command.time));
        const expiresAt = new Date(now + LIBRARY_ARCHIVE_MERGE_LIMITS().lifetimeDays * 86_400_000).toISOString();
        const inserted = await tx.query(
          `INSERT INTO library.library_archive_merge_upload
            (route,account_id,upload_id,manifest,coverage,row_count,record_bytes,created_at,expires_at)
          VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8::timestamptz,$9::timestamptz)
          ON CONFLICT (route,account_id) DO NOTHING RETURNING upload_id`,
          [
            route,
            owner.accountId,
            uploadId,
            JSON.stringify(parsed.manifest),
            JSON.stringify(parsed.coverage),
            parsed.records.length,
            parsed.manifest.recordBytes,
            new Date(now).toISOString(),
            expiresAt,
          ],
        );
        if (!inserted.rowCount) throw conflict();
        const records = parsed.records.map((record, ordinal) => ({
          ordinal,
          section: record.section,
          source_subject_id:
            typeof record.subject_id === 'string'
              ? record.subject_id
              : typeof record.subjectId === 'string'
                ? record.subjectId
                : null,
          source_label_id:
            record.section === 'labels'
              ? typeof record.label_id === 'string'
                ? record.label_id
                : null
              : record.section === 'assignments' && typeof record.label_id === 'string'
                ? record.label_id
                : null,
          evidence: JSON.stringify(record),
        }));
        await tx.query(
          `INSERT INTO library.library_archive_merge_item
            (route,account_id,upload_id,ordinal,section,source_subject_id,source_label_id,record_json,status)
          SELECT $1,$2,$3,r.ordinal,r.section,r.source_subject_id,r.source_label_id,r.evidence,
            CASE WHEN r.section IN ('entries','labels','assignments','annotations','journals','provenance') THEN 'unresolved' ELSE 'unsupported' END
          FROM jsonb_to_recordset($4::jsonb) AS r(
            ordinal integer,section text,source_subject_id uuid,source_label_id uuid,evidence text)`,
          [route, owner.accountId, uploadId, JSON.stringify(records)],
        );
        signal?.throwIfAborted();
        // The receipt stores only the upload identity; archive values remain in the bounded private child table.
        return noEffect({ uploadId, expiresAt, rows: parsed.records.length });
      },
    );
    const value = await operation(actor, 'library_entry:update', signal, async (tx, r, accountId, now) =>
      uploadView(await readUpload(tx, r, accountId, result.value.uploadId), now),
    );
    return { ...result, value };
  }

  async function get(actor: Actor, id: string, signal?: AbortSignal) {
    return operation(actor, 'library_entry:read', signal, async (tx, route, accountId, now) =>
      uploadView(await readUpload(tx, route, accountId, id), now),
    );
  }

  async function page(actor: Actor, id: string, after = -1, limit = 50, signal?: AbortSignal) {
    if (!Number.isInteger(after) || after < -1 || after >= LIBRARY_ARCHIVE_MERGE_LIMITS().records)
      throw new ProblemError('invalid_request');
    if (!Number.isInteger(limit) || limit < 1 || limit > LIBRARY_ARCHIVE_MERGE_LIMITS().page)
      throw new ProblemError('invalid_request');
    return operation(actor, 'library_entry:read', signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id);
      requireLive(upload, now);
      const rows = await tx.query<Item>(
        `SELECT ordinal,section,source_subject_id::text,source_label_id::text,record_json,status,review,
          review_revision,native_command_kind,native_request_key,native_operands,result
        FROM library.library_archive_merge_item
        WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal>$4
        ORDER BY ordinal LIMIT $5`,
        [route, accountId, id, after, limit + 1],
      );
      const hasMore = rows.rows.length > limit;
      const visible = rows.rows.slice(0, limit);
      return {
        uploadId: id,
        state: uploadState(upload, now),
        coverage: upload.coverage,
        records: visible.map((item) => ({
          ordinal: item.ordinal,
          section: item.section,
          evidence: decodeRecord(item),
          status: item.status,
          review: item.review,
          reviewRevision: item.review_revision,
        })),
        next: hasMore ? visible.at(-1)!.ordinal : null,
      };
    });
  }

  async function results(actor: Actor, id: string, after = -1, limit = 50, signal?: AbortSignal) {
    if (!Number.isInteger(after) || after < -1 || after >= LIBRARY_ARCHIVE_MERGE_LIMITS().records)
      throw new ProblemError('invalid_request');
    if (!Number.isInteger(limit) || limit < 1 || limit > LIBRARY_ARCHIVE_MERGE_LIMITS().page)
      throw new ProblemError('invalid_request');
    return operation(actor, 'library_entry:read', signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id);
      requireLive(upload, now);
      const rows = await tx.query<Item>(
        `SELECT ordinal,section,source_subject_id::text,source_label_id::text,record_json,status,review,
          review_revision,native_command_kind,native_request_key,native_operands,result
        FROM library.library_archive_merge_item
        WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal>$4
        ORDER BY ordinal LIMIT $5`,
        [route, accountId, id, after, limit + 1],
      );
      const hasMore = rows.rows.length > limit;
      const visible = rows.rows.slice(0, limit);
      return {
        uploadId: id,
        state: uploadState(upload, now),
        results: visible.map((item) => ({
          ordinal: item.ordinal,
          section: item.section,
          status: personalOutcome(item.section, item.status, item.result),
          result: item.result,
        })),
        next: hasMore ? visible.at(-1)!.ordinal : null,
      };
    });
  }

  async function mapAssignmentLabel(
    actor: Actor,
    id: string,
    sourceLabelId: string | null,
    signal?: AbortSignal,
    action: EntryAction = 'library_entry:update',
  ) {
    if (!sourceLabelId) return null;
    return operation(actor, action, signal, async (tx, route, accountId) => {
      const result = await tx.query<{
        status: ItemStatus;
        review: Record<string, unknown> | null;
        result: Record<string, unknown> | null;
      }>(
        `SELECT status,review,result FROM library.library_archive_merge_item
        WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND section='labels' AND source_label_id=$4`,
        [route, accountId, id, sourceLabelId],
      );
      return result.rows[0] ?? null;
    });
  }

  async function identityTime<T>(body: (at: Awaited<ReturnType<typeof mintReadTime>>) => Promise<T>): Promise<T> {
    const time = await withConnection(deps.pool, (client) => mintReadTime(client, clock));
    try {
      return await body(time);
    } finally {
      releaseOperationalTime(time);
    }
  }

  async function reviewOne(
    actor: Actor,
    id: string,
    item: Item,
    decision: ArchiveMergeReviewInput,
    signal?: AbortSignal,
    action: EntryAction = 'library_entry:update',
  ): Promise<{ status: ItemStatus; review: Record<string, unknown> }> {
    const evidence = decodeRecord(item) as Record<string, unknown>;
    if (
      decision.kind !== item.section.slice(0, -1) &&
      !(decision.kind === 'entry' && item.section === 'entries') &&
      !(decision.kind === 'observation' && item.section === 'provenance')
    )
      throw new ProblemError('invalid_request');

    if (decision.kind === 'observation') {
      if (item.section !== 'provenance' || !sameIdentity(item.source_subject_id, evidence.subjectId))
        throw new ProblemError('invalid_request');
      if (!isRoutedId(decision.subjectId)) throw new ProblemError('invalid_request');
      const parsed = parseArchiveObservation(evidence.observation);
      if (!('value' in parsed))
        return {
          status: 'unsupported',
          review: {
            sourceFingerprint: sourceFingerprint(item),
            requestedSubjectId: decision.subjectId,
            sourceSubjectId: item.source_subject_id,
            visibility: 'private',
            reason: parsed.reason,
            ...(parsed.field ? { field: parsed.field } : {}),
          },
        };
      if (decision.provider !== parsed.value.provider || decision.recordId !== parsed.value.recordId)
        throw new ProblemError('invalid_request');
      const choices = observationChoices(decision.fields, decision.action);
      if (decision.action === 'admit') {
        for (const field of observationFieldNames) {
          if ((parsed.value[field].status === 'cleared') !== (choices[field] === 'clear'))
            throw new ProblemError('invalid_request');
        }
      } else if (
        observationFieldNames.some((field) => choices[field] === 'set' && parsed.value[field].status === 'cleared')
      ) {
        throw new ProblemError('invalid_request');
      }

      return identityTime(async (at) => {
        const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
        const observation = await readLibraryProfileSourceObservation(
          { pool: deps.pool, access: deps.access, actor, at, deadline },
          decision.subjectId,
        );
        const base = {
          sourceFingerprint: sourceFingerprint(item),
          sourceSubjectId: item.source_subject_id,
          requestedSubjectId: decision.subjectId,
          targetSubjectId: observation?.source.subjectId ?? decision.subjectId,
          provider: parsed.value.provider,
          recordId: parsed.value.recordId,
          action: decision.action,
          ...(decision.action === 'correct' ? { revision: decision.revision } : {}),
          fields: choices,
          visibility: 'private',
        };
        if (!observation) return { status: 'unresolved', review: { ...base, reason: 'target-unavailable' } };
        const { source, anchor } = observation;
        if (source.kind !== 'supported')
          return { status: 'unsupported', review: { ...base, reason: 'current-profile-unsupported' } };
        if (source.subjectId !== decision.subjectId)
          return { status: 'current_conflict', review: { ...base, reason: 'target-not-canonical' } };

        let current: PersonalEntryObservation | null;
        try {
          current = await personal().readSourceObservation(
            actor,
            source.subjectId,
            parsed.value.provider,
            parsed.value.recordId,
          );
        } catch (error) {
          if (error instanceof LibraryNotFoundError)
            return { status: 'unresolved', review: { ...base, reason: 'target-unavailable' } };
          throw error;
        }
        const currentBinding = current
          ? {
              status: 'present',
              revision: current.revision,
              privacy: current.privacy,
              sourceCreated: current.sourceCreated,
              sourceUpdated: current.sourceUpdated,
            }
          : { status: 'absent' };
        if (decision.action === 'admit' && current)
          return {
            status: 'current_conflict',
            review: { ...base, current: currentBinding, reason: 'observation-already-exists' },
          };
        if (decision.action === 'correct' && !current)
          return {
            status: 'unresolved',
            review: { ...base, current: currentBinding, reason: 'observation-unavailable' },
          };
        if (decision.action === 'correct' && current!.revision !== decision.revision)
          return {
            status: 'current_conflict',
            review: { ...base, current: currentBinding, reason: 'observation-revision-changed' },
          };

        const changes =
          decision.action === 'admit' ||
          observationFieldNames.some((field) => {
            const choice = choices[field];
            if (choice === undefined || choice === 'preserve') return false;
            const next = choice === 'clear' ? { status: 'cleared' } : parsed.value[field];
            return !sameJson(current?.[field], next);
          });
        return {
          status: changes ? 'mapped' : 'already_equal',
          review: {
            ...base,
            profile: {
              subjectId: source.subjectId,
              identityEpoch: anchor.identityEpoch.toString(),
              acceptingType: anchor.acceptingType,
              requestedSubjectId: anchor.requestedSubjectId,
              component: archivedComponent(anchor.component),
              pin: source.pin,
            },
            current: currentBinding,
          },
        };
      });
    }

    if (decision.kind === 'entry') {
      if (!sameIdentity(item.source_subject_id, evidence.subject_id)) throw new ProblemError('invalid_request');
      if (decision.action === 'preserve')
        return identityTime(async (at) => {
          const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
          const anchor = await readLibraryProfileAnchor(
            { pool: deps.pool, access: deps.access, actor, at, deadline },
            decision.subjectId,
          );
          if (!anchor)
            return { status: 'unresolved', review: { requestedSubjectId: decision.subjectId, action: 'preserve' } };
          let current: Awaited<ReturnType<ReturnType<typeof createEntryCommands>['readEntry']>>;
          try {
            current = await entries().readEntry(actor, anchor.subjectId);
          } catch (error) {
            if (error instanceof LibraryNotFoundError)
              return {
                status: 'unresolved',
                review: {
                  requestedSubjectId: decision.subjectId,
                  targetSubjectId: anchor.subjectId,
                  action: 'preserve',
                },
              };
            throw error;
          }
          return {
            status: 'preserved',
            review: {
              requestedSubjectId: decision.subjectId,
              targetSubjectId: anchor.subjectId,
              action: 'preserve',
              profile: { subjectId: anchor.subjectId, identityEpoch: anchor.identityEpoch.toString() },
              current: { state: current.state, revision: current.revision, incarnationId: current.incarnationId },
            },
          };
        });
      const targetStateId = decision.stateId;
      if (typeof targetStateId !== 'string') throw new ProblemError('invalid_request');
      return identityTime(async (at) => {
        const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
        const observation = await readLibraryProfileSourceObservation(
          { pool: deps.pool, access: deps.access, actor, at, deadline },
          decision.subjectId,
        );
        if (!observation) {
          return {
            status: 'unresolved',
            review: { requestedSubjectId: decision.subjectId, targetStateId, action: decision.action },
          };
        }
        const { source, anchor } = observation;
        const base = {
          requestedSubjectId: decision.subjectId,
          targetSubjectId: source.subjectId,
          targetStateId,
          action: decision.action,
        };
        if (source.kind !== 'supported' || !hasEntryState(source.profile, targetStateId))
          return { status: 'unsupported', review: base };
        let current: Awaited<ReturnType<ReturnType<typeof createEntryCommands>['readEntry']>> | null = null;
        try {
          current = await entries().readEntry(actor, source.subjectId);
        } catch (error) {
          if (!(error instanceof LibraryNotFoundError)) throw error;
        }
        const currentBinding = current
          ? {
              state: current.state,
              revision: current.revision,
              incarnationId: current.incarnationId,
            }
          : null;
        const status: ItemStatus =
          current === null
            ? decision.action === 'create'
              ? 'create'
              : 'current_conflict'
            : current.state === targetStateId
              ? 'already_equal'
              : 'current_conflict';
        return {
          status,
          review: {
            ...base,
            profile: { subjectId: source.subjectId, identityEpoch: anchor.identityEpoch.toString(), pin: source.pin },
            current: currentBinding,
          },
        };
      });
    }

    if (decision.kind === 'label') {
      if (item.section !== 'labels') throw new ProblemError('invalid_request');
      if (decision.target.mode === 'create') {
        try {
          const name = normalizePersonalLabelName(evidence.normalized_name);
          return { status: 'create', review: { mode: 'create', name } };
        } catch {
          return { status: 'unsupported', review: { mode: 'create' } };
        }
      }
      if (!isRoutedId(decision.target.labelId)) throw new ProblemError('invalid_request');
      try {
        const label = await labels().readLabel(actor, decision.target.labelId);
        return {
          status: 'mapped',
          review: {
            mode: 'existing',
            labelId: label.id,
            revision: label.revision,
            name: label.name,
          },
        };
      } catch (error) {
        if (error instanceof LibraryNotFoundError) {
          return { status: 'unresolved', review: { mode: 'existing', labelId: decision.target.labelId } };
        }
        throw error;
      }
    }

    if (decision.kind === 'annotation') {
      if (item.section !== 'annotations' || !sameIdentity(item.source_subject_id, evidence.subjectId))
        throw new ProblemError('invalid_request');
      if (!isRoutedId(decision.subjectId) || !isRoutedId(decision.incarnationId))
        throw new ProblemError('invalid_request');
      const choices = selectedFields(decision.fields, ['note', 'priority']);
      return identityTime(async (at) => {
        const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
        const observation = await readLibraryProfileSourceObservation(
          { pool: deps.pool, access: deps.access, actor, at, deadline },
          decision.subjectId,
        );
        if (!observation)
          return {
            status: 'unresolved',
            review: {
              requestedSubjectId: decision.subjectId,
              incarnationId: decision.incarnationId,
              fields: choices,
              reason: 'target-unavailable',
            },
          };
        const { source, anchor } = observation;
        const base = {
          requestedSubjectId: decision.subjectId,
          targetSubjectId: source.subjectId,
          requestedIncarnationId: decision.incarnationId,
          fields: choices,
          visibility: 'private',
        };
        if (source.kind !== 'supported')
          return { status: 'unsupported', review: { ...base, reason: 'current-profile-unsupported' } };
        if (source.subjectId !== decision.subjectId)
          return { status: 'current_conflict', review: { ...base, reason: 'target-not-canonical' } };

        let currentEntry: Awaited<ReturnType<ReturnType<typeof createEntryCommands>['readEntry']>>;
        try {
          currentEntry = await entries().readEntry(actor, source.subjectId);
        } catch (error) {
          if (error instanceof LibraryNotFoundError)
            return { status: 'unresolved', review: { ...base, reason: 'entry-unavailable' } };
          throw error;
        }
        const currentBinding = {
          incarnationId: currentEntry.incarnationId,
          entryRevision: currentEntry.revision,
        };
        if (!currentEntry.incarnationId || currentEntry.incarnationId !== decision.incarnationId)
          return {
            status: 'current_conflict',
            review: { ...base, current: currentBinding, reason: 'entry-incarnation-changed' },
          };

        const current = await personal().readPersonalEntry(actor, source.subjectId);
        const currentAnnotation = {
          annotationRevision: current.annotationRevision,
          note: current.note,
          priority: current.priority,
        };
        const values = decodeRecord(item);
        let unsupportedField: string | null = null;
        for (const field of ['note', 'priority'] as const) {
          if (choices[field] !== 'set') continue;
          try {
            if (!Object.hasOwn(values, field) || values[field] === null) throw new TypeError('missing value');
            if (field === 'note') parsePersonalNote(values[field]);
            else parsePersonalPriority(values[field]);
          } catch {
            unsupportedField = field;
            break;
          }
        }
        if (unsupportedField)
          return {
            status: 'unsupported',
            review: {
              ...base,
              current: { ...currentBinding, ...currentAnnotation, visibility: 'private' },
              reason: 'unsupported-field-value',
              field: unsupportedField,
            },
          };

        const changes = ['note', 'priority'].some((field) => {
          const choice = choices[field];
          if (choice === undefined || choice === 'preserve') return false;
          const value = choice === 'clear' ? null : values[field];
          return currentAnnotation[field as 'note' | 'priority'] !== value;
        });
        return {
          status: changes ? 'mapped' : 'already_equal',
          review: {
            ...base,
            profile: {
              subjectId: source.subjectId,
              identityEpoch: anchor.identityEpoch.toString(),
              acceptingType: anchor.acceptingType,
              requestedSubjectId: anchor.requestedSubjectId,
              component: archivedComponent(anchor.component),
              pin: source.pin,
            },
            current: { ...currentBinding, ...currentAnnotation, visibility: 'private' },
          },
        };
      });
    }

    if (decision.kind === 'journal') {
      if (item.section !== 'journals' || !sameIdentity(item.source_subject_id, evidence.subjectId))
        throw new ProblemError('invalid_request');
      if (!isRoutedId(decision.subjectId) || !isRoutedId(decision.sessionId)) throw new ProblemError('invalid_request');
      const choices = selectedFields(decision.fields, ['startDate', 'finishDate', 'reflection', 'assessment']);
      return identityTime(async (at) => {
        const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
        const observation = await readLibraryProfileSourceObservation(
          { pool: deps.pool, access: deps.access, actor, at, deadline },
          decision.subjectId,
        );
        if (!observation)
          return {
            status: 'unresolved',
            review: {
              requestedSubjectId: decision.subjectId,
              requestedSessionId: decision.sessionId,
              fields: choices,
              reason: 'target-unavailable',
            },
          };
        const { source, anchor } = observation;
        const base = {
          requestedSubjectId: decision.subjectId,
          targetSubjectId: source.subjectId,
          sessionId: decision.sessionId,
          fields: choices,
        };
        if (source.kind !== 'supported')
          return { status: 'unsupported', review: { ...base, reason: 'current-profile-unsupported' } };
        if (source.subjectId !== decision.subjectId)
          return { status: 'current_conflict', review: { ...base, reason: 'target-not-canonical' } };

        let session: Awaited<ReturnType<ReturnType<typeof sessionCommands>['readSession']>>;
        let current: Awaited<ReturnType<ReturnType<typeof sessionCommands>['readSessionJournal']>>;
        try {
          session = await sessionCommands().readSession(actor, decision.sessionId);
          current = await sessionCommands().readSessionJournal(actor, decision.sessionId);
        } catch (error) {
          if (error instanceof LibraryNotFoundError)
            return { status: 'unresolved', review: { ...base, reason: 'session-unavailable' } };
          throw error;
        }
        const currentBinding = {
          sessionId: session.id,
          sessionStartedAt: session.startedAt,
          subjectId: session.subjectId,
          sessionRevision: session.revision,
          state: session.state,
          journalRevision: current.revision,
          startDate: current.startDate,
          finishDate: current.finishDate,
          reflection: current.reflection,
          assessment: current.assessment,
        };
        if (session.subjectId !== source.subjectId)
          return {
            status: 'current_conflict',
            review: { ...base, current: currentBinding, reason: 'session-subject-mismatch' },
          };
        if (session.state === 'retired')
          return { status: 'unresolved', review: { ...base, current: currentBinding, reason: 'session-retired' } };

        const archiveJournal = object(evidence.journal) ?? {};
        const patch: Record<string, unknown> = { revision: current.revision };
        let unsupportedField: string | null = null;
        for (const field of ['startDate', 'finishDate', 'reflection'] as const) {
          const choice = choices[field];
          if (choice === undefined || choice === 'preserve') continue;
          if (choice === 'clear') patch[field] = null;
          else if (!Object.hasOwn(archiveJournal, field) || archiveJournal[field] === null) {
            unsupportedField = field;
            break;
          } else patch[field] = archiveJournal[field];
        }
        const assessmentChoice = choices.assessment;
        if (!unsupportedField && assessmentChoice !== undefined && assessmentChoice !== 'preserve') {
          const archivedAssessment = archiveJournal.assessment;
          if (!supportedArchiveAssessment(archivedAssessment)) unsupportedField = 'assessment';
          else if (assessmentChoice === 'clear') patch.assessment = null;
          else if (archivedAssessment.units === null) patch.assessment = null;
          else patch.assessment = { units: archivedAssessment.units };
        }
        if (unsupportedField)
          return {
            status: 'unsupported',
            review: { ...base, current: currentBinding, reason: 'unsupported-field-value', field: unsupportedField },
          };
        const parsed = parseProgressSessionJournalPatch(patch);
        if (!parsed.ok)
          return {
            status: 'unsupported',
            review: {
              ...base,
              current: currentBinding,
              reason: parsed.field === 'reflection' ? 'invalid-journal-reflection' : 'invalid-journal-date',
              field: parsed.field,
            },
          };

        const changes =
          (['startDate', 'finishDate', 'reflection'] as const).some((field) => {
            const choice = choices[field];
            if (choice === undefined || choice === 'preserve') return false;
            const next = choice === 'clear' ? null : archiveJournal[field];
            return !sameJson(current[field], next);
          }) ||
          (assessmentChoice !== undefined &&
            assessmentChoice !== 'preserve' &&
            (current.assessment.meaningRevision !== 1 ||
              current.assessment.units !==
                (assessmentChoice === 'clear' ? null : (archiveJournal.assessment as { units: number }).units)));
        return {
          status: changes ? 'mapped' : 'already_equal',
          review: {
            ...base,
            profile: {
              subjectId: source.subjectId,
              identityEpoch: anchor.identityEpoch.toString(),
              acceptingType: anchor.acceptingType,
              requestedSubjectId: anchor.requestedSubjectId,
              component: archivedComponent(anchor.component),
              pin: source.pin,
            },
            current: currentBinding,
          },
        };
      });
    }

    if (item.section !== 'assignments' || !sameIdentity(item.source_subject_id, evidence.subject_id))
      throw new ProblemError('invalid_request');
    return identityTime(async (at) => {
      const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
      const anchor = await readLibraryProfileAnchor(
        { pool: deps.pool, access: deps.access, actor, at, deadline },
        decision.subjectId,
      );
      if (!anchor)
        return {
          status: 'unresolved',
          review: { requestedSubjectId: decision.subjectId, action: decision.action },
        };
      const reviewBase = {
        requestedSubjectId: decision.subjectId,
        targetSubjectId: anchor.subjectId,
        identityEpoch: anchor.identityEpoch.toString(),
        action: decision.action,
      };
      const sourceLabel = await mapAssignmentLabel(actor, id, item.source_label_id, signal, action);
      const labelReview = sourceLabel?.review;
      let targetLabelId: string | null = null;
      let labelRevision: number | null = null;
      if (labelReview?.mode === 'existing') {
        targetLabelId = typeof labelReview.labelId === 'string' ? labelReview.labelId : null;
        labelRevision = typeof labelReview.revision === 'number' ? labelReview.revision : null;
      } else if (labelReview?.mode === 'create' && sourceLabel?.status === 'acknowledged') {
        const result = object(sourceLabel.result);
        targetLabelId = typeof result?.labelId === 'string' ? result.labelId : null;
        labelRevision = typeof result?.revision === 'number' ? result.revision : null;
      }
      if (!targetLabelId || labelRevision === null)
        return { status: 'unresolved', review: { ...reviewBase, sourceLabelId: item.source_label_id } };
      try {
        const label = await labels().readLabel(actor, targetLabelId);
        if (label.revision !== labelRevision)
          return {
            status: 'current_conflict',
            review: { ...reviewBase, labelId: targetLabelId, labelRevision },
          };
        const page = await assignments().listAssignments(actor, {
          subjectId: anchor.subjectId,
          limit: LABEL_SUBJECT_RESERVATIONS,
        });
        return {
          status: page.assignments.some((assignment) => assignment.labelId === targetLabelId)
            ? 'already_equal'
            : 'create',
          review: { ...reviewBase, labelId: targetLabelId, labelRevision },
        };
      } catch (error) {
        if (error instanceof LibraryNotFoundError)
          return {
            status: 'current_conflict',
            review: { ...reviewBase, labelId: targetLabelId, labelRevision },
          };
        throw error;
      }
    });
  }

  async function readReviewItems(
    actor: Actor,
    id: string,
    decisions: readonly { ordinal: number }[],
    action: EntryAction,
    signal?: AbortSignal,
  ) {
    if (
      decisions.length < 1 ||
      decisions.length > LIBRARY_ARCHIVE_MERGE_LIMITS().reviewItems ||
      decisions.some(
        ({ ordinal }) => !Number.isInteger(ordinal) || ordinal < 0 || ordinal >= LIBRARY_ARCHIVE_MERGE_LIMITS().records,
      ) ||
      new Set(decisions.map((decision) => decision.ordinal)).size !== decisions.length
    )
      throw new ProblemError('invalid_request');
    return operation(actor, action, signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id);
      requireLive(upload, now);
      if (upload.cancelled_at !== null) throw conflict();
      const items = await Promise.all(decisions.map((decision) => readItem(tx, route, accountId, id, decision.ordinal)));
      return { items, now };
    });
  }

  async function preflightHistory(
    actor: Actor,
    evidence: ArchiveRecord,
    decision: HistoryPreflightMapping | null,
    duplicateTarget: boolean,
    now: number,
    signal?: AbortSignal,
  ): Promise<PreflightComparison> {
    const source = readArchivedHistory(evidence);
    if (!source) return comparison('unsupported', 'invalid-history-evidence');
    const history: NonNullable<PreflightComparison['history']> = { source: historyEvidence(source) };
    const result = (classification: PreflightClassification, ...reasons: string[]) => ({
      ...comparison(classification, ...reasons),
      history,
    });
    if (
      !['active', 'completed', 'abandoned'].includes(source.state) ||
      !['scalar_amount', 'cursor_position', 'completed_units'].includes(source.mode)
    )
      return result('unsupported', 'unsupported-history-state-or-mode');
    if (source.last_changed_at === null) return result('unsupported', 'last-change-time-unavailable');
    if (!validHistoryTimeline(source, now)) return result('unsupported', 'invalid-history-timeline');
    if (!decision) return result('unbound', 'session-mapping-required');
    if (duplicateTarget) return result('conflict', 'session-target-reused');
    const current = await operation(actor, 'progress_session:read', signal, async (tx, route, accountId) =>
      readCurrentHistory(tx, route, accountId, decision.sessionId),
    );
    if (!current) return result('unbound', 'session-unavailable');

    return identityTime(async (at) => {
      const depsForRead = {
        pool: deps.pool,
        access: deps.access,
        actor,
        at,
        deadline: deadlineFor(WORK_STEP_DEADLINE_MS),
      };
      const subject = await readLibraryProfileAnchor(depsForRead, decision.subjectId);
      if (!subject) return result('unbound', 'subject-unavailable');
      if (subject.subjectId !== decision.subjectId) return result('conflict', 'target-not-canonical');
      if (current.subject_id !== subject.subjectId) return result('conflict', 'session-subject');
      const edition =
        source.version_subject_id === null
          ? null
          : source.version_subject_id === decision.subjectId
            ? subject
            : await readLibraryProfileAnchor(depsForRead, source.version_subject_id);
      if (source.version_subject_id !== null && !edition) return result('unbound', 'edition-unavailable');

      // Only known, currently readable identity may be echoed as current Edition evidence.
      const { editionId, ...currentEvidence } = historyEvidence(current);
      history.current = {
        ...currentEvidence,
        ...(editionId === null || editionId === edition?.subjectId ? { editionId } : {}),
      };
      const differences = historyDifferences(source, current, subject.subjectId, edition?.subjectId ?? null);
      if (differences.length) return result('conflict', ...differences);
      if (source.episode_completed_count === undefined || source.additional_measures === undefined)
        return result('unsupported', 'incomplete-history-evidence');
      if (
        source.completed_unit_count ||
        current.completed_unit_count ||
        source.episode_completed_count ||
        current.episode_completed_count
      )
        return result('unsupported', 'unit-identities-require-separate-review');
      return result('exact_match');
    });
  }

  async function preflight(
    actor: Actor,
    id: string,
    input: readonly ArchiveMergePreflightInput[],
    signal?: AbortSignal,
  ) {
    const { items, now } = await readReviewItems(actor, id, input, 'library_entry:read', signal);
    const comparesProgress = input.some(
      (candidate) => 'kind' in candidate && (candidate.kind === 'journal' || candidate.kind === 'session'),
    );
    if (comparesProgress) await operation(actor, 'progress_session:read', signal, async () => undefined);
    const sessions = new Set<string>();
    const duplicates = new Set<string>();
    for (const candidate of input) {
      if ('kind' in candidate && candidate.kind === 'session') {
        if (sessions.has(candidate.sessionId)) duplicates.add(candidate.sessionId);
        else sessions.add(candidate.sessionId);
      }
    }
    const records = await Promise.all(items.map(async (item, index) => {
      const candidate = input[index]!;
      const decision = 'kind' in candidate ? candidate : null;
      const evidence = decodeRecord(item);
      let classified: PreflightComparison;
      if (item.section === 'sessions') {
        if (decision && decision.kind !== 'session') throw new ProblemError('invalid_request');
        classified = await preflightHistory(
          actor,
          evidence,
          decision,
          decision !== null && duplicates.has(decision.sessionId),
          now,
          signal,
        );
      } else if (!archiveMergeSections.some((section) => section === item.section)) {
        classified = comparison('unsupported', 'section-retained-as-evidence');
      } else if (!decision) {
        classified = comparison('unbound', 'mapping-required');
      } else {
        if (decision.kind === 'session') throw new ProblemError('invalid_request');
        const evaluated = await reviewOne(actor, id, item, decision, signal, 'library_entry:read');
        classified = compareReviewedRecord(evidence, decision, evaluated.status, evaluated.review);
        if (decision.kind === 'label' && classified.classification === 'new') {
          const collision = await operation(actor, 'library_entry:read', signal, async (tx, route, accountId) =>
            (await tx.query(
              `SELECT 1 FROM library.personal_label
               WHERE route=$1 AND account_id=$2 AND normalized_name=$3 AND deleted_at IS NULL LIMIT 1`,
              [route, accountId, evaluated.review.name],
            )).rows.length > 0,
          );
          if (collision) classified = comparison('conflict', 'label-name-in-use');
        }
      }
      return { ordinal: item.ordinal, section: item.section, ...classified };
    }));
    if (comparesProgress) await operation(actor, 'progress_session:read', signal, async () => undefined);
    return operation(actor, 'library_entry:read', signal, async (tx, route, accountId, at) => {
      const upload = await readUpload(tx, route, accountId, id);
      requireLive(upload, at);
      if (upload.cancelled_at !== null) throw conflict();
      return { uploadId: id, records };
    });
  }

  async function review(actor: Actor, id: string, decisions: readonly ArchiveMergeReviewInput[], signal?: AbortSignal) {
    const { items: current } = await readReviewItems(actor, id, decisions, 'library_entry:update', signal);
    const evaluated = await Promise.all(
      current.map((item, index) =>
        reviewOne(actor, id, item, decisions[index]!, signal).then((value) => ({
          ordinal: item.ordinal,
          expectedRevision: item.review_revision,
          ...value,
        })),
      ),
    );
    return operation(actor, 'library_entry:update', signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id, true);
      requireLive(upload, now);
      if (upload.cancelled_at !== null) throw conflict();
      const saved = [];
      for (const item of evaluated) {
        const result = await tx.query(
          `UPDATE library.library_archive_merge_item
          SET status=$6,review=$7::jsonb,review_revision=review_revision+1,
            native_command_kind=NULL,native_request_key=NULL,native_operands=NULL,result=NULL
          WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4 AND review_revision=$5
            AND status NOT IN ('applying','acknowledged') RETURNING ordinal,status,review_revision`,
          [route, accountId, id, item.ordinal, item.expectedRevision, item.status, canonicalize(item.review)],
        );
        if (!result.rows[0]) throw conflict();
        saved.push({ ordinal: item.ordinal, status: item.status, reviewRevision: result.rows[0].review_revision });
      }
      return { uploadId: id, reviewed: saved };
    });
  }

  function effectable(item: Item): Effect | null {
    if (!item.review || item.result !== null) return null;
    const decision = item.review;
    if (item.status === 'create' && item.section === 'entries' && decision.action === 'create') {
      const profile = object(decision.profile);
      return {
        kind: 'entry',
        key: '',
        operands: {
          subjectId: decision.targetSubjectId,
          stateId: decision.targetStateId,
          incarnationId: null,
          revision: null,
          profile,
        },
      };
    }
    if (
      item.status === 'current_conflict' &&
      item.section === 'entries' &&
      decision.action === 'update' &&
      object(decision.current)
    ) {
      const profile = object(decision.profile);
      return {
        kind: 'entry',
        key: '',
        operands: {
          subjectId: decision.targetSubjectId,
          stateId: decision.targetStateId,
          revision: object(decision.current)!.revision,
          incarnationId: object(decision.current)!.incarnationId,
          profile,
        },
      };
    }
    if (item.status === 'mapped' && item.section === 'annotations' && object(decision.current)) {
      const profile = object(decision.profile);
      if (!profile) return null;
      const evidence = decodeRecord(item);
      const choices = object(decision.fields) ?? {};
      const noteChoice = (choices.note ?? 'preserve') as ArchiveFieldChoice;
      const priorityChoice = (choices.priority ?? 'preserve') as ArchiveFieldChoice;
      const current = object(decision.current)!;
      const noteValue = noteChoice === 'set' ? evidence.note : null;
      const priorityValue = priorityChoice === 'set' ? evidence.priority : null;
      return {
        kind: 'annotation',
        key: '',
        operands: {
          subjectId: decision.targetSubjectId,
          incarnationId: object(decision.current)!.incarnationId,
          entryRevision: object(decision.current)!.entryRevision,
          annotationRevision: object(decision.current)!.annotationRevision,
          profile,
          fields: {
            note: {
              ...nativeChange(noteChoice, evidence.note),
              outcome:
                noteChoice === 'preserve'
                  ? 'preserved'
                  : current.note === (noteChoice === 'clear' ? null : noteValue)
                    ? 'unchanged'
                    : 'accepted',
            },
            priority: {
              ...nativeChange(priorityChoice, evidence.priority),
              outcome:
                priorityChoice === 'preserve'
                  ? 'preserved'
                  : current.priority === (priorityChoice === 'clear' ? null : priorityValue)
                    ? 'unchanged'
                    : 'accepted',
            },
          },
        },
      };
    }
    if (item.status === 'mapped' && item.section === 'provenance' && object(decision.current)) {
      const profile = object(decision.profile);
      const current = object(decision.current)!;
      const archived = parseArchiveObservation(decodeRecord(item).observation);
      if (!profile || !('value' in archived)) return null;
      const choices = object(decision.fields) ?? {};
      const observation = archived.value;
      if (decision.action === 'admit') {
        if (current.status !== 'absent') return null;
        return {
          kind: 'observation',
          key: '',
          operands: {
            subjectId: decision.targetSubjectId,
            provider: decision.provider,
            recordId: decision.recordId,
            confirmReviewed: true,
            privacy: admittedObservationValue(observation.privacy, choices.privacy as ArchiveFieldChoice),
            sourceCreated: admittedObservationValue(
              observation.sourceCreated,
              choices.sourceCreated as ArchiveFieldChoice,
            ),
            sourceUpdated: admittedObservationValue(
              observation.sourceUpdated,
              choices.sourceUpdated as ArchiveFieldChoice,
            ),
          },
        };
      }
      if (
        current.status !== 'present' ||
        typeof decision.revision !== 'number' ||
        current.revision !== decision.revision
      )
        return null;
      return {
        kind: 'observation',
        key: '',
        operands: {
          subjectId: decision.targetSubjectId,
          provider: decision.provider,
          recordId: decision.recordId,
          revision: decision.revision,
          confirmReviewed: true,
          privacy: observationChange(observation.privacy, choices.privacy as ArchiveFieldChoice | undefined),
          sourceCreated: observationChange(
            observation.sourceCreated,
            choices.sourceCreated as ArchiveFieldChoice | undefined,
          ),
          sourceUpdated: observationChange(
            observation.sourceUpdated,
            choices.sourceUpdated as ArchiveFieldChoice | undefined,
          ),
        },
      };
    }
    if (
      (item.status === 'mapped' || item.status === 'already_equal') &&
      item.section === 'journals' &&
      object(decision.current)
    ) {
      const profile = object(decision.profile);
      if (!profile) return null;
      const evidence = object(decodeRecord(item).journal);
      if (!evidence) return null;
      const choices = object(decision.fields) ?? {};
      const fields: Record<string, unknown> = {};
      const patch: Record<string, unknown> = { revision: object(decision.current)!.journalRevision };
      const current = object(decision.current)!;
      for (const field of ['startDate', 'finishDate', 'reflection'] as const) {
        const choice = choices[field] as ArchiveFieldChoice | undefined;
        if (choice !== undefined) {
          const value = choice === 'set' ? evidence[field] : null;
          if (choice !== 'preserve') patch[field] = value;
          fields[field] = {
            choice,
            outcome:
              choice === 'preserve'
                ? 'preserved'
                : sameJson(current[field], choice === 'clear' ? null : value)
                  ? 'unchanged'
                  : 'accepted',
          };
        }
      }
      const assessmentChoice = choices.assessment as ArchiveFieldChoice | undefined;
      if (assessmentChoice !== undefined) {
        const archivedAssessment = object(evidence.assessment);
        if (assessmentChoice !== 'preserve' && !supportedArchiveAssessment(archivedAssessment)) return null;
        const currentAssessment = object(current.assessment);
        const value = archivedAssessment?.units;
        const alreadyEqual =
          currentAssessment?.meaningRevision === 1 &&
          currentAssessment.units === (assessmentChoice === 'clear' ? null : value);
        if (assessmentChoice !== 'preserve')
          patch.assessment = assessmentChoice === 'clear' || value === null ? null : { units: value };
        fields.assessment = {
          choice: assessmentChoice,
          outcome: assessmentChoice === 'preserve' ? 'preserved' : alreadyEqual ? 'unchanged' : 'accepted',
        };
      }
      return {
        kind: 'journal',
        key: '',
        operands: {
          sessionId: decision.sessionId,
          subjectId: decision.targetSubjectId,
          sessionRevision: object(decision.current)!.sessionRevision,
          sessionStartedAt: object(decision.current)!.sessionStartedAt,
          state: object(decision.current)!.state,
          journalRevision: object(decision.current)!.journalRevision,
          patch,
          profile,
          fields,
        },
      };
    }
    if (item.status === 'create' && item.section === 'labels' && decision.mode === 'create')
      return {
        kind: 'label',
        key: '',
        operands: { name: decision.name },
      };
    if (item.status === 'create' && item.section === 'assignments' && decision.action === 'assign')
      return {
        kind: 'assignment',
        key: commandKey('', item.ordinal, item.review_revision),
        operands: {
          requestedSubjectId: decision.requestedSubjectId,
          subjectId: decision.targetSubjectId,
          identityEpoch: decision.identityEpoch,
          labelId: decision.labelId,
          labelRevision: decision.labelRevision,
        },
      };
    return null;
  }

  async function beginEffect(actor: Actor, id: string, selected: ArchiveMergeSelection, signal?: AbortSignal) {
    const { ordinal, reviewRevision } = selected;
    return operation(actor, 'library_entry:update', signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id, true);
      requireLive(upload, now);
      const item = await readItem(tx, route, accountId, id, ordinal, true);
      // Check before replay: an old receipt never confirms a replacement review.
      if (item.review_revision !== reviewRevision) throw conflict();
      if (item.status === 'acknowledged')
        return { mode: 'done' as const, section: item.section, status: item.status, result: item.result };
      if (item.status === 'applying') {
        if (!item.native_command_kind || !item.native_request_key || !item.native_operands)
          throw new Error('Archive merge applying row is missing its native command binding');
        if (item.native_command_kind === 'journal' && !Object.hasOwn(item.native_operands, 'patch')) {
          const operands = item.native_operands;
          const patch: Record<string, unknown> = { revision: operands.journalRevision };
          const fields = object(operands.fields) ?? {};
          for (const field of ['startDate', 'finishDate']) {
            const selected = object(fields[field]);
            if (selected?.choice === 'set') patch[field] = selected.value;
            else if (selected?.choice === 'clear') patch[field] = null;
          }
          operands.patch = patch;
          operands.archive = { uploadId: id, ordinal, reviewRevision };
          await tx.query(
            `UPDATE library.library_archive_merge_item SET native_operands=$5::jsonb
             WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4`,
            [route, accountId, id, ordinal, canonicalize(operands)],
          );
        }
        return {
          mode: 'run' as const,
          section: item.section,
          effect: {
            kind: item.native_command_kind as Effect['kind'],
            key: item.native_request_key,
            operands: item.native_operands,
          },
        };
      }
      if (upload.cancelled_at !== null) throw conflict();
      if (
        (item.status === 'mapped' && !isPersonalRecovery(item.section)) ||
        (item.status === 'already_equal' && item.section !== 'journals') ||
        item.status === 'preserved'
      ) {
        let result = item.result;
        if (isPersonalRecovery(item.section) && item.status === 'already_equal' && result === null) {
          result = unchangedPersonalResult(item);
          await tx.query(
            `UPDATE library.library_archive_merge_item SET result=$5::jsonb
             WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4`,
            [route, accountId, id, ordinal, JSON.stringify(result)],
          );
        }
        return { mode: 'done' as const, section: item.section, status: item.status, result };
      }
      if (item.review?.action === 'preserve') {
        await tx.query(
          `UPDATE library.library_archive_merge_item SET status='preserved'
          WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4`,
          [route, accountId, id, ordinal],
        );
        return { mode: 'done' as const, section: item.section, status: 'preserved' as const, result: null };
      }
      const proposed = effectable(item);
      if (!proposed) {
        let result = item.result;
        if (isPersonalRecovery(item.section) && result === null) {
          result = reviewedPersonalRefusal(item);
          await tx.query(
            `UPDATE library.library_archive_merge_item SET result=$5::jsonb
             WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4`,
            [route, accountId, id, ordinal, JSON.stringify(result)],
          );
        }
        return { mode: 'done' as const, section: item.section, status: item.status, result };
      }
      const key = commandKey(id, ordinal, item.review_revision);
      let operands = proposed.operands;
      if (proposed.kind === 'observation') {
        const review = item.review;
        const profile = object(review?.profile);
        const current = object(review?.current);
        const fields = object(review?.fields);
        if (
          !review ||
          !profile ||
          !current ||
          !fields ||
          (review.action !== 'admit' && review.action !== 'correct') ||
          typeof review.sourceFingerprint !== 'string' ||
          (review.action === 'admit' && current.status !== 'absent') ||
          (review.action === 'correct' && (current.status !== 'present' || typeof current.revision !== 'number'))
        )
          throw conflict();
        const archiveReviewGuard: PersonalEntryArchiveObservationGuard = {
          uploadId: id,
          ordinal,
          reviewRevision: item.review_revision,
          sourceFingerprint: review.sourceFingerprint,
          action: review.action,
          expectedRevision: review.action === 'admit' ? null : (current.revision as number),
          fields: fields as PersonalEntryArchiveObservationGuard['fields'],
          profileGuard: profile as PersonalEntryArchiveObservationGuard['profileGuard'],
        };
        operands = { ...operands, archiveReviewGuard };
      }
      if (proposed.kind === 'journal') operands = { ...operands, archive: { uploadId: id, ordinal, reviewRevision } };
      const binding = { ...proposed, operands, key };
      const updated = await tx.query(
        `UPDATE library.library_archive_merge_item
        SET status='applying',native_command_kind=$5,native_request_key=$6,native_operands=$7::jsonb,result=NULL
        WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4 AND status=$8
          AND review_revision=$9 RETURNING ordinal`,
        [
          route,
          accountId,
          id,
          ordinal,
          binding.kind,
          binding.key,
          canonicalize(binding.operands),
          item.status,
          item.review_revision,
        ],
      );
      if (!updated.rowCount) throw conflict();
      return { mode: 'run' as const, section: item.section, effect: binding };
    });
  }

  async function runEffect(actor: Actor, effect: Effect): Promise<Record<string, unknown>> {
    const owner = account(actor, 'library_entry:update');
    if (effect.kind === 'observation') {
      const guard = object(effect.operands.archiveReviewGuard);
      const subjectId = effect.operands.subjectId;
      const provider = effect.operands.provider;
      const recordId = effect.operands.recordId;
      const action = guard?.action;
      if (
        typeof subjectId !== 'string' ||
        typeof provider !== 'string' ||
        typeof recordId !== 'string' ||
        !guard ||
        (action !== 'admit' && action !== 'correct')
      )
        throw new Error('Archive source observation binding is invalid');
      const correction = action === 'correct';
      const input: Record<string, unknown> = {
        provider,
        recordId,
        confirmReviewed: true,
        ...(correction ? { revision: effect.operands.revision } : {}),
        privacy: nativeObservationInput(effect.operands.privacy, false, correction),
        sourceCreated: nativeObservationInput(effect.operands.sourceCreated, true, correction),
        sourceUpdated: nativeObservationInput(effect.operands.sourceUpdated, true, correction),
      };
      if (correction && typeof input.revision !== 'number')
        throw new Error('Archive source observation revision binding is invalid');
      const result = correction
        ? await personal().correctSourceObservation(actor, subjectId, input, effect.key, guard)
        : await personal().admitSourceObservation(actor, subjectId, input, effect.key, guard);
      const sourceObservation = result.value.sourceObservation;
      const fields = object(guard.fields) ?? {};
      return {
        outcome: 'accepted',
        effect: correction ? 'entry.source-observation.correct' : 'entry.source-observation.admit',
        subjectId,
        provider: sourceObservation.provider,
        recordId: sourceObservation.recordId,
        revision: sourceObservation.revision,
        visibility: 'private',
        sourceObservation,
        fields: Object.fromEntries(
          observationFieldNames.map((field) => [
            field,
            fields[field] === 'preserve' ? 'preserved' : fields[field] === 'clear' ? 'cleared' : 'accepted',
          ]),
        ),
      };
    }
    if (effect.kind === 'entry') {
      const profile = object(effect.operands.profile);
      if (!profile || typeof profile.subjectId !== 'string' || typeof profile.identityEpoch !== 'string')
        throw new Error('Archive merge entry binding is invalid');
      const guard = {
        subjectId: profile.subjectId,
        pin: profile.pin as LibraryProfilePin,
        epoch: profile.identityEpoch,
      };
      const input = {
        state: effect.operands.stateId,
        ...(typeof effect.operands.revision === 'number' ? { revision: effect.operands.revision } : {}),
        ...(typeof effect.operands.incarnationId === 'string' ? { incarnationId: effect.operands.incarnationId } : {}),
      };
      const result = await entries().putEntry(actor, String(effect.operands.subjectId), input, effect.key, guard);
      const entry = result.value.entry;
      return {
        effect: 'entry.put',
        created: result.value.created,
        subjectId: entry.subjectId,
        state: entry.state,
        revision: entry.revision,
        incarnationId: entry.incarnationId,
      };
    }
    if (effect.kind === 'annotation') {
      const profile = object(effect.operands.profile);
      const fields = object(effect.operands.fields);
      const note = object(fields?.note);
      const priority = object(fields?.priority);
      if (
        typeof effect.operands.subjectId !== 'string' ||
        typeof effect.operands.incarnationId !== 'string' ||
        typeof effect.operands.entryRevision !== 'number' ||
        typeof effect.operands.annotationRevision !== 'number' ||
        !profile ||
        !note ||
        !priority ||
        (note.op !== 'unchanged' && note.op !== 'clear' && note.op !== 'set') ||
        (priority.op !== 'unchanged' && priority.op !== 'clear' && priority.op !== 'set')
      )
        throw new Error('Archive annotation binding is invalid');
      const result = await personal().saveAnnotations(
        actor,
        effect.operands.subjectId,
        {
          revision: effect.operands.annotationRevision,
          entryGuard: {
            incarnationId: effect.operands.incarnationId,
            currentRevision: effect.operands.entryRevision,
            profileGuard: profile,
          },
          note: note.op === 'set' ? { op: 'set', value: note.value } : { op: note.op },
          priority: priority.op === 'set' ? { op: 'set', value: priority.value } : { op: priority.op },
        },
        effect.key,
      );
      return {
        outcome: result.value.annotationRevision > effect.operands.annotationRevision ? 'accepted' : 'unchanged',
        effect: 'entry.annotations.save',
        subjectId: result.value.subjectId,
        incarnationId: effect.operands.incarnationId,
        annotationRevision: result.value.annotationRevision,
        visibility: 'private',
        fields: {
          note: (note.outcome as string | undefined) ?? 'unchanged',
          priority: (priority.outcome as string | undefined) ?? 'unchanged',
        },
      };
    }
    if (effect.kind === 'journal') {
      const profile = object(effect.operands.profile);
      const fields = object(effect.operands.fields);
      if (
        typeof effect.operands.sessionId !== 'string' ||
        typeof effect.operands.subjectId !== 'string' ||
        typeof effect.operands.sessionRevision !== 'number' ||
        (effect.operands.sessionStartedAt !== undefined && typeof effect.operands.sessionStartedAt !== 'string') ||
        typeof effect.operands.state !== 'string' ||
        typeof effect.operands.journalRevision !== 'number' ||
        !profile ||
        !fields
      )
        throw new Error('Archive journal binding is invalid');
      // The entire original native body was retained before dispatch; never rebuild at a newer revision.
      const patch = effect.operands.patch;
      const fieldOutcomes: Record<string, string> = {};
      for (const field of ['startDate', 'finishDate', 'reflection', 'assessment'] as const) {
        const selected = object(fields[field]);
        if (!selected || (selected.choice !== 'preserve' && selected.choice !== 'set' && selected.choice !== 'clear'))
          continue;
        fieldOutcomes[field] = typeof selected.outcome === 'string' ? selected.outcome : 'unchanged';
      }
      const parsedPatch = parseProgressSessionJournalPatch(patch);
      if (!parsedPatch.ok) throw new ProgressInvalidError(parsedPatch.field);
      const ownerRoute = routeOf(owner.accountId)!;
      const subjectId = effect.operands.subjectId;
      const admission = {
        identity: {
          profile,
          subjectId,
          sessionRevision: effect.operands.sessionRevision,
          sessionStartedAt: effect.operands.sessionStartedAt,
          state: effect.operands.state,
        },
        prepare: async () => {
          await identityTime(async (at) => {
            const observation = await readLibraryProfileSourceObservation(
              { pool: deps.pool, access: deps.access, actor: owner, at, deadline: deadlineFor(WORK_STEP_DEADLINE_MS) },
              subjectId,
            );
            const source = observation?.source;
            if (
              !observation ||
              source?.kind !== 'supported' ||
              source.subjectId !== subjectId ||
              observation.anchor.identityEpoch.toString() !== profile.identityEpoch ||
              observation.anchor.acceptingType !== profile.acceptingType ||
              observation.anchor.requestedSubjectId !== profile.requestedSubjectId ||
              !sameJson(archivedComponent(observation.anchor.component), profile.component) ||
              !sameJson(source.pin, profile.pin)
            )
              throw new ProgressConflictError();
          });
        },
        assert: async (tx: CommandTransaction) => {
          const archive = object(effect.operands.archive);
          if (!archive || typeof archive.uploadId !== 'string') throw new ProgressConflictError();
          const upload = await readUpload(tx, ownerRoute, owner.accountId, archive.uploadId, true);
          const at = commandTime(tx);
          if (!at || uploadState(upload, Date.parse(authoritativeTimeValue(at))) !== 'ready')
            throw new ProgressConflictError();
          const item = await readItem(tx, ownerRoute, owner.accountId, archive.uploadId, archive.ordinal as number);
          if (item.review_revision !== archive.reviewRevision || item.native_request_key !== effect.key)
            throw new ProgressConflictError();
          const session = await tx.query<{
            subjectId: string;
            revision: number;
            state: string;
            startedAt: string;
          }>(
            `SELECT subject_id::text AS "subjectId",revision,state,
                    to_char(started_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startedAt"
             FROM library.progress_session
             WHERE route=$1 AND account_id=$2 AND session_id=$3`,
            [ownerRoute, owner.accountId, effect.operands.sessionId],
          );
          if (
            session.rows[0]?.subjectId !== subjectId ||
            session.rows[0]?.revision !== effect.operands.sessionRevision ||
            session.rows[0]?.state !== effect.operands.state ||
            (typeof effect.operands.sessionStartedAt === 'string' &&
              session.rows[0]?.startedAt !== effect.operands.sessionStartedAt)
          )
            throw new ProgressConflictError();
        },
      };
      const result = await sessionCommands().patchSessionJournal(
        actor,
        effect.operands.sessionId,
        parsedPatch.value,
        effect.key,
        admission,
      );
      return {
        outcome: result.value.changed ? 'accepted' : 'unchanged',
        effect: 'progress_session.journal',
        sessionId: result.value.sessionId,
        journalRevision: result.value.revision,
        fields: fieldOutcomes,
      };
    }
    if (effect.kind === 'label') {
      const result = await labels().createLabel(actor, { name: effect.operands.name }, effect.key);
      return { effect: 'label.create', labelId: result.value.label.id, revision: result.value.label.revision };
    }
    if (
      typeof effect.operands.requestedSubjectId !== 'string' ||
      typeof effect.operands.subjectId !== 'string' ||
      typeof effect.operands.identityEpoch !== 'string' ||
      typeof effect.operands.labelId !== 'string' ||
      typeof effect.operands.labelRevision !== 'number'
    )
      throw new Error('Archive merge assignment binding is invalid');
    const guard: AssignmentReviewGuard = {
      subjectId: effect.operands.subjectId,
      identityEpoch: effect.operands.identityEpoch,
      labelRevision: effect.operands.labelRevision,
    };
    const result = await assignments().assignLabel(
      owner,
      effect.operands.labelId,
      { subjectId: effect.operands.requestedSubjectId },
      effect.key,
      undefined,
      guard,
    );
    return {
      effect: 'label.assign',
      subjectId: effect.operands.subjectId,
      labelId: effect.operands.labelId,
      assignmentId: result.value.assignment.id,
      revision: result.value.assignment.revision,
    };
  }

  async function acknowledge(actor: Actor, id: string, ordinal: number, result: Record<string, unknown>) {
    return operation(actor, 'library_entry:update', undefined, async (tx, route, accountId) => {
      await readUpload(tx, route, accountId, id, true);
      const item = await readItem(tx, route, accountId, id, ordinal, true);
      if (item.status === 'acknowledged') return item.result;
      if (item.status !== 'applying') throw conflict();
      await tx.query(
        `UPDATE library.library_archive_merge_item SET status='acknowledged',result=$5::jsonb
        WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4`,
        [route, accountId, id, ordinal, JSON.stringify(result)],
      );
      return result;
    });
  }

  async function refuse(
    actor: Actor,
    id: string,
    ordinal: number,
    status: 'current_conflict' | 'unsupported' | 'unresolved',
    outcome?: 'stale' | 'unsupported' | 'failed',
    reason?: string,
  ) {
    return operation(actor, 'library_entry:update', undefined, async (tx, route, accountId) => {
      await readUpload(tx, route, accountId, id, true);
      const item = await readItem(tx, route, accountId, id, ordinal, true);
      if (item.status !== 'applying') throw conflict();
      const personalResult = {
        outcome: outcome ?? personalOutcome(item.section, status, null),
        ...(item.section === 'provenance' ? { visibility: 'private' } : {}),
        ...(reason ? { reason } : {}),
      };
      const result = isPersonalRecovery(item.section) ? personalResult : { code: status };
      await tx.query(
        `UPDATE library.library_archive_merge_item SET status=$5,result=$6::jsonb
        WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND ordinal=$4`,
        [route, accountId, id, ordinal, status, JSON.stringify(result)],
      );
      return { status: isPersonalRecovery(item.section) ? personalResult.outcome : status, result };
    });
  }

  async function apply(actor: Actor, id: string, selected: readonly ArchiveMergeSelection[], signal?: AbortSignal) {
    if (
      selected.length < 1 ||
      selected.length > LIBRARY_ARCHIVE_MERGE_LIMITS().applyItems ||
      new Set(selected.map((item) => item.ordinal)).size !== selected.length ||
      selected.some(
        ({ ordinal, reviewRevision }) =>
          !Number.isInteger(ordinal) ||
          ordinal < 0 ||
          ordinal >= LIBRARY_ARCHIVE_MERGE_LIMITS().records ||
          !Number.isSafeInteger(reviewRevision) ||
          reviewRevision < 1,
      )
    )
      throw new ProblemError('invalid_request');
    // Validate the entire confirmation before starting any native command. The owner/upload
    // lock serializes this check with review and cancellation; beginEffect repeats the revision
    // check after releasing it so concurrent refreshes cannot substitute new operands.
    await operation(actor, 'library_entry:update', signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id, true);
      requireLive(upload, now);
      for (const { ordinal, reviewRevision } of selected) {
        const item = await readItem(tx, route, accountId, id, ordinal);
        if (item.review_revision !== reviewRevision || item.review === null) throw conflict();
        if (upload.cancelled_at !== null && item.status !== 'acknowledged' && item.status !== 'applying')
          throw conflict();
      }
    });
    const applied: { ordinal: number; status: string; result: Record<string, unknown> | null }[] = [];
    for (const selection of selected) {
      const { ordinal } = selection;
      signal?.throwIfAborted();
      const start = await beginEffect(actor, id, selection, signal);
      if (start.mode === 'done') {
        applied.push({
          ordinal,
          status: personalOutcome(start.section, start.status, start.result),
          result: start.result,
        });
        continue;
      }
      try {
        const result = await runEffect(actor, start.effect);
        const acknowledged = await acknowledge(actor, id, ordinal, result);
        applied.push({
          ordinal,
          status: personalOutcome(start.section, 'acknowledged', acknowledged),
          result: acknowledged,
        });
      } catch (error) {
        if (error instanceof SourceObservationCapacityError) {
          applied.push({
            ordinal,
            ...(await refuse(actor, id, ordinal, 'current_conflict', 'stale', 'observation-cap-reached')),
          });
          continue;
        }
        if (error instanceof LibraryConflictError || error instanceof ProgressConflictError) {
          applied.push({
            ordinal,
            ...(await refuse(
              actor,
              id,
              ordinal,
              'current_conflict',
              isPersonalRecovery(start.section) ? 'stale' : undefined,
            )),
          });
          continue;
        }
        if (error instanceof LibraryNotFoundError) {
          applied.push({
            ordinal,
            ...(await refuse(
              actor,
              id,
              ordinal,
              'unresolved',
              isPersonalRecovery(start.section) ? 'stale' : undefined,
            )),
          });
          continue;
        }
        if (
          error instanceof ProblemError &&
          (error.code === 'unsupported_library_profile' || error.code === 'library_label_capacity')
        ) {
          applied.push({
            ordinal,
            ...(await refuse(
              actor,
              id,
              ordinal,
              'unsupported',
              isPersonalRecovery(start.section) ? 'unsupported' : undefined,
            )),
          });
          continue;
        }
        if (error instanceof ProgressInvalidError) {
          applied.push({
            ordinal,
            ...(await refuse(actor, id, ordinal, 'unsupported', 'unsupported', 'invalid-native-date')),
          });
          continue;
        }
        if (isPersonalRecovery(start.section) && error instanceof ProblemError && error.code === 'invalid_request') {
          applied.push({
            ordinal,
            ...(await refuse(actor, id, ordinal, 'current_conflict', 'failed', 'native-command-rejected')),
          });
          continue;
        }
        throw error;
      }
    }
    return { uploadId: id, applied };
  }

  async function cancel(actor: Actor, id: string, signal?: AbortSignal) {
    return operation(actor, 'library_entry:update', signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id, true);
      if (uploadState(upload, now) !== 'expired' && upload.cancelled_at === null)
        await tx.query(
          `UPDATE library.library_archive_merge_upload SET cancelled_at=$4::timestamptz
          WHERE route=$1 AND account_id=$2 AND upload_id=$3 AND cancelled_at IS NULL`,
          [route, accountId, id, new Date(now).toISOString()],
        );
      const current = await readUpload(tx, route, accountId, id);
      return uploadView(current, now);
    });
  }

  async function prune(actor: Actor, id: string, signal?: AbortSignal) {
    return operation(actor, 'library_entry:update', signal, async (tx, route, accountId, now) => {
      const upload = await readUpload(tx, route, accountId, id, true);
      if (now < Date.parse(upload.expires_at)) throw conflict();
      const removed = await tx.query(
        `WITH keys AS MATERIALIZED (
          SELECT ordinal FROM library.library_archive_merge_item
          WHERE route=$1 AND account_id=$2 AND upload_id=$3 ORDER BY ordinal LIMIT $4
        )
        DELETE FROM library.library_archive_merge_item item USING keys
        WHERE item.route=$1 AND item.account_id=$2 AND item.upload_id=$3 AND item.ordinal=keys.ordinal`,
        [route, accountId, id, LIBRARY_ARCHIVE_MERGE_LIMITS().cleanupItems],
      );
      const remaining = await tx.query(
        `SELECT 1 FROM library.library_archive_merge_item
        WHERE route=$1 AND account_id=$2 AND upload_id=$3 LIMIT 1`,
        [route, accountId, id],
      );
      if (!remaining.rowCount)
        await tx.query(
          `DELETE FROM library.library_archive_merge_upload WHERE route=$1 AND account_id=$2 AND upload_id=$3`,
          [route, accountId, id],
        );
      return { uploadId: id, removed: removed.rowCount ?? 0, complete: !remaining.rowCount };
    });
  }

  return { upload, get, page, preflight, review, apply, results, cancel, prune };
}
