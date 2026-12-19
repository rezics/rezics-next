import { triageFilter, type TriageFilter } from '../triage-model';
import { workbenchCaseHref as reportCaseHref } from '../workbench-case/read-model';
import {
  communityReportTarget,
  reportSelection,
  type CommunityReportTarget,
  type ReportSelection,
} from '../reports-read';

export const WORKBENCH_PAGE_SIZE = 20;
export type WorkbenchQueueKind = 'reports' | 'appeals' | 'resolved';
export type WorkbenchSearch = ReportSelection & {
  queue: WorkbenchQueueKind;
  triage?: TriageFilter;
  history?: true;
  historyCursor?: string;
  historyTargetKind?: 'all' | 'board' | 'thread' | 'post';
  historyDecision?: string;
  historyReturn?: true;
  scope?: 'catalogue' | CommunityReportTarget['kind'];
  container?: string;
  realm?: string;
  place?: string;
  publicationKind?: 'review';
  cursor?: string;
  realmsCursor?: string;
  boardsCursor?: string;
  directoryCursor?: string;
  /** Captured discovery operands, never authority or an external return destination. */
  directory?: true;
  directoryRealm?: string;
  /** Exact appeal inspection beside the captured bounded page; never a later-page scan. */
  case?: string;
};
export type WorkbenchScope =
  | { kind: 'none' }
  | { kind: 'realm'; realmId: string }
  | { kind: 'container'; target: CommunityReportTarget }
  | { kind: 'board'; realmId?: string; boardId: string }
  | { kind: 'catalogue' };

function token(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined;
}

function flag(value: unknown): true | undefined {
  return value === true || value === 'true' ? true : undefined;
}

/** One current queue identity. Catalogue never borrows a board or Realm selector. */
export function workbenchSearch(search: Record<string, unknown>): WorkbenchSearch {
  const selection = reportSelection(search);
  const place = token(search.place, 128);
  // Insights and Board reports link directly to the selected place's pending appeals.
  const appeals =
    search.queue === 'appeals' ||
    (search.queue === undefined && search.tab === 'appeals' && place && search.scope !== 'catalogue');
  const queue: WorkbenchQueueKind = appeals ? 'appeals' : search.queue === 'resolved' ? 'resolved' : 'reports';
  const triage = queue === 'reports' ? triageFilter(search.triage) : {};
  const cursor = token(search.cursor, 4096);
  const directoryCursor = token(search.directoryCursor, 4096);
  const directoryRealm = token(search.directoryRealm, 128);
  const directory = flag(search.directory);
  const discovery: Pick<WorkbenchSearch, 'directoryCursor' | 'directory' | 'directoryRealm'> = {
    ...(directoryCursor ? { directoryCursor } : {}),
    ...(directory ? { directory } : {}),
    ...(directory && directoryRealm ? { directoryRealm } : {}),
  };
  const container = communityReportTarget({ kind: search.scope, id: search.container });
  if (container) {
    return {
      queue: queue === 'resolved' ? 'resolved' : 'reports',
      status: queue === 'resolved' ? 'resolved' : 'pending',
      targetKind: 'all',
      order: selection.order,
      ...triage,
      scope: container.kind,
      container: container.id,
      ...(cursor ? { cursor } : {}),
    };
  }
  if (search.scope === 'catalogue') {
    return {
      queue,
      status: queue === 'resolved' ? 'resolved' : 'pending',
      targetKind: 'all',
      order: selection.order,
      ...triage,
      scope: 'catalogue',
      ...discovery,
      ...(cursor ? { cursor } : {}),
    };
  }
  const realm = token(search.realm, 128);
  const realmsCursor = token(search.realmsCursor, 4096);
  const boardsCursor = token(search.boardsCursor, 4096);
  const history = place ? flag(search.history) : undefined;
  const historyCursor = history ? token(search.historyCursor, 4096) : undefined;
  const historyTargetKind =
    history && ['board', 'thread', 'post'].includes(String(search.historyTargetKind))
      ? (search.historyTargetKind as 'board' | 'thread' | 'post')
      : undefined;
  const historyDecision = history ? token(search.historyDecision, 128) : undefined;
  const historyReturn = !history && place ? flag(search.historyReturn) : undefined;
  // History temporarily replaces the reader, while this ID remains its captured return selection.
  const selected = queue === 'appeals' && place ? token(search.case, 128) : undefined;
  return {
    queue,
    status: queue === 'resolved' ? 'resolved' : queue === 'reports' ? 'pending' : selection.status,
    ...triage,
    targetKind: selection.targetKind,
    order: selection.order,
    ...(realm ? { realm } : {}),
    ...(place ? { place } : {}),
    ...(place && search.publicationKind === 'review' ? { publicationKind: 'review' as const } : {}),
    ...(history ? { history } : {}),
    ...(historyCursor ? { historyCursor } : {}),
    ...(historyTargetKind ? { historyTargetKind } : {}),
    ...(historyDecision ? { historyDecision } : {}),
    ...(historyReturn ? { historyReturn } : {}),
    ...(selected ? { case: selected } : {}),
    ...(cursor ? { cursor } : {}),
    ...(realmsCursor ? { realmsCursor } : {}),
    ...(boardsCursor ? { boardsCursor } : {}),
    ...discovery,
  };
}

export function workbenchWithoutContinuation(search: WorkbenchSearch): WorkbenchSearch {
  return workbenchSearch({
    queue: search.queue,
    status: search.status,
    targetKind: search.targetKind,
    ...triageFilter(search.triage),
    order: search.order,
    ...(search.scope ? { scope: search.scope } : {}),
    ...(search.container ? { container: search.container } : {}),
    ...(search.realm ? { realm: search.realm } : {}),
    ...(search.place ? { place: search.place } : {}),
    ...(search.publicationKind ? { publicationKind: search.publicationKind } : {}),
    // Queue restarts and filters preserve the independent directory return frontier.
    ...(search.directory
      ? {
          directory: true,
          directoryCursor: search.directoryCursor,
          directoryRealm: search.directoryRealm,
        }
      : {}),
  });
}

