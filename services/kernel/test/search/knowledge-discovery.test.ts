import { expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import type { KnowledgeDiscoverySource, KnowledgeDiscoverySummary } from '../../src/content/index.ts';
import {
  createKnowledgeDiscovery,
  type KnowledgeAssociation,
  type KnowledgeDiscoveryPage,
  type KnowledgeDiscoveryStore,
} from '../../src/search/knowledge-discovery.ts';

const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(37)]]) };
const context = { deadline: Date.now() + 60_000 };
const subjectId = newId(4);
function association(index: number): KnowledgeAssociation {
  return {
    subjectId,
    documentId: newId(32),
    publicationId: newId(32),
    revisionId: newId(32),
    publishedAt: new Date(Date.UTC(2026, 10, 13, 0, 0, 0) - index * 1000).toISOString().replace('Z', '123Z'),
    sequence: String(index + 1),
  };
}
function setup(count: number, visible: (index: number) => boolean = () => true) {
  const rows = Array.from({ length: count }, (_, index) => association(index));
  const summaries = new Map(
    rows
      .filter((_, index) => visible(index))
      .map((row) => [
        row.publicationId,
        { ...row, title: `Published ${row.sequence}`, language: 'en', licence: 'MIT', sha256: 'a'.repeat(64) },
      ]),
  );
  const reads: number[] = [];
  let time = Date.UTC(2026, 10, 13);
  let available = true;
  let publicSubject = true;
  let unavailableId: string | undefined;
  let cut: string | null = String(count);
  const store: KnowledgeDiscoveryStore = {
    cut: async () => cut,
    async page(_subject, after, limit) {
      reads.push(limit);
      const start = after
        ? rows.findIndex(
            (row) =>
              row.publishedAt === after.publishedAt &&
              row.documentId === after.documentId &&
              row.publicationId === after.publicationId,
          ) + 1
        : 0;
      return rows.slice(start, start + limit);
    },
  };
  const source: KnowledgeDiscoverySource = {
    subject: async () => (!available ? 'unavailable' : publicSubject ? 'available' : 'withheld'),
    selected: async () => null,
    async current(candidate) {
      if (candidate.publicationId === unavailableId) return { status: 'unavailable' };
      const row = summaries.get(candidate.publicationId);
      if (
        !row ||
        row.subjectId !== candidate.subjectId ||
        row.documentId !== candidate.documentId ||
        row.revisionId !== candidate.revisionId ||
        row.publishedAt !== candidate.publishedAt
      )
        return { status: 'ready', value: null };
      const { sequence: _sequence, ...value } = row;
      return { status: 'ready', value };
    },
  };
  const discover = createKnowledgeDiscovery({ store, source, tokens: ring, now: () => time });
  return {
    rows,
    summaries,
    reads,
    source,
    store,
    discover,
    advance: (ms: number) => {
      time += ms;
    },
    unavailable: (id?: string) => {
      unavailableId = id;
    },
    setAvailable: (value: boolean) => {
      available = value;
    },
    setSubject: (value: boolean) => {
      publicSubject = value;
    },
    setCut: (value: string | null) => {
      cut = value;
    },
  };
}
function next(page: KnowledgeDiscoveryPage): string {
  if (page.state === 'unavailable' || !page.next) throw new Error('Expected a usable continuation');
  return page.next;
}
function documents(page: KnowledgeDiscoveryPage): readonly KnowledgeDiscoverySummary[] {
  if (page.state !== 'ready') throw new Error('Expected a useful ready page');
  return page.documents;
}

test('sparse fixed-cut progress fills a useful page, rechecks settled nominations and excludes late adds', async () => {
  const f = setup(180, (index) => index < 6 || index >= 162);
  const first = await f.discover(subjectId, 'anonymous', {}, context);
  expect(first.state).toBe('preparing');
  expect(first).not.toHaveProperty('documents');
  f.summaries.delete(f.rows[0]!.publicationId); // withdraw while indexing is paused
  f.summaries.delete(f.rows[1]!.publicationId); // replaced old selection stays indexed
  const late = { ...association(140), sequence: '181' };
  f.rows.splice(140, 0, late);
  f.summaries.set(late.publicationId, {
    ...late,
    title: 'Late old timestamp',
    language: 'en',
    licence: 'MIT',
    sha256: 'b'.repeat(64),
  });
  const page = await f.discover(subjectId, 'anonymous', { cursor: next(first) }, context);
  expect(documents(page)).toHaveLength(20);
  expect(documents(page).map((row) => row.publicationId)).toEqual(
    [...f.rows.slice(2, 6), ...f.rows.slice(163, 179)].map((row) => row.publicationId),
  );
  expect(documents(page).some((row) => row.publicationId === late.publicationId)).toBe(false);
  const last = await f.discover(subjectId, 'anonymous', { cursor: next(page) }, context);
  expect(documents(last)).toHaveLength(2);
  expect(last).toMatchObject({ state: 'ready', next: null });
  expect(f.reads.every((limit) => limit <= 129)).toBe(true);
  expect(page).not.toHaveProperty('total');
  expect(documents(page)[0]).not.toHaveProperty('sequence');
});

test('final disclosure withdrawal resumes after examined candidates instead of returning a short page', async () => {
  const f = setup(3);
  const original = f.source.current;
  const calls = new Map<string, number>();
  const source: KnowledgeDiscoverySource = {
    ...f.source,
    async current(candidate, context) {
      const count = (calls.get(candidate.publicationId) ?? 0) + 1;
      calls.set(candidate.publicationId, count);
      if (candidate.publicationId === f.rows[0]!.publicationId && count === 2)
        f.summaries.delete(candidate.publicationId);
      return original(candidate, context);
    },
  };
  const discover = createKnowledgeDiscovery({
    store: f.store,
    source,
    tokens: ring,
    now: () => Date.UTC(2026, 10, 13),
  });
  const first = await discover(subjectId, 'anonymous', { limit: 2 }, context);
  expect(first.state).toBe('preparing');
  const resumed = await discover(subjectId, 'anonymous', { limit: 2, cursor: next(first) }, context);
  expect(documents(resumed).map((row) => row.documentId)).toEqual(f.rows.slice(1).map((row) => row.documentId));
  expect(resumed).toMatchObject({ next: null });
});

