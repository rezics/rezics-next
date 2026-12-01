import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';

type SourceUpdateRoutes = ReturnType<KernelClient['subjects']>['source-updates'];
export type SourceUpdateInput = Parameters<SourceUpdateRoutes['post']>[0];
export type SourceUpdateReceipt = Pick<SourceUpdateReport, 'id' | 'recordedAt'>;
export type SourceUpdateReport = NonNullable<Awaited<ReturnType<SourceUpdateRoutes['get']>>['data']>['reports'][number];
type ReportAvailability = 'allowed' | 'denied' | 'unavailable';
type ViewFailure = { kind: 'denied' | 'missing' | 'unavailable' };
export type SourceUpdatesReadResult =
  | { kind: 'ready'; reports: SourceUpdateReport[]; reportAvailability: ReportAvailability }
  | ViewFailure;
export type SourceUpdateWriteResult =
  | { kind: 'recorded'; receipt: SourceUpdateReceipt; reading: SourceUpdatesReadResult }
  | { kind: 'invalid' | 'conflict' }
  | ViewFailure;

export const sourceUpdateId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/i;
const noStore = { cache: 'no-store', redirect: 'manual' } as const;

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function validEvidence(value: Record<string, unknown>): boolean {
  const { evidenceUrl, sourceModifiedOn } = value;
  if (
    typeof evidenceUrl !== 'string' ||
    evidenceUrl.length > 2048 ||
    !evidenceUrl.isWellFormed() ||
    /[\s\u0000-\u001f\u007f-\u009f\\]/u.test(evidenceUrl) ||
    !/^https?:\/\//i.test(evidenceUrl) ||
    typeof sourceModifiedOn !== 'string' ||
    sourceModifiedOn.length !== 10 ||
    sourceModifiedOn.startsWith('0000')
  )
    return false;
  const date = new Date(`${sourceModifiedOn}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== sourceModifiedOn) return false;
  try {
    const url = new URL(evidenceUrl);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

export function isSourceUpdateInput(value: unknown): value is SourceUpdateInput {
  return record(value) && Object.keys(value).length === 2 && validEvidence(value);
}

function validReceipt(value: Record<string, unknown>): boolean {
  const { id, recordedAt } = value;
  if (typeof id !== 'string' || !sourceUpdateId.test(id) || typeof recordedAt !== 'string' || recordedAt.length !== 24)
    return false;
  const date = new Date(recordedAt);
  return Number.isFinite(date.getTime()) && date.toISOString() === recordedAt;
}

function isReceipt(value: unknown): value is SourceUpdateReceipt {
  return record(value) && Object.keys(value).length === 2 && validReceipt(value);
}

function isReport(value: unknown): value is SourceUpdateReport {
  return record(value) && Object.keys(value).length === 4 && validReceipt(value) && validEvidence(value);
}

function readFailure(status: number): ViewFailure {
  if (status === 401 || status === 403) return { kind: 'denied' };
  if (status === 404 || status === 308) return { kind: 'missing' };
  return { kind: 'unavailable' };
}

async function readReportAvailability(client: KernelClient): Promise<ReportAvailability> {
  try {
    const result = await client.viewerActions.post(
      { resources: [{ type: 'semantic.context', id: PAGE_GLOBAL_CONTEXT }] },
      { fetch: noStore },
    );
    if (result.status === 401 || result.status === 403) return 'denied';
    const resources = result.data?.resources;
    if (result.status !== 200 || !Array.isArray(resources) || resources.length !== 1) return 'unavailable';
    const resource = resources[0];
    if (
      !resource ||
      resource.type !== 'semantic.context' ||
      resource.id !== PAGE_GLOBAL_CONTEXT ||
      !('viewerActions' in resource) ||
      !Array.isArray(resource.viewerActions)
    )
      return 'unavailable';
    return resource.viewerActions.some(
      (action) =>
        action?.action === 'statement:propose' &&
        Array.isArray(action.operations) &&
        action.operations.includes('subject.report_source_update'),
    )
      ? 'allowed'
      : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function readSourceUpdates(
  client: KernelClient,
  id: string,
  signedIn: boolean,
): Promise<SourceUpdatesReadResult> {
  try {
    const result = await client.subjects({ id })['source-updates'].get({ fetch: noStore });
    if (result.status !== 200) return readFailure(result.status);
    const data = result.data;
    if (
      !record(data) ||
      Object.keys(data).length !== 1 ||
      !Array.isArray(data.reports) ||
      data.reports.length > 20 ||
      !data.reports.every(isReport)
    )
      return { kind: 'unavailable' };
    return {
      kind: 'ready',
      reports: data.reports,
      reportAvailability: signedIn ? await readReportAvailability(client) : 'denied',
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function writeSourceUpdate(
  client: KernelClient,
  id: string,
  input: SourceUpdateInput,
  key: string,
): Promise<SourceUpdateWriteResult> {
  try {
    const result = await client.subjects({ id })['source-updates'].post(input, {
      headers: { 'idempotency-key': `"${key}"` },
      fetch: noStore,
    });
    if (result.status === 400) return { kind: 'invalid' };
    const problem = result.error?.value;
    if (result.status === 422 && record(problem) && problem.code === 'idempotency_conflict')
      return { kind: 'conflict' };
    if (result.status !== 201) return readFailure(result.status);
    if (!isReceipt(result.data)) return { kind: 'unavailable' };
    return { kind: 'recorded', receipt: result.data, reading: await readSourceUpdates(client, id, true) };
  } catch {
    return { kind: 'unavailable' };
  }
}
