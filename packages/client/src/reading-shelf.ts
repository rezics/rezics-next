import { decodeKernelFailure } from './problem.ts';
import { isPlatformClosedError } from './platform-closed.ts';
import type { CopyPurchase, KernelClient } from './index.ts';
import {
  BookShelfError,
  bookReadOptions,
  checkBookRead,
  type BookRead,
  readBookEditions,
  readBookIdentity,
  type BookIdentity,
  type BookSource,
} from './reading-book-identity.ts';

export type { BookIdentity, BookSource };
export { BookShelfError, readBookIdentity };

type Window = BookRead & { cursor?: string };
type Selection = BookSource & { cursor?: string; subjectId?: string };
type Entry = {
  entryKnown: boolean;
  state: string | null;
  revision: number | null;
  incarnationId: string | null;
};
export type ReadingSession = {
  id: string;
  subjectId: string;
  versionSubjectId: string | null;
  versionTitle: string | null;
  canOpen: boolean;
  state: 'active' | 'completed' | 'abandoned';
  mode: 'scalar_amount' | 'completed_units' | 'cursor_position';
  completedUnitCount: number;
  locator: string | null;
  position: string | null;
  unitLabel?: string;
  unitLabelLanguage?: string;
  unitCountForms?: { other: string; one?: string; zero?: string; two?: string; few?: string; many?: string };
  dimension?: string;
  unit: string;
  amount: string | null;
  total: string | null;
  startedAt: string;
  completedAt: string | null;
};
export type BookHolding = {
  id: string;
  revision: number;
  kind: string;
  purchase: CopyPurchase;
  kindLabel?: string;
  kindLabelLanguage?: string;
};
export type BookCandidate = BookIdentity &
  Entry & {
    planned: boolean;
    owned: boolean | null;
    /** One explicit purchase among owned copies. Unknown if none is confirmed and an answer is missing. */
    purchased: boolean | null;
    read: boolean | null;
    started: boolean | null;
    holdings: BookHolding[] | null;
    holdingsNext: string | null;
    sessions: ReadingSession[] | null;
    sessionsNext: string | null;
  };

export type BookShelfPage = { books: BookCandidate[]; unavailable: number; next: string | null };
export type BookPlanChange = { subjectId: string; idempotencyKey: string } & (
  | { action: 'plan' }
  | { action: 'clear'; revision: number; incarnationId: string | null }
);

const subjectLimit = 6;
const historyLimit = 6;
const fetchOptions = (signal?: AbortSignal) =>
  ({ cache: 'no-store', redirect: 'manual', ...(signal && { signal }) }) as const;

async function optional<T>(task: Promise<T>, source: { signal?: AbortSignal }): Promise<T | null> {
  try {
    return await task;
  } catch (error) {
    source.signal?.throwIfAborted();
    if (isPlatformClosedError(error) || (error instanceof BookShelfError && error.status === 401)) throw error;
    return null;
  }
}

async function holdingsPage(client: KernelClient, subjectId: string, input: Window) {
  const result = await client.copies.get({
    query: {
      subjectId,
      status: 'owned',
      view: 'BASIC',
      ...(!input.cursor && { purchaseSummary: true }),
      limit: historyLimit,
      ...(input.cursor && { cursor: input.cursor }),
    },
    fetch: fetchOptions(input.signal),
  });
  checkBookRead(input, result);
  const { data, status } = result;
  if (status !== 200 || !data || data.copies.length > historyLimit) throw new BookShelfError(status);
  const holdings = data.copies.map((copy): BookHolding => {
    if (copy.subjectId !== subjectId || copy.status !== 'owned') throw new BookShelfError(502);
    const kinds = data.filterOptions?.kinds;
    const choice =
      kinds?.state === 'available'
        ? kinds.choices.find((item) => item.id === copy.kind && item.meaning === 'available')
        : undefined;
    return {
      id: copy.id,
      revision: copy.revision,
      kind: copy.kind,
      purchase: copy.purchase === 'purchased' || copy.purchase === 'other' ? copy.purchase : null,
      ...(choice && {
        kindLabel: choice.label,
        ...(choice.labelLanguage && { kindLabelLanguage: choice.labelLanguage }),
      }),
    };
  });
  // The owner probe covers all live owned copies on this exact Subject, including later pages.
  // A page by itself proves a negative only when it spans the entire selection.
  const purchased =
    holdings.some((copy) => copy.purchase === 'purchased') || data.purchased === true
      ? true
      : holdings.every((copy) => copy.purchase === 'other') &&
          (data.purchased === false || (!input.cursor && data.next === null && data.purchased === undefined))
        ? false
        : null;
  return { holdings, next: data.next, ...(!input.cursor && { purchased }) };
}

