import type { ProgressSessionJournal } from '@rezics/progress';
import { randomUUID } from 'node:crypto';

export const json = (body: unknown, status = 200, problem = false) =>
  Response.json(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      ...(problem ? { 'content-type': 'application/problem+json' } : {}),
    },
  });

export const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
export const stamp = '2026-04-02T15:04:05.000Z';
export const subjectId = id(1);
const decimal = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/;
const unitIdPattern = /^[A-Za-z0-9._:~-]{1,128}$/;

type Mode = 'scalar_amount' | 'cursor_position' | 'completed_units';
type Unit = 'page' | 'chapter' | 'episode' | 'volume' | 'minute' | 'percent';
export type ProgressState = 'active' | 'completed' | 'abandoned';
type Intent =
  | { amount: string }
  | { locator: string; position: string }
  | { add: string[] }
  | { remove: string[] }
  | { add: string[]; remove: string[] }
  | { action: 'complete' | 'abandon' };
type Change = { id: string; revision: number; intent: Intent; createdAt: string };
type ProgressSession = {
  id: string;
  subjectId: string;
  versionSubjectId: string | null;
  mode: Mode;
  unit: Unit;
  total: string | null;
  amount: string | null;
  locator: string | null;
  position: string | null;
  completedUnitCount: number;
  state: ProgressState;
  revision: number;
  startedAt: string;
  completedAt: string | null;
  units: string[];
  changes: Change[];
};
type Call = {
  method: string;
  path: string;
  view: string | null;
  limit: string | null;
  cursor: string | null;
  subjectId: string | null;
  accountId: string | null;
  authorization: string | null;
  key: string | null;
  body: unknown;
};
export function problem(status: number, code: string) {
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: false,
    effect_status: status === 409 ? 'not_applied' : 'not_applicable',
    request_id: randomUUID(),
  };
}
export function makeSession(
  n: number,
  mode: Mode,
  unit: Unit,
  extras: { total?: string; amount?: string; revision?: number; change?: Intent } = {},
): ProgressSession {
  const item: ProgressSession = {
    id: id(n),
    subjectId,
    versionSubjectId: null,
    mode,
    unit,
    total: extras.total ?? null,
    amount: extras.amount ?? null,
    locator: null,
    position: null,
    completedUnitCount: 0,
    state: 'active',
    revision: extras.revision ?? 1,
    startedAt: stamp,
    completedAt: null,
    units: [],
    changes: [],
  };
  if (extras.change) {
    item.changes.push({
      id: `${item.id}:${item.revision}`,
      revision: item.revision,
      intent: extras.change,
      createdAt: stamp,
    });
  }
  return item;
}
function sortedIds(values: string[]): string[] {
  return [...values].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}
function unitList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string' || !unitIdPattern.test(entry) || seen.has(entry)) return null;
    seen.add(entry);
    ids.push(entry);
  }
  return ids;
}

