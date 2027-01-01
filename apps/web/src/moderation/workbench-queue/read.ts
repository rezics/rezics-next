import { withVerificationDeadline } from '../../account-verification/deadline';
import { readNativeWindow } from '@rezics/ui/lib/read-native-window';
import { triageCase, type Triage, type TriageFilter } from '../triage-model';
import { reportRuleFields, type ReportRule } from '../report-rule';
import type { QueryClient } from '@tanstack/react-query';
import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { getLocale } from '../../paraglide/runtime.js';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../private-reader-origin';
import {
  preparePrivateReaderRead,
  privateReaderSessionSource,
  type PrivateReaderRead,
} from '../private-reader-lifetime';
import { readModerationAppealPage, type Appeal, type AppealPage, type AppealProvenance } from '../appeals-read';
import {
  readModerationReportPage,
  publishedReports,
  reportTargetsContainer,
  type CommunityReportTarget,
  type Report,
  type ResolvedReportTarget,
} from '../reports-read';
import { historySource, readWorkbenchHistory, type HistoryRead, type HistorySource } from '../workbench-history/read';
import { nativeModerationDirectory } from './native-directory';
import type { RelatedReportSummary } from './related-reports';
import {
  moderationDirectoryPage,
  nativeModerationDirectoryUnavailable,
  type ModerationDirectoryPage,
  type ModerationDirectorySource,
} from './directory';
import {
  WORKBENCH_PAGE_SIZE,
  workbenchReadKey,
  workbenchScope,
  workbenchSearch,
  type WorkbenchSearch,
  type WorkbenchScope,
} from './scope';

export { WORKBENCH_PAGE_SIZE, workbenchSearch } from './scope';

export type WorkbenchCase = Pick<ReportRule, 'ruleRef'> & {
  triage?: Triage;
  kind: 'report' | 'appeal';
  id: string;
  createdAt: string;
  outcome: 'actioned' | 'dismissed' | 'withdrawn' | null;
  reason: string | null;
  evidence: string | null;
  statement: string | null;
  decisionId: string | null;
  target: Report['target'] | { kind: 'subject'; id: string };
};
export type WorkbenchCaseReference = Pick<WorkbenchCase, 'kind' | 'id'>;
export type WorkbenchDirectoryItem = { id: string; title: string | null };
export type WorkbenchReadState = 'ready' | 'denied' | 'unavailable' | 'stale';
export type WorkbenchRead = PrivateReaderRead & {
  readKey: string;
  locale?: string;
  generation: string;
  search: WorkbenchSearch;
  state: WorkbenchReadState;
  realms: WorkbenchDirectoryItem[];
  realmsNext: string | null;
  boards: WorkbenchDirectoryItem[];
  boardsNext: string | null;
  directory?: ModerationDirectoryPage | undefined;
  cases: WorkbenchCase[];
  next: string | null;
  /** Original board reports from this read generation. Catalogue and appeals leave this empty. */
  reports: Report[];
  /** Original board appeals from this read generation. */
  appeals: Appeal[];
  selectedAppeal?: Appeal | null;
  provenance?: AppealProvenance;
  nativeSession?: string;
  /** Legacy presentation input; native appeal reads never hydrate current targets. */
  selectedTarget: ResolvedReportTarget | null;
  unavailableReason?: 'native-appeal-inspect';
  history?: HistoryRead | undefined;
};
export type WorkbenchReader = (
  search: WorkbenchSearch,
  signal?: AbortSignal,
  headers?: HeadersInit,
) => Promise<WorkbenchRead>;

type ScopedReportPage = {
  reports: Report[];
  next: string | null;
  reporters?: ReadonlyMap<string, string | null>;
};