async function sessionWindow(client: KernelClient, subjectId: string, input: Window) {
  const result = await client.progressSessionDiscovery.get({
    query: { subjectId, limit: historyLimit, ...(input.cursor && { cursor: input.cursor }) },
    fetch: fetchOptions(input.signal),
  });
  checkBookRead(input, result);
  const { data, status } = result;
  if (status !== 200 || !data || data.viewerState !== 'signed_in' || data.progressSessions.length > historyLimit)
    throw new BookShelfError(status);
  return data;
}

async function sessionsPage(client: KernelClient, subjectId: string, input: Window) {
  const data = await sessionWindow(client, subjectId, input);
  const sessions = data.progressSessions.map((row): ReadingSession => {
    if (row.subjectId !== subjectId || row.state === 'retired') throw new BookShelfError(502);
    const version = row.versionSubject;
    const label = version && row.versionSubjectId === version.id ? version.label : null;
    return {
      id: row.id,
      canOpen: row.allowedActions.open.allowed,
      subjectId,
      versionSubjectId: row.versionSubjectId,
      versionTitle: typeof label === 'string' ? label : (label?.value ?? null),
      state: row.state,
      mode: row.mode,
      completedUnitCount: row.completedUnitCount,
      locator: row.locator,
      position: row.position,
      ...(row.presentation?.meaning === 'known' && {
        ...(row.presentation.unitLabel && { unitLabel: row.presentation.unitLabel }),
        ...(row.presentation.unitLabelLanguage && { unitLabelLanguage: row.presentation.unitLabelLanguage }),
        ...(row.presentation.unitCountForms && { unitCountForms: row.presentation.unitCountForms }),
        ...(row.presentation.dimension && { dimension: row.presentation.dimension }),
      }),
      unit: row.unit,
      amount: row.amount,
      total: row.total,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
    };
  });
  return { sessions, next: data.next };
}

export async function requireBook(
  client: KernelClient,
  subjectId: string,
  signal?: AbortSignal,
  authorization?: string,
) {
  const result = await client.subjects({ id: subjectId }).get({
    ...(authorization && { headers: { authorization } }),
    query: { includeViewerActions: false, includeDocuments: false },
    fetch: fetchOptions(signal),
  });
  const subject = result.data?.subject;
  if (result.status !== 200 || !subject) throw new BookShelfError(result.status);
  if (subject.id !== subjectId) throw new BookShelfError(409);
  if (result.data?.account || (subject.type !== 'schema:Book' && subject.type !== 'bf:Instance'))
    throw new BookShelfError(422);
}

export async function readBookSessions(client: KernelClient, subjectId: string, input: Window = {}) {
  await requireBook(client, subjectId, input.signal);
  return sessionsPage(client, subjectId, input);
}

export async function readBookHoldings(client: KernelClient, subjectId: string, input: Window = {}) {
  await requireBook(client, subjectId, input.signal);
  return holdingsPage(client, subjectId, input);
}

async function readEntry(client: KernelClient, subjectId: string, input: BookRead): Promise<Entry> {
  // An Entry point read can mask a denied grant as 404. An admitted exact list proves absence.
  const query = { scope: 'tracked' as const, subjectId, limit: 1 };
  const result = await client.libraryRecords.get({ query, fetch: fetchOptions(input.signal) });
  checkBookRead(input, result);
  const { status, data } = result;
  if (status !== 200 || !data || data.next !== null || data.records.length > 1) throw new BookShelfError(status);
  const entry = data.records[0];
  if (!entry) return { entryKnown: true, state: null, revision: null, incarnationId: null };
  if (entry.subjectId !== subjectId || entry.subject?.id !== subjectId || !entry.revision || !entry.state)
    throw new BookShelfError(502);
  return { entryKnown: true, state: entry.state, revision: entry.revision, incarnationId: entry.incarnationId ?? null };
}