test('empty and fully stale observations exhaust, while missing index/source evidence stays unavailable', async () => {
  const empty = setup(0);
  expect(await empty.discover(subjectId, 'anonymous', {}, context)).toEqual({
    state: 'ready',
    documents: [],
    next: null,
  });
  const stale = setup(260, () => false);
  let page = await stale.discover(subjectId, 'anonymous', {}, context);
  expect(page.state).toBe('preparing');
  page = await stale.discover(subjectId, 'anonymous', { cursor: next(page) }, context);
  expect(page.state).toBe('preparing');
  page = await stale.discover(subjectId, 'anonymous', { cursor: next(page) }, context);
  expect(page).toEqual({ state: 'ready', documents: [], next: null });
  empty.setCut(null);
  expect(await empty.discover(subjectId, 'anonymous', {}, context)).toEqual({ state: 'unavailable' });
  const f = setup(2);
  f.unavailable(f.rows[0]!.publicationId);
  expect(await f.discover(subjectId, 'anonymous', {}, context)).toEqual({ state: 'unavailable' });
  f.unavailable();
  f.setAvailable(false);
  expect(await f.discover(subjectId, 'anonymous', {}, context)).toEqual({ state: 'unavailable' });
  const missing = createKnowledgeDiscovery({ store: f.store, tokens: ring, now: Date.now });
  expect(await missing(subjectId, 'anonymous', {}, context)).toEqual({ state: 'unavailable' });
});

test('257 complete and abandoned dense visits each resume at the last disclosed key without server slots', async () => {
  const f = setup(21);
  const firstTwenty = f.rows.slice(0, 20).map((row) => row.publicationId);
  let abandoned = '';
  for (let visit = 0; visit <= 256; visit++) {
    abandoned = next(await f.discover(subjectId, 'anonymous', {}, context));
    const first = await f.discover(subjectId, 'anonymous', {}, context);
    expect(documents(first).map((row) => row.publicationId)).toEqual(firstTwenty);
    const last = await f.discover(subjectId, 'anonymous', { cursor: next(first) }, context);
    expect(last).toMatchObject({
      state: 'ready',
      documents: [{ publicationId: f.rows[20]!.publicationId }],
      next: null,
    });
  }
  f.summaries.delete(f.rows[20]!.publicationId);
  expect(await f.discover(subjectId, 'anonymous', { cursor: abandoned }, context)).toEqual({
    state: 'ready',
    documents: [],
    next: null,
  });
});

test('the largest sparse page survives a lost reply and a visit longer than one cursor lifetime', async () => {
  const f = setup(350, (index) => index < 19 || index === 349);
  f.setCut('9223372036854775807');
  const viewer = `account:${newId(16)}` as const;
  const first = await f.discover(subjectId, viewer, {}, context);
  expect(first.state).toBe('preparing');
  const cursor = next(first);
  expect(cursor.length).toBeLessThanOrEqual(4864);
  f.advance(8 * 60_000);
  const lost = await f.discover(subjectId, viewer, { cursor }, context);
  expect(lost.state).toBe('preparing');
  const recovered = await f.discover(subjectId, viewer, { cursor }, context);
  f.advance(8 * 60_000);
  const resumed = await f.discover(subjectId, viewer, { cursor: next(recovered) }, context);
  expect(resumed.state).toBe('preparing');
  const finalRequest = { cursor: next(resumed) };
  const final = await f.discover(subjectId, viewer, finalRequest, context);
  expect(documents(final).map((row) => row.publicationId)).toEqual([...f.summaries.keys()]);
  expect(f.reads).toEqual([129, 110, 110, 110, 110]);
  f.summaries.delete(f.rows[1]!.publicationId);
  const replay = await f.discover(subjectId, viewer, finalRequest, context);
  expect(documents(replay).map((row) => row.publicationId)).toEqual([...f.summaries.keys()]);
  expect(replay).toMatchObject({ next: null });
});

test('continuations bind the viewer, Subject and page size and restart on expiry or lost disclosure', async () => {
  const f = setup(300, () => false);
  const first = await f.discover(subjectId, 'anonymous', {}, context);
  const cursor = next(first);
  expect(cursor).not.toContain(subjectId);
  expect(cursor).not.toContain(f.rows[0]!.documentId);
  for (const [subject, principal, request] of [
    [newId(4), 'anonymous', { cursor }],
    [subjectId, `account:${newId(16)}`, { cursor }],
    [subjectId, 'anonymous', { cursor, limit: 1 }],
    [subjectId, 'anonymous', { cursor: `${cursor.slice(0, -8)}tampered` }],
  ] as const) {
    await expect(f.discover(subject, principal, request, context)).rejects.toMatchObject({ code: 'invalid_request' });
  }
  f.advance(15 * 60_000 + 1);
  await expect(f.discover(subjectId, 'anonymous', { cursor }, context)).rejects.toMatchObject({
    code: 'search_restart_required',
  });
  const revoked = setup(140, () => false);
  const preparation = await revoked.discover(subjectId, 'anonymous', {}, context);
  revoked.setSubject(false);
  await expect(revoked.discover(subjectId, 'anonymous', { cursor: next(preparation) }, context)).rejects.toMatchObject({
    code: 'search_restart_required',
  });
});
