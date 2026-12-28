import { progressDecimalPattern as decimal } from './progress-decimal-input';
import {
  progressAddressIssue,
  ProgressAddressError,
  type ProgressAddressField,
  type ProgressIndexAddress,
} from './progress-address';
import type { ProgressChoices, ProgressInputRules as ProfileProgressInputRules } from './progress-profile';
import type { ProgressLabelInput } from './progress-label';
import type { KernelClient } from '@rezics/client';
import { safeParse } from 'valibot';
import { hostedProgressSourceSchema, type HostedProgressSource } from '../../continue/hosted-checkpoint-source';
import { prepareExpectedReader, type ExpectedReader } from '../../../session/expected-reader';
import { isNotFound } from '@tanstack/react-router';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../../session/reading-policy';
import type { SessionEnv } from '../../../session/client';
import { prepareSession, viewerCredential } from '../../../session/request';
import { libraryFullQuery, libraryListQuery } from '../../read-query';
import { LibraryReadForbiddenError, readLibraryResult, StaleCursorError } from '../../read-result';
import { subjectOf as presentSubject, type LibraryLabel, type LibrarySubject } from '../../subject-summary';

export const PROGRESS_BATCH_LIMIT = 100;
/** Installed producer cap (`MAX_PROGRESS_MEASURES`); Web never fabricates extra units to fill it. */
export const PROGRESS_MEASURE_CAP = 8;

const routeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const idempotencyKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const unitIdPattern = /^[A-Za-z0-9._:~-]{1,128}$/;
const modes = new Set(['scalar_amount', 'cursor_position', 'completed_units']);

export type ProgressMode = 'scalar_amount' | 'cursor_position' | 'completed_units';
export type ProgressState = 'active' | 'completed' | 'abandoned';

