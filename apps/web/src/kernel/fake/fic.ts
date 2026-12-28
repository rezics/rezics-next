import { FIC_PAGE_LIMIT, isFicDraft, type FicItem } from '@rezics/operations/fic';
import type { FakeRoute } from '../fake-modules';

type Scenario = 'conflict' | 'lost';
type Visit = {
  items: Map<string, FicItem>;
  serial: number;
  scenario: Scenario | undefined;
  accepted: Map<string, { status: number; id: string; revision: number }>;
};
let visit: Visit | undefined;

export function prepareFicShelf(items: FicItem[] = [], scenario?: Scenario) {
  const current: Visit = {
    items: new Map(items.map((item) => [item.id, structuredClone(item)])),
    serial: 0,
    scenario,
    accepted: new Map(),
  };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

const base = '/v1/libraryFic';
const item = /^\/v1\/libraryFic\/([a-f0-9-]+)$/;
const denied = { status: 404, code: 'not_found' };
const stale = { status: 409, code: 'conflict' };
const invalid = { status: 400, code: 'invalid_request' };

const change: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const shelf = visit;
  if (!shelf || !request.headers.has('authorization')) return denied;
  const key = request.headers.get('idempotency-key');
  if (!key) return invalid;
  const saved = shelf.accepted.get(key);
  if (saved) return saved.status === 204 ? { status: 204 } : saved;
  const now = new Date().toISOString();
  const id = match?.[1] ?? '01ffa300-0000-7000-8100-' + String(++shelf.serial).padStart(12, '0');
  const before = shelf.items.get(id);
  const removing = request.method === 'DELETE';
  const body = removing
    ? { revision: Number(new URL(request.url).searchParams.get('revision')) }
    : ((await request.json()) as Record<string, unknown>);
  const { revision: previous, ...draft } = body;
  if (request.method !== 'POST' && (!before || before.revision !== previous)) return stale;
  if (shelf.scenario === 'conflict' && before) {
    shelf.scenario = undefined;
    shelf.items.set(id, {
      ...before,
      note: 'A note from the other tab',
      updatedAt: now,
      revision: before.revision + 1,
    });
    return stale;
  }
  const revision = (before?.revision ?? 0) + 1;
  if (removing) shelf.items.delete(id);
  else {
    if (!isFicDraft(draft)) return invalid;
    shelf.items.set(id, { id, revision, ...draft, createdAt: before?.createdAt ?? now, updatedAt: now });
  }
  const status = removing ? 204 : before ? 200 : 201;
  const result = { id, revision, status };
  shelf.accepted.set(key, result);
  if (shelf.scenario === 'lost') {
    shelf.scenario = undefined;
    return { status: 503, code: 'dependency_unavailable' };
  }
  return removing ? { status: 204 } : result;
};

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: base,
    story: ({ request }) => {
      if (!visit || !request.headers.has('authorization')) return denied;
      const query = new URL(request.url).searchParams;
      const postId = query.get('postId');
      const cursor = query.get('cursor');
      const limit = Number(query.get('limit') ?? FIC_PAGE_LIMIT);
      const rows = [...visit.items.values()]
        .filter((row) => (!postId || row.postIds?.includes(postId)) && (!cursor || row.id < cursor))
        .sort((a, b) => b.id.localeCompare(a.id));
      return { status: 200, items: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1]!.id : null };
    },
  },
  {
    method: 'GET',
    path: item,
    story: ({ request, match }) => {
      const value = visit?.items.get(match![1]!);
      return value && request.headers.has('authorization') ? { status: 200, item: value } : denied;
    },
  },
  { method: 'POST', path: base, story: change },
  { method: 'PUT', path: item, story: change },
  { method: 'DELETE', path: item, story: change },
];
