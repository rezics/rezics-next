import { readWithin } from '../kernel/read-deadline';
import { readNativeWindow } from '@rezics/ui/lib/read-native-window';
import { triageCase, type TriageCase } from './triage-model';
import type { QueryClient } from '@tanstack/react-query';
import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from './private-reader-origin';
import { preparePrivateReaderRead, type PrivateReaderRead } from './private-reader-lifetime';
import { isCanonicalPublicHandle } from '../accounts/public-profile/handle';
import { catalogueReportFilter } from './catalogue-reports-address';
import { reportRuleFields } from './report-rule';

export const CATALOGUE_REPORTS_LIMIT = 50;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const invalidInput = '\u0000invalid';
const inspectionStates = new Set(['available', 'taken-down', 'erased', 'withheld', 'unavailable']);

export type CatalogueReportKind = 'subject' | 'account' | 'manuscript';
type CatalogueReportFilter = Exclude<CatalogueReportKind, 'subject'>;

export type CatalogueManuscriptInspection = {
  available: boolean;
  canDismiss: boolean;
  canTakeDown: boolean;
};
export type CatalogueAccountInspection = {
  canDismiss: boolean;
  profile: { handle: string; displayName: string | null } | null;
};
export type CatalogueReport = TriageCase & {
  canDismiss?: boolean;
  id: string;
  target: { kind: CatalogueReportKind; id: string };
  accountInspection?: CatalogueAccountInspection;
  manuscriptInspection?: CatalogueManuscriptInspection;
  revisionId: string | null;
  reason: string;
  evidence: string | null;
  createdAt: string;
  outcome: 'actioned' | 'dismissed' | 'withdrawn' | null;
  resolvedAt: string | null;
};
export type CatalogueReportsResult =
  | { state: 'loaded'; reports: CatalogueReport[]; next: string | null }
  | { state: 'denied' | 'error' | 'stale'; reports: []; next: null };
export type CatalogueReportsRead = PrivateReaderRead & {
  cursor: string | null;
  reportId?: string | null;
  targetKind?: CatalogueReportFilter;
  readerOrigin: PrivateReaderOrigin | null;
  result: CatalogueReportsResult;
};
export type CatalogueReportInput = { cursor?: string; reportId?: string; targetKind?: CatalogueReportFilter };
export type CatalogueReportsReader = (
  input: CatalogueReportInput,
  check?: { headers: HeadersInit; signal: AbortSignal },
) => Promise<CatalogueReportsRead>;

export function catalogueReportsReadKey(cursor?: string, reportId?: string, targetKind?: CatalogueReportFilter) {
  const key = reportId === undefined ? ['catalogue-reports', cursor ?? ''] : ['catalogue-report', reportId];
  return JSON.stringify(targetKind ? [...key, targetKind] : key);
}

function codeOf(error: unknown): unknown {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined;
}

function pageFailure(status: number, error: unknown): Exclude<CatalogueReportsResult['state'], 'loaded'> {
  const code = codeOf(error);
  if ((status === 400 && code === 'invalid_cursor') || (status === 409 && code === 'stale_cursor')) return 'stale';
  if ([401, 403, 404].includes(status)) return 'denied';
  return 'error';
}

function emptyRead(
  cursor: string | undefined,
  readerOrigin: PrivateReaderOrigin | null,
  state: 'denied' | 'error' | 'stale',
  targetKind?: CatalogueReportFilter,
): CatalogueReportsRead {
  return {
    cursor: cursor ?? null,
    ...(targetKind ? { targetKind } : {}),
    readerOrigin,
    result: { state, reports: [], next: null },
  };
}

function projectCatalogueReport(
  report: Omit<CatalogueReport, 'target'> & { target: { id: string } },
  kind: CatalogueReportKind,
): CatalogueReport {
  reportRuleFields(report, kind, report.reason);
  return {
    ...triageCase(report.triage),
    id: report.id,
    target: { kind, id: report.target.id },
    revisionId: report.revisionId,
    reason: report.reason,
    evidence: report.evidence,
    createdAt: report.createdAt,
    outcome: report.outcome,
    resolvedAt: report.resolvedAt,
  };
}

