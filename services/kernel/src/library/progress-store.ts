import { validateHostedProgressSource } from './hosted-reading-validate.ts';
import type { HostedProgressSource } from './contract/hosted-reading.ts';
import { jsonParameter } from '../database/json.ts';
import {
  consumeSessionWork,
  sessionProfileMigrationWork,
  sessionInsertPlan,
  sessionReadPlan,
  sessionUpdatePlan,
  sessionSubjectPagePlan,
  sessionJournalReadPlan,
  sessionJournalLockPlan,
  sessionJournalUpdatePlan,
  sessionUnitAddPlan,
  sessionUnitRemovePlan,
  sessionUnitPagePlan,
  sessionChangeAppendPlan,
  sessionChangePagePlan,
  sessionDiscoveryPagePlan,
  sessionDiscoveryGenerationPlan,
  sessionMeaningInsertPlan,
  sessionMeaningRefreshPlan,
} from './session-operation-bounds.ts';

import { assertPreProfileLibraryRead } from './profile-source.ts';
import type { PoolClient } from 'pg';
import type { ProgressMode, ProgressState } from './progress.ts';
import { decodeLibraryProfilePin } from './profile-pin.ts';
import type { LibraryProgressUnitDescriptor, LibraryProfilePin } from './profile.ts';
import changeAppend from './progress-store-change-append.sql';

import sessionRead from './progress-store-session-read.sql';

import sessionJournalRead from './progress-store-session-journal-read.sql';

import unitPage from './progress-store-unit-page.sql';

import {
  MAX_PROGRESS_PAGE_SIZE,
  MAX_PROGRESS_UNIT_IDS,
  type ProgressChange,
  type ProgressChangePage,
  type ProgressScalarMeasure,
  type ProgressSession,
  type ProgressSessionJournal,
  type ProgressSessionJournalAssessment,
  type ProgressSessionJournalDate,
  type ProgressSessionDraft,
  type ProgressSessionPage,
  type ProgressSessionUpdate,
  type ProgressUnitRecord,
  type ProgressUnitPage,
} from './progress-model.ts';

type Client = Pick<PoolClient, 'query'>;
type WriteContext = { transactionId: string; time: string };
type PositionedSession = { session: ProgressSession; cursorStartedAt: string };
export type ProgressDiscoveryFact = PositionedSession & { profilePin: LibraryProfilePin | null };
export type ProgressDiscoveryFilter = {
  subjectId?: string;
  state?: Exclude<ProgressState, 'retired'>;
  mode?: ProgressMode;
  profileId?: string;
};
export type ProgressDiscoveryAfter = { startedAt: string; sessionId: string };
type SessionResult = Omit<
  NonNullable<Awaited<ReturnType<typeof sessionRead.run>>>,
  'mode' | 'unit' | 'state' | 'libraryProfilePin' | 'hostedSource'
> & {
  mode: string;
  unit: string;
  state: string;
  libraryProfilePin?: unknown;
  additionalMeasures?: unknown;
};
type ChangeResult = NonNullable<Awaited<ReturnType<typeof changeAppend.run>>>;
type UnitResult = Awaited<ReturnType<typeof unitPage.run>>[number];
type JournalResult = NonNullable<Awaited<ReturnType<typeof sessionJournalRead.run>>>;
type JournalColumns = Pick<
  JournalResult,
  | 'sessionId'
  | 'revision'
  | 'startYear'
  | 'startMonth'
  | 'startDay'
  | 'finishYear'
  | 'finishMonth'
  | 'finishDay'
  | 'reflection'
  | 'assessmentPresence'
  | 'assessmentUnits'
  | 'assessmentMeaningRevision'
>;

const MODES = new Set<ProgressMode>(['scalar_amount', 'cursor_position', 'completed_units']);
const UNITS = new Set<string>(['page', 'chapter', 'episode', 'volume', 'minute', 'percent']);
const STATES = new Set<ProgressState>(['active', 'completed', 'abandoned', 'retired']);

function queryClient(client: Client): Client {
  return { query: client.query.bind(client) };
}

function iso(value: string): string {
  return new Date(value).toISOString();
}

