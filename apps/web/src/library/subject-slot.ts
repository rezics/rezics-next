import type { LibraryRestoreReceipt, LibraryRestoreResult } from './shelf/entries-read';
import type { KernelClient } from '@rezics/client';
import { m } from '../paraglide/messages.js';
import { isPlatformClosedError } from '../session/reading-policy';
import { configured, type SessionEnv } from '../session/client';
import { cookie, SESSION_COOKIE, sessionStoreName, validId } from '../session/cookies';
import { type LibraryEntryStateWrite } from './shelf/entries-read';
import {
  libraryStateLabel,
  libraryStateOptions,
  libraryStateRole,
  type LibraryStateChoice,
  type LibraryStateRole,
} from './profiles';
import { collectionTypeLabel } from './collections/collection-presentation';
import { readRelease } from '../subject/definitions';
import { requestLocale } from '../kernel/client';
import { operationIsAdmitted } from '../kernel/exposure';
import { assertPublicCacheReadAllowed } from '../security/page-cache';
import { libraryFullQuery } from './read-query';
import { readLibraryResult, StaleCursorError } from './read-result';
import { readSubjectLabelAssignments, type SubjectLabel } from './subject-label-results';
import { collectionCursor } from './subject-collection-journey/cursor';
import {
  collectionReadFailure,
  projectChooserPage,
  projectPublicPage,
  publicCountOf,
  subjectCollectionListQuery,
  type ChooserCollectionRow,
  type ExactPublicCount,
  type PublicCollectionRow,
} from './subject-collection-journey/model';

export type { LibraryEntryStateWrite };
export type LibraryEntryStateRead = string;
export type SubjectSlotEntry = {
  subjectId: string;
  audience?: 'private' | 'public';
  state: LibraryEntryStateRead;
  revision: number;
  updatedAt?: string;
  incarnationId?: string | null | undefined;
};

export type SubjectSlotCollection = ChooserCollectionRow;
export type SubjectPublicCollection = PublicCollectionRow;
export type { ExactPublicCount };
export type SubjectLibrarySlotResult =
  | 'added'
  | 'saved'
  | 'cleared'
  | 'collection-full'
  | 'destination-changed'
  | 'conflict'
  | 'closed'
  | 'unsupported_library_profile'
  | 'unavailable'
  | 'dynamic'
  | 'label-capacity'
  | 'label-restore-stale'
  | 'label-restore-expired'
  | 'label-restore-occupied'
  | 'label-restore-capacity'
  | 'label-removed';
export type SubjectLabelUndo = { labelId: string; assignmentId: string; revision: number };
/** Identity of the session actually used by this read, never an expected browser identity. */
export type SubjectLibraryReadIdentity = { viewer: string; csrfToken: string | null };
export type SubjectLibraryReadProvenance = SubjectLibraryReadIdentity & { subjectId: string; readId: string };
type SubjectStateChoice = LibraryStateChoice & { role?: LibraryStateRole };
export type SubjectLibrarySlotData = {
  provenance?: SubjectLibraryReadProvenance;
  session: 'signed-in' | 'signed-out' | 'unavailable';
  csrfToken: string | null;
  labelCreateKey?: string;
  labelAssignKey?: string;
  labelUndoKey?: string;
  labelRemoveKeys?: Record<string, string>;
  entryAvailable: boolean;
  entry: SubjectSlotEntry | null;
  stateOptions?: SubjectStateChoice[];
  entryStateLabel?: string;
  publicCollections: SubjectPublicCollection[] | null;
  publicCollectionsNext: string | null;
  publicCollectionsCount?: ExactPublicCount;
  collectionsLoaded: boolean;
  collections: SubjectSlotCollection[] | null;
  collectionsNext?: string | null;
  labels: SubjectLabel[] | null;
  labelUndo?: SubjectLabelUndo;
  labelResult?: SubjectLibrarySlotResult;
  result?: SubjectLibrarySlotResult;
  undo?: LibraryRestoreReceipt;
  restore?: LibraryRestoreResult;
};

export type SubjectLibraryMutation = {
  subjectId: string;
  intent: 'entry' | 'member';
  expectedReader?: string;
  expectedCredential?: string;
  action?: 'save' | 'clear';
  exactSubject?: true;
  audience?: 'private' | 'public';
  state?: LibraryEntryStateWrite;
  revision?: number;
  incarnationId?: string | null;
  collectionId?: string;
  expectedVisibility?: NonNullable<ChooserCollectionRow['visibility']>;
  idempotencyKey: string;
};
export type SubjectLibraryMutationResponse = {
  result: SubjectLibrarySlotResult;
  addedMemberId?: string;
  entry?: SubjectSlotEntry | null;
  undo?: Omit<LibraryRestoreReceipt, 'subjectId'>;
};
export type SubjectSlotCollectionsResult = {
  provenance?: SubjectLibraryReadIdentity;
  state: 'loaded' | 'closed' | 'unavailable' | 'expired';
  collections: SubjectSlotCollection[] | null;
  next?: string | null;
};