// A work session can name the edition without appearing on its direct page.
async function editionHistory(
  client: KernelClient,
  { subjectId, workId }: BookIdentity,
  direct: ReadingSession[],
  input: BookRead,
): Promise<'absent' | 'started' | 'completed' | null> {
  const { signal } = input;
  signal?.throwIfAborted();
  const result = await client.progressSessions.get({
    query: { subjectId, view: 'BASIC', checkHistory: 'VERSION', limit: historyLimit },
    fetch: fetchOptions(signal),
  });
  checkBookRead(input, result);
  const { status, data } = result;
  if (status !== 200 || !data) throw new BookShelfError(status);
  // Both subject lists order by start and session ID. A changed page cannot prove absence.
  if (
    data.next !== null ||
    data.progressSessions.length !== direct.length ||
    data.progressSessions.some(
      (row, i) => row.subjectId !== subjectId || row.id !== direct[i]?.id || row.state !== direct[i]?.state,
    )
  )
    return null;
  if (data.hasVersionHistory === false) return 'absent';
  if (data.hasVersionHistory !== true || !workId) return null;

  // The guard cannot identify the parent or the state. Only the current unique work link
  // and an explicitly named, visible version can establish a positive. Keep its row on the work.
  signal?.throwIfAborted();
  const work = await sessionWindow(client, workId, input);
  const linked = work.progressSessions.filter(
    (row) =>
      row.subjectId === workId &&
      row.subject?.id === workId &&
      row.subject.type === 'schema:Book' &&
      row.versionSubjectId === subjectId &&
      row.versionSubject?.id === subjectId &&
      row.versionSubject.type === 'bf:Instance',
  );
  if (linked.some((row) => row.state === 'completed')) return 'completed';
  return linked.some((row) => row.state === 'active' || row.state === 'abandoned') ? 'started' : null;
}

async function withRecords(
  client: KernelClient,
  identity: BookIdentity,
  source: BookSource,
  observed?: Entry,
): Promise<BookCandidate> {
  const { subjectId } = identity;
  source.signal?.throwIfAborted();
  const first = bookReadOptions(source);
  const [status, copies, history] = await Promise.all([
    observed ?? optional(readEntry(client, subjectId, first), source),
    optional(holdingsPage(client, subjectId, first), source),
    optional(sessionsPage(client, subjectId, first), source),
  ]);
  const entry = status ?? { entryKnown: false, state: null, revision: null, incarnationId: null };
  const completed = entry.state === 'completed' || history?.sessions.some((session) => session.state === 'completed');
  const started =
    !!history?.sessions.length ||
    (!!entry.state && ['in_progress', 'paused', 'dropped', 'completed'].includes(entry.state));
  const version =
    identity.type === 'bf:Instance' && !completed && history?.next === null
      ? await optional(editionHistory(client, identity, history.sessions, first), source)
      : 'absent';
  const known =
    entry.entryKnown &&
    history?.next === null &&
    version === 'absent' &&
    (entry.state === null || ['planned', 'in_progress', 'paused', 'dropped', 'completed'].includes(entry.state));
  return {
    ...identity,
    ...entry,
    planned: entry.state === 'planned',
    read: completed || version === 'completed' ? true : known ? false : null,
    started: started || version === 'started' || version === 'completed' ? true : known ? false : null,
    owned: copies?.holdings.length ? true : copies?.next === null ? false : null,
    purchased: copies?.purchased ?? null,
    holdings: copies?.holdings ?? null,
    holdingsNext: copies?.next ?? null,
    sessions: history?.sessions ?? null,
    sessionsNext: history?.next ?? null,
  };
}

// Bound the number of independent operations in flight even on an all-Edition page.
async function pairs<T, R>(rows: T[], project: (row: T) => Promise<R>): Promise<R[]> {
  const output: R[] = [];
  for (let i = 0; i < rows.length; i += 2) output.push(...(await Promise.all(rows.slice(i, i + 2).map(project))));
  return output;
}

async function fromEverything(client: KernelClient, input: Selection, candidates: boolean): Promise<BookShelfPage> {
  const query = { scope: 'everything' as const, limit: subjectLimit, ...(input.cursor && { cursor: input.cursor }) };
  const result = await client.libraryRecords.get({ query, fetch: fetchOptions(input.signal) });
  checkBookRead(input, result);
  const { data, status } = result;
  if (status !== 200 || !data || data.records.length > subjectLimit) throw new BookShelfError(status);
  let unavailable = 0;
  const source = { language: input.language, ...bookReadOptions(input) };
  const rows = await pairs(data.records, async (row) => {
    if (!row.subject || row.subject.id !== row.subjectId) {
      unavailable++;
      return null;
    }
    if (row.subject.type !== 'schema:Book' && row.subject.type !== 'bf:Instance') return null;
    const identity = await optional(readBookIdentity(client, row.subjectId, source), source);
    if (!identity || identity.type !== row.subject.type) {
      unavailable++;
      return null;
    }
    const book = await withRecords(client, identity, source, {
      entryKnown: true,
      state: row.state,
      revision: row.revision ?? null,
      incarnationId: row.incarnationId ?? null,
    });
    if (!candidates || book.planned || book.owned) return book;
    if (book.owned === null) unavailable++;
    return null;
  });
  return { books: rows.filter((row) => row !== null), unavailable, next: data.next };
}