export type WorkbenchNativeSource = {
  history?: HistorySource;
  directory?: ModerationDirectorySource;
  boardReports: (
    boardId: string,
    cursor: string | undefined,
    selection: {
      status: 'pending' | 'resolved';
      triage?: TriageFilter;
      publicationKind?: 'review';
      targetKind: WorkbenchSearch['targetKind'];
      order: WorkbenchSearch['order'];
    },
  ) => Promise<ScopedReportPage>;
  boardAppeals: (boardId: string, cursor?: string, inspect?: string, publicationKind?: 'review') => Promise<AppealPage>;
  containerReports?: (
    target: CommunityReportTarget,
    cursor: string | undefined,
    selection: { triage?: TriageFilter; status: 'pending' | 'resolved'; order: WorkbenchSearch['order'] },
  ) => Promise<ScopedReportPage>;
  catalogueReports: (
    cursor: string | undefined,
    selection: { triage?: TriageFilter; status: 'pending' | 'resolved'; order: WorkbenchSearch['order'] },
  ) => Promise<{
    reports: Array<Omit<Report, 'target'> & { target: { kind: 'subject'; id: string } }>;
    next: string | null;
  }>;
};

class WorkbenchReadFailure extends Error {
  constructor(
    readonly state: Exclude<WorkbenchReadState, 'ready'>,
    readonly reason?: 'native-appeal-inspect',
  ) {
    super(state);
  }
}

function boundedQueueContinuation(cursor: string | null): string | null {
  if (cursor !== null && (cursor.length === 0 || cursor.length > 4096)) throw new WorkbenchReadFailure('unavailable');
  return cursor;
}

function listFailure(status: number, value: unknown): Exclude<WorkbenchReadState, 'ready'> {
  const code = value && typeof value === 'object' && 'code' in value ? value.code : undefined;
  if ((status === 400 && code === 'invalid_cursor') || (status === 409 && code === 'stale_cursor')) return 'stale';
  if ([401, 403, 404].includes(status)) return 'denied';
  return 'unavailable';
}

function emptyRead(
  search: WorkbenchSearch,
  origin: PrivateReaderOrigin | null,
  state: WorkbenchReadState,
): WorkbenchRead {
  return {
    readKey: workbenchReadKey(search),
    generation: crypto.randomUUID(),
    search,
    state,
    readerOrigin: origin,
    realms: [],
    realmsNext: null,
    boards: [],
    boardsNext: null,
    cases: [],
    next: null,
    reports: [],
    appeals: [],
    selectedTarget: null,
  };
}

function reportCase(
  report: Report | (Omit<Report, 'target'> & { target: { kind: 'subject'; id: string } }),
): WorkbenchCase {
  return {
    kind: 'report',
    ...triageCase(report.triage),
    id: report.id,
    createdAt: report.createdAt,
    outcome: report.outcome,
    reason: report.reason,
    ...(report.ruleRef ? { ruleRef: report.ruleRef } : {}),
    evidence: report.evidence,
    statement: null,
    decisionId: null,
    target: report.target,
  };
}

function appealCase(appeal: Appeal): WorkbenchCase | null {
  const target = appeal.decision.target;
  if (!target) return null;
  return {
    kind: 'appeal',
    id: appeal.id,
    createdAt: appeal.createdAt,
    outcome: null,
    reason: null,
    evidence: null,
    statement: appeal.statement,
    decisionId: appeal.decisionId,
    target,
  };
}

function bounded<T>(items: readonly T[], limit = WORKBENCH_PAGE_SIZE): T[] {
  if (items.length > limit) throw new WorkbenchReadFailure('unavailable');
  return [...items];
}

