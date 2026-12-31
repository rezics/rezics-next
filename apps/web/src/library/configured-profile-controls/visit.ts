import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../session/reading-policy';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential, sessionSubject } from '../../session/request';
import type { Release } from '../../subject/definitions';
import { libraryFullQuery } from '../read-query';
import { LibraryReadForbiddenError, StaleCursorError } from '../read-result';
import type { CopyItem, CopiesPageData } from '../copies-read';
import { loadCopiesPage } from '../copies-read';
import { copiesSubjectId } from '../copies-query';
import {
  readProgressDiscovery,
  readProgressSessionCore,
  type ProgressMode,
  type ProgressSessionCore,
} from '../activity/progress/progress-reads';
import { progressAddressId, ProgressAddressError } from '../activity/progress/progress-address';
import { isNotFound } from '@tanstack/react-router';
import { libraryChoices, libraryStateLabel, type LibraryChoices } from '../profiles';
import { m } from '../../paraglide/messages.js';
import {
  entryMeaning,
  readConfiguredProfileCapabilities,
  type ConfiguredProfileCapabilities,
  type MangaLibraryIdentity,
} from './capabilities';
import { emptyVisitWork, finishVisitWork, observeLibraryWork, type VisitWork } from './cost';
import type { CopyProfile } from '../copies-profiles';
import type { ManualProgressMeasure } from '../profiles';
import type { ProgressInputRules } from '../activity/progress/progress-profile';

export type VisitEntry =
  | { meaning: 'unsupported' }
  | { meaning: 'absent' }
  | {
      meaning: 'current' | 'historical';
      subjectId: string;
      state: string;
      label: string;
      revision: number;
      incarnationId?: string | null;
    };

export type VisitProgressSession = {
  id: string;
  revision: number;
  amount: string | null;
  total: string | null;
  unit: string;
  mode: ProgressMode;
  state: ProgressSessionCore['state'];
  meaning: 'known' | 'unknown' | 'unavailable';
  canOpen: boolean;
  canEdit: boolean;
  recordingState: 'supported' | 'unsupported' | 'unavailable';
  unitLabel?: string;
};

export type VisitProgress =
  | { meaning: 'unsupported' }
  | {
      meaning: 'absent';
      measure: ManualProgressMeasure;
      rules: ProgressInputRules;
      session?: VisitProgressSession;
    }
  | {
      meaning: 'zero' | 'recorded' | 'historical';
      measure: ManualProgressMeasure;
      rules: ProgressInputRules;
      session: VisitProgressSession;
    };

export type VisitCopies = {
  items: CopyItem[];
  next: string | null;
  addKey: string;
  profile: CopyProfile;
  requestedCursor: string | null;
  cursorRestarted?: boolean;
};

export type ConfiguredLibraryVisit =
  | { state: 'signed-out'; work: VisitWork }
  | { state: 'refused'; work: VisitWork }
  | { state: 'unavailable'; work: VisitWork; closed?: boolean; restartProgress?: boolean }
  | {
      state: 'unsupported';
      identity: MangaLibraryIdentity | null;
      work: VisitWork;
      viewer: string;
      csrfToken: string | null;
    }
  | {
      state: 'ready';
      identity: MangaLibraryIdentity | null;
      capabilities: Extract<ConfiguredProfileCapabilities, { state: 'ready' }>;
      entry: VisitEntry;
      progress: VisitProgress | { meaning: 'more'; next: string; unit: string };
      copies: VisitCopies;
      viewer: string;
      csrfToken: string | null;
      work: VisitWork;
    };

export type ConfiguredVisitInput = {
  subjectId: string;
  type: string;
  locale: string;
  copyCursor?: string;
  sessionCursor?: string;
  sessionId?: string;
  sessionUnit?: string;
  scope?: 'copies' | 'progress';
};

function problemBody(error: unknown): unknown {
  if (!error || typeof error !== 'object') return undefined;
  return 'value' in error ? (error as { value: unknown }).value : error;
}

function presentEntry(
  release: Release,
  type: string,
  locale: string,
  choices: LibraryChoices | undefined,
  row: { subjectId: string; state: string; revision: number; incarnationId?: string | null } | null,
): VisitEntry {
  if (!row) return { meaning: 'absent' };
  const meaning = entryMeaning(choices, row.state);
  return {
    meaning: meaning === 'absent' ? 'current' : meaning,
    subjectId: row.subjectId,
    state: row.state,
    label: libraryStateLabel(release, type, row.state, locale)?.text ?? m.library_other(),
    revision: row.revision,
    ...(row.incarnationId === undefined ? {} : { incarnationId: row.incarnationId }),
  };
}

