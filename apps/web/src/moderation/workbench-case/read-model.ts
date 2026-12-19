import { triageFilter, type TriageFilter } from '../triage-model';
import {
  reportSelection,
  communityReportTarget,
  reportTargetsContainer,
  type CommunityReportTarget,
  type PrivateReportPage,
  type Report,
  type ReportReadInput,
  type ReportReadState,
  type ReportTargetValue,
  type ReportedRevision,
  type ResolvedReportTarget,
} from '../reports-read';

export type WorkbenchCaseSearch = {
  triage?: TriageFilter;
  cursor?: string;
  status: 'all' | 'pending' | 'resolved';
  targetKind: 'all' | 'board' | 'thread' | 'post';
  order: 'newest' | 'oldest';
  realm?: string;
  publicationKind?: 'review';
  queue?: 'reports' | 'resolved';
  directory?: true;
  directoryCursor?: string;
  directoryRealm?: string;
} & (
  | { boardId: string; container?: never; thread?: string; post?: string }
  | { container: CommunityReportTarget; boardId?: never; thread?: never; post?: never }
);

export function parseWorkbenchCaseSearch(input: Record<string, unknown>): WorkbenchCaseSearch | null {
  const container = communityReportTarget(
    typeof input.container === 'string' ? { kind: input.scope, id: input.container } : input.container,
  );
  if (input.container !== undefined) {
    if (
      !container ||
      input.boardId !== undefined ||
      input.thread !== undefined ||
      input.post !== undefined ||
      input.realm !== undefined ||
      input.directory !== undefined ||
      input.directoryCursor !== undefined ||
      input.directoryRealm !== undefined
    )
      return null;
  } else if (typeof input.boardId !== 'string' || !input.boardId || input.boardId.length > 128) return null;
  if (input.thread !== undefined && (typeof input.thread !== 'string' || input.thread.length > 128)) return null;
  if (input.post !== undefined && (typeof input.post !== 'string' || input.post.length > 128)) return null;
  if (input.cursor !== undefined && (typeof input.cursor !== 'string' || input.cursor.length > 4096)) return null;
  if (input.realm !== undefined && (typeof input.realm !== 'string' || input.realm.length > 128)) return null;
  if (input.queue !== undefined && input.queue !== 'reports' && input.queue !== 'resolved') return null;
  if (input.directory !== undefined && input.directory !== true && input.directory !== 'true') return null;
  if (
    input.directoryCursor !== undefined &&
    (typeof input.directoryCursor !== 'string' || !input.directoryCursor || input.directoryCursor.length > 4096)
  )
    return null;
  if (
    input.directoryRealm !== undefined &&
    (typeof input.directoryRealm !== 'string' || !input.directoryRealm || input.directoryRealm.length > 128)
  )
    return null;
  const selection = reportSelection(input);
  const triage = triageFilter(input.triage);
  if (input.triage !== triage.triage || (triage.triage && selection.status !== 'pending')) return null;
  for (const key of ['status', 'targetKind', 'order'] as const)
    if (input[key] !== undefined && input[key] !== selection[key]) return null;
  const queue = input.queue === 'resolved' || input.queue === 'reports' ? input.queue : undefined;
  if (queue === 'resolved' && selection.status !== 'resolved') return null;
  if (queue === 'reports' && selection.status === 'resolved') return null;
  if (container)
    return {
      container,
      ...triage,
      status: selection.status,
      targetKind: 'all',
      order: selection.order,
      ...(typeof input.cursor === 'string' && input.cursor ? { cursor: input.cursor } : {}),
      ...(queue ? { queue } : {}),
    };
  return {
    boardId: input.boardId as string,
    ...(input.publicationKind === 'review' ? { publicationKind: 'review' as const } : {}),
    ...selection,
    ...triage,
    ...(typeof input.thread === 'string' && input.thread ? { thread: input.thread } : {}),
    ...(typeof input.post === 'string' && input.post ? { post: input.post } : {}),
    ...(typeof input.cursor === 'string' && input.cursor ? { cursor: input.cursor } : {}),
    ...(typeof input.realm === 'string' && input.realm ? { realm: input.realm } : {}),
    ...(queue ? { queue } : {}),
    ...(input.directory === true || input.directory === 'true' ? { directory: true } : {}),
    ...(typeof input.directoryCursor === 'string' ? { directoryCursor: input.directoryCursor } : {}),
    ...(typeof input.directoryRealm === 'string' ? { directoryRealm: input.directoryRealm } : {}),
  };
}

export function workbenchCaseInput(search: WorkbenchCaseSearch, reportId: string): ReportReadInput {
  if (search.container) {
    return {
      container: search.container,
      reportId,
      ...reportSelection(search),
      ...triageFilter(search.triage),
      ...(search.cursor ? { cursor: search.cursor } : {}),
    };
  }
  return {
    boardId: search.boardId,
    reportId,
    ...triageFilter(search.triage),
    ...reportSelection(search),
    ...(search.thread ? { threadId: search.thread } : {}),
    ...(search.post ? { postId: search.post } : {}),
    ...(search.cursor ? { cursor: search.cursor } : {}),
  };
}

