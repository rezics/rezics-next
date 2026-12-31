import { gameRelease, gameShelfScope, gameShelfType } from '../playlog';
import {
  libraryEntryStateWrite,
  libraryShelfType,
  numberedShelf,
  shelfAddressIssues,
  shelfSort,
  shelfTitleFilter,
  type ShelfTitleFilter,
  type LibraryEntryStateWrite,
  type ShelfAddressField,
  type ShelfSort,
} from './shelf-params';
export { libraryEntryStateWrite, type LibraryEntryStateWrite } from './shelf-params';
import {
  captureLibraryEntryRestoreCredential,
  isLibraryEntryRestoreCredential,
  originalEntryRestoreCredential,
} from '../entry-restore-credential';
import type { KernelClient } from '@rezics/client';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { contentMediaFailure } from '../../media/content-failure';
import { isPlatformClosedError } from '../../session/reading-policy';
import type { SessionEnv } from '../../session/client';
import { nativeProgressPresentation, type NativeProgressPresentation } from '../activity/progress/progress-reads';
import type { ProgressLabelInput } from '../activity/progress/progress-label';
import {
  libraryAnyStateLabel,
  libraryStateLabel,
  libraryStateOptions,
  shelfFilterLabels,
  type LibraryStateChoice,
} from '../profiles';
import type { Release } from '../../subject/definitions.ts';
import { prepareExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import { prepareSession, viewerCredential } from '../../session/request';
import { libraryFullQuery, libraryListQuery } from '../read-query';
import { readLibraryResult, StaleCursorError } from '../read-result';
import { subjectOf, type LibrarySubject } from '../subject-summary';

import { prepareShelfWorkContext, type ShelfFacts, type ShelfWorkContext } from './shelf-work-context/context';
import { scoreOrderReadState } from '../personal-score';
import type { LibraryScoreQuestion, LibraryViewerFacts } from '../score';

export type LibraryEntryStateRead = string;
export const PERSONAL_SHELF_PAGE_LIMIT = 20;

export type PersonalLibraryEntry = {
  facts?: ShelfFacts;
  workContext?: ShelfWorkContext | null;
  subjectId: string;
  audience?: 'private' | 'public';
  state: LibraryEntryStateRead;
  revision: number;
  incarnationId?: string | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt?: string;
  finishedAt?: string | null;
  stateLabel?: string;
  stateOptions?: LibraryStateChoice[];
  activeProgressSession?: (ProgressLabelInput & { activePlayId?: string }) | null;
  subject: LibrarySubject | null;
  personalScore?: number | null;
  priority?: number | null;
  viewerRowKey?: string;
  changeKey: string;
  removeKey: string;
  removeCredential?: string;
};

export type PersonalLibraryView =
  | { signedIn: false }
  | {
      signedIn: true;
      type?: string;
      typeLabel?: string;
      gameScope?: NonNullable<ReturnType<typeof gameShelfScope>>;
      state?: LibraryEntryStateWrite;
      stateLabel?: string;
      filterLabels?: Record<string, string>;
      sort?: ShelfSort;
      sortExplicit?: boolean;
      cursorReset?: boolean;
      navigation?: { page: number; pages: number; through: number; sparse: boolean };
      addressIssues?: ShelfAddressField[];
      readState?: 'closed' | 'denied' | 'preparing' | 'unavailable' | 'score-unavailable';
      scoreQuestion?: LibraryScoreQuestion;
      viewerFacts?: LibraryViewerFacts;
      entries: PersonalLibraryEntry[];
      next: string | null;
    };

export type SavedLibraryEntry = {
  subjectId: string;
  audience?: 'private' | 'public';
  state: LibraryEntryStateRead;
  revision: number;
  incarnationId?: string | null;
  updatedAt: string;
  lastActivityAt?: string;
  finishedAt?: string | null;
};

export type ReloadedLibraryEntry = Omit<PersonalLibraryEntry, 'changeKey' | 'removeKey'>;

export type LibraryMutationResult =
  | {
      ok: true;
      entry?: SavedLibraryEntry;
      undo?: { deletionId: string; revision: number; idempotencyKey?: string; credential?: string };
    }
  | { ok: false; reason: 'conflict'; entry: ReloadedLibraryEntry }
  | {
      ok: false;
      reason: 'closed' | 'denied' | 'missing' | 'unavailable' | 'signed-out' | 'unsupported_library_profile';
    };

export type LibraryChangeInput = Partial<ExpectedReader> & {
  subjectId: string;
  exactSubject?: true;
  audience?: 'private' | 'public';
  state: LibraryEntryStateWrite;
  revision?: number;
  incarnationId?: string | null;
  idempotencyKey: string;
};

export type LibraryRemoveInput = Partial<ExpectedReader> & {
  credential?: string;
  subjectId: string;
  revision: number;
  incarnationId?: string | null;
  idempotencyKey: string;
};

export type LibraryRestoreReceipt = {
  subjectId: string;
  deletionId: string;
  revision: number;
  idempotencyKey?: string;
  credential?: string;
};
export type LibraryRestoreInput = LibraryRestoreReceipt & { idempotencyKey: string };
const restoreKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validateLibraryRestoreInput(input: unknown): LibraryRestoreInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid library restore');
  const value = input as Record<string, unknown>;
  if (
    typeof value.subjectId !== 'string' ||
    !value.subjectId ||
    value.subjectId.length > 128 ||
    typeof value.deletionId !== 'string' ||
    !value.deletionId ||
    value.deletionId.length > 128 ||
    !Number.isSafeInteger(value.revision) ||
    (value.revision as number) < 1 ||
    typeof value.idempotencyKey !== 'string' ||
    !restoreKeyPattern.test(value.idempotencyKey) ||
    (value.credential !== undefined && !isLibraryEntryRestoreCredential(value.credential))
  )
    throw new Error('Invalid library restore');
  return {
    subjectId: value.subjectId,
    deletionId: value.deletionId,
    revision: value.revision as number,
    idempotencyKey: value.idempotencyKey,
    ...(value.credential ? { credential: value.credential } : {}),
  };
}
export type LibraryRestoreResult =
  | { ok: true; entry: ReloadedLibraryEntry }
  | { ok: false; reason: 'occupied'; entry?: ReloadedLibraryEntry }
  | { ok: false; reason: 'stale' | 'expired' | 'closed' | 'unavailable' | 'signed-out' };