function presentProgress(
  capabilities: Extract<ConfiguredProfileCapabilities, { state: 'ready' }>,
  page: Awaited<ReturnType<typeof readProgressDiscovery>>,
): Extract<ConfiguredLibraryVisit, { state: 'ready' }>['progress'] {
  const measure = capabilities.measure;
  if (!measure) return { meaning: 'unsupported' };
  const unit = measure.unit.id;
  const match = page.sessions.find(
    (item) => item.mode === measure.mode && (item.unit === unit || item.measures?.some((value) => value.unit === unit)),
  );
  if (!match) {
    if (page.next) return { meaning: 'more', next: page.next, unit };
    return { meaning: 'absent', measure, rules: capabilities.measureRules };
  }
  const value = match.unit === unit ? match : match.measures!.find((item) => item.unit === unit)!;
  const session: VisitProgressSession = {
    id: match.id,
    revision: match.revision,
    amount: value.amount,
    total: value.total,
    unit,
    mode: match.mode,
    state: match.state,
    meaning: value.meaning ?? 'unavailable',
    canOpen: match.allowedActions?.open.allowed !== false,
    canEdit: match.allowedActions?.edit.allowed !== false,
    recordingState: value.recordingState ?? 'unavailable',
    ...(value.unitLabel === undefined ? {} : { unitLabel: value.unitLabel }),
  };
  if (session.meaning !== 'known') return { meaning: 'historical', measure, rules: capabilities.measureRules, session };
  if (session.amount === null) return { meaning: 'absent', measure, rules: capabilities.measureRules, session };
  return {
    meaning: session.amount === '0' ? 'zero' : 'recorded',
    measure,
    rules: capabilities.measureRules,
    session,
  };
}

async function readEntry(
  client: KernelClient,
  subjectId: string,
  authorization: string,
): Promise<
  | { status: 'absent' }
  | { status: 'refused' }
  | { status: 'ok'; entry: { subjectId: string; state: string; revision: number; incarnationId?: string | null } }