function validManuscriptReport(report: {
  id: string;
  target: { id: string };
  revisionId: string | null;
  reason: string;
  evidence: string | null;
}) {
  return (
    typeof report.id === 'string' &&
    uuid.test(report.id) &&
    typeof report.target.id === 'string' &&
    uuid.test(report.target.id) &&
    ['off_topic', 'inappropriate', 'spam', 'illegal', 'other'].includes(report.reason) &&
    (report.evidence === null || typeof report.evidence === 'string') &&
    typeof report.revisionId === 'string' &&
    uuid.test(report.revisionId)
  );
}

async function readExactCatalogueReport(
  client: KernelClient,
  requestedId: string | undefined,
  authorization: string | null,
  readerOrigin: PrivateReaderOrigin | null,
  targetKind?: CatalogueReportFilter,
  check?: AbortSignal,
): Promise<CatalogueReportsRead> {
  const reportId = typeof requestedId === 'string' && uuid.test(requestedId) ? requestedId : null;
  const refused = (state: 'denied' | 'error') => ({
    ...emptyRead(undefined, authorization ? readerOrigin : null, state, targetKind),
    reportId,
  });
  if (!reportId || !authorization || !readerOrigin) return refused('denied');
  try {
    const result = await client.reports({ id: reportId }).get({
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', ...(check ? { signal: check } : {}) },
    });
    if (result.error || result.status !== 200)
      return refused([401, 403, 404].includes(result.status) ? 'denied' : 'error');
    const envelope = result.data;
    const report = envelope?.report;
    const kind: unknown = report?.target?.kind;
    const inspection = envelope && Object.hasOwn(envelope, 'inspection') ? envelope.inspection : undefined;
    if (
      !inspection ||
      !inspectionStates.has(inspection.currentTarget?.state) ||
      !inspectionStates.has(inspection.reportedRevision?.state) ||
      typeof inspection.viewer?.canDismiss !== 'boolean' ||
      typeof inspection.viewer?.canTakeDown !== 'boolean' ||
      !report ||
      'targetAvailability' in report ||
      report.id !== reportId ||
      (kind !== 'subject' && kind !== 'account' && kind !== 'manuscript') ||
      (targetKind !== undefined && kind !== targetKind) ||
      (check && kind !== (targetKind ?? 'subject')) ||
      typeof report.target.id !== 'string' ||
      !uuid.test(report.target.id) ||
      (kind === 'manuscript' ? !validManuscriptReport(report) : report.revisionId !== null) ||
      typeof report.reason !== 'string' ||
      (report.evidence !== null && typeof report.evidence !== 'string') ||
      typeof report.createdAt !== 'string' ||
      (report.outcome !== null &&
        report.outcome !== 'actioned' &&
        report.outcome !== 'dismissed' &&
        report.outcome !== 'withdrawn') ||
      (report.resolvedAt !== null && typeof report.resolvedAt !== 'string')
    )
      return refused('denied');
    const projected: CatalogueReport = {
      ...projectCatalogueReport(report, kind),
      ...(!check ? triageCase(report.triage, inspection.notes) : {}),
      canDismiss: inspection.viewer.canDismiss,
    };
    if (kind === 'manuscript') {
      // Both observations describe the reported public selection. Neither supplies the working head.
      const { currentTarget, reportedRevision, viewer } = inspection;
      if (
        currentTarget.state !== reportedRevision.state ||
        currentTarget.value !== null ||
        currentTarget.destination !== null ||
        reportedRevision.value !== null ||
        reportedRevision.destination !== null
      )
        return refused('denied');
      const available = reportedRevision.state === 'available';
      projected.manuscriptInspection = {
        available,
        canDismiss: viewer.canDismiss,
        canTakeDown: available && viewer.canTakeDown,
      };
    } else if (kind === 'account') {
      const current = inspection.currentTarget;
      const profile =
        current.state === 'available' && current.value && typeof current.value === 'object'
          ? (current.value as Record<string, unknown>)
          : null;
      projected.accountInspection = {
        canDismiss: inspection.viewer.canDismiss,
        profile:
          profile?.id === projected.target.id && isCanonicalPublicHandle(profile.handle)
            ? {
                handle: profile.handle,
                displayName: typeof profile.displayName === 'string' ? profile.displayName : null,
              }
            : null,
      };
    }
    return {
      cursor: null,
      reportId,
      ...(targetKind ? { targetKind } : {}),
      readerOrigin,
      result: { state: 'loaded', reports: [projected], next: null },
    };
  } catch {
    return refused('error');
  }
}