function sessionCursorTime(value: string): string {
  const normalized = iso(value);
  const fractionalMicros = /\.\d{3}(\d{1,3})/.exec(value)?.[1]?.replace(/0+$/, '');
  return fractionalMicros ? normalized.slice(0, -1) + fractionalMicros + 'Z' : normalized;
}

function asMode(value: string): ProgressMode {
  if (MODES.has(value as ProgressMode)) return value as ProgressMode;
  throw new Error(`Unknown progress mode: ${value}`);
}

function asState(value: string): ProgressState {
  if (STATES.has(value as ProgressState)) return value as ProgressState;
  throw new Error(`Unknown progress state: ${value}`);
}

function asSession(row: SessionResult): ProgressSession {
  const additionalMeasures = decodeAdditionalMeasures(row.additionalMeasures);
  const measures =
    row.mode === 'scalar_amount' && additionalMeasures.length > 0
      ? [{ unit: row.unit, total: row.total, amount: row.amount }, ...additionalMeasures]
      : undefined;
  return {
    id: row.id,
    accountId: row.accountId,
    subjectId: row.subjectId,
    versionSubjectId: row.versionSubjectId,
    mode: asMode(row.mode),
    unit: row.unit,
    total: row.total,
    amount: row.amount,
    locator: row.locator,
    position: row.position,
    completedUnitCount: row.completedUnitCount,
    state: asState(row.state),
    revision: row.revision,
    startedAt: iso(row.startedAt),
    completedAt: row.completedAt === null ? null : iso(row.completedAt),
    transactionId: row.transactionId,
    ...(measures === undefined ? {} : { measures }),
  };
}

function readJournalDate(
  year: number | null,
  month: number | null,
  day: number | null,
): ProgressSessionJournalDate | null {
  if (year === null) {
    if (month !== null || day !== null) throw new TypeError('Invalid stored progress journal date');
    return null;
  }
  if (month === null && day !== null) throw new TypeError('Invalid stored progress journal date');
  return {
    year,
    ...(month === null ? {} : { month }),
    ...(day === null ? {} : { day }),
  };
}

function asJournal(row: JournalColumns): ProgressSessionJournal {
  return {
    sessionId: row.sessionId,
    revision: row.revision,
    startDate: readJournalDate(row.startYear, row.startMonth, row.startDay),
    finishDate: readJournalDate(row.finishYear, row.finishMonth, row.finishDay),
    reflection: row.reflection,
    assessment: {
      meaningRevision: row.assessmentMeaningRevision as 1,
      units: row.assessmentUnits,
    } satisfies ProgressSessionJournalAssessment,
  };
}

function decodeAdditionalMeasures(value: unknown): ProgressScalarMeasure[] {
  const decoded = typeof value === 'string' ? JSON.parse(value) : value;
  if (decoded === null || decoded === undefined) return [];
  if (!Array.isArray(decoded) || decoded.length >= 8) throw new TypeError('Invalid stored progress measures');
  return decoded.map((entry) => {
    const measure = entry as Record<string, unknown>;
    if (
      typeof measure !== 'object' ||
      measure === null ||
      Array.isArray(measure) ||
      typeof measure.unit !== 'string' ||
      (measure.amount !== null && typeof measure.amount !== 'string') ||
      (measure.total !== null && typeof measure.total !== 'string')
    )
      throw new TypeError('Invalid stored progress measure');
    return {
      unit: measure.unit as string,
      amount: measure.amount as string | null,
      total: measure.total as string | null,
    };
  });
}

function asChange(row: ChangeResult): ProgressChange {
  const { route: _route, ...change } = row;
  return { ...change, recordedAt: iso(change.recordedAt) };
}

function asUnitRecord(row: UnitResult): ProgressUnitRecord {
  const { route: _route, ...unit } = row;
  return { ...unit, addedAt: iso(unit.addedAt) };
}

function assertMode(mode: string): void {
  if (!MODES.has(mode as ProgressMode)) throw new TypeError('Unknown progress mode');
}

function assertUnit(unit: string, pinned: boolean): void {
  if (typeof unit !== 'string' || (pinned ? unit.length === 0 : !UNITS.has(unit)))
    throw new TypeError('Unknown progress unit');
}

function assertState(state: string): void {
  if (!STATES.has(state as ProgressState)) throw new TypeError('Unknown progress state');
}

function assertLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Page limit must be a positive integer');
}