export async function readWorkbench(
  source: WorkbenchNativeSource,
  search: WorkbenchSearch,
  signal?: AbortSignal,
): Promise<Omit<WorkbenchRead, keyof PrivateReaderRead | 'generation'>> {
  signal?.throwIfAborted();
  const scope = workbenchScope(search);
  const identity = { readKey: workbenchReadKey(search), search };
  const idle = {
    realms: [] as WorkbenchDirectoryItem[],
    realmsNext: null as string | null,
    boards: [] as WorkbenchDirectoryItem[],
    boardsNext: null as string | null,
    cases: [] as WorkbenchCase[],
    next: null as string | null,
    reports: [] as Report[],
    appeals: [] as Appeal[],
    selectedTarget: null as ResolvedReportTarget | null,
  };
  if (scope.kind === 'none' || scope.kind === 'realm') {
    try {
      const page = await (source.directory ?? nativeModerationDirectoryUnavailable)(
        {
          limit: WORKBENCH_PAGE_SIZE,
          ...(search.directoryCursor ? { cursor: search.directoryCursor } : {}),
          ...(scope.kind === 'realm' ? { realmId: scope.realmId } : {}),
        },
        signal,
      );
      signal?.throwIfAborted();
      const directory = moderationDirectoryPage(page);
      signal?.throwIfAborted();
      return { ...identity, state: 'ready', ...idle, directory };
    } catch {
      signal?.throwIfAborted();
      return { ...identity, state: 'ready', ...idle, directory: { state: 'unavailable', items: [], next: null } };
    }
  }
  if (scope.kind === 'catalogue' && search.queue === 'appeals') {
    return { ...identity, state: 'unavailable', ...idle };
  }
  if (scope.kind === 'board' && search.history) {
    const history = source.history
      ? await readWorkbenchHistory(source.history, search, signal)
      : { state: 'unavailable' as const, entries: [], next: null };
    return { ...identity, ...idle, state: history.state, history };
  }
  if (scope.kind === 'catalogue') {
    const page = await source.catalogueReports(search.cursor, {
      ...(search.triage ? { triage: search.triage } : {}),
      status: search.queue === 'resolved' ? 'resolved' : 'pending',
      order: search.order,
    });
    return { ...identity, state: 'ready', ...idle, cases: bounded(page.reports).map(reportCase), next: page.next };
  }
  if (scope.kind === 'container') {
    if (!source.containerReports || search.queue === 'appeals') return { ...identity, state: 'unavailable', ...idle };
    const page = await source.containerReports(scope.target, search.cursor, {
      ...(search.triage ? { triage: search.triage } : {}),
      status: search.queue === 'resolved' ? 'resolved' : 'pending',
      order: search.order,
    });
    signal?.throwIfAborted();
    const reports = bounded(page.reports);
    if (reports.some((report) => !reportTargetsContainer(report, scope.target)))
      throw new WorkbenchReadFailure('unavailable');
    return {
      ...identity,
      state: 'ready',
      ...idle,
      cases: reports.map(reportCase),
      next: boundedQueueContinuation(page.next),
    };
  }
  if (search.queue === 'appeals') {
    const page = await source.boardAppeals(scope.boardId, search.cursor, search.case, search.publicationKind);
    const listed = bounded(page.appeals).flatMap((appeal) => {
      const item = appealCase(appeal);
      return item ? [{ item, appeal }] : [];
    });
    return {
      ...identity,
      state: 'ready',
      ...idle,
      cases: listed.map((entry) => entry.item),
      appeals: listed.map((entry) => entry.appeal),
      ...(page.selectedAppeal?.id === search.case ? { selectedAppeal: page.selectedAppeal } : {}),
      ...(page.provenance ? { provenance: page.provenance } : {}),
      ...(page.nativeSession ? { nativeSession: page.nativeSession } : {}),
      next: page.next,
    };
  }
  const page = await source.boardReports(scope.boardId, search.cursor, {
    ...(search.triage ? { triage: search.triage } : {}),
    status: search.queue === 'resolved' ? 'resolved' : 'pending',
    targetKind: search.targetKind,
    order: search.order,
    ...(search.publicationKind ? { publicationKind: search.publicationKind } : {}),
  });
  const reports = bounded(page.reports);
  return {
    ...identity,
    state: 'ready',
    ...idle,
    cases: reports.map(reportCase),
    reports,
    next: page.next,
  };
}

const auth = (authorization: string, signal?: AbortSignal) => ({
  headers: { authorization },
  fetch: { cache: 'no-store' as const, redirect: 'manual' as const, ...(signal ? { signal } : {}) },
});

type InstalledQueueSource = WorkbenchNativeSource & Required<Pick<WorkbenchNativeSource, 'containerReports'>>;