/** Use the native Global catalogue page and retain only the report fields the moderator needs. */
export async function readCatalogueReports(
  client: KernelClient,
  input: CatalogueReportInput,
  authorization: string | null,
  readerOrigin: PrivateReaderOrigin | null,
  caller?: AbortSignal,
): Promise<CatalogueReportsRead> {
  const { cursor, reportId, targetKind } = input;
  if (Object.hasOwn(input, 'reportId'))
    return readExactCatalogueReport(client, reportId, authorization, readerOrigin, targetKind, caller);
  if (!authorization || !readerOrigin) return emptyRead(cursor, null, 'denied', targetKind);
  try {
    const kind = targetKind ?? 'subject';
    const result = await readWithin(
      (signal) =>
        readNativeWindow(
          cursor,
          signal,
          (after) =>
            client.catalogue.reports.get({
              query: {
                limit: CATALOGUE_REPORTS_LIMIT,
                targetKind: kind,
                ...(after === undefined ? {} : { cursor: after }),
              },
              headers: { authorization },
              fetch: { cache: 'no-store', redirect: 'manual', signal },
            }),
          (page) =>
            page.error || page.status !== 200 || !page.data
              ? null
              : { empty: page.data.reports.length === 0, next: page.data.next },
        ),
      caller,
      10_000,
    );
    if (result.error)
      return emptyRead(cursor, readerOrigin, pageFailure(result.status, result.error.value), targetKind);
    if (result.status !== 200 || !result.data || result.data.reports.length > CATALOGUE_REPORTS_LIMIT)
      return emptyRead(cursor, readerOrigin, 'error', targetKind);
    const reports = result.data.reports.flatMap((report) =>
      report.target.kind === kind && (kind !== 'manuscript' || validManuscriptReport(report))
        ? [projectCatalogueReport(report, kind)]
        : [],
    );
    return {
      cursor: cursor ?? null,
      ...(targetKind ? { targetKind } : {}),
      readerOrigin,
      result: { state: 'loaded', reports, next: result.data.next },
    };
  } catch {
    return emptyRead(cursor, readerOrigin, 'error', targetKind);
  }
}

/** Current Subject content comes from its ordinary exact read; redirects and refusals stay unavailable. */
export type CatalogueSubjectResult =
  | {
      state: 'loaded';
      subject: { id: string; label: string; description: string | null; type: string };
      report?: CatalogueReport | null;
    }
  | { state: 'unavailable'; report?: CatalogueReport | null; canRequestRestore?: boolean }
  | { state: 'error' };
export type CatalogueSubjectRead = PrivateReaderRead & {
  subjectId: string;
  readerOrigin: PrivateReaderOrigin | null;
  result: CatalogueSubjectResult;
};
export type CatalogueSubjectReader = (subjectId: string, reportId: string) => Promise<CatalogueSubjectRead>;

export async function readCatalogueSubject(
  client: KernelClient,
  subjectId: string,
  reportId: string,
  authorization: string | null,
  readerOrigin: PrivateReaderOrigin | null,
  signal?: AbortSignal,
): Promise<CatalogueSubjectRead> {
  if (!uuid.test(subjectId) || !uuid.test(reportId) || !authorization || !readerOrigin)
    return { subjectId, readerOrigin: null, result: { state: 'unavailable' } };
  try {
    const [subjectResult, reportsResult] = await Promise.all([
      client.subjects({ id: subjectId }).get({
        headers: { authorization },
        fetch: { redirect: 'manual', ...(signal ? { signal } : {}) },
      }),
      client.subjects({ id: subjectId }).reports.get({
        query: { limit: CATALOGUE_REPORTS_LIMIT, order: 'newest', status: 'all', targetKind: 'subject' },
        fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
        headers: { authorization },
      }),
    ]);
    if (reportsResult.error) {
      return {
        subjectId,
        readerOrigin,
        result: { state: [401, 403, 404].includes(reportsResult.status) ? 'unavailable' : 'error' },
      };
    }
    const selected = reportsResult.data?.reports.find(
      (report) => report.id === reportId && report.target.kind === 'subject' && report.target.id === subjectId,
    );
    const report = selected ? projectCatalogueReport(selected, 'subject') : null;
    const subject = subjectResult.data?.subject;
    if (subjectResult.status === 200 && !subjectResult.error && subject?.id === subjectId && reportsResult.data) {
      return {
        subjectId,
        readerOrigin,
        result: {
          state: 'loaded',
          subject: {
            id: subject.id,
            label: subject.labels.en ?? Object.values(subject.labels)[0] ?? subject.id,
            description: subject.descriptions.en ?? Object.values(subject.descriptions)[0] ?? null,
            type: subject.type,
          },
          report,
        },
      };
    }
    // A successful private list still supplies the report outcome when a
    // visibility reduction has removed the ordinary Subject. A redirect or
    // failed report read gives no basis for offering restoration.
    return {
      subjectId,
      readerOrigin,
      result:
        subjectResult.status >= 500
          ? { state: 'error' }
          : { state: 'unavailable', report, canRequestRestore: subjectResult.status === 404 && !!reportsResult.data },
    };
  } catch {
    return { subjectId, readerOrigin, result: { state: 'error' } };
  }
}