type RawEntry = {
  facts?: ShelfFacts;
  subjectId: string;
  audience?: 'private' | 'public';
  state: LibraryEntryStateRead;
  revision: number;
  incarnationId?: string | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt?: string;
  finishedAt?: string | null;
  activeProgressSession?:
    | (ProgressLabelInput & {
        id?: string;
        subjectId?: string;
        state?: string;
        presentation?: NativeProgressPresentation;
      })
    | null;
  personalScore?: number | null;
  priority?: number | null;
  subject?: Parameters<typeof subjectOf>[0];
};

function shelfProgress(session: RawEntry['activeProgressSession']): ProgressLabelInput | null {
  if (!session) return null;
  const { mode, unit, amount, total, completedUnitCount, locator, position } = session;
  const value = {
    mode,
    unit,
    amount,
    total,
    completedUnitCount,
    locator,
    ...(position === undefined ? {} : { position }),
  };
  const presentation = nativeProgressPresentation(session);
  if (presentation?.meaning !== 'known') return value;
  const { unitLabel, unitLabelLanguage, unitCountForms, dimension } = presentation;
  return {
    ...value,
    ...(unitLabel === undefined ? {} : { unitLabel }),
    ...(unitLabelLanguage === undefined ? {} : { unitLabelLanguage }),
    ...(unitCountForms === undefined ? {} : { unitCountForms }),
    ...(dimension === undefined ? {} : { dimension }),
  };
}

function presentEntry(entry: RawEntry): ReloadedLibraryEntry {
  const subject = subjectOf(entry.subject);
  const session = entry.activeProgressSession;
  const game = subject?.id === entry.subjectId && gameShelfType(subject.type);
  if (subject && game === gameRelease && entry.subject?.description?.value.trim())
    subject.description = entry.subject.description;
  const progress: PersonalLibraryEntry['activeProgressSession'] = shelfProgress(session);
  if (game && progress && session?.id && session.subjectId === entry.subjectId && session.state === 'active')
    progress.activePlayId = session.id;
  return {
    subjectId: entry.subjectId,
    state: entry.state,
    ...(entry.audience ? { audience: entry.audience } : {}),
    revision: entry.revision,
    ...(entry.incarnationId === undefined ? {} : { incarnationId: entry.incarnationId }),
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    ...(entry.lastActivityAt === undefined ? {} : { lastActivityAt: entry.lastActivityAt }),
    ...(entry.finishedAt === undefined ? {} : { finishedAt: entry.finishedAt }),
    activeProgressSession: progress,
    subject,
    ...(entry.subject && entry.facts ? { facts: entry.facts } : {}),
    ...(entry.personalScore !== undefined ? { personalScore: entry.personalScore } : {}),
    ...(entry.priority !== undefined ? { priority: entry.priority } : {}),
    workContext: null,
  };
}