> {
  const result = await client.libraryEntries({ subjectId }).get({
    query: libraryFullQuery(),
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  const body = problemBody(result.error);
  if (isPlatformClosedProblem(result.status, body)) throw Object.assign(new Error('closed'), { closed: true });
  if (result.status === 404) return { status: 'absent' };
  if (result.status === 401 || result.status === 403) return { status: 'refused' };
  if (result.error || !result.data || !('libraryEntry' in result.data)) throw new Error('Invalid Library entry');
  const entry = (
    result.data as {
      libraryEntry: { subjectId: string; state: string; revision: number; incarnationId?: string | null };
    }
  ).libraryEntry;
  if (!entry || entry.subjectId !== subjectId) throw new Error('Unexpected Library entry');
  return { status: 'ok', entry };
}

function copiesFromPage(page: CopiesPageData, profile: CopyProfile): VisitCopies {
  return {
    items: page.copies,
    next: page.next,
    addKey: page.addKey,
    profile,
    requestedCursor: page.requestedCursor ?? null,
    ...(page.cursorRestarted ? { cursorRestarted: true } : {}),
  };
}

/**
 * One exact profiled Subject visit: current profile, addressed entry and the requested native pages.
 * Unrelated owner rows are never listed; work is the recorded native calls and the projected page.
 */
export async function loadConfiguredLibraryVisit(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: ConfiguredVisitInput,
  release: Release | undefined,
): Promise<ConfiguredLibraryVisit> {
  const calls: string[] = [];
  const observed = observeLibraryWork(client, (name) => {
    calls.push(name);
  });
  const capabilities = readConfiguredProfileCapabilities(
    release,
    input.type,
    input.locale,
    input.sessionId && input.sessionUnit ? new Set([input.sessionUnit]) : undefined,
  );
  const workFor = (projection: unknown, rows = 0) =>
    finishVisitWork(calls, capabilities.state === 'ready' ? capabilities.admittedFields : 0, rows, projection);

  if (await prepareSession(request, sessionEnv)) return { state: 'refused', work: emptyVisitWork() };
  const authorization = viewerCredential(request);
  const viewer = sessionSubject(request);
  if (!authorization || !viewer) return { state: 'signed-out', work: emptyVisitWork() };
  const csrfToken = request.headers.get('x-csrf-token');
  const subjectId = copiesSubjectId(input.subjectId);
  if (!subjectId) return { state: 'unavailable', work: emptyVisitWork() };

  if (capabilities.state === 'unavailable') return { state: 'unavailable', work: workFor({ viewer }) };
  if (capabilities.state === 'unsupported') {
    return {
      state: 'unsupported',
      identity: capabilities.identity,
      work: workFor({ viewer, identity: capabilities.identity }),
      viewer,
      csrfToken,
    };
  }

  const choices = release ? libraryChoices(release, input.type) : undefined;
  // A copy-only profile must not depend on access to entry state or progress.
  const copiesOnly = !!choices?.copyKinds.length && !choices.states.length && !choices.progress.length;
  if (copiesOnly && input.scope === 'progress')
    return { state: 'unsupported', identity: capabilities.identity, work: workFor({ viewer }), viewer, csrfToken };
  if (
    (input.sessionCursor || input.sessionId) &&
    (!capabilities.measure ||
      input.sessionUnit !== capabilities.measure.unit.id ||
      (input.sessionId && (input.sessionCursor || !progressAddressId.test(input.sessionId))))
  )
    return { state: 'unavailable', restartProgress: true, work: workFor({ viewer }) };
  try {
    const [entryResult, copiesPage, sessionsPage] = await Promise.all([
      copiesOnly ? null : readEntry(observed, subjectId, authorization),
      input.scope === 'progress'
        ? null
        : loadCopiesPage(observed, request, sessionEnv, {
            subjectId,
            ...(input.copyCursor ? { cursor: input.copyCursor } : {}),
          }),
      !capabilities.measure || input.scope === 'copies'
        ? { sessions: [], next: null }
        : input.sessionId
          ? readProgressSessionCore(observed, input.sessionId, authorization).then((session) => ({
              sessions: [session],
              next: null,
            }))
          : readProgressDiscovery(observed, { subjectId, state: 'active' }, authorization, input.sessionCursor),
    ]);
    if (
      ('signedOut' in sessionsPage && sessionsPage.signedOut) ||
      entryResult?.status === 'refused' ||
      copiesPage?.inventoryState === 'forbidden' ||
      copiesPage?.signedIn === false
    )
      return { state: 'refused', work: workFor({ viewer }) };
    if (copiesPage?.inventoryState === 'unavailable') return { state: 'unavailable', work: workFor({ viewer }) };
    if (
      sessionsPage.sessions.some((item) => item.subjectId !== subjectId || item.state !== 'active') ||
      sessionsPage.next === input.sessionCursor
    )
      return { state: 'unavailable', work: workFor({ viewer }) };
    const entry: VisitEntry = entryResult
      ? presentEntry(
          release!,
          input.type,
          input.locale,
          choices,
          entryResult.status === 'ok' ? entryResult.entry : null,
        )
      : { meaning: 'unsupported' };
    // A game may have a percent session without minutes. Reuse the active page and its exact units
    // before offering Start. A point refresh stays on the reviewed unit even if the session has several.
    let active = capabilities;
    if (capabilities.measure && sessionsPage.sessions.length && !input.sessionId) {
      const units = new Set<string>();
      for (const session of sessionsPage.sessions) {
        if (session.mode !== capabilities.measure.mode) continue;
        units.add(session.unit);
        for (const measure of session.measures ?? []) units.add(measure.unit);
      }
      if (units.size && !units.has(capabilities.measure.unit.id)) {
        const match = readConfiguredProfileCapabilities(release, input.type, input.locale, units);
        if (match.state === 'ready' && match.measure) active = match;
      }
    }
    const progress =
      input.scope === 'copies' ? { meaning: 'unsupported' as const } : presentProgress(active, sessionsPage);
    // An exact refresh cannot prove the absence of other active sessions.
    if (input.sessionId && !('session' in progress))
      return { state: 'unavailable', restartProgress: true, work: workFor({ viewer }) };
    const copies = copiesPage
      ? copiesFromPage(copiesPage, capabilities.copies)
      : { items: [], next: null, addKey: '', profile: { kinds: [] }, requestedCursor: null };
    const projection = {
      identity: capabilities.identity,
      entry,
      progress: {
        meaning: progress.meaning,
        ...(progress.meaning === 'unsupported'
          ? {}
          : { unit: progress.meaning === 'more' ? progress.unit : progress.measure.unit.id }),
        ...('session' in progress ? { sessionId: progress.session.id, amount: progress.session.amount } : {}),
      },
      copies: copies.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        status: item.status,
        revision: item.revision,
      })),
      copiesNext: copies.next,
      sessionsNext: sessionsPage.next,
    };
    const pageRows = copies.items.length + sessionsPage.sessions.length + (entryResult?.status === 'ok' ? 1 : 0);
    return {
      state: 'ready',
      identity: capabilities.identity,
      capabilities: active,
      entry,
      progress,
      copies,
      viewer,
      csrfToken,
      work: workFor(projection, pageRows),
    };
  } catch (error) {
    if (error instanceof LibraryReadForbiddenError) return { state: 'refused', work: workFor({ viewer }) };
    if (
      (input.sessionCursor || input.sessionId) &&
      (error instanceof StaleCursorError || error instanceof ProgressAddressError || isNotFound(error))
    )
      return { state: 'unavailable', restartProgress: true, work: workFor({ viewer }) };
    if ((error as { closed?: boolean }).closed || isPlatformClosedError(error))
      return { state: 'unavailable', work: workFor({ viewer }), closed: true };
    return { state: 'unavailable', work: workFor({ viewer }) };
  }
}