function nativeSource(
  client: KernelClient,
  authorization: string,
  origin: PrivateReaderOrigin | null,
  signal?: AbortSignal,
): InstalledQueueSource {
  const headers = auth(authorization, signal);
  return {
    history: historySource(client, authorization, signal),
    directory: nativeModerationDirectory(client, authorization, signal),
    async boardReports(boardId, cursor, selection) {
      const { publicationKind, ...query } = selection;
      const result = await client['publication-places']({ placeId: boardId }).reports.get({
        ...headers,
        query: {
          ...query,
          kind: publicationKind ?? 'discussion',
          limit: WORKBENCH_PAGE_SIZE,
          ...(cursor ? { cursor } : {}),
        },
      });
      if (result.error) throw new WorkbenchReadFailure(listFailure(result.status, result.error.value));
      if (!result.data) throw new WorkbenchReadFailure('unavailable');
      const rows = bounded(result.data.reports);
      return {
        reports: publishedReports(rows),
        reporters: new Map(rows.map(({ id, reporterId }) => [id, reporterId])),
        next: boundedQueueContinuation(result.data.next),
      };
    },
    async containerReports(target, cursor, selection) {
      const options = {
        ...headers,
        query: {
          ...selection,
          targetKind: target.kind,
          limit: WORKBENCH_PAGE_SIZE,
          ...(cursor ? { cursor } : {}),
        },
      };
      const result = await client.realms({ realmId: target.id }).reports.get(options);
      if (result.error) throw new WorkbenchReadFailure(listFailure(result.status, result.error.value));
      if (!result.data) throw new WorkbenchReadFailure('unavailable');
      return {
        reports: result.data.reports.map((row) => {
          if (!reportTargetsContainer(row, target)) throw new WorkbenchReadFailure('unavailable');
          const { id, revisionId, reason, evidence, createdAt, outcome, resolvedAt } = row;
          return {
            id,
            target,
            revisionId,
            reason,
            ...reportRuleFields(row, target.kind, reason),
            evidence,
            createdAt,
            outcome,
            resolvedAt,
            ...triageCase(row.triage),
          };
        }),
        reporters: new Map(result.data.reports.map(({ id, reporterId }) => [id, reporterId])),
        next: result.data.next,
      };
    },
    async boardAppeals(boardId, cursor, inspect, publicationKind) {
      const page = await readModerationAppealPage(
        client,
        {
          boardId,
          ...(cursor ? { cursor } : {}),
          ...(inspect ? { inspect } : {}),
          ...(publicationKind ? { publicationKind } : {}),
        },
        authorization,
        origin?.subject ?? '',
        origin,
        signal,
      );
      if (page.state !== 'ready')
        throw new WorkbenchReadFailure(
          page.state === 'closed' ? 'denied' : page.state === 'stale' ? 'stale' : 'unavailable',
        );
      return page;
    },
    async catalogueReports(cursor, selection) {
      const result = await client.catalogue.reports.get({
        query: {
          limit: WORKBENCH_PAGE_SIZE,
          ...(selection.triage ? { triage: selection.triage } : {}),
          status: selection.status,
          order: selection.order,
          targetKind: 'subject',
          ...(cursor ? { cursor } : {}),
        },
        ...headers,
      });
      if (result.error) throw new WorkbenchReadFailure(listFailure(result.status, result.error.value));
      if (!result.data) throw new WorkbenchReadFailure('unavailable');
      return {
        reports: result.data.reports.flatMap((report) =>
          report.target.kind === 'subject'
            ? [
                {
                  ...triageCase(report.triage),
                  ...reportRuleFields(report, report.target.kind, report.reason),
                  id: report.id,
                  target: { kind: 'subject' as const, id: report.target.id },
                  revisionId: report.revisionId,
                  reason: report.reason,
                  evidence: report.evidence,
                  createdAt: report.createdAt,
                  outcome: report.outcome,
                  resolvedAt: report.resolvedAt,
                },
              ]
            : [],
        ),
        next: boundedQueueContinuation(result.data.next),
      };
    },
  };
}