function assertUnitIds(unitIds: readonly string[]): void {
  if (unitIds.length > MAX_PROGRESS_UNIT_IDS) throw new RangeError('A progress unit write accepts at most 100 ids');
  for (const unitId of unitIds) {
    if (unitId.length < 1 || unitId.length > 128)
      throw new RangeError('A progress unit id must be 1 to 128 characters');
  }
}

function assertCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < 0 || count > 20_000) {
    throw new RangeError('Completed unit count must be an integer from 0 to 20000');
  }
}

export async function insertSession(
  client: Client,
  route: number,
  session: ProgressSessionDraft,
  context: WriteContext,
  pin?: LibraryProfilePin,
  meaningDescriptors?: readonly Readonly<{ mode: ProgressMode; descriptor: LibraryProgressUnitDescriptor }>[],
  sourceTimes?: { startedAt: string; lastChangedAt: string },
): Promise<ProgressSession> {
  assertMode(session.mode);
  const acceptedPin = pin === undefined ? null : decodeLibraryProfilePin(pin);
  assertUnit(session.unit, acceptedPin !== null);
  const row = await sessionInsertPlan({
    route,
    session_id: session.id,
    account_id: session.accountId,
    subject_id: session.subjectId,
    version_subject_id: session.versionSubjectId,
    mode: session.mode,
    unit: session.unit,
    total: session.total,
    time: sourceTimes?.startedAt ?? context.time,
    last_changed_at: sourceTimes?.lastChangedAt ?? context.time,
    transaction_id: context.transactionId,
    library_profile_pin: acceptedPin,
    hosted_source: session.hostedSource ?? null,
    additional_measures: (session.additionalMeasures ?? []).map((measure) => ({
      unit: measure.unit,
      amount: null,
      total: measure.total,
    })),
  }).run(queryClient(client));
  if (!row) throw new Error('Library session insert returned no row');
  if (meaningDescriptors?.length) {
    if (!acceptedPin) throw new TypeError('Accepted progress meaning requires a profile pin');
    const meanings = meaningDescriptors.map(({ mode, descriptor }) => ({
      unit_id: descriptor.id,
      mode,
      dimension: descriptor.dimension ?? null,
      precision: descriptor.precision ?? null,
      minimum: descriptor.minimum ?? null,
      maximum: descriptor.maximum ?? null,
      total_policy: descriptor.totalPolicy ?? null,
      identity_kind: descriptor.identity.kind,
      structure_kind: descriptor.structure.kind,
    }));
    await sessionMeaningInsertPlan(
      { route, sessionId: session.id, pin: JSON.stringify(acceptedPin), meanings: JSON.stringify(meanings) },
      meanings.length,
    ).run(client);
    await sessionMeaningRefreshPlan({ route, sessionId: session.id }).run(client);
  }
  return asSession(row);
}

export async function readSession(client: Client, route: number, sessionId: string): Promise<ProgressSession | null> {
  const row = await sessionReadPlan({ route, session_id: sessionId }).run(queryClient(client));
  if (row && decodeLibraryProfilePin(row.libraryProfilePin) === null) {
    await consumeSessionWork('legacy-profile', sessionProfileMigrationWork(route, row.accountId), () =>
      assertPreProfileLibraryRead(client, row.accountId),
    );
    assertUnit(row.unit, false);
  }
  return row ? asSession(row) : null;
}

export async function readSessionFact(
  client: Client,
  route: number,
  sessionId: string,
): Promise<{ session: ProgressSession; pin: LibraryProfilePin | null; hostedSource?: HostedProgressSource } | null> {
  const row = await sessionReadPlan({ route, session_id: sessionId }).run(queryClient(client));
  return row
    ? {
        session: asSession(row),
        pin: decodeLibraryProfilePin(row.libraryProfilePin),
        ...(row.hostedSource == null
          ? {}
          : { hostedSource: validateHostedProgressSource(row.hostedSource, 'dependency_unavailable') }),
      }
    : null;
}

export async function readSessionJournal(
  client: Client,
  route: number,
  accountId: string,
  sessionId: string,
): Promise<ProgressSessionJournal | null> {
  const row = await sessionJournalReadPlan({
    route,
    account_id: accountId,
    session_id: sessionId,
  }).run(queryClient(client));
  return row ? asJournal(row) : null;
}