function statusOf(result: { status?: number; error?: { status?: number } | null }): number | undefined {
  if (typeof result.status === 'number') return result.status;
  if (result.error && typeof result.error.status === 'number') return result.error.status;
  return undefined;
}

function codeOf(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('value' in error)) return undefined;
  const value = (error as { value: unknown }).value;
  if (!value || typeof value !== 'object' || !('code' in value)) return undefined;
  const code = (value as { code: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

function detailOf(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('value' in error)) return undefined;
  const value = (error as { value: unknown }).value;
  if (!value || typeof value !== 'object' || !('detail' in value)) return undefined;
  const detail = (value as { detail: unknown }).detail;
  return typeof detail === 'string' ? detail : undefined;
}

type LibraryRefusal = 'closed' | 'denied' | 'signed-out';

function refusalReason(status: number | undefined, error: unknown): LibraryRefusal | undefined {
  if (status === 401) return 'signed-out';
  if (status === 403) return codeOf(error) === 'platform_closed' ? 'closed' : 'denied';
}

function thrownRefusalReason(error: unknown): LibraryRefusal | undefined {
  if (isPlatformClosedError(error)) return 'closed';
  const status = contentMediaFailure(error)?.status;
  if (status === 403) return 'denied';
  if (status === 401) return 'signed-out';
}

function writeHeaders(authorization: string, idempotencyKey: string) {
  return { authorization, 'idempotency-key': JSON.stringify(idempotencyKey) };
}

async function bearer(request: Request, sessionEnv: Partial<SessionEnv>): Promise<string | null> {
  if (await prepareSession(request, sessionEnv)) return null;
  return viewerCredential(request);
}

class ShelfPageUnavailableError extends Error {
  constructor(readonly state: 'denied' | 'preparing' | 'unavailable' | 'score-unavailable') {
    super('Library shelf unavailable');
  }
}

export class InvalidShelfAddressError extends Error {
  constructor(readonly fields: ShelfAddressField[]) {
    super('Invalid library shelf address');
  }
}

/** One FULL bounded page. Omitting sort retains the historical update-order query for other callers. */
export async function readEntryPage(
  client: KernelClient,
  authorization: string,
  cursor: string | undefined,
  state: LibraryEntryStateWrite | undefined,
  limit?: number,
  sort?: ShelfSort,
  type?: string,
  filter?: ShelfTitleFilter & { genre?: string },
  pageNumber?: number,
) {
  const titleTerm = filter?.titleContains ?? filter?.titlePrefix;
  const addressIssues = shelfAddressIssues({
    type,
    state,
    cursor,
    page: pageNumber,
    ...filter,
    orderBy: sort?.orderBy,
  });
  if (addressIssues.length) throw new InvalidShelfAddressError(addressIssues);
  const result = await client.libraryEntries.get({
    query: {
      ...libraryListQuery(cursor, limit),
      ...(sort &&
      !cursor &&
      filter?.genre === undefined &&
      numberedShelf(sort.orderBy, state) &&
      limit === PERSONAL_SHELF_PAGE_LIMIT
        ? { page: pageNumber ?? 1 }
        : {}),
      ...(filter ? shelfTitleFilter(filter) : {}),
      ...(filter?.genre === undefined ? {} : { genre: filter.genre }),
      ...(state ? { state } : {}),
      ...sort,
      ...(type ? { type } : {}),
    },
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  if (sort) {
    const status = statusOf(result);
    const code = codeOf(result.error);
    if (status === 400 && code === 'invalid_cursor') throw new StaleCursorError();
    if (titleTerm && status === 400) throw new ShelfPageUnavailableError('unavailable');
    if (status === 403 && code !== 'platform_closed') throw new ShelfPageUnavailableError('denied');
    if (status === 503) {
      if (titleTerm && code === 'dependency_unavailable' && detailOf(result.error)?.includes('Content '))
        throw new ShelfPageUnavailableError('unavailable');
      const scoreState = sort.orderBy === 'personalScore' ? scoreOrderReadState(detailOf(result.error)) : undefined;
      throw new ShelfPageUnavailableError(
        scoreState ?? (code === 'dependency_unavailable' ? 'preparing' : 'unavailable'),
      );
    }
  }
  const page = readLibraryResult(result);
  if (pageNumber && page.navigation?.page !== pageNumber) throw new ShelfPageUnavailableError('unavailable');
  if (page.next !== null && shelfAddressIssues({ cursor: page.next }).length)
    throw new Error('Native Library cursor exceeds the shelf address bound');
  return page;
}

export function presentShelfEntries(rows: RawEntry[]): PersonalLibraryEntry[] {
  return rows.map((entry, index) => ({
    ...presentEntry(entry),
    viewerRowKey: String(index),
    changeKey: crypto.randomUUID(),
    removeKey: crypto.randomUUID(),
  }));
}

/** Add profile-owned labels and ordered choices after the exact-ID kernel page has been read. */
export function presentLibraryStateLabels(
  view: PersonalLibraryView,
  release: Release | undefined,
  locale: string,
): PersonalLibraryView {
  if (!view.signedIn) return view;
  const gameScope = release && gameShelfScope(release, view.type);
  const other = m.library_other({}, { locale: locale as Locale });
  const stateLabel =
    release && view.state
      ? view.type
        ? libraryStateLabel(release, view.type, view.state, locale)
        : libraryAnyStateLabel(release, view.state, locale)
      : undefined;
  return {
    ...view,
    ...(gameScope && { gameScope }),
    ...(release && { filterLabels: shelfFilterLabels(release, view.type, locale) }),
    ...(view.state && { stateLabel: stateLabel?.text ?? other }),
    entries: view.entries.map((entry) => {
      const type = entry.subject?.type;
      const stateLabel = release && type ? libraryStateLabel(release, type, entry.state, locale)?.text : undefined;
      const stateOptions = release && type ? libraryStateOptions(release, type, locale) : [];
      return {
        ...entry,
        workContext: prepareShelfWorkContext(entry, release, locale),
        stateLabel: stateLabel ?? other,
        stateOptions,
      };
    }),
  };
}

/**
 * One session read and one bounded page of tracked entries, optionally filtered by an exact state. A cursor the
 * kernel no longer accepts restarts the selected view at its first page and marks that recovery for the route.
 */
export async function loadPersonalLibrary(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: ShelfTitleFilter & {
    type?: string;
    state?: string;
    cursor?: string;
    page?: string;
    orderBy?: ShelfSort['orderBy'];
    direction?: ShelfSort['direction'];
  },
): Promise<PersonalLibraryView> {
  if (await prepareSession(request, sessionEnv)) return { signedIn: false };
  const authorization = viewerCredential(request);
  if (!authorization) return { signedIn: false };
  const addressIssues = shelfAddressIssues(input);
  const state = libraryEntryStateWrite(input.state);
  const type = libraryShelfType(input.type);
  const sort = shelfSort({
    ...(state ? { state } : {}),
    ...(input.orderBy ? { orderBy: input.orderBy } : {}),
    ...(input.direction ? { direction: input.direction } : {}),
  });
  const sortExplicit = input.orderBy !== undefined || input.direction !== undefined;
  if (addressIssues.length) {
    return {
      signedIn: true,
      ...(type ? { type } : {}),
      ...(state ? { state } : {}),
      sort,
      sortExplicit,
      addressIssues,
      entries: [],
      next: null,
    };
  }
  const read = (cursor?: string) =>
    readEntryPage(
      client,
      authorization,
      cursor,
      state,
      PERSONAL_SHELF_PAGE_LIMIT,
      sort,
      type,
      shelfTitleFilter(input),
      input.page ? Number(input.page) : undefined,
    );
  let cursorReset = false;
  let page: Awaited<ReturnType<typeof readEntryPage>>;
  try {
    try {
      page = await read(input.cursor);
    } catch (error) {
      if (!(error instanceof StaleCursorError) || !input.cursor) throw error;
      cursorReset = true;
      page = await read();
    }
  } catch (error) {
    const readState = isPlatformClosedError(error)
      ? 'closed'
      : error instanceof ShelfPageUnavailableError
        ? error.state
        : undefined;
    if (!readState) throw error;
    return {
      signedIn: true,
      ...(type ? { type } : {}),
      ...(state ? { state } : {}),
      sort,
      sortExplicit,
      readState,
      entries: [],
      next: null,
    };
  }
  const credential = await captureLibraryEntryRestoreCredential(request, sessionEnv);
  return {
    signedIn: true,
    ...(type ? { type } : {}),
    ...(state ? { state } : {}),
    sort,
    sortExplicit,
    ...(cursorReset ? { cursorReset: true } : {}),
    ...(page.navigation ? { navigation: page.navigation } : {}),
    entries: presentShelfEntries(page.libraryEntries).map((entry) => ({
      ...entry,
      ...(credential ? { removeCredential: credential } : {}),
    })),
    ...('scoreQuestion' in page && page.scoreQuestion ? { scoreQuestion: page.scoreQuestion } : {}),
    ...('viewerFacts' in page && page.viewerFacts ? { viewerFacts: page.viewerFacts } : {}),
    next: page.next,
  };
}

async function reloadEntry(
  client: KernelClient,
  authorization: string,
  subjectId: string,
): Promise<
  | { ok: true; entry: ReloadedLibraryEntry }
  | { ok: false; reason: 'missing' | 'unavailable' | 'signed-out' | 'closed' | 'denied' }
> {
  const result = await client.libraryEntries({ subjectId }).get({
    query: libraryFullQuery(),
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  if (result.error || result.data == null) {
    const status = statusOf(result);
    return {
      ok: false,
      reason:
        status === 404
          ? 'missing'
          : status === 401
            ? 'signed-out'
            : status === 403
              ? codeOf(result.error) === 'platform_closed'
                ? 'closed'
                : 'denied'
              : 'unavailable',
    };
  }
  return { ok: true, entry: presentEntry((result.data as { libraryEntry: RawEntry }).libraryEntry) };
}

async function explainConflict(
  client: KernelClient,
  authorization: string,
  subjectId: string,
  result: { status?: number; error?: { status?: number; value?: unknown } | null },
): Promise<LibraryMutationResult | undefined> {
  if (statusOf(result) !== 409) return undefined;
  const reloaded = await reloadEntry(client, authorization, subjectId);
  if (!reloaded.ok) return reloaded;
  return { ok: false, reason: 'conflict', entry: reloaded.entry };
}

/** One session read and one revisioned state write. A stale revision reloads the entry and changes nothing. */
export async function changePersonalLibraryEntry(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: LibraryChangeInput,
): Promise<LibraryMutationResult> {
  try {
    const guarded = input.expectedReader !== undefined || input.expectedCredential !== undefined;
    const authorization = guarded
      ? await prepareExpectedReader(request, sessionEnv, input as ExpectedReader)
      : await bearer(request, sessionEnv);
    if (!authorization) return { ok: false, reason: 'signed-out' };
    const result = await client.libraryEntries({ subjectId: input.subjectId }).put(
      {
        state: input.state,
        ...(input.exactSubject && { exactSubject: input.exactSubject }),
        ...(input.audience ? { audience: input.audience } : {}),
        ...(input.revision === undefined ? {} : { revision: input.revision }),
        ...(typeof input.incarnationId === 'string' ? { incarnationId: input.incarnationId } : {}),
      },
      { headers: writeHeaders(authorization, input.idempotencyKey) },
    );
    if (!result.error && result.data) {
      const saved = (result.data as { libraryEntry: RawEntry }).libraryEntry;
      if (
        !saved ||
        saved.subjectId !== input.subjectId ||
        saved.state !== input.state ||
        (input.audience !== undefined && saved.audience !== input.audience) ||
        !Number.isSafeInteger(saved.revision) ||
        saved.revision < 1 ||
        typeof saved.updatedAt !== 'string'
      )
        return { ok: false, reason: 'unavailable' };
      return {
        ok: true,
        entry: {
          subjectId: saved.subjectId,
          state: saved.state,
          ...(saved.audience ? { audience: saved.audience } : {}),
          revision: saved.revision,
          ...(saved.incarnationId === undefined ? {} : { incarnationId: saved.incarnationId }),
          updatedAt: saved.updatedAt,
          ...(saved.lastActivityAt === undefined ? {} : { lastActivityAt: saved.lastActivityAt }),
          ...(saved.finishedAt === undefined ? {} : { finishedAt: saved.finishedAt }),
        },
      };
    }
    const conflict = await explainConflict(client, authorization, input.subjectId, result);
    if (conflict) return conflict;
    if (statusOf(result) === 404) return { ok: false, reason: 'missing' };
    const refusal = refusalReason(statusOf(result), result.error);
    if (refusal) return { ok: false, reason: refusal };
    if (statusOf(result) === 422 && codeOf(result.error) === 'unsupported_library_profile')
      return { ok: false, reason: 'unsupported_library_profile' };
    return { ok: false, reason: 'unavailable' };
  } catch (error) {
    const refusal = thrownRefusalReason(error);
    if (refusal) return { ok: false, reason: refusal };
    return { ok: false, reason: 'unavailable' };
  }
}

/** One session read and one revisioned removal. A stale revision reloads the entry and leaves it in place. */
export async function removePersonalLibraryEntry(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: LibraryRemoveInput,
): Promise<LibraryMutationResult> {
  try {
    const guarded = input.expectedReader !== undefined || input.expectedCredential !== undefined;
    const currentAuthorization = guarded
      ? await prepareExpectedReader(request, sessionEnv, input as ExpectedReader)
      : await bearer(request, sessionEnv);
    if (!currentAuthorization) return { ok: false, reason: 'signed-out' };
    const authorization = await originalEntryRestoreCredential(request, sessionEnv, input.credential);
    if (!authorization) return { ok: false, reason: 'signed-out' };
    const result = await client.libraryEntries({ subjectId: input.subjectId }).delete(undefined, {
      query: {
        revision: input.revision,
        ...(typeof input.incarnationId === 'string' ? { incarnationId: input.incarnationId } : {}),
      },
      headers: writeHeaders(authorization, input.idempotencyKey),
    });
    const status = statusOf(result);
    if (!result.error && status !== undefined && status >= 200 && status < 300) {
      const headers = (result as typeof result & { response?: Response }).response?.headers;
      const deletionId = headers?.get('Library-Entry-Deletion-Id');
      const revision = Number(headers?.get('Library-Entry-Deletion-Revision'));
      if (!deletionId || !Number.isSafeInteger(revision) || revision < 1) return { ok: true };
      const credential = input.credential ?? (await captureLibraryEntryRestoreCredential(request, sessionEnv));
      return {
        ok: true,
        undo: { deletionId, revision, idempotencyKey: crypto.randomUUID(), ...(credential ? { credential } : {}) },
      };
    }
    const conflict = await explainConflict(client, authorization, input.subjectId, result);
    if (conflict) return conflict;
    if (status === 404) return { ok: false, reason: 'missing' };
    const refusal = refusalReason(status, result.error);
    if (refusal) return { ok: false, reason: refusal };
    return { ok: false, reason: 'unavailable' };
  } catch (error) {
    const refusal = thrownRefusalReason(error);
    if (refusal) return { ok: false, reason: refusal };
    return { ok: false, reason: 'unavailable' };
  }
}

/** Restores with the exact deletion receipt and uses the response body as the rendered entry. */
export async function restorePersonalLibraryEntry(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: LibraryRestoreInput,
): Promise<LibraryRestoreResult> {
  input = validateLibraryRestoreInput(input);
  try {
    if (!(await bearer(request, sessionEnv))) return { ok: false, reason: 'signed-out' };
    const authorization = await originalEntryRestoreCredential(request, sessionEnv, input.credential);
    if (!authorization) return { ok: false, reason: 'signed-out' };
    const result = await client
      .libraryEntries({ subjectId: input.subjectId })
      .$restore.post(
        { deletionId: input.deletionId, revision: input.revision },
        { headers: writeHeaders(authorization, input.idempotencyKey) },
      );
    if (!result.error && result.data?.libraryEntry) return { ok: true, entry: presentEntry(result.data.libraryEntry) };
    const code = codeOf(result.error);
    if (statusOf(result) === 409 && code === 'library_entry_restore_occupied') {
      try {
        const current = await reloadEntry(client, authorization, input.subjectId);
        return current.ok ? { ok: false, reason: 'occupied', entry: current.entry } : { ok: false, reason: 'occupied' };
      } catch {
        return { ok: false, reason: 'occupied' };
      }
    }
    if (statusOf(result) === 409 && code === 'library_entry_restore_stale') return { ok: false, reason: 'stale' };
    if (statusOf(result) === 409 && code === 'library_entry_restore_expired') return { ok: false, reason: 'expired' };
    return { ok: false, reason: 'unavailable' };
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}