function validateCatalogueReportInput(input: unknown): CatalogueReportInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { cursor: invalidInput };
  const { cursor, reportId, targetKind } = input as Record<string, unknown>;
  const filter = catalogueReportFilter(targetKind);
  if (Object.hasOwn(input, 'reportId'))
    return { ...filter, reportId: typeof reportId === 'string' && uuid.test(reportId) ? reportId : invalidInput };
  if (cursor === undefined) return filter;
  return typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 4096
    ? { ...filter, cursor }
    : { ...filter, cursor: invalidInput };
}

async function catalogueReportsForRequest(data: CatalogueReportInput): Promise<CatalogueReportsRead> {
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  const authorization = viewerCredential(request);
  const checking = request.headers.has('X-Moderation-Visit');
  const readerOrigin = await preparedPrivateReaderOrigin(
    request,
    authorization,
    data.reportId ? catalogueReportsReadKey(undefined, data.reportId, data.targetKind) : undefined,
  );
  if (checking) {
    if (!data.reportId || !readerOrigin || data.targetKind === 'account')
      return emptyRead(undefined, null, 'denied', data.targetKind);
    return readExactCatalogueReport(
      kernelClient(),
      data.reportId,
      authorization,
      readerOrigin,
      data.targetKind,
      request.signal,
    );
  }
  if (data.cursor === invalidInput) return emptyRead(undefined, readerOrigin, 'stale', data.targetKind);
  return readCatalogueReports(kernelClient(), data, authorization, readerOrigin, request.signal);
}

export const loadCatalogueReports = createServerFn({ method: 'GET' })
  .validator(validateCatalogueReportInput)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return catalogueReportsForRequest(data);
  });

function validateSubjectRead(input: unknown): { subjectId: string; reportId: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid Subject');
  const { subjectId, reportId } = input as Record<string, unknown>;
  if (typeof subjectId !== 'string' || !uuid.test(subjectId) || typeof reportId !== 'string' || !uuid.test(reportId))
    throw new Error('Invalid Subject report');
  return { subjectId, reportId };
}

export const loadCatalogueSubject = createServerFn({ method: 'GET' })
  .validator(validateSubjectRead)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const readerOrigin = await preparedPrivateReaderOrigin(request, authorization);
    return readCatalogueSubject(
      kernelClient(),
      data.subjectId,
      data.reportId,
      authorization,
      readerOrigin,
      request.signal,
    );
  });

export async function prepareCatalogueReportsRead(
  cache: QueryClient,
  cursor: string | undefined,
  read: CatalogueReportsReader,
  signal?: AbortSignal,
  reportId?: string,
  targetKind?: CatalogueReportFilter,
): Promise<CatalogueReportsRead & { readerBinding: NonNullable<CatalogueReportsRead['readerBinding']> }> {
  const selection = reportId === undefined ? (cursor ? { cursor } : {}) : { reportId };
  const input = targetKind ? { ...selection, targetKind } : selection;
  return preparePrivateReaderRead(
    cache,
    catalogueReportsReadKey(cursor, reportId, targetKind),
    () => read(input),
    signal,
  );
}