export type NativeProgressSession = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['progressSessions']>['get']>>['data']
>['progressSession'];
/** The current page has no retired-session state; never relabel native retirement as active. */
export function supportedProgressState(state: NativeProgressSession['state']): ProgressState {
  if (state === 'retired') throw new Error('Retired progress sessions are unavailable in this consumer');
  return state;
}
export type NativeProgressPresentation = NonNullable<NativeProgressSession['presentation']>;
type NativeProgressInputRules = Extract<NativeProgressPresentation['recording'], { state: 'supported' }>['inputRules'];
type ProgressInputRules = ProfileProgressInputRules | NativeProgressInputRules;
type NativeDetailOptions = NonNullable<Parameters<ReturnType<KernelClient['progressSessions']>['get']>[0]>;
type NativeDetailQuery = NonNullable<NativeDetailOptions['query']>;
type NativePresentationQuery = NonNullable<NativeDetailQuery['presentation']>;
type NativeDiscoveryGet = KernelClient['progressSessionDiscovery']['get'];
type NativeDiscoveryQuery = NonNullable<NonNullable<Parameters<NativeDiscoveryGet>[0]>['query']>;
type NativeDiscoveryPage = NonNullable<Awaited<ReturnType<NativeDiscoveryGet>>['data']>;
/** Opt in on the existing owner point read, independently of current subject summaries. */
export function nativeProgressPresentationQuery(): { presentation: NativePresentationQuery } {
  return { presentation: 'FULL' };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isLabelLanguage(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== 'string') return false;
  try {
    // The label's own language selects its plural form, so malformed tags must not reach Intl.
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
}

function isCountForms(value: unknown): value is NonNullable<NativeProgressPresentation['unitCountForms']> {
  return (
    isRecord(value) &&
    onlyKeys(value, ['other', 'zero', 'one', 'two', 'few', 'many']) &&
    typeof value.other === 'string' &&
    Object.values(value).every((form) => typeof form === 'string')
  );
}

function isInputRules(value: unknown): value is NativeProgressInputRules {
  return (
    isRecord(value) &&
    onlyKeys(value, ['min', 'max', 'step', 'total']) &&
    (value.min === undefined || typeof value.min === 'string') &&
    (value.max === undefined || typeof value.max === 'string') &&
    typeof value.step === 'string' &&
    (value.total === 'optional' || value.total === 'required' || value.total === 'forbidden')
  );
}

function isRecording(value: unknown): value is NativeProgressPresentation['recording'] {
  if (!isRecord(value)) return false;
  if (value.state === 'unsupported' || value.state === 'unavailable') return onlyKeys(value, ['state']);
  return value.state === 'supported' && onlyKeys(value, ['state', 'inputRules']) && isInputRules(value.inputRules);
}

export function isPresentation(value: unknown): value is NativeProgressPresentation {
  return (
    isRecord(value) &&
    onlyKeys(value, [
      'meaning',
      'unitLabel',
      'unitLabelLanguage',
      'unitCountForms',
      'dimension',
      'structure',
      'recording',
    ]) &&
    (value.meaning === 'known' || value.meaning === 'unknown' || value.meaning === 'unavailable') &&
    (value.unitLabel === undefined || typeof value.unitLabel === 'string') &&
    isLabelLanguage(value.unitLabelLanguage) &&
    (value.unitCountForms === undefined || isCountForms(value.unitCountForms)) &&
    (value.dimension === undefined || typeof value.dimension === 'string') &&
    value.structure === 'unverified' &&
    isRecording(value.recording)
  );
}

/** Decode only the closed native DTO; neither an accepting pin nor an undeclared extension is presentation. */
export function nativeProgressPresentation(
  session: Pick<NativeProgressSession, 'presentation'>,
): NativeProgressPresentation | undefined {
  const presentation: unknown = session.presentation;
  return isPresentation(presentation) ? presentation : undefined;
}

const unavailablePresentation = {
  meaning: 'unavailable',
  structure: 'unverified',
  recording: { state: 'unavailable' },
} as const;

function presentationFields(
  presentation: NativeProgressPresentation,
): Pick<
  ProgressSessionCore,
  'meaning' | 'recordingState' | 'unitLabel' | 'unitLabelLanguage' | 'unitCountForms' | 'dimension' | 'inputRules'
> {
  const { meaning, recording } = presentation;
  return {
    meaning,
    recordingState: recording.state,
    ...(meaning !== 'known'
      ? {}
      : {
          ...(presentation.unitLabel === undefined ? {} : { unitLabel: presentation.unitLabel }),
          ...(presentation.unitLabelLanguage === undefined
            ? {}
            : { unitLabelLanguage: presentation.unitLabelLanguage }),
          ...(presentation.unitCountForms === undefined ? {} : { unitCountForms: presentation.unitCountForms }),
          ...(presentation.dimension === undefined ? {} : { dimension: presentation.dimension }),
        }),
    ...(recording.state !== 'supported'
      ? {}
      : {
          inputRules: {
            ...(recording.inputRules.min === undefined ? {} : { min: recording.inputRules.min }),
            ...(recording.inputRules.max === undefined ? {} : { max: recording.inputRules.max }),
            step: recording.inputRules.step,
            total: recording.inputRules.total,
          },
        }),
  };
}

export type ProgressChange = {
  id: string;
  revision: number;
  createdAt: string;
  action: 'complete' | 'abandon' | null;
  amount: string | null;
  locator: string | null;
  position: string | null;
  add: string[];
  remove: string[];
  measureId?: string;
  cleared?: true;
};

export type ProgressMeasureView = {
  unit: string;
  amount: string | null;
  total: string | null;
  primary: boolean;
  meaning?: 'known' | 'unknown' | 'unavailable';
  recordingState?: 'supported' | 'unsupported' | 'unavailable';
  unitLabel?: string;
  unitLabelLanguage?: string;
  unitCountForms?: NativeProgressPresentation['unitCountForms'];
  dimension?: string;
  inputRules?: ProgressInputRules;
};

export type ProgressSessionCore = Pick<
  ProgressLabelInput,
  'unitLabel' | 'unitLabelLanguage' | 'unitCountForms' | 'dimension'
> & {
  id: string;
  subjectId: string;
  versionSubjectId: string | null;
  mode: ProgressMode;
  unit: string;
  inputRules?: ProgressInputRules;
  meaning?: 'known' | 'unknown' | 'unavailable';
  recordingState?: 'supported' | 'unsupported' | 'unavailable';
  total: string | null;
  amount: string | null;
  locator: string | null;
  position: string | null;
  completedUnitCount: number;
  state: ProgressState;
  revision: number;
  startedAt: string;
  completedAt: string | null;
  subject: LibrarySubject | null;
  versionSubject: LibrarySubject | null;
  measures?: ProgressMeasureView[];
  allowedActions?: {
    open: { allowed: boolean; reason: 'session_not_active' | 'not_authorized' | null };
    edit: { allowed: boolean; reason: 'session_not_active' | 'not_authorized' | null };
    complete: { allowed: boolean; reason: 'session_not_active' | 'not_authorized' | null };
    abandon: { allowed: boolean; reason: 'session_not_active' | 'not_authorized' | null };
  };
};

export type ProgressIndex = {
  signedIn: boolean;
  viewerState?: 'signed_in' | 'signed_out' | 'account_retired' | 'forbidden' | 'unavailable';
  addressIssue?: ProgressAddressField;
  subjectId: string;
  state?: string;
  mode?: string;
  profileId?: string;
  emptyKind?: 'owner-empty' | 'filtered-empty';
  staleContinuation?: boolean;
  /** The coordinate that produced this page. It can differ from the requested cursor after stale recovery. */
  admittedCursor?: string | null;
  cursorRestarted?: boolean;
  selectedSubject: LibrarySubject | null;
  profileChoices?: { value: string; label: string }[];
  progressChoices?: ProgressChoices;
  choicesUnavailable?: boolean;
  sessions: ProgressSessionCore[];
  next: string | null;
  idempotencyKey: string;
};

export type ProgressSessionView = ProgressSessionCore & {
  hostedSource?: HostedProgressSource;
  changes: ProgressChange[];
  changesNext: string | null;
  units: string[];
  unitsNext: string | null;
};

export type ProgressSessionPage =
  | { signedIn: false; idempotencyKey: string }
  | {
      signedIn: true;
      idempotencyKey: string;
      changesCursor?: string;
      unitsCursor?: string;
      session: ProgressSessionView;
    };

export type ProgressFailure = {
  ok: false;
  reason: 'conflict' | 'invalid' | 'unsupported_library_profile' | 'closed' | 'forbidden' | 'unavailable';
  field?: string;
};

export type ProgressSnapshot = {
  id: string;
  revision: number;
  amount: string | null;
  locator: string | null;
  position: string | null;
  completedUnitCount: number;
  state: ProgressState;
  completedAt: string | null;
  total: string | null;
  measures?: readonly { unit: string; amount: string | null; total: string | null }[];
};

export function applyProgressSnapshot<T extends ProgressSessionCore>(current: T, snapshot: ProgressSnapshot): T {
  const { measures: recorded, ...rest } = snapshot;
  const measures = current.measures?.map((measure) => {
    const next = recorded?.find((item) => item.unit === measure.unit);
    return next ? { ...measure, amount: next.amount, total: next.total } : measure;
  });
  return { ...current, ...rest, ...(measures ? { measures } : {}) };
}

export type ProgressStarted = { ok: true; id: string };
export type ProgressRecorded = { ok: true; session: ProgressSnapshot };

type RawSubject = {
  id: string;
  type: string;
  types?: readonly string[];
  label: LibraryLabel;
  cover?: unknown;
} | null;
type RawIntent =
  | { amount: string; measureId?: string }
  | { measureId: string; clear: true }
  | { clear: true }
  | { locator: string; position: string }
  | { add: string[]; remove?: string[] }
  | { remove: string[]; add?: string[] }
  | { action: 'complete' | 'abandon' };
type RawSession = Omit<ProgressSessionCore, 'subject' | 'versionSubject' | 'measures' | 'state'> & {
  state: NativeProgressSession['state'];
  subject?: RawSubject;
  versionSubject?: RawSubject;
  measures?: unknown;
};
type RawChange = { id: string; revision: number; intent: RawIntent; createdAt: string };
type LibraryCall = { data?: unknown; error?: unknown; status?: number };

function isMode(value: string): value is ProgressMode {
  return modes.has(value);
}

function isWritableUnit(value: string): boolean {
  return unitIdPattern.test(value);
}

function isScalarAmount(value: unknown): value is string {
  return typeof value === 'string' && decimal.test(value);
}

export function isNativeMeasure(value: unknown): value is {
  unit: string;
  amount: string | null;
  total: string | null;
  presentation?: NativeProgressPresentation;
} {
  return (
    isRecord(value) &&
    onlyKeys(value, ['unit', 'amount', 'total', 'presentation']) &&
    typeof value.unit === 'string' &&
    isWritableUnit(value.unit) &&
    (value.amount === null || isScalarAmount(value.amount)) &&
    (value.total === null || isScalarAmount(value.total)) &&
    (value.presentation === undefined || isPresentation(value.presentation))
  );
}

function presentMeasures(raw: unknown, primaryUnit: string): ProgressMeasureView[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const measures: ProgressMeasureView[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (measures.length >= PROGRESS_MEASURE_CAP || !isNativeMeasure(item) || seen.has(item.unit)) continue;
    seen.add(item.unit);
    measures.push({
      unit: item.unit,
      amount: item.amount,
      total: item.total,
      primary: measures.length === 0,
      ...(item.presentation ? presentationFields(item.presentation) : {}),
    });
  }
  if (measures.length === 0) return undefined;
  if (measures[0]) measures[0].primary = measures[0].unit === primaryUnit;
  return measures;
}

function subjectOf(subject: RawSubject | undefined): LibrarySubject | null {
  return presentSubject(subject);
}

function presentSession(
  session: RawSession,
  presentation?: NativeProgressPresentation | typeof unavailablePresentation,
): ProgressSessionCore {
  const measures = presentMeasures(session.measures, session.unit);
  return {
    id: session.id,
    subjectId: session.subjectId,
    versionSubjectId: session.versionSubjectId,
    mode: session.mode,
    unit: session.unit,
    ...(presentation
      ? presentationFields(presentation)
      : {
          ...(session.unitLabel === undefined ? {} : { unitLabel: session.unitLabel }),
          ...(session.unitLabelLanguage === undefined ? {} : { unitLabelLanguage: session.unitLabelLanguage }),
          ...(session.unitCountForms === undefined ? {} : { unitCountForms: session.unitCountForms }),
          ...(session.dimension === undefined ? {} : { dimension: session.dimension }),
        }),
    total: session.total,
    amount: session.amount,
    locator: session.locator,
    position: session.position,
    completedUnitCount: session.completedUnitCount,
    state: supportedProgressState(session.state),
    revision: session.revision,
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    subject: subjectOf(session.subject),
    versionSubject: subjectOf(session.versionSubject),
    ...(measures ? { measures } : {}),
  };
}

function presentChange(change: RawChange): ProgressChange {
  const intent = change.intent;
  return {
    id: change.id,
    revision: change.revision,
    createdAt: change.createdAt,
    action: 'action' in intent ? intent.action : null,
    amount: 'amount' in intent ? intent.amount : null,
    locator: 'locator' in intent ? intent.locator : null,
    position: 'position' in intent ? intent.position : null,
    add: 'add' in intent && intent.add ? [...intent.add] : [],
    remove: 'remove' in intent && intent.remove ? [...intent.remove] : [],
    ...('measureId' in intent && typeof intent.measureId === 'string' ? { measureId: intent.measureId } : {}),
    ...('clear' in intent && intent.clear === true ? { cleared: true as const } : {}),
  };
}

function snapshotOf(session: RawSession): ProgressSnapshot {
  const measures = presentMeasures(session.measures, session.unit);
  return {
    id: session.id,
    revision: session.revision,
    amount: session.amount,
    locator: session.locator,
    position: session.position,
    completedUnitCount: session.completedUnitCount,
    state: supportedProgressState(session.state),
    completedAt: session.completedAt,
    total: session.total,
    ...(measures
      ? { measures: measures.map((measure) => ({ unit: measure.unit, amount: measure.amount, total: measure.total })) }
      : {}),
  };
}

function callStatus(result: { status?: number; error?: unknown }): number {
  if (typeof result.status === 'number') return result.status;
  if (typeof result.error === 'object' && result.error !== null && 'status' in result.error) {
    const status = result.error.status;
    if (typeof status === 'number') return status;
  }
  return 0;
}

function callBody(error: unknown): unknown {
  if (typeof error !== 'object' || error === null || !('value' in error)) return error;
  return error.value;
}

function failure(status: number, body: unknown): ProgressFailure {
  if (isPlatformClosedProblem(status, body)) return { ok: false, reason: 'closed' };
  if (
    status === 422 &&
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    body.code === 'unsupported_library_profile'
  )
    return { ok: false, reason: 'unsupported_library_profile' };
  if (status === 409) return { ok: false, reason: 'conflict' };
  if (status === 400 || status === 422) {
    const field =
      typeof body === 'object' && body !== null && 'field' in body && typeof body.field === 'string'
        ? body.field
        : undefined;
    return { ok: false, reason: 'invalid', ...(field === undefined ? {} : { field }) };
  }
  if (status === 401 || status === 403 || status === 404) return { ok: false, reason: 'forbidden' };
  return { ok: false, reason: 'unavailable' };
}

function writeHeaders(authorization: string, key: string): { 'idempotency-key': string } {
  return { authorization, 'idempotency-key': JSON.stringify(key) } as { 'idempotency-key': string };
}

function readAddressData<T>(result: LibraryCall, field: ProgressAddressField): T {
  const problem = callBody(result.error);
  if (
    callStatus(result) === 400 &&
    typeof problem === 'object' &&
    problem !== null &&
    'code' in problem &&
    problem.code === 'invalid_cursor'
  )
    throw new ProgressAddressError(field);
  return readData<T>(result);
}

function readData<T>(result: LibraryCall): T {
  return readLibraryResult(result as { data?: T | null; error?: unknown; status?: number });
}

/** One batch of opaque unit ids, in the order given. More than one hundred is refused before a write. */
export function parseUnitBatch(
  value: string,
): { ok: true; ids: string[] } | { ok: false; reason: 'limit' | 'invalid' } {
  const ids = value.split(/[\s,]+/).filter((part) => part.length > 0);
  if (ids.length > PROGRESS_BATCH_LIMIT) return { ok: false, reason: 'limit' };
  if (ids.length === 0) return { ok: false, reason: 'invalid' };
  const seen = new Set<string>();
  for (const id of ids) {
    if (!unitIdPattern.test(id) || seen.has(id)) return { ok: false, reason: 'invalid' };
    seen.add(id);
  }
  return { ok: true, ids };
}

async function bearer(request: Request, env: Partial<SessionEnv>): Promise<string | null> {
  if (await prepareSession(request, env)) return null;
  return viewerCredential(request);
}

type ProgressIndexPage = { sessions: ProgressSessionCore[]; next: string | null; signedOut?: true };

async function readList(
  client: KernelClient,
  subjectId: string,
  authorization: string,
  cursor?: string,
): Promise<ProgressIndexPage> {
  const result = await client.progressSessions.get({
    query: { ...libraryListQuery(cursor), subjectId },
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  const page = readAddressData<{ progressSessions: RawSession[]; next: string | null }>(result, 'cursor');
  if (page.next !== null && progressAddressIssue({ cursor: page.next }))
    throw new Error('Native progress index returned an invalid cursor');
  return { sessions: page.progressSessions.map((session) => presentSession(session)), next: page.next };
}

export async function readProgressDiscovery(
  client: KernelClient,
  filter: Omit<ProgressIndexAddress, 'cursor'>,
  authorization: string,
  cursor?: string,
): Promise<ProgressIndexPage> {
  const { subjectId, state, mode, profileId } = filter;
  if (state !== undefined && state !== 'active' && state !== 'completed' && state !== 'abandoned')
    throw new ProgressAddressError('state');
  if (mode !== undefined && !isMode(mode)) throw new ProgressAddressError('mode');
  const query: NativeDiscoveryQuery = {
    limit: 20,
    ...(subjectId === undefined ? {} : { subjectId }),
    ...(state === undefined ? {} : { state }),
    ...(mode === undefined ? {} : { mode }),
    ...(profileId === undefined ? {} : { profileId }),
    ...(cursor === undefined ? {} : { cursor }),
  };
  const result = await client.progressSessionDiscovery.get({
    query,
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  // Authentication no longer admits the prepared credential, regardless of why it became invalid.
  if (callStatus(result) === 401) return { sessions: [], next: null, signedOut: true };
  const page = readAddressData<NativeDiscoveryPage>(result, 'cursor');
  if (
    page.viewerState !== 'signed_in' ||
    !Array.isArray(page.progressSessions) ||
    (page.next !== null && (typeof page.next !== 'string' || progressAddressIssue({ cursor: page.next })))
  )
    throw new Error('Native progress discovery returned an invalid page');
  return {
    sessions: page.progressSessions
      .filter((session) => session.state !== 'retired')
      .map((session) => ({
        ...presentSession(session, nativeProgressPresentation(session) ?? unavailablePresentation),
        allowedActions: session.allowedActions,
      })),
    next: page.next,
  };
}

async function readIndexList(read: (cursor?: string) => Promise<ProgressIndexPage>, cursor?: string) {
  try {
    return {
      page: await read(cursor),
      admittedCursor: cursor ?? null,
      restarted: false,
    };
  } catch (error) {
    if (!(error instanceof StaleCursorError) || !cursor) throw error;
  }
  return {
    page: await read(),
    admittedCursor: null,
    restarted: true,
  };
}

/** Resolve the one subject named by the page when no listed session embeds it. */
async function readSelectedSubject(client: KernelClient, subjectId: string, authorization: string) {
  const result = await client.subjects({ id: subjectId }).get({
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  const status = callStatus(result);
  const problem = callBody(result.error);
  if (
    status === 404 &&
    typeof problem === 'object' &&
    problem !== null &&
    'code' in problem &&
    problem.code === 'not_found'
  )
    return null;
  const body = readData<{
    subject: { id: string; type: string };
    summary?: { id: string; type: string; types?: readonly string[]; label?: LibraryLabel; cover?: unknown } | null;
  }>(result);
  const summary = body.summary;
  return presentSubject({
    id: summary?.id ?? body.subject.id,
    type: summary?.type ?? body.subject.type,
    ...(summary?.types === undefined ? {} : { types: summary.types }),
    label: summary?.label ?? null,
    cover: summary?.cover ?? null,
  });
}

async function readOne(client: KernelClient, sessionId: string, authorization: string) {
  const query = { ...libraryFullQuery(), ...nativeProgressPresentationQuery() };
  const result = await client.progressSessions({ sessionId }).get({
    query,
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  return readLibraryResult(result).progressSession;
}

// A write changes the discovery generation. Reopen the reviewed session by ID without paging its history.
export async function readProgressSessionCore(client: KernelClient, sessionId: string, authorization: string) {
  const session = await readOne(client, sessionId, authorization);
  if (session.id !== sessionId || session.state !== 'active') throw new StaleCursorError();
  return presentSession(session, nativeProgressPresentation(session) ?? unavailablePresentation);
}

async function readChanges(client: KernelClient, sessionId: string, authorization: string, cursor?: string) {
  const result = await client.progressSessions({ sessionId }).changes.get({
    query: libraryListQuery(cursor),
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  return readAddressData<{ changes: RawChange[]; next: string | null }>(result, 'changes');
}

async function readUnits(client: KernelClient, sessionId: string, authorization: string, cursor?: string) {
  const result = await client.progressSessions({ sessionId }).completedUnits.get({
    query: libraryListQuery(cursor),
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  return readAddressData<{ completedUnits: string[]; next: string | null }>(result, 'units');
}

/** Read one native page for the exact predicate, restarting only a stale continuation. */
export async function loadProgressIndex(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  input: ProgressIndexAddress,
): Promise<ProgressIndex> {
  const authorization = await bearer(request, env);
  const idempotencyKey = crypto.randomUUID();
  const { cursor, ...filter } = input;
  const subjectId = filter.subjectId ?? '';
  const empty = {
    ...filter,
    subjectId,
    selectedSubject: null,
    sessions: [],
    next: null,
    idempotencyKey,
  };
  const addressIssue = progressAddressIssue(input);
  if (!authorization || addressIssue) {
    return {
      ...empty,
      signedIn: authorization !== null,
      viewerState: authorization ? 'signed_in' : 'signed_out',
      ...(addressIssue ? { addressIssue, emptyKind: 'filtered-empty' } : {}),
    };
  }
  const typedFilter = filter.state !== undefined || filter.mode !== undefined || filter.profileId !== undefined;
  const discovery = !subjectId || typedFilter;
  const read = discovery
    ? (position?: string) => readProgressDiscovery(client, filter, authorization, position)
    : (position?: string) => readList(client, subjectId, authorization, position);
  let index: Awaited<ReturnType<typeof readIndexList>>;
  try {
    index = await readIndexList(read, cursor);
  } catch (error) {
    if (error instanceof LibraryReadForbiddenError) return { ...empty, signedIn: true, viewerState: 'forbidden' };
    if (error instanceof ProgressAddressError || (!discovery && isNotFound(error)))
      return {
        ...empty,
        signedIn: true,
        addressIssue: error instanceof ProgressAddressError ? error.field : 'subjectId',
      };
    if (discovery && error instanceof StaleCursorError) return { ...empty, signedIn: true, staleContinuation: true };
    if (discovery && !isPlatformClosedError(error)) return { ...empty, signedIn: true, viewerState: 'unavailable' };
    throw error;
  }
  const { sessions, next, signedOut } = index.page;
  if (signedOut) return { ...empty, signedIn: true, viewerState: 'signed_out' };
  let selectedSubject = sessions.find((session) => session.subjectId === subjectId)?.subject ?? null;
  if (subjectId && !selectedSubject) {
    if (!discovery) selectedSubject = await readSelectedSubject(client, subjectId, authorization);
    else if (sessions.length === 0)
      selectedSubject = await readSelectedSubject(client, subjectId, authorization).catch((error: unknown) => {
        if (isPlatformClosedError(error)) throw error;
        return null;
      });
  }
  return {
    ...filter,
    signedIn: true,
    subjectId,
    ...(discovery ? { viewerState: 'signed_in' } : {}),
    ...(discovery && sessions.length === 0
      ? { emptyKind: subjectId || typedFilter ? 'filtered-empty' : 'owner-empty' }
      : {}),
    selectedSubject,
    sessions,
    next,
    admittedCursor: index.admittedCursor,
    cursorRestarted: index.restarted,
    idempotencyKey,
  };
}

/** One session, one changes page and one completed-units page, started together after the credential read. */
export async function loadProgressSession(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  input: { id: string; changes?: string; units?: string },
): Promise<ProgressSessionPage> {
  const issue = progressAddressIssue(input);
  if (issue) throw new ProgressAddressError(issue);
  const authorization = await bearer(request, env);
  const idempotencyKey = crypto.randomUUID();
  if (!authorization) return { signedIn: false, idempotencyKey };
  const [session, changesResult, unitsResult] = await Promise.all([
    readOne(client, input.id, authorization),
    readChanges(client, input.id, authorization, input.changes).then(
      (page) => ({ stale: false as const, page }),
      (error: unknown) => {
        if (error instanceof StaleCursorError) return { stale: true as const };
        throw error;
      },
    ),
    readUnits(client, input.id, authorization, input.units).then(
      (page) => ({ stale: false as const, page }),
      (error: unknown) => {
        if (error instanceof StaleCursorError) return { stale: true as const };
        throw error;
      },
    ),
  ]);
  const changes = changesResult.stale ? await readChanges(client, input.id, authorization) : changesResult.page;
  const units = unitsResult.stale ? await readUnits(client, input.id, authorization) : unitsResult.page;
  const source = safeParse(hostedProgressSourceSchema, session.hostedSource);
  return {
    signedIn: true,
    idempotencyKey,
    ...(input.changes && !changesResult.stale ? { changesCursor: input.changes } : {}),
    ...(input.units && !unitsResult.stale ? { unitsCursor: input.units } : {}),
    session: {
      ...presentSession(session, nativeProgressPresentation(session) ?? unavailablePresentation),
      ...(source.success ? { hostedSource: source.output } : {}),
      changes: changes.changes.map(presentChange),
      changesNext: changes.next,
      units: units.completedUnits,
      unitsNext: units.next,
    },
  };
}

export type ProgressMeasureDraft = { unit: string; total?: string };

function additionalMeasureBody(input: ProgressStartInput): { unit: string; total?: string }[] | false {
  if (input.additionalMeasures === undefined) return [];
  if (input.mode !== 'scalar_amount') return false;
  if (input.additionalMeasures.length === 0 || input.additionalMeasures.length > PROGRESS_MEASURE_CAP - 1) return false;
  const seen = new Set<string>([input.unit]);
  const measures: { unit: string; total?: string }[] = [];
  for (const measure of input.additionalMeasures) {
    const total = measure.total?.trim() ?? '';
    if (!isWritableUnit(measure.unit) || seen.has(measure.unit) || (total !== '' && !decimal.test(total))) return false;
    seen.add(measure.unit);
    measures.push(total ? { unit: measure.unit, total } : { unit: measure.unit });
  }
  return measures;
}

export type ProgressStartInput = {
  subjectId: string;
  versionSubjectId?: string;
  mode: string;
  unit: string;
  total?: string;
  additionalMeasures?: ProgressMeasureDraft[];
  idempotencyKey: string;
};

/** Starts one session; the kernel validates the pair and its total policy against the current profile. */
export async function startProgress(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  input: ProgressStartInput,
  hosted?: { source: HostedProgressSource; expected: ExpectedReader },
): Promise<ProgressStarted | ProgressFailure> {
  const authorization = hosted
    ? await prepareExpectedReader(request, env, hosted.expected)
    : await bearer(request, env);
  if (!authorization) return { ok: false, reason: 'forbidden' };
  const total = input.total?.trim() ?? '';
  const additional = additionalMeasureBody(input);
  if (
    !routeId.test(input.subjectId) ||
    (input.versionSubjectId !== undefined && !routeId.test(input.versionSubjectId)) ||
    !isMode(input.mode) ||
    !isWritableUnit(input.unit) ||
    !idempotencyKeyPattern.test(input.idempotencyKey) ||
    (total !== '' && !decimal.test(total)) ||
    additional === false
  )
    return { ok: false, reason: 'invalid' };
  try {
    const result = await client.progressSessions.post(
      {
        subjectId: input.subjectId,
        ...(input.versionSubjectId === undefined ? {} : { versionSubjectId: input.versionSubjectId }),
        mode: input.mode,
        unit: input.unit,
        ...(total ? { total } : {}),
        ...(additional && additional.length ? { additionalMeasures: additional } : {}),
        ...(hosted ? { hostedSource: hosted.source } : {}),
      },
      { headers: writeHeaders(authorization, input.idempotencyKey) },
    );
    const status = callStatus(result);
    if (status >= 400 || result.error || !result.data?.progressSession) return failure(status, callBody(result.error));
    return { ok: true, id: result.data.progressSession.id };
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}

export type ProgressRecordInput = {
  sessionId: string;
  revision: number;
  idempotencyKey: string;
  measureId?: string;
  clear?: true;
  amount?: string;
  locator?: string;
  position?: string;
  add?: string[];
  remove?: string[];
};

type RecordBody =
  | { revision: number; measureId?: string; clear: true }
  | { revision: number; measureId?: string; amount: string }
  | { revision: number; locator: string; position: string }
  | { revision: number; add: string[]; remove?: string[] }
  | { revision: number; remove: string[] };

function addressed(input: ProgressRecordInput): { measureId: string } | Record<string, never> | null {
  if (input.measureId === undefined) return {};
  return isWritableUnit(input.measureId) ? { measureId: input.measureId } : null;
}

function recordBody(input: ProgressRecordInput): RecordBody | null {
  if (!routeId.test(input.sessionId) || !Number.isSafeInteger(input.revision) || input.revision < 0) return null;
  if (!idempotencyKeyPattern.test(input.idempotencyKey)) return null;
  const target = addressed(input);
  if (!target) return null;
  const clear = input.clear !== undefined;
  const amount = input.amount !== undefined;
  const cursor = input.locator !== undefined || input.position !== undefined;
  const batch = input.add !== undefined || input.remove !== undefined;
  if ([clear, amount, cursor, batch].filter(Boolean).length !== 1) return null;
  if (input.measureId !== undefined && (cursor || batch)) return null;
  if (clear) return input.clear === true ? { revision: input.revision, ...target, clear: true } : null;
  if (input.amount !== undefined) {
    if (!decimal.test(input.amount)) return null;
    return { revision: input.revision, ...target, amount: input.amount };
  }
  if (cursor) {
    if (
      typeof input.locator !== 'string' ||
      input.locator.length === 0 ||
      input.locator.length > 256 ||
      typeof input.position !== 'string' ||
      !decimal.test(input.position)
    )
      return null;
    return { revision: input.revision, locator: input.locator, position: input.position };
  }
  // A single historical intent can contain both directions. The native limit and uniqueness span both.
  const count = (input.add?.length ?? 0) + (input.remove?.length ?? 0);
  if (!count || count > PROGRESS_BATCH_LIMIT || input.add?.length === 0 || input.remove?.length === 0) return null;
  const seen = new Set<string>();
  for (const id of [...(input.add ?? []), ...(input.remove ?? [])]) {
    if (!unitIdPattern.test(id) || seen.has(id)) return null;
    seen.add(id);
  }
  if (input.add) return { revision: input.revision, add: input.add, ...(input.remove ? { remove: input.remove } : {}) };
  if (input.remove) return { revision: input.revision, remove: input.remove };
  return null;
}

async function recorded(result: {
  data?: { progressSession?: RawSession } | null;
  error?: unknown;
  status?: number;
}): Promise<ProgressRecorded | ProgressFailure> {
  const status = callStatus(result);
  const session = result.data?.progressSession;
  if (status >= 400 || result.error || !session) return failure(status, callBody(result.error));
  return { ok: true, session: snapshotOf(session) };
}

/** Records the mode's one intent. A stale revision is a conflict and does not change the session. */
export async function recordProgress(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  input: ProgressRecordInput,
): Promise<ProgressRecorded | ProgressFailure> {
  const authorization = await bearer(request, env);
  if (!authorization) return { ok: false, reason: 'forbidden' };
  const body = recordBody(input);
  if (!body) return { ok: false, reason: 'invalid' };
  try {
    const result = await client.progressSessions({ sessionId: input.sessionId }).$record.post(body, {
      headers: writeHeaders(authorization, input.idempotencyKey),
    });
    return recorded(result);
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}

export type ProgressFinishInput = {
  sessionId: string;
  action: 'complete' | 'abandon';
  revision: number;
  idempotencyKey: string;
};

/** Completes or abandons the session the person confirmed, using the revision they read. */
export async function finishProgress(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  input: ProgressFinishInput,
): Promise<ProgressRecorded | ProgressFailure> {
  const authorization = await bearer(request, env);
  if (!authorization) return { ok: false, reason: 'forbidden' };
  if (
    !routeId.test(input.sessionId) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 0 ||
    !idempotencyKeyPattern.test(input.idempotencyKey) ||
    (input.action !== 'complete' && input.action !== 'abandon')
  )
    return { ok: false, reason: 'invalid' };
  const headers = writeHeaders(authorization, input.idempotencyKey);
  const body = { revision: input.revision };
  try {
    const result =
      input.action === 'complete'
        ? await client.progressSessions({ sessionId: input.sessionId }).$complete.post(body, { headers })
        : await client.progressSessions({ sessionId: input.sessionId }).$abandon.post(body, { headers });
    return recorded(result);
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}