export async function lockSessionJournal(
  client: Client,
  route: number,
  accountId: string,
  sessionId: string,
): Promise<(ProgressSessionJournal & { assessmentPresence: string | null }) | null> {
  const row = await sessionJournalLockPlan({
    route,
    account_id: accountId,
    session_id: sessionId,
  }).run(queryClient(client));
  return row ? { ...asJournal(row), assessmentPresence: row.assessmentPresence } : null;
}

export async function updateSessionJournal(
  client: Client,
  route: number,
  accountId: string,
  sessionId: string,
  expectedRevision: number,
  journal: ProgressSessionJournal,
  assessmentPresence?: 'explicit_null' | 'value',
): Promise<ProgressSessionJournal | null> {
  const row = await sessionJournalUpdatePlan({
    route,
    account_id: accountId,
    session_id: sessionId,
    revision: expectedRevision,
    start_year: journal.startDate?.year ?? null,
    start_month: journal.startDate?.month ?? null,
    start_day: journal.startDate?.day ?? null,
    finish_year: journal.finishDate?.year ?? null,
    finish_month: journal.finishDate?.month ?? null,
    finish_day: journal.finishDate?.day ?? null,
    reflection: journal.reflection,
    assessment_units: journal.assessment.units,
    assessment_presence: assessmentPresence ?? null,
    assessment_meaning_revision: journal.assessment.meaningRevision,
  }).run(queryClient(client));
  return row ? asJournal(row) : null;
}

export async function updateSession(
  client: Client,
  route: number,
  sessionId: string,
  revision: number,
  changes: ProgressSessionUpdate,
  context: WriteContext,
  sourceLastChangedAt?: string,
): Promise<ProgressSession> {
  assertState(changes.state);
  assertCount(changes.completedUnitCount);
  const row = await sessionUpdatePlan({
    route,
    session_id: sessionId,
    revision,
    amount: changes.amount,
    locator: changes.locator,
    position: changes.position,
    completed_unit_count: changes.completedUnitCount,
    state: changes.state,
    completed_at: changes.completedAt,
    additional_measures: (changes.measures?.slice(1) ?? []).map(({ unit, amount, total }) => ({ unit, amount, total })),
    time: sourceLastChangedAt ?? context.time,
    transaction_id: context.transactionId,
  }).run(queryClient(client));
  // A missed revision returns no row. `null!` keeps that result while the declared
  // session type stays free of null, which Array.find's miss (undefined) can be compared with.
  return row ? asSession(row) : null!;
}

export async function addUnits(
  client: Client,
  route: number,
  sessionId: string,
  unitIds: readonly string[],
  context: WriteContext,
): Promise<number> {
  assertUnitIds(unitIds);
  const row = await sessionUnitAddPlan({
    route,
    session_id: sessionId,
    unit_ids: [...unitIds],
    time: context.time,
  }).run(queryClient(client));
  return row.added;
}

export async function removeUnits(
  client: Client,
  route: number,
  sessionId: string,
  unitIds: readonly string[],
): Promise<number> {
  assertUnitIds(unitIds);
  const row = await sessionUnitRemovePlan({
    route,
    session_id: sessionId,
    unit_ids: [...unitIds],
  }).run(queryClient(client));
  return row.removed;
}

export async function appendChange(
  client: Client,
  route: number,
  sessionId: string,
  changeNo: number,
  intent: unknown,
  context: WriteContext,
): Promise<ProgressChange> {
  const row = await sessionChangeAppendPlan({
    route,
    session_id: sessionId,
    change_no: changeNo,
    intent: jsonParameter(intent),
    time: context.time,
    transaction_id: context.transactionId,
  }).run(queryClient(client));
  return asChange(row);
}

export async function pageSessions(
  client: Client,
  route: number,
  accountId: string,
  subjectId: string,
  page: ProgressSessionPage,
): Promise<ProgressSession[]> {
  return (await pageSessionsWithCursor(client, route, accountId, subjectId, page)).map(({ session }) => session);
}