/** Explicit selections keep native identities, order and repetitions. No personal fact grants catalogue access. */
export async function readSelectedBooks(
  client: KernelClient,
  input: BookSource & { subjectIds: readonly string[] },
): Promise<BookShelfPage> {
  if (
    input.subjectIds.length > subjectLimit ||
    input.subjectIds.some((id) => !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
  )
    throw new BookShelfError(400);
  const ids = [...input.subjectIds];
  const rows = await pairs([...new Set(ids)], async (id) => {
    const identity = await optional(readBookIdentity(client, id, input), input);
    return identity && withRecords(client, identity, input);
  });
  const byId = new Map(rows.filter((book) => book !== null).map((book) => [book.subjectId, book]));
  const books = ids.map((id) => byId.get(id)).filter((book) => book !== undefined);
  return { books, next: null, unavailable: ids.length - books.length };
}

/** One native Everything window. An empty page can have a continuation. */
export function readBookCandidates(client: KernelClient, input: BookSource & { cursor?: string }) {
  return fromEverything(client, input, true);
}

/** Keep the selected Subject and its Work in view as the reader pages their confirmed editions. */
export async function readBookShelf(client: KernelClient, input: Selection): Promise<BookShelfPage> {
  if (!input.subjectId) return fromEverything(client, input, false);
  const source = { language: input.language, ...bookReadOptions(input) };
  const selected = await readBookIdentity(client, input.subjectId, source);
  if (!selected) throw new BookShelfError(404);
  const identities = new Map([[selected.subjectId, selected]]);
  let unavailable = 0;
  let next: string | null = null;
  if (selected.workId) {
    if (selected.workId !== selected.subjectId) {
      const work = await optional(readBookIdentity(client, selected.workId, source), source);
      if (work?.type === 'schema:Book') identities.set(work.subjectId, work);
      else unavailable++;
    }
    const editions = await optional(readBookEditions(client, selected.workId, input), source);
    if (editions) {
      for (const book of editions.books) identities.set(book.subjectId, book);
      unavailable += editions.unavailable;
      next = editions.next;
    } else if (input.cursor) throw new BookShelfError(409);
    else unavailable++;
  } else if (input.cursor) throw new BookShelfError(409);
  const books = await pairs([...identities.values()], (identity) => withRecords(client, identity, source));
  return { books, unavailable, next };
}

function writeFailure(result: unknown) {
  const failure = decodeKernelFailure(result);
  return new BookShelfError(
    failure.kind === 'problem' && failure.problem.effect_status === 'not_applied' ? failure.status : 503,
  );
}

export type CopyPurchaseChange = {
  copyId: string;
  revision: number;
  purchase: BookHolding['purchase'];
  idempotencyKey: string;
};

/** Change only the reviewed private answer. Never propagate the returned Copy's other private fields. */
export async function changeCopyPurchase(client: KernelClient, input: CopyPurchaseChange) {
  const { copyId, revision, purchase, idempotencyKey } = input;
  const response = await client.copies({ copyId }).patch(
    { revision, purchase },
    {
      headers: { 'idempotency-key': JSON.stringify(idempotencyKey) },
      fetch: fetchOptions(),
    },
  );
  const saved = response.data?.copy;
  if (
    response.status !== 200 ||
    !saved ||
    saved.id !== copyId ||
    saved.purchase !== purchase ||
    saved.revision <= revision
  )
    throw writeFailure(response);
  return { copyId, revision: saved.revision, purchase };
}

/** A plan never replaces another status. Clearing guards both the observed incarnation and revision. */
export async function changeBookPlan(client: KernelClient, input: BookPlanChange): Promise<void> {
  await requireBook(client, input.subjectId);
  const target = client.libraryEntries({ subjectId: input.subjectId });
  const headers = { 'idempotency-key': JSON.stringify(input.idempotencyKey) };
  if (input.action === 'plan') {
    const response = await target.put({ state: 'planned', audience: 'private', exactSubject: true }, { headers });
    const saved = response.data?.libraryEntry;
    if (
      response.error ||
      !saved ||
      saved.subjectId !== input.subjectId ||
      saved.state !== 'planned' ||
      saved.audience !== 'private'
    )
      throw writeFailure(response);
    return;
  }
  const query = {
    revision: input.revision,
    expectedState: 'planned',
    ...(input.incarnationId && { incarnationId: input.incarnationId }),
  };
  const removed = await target.delete(undefined, { query, headers });
  if (removed.status !== 204 || removed.error) throw writeFailure(removed);
}
