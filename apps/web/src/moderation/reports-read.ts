import { triageCase, triageFilter, type TriageCase, type TriageFilter } from './triage-model';
import type { QueryClient } from '@tanstack/react-query';
import type { KernelClient } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { notFound } from '@tanstack/react-router';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from './private-reader-origin';
import { preparePrivateReaderRead, type PrivateReaderRead } from './private-reader-lifetime';
import type { ModerationEvidence } from './target-context';
import { reportRuleFields, withCitedRule, type ReportRule } from './report-rule';

export type ReportSelection = {
  status: 'all' | 'pending' | 'resolved';
  targetKind: 'all' | 'board' | 'thread' | 'post';
  order: 'newest' | 'oldest';
};
export const DEFAULT_REPORT_SELECTION: ReportSelection = { status: 'all', targetKind: 'all', order: 'newest' };
export function reportSelection(input: Record<string, unknown>): ReportSelection {
  return {
    status: input.status === 'pending' || input.status === 'resolved' ? input.status : 'all',
    targetKind:
      input.targetKind === 'board' || input.targetKind === 'thread' || input.targetKind === 'post'
        ? input.targetKind
        : 'all',
    order: input.order === 'oldest' ? 'oldest' : 'newest',
  };
}
export type CommunityReportTarget = { kind: 'realm'; id: string };
type BoardReportReadInput = Partial<ReportSelection> & {
  boardId: string;
  container?: never;
  threadId?: string;
  postId?: string;
  cursor?: string;
  reportId: string;
};
type CommunityReportReadInput = Partial<ReportSelection> & {
  container: CommunityReportTarget;
  boardId?: never;
  threadId?: never;
  postId?: never;
  cursor?: string;
  reportId: string;
};
export type ReportReadInput = (BoardReportReadInput | CommunityReportReadInput) & { triage?: TriageFilter };
export function communityReportTarget(value: unknown): CommunityReportTarget | null {
  const target = record(value);
  return target &&
    target.kind === 'realm' &&
    typeof target.id === 'string' &&
    target.id.length > 0 &&
    target.id.length <= 128
    ? { kind: target.kind, id: target.id }
    : null;
}
/** A response may render only for the route generation that requested it. */
export function reportPageIsCurrent(page: { readKey: string }, input: ReportReadInput): boolean {
  return page.readKey === reportReadKey(input);
}
/** Queue filters and the return cursor do not select the report or grant scope. */
export function reportReadKey(input: ReportReadInput): string {
  return JSON.stringify([
    'report-inspection',
    input.reportId,
    ...(input.container ? [input.container.kind, input.container.id] : ['publication', input.boardId]),
  ]);
}
export type ReportReadState = 'ready' | 'loading' | 'denied' | 'error' | 'stale' | 'unavailable';
export type Report = TriageCase &
  ReportRule & {
    id: string;
    target: { kind: 'board' | 'thread' | 'post' | 'realm'; id: string };
    revisionId: string | null;
    reason: string;
    evidence: string | null;
    createdAt: string;
    outcome: 'actioned' | 'dismissed' | 'withdrawn' | null;
    resolvedAt: string | null;
  };
type ReportRecord = Omit<Report, 'target'> & { target: { kind: string; id: string } };
export function reportTargetsContainer(report: ReportRecord, target: CommunityReportTarget): boolean {
  return report.target.kind === target.kind && report.target.id === target.id;
}
export type ReportTargetValue =
  | null
  | string
  | number
  | boolean
  | DocumentSnapshot
  | ModerationEvidence
  | readonly ReportTargetValue[]
  | { readonly [key: string]: ReportTargetValue | undefined };
export type ResolvedReportTarget = { key: string; kind: Report['target']['kind']; value: ReportTargetValue | null };

export type ReportInspectionRead = Readonly<{
  currentState: 'available' | 'taken-down' | 'erased' | 'withheld' | 'unavailable';
  reportedRevisionState: 'available' | 'taken-down' | 'erased' | 'withheld' | 'unavailable' | null;
  destination: Readonly<{ placeId: string; threadId: string }> | null;
  canDismiss: boolean;
  canTakeDown: boolean;
  canRestrictRevision?: boolean;
  canInspectRestricted?: boolean;
}>;

/** Board/thread/post queues keep those kinds; subject reports stay on the catalogue reports surface. */
export function publishedReports(reports: readonly ReportRecord[]): Report[] {
  return reports.flatMap((row) => {
    const { id, target, revisionId, reason, evidence, createdAt, outcome, resolvedAt, triage } = row;
    const kind = target.kind;
    if (kind !== 'board' && kind !== 'thread' && kind !== 'post') return [];
    return [
      {
        id,
        target: { kind, id: target.id },
        revisionId,
        reason,
        ...reportRuleFields(row, kind, reason),
        evidence,
        createdAt,
        outcome,
        resolvedAt,
        ...triageCase(triage),
      },
    ];
  });
}

export type ReportedRevision = { reportId: string; value: ReportTargetValue | null };