// Reuse the same anchor and visibility checks for a queue visit and its related-case admission.
function displayedQueue(source: InstalledQueueSource, signal: AbortSignal): InstalledQueueSource {
  const reportPosition = (page: { reports: readonly unknown[]; next: string | null }) => ({
    empty: page.reports.length === 0,
    next: page.next,
  });
  return {
    ...source,
    boardReports: (board, cursor, selection) =>
      readNativeWindow(cursor, signal, (next) => source.boardReports(board, next, selection), reportPosition),
    containerReports: (target, cursor, selection) =>
      readNativeWindow(cursor, signal, (next) => source.containerReports(target, next, selection), reportPosition),
    catalogueReports: (cursor, selection) =>
      readNativeWindow(cursor, signal, (next) => source.catalogueReports(next, selection), reportPosition),
    boardAppeals: (board, cursor, inspect, kind) =>
      inspect
        ? source.boardAppeals(board, cursor, inspect, kind)
        : readNativeWindow(
            cursor,
            signal,
            (next) => source.boardAppeals(board, next, undefined, kind),
            (page) => ({ empty: page.appeals.length === 0, next: page.next }),
          ),
  };
}

export async function readWorkbenchPage(
  client: KernelClient,
  search: WorkbenchSearch,
  authorization: string,
  readerOrigin: PrivateReaderOrigin,
  signal?: AbortSignal,
  purpose: 'queue' | 'metrics' = 'queue',
): Promise<WorkbenchRead> {
  try {
    signal?.throwIfAborted();
    const queue = purpose === 'queue' && !search.history && !search.case && workbenchQueueScope(search);
    const page = queue
      ? await withVerificationDeadline(
          (deadline) =>
            readWorkbench(
              displayedQueue(nativeSource(client, authorization, readerOrigin, deadline), deadline),
              search,
              deadline,
            ),
          signal,
        )
      : await readWorkbench(nativeSource(client, authorization, readerOrigin, signal), search, signal);
    signal?.throwIfAborted();
    return { ...page, generation: crypto.randomUUID(), readerOrigin, locale: getLocale() };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      ...emptyRead(search, readerOrigin, error instanceof WorkbenchReadFailure ? error.state : 'unavailable'),
      ...(error instanceof WorkbenchReadFailure && error.reason ? { unavailableReason: error.reason } : {}),
    };
  }
}

export const loadWorkbench = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    workbenchSearch(input && typeof input === 'object' ? (input as Record<string, unknown>) : {}),
  )
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    request.signal.throwIfAborted();
    await prepareSession(request, env as Partial<SessionEnv>);
    request.signal.throwIfAborted();
    const authorization = viewerCredential(request);
    const readerOrigin = await preparedPrivateReaderOrigin(request, authorization, workbenchReadKey(data));
    request.signal.throwIfAborted();
    if (!authorization || !readerOrigin) return emptyRead(data, null, 'denied');
    return readWorkbenchPage(kernelClient(), data, authorization, readerOrigin, request.signal);
  });

export const loadWorkbenchRelatedReports = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
    if (
      typeof value.reportId !== 'string' ||
      !value.reportId ||
      value.reportId.length > 128 ||
      !value.search ||
      typeof value.search !== 'object'
    )
      throw new TypeError('Invalid related reports request');
    return { reportId: value.reportId, search: workbenchSearch(value.search as Record<string, unknown>) };
  })
  .handler(async ({ data: { reportId, search } }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const scope = workbenchQueueScope(search);
    const cases: RelatedReportSummary[] = [];
    if (
      (scope?.kind !== 'board' && scope?.kind !== 'container') ||
      search.history ||
      search.case ||
      search.queue === 'appeals'
    )
      return { readerOrigin: null, cases };

    request.signal.throwIfAborted();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const readerOrigin = await preparedPrivateReaderOrigin(request, authorization);
    request.signal.throwIfAborted();
    if (!authorization || !readerOrigin) return { readerOrigin: null, cases };

    return {
      readerOrigin,
      cases: await readWorkbenchRelatedReports(
        kernelClient(),
        scope,
        search,
        reportId,
        authorization,
        readerOrigin,
        request.signal,
      ),
    };
  });