export function workbenchCaseSearchParams(search: WorkbenchCaseSearch): URLSearchParams {
  const selection = reportSelection(search);
  const params = new URLSearchParams({
    status: selection.status,
    targetKind: selection.targetKind,
    ...triageFilter(search.triage),
    order: selection.order,
    ...(!search.container ? { boardId: search.boardId } : {}),
    queue: search.queue ?? (selection.status === 'resolved' ? 'resolved' : 'reports'),
  });
  if (search.container) {
    params.set('scope', search.container.kind);
    params.set('container', search.container.id);
  }
  if (search.thread) params.set('thread', search.thread);
  if (search.post) params.set('post', search.post);
  if (search.cursor) params.set('cursor', search.cursor);
  if (search.realm) params.set('realm', search.realm);
  if (search.publicationKind) params.set('publicationKind', search.publicationKind);
  if (search.directory) params.set('directory', 'true');
  if (search.directoryCursor) params.set('directoryCursor', search.directoryCursor);
  if (search.directoryRealm) params.set('directoryRealm', search.directoryRealm);
  return params;
}

function asCaseSearch(input: WorkbenchCaseSearch | ReportReadInput): WorkbenchCaseSearch {
  const selection = reportSelection(input);
  const triage = triageFilter(input.triage);
  const thread = 'threadId' in input && input.threadId ? input.threadId : 'thread' in input ? input.thread : undefined;
  const post = 'postId' in input && input.postId ? input.postId : 'post' in input ? input.post : undefined;
  const realm = 'realm' in input && typeof input.realm === 'string' ? input.realm : undefined;
  const queue =
    'queue' in input && (input.queue === 'reports' || input.queue === 'resolved')
      ? input.queue
      : selection.status === 'resolved'
        ? 'resolved'
        : 'reports';
  if (input.container)
    return {
      container: input.container,
      ...selection,
      ...triage,
      ...(input.cursor ? { cursor: input.cursor } : {}),
      queue,
    };
  return {
    boardId: input.boardId,
    ...('publicationKind' in input && input.publicationKind === 'review' ? { publicationKind: 'review' as const } : {}),
    ...selection,
    ...triage,
    ...(thread ? { thread } : {}),
    ...(post ? { post } : {}),
    ...(input.cursor ? { cursor: input.cursor } : {}),
    ...(realm ? { realm } : {}),
    ...('directory' in input && input.directory ? { directory: true } : {}),
    ...('directoryCursor' in input && input.directoryCursor ? { directoryCursor: input.directoryCursor } : {}),
    ...('directoryRealm' in input && input.directoryRealm ? { directoryRealm: input.directoryRealm } : {}),
    queue,
  };
}

/** Stable case reference: the native report ID plus the exact scoped queue read that found it. */
export function workbenchCaseHref(reportId: string, input: WorkbenchCaseSearch | ReportReadInput): string {
  return `/moderation/cases/${encodeURIComponent(reportId)}?${workbenchCaseSearchParams(asCaseSearch(input))}`;
}

/** Reconstruct the captured workbench queue, including board, filter, order and cursor. */
export function workbenchCaseQueueHref(input: WorkbenchCaseSearch | ReportReadInput): string {
  const search = asCaseSearch(input);
  const params = new URLSearchParams({
    queue: search.queue ?? (search.status === 'resolved' ? 'resolved' : 'reports'),
    ...(!search.container ? { place: search.boardId } : {}),
    targetKind: search.targetKind,
    ...triageFilter(search.triage),
    order: search.order,
  });
  if (search.container) {
    params.set('scope', search.container.kind);
    params.set('container', search.container.id);
  }
  if (search.realm) params.set('realm', search.realm);
  if (search.publicationKind) params.set('publicationKind', search.publicationKind);
  if (search.directory) params.set('directory', 'true');
  if (search.directoryCursor) params.set('directoryCursor', search.directoryCursor);
  if (search.directoryRealm) params.set('directoryRealm', search.directoryRealm);
  if (search.cursor) params.set('cursor', search.cursor);
  return `/moderation/workbench?${params}`;
}

export type WorkbenchCaseResult =
  | { state: 'ready'; report: Report; target: ResolvedReportTarget | undefined; revision: ReportTargetValue | null }
  | { state: 'empty' | 'unavailable' }
  | { state: Exclude<ReportReadState, 'ready'> };

type CaseRead = Pick<PrivateReportPage, 'state' | 'reports' | 'targets' | 'revisions'> & {
  reports: readonly Report[];
  targets: readonly ResolvedReportTarget[];
  revisions: readonly ReportedRevision[];
};

/** Selects only an exact report present on the referenced native page. */
export function workbenchCaseFromPage(
  page: CaseRead,
  reportId: string,
  container?: CommunityReportTarget,
): WorkbenchCaseResult {
  if (page.state !== 'ready') return { state: page.state };
  if (page.reports.length === 0) return { state: 'empty' };
  const report = page.reports.find((entry) => entry.id === reportId);
  if (!report) return { state: 'unavailable' };
  const kind: string = (report.target as { kind: string }).kind;
  if (container ? !reportTargetsContainer(report, container) : !['board', 'thread', 'post'].includes(kind))
    return { state: 'unavailable' };
  const key = `${kind}:${report.target.id}`;
  const target = page.targets.find((entry) => entry.key === key && entry.kind === kind);
  const revision = page.revisions.find((entry) => entry.reportId === report.id)?.value ?? null;
  return { state: 'ready', report, target, revision };
}