export const loadModerationReports = createServerFn({ method: 'GET' })
  .validator((input: unknown): ReportReadInput => {
    if (!input || typeof input !== 'object') throw notFound();
    const value = input as Record<string, unknown>;
    const reportId = value.reportId;
    if (typeof reportId !== 'string' || !reportId || reportId.length > 128) throw notFound();
    if (value.threadId !== undefined && (typeof value.threadId !== 'string' || value.threadId.length > 128))
      throw notFound();
    if (value.postId !== undefined && (typeof value.postId !== 'string' || value.postId.length > 128)) throw notFound();
    if (value.cursor !== undefined && (typeof value.cursor !== 'string' || value.cursor.length > 4096))
      throw notFound();
    const selection = { ...reportSelection(value), ...triageFilter(value.triage) };
    if (value.triage !== selection.triage) throw notFound();
    for (const key of ['status', 'targetKind', 'order'] as const)
      if (value[key] !== undefined && value[key] !== selection[key]) throw notFound();
    if (value.container !== undefined) {
      const container = communityReportTarget(value.container);
      if (!container || value.boardId !== undefined || value.threadId !== undefined || value.postId !== undefined)
        throw notFound();
      return {
        ...selection,
        container,
        reportId,
        ...(typeof value.cursor === 'string' && value.cursor ? { cursor: value.cursor } : {}),
      };
    }
    if (typeof value.boardId !== 'string' || !value.boardId || value.boardId.length > 128) throw notFound();
    return {
      ...selection,
      boardId: value.boardId,
      reportId,
      ...(typeof value.threadId === 'string' ? { threadId: value.threadId } : {}),
      ...(typeof value.postId === 'string' ? { postId: value.postId } : {}),
      ...(typeof value.cursor === 'string' && value.cursor ? { cursor: value.cursor } : {}),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const checking = request.headers.has('X-Moderation-Visit');
    const readerOrigin = await preparedPrivateReaderOrigin(request, authorization, reportReadKey(data));
    if (!authorization || !readerOrigin) {
      if (!checking) throw notFound();
      return {
        readerOrigin: null,
        viewerId: '',
        readKey: reportReadKey(data),
        generation: crypto.randomUUID(),
        input: data,
        reports: [],
        targets: [],
        revisions: [],
        next: null,
        state: 'denied' as const,
      };
    }
    return readModerationReportPage(kernelClient(), data, authorization, readerOrigin.subject, readerOrigin, {
      signal: request.signal,
      checking,
    });
  });

/** The exact receipt supplies both independent content observations and action advice. */
export async function readModerationReportPage(
  client: KernelClient,
  data: ReportReadInput,
  authorization: string,
  viewerId: string,
  readerOrigin?: PrivateReaderOrigin | null,
  options?: { includeRelatedCases?: true; signal: AbortSignal; checking?: boolean },
) {
  const identity = {
    readerOrigin: readerOrigin ?? null,
    readKey: reportReadKey(data),
    viewerId,
    generation: crypto.randomUUID(),
    input: { ...data, ...reportSelection(data) },
  };
  const closed = (state: 'error' | 'denied' | 'unavailable') => ({
    ...identity,
    state,
    reports: [],
    next: null,
    targets: [],
    revisions: [],
    inspection: undefined,
  });
  try {
    const result = await client.reports({ id: data.reportId }).get({
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', ...(options ? { signal: options.signal } : {}) },
      ...(options?.includeRelatedCases ? { query: { includeRelatedCases: 'true' as const } } : {}),
    });
    if (result.error) {
      if (result.status === 404) return closed('unavailable');
      return closed(result.status === 401 || result.status === 403 ? 'denied' : 'error');
    }
    const inspected = reportInspectionEnvelope(result.data, data.reportId);
    if (!inspected) return closed('unavailable');
    const { report, inspection, target, revision } = inspected;
    if (
      data.container
        ? !reportTargetsContainer(report, data.container)
        : report.target.kind === 'realm' ||
          (inspection.destination !== null && inspection.destination.placeId !== data.boardId)
    )
      return closed('unavailable');
    return {
      ...identity,
      reports: [
        options?.includeRelatedCases || options?.checking
          ? report
          : await withCitedRule(client, authorization, report, options?.signal),
      ],
      next: null,
      targets: [target],
      revisions: [{ reportId: report.id, value: revision }],
      inspection,
      ...(options?.includeRelatedCases ? { relatedCases: result.data?.inspection?.relatedCases } : {}),
      state: 'ready' as const,
    };
  } catch {
    return closed('error');
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Only the requested report and independently disclosed observations enter the private case. */
function reportInspectionEnvelope(
  value: unknown,
  requestedId: string,
): {
  report: Report;
  target: ResolvedReportTarget;
  revision: ReportTargetValue | null;
  inspection: ReportInspectionRead;
} | null {
  const envelope = record(value);
  const rawReport = record(envelope?.report);
  const rawTarget = record(rawReport?.target);
  const rawInspection = record(envelope?.inspection);
  const current = record(rawInspection?.currentTarget);
  const revision = record(rawInspection?.reportedRevision);
  const viewer = record(rawInspection?.viewer);
  if (
    !rawReport ||
    !rawTarget ||
    !rawInspection ||
    !current ||
    !revision ||
    !viewer ||
    rawReport.id !== requestedId ||
    typeof rawTarget.id !== 'string' ||
    !rawTarget.id ||
    (rawTarget.kind !== 'board' &&
      rawTarget.kind !== 'thread' &&
      rawTarget.kind !== 'post' &&
      rawTarget.kind !== 'realm') ||
    typeof rawReport.reason !== 'string' ||
    !['actioned', 'dismissed', 'withdrawn', null].includes(rawReport.outcome as string | null) ||
    typeof rawReport.createdAt !== 'string' ||
    typeof viewer.canDismiss !== 'boolean' ||
    typeof viewer.canTakeDown !== 'boolean' ||
    typeof current.state !== 'string' ||
    typeof revision.state !== 'string'
  )
    return null;
  const report: Report = {
    ...triageCase(rawReport.triage, rawInspection.notes),
    id: requestedId,
    target: { kind: rawTarget.kind, id: rawTarget.id },
    revisionId: typeof rawReport.revisionId === 'string' ? rawReport.revisionId : null,
    reason: rawReport.reason,
    ...reportRuleFields(rawReport, rawTarget.kind, rawReport.reason),
    evidence: typeof rawReport.evidence === 'string' ? rawReport.evidence : null,
    createdAt: rawReport.createdAt,
    outcome: rawReport.outcome as Report['outcome'],
    resolvedAt: typeof rawReport.resolvedAt === 'string' ? rawReport.resolvedAt : null,
  };
  const isContainer = report.target.kind === 'realm';
  if (isContainer && report.revisionId) return null;
  const currentState = current.state as ReportInspectionRead['currentState'];
  if (!['available', 'taken-down', 'erased', 'withheld', 'unavailable'].includes(currentState)) return null;
  const reportedState = revision.state as ReportInspectionRead['currentState'];
  if (!['available', 'taken-down', 'erased', 'withheld', 'unavailable'].includes(reportedState)) return null;
  const content = report.target.kind === 'post' || report.target.kind === 'thread';
  const targetValue = content && currentState === 'available' ? record(current.value) : null;
  let destination: ReportInspectionRead['destination'] = null;
  if (content && currentState === 'available') {
    const address = record(current.destination);
    if (
      !targetValue ||
      targetValue.id !== report.target.id ||
      !address ||
      typeof address.placeId !== 'string' ||
      !address.placeId ||
      typeof address.threadId !== 'string' ||
      !address.threadId ||
      (report.target.kind === 'thread' && address.threadId !== report.target.id) ||
      (targetValue.placeId !== undefined && targetValue.placeId !== address.placeId) ||
      (targetValue.threadId !== undefined && targetValue.threadId !== address.threadId)
    )
      return null;
    destination = { placeId: address.placeId, threadId: address.threadId };
  }
  const postRevision = content && reportedState === 'available' ? record(revision.value) : null;
  if (
    reportedState === 'available' &&
    (!report.revisionId ||
      !postRevision ||
      typeof postRevision.id !== 'string' ||
      !postRevision.id ||
      postRevision.revisionId !== report.revisionId ||
      (report.target.kind === 'post'
        ? postRevision.id !== report.target.id
        : postRevision.threadId !== report.target.id))
  )
    return null;
  return {
    report,
    target: {
      key: `${report.target.kind}:${report.target.id}`,
      kind: report.target.kind,
      value: targetValue as ReportTargetValue | null,
    },
    revision: postRevision as ReportTargetValue | null,
    inspection: {
      currentState,
      reportedRevisionState: report.revisionId ? reportedState : null,
      destination,
      canDismiss: viewer.canDismiss,
      ...(viewer.canInspectRestricted === true && report.revisionId && reportedState !== 'available'
        ? { canInspectRestricted: true }
        : {}),
      canTakeDown: content && currentState === 'available' && viewer.canTakeDown,
      ...(viewer.canRestrictRevision === true &&
      report.target.kind === 'post' &&
      postRevision &&
      viewer.canTakeDown &&
      currentState === 'available' &&
      report.outcome === null
        ? { canRestrictRevision: true }
        : {}),
    },
  };
}

export type PrivateReportPage = PrivateReaderRead & {
  readKey: string;
  viewerId: string;
  generation: string;
  input: ReportReadInput;
  state: ReportReadState;
  reports: Report[];
  next: null;
  targets: ResolvedReportTarget[];
  revisions: ReportedRevision[];
  inspection?: ReportInspectionRead | undefined;
};

export async function prepareModerationReportRead(
  client: QueryClient,
  input: ReportReadInput,
  read: (input: ReportReadInput) => Promise<PrivateReportPage>,
  signal: AbortSignal,
): Promise<PrivateReportPage> {
  const original = Object.freeze({ ...input, ...reportSelection(input) });
  const page = await preparePrivateReaderRead(client, reportReadKey(original), () => read(original), signal);
  return page.readerBinding.retired || !page.readerOrigin
    ? {
        ...page,
        reports: [],
        targets: [],
        revisions: [],
        next: null,
        inspection: undefined,
        state: page.readerBinding.retired ? 'denied' : 'error',
      }
    : page;
}