export type SubjectPublicCollectionsResult = {
  state: 'loaded' | 'closed' | 'unavailable' | 'expired';
  collections: SubjectPublicCollection[] | null;
  next: string | null;
  count: ExactPublicCount;
};

export type SubjectSlotSession =
  | { state: 'signed-in'; subject: string; csrfToken: string | null; authorization: string }
  | { state: 'signed-out'; csrfToken: null }
  | { state: 'unavailable'; csrfToken: null; sessionUnavailable?: true };

export async function readSubjectSlotSession(
  request: Request,
  sessionEnv: Partial<SessionEnv>,
): Promise<SubjectSlotSession> {
  if (!configured(sessionEnv)) return { state: 'unavailable', csrfToken: null };
  const id = cookie(request, SESSION_COOKIE);
  if (!validId(id)) return { state: 'signed-out', csrfToken: null };
  try {
    const name = sessionStoreName(request, id, sessionEnv);
    const credential = await sessionEnv.SESSIONS.get(sessionEnv.SESSIONS.idFromName(name)).credential();
    if (credential.status === 'absent') return { state: 'signed-out', csrfToken: null };
    if (credential.status !== 'active') return { state: 'unavailable', csrfToken: null, sessionUnavailable: true };
    return {
      state: 'signed-in',
      subject: credential.subject,
      csrfToken: credential.csrfToken,
      authorization: `Bearer ${credential.accessToken}`,
    };
  } catch {
    return { state: 'unavailable', csrfToken: null, sessionUnavailable: true };
  }
}