export async function pageSessionsWithCursor(
  client: Client,
  route: number,
  accountId: string,
  subjectId: string,
  page: ProgressSessionPage,
): Promise<PositionedSession[]> {
  assertLimit(page.limit);
  const rows = await sessionSubjectPagePlan({
    route,
    account_id: accountId,
    subject_id: subjectId,
    after_started_at: page.after?.startedAt ?? '2026-01-01T00:00:00.000Z',
    after_session_id: page.after?.sessionId ?? '00000000-0000-0000-0000-000000000000',
    has_cursor: page.after !== null,
    limit: Math.min(MAX_PROGRESS_PAGE_SIZE, page.limit),
  }).run(queryClient(client));
  if (rows.some((row) => row.libraryProfilePin === null)) {
    await consumeSessionWork('legacy-profile', sessionProfileMigrationWork(route, accountId), () =>
      assertPreProfileLibraryRead(client, accountId),
    );
    for (const row of rows) if (row.libraryProfilePin === null) assertUnit(row.unit, false);
  }
  return rows.map((row) => ({ session: asSession(row), cursorStartedAt: sessionCursorTime(row.startedAt) }));
}

export async function progressDiscoveryGeneration(client: Client, route: number, accountId: string): Promise<string> {
  const row = await sessionDiscoveryGenerationPlan({ route, account_id: accountId }).run(queryClient(client));
  if (!/^(0|[1-9][0-9]*)$/.test(row.generation)) throw new Error('Invalid progress discovery generation');
  return row.generation;
}

export async function pageProgressDiscovery(
  client: Client,
  route: number,
  accountId: string,
  filter: ProgressDiscoveryFilter,
  after: ProgressDiscoveryAfter | null,
  limit: number,
): Promise<ProgressDiscoveryFact[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PROGRESS_PAGE_SIZE)
    throw new TypeError('Invalid progress discovery limit');
  const hasSubject = filter.subjectId !== undefined;
  const filterKind =
    filter.state !== undefined
      ? hasSubject
        ? 'subject_state'
        : 'state'
      : filter.mode !== undefined
        ? hasSubject
          ? 'subject_mode'
          : 'mode'
        : filter.profileId !== undefined
          ? hasSubject
            ? 'subject_profile'
            : 'profile'
          : hasSubject
            ? 'subject'
            : 'owner';
  const rows = await sessionDiscoveryPagePlan({
    route,
    account_id: accountId,
    subject_id: filter.subjectId ?? null,
    filter_kind: filterKind,
    state_filter: filter.state ?? '',
    mode_filter: filter.mode ?? '',
    profile_filter: filter.profileId ?? '',
    after_started_at: after?.startedAt ?? null,
    after_session_id: after?.sessionId ?? null,
    has_cursor: after !== null,
    limit,
  }).run(queryClient(client));
  if (rows.some((row) => row.libraryProfilePin === null)) {
    await consumeSessionWork('legacy-profile', sessionProfileMigrationWork(route, accountId), () =>
      assertPreProfileLibraryRead(client, accountId),
    );
    for (const row of rows) if (row.libraryProfilePin === null) assertUnit(row.unit, false);
  }
  return rows.map((row) => ({
    session: asSession(row),
    cursorStartedAt: sessionCursorTime(row.startedAt),
    profilePin: decodeLibraryProfilePin(row.libraryProfilePin),
  }));
}

export async function pageUnits(
  client: Client,
  route: number,
  sessionId: string,
  page: ProgressUnitPage,
): Promise<ProgressUnitRecord[]> {
  assertLimit(page.limit);
  const rows = await sessionUnitPagePlan({
    route,
    session_id: sessionId,
    after_unit_id: page.after?.unitId ?? '',
    has_cursor: page.after !== null,
    limit: Math.min(MAX_PROGRESS_PAGE_SIZE, page.limit),
  }).run(queryClient(client));
  return rows.map((row) => asUnitRecord(row));
}

export async function pageChanges(
  client: Client,
  route: number,
  sessionId: string,
  page: ProgressChangePage,
): Promise<ProgressChange[]> {
  assertLimit(page.limit);
  const rows = await sessionChangePagePlan({
    route,
    session_id: sessionId,
    after_change_no: page.after?.changeNo ?? 0,
    has_cursor: page.after !== null,
    limit: Math.min(MAX_PROGRESS_PAGE_SIZE, page.limit),
  }).run(queryClient(client));
  return rows.map((row) => asChange(row));
}