export function progressSessionFixture(options: {
  subject: { id: string; label: string; type: string };
  actor: (request: Request) => string | undefined;
  allowUnfiltered?: boolean;
  presentation?: (item: ProgressSession) => unknown;
}) {
  const { subject } = options;
  const sessions = new Map<string, ProgressSession>();
  const calls: Call[] = [];
  const replay = new Map<string, { status: number; body: unknown }>();
  let nextSession = 80;

  const cursors = new Map<string, { key: string; offset: number }>();
  let cursorSerial = 0;

  function sessionView(item: ProgressSession, full: boolean) {
    const { units: _units, changes: _changes, ...session } = item;
    return {
      ...session,
      ...(full
        ? {
            subject: item.subjectId === subject.id ? subject : null,
            versionSubject: item.versionSubjectId === subject.id ? subject : null,
          }
        : {}),
    };
  }

  function readView(item: ProgressSession, full: boolean, url: URL) {
    const presentation = url.searchParams.get('presentation') === 'FULL' ? options.presentation?.(item) : undefined;
    return { ...sessionView(item, full), presentation };
  }

  function clear() {
    sessions.clear();
    calls.length = 0;
    replay.clear();
    cursors.clear();
    cursorSerial = 0;
    nextSession = 80;
  }

  function seed() {
    clear();
    sessions.set(id(20), makeSession(20, 'scalar_amount', 'page', { total: '200' }));
    sessions.set(id(21), makeSession(21, 'scalar_amount', 'minute', { total: '120' }));
    sessions.set(id(22), makeSession(22, 'completed_units', 'episode'));
    sessions.set(
      id(23),
      makeSession(23, 'scalar_amount', 'page', { amount: '4', revision: 2, change: { amount: '4' } }),
    );
    sessions.set(
      id(24),
      makeSession(24, 'scalar_amount', 'page', { amount: '9', revision: 2, change: { amount: '9' } }),
    );
  }
  function pageOf<T>(rows: T[], cursor: string | null, limit: number, key: string) {
    if (cursor === 'stale') return { stale: true as const };
    let offset = 0;
    if (cursor) {
      const saved = cursors.get(cursor);
      if (!saved || saved.key !== key) return { stale: true as const };
      offset = saved.offset;
    }
    const slice = rows.slice(offset, offset + limit);
    const nextOffset = offset + slice.length;
    let next: string | null = null;
    if (nextOffset < rows.length) {
      next = `page${++cursorSerial}`;
      cursors.set(next, { key, offset: nextOffset });
    }
    return { stale: false as const, slice, next };
  }
  function remembered(key: string | null) {
    if (!key) return json(problem(400, 'invalid_request'), 400, true);
    const prior = replay.get(key);
    return prior ? json(prior.body, prior.status, prior.status >= 400) : null;
  }
  function remember(key: string, status: number, body: unknown) {
    replay.set(key, { status, body });
    return json(body, status, status >= 400);
  }
  function record(item: ProgressSession, body: Record<string, unknown>, key: string) {
    if (typeof body.revision !== 'number' || body.revision !== item.revision || item.state !== 'active') {
      return remember(key, 409, problem(409, 'conflict'));
    }
    const amount = Object.hasOwn(body, 'amount');
    const cursor = Object.hasOwn(body, 'locator') || Object.hasOwn(body, 'position');
    const units = Object.hasOwn(body, 'add') || Object.hasOwn(body, 'remove');
    const groups = [amount, cursor, units].filter(Boolean).length;
    let intent: Intent;
    if (groups !== 1) return remember(key, 400, problem(400, 'invalid_request'));
    if (item.mode === 'scalar_amount' && amount && typeof body.amount === 'string' && decimal.test(body.amount)) {
      if (item.unit === 'percent' && Number(body.amount) > 100)
        return remember(key, 400, problem(400, 'invalid_request'));
      item.amount = body.amount;
      intent = { amount: body.amount };
    } else if (
      item.mode === 'cursor_position' &&
      cursor &&
      typeof body.locator === 'string' &&
      body.locator.length > 0 &&
      body.locator.length <= 256 &&
      typeof body.position === 'string' &&
      decimal.test(body.position)
    ) {
      item.locator = body.locator;
      item.position = body.position;
      intent = { locator: body.locator, position: body.position };
    } else if (item.mode === 'completed_units' && units && !amount && !cursor) {
      const add = Object.hasOwn(body, 'add') ? unitList(body.add) : [];
      const remove = Object.hasOwn(body, 'remove') ? unitList(body.remove) : [];
      if (!add || !remove || add.length + remove.length > 100 || (add.length === 0 && remove.length === 0)) {
        return remember(key, 400, problem(400, 'invalid_request'));
      }
      const set = new Set(item.units);
      for (const unit of remove) set.delete(unit);
      for (const unit of add) set.add(unit);
      item.units = [...set].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
      item.completedUnitCount = item.units.length;
      intent =
        add.length > 0 && remove.length > 0
          ? { add: sortedIds(add), remove: sortedIds(remove) }
          : add.length > 0
            ? { add: sortedIds(add) }
            : { remove: sortedIds(remove) };
    } else return remember(key, 400, problem(400, 'invalid_request'));
    // An amount, including elapsed minutes that meet the total, never changes the session state.
    item.revision += 1;
    item.changes.push({ id: `${item.id}:${item.revision}`, revision: item.revision, intent, createdAt: stamp });
    return remember(key, 200, { progressSession: sessionView(item, false) });
  }
  function transition(
    item: ProgressSession,
    body: Record<string, unknown>,
    key: string,
    action: 'complete' | 'abandon',
  ) {
    if (Object.keys(body).some((name) => name !== 'revision'))
      return remember(key, 400, problem(400, 'invalid_request'));
    if (typeof body.revision !== 'number' || body.revision !== item.revision || item.state !== 'active') {
      return remember(key, 409, problem(409, 'conflict'));
    }
    item.state = action === 'complete' ? 'completed' : 'abandoned';
    item.completedAt = action === 'complete' ? stamp : null;
    item.revision += 1;
    item.changes.push({
      id: `${item.id}:${item.revision}`,
      revision: item.revision,
      intent: { action },
      createdAt: stamp,
    });
    return remember(key, 200, { progressSession: sessionView(item, false) });
  }

  async function observe(request: Request, url: URL) {
    const body = request.method === 'GET' || request.method === 'HEAD' ? null : await request.json().catch(() => null);
    calls.push({
      method: request.method,
      path: url.pathname,
      view: url.searchParams.get('view'),
      limit: url.searchParams.get('limit'),
      cursor: url.searchParams.get('cursor'),
      subjectId: url.searchParams.get('subjectId'),
      accountId: url.searchParams.get('accountId'),
      authorization: request.headers.get('authorization'),
      key: request.headers.get('idempotency-key'),
      body,
    });
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return {
      body,
      full: url.searchParams.get('view') === 'FULL',
      bounded: Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 20,
    };
  }

  async function handle(request: Request, url: URL) {
    const { body, full, bounded } = await observe(request, url);
    if (!options.actor(request)) return json(problem(401, 'authentication_required'), 401, true);
    if (url.pathname === '/v1/progressSessions' && request.method === 'POST') {
      const draft = body as { subjectId?: unknown; mode?: unknown; unit?: unknown; total?: unknown } | null;
      const key = request.headers.get('idempotency-key');
      const prior = remembered(key);
      if (prior) return prior;
      const mode = draft?.mode;
      const unit = draft?.unit;
      const modes = new Set(['scalar_amount', 'cursor_position', 'completed_units']);
      const units = new Set(['page', 'chapter', 'episode', 'volume', 'minute', 'percent']);
      if (
        !draft ||
        draft.subjectId !== subjectId ||
        typeof mode !== 'string' ||
        !modes.has(mode) ||
        typeof unit !== 'string' ||
        !units.has(unit) ||
        (draft.total !== undefined && mode !== 'scalar_amount') ||
        (typeof draft.total === 'string' && !decimal.test(draft.total))
      )
        return remember(key!, 400, problem(400, 'invalid_request'));
      const item = makeSession(nextSession++, mode as Mode, unit as Unit, {
        ...(typeof draft.total === 'string' ? { total: draft.total } : {}),
      });
      item.startedAt = new Date(Date.UTC(2026, 4, 1, 0, 0, nextSession)).toISOString();
      sessions.set(item.id, item);
      return remember(key!, 201, { progressSession: sessionView(item, false) });
    }
    if (url.pathname === '/v1/progressSessions' && request.method === 'GET') {
      const owner = url.searchParams.get('subjectId');
      if (owner !== subject.id && !options.allowUnfiltered) return json(problem(404, 'not_found'), 404, true);
      const rows = [...sessions.values()]
        .filter((item) => !owner || item.subjectId === owner)
        .sort((left, right) => (left.startedAt < right.startedAt ? 1 : left.startedAt > right.startedAt ? -1 : 0));
      const page = pageOf(rows, url.searchParams.get('cursor'), bounded, `sessions:${owner}`);
      if (page.stale) return json(problem(409, 'stale_cursor'), 409, true);
      return json({ progressSessions: page.slice.map((item) => readView(item, full, url)), next: page.next });
    }
    const action = /^\/v1\/progressSessions\/([^/]+):(record|complete|abandon)$/.exec(url.pathname);
    if (action && request.method === 'POST') {
      const item = sessions.get(action[1]!);
      if (!item) return json(problem(404, 'not_found'), 404, true);
      const key = request.headers.get('idempotency-key');
      const prior = remembered(key);
      if (prior) return prior;
      const payload = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
      if (action[2] === 'record') return record(item, payload, key!);
      return transition(item, payload, key!, action[2] as 'complete' | 'abandon');
    }
    const journal = /^\/v1\/progressSessions\/([^/]+)\/journal$/.exec(url.pathname);
    if (request.method === 'GET' && journal && sessions.has(journal[1]!))
      return json({
        journal: {
          sessionId: journal[1]!,
          revision: 0,
          startDate: null,
          finishDate: null,
          reflection: null,
          assessment: { meaningRevision: 1, units: null },
        } satisfies ProgressSessionJournal,
      });
    const child = /^\/v1\/progressSessions\/([^/]+)\/(completedUnits|changes)$/.exec(url.pathname);
    if (child && request.method === 'GET') {
      const item = sessions.get(child[1]!);
      if (!item) return json(problem(404, 'not_found'), 404, true);
      if (child[2] === 'completedUnits') {
        const page = pageOf(item.units, url.searchParams.get('cursor'), bounded, `units:${item.id}`);
        if (page.stale) return json(problem(409, 'stale_cursor'), 409, true);
        return json({ completedUnits: page.slice, next: page.next });
      }
      const page = pageOf(item.changes, url.searchParams.get('cursor'), bounded, `changes:${item.id}`);
      if (page.stale) return json(problem(409, 'stale_cursor'), 409, true);
      return json({ changes: page.slice, next: page.next });
    }
    const one = /^\/v1\/progressSessions\/([^/]+)$/.exec(url.pathname);
    if (one && request.method === 'GET') {
      const item = sessions.get(one[1]!);
      if (!item) return json(problem(404, 'not_found'), 404, true);
      return json({ progressSession: readView(item, full, url) });
    }
    return json(problem(404, 'not_found'), 404, true);
  }

  return { calls, sessions, seed, clear, pageOf, observe, handle };
}