/** Re-admit the selected report from its original scoped queue before consuming the native related summaries. */
export async function readWorkbenchRelatedReports(
  client: KernelClient,
  scope: Extract<WorkbenchScope, { kind: 'board' | 'container' }>,
  search: WorkbenchSearch,
  reportId: string,
  authorization: string,
  readerOrigin: PrivateReaderOrigin,
  signal: AbortSignal,
): Promise<RelatedReportSummary[]> {
  const selection = {
    ...(search.triage ? { triage: search.triage } : {}),
    status: search.queue === 'resolved' ? 'resolved' : 'pending',
    order: search.order,
  } as const;
  const queue = await withVerificationDeadline((deadline) => {
    const source = displayedQueue(nativeSource(client, authorization, readerOrigin, deadline), deadline);
    return scope.kind === 'board'
      ? source.boardReports(scope.boardId, search.cursor, {
          ...selection,
          targetKind: search.targetKind,
          ...(search.publicationKind ? { publicationKind: search.publicationKind } : {}),
        })
      : source.containerReports(scope.target, search.cursor, selection);
  }, signal);
  if (!queue) return [];

  const listed = bounded(queue.reports);
  const anchor = listed.find((report) => report.id === reportId);
  if (!anchor) return [];

  // The original window supplies the anchor. The exact native read checks its target and related cases again.
  signal.throwIfAborted();
  const exact = await readModerationReportPage(
    client,
    scope.kind === 'board' ? { boardId: scope.boardId, reportId } : { container: scope.target, reportId },
    authorization,
    readerOrigin.subject,
    readerOrigin,
    { includeRelatedCases: true, signal },
  );
  signal.throwIfAborted();
  if (exact.state === 'error') throw new WorkbenchReadFailure('unavailable');
  const report = exact.reports[0];
  if (
    exact.state !== 'ready' ||
    !('inspection' in exact) ||
    exact.inspection?.currentState !== 'available' ||
    !('relatedCases' in exact) ||
    !Array.isArray(exact.relatedCases) ||
    report?.id !== anchor.id ||
    report.target.kind !== anchor.target.kind ||
    report.target.id !== anchor.target.id ||
    (scope.kind === 'board' && exact.inspection.destination?.placeId !== scope.boardId)
  )
    return [];

  const onPage = listed.filter(({ target }) => target.kind === anchor.target.kind && target.id === anchor.target.id);
  const current = new Map(onPage.map(({ id, outcome }) => [id, { id, outcome }]));
  for (const { id, outcome } of exact.relatedCases) current.set(id, { id, outcome });
  current.delete(report.id);
  const identityOnPage = new Set(onPage.map(({ id }) => id));
  return [report, ...current.values()].map(({ id, outcome }) => {
    const reporterId = identityOnPage.has(id) ? queue.reporters?.get(id) : undefined;
    return { id, outcome, ...(reporterId ? { reporterId } : {}) };
  });
}

export async function prepareWorkbenchRead(
  cache: QueryClient,
  search: WorkbenchSearch,
  read: WorkbenchReader,
  signal: AbortSignal,
): Promise<WorkbenchRead> {
  const original = Object.freeze(workbenchSearch(search));
  const locale = getLocale();
  // Observe successful replacements synchronously, before dispatch. A fetch-start event
  // leaves this incarnation intact; even an equal successful replacement retires it.
  const session = privateReaderSessionSource(cache);
  const revision = session.snapshot();
  const retired = new AbortController();
  const requestSignal = AbortSignal.any([signal, retired.signal]);
  const stop = session.subscribe(() => {
    if (session.snapshot() !== revision) retired.abort();
  });
  try {
    const page = await preparePrivateReaderRead(
      cache,
      workbenchReadKey(original),
      () => read(original, requestSignal),
      requestSignal,
    );
    requestSignal.throwIfAborted();
    const wrongLocale = getLocale() !== locale || (page.locale !== undefined && page.locale !== locale);
    return page.readerBinding.retired || !page.readerOrigin || wrongLocale
      ? {
          ...emptyRead(
            original,
            page.readerOrigin ?? null,
            page.readerBinding.retired || wrongLocale ? 'denied' : 'unavailable',
          ),
          locale,
          readerBinding: { ...page.readerBinding, retired: page.readerBinding.retired || wrongLocale },
        }
      : { ...page, locale };
  } finally {
    stop();
  }
}

export function workbenchQueueScope(
  search: WorkbenchSearch,
): Extract<WorkbenchScope, { kind: 'board' | 'catalogue' | 'container' }> | null {
  const scope = workbenchScope(search);
  return scope.kind === 'none' || scope.kind === 'realm' ? null : scope;
}
