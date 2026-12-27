import type { DiaryAddress } from './address';
import type { DiaryOccurrence, DiaryPage, KernelClient } from '@rezics/client';
import { isPlatformClosedProblem } from '../../../session/reading-policy';

export const PRIVATE_DIARY_PAGE_LIMIT = 25;

export type { DiaryOccurrence, DiaryPage };
export type ConsumptionSummary = NonNullable<
  Awaited<ReturnType<KernelClient['libraryConsumptionSummary']['get']>>['data']
>;

export type DiaryReadFailure = { kind: 'retired' | 'denied' | 'closed' | 'unavailable' };

function readFailure(status: number, problem: unknown): DiaryReadFailure {
  if (status === 401) return { kind: 'retired' };
  if (isPlatformClosedProblem(status, problem)) return { kind: 'closed' };
  return { kind: status === 403 ? 'denied' : 'unavailable' };
}

export type DiaryRead =
  | { kind: 'ready'; page: DiaryPage }
  | { kind: 'stale' }
  | { kind: 'conflict' }
  | DiaryReadFailure;

export async function readDiaryPage(
  client: KernelClient,
  authorization: string,
  cursor?: string,
  filter: Pick<DiaryAddress, 'year' | 'month' | 'startAt'> = {},
  signal?: AbortSignal,
): Promise<DiaryRead> {
  signal?.throwIfAborted();
  const result = await client.libraryDiary.get({
    query: {
      limit: PRIVATE_DIARY_PAGE_LIMIT,
      ...(filter.year === undefined ? {} : { year: filter.year }),
      ...(filter.month === undefined ? {} : { month: filter.month }),
      ...(cursor ? { cursor } : filter.startAt ? { startAt: filter.startAt } : {}),
    },
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual', signal: signal ?? null },
  });
  signal?.throwIfAborted();
  if (!result.error && result.data) return { kind: 'ready', page: result.data };
  const problem: unknown = result.error?.value;
  const code = typeof problem === 'object' && problem !== null && 'code' in problem ? problem.code : undefined;
  if (result.status === 409) return { kind: code === 'conflict' ? 'conflict' : 'stale' };
  if (result.status === 400 && (code === 'invalid_cursor' || (filter.startAt && code === 'invalid_request')))
    return { kind: 'stale' };
  return readFailure(result.status, problem);
}

export type SummaryRead = { kind: 'ready'; summary: ConsumptionSummary } | DiaryReadFailure;

export async function readConsumptionSummary(
  client: KernelClient,
  authorization: string,
  signal?: AbortSignal,
): Promise<SummaryRead> {
  signal?.throwIfAborted();
  const result = await client.libraryConsumptionSummary.get({
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual', signal: signal ?? null },
  });
  signal?.throwIfAborted();
  if (!result.error && result.data) return { kind: 'ready', summary: result.data };
  return readFailure(result.status, result.error?.value);
}

export async function cancelDiaryContinuation(
  client: KernelClient,
  authorization: string,
  continuation: string,
): Promise<'cancelled' | 'retired' | 'unavailable'> {
  const result = await client.libraryDiary.$cancel.post({ continuation }, { headers: { authorization } });
  if (result.status === 401) return 'retired';
  return !result.error && result.data?.cancelled ? 'cancelled' : 'unavailable';
}

export const REPORTED_YEAR_SUMMARY_BYTES = 16_384;
export type ReportedYearSummary = NonNullable<
  Awaited<ReturnType<KernelClient['libraryReportedYearSummary']['get']>>['data']
>;
export type ReportedYearRead = { kind: 'ready'; value: ReportedYearSummary } | DiaryReadFailure;

export async function readReportedYearSummary(
  client: KernelClient,
  authorization: string,
  year: number,
  signal?: AbortSignal,
): Promise<ReportedYearRead> {
  signal?.throwIfAborted();
  const result = await client.libraryReportedYearSummary.get({
    query: { year },
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual', signal: signal ?? null },
  });
  signal?.throwIfAborted();
  if (!result.error && result.data?.year === year) return { kind: 'ready', value: result.data };
  return readFailure(result.status, result.error?.value);
}