/** Fixed local discovery return. Queue cursors, selections and filters never become directory operands. */
export function workbenchDirectorySearch(search: WorkbenchSearch, restart = false): WorkbenchSearch {
  const selected = workbenchScope(search);
  return workbenchSearch({
    realm: selected.kind === 'board' || selected.kind === 'catalogue' ? search.directoryRealm : search.realm,
    ...(!restart && search.directoryCursor ? { directoryCursor: search.directoryCursor } : {}),
  });
}

/** Keep the address operands as wire strings when the router validates and serializes again. */
export function workbenchQueueSearchParams(search: WorkbenchSearch): URLSearchParams {
  const params = new URLSearchParams({
    queue: search.queue,
    targetKind: search.targetKind,
    ...triageFilter(search.triage),
    order: search.order,
  });
  if (search.queue === 'appeals' && search.status !== 'all') params.set('status', search.status);
  if (search.scope) params.set('scope', search.scope);
  if (search.container) params.set('container', search.container);
  if (search.realm) params.set('realm', search.realm);
  if (search.place) params.set('place', search.place);
  if (search.publicationKind) params.set('publicationKind', search.publicationKind);
  if (search.cursor) params.set('cursor', search.cursor);
  if (search.case) params.set('case', search.case);
  if (search.history) params.set('history', 'true');
  if (search.historyCursor) params.set('historyCursor', search.historyCursor);
  if (search.historyTargetKind) params.set('historyTargetKind', search.historyTargetKind);
  if (search.historyDecision) params.set('historyDecision', search.historyDecision);
  if (search.historyReturn) params.set('historyReturn', 'true');
  if (search.realmsCursor) params.set('realmsCursor', search.realmsCursor);
  if (search.boardsCursor) params.set('boardsCursor', search.boardsCursor);
  if (search.directoryCursor) params.set('directoryCursor', search.directoryCursor);
  if (search.directory) params.set('directory', 'true');
  if (search.directoryRealm) params.set('directoryRealm', search.directoryRealm);
  return params;
}

export function workbenchQueueHref(search: WorkbenchSearch): string {
  return `/moderation/workbench?${workbenchQueueSearchParams(search)}`;
}

export function workbenchScope(search: WorkbenchSearch): WorkbenchScope {
  if (search.scope === 'catalogue') return { kind: 'catalogue' };
  const target = communityReportTarget({ kind: search.scope, id: search.container });
  if (target) return { kind: 'container', target };
  if (search.place) return { kind: 'board', boardId: search.place, ...(search.realm ? { realmId: search.realm } : {}) };
  if (search.realm) return { kind: 'realm', realmId: search.realm };
  return { kind: 'none' };
}

export function workbenchReadKey(search: WorkbenchSearch): string {
  const scope = workbenchScope(search);
  const realmId = scope.kind === 'realm' ? scope.realmId : scope.kind === 'board' ? (scope.realmId ?? '') : '';
  return JSON.stringify([
    scope.kind,
    search.publicationKind ?? 'discussion',
    scope.kind === 'board' ? scope.boardId : '',
    realmId,
    ...(scope.kind === 'container' ? [scope.target.kind, scope.target.id] : []),
    search.queue,
    search.status,
    search.targetKind,
    search.order,
    search.triage ?? '',
    search.history ? 'history' : '',
    search.historyCursor ?? '',
    search.historyTargetKind ?? 'all',
    search.historyDecision ?? '',
    search.historyReturn ? 'history-return' : '',
    search.cursor ?? '',
    search.realmsCursor ?? '',
    search.boardsCursor ?? '',
    search.directoryCursor ?? '',
    search.directoryRealm ?? '',
    search.directory ? 'directory' : '',
    search.case ?? '',
  ]);
}

/** Stable native case reference with the exact scoped page snapshot that listed it. */
export function workbenchCaseHref(item: { kind: 'report' | 'appeal'; id: string }, search: WorkbenchSearch): string {
  const scope = workbenchScope(search);
  if (scope.kind === 'catalogue') {
    const path = '/moderation/catalogue';
    return item.kind === 'report' ? `${path}?reportId=${encodeURIComponent(item.id)}` : path;
  }
  if (scope.kind === 'container' && item.kind === 'report')
    return reportCaseHref(item.id, {
      container: scope.target,
      status: search.status,
      targetKind: 'all',
      ...triageFilter(search.triage),
      order: search.order,
      ...(search.cursor ? { cursor: search.cursor } : {}),
      queue: search.queue === 'resolved' ? 'resolved' : 'reports',
    });
  if (scope.kind !== 'board') return '/moderation/workbench';
  if (item.kind === 'appeal') return workbenchQueueHref({ ...search, case: item.id });
  return reportCaseHref(item.id, {
    boardId: scope.boardId,
    ...(search.publicationKind ? { publicationKind: search.publicationKind } : {}),
    status: search.queue === 'resolved' ? 'resolved' : 'pending',
    targetKind: search.targetKind,
    ...triageFilter(search.triage),
    order: search.order,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.realm ? { realm: search.realm } : {}),
    queue: search.queue === 'resolved' ? 'resolved' : 'reports',
    ...(search.directory ? { directory: true as const } : {}),
    ...(search.directoryCursor ? { directoryCursor: search.directoryCursor } : {}),
    ...(search.directoryRealm ? { directoryRealm: search.directoryRealm } : {}),
  });
}