/** A missing Entry is a valid first save. A failed read must never offer a blind write. */
export async function readSubjectSlotEntry(
  client: KernelClient,
  subjectId: string,
  authorization: string,
  options: { exposure?: ReturnType<typeof readSlotExposure>; signal?: AbortSignal } = {},
) {
  const { signal } = options;
  const exposure = await (options.exposure ?? readSlotExposure(client, authorization, signal));
  signal?.throwIfAborted();
  if (exposure.entryClosed) return { state: 'closed', value: null } as const;
  try {
    const result = await client.libraryEntries({ subjectId }).get({
      query: libraryFullQuery(),
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.status === 404) return { state: 'ready', value: null } as const;
    if (result.status === 401) return { state: 'signed-out', value: null } as const;
    const entry = readLibraryResult(result).libraryEntry;
    if (
      entry?.subjectId !== subjectId ||
      typeof entry.state !== 'string' ||
      !entry.state ||
      !Number.isSafeInteger(entry.revision) ||
      entry.revision < 1
    )
      return { state: 'unavailable', value: null } as const;
    return { state: 'ready', value: entry } as const;
  } catch (error) {
    signal?.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable', value: null } as const;
  }
}

export async function presentSubjectSlotEntry(
  identity: Extract<SubjectSlotSession, { state: 'signed-in' }>,
  subjectId: string,
  entry: SubjectSlotEntry | null,
  type: string | undefined,
  locale: string,
) {
  const provenance = {
    viewer: identity.subject,
    csrfToken: identity.csrfToken,
    subjectId,
    readId: crypto.randomUUID(),
  };
  if (!type) return { provenance, stateOptions: [] };
  const release = await readRelease().catch(() => undefined);
  if (!release) return { provenance, stateOptions: [] };
  const stateOptions = libraryStateOptions(release, type, locale).map((choice) => {
    const role = libraryStateRole(release, type, choice.id);
    return role ? { ...choice, role } : choice;
  });
  return {
    provenance,
    stateOptions,
    ...(entry
      ? { entryStateLabel: libraryStateLabel(release, type, entry.state, locale)?.text ?? m.library_other() }
      : {}),
  };
}

async function readPublicCollections(
  client: KernelClient,
  subjectId: string,
  cursor?: string,
): Promise<{ collections: SubjectPublicCollection[]; next: string | null; count: ExactPublicCount }> {
  const result = await client.subjects({ id: subjectId }).collections.get({
    query: subjectCollectionListQuery(cursor),
  });
  return projectPublicPage(readLibraryResult<unknown>(result as never));
}

type SubjectCollectionSearch = { subjectId?: string; subjectType?: string; title?: string };

async function readCollections(
  client: KernelClient,
  accountId: string,
  authorization: string,
  cursor?: string,
  search?: SubjectCollectionSearch,
  locale = 'en',
): Promise<{ collections: SubjectSlotCollection[]; next: string | null }> {
  const result = await client.collections.get({
    query: {
      ...subjectCollectionListQuery(cursor),
      curatorAccountId: accountId,
      ...(search ? { ownerManagement: true } : {}),
      ...(search?.subjectId ? { preview: 3 as const } : {}),
      ...(search?.subjectType ? { destinationType: search.subjectType } : {}),
      ...(search?.title ? { title: search.title } : {}),
    },
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  const page = projectChooserPage(readLibraryResult<unknown>(result as never), search?.subjectId);
  if (search && page.collections.some((row) => row.presentationKind)) {
    const release = await readRelease().catch(() => null);
    for (const row of page.collections) {
      const name = collectionTypeLabel(release, row.presentationKind, locale);
      if (name) row.presentationLabel = name;
    }
  }
  return page;
}

function collectionsFailure(error: unknown, provenance?: SubjectLibraryReadIdentity): SubjectSlotCollectionsResult {
  const state =
    collectionReadFailure(error) === 'expired' ? 'expired' : isPlatformClosedError(error) ? 'closed' : 'unavailable';
  return { state, collections: null, next: null, ...(provenance ? { provenance } : {}) };
}

/** Reads one owner collections page for the add chooser, including later cursors. */
export async function loadSubjectLibraryCollections(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  cursor?: string,
  search?: SubjectCollectionSearch,
): Promise<SubjectSlotCollectionsResult> {
  const identity = await readSubjectSlotSession(request, sessionEnv);
  if (identity.state !== 'signed-in') return { state: 'unavailable', collections: null, next: null };
  const provenance = { viewer: identity.subject, csrfToken: identity.csrfToken };
  try {
    collectionCursor(cursor);
    const page = await readCollections(
      client,
      identity.subject,
      identity.authorization,
      cursor,
      search,
      requestLocale(request),
    );
    return { state: 'loaded', collections: page.collections, next: page.next, provenance };
  } catch (error) {
    return collectionsFailure(error, provenance);
  }
}

/** Reads one public Collections page for this Subject, including later cursors. */
export async function loadSubjectPublicCollections(
  client: KernelClient,
  subjectId: string,
  cursor?: string,
): Promise<SubjectPublicCollectionsResult> {
  try {
    collectionCursor(cursor);
    const page = await readPublicCollections(client, subjectId, cursor);
    return { state: 'loaded', collections: page.collections, next: page.next, count: page.count };
  } catch (error) {
    const state =
      error instanceof StaleCursorError || collectionReadFailure(error) === 'expired'
        ? 'expired'
        : isPlatformClosedError(error)
          ? 'closed'
          : 'unavailable';
    return { state, collections: null, next: null, count: publicCountOf(undefined) };
  }
}

async function readSlotExposure(client: KernelClient, authorization: string, signal?: AbortSignal) {
  try {
    const result = await client.platform.exposure.get({
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    const groups = result.data?.admitted;
    // Only an explicit omission can save the point read. A failed discovery still takes the native path.
    const entryClosed =
      !result.error &&
      result.status === 200 &&
      Array.isArray(groups) &&
      groups.every((group) => typeof group === 'string') &&
      !operationIsAdmitted('library_entry.get', groups);
    return { admitted: Array.isArray(groups) ? groups : [], entryClosed };
  } catch {
    return { admitted: [] as string[], entryClosed: false };
  }
}

async function readSlotLabels(
  client: KernelClient,
  subjectId: string,
  authorization: string,
  exposure = readSlotExposure(client, authorization),
) {
  const { admitted } = await exposure;
  const labels = admitted.includes('library_label.assignment_list')
    ? await readSubjectLabelAssignments(client, subjectId, authorization).catch(() => null)
    : null;
  return { admitted, labels };
}

function labelPresentation(labels: SubjectLabel[] | null, result?: string, undo?: SubjectLabelUndo, undoKey?: string) {
  const labelResult: SubjectLibrarySlotResult | undefined =
    result === 'label-capacity' ||
    result === 'label-restore-stale' ||
    result === 'label-restore-expired' ||
    result === 'label-restore-occupied' ||
    result === 'label-restore-capacity' ||
    result === 'label-removed' ||
    result === 'closed' ||
    result === 'unavailable'
      ? result
      : undefined;
  return {
    labels,
    labelRemoveKeys: Object.fromEntries((labels ?? []).map((label) => [label.id, crypto.randomUUID()])),
    labelCreateKey: crypto.randomUUID(),
    labelAssignKey: crypto.randomUUID(),
    labelUndoKey: undoKey ?? crypto.randomUUID(),
    ...(undo ? { labelUndo: undo } : {}),
    ...(labelResult ? { labelResult } : {}),
  };
}

export type SubjectLabelDocument = { data: SubjectLibrarySlotData; admitted: readonly string[] };

/** The private canonical document serves only the label controls needed by ordinary forms. */
export async function loadSubjectLabelDocument(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  subjectId: string,
  result?: string,
  undo?: SubjectLabelUndo,
  undoKey?: string,
): Promise<SubjectLabelDocument | undefined> {
  assertPublicCacheReadAllowed(request, 'Subject label document');
  const identity = await readSubjectSlotSession(request, sessionEnv);
  if (identity.state !== 'signed-in') return undefined;
  const { admitted, labels } = await readSlotLabels(client, subjectId, identity.authorization);
  if (!admitted.includes('library_label.assignment_list')) return undefined;
  return {
    admitted: admitted.filter((operation) => operation.startsWith('library_label.')),
    data: {
      session: 'signed-in',
      csrfToken: identity.csrfToken,
      entryAvailable: false,
      entry: null,
      publicCollections: null,
      publicCollectionsNext: null,
      collectionsLoaded: false,
      collections: null,
      ...labelPresentation(
        labels,
        result,
        admitted.includes('library_label.unassign') && undoKey ? undo : undefined,
        undoKey,
      ),
    },
  };
}

/** Reads the entry and public collection page alongside the subject template read. */
export async function loadSubjectLibrarySlot(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  subjectId: string,
  {
    locale = requestLocale(request) ?? 'en',
    loadCollections = false,
    labelResult,
    labelUndo,
    subjectType,
  }: {
    locale?: string;
    loadCollections?: boolean;
    labelResult?: string | undefined;
    labelUndo?: SubjectLabelUndo | undefined;
    subjectType?: string | undefined;
  } = {},
): Promise<SubjectLibrarySlotData> {
  const identityPromise = readSubjectSlotSession(request, sessionEnv).then((identity) =>
    identity.state === 'signed-in'
      ? { ...identity, exposure: readSlotExposure(client, identity.authorization) }
      : identity,
  );
  const publicPromise = readPublicCollections(client, subjectId).then(
    (page) => ({ available: true as const, ...page }),
    () => ({
      available: false as const,
      collections: null,
      next: null,
      count: publicCountOf(undefined),
    }),
  );
  const [identity, publicResult] = await Promise.all([identityPromise, publicPromise]);
  let entryAvailable = false;
  let entry: SubjectSlotEntry | null = null;
  let presentation: Pick<SubjectLibrarySlotData, 'provenance' | 'stateOptions' | 'entryStateLabel'> = {
    stateOptions: [],
  };
  let collections: SubjectSlotCollection[] | null = null;
  let collectionsNext: string | null = null;
  let collectionsLoaded = false;
  let labels: SubjectLabel[] | null = null;
  if (identity.state === 'signed-in') {
    const entryPromise = readSubjectSlotEntry(client, subjectId, identity.authorization, {
      exposure: identity.exposure,
    });
    const collectionPromise =
      loadCollections && identity.subject
        ? readCollections(
            client,
            identity.subject,
            identity.authorization,
            undefined,
            {
              subjectId,
              ...(subjectType ? { subjectType } : {}),
            },
            locale,
          ).then(
            (value) => ({ loaded: true as const, value }),
            () => ({ loaded: false as const, value: null }),
          )
        : Promise.resolve({ loaded: false as const, value: null });
    const labelsPromise = readSlotLabels(client, subjectId, identity.authorization, identity.exposure);
    const [entryResult, collectionResult, labelsResult] = await Promise.all([
      entryPromise,
      collectionPromise,
      labelsPromise,
    ]);
    entryAvailable = entryResult.state === 'ready';
    entry = entryResult.value;
    presentation = await presentSubjectSlotEntry(
      identity,
      subjectId,
      entry,
      subjectType ?? entryResult.value?.subject?.type,
      locale,
    );
    collectionsLoaded = collectionResult.loaded;
    collections = collectionResult.value?.collections ?? null;
    collectionsNext = collectionResult.value?.next ?? null;
    labels = labelsResult.labels;
  }
  return {
    session: identity.state,
    csrfToken: identity.csrfToken,
    ...presentation,
    entryAvailable,
    entry,
    publicCollections: publicResult.available ? publicResult.collections : null,
    publicCollectionsNext: publicResult.next,
    publicCollectionsCount: publicResult.available ? publicResult.count : publicCountOf(undefined),
    collectionsLoaded,
    collections,
    collectionsNext,
    ...labelPresentation(labels, labelResult, labelUndo),
  };
}
