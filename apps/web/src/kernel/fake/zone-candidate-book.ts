import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import { readListSelection } from '../../zones/visit';
import type { ZonePageTarget } from '../../zones/appearance';
import { BOOK_CANDIDATE_ZONE_IDS, readBookCandidatePage, readBookCandidateSubject } from '../../zones/candidates/book';

type CandidateRead = ReturnType<typeof readBookCandidatePage>;

function targetFrom(value: unknown): ZonePageTarget | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const target = (value as { target?: unknown }).target;
  if (typeof target !== 'object' || target === null || Array.isArray(target)) return undefined;
  const record = target as Record<string, unknown>;
  if (typeof record.route === 'string') return { route: record.route };
  if (typeof record.subject === 'string') {
    if (record.view !== undefined && record.view !== 'overview') return undefined;
    return {
      subject: record.subject,
      ...(record.view === 'overview' ? { view: 'overview' } : {}),
    };
  }
  return undefined;
}

function recording(result: Exclude<CandidateRead, { kind: 'decline' }>): KernelRecording {
  if (result.kind === 'page') {
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      ...result.response,
    };
  }
  return {
    status: result.status,
    headers: {
      'content-type': 'application/json',
      ...(result.retryAfter ? { 'retry-after': result.retryAfter } : {}),
    },
    code: result.code,
    title: result.message,
  };
}

async function answer(request: Request, zoneId: string): Promise<KernelRecording | undefined> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return recording({
      kind: 'error',
      status: 404,
      code: 'not_found',
      message: 'The requested page was not found.',
    });
  }
  const target = targetFrom(body);
  const input = body && typeof body === 'object' && 'selection' in body ? body.selection : undefined;
  const selection = readListSelection(input);
  if (!target || (input !== undefined && !selection)) {
    return recording({
      kind: 'error',
      status: 404,
      code: 'not_found',
      message: 'The requested page was not found.',
    });
  }
  const result = readBookCandidatePage(zoneId, target, new URL(request.url).searchParams.get('cursor'), selection);
  return result.kind === 'decline' ? undefined : recording(result);
}

async function subjectPage(request: Request): Promise<KernelRecording | undefined> {
  const target = targetFrom(await request.json().catch(() => undefined));
  if (!target || !('subject' in target)) return;
  const page = readBookCandidateSubject(target.subject, target.view);
  if (page) return { status: 200, ...page };
}

export const routes: FakeRoute[] = [
  ...Object.values(BOOK_CANDIDATE_ZONE_IDS).map((zoneId): FakeRoute => ({
    method: 'POST',
    path: `/v1/zones/${zoneId}:readPage`,
    story: ({ request }) => answer(request, zoneId),
    fixture: ({ request }) => answer(request, zoneId),
  })),
  {
    method: 'POST',
    path: '/v1/pages:read',
    story: ({ request }) => subjectPage(request),
    fixture: ({ request }) => subjectPage(request),
  },
];
