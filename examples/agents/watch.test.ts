import { expect, setSystemTime, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { personalAgentAllows } from '@rezics/client/personal-agent';
import {
  createWatchHost,
  inspectWatch,
  pauseWatch,
  removeWatch,
  type AgentOptions,
  type PersonalAgentSession,
  type WatchSource,
} from '@rezics/client/agent';
import { openPersonalSessionStore, openWatchStore } from './reader-store.ts';
import { agentToken as token } from '../../packages/client/tests/agent-token.ts';

const uuid = () => crypto.randomUUID();
const origin = 'https://kernel.test';
const accountId = uuid();
const options = { origin, accountId, token: token(accountId) };
type Digest = Awaited<ReturnType<ReturnType<typeof createWatchHost>['digest']>>;

function staleCursor() {
  return Response.json(
    {
      type: 'https://rezics.com/problems/stale_cursor',
      title: 'Stale Cursor',
      code: 'stale_cursor',
      status: 409,
      effect_status: 'not_applicable',
      retryable: false,
      request_id: uuid(),
    },
    { status: 409, headers: { 'content-type': 'application/problem+json' } },
  );
}

function firstPage(result: Digest) {
  const page = result.entries[0];
  if (!page || page.state === 'unavailable') throw new Error('Expected a visible watch.');
  return page;
}

function stores(directory: string) {
  const files = new Map<string, ReturnType<typeof openWatchStore>>();
  function file(name: string) {
    if (!files.has(name)) files.set(name, openWatchStore(join(directory, name)));
    return files.get(name)!;
  }
  function reopen() {
    for (const store of files.values()) store.close();
    files.clear();
  }
  function host(connection: AgentOptions, ...names: string[]) {
    return createWatchHost(
      connection,
      names.map((name) => ({ name, store: file(name) })),
    );
  }
  async function add(connection: AgentOptions, name: string, source: WatchSource) {
    return host(connection, name).add(name, inspectWatch(file(name)), source);
  }
  return { file, host, add, reopen, directory };
}

async function review(run: (fixture: ReturnType<typeof stores>) => Promise<void>) {
  const scratch = join(import.meta.dir, '../../.temp');
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'watch-'));
  const fixture = stores(directory);
  try {
    await run(fixture);
  } finally {
    fixture.reopen();
    rmSync(directory, { recursive: true, force: true });
  }
}

test('a fresh host acknowledges exact rows in just one watch, rejects stale decisions and keeps a gap visible', () =>
  review(async (f) => {
    const subjectId = uuid();
    const incarnationId = uuid();
    const draft = { kind: 'manuscript' as const, catalogueId: uuid(), documentId: uuid() };
    const original = uuid();
    let headRevisionId = original;
    let revision = 1;
    let gap = false;
    const sent: Request[] = [];
    const connection = {
      ...options,
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        sent.push(request);
        if (request.url.includes(draft.documentId))
          return Response.json({ items: [], nextCursor: null, headRevisionId });
        const changes = gap
          ? []
          : Array.from({ length: revision - 1 }, (_, index) => ({
              revision: revision - index,
              beforeState: 'planned',
              afterState: 'reading',
            }));
        return Response.json({ currentRevision: revision, incarnationId, changes, next: null, coverage: 'partial' });
      }) as typeof fetch,
    };
    const host = () => f.host(connection, 'book', 'chapter');
    await f.add(connection, 'book', { scope: { kind: 'library', subjectId } });
    await f.add(connection, 'chapter', { scope: draft });
    expect(() => openPersonalSessionStore(join(f.directory, 'book'))).toThrow();
    expect(host().agent.tools.map((item) => item.name)).toEqual(['watch_digest']);
    await expect(host().agent.call('changes_check', {})).rejects.toThrow();
    await expect(host().agent.call('watch_digest', { path: 'hidden', confirmed: true })).rejects.toThrow();
    revision = 4;
    headRevisionId = uuid();
    const visit = await host().digest({ limit: 1 });
    expect(firstPage(visit).items).toHaveLength(3);
    expect(sent).toHaveLength(3);
    f.reopen();
    const receipt = firstPage(visit).receipt;
    await host().acknowledge('book', receipt, [2]);
    const saved = inspectWatch(f.file('book'));
    await expect(host().acknowledge('book', receipt, [1])).rejects.toThrow('changed');
    const last = await host().digest({ cursor: visit.next! });
    expect(last).toMatchObject({
      entries: [
        {
          name: 'chapter',
          next: 'review',
          items: [{ evidence: { priorRevisionId: original, revisionId: headRevisionId } }],
        },
      ],
      next: null,
    });
    await expect(host().acknowledge('chapter', firstPage(last).receipt, 'acknowledge')).rejects.toThrow();
    headRevisionId = uuid();
    await expect(host().acknowledge('chapter', firstPage(last).receipt, 'review')).rejects.toThrow('changed');
    const page = await host().openPage('chapter');
    await host().acknowledge('chapter', page.view.receipt, 'review');
    f.reopen();
    expect(inspectWatch(f.file('book'))).toEqual(saved);
    const remaining = (await host().openPage('book')).view;
    expect(remaining).toMatchObject({
      acknowledged: [2],
      items: [
        { position: 1, evidence: { revision: 4 } },
        { position: 3, evidence: { revision: 2 } },
      ],
    });
    await expect(host().acknowledge('book', remaining.receipt, [2])).rejects.toThrow();
    revision++;
    expect(await host().digest()).toMatchObject({
      entries: [{ state: 'unavailable', next: 'restart' }, { state: 'unchanged' }],
    });
    host().restart('book', saved);
    const replay = await host().openPage('book');
    expect(replay.view.items).toHaveLength(4);
    await host().acknowledge('book', replay.view.receipt, 'acknowledge');
    gap = true;
    revision++;
    const missing = await host().openPage('book');
    expect(missing.view).toMatchObject({ next: 'gap', reason: 'unrecorded_revision' });
    expect(missing.acceptDisplayed).toBeUndefined();
    await expect(host().acknowledge('book', missing.view.receipt, 'acknowledge')).rejects.toThrow();
    expect(await host().acknowledge('book', missing.view.receipt, 'gap')).toMatchObject({ gapAt: expect.any(Number) });

    // The final credential check can outlive the last source read, even for a single watch.
    headRevisionId = uuid();
    const before = sent.length;
    let returning = false;
    const renewing = f.host(
      {
        ...connection,
        host: {
          observe({ phase }) {
            returning = phase === 'returned';
          },
        },
        token: async () => {
          if (returning) pauseWatch(f.file('chapter'), inspectWatch(f.file('chapter')));
          return options.token;
        },
      },
      'chapter',
    );
    const paused = await renewing.digest();
    expect(sent).toHaveLength(before + 1);
    expect(sent.at(-1)?.url).toContain(draft.documentId);
    expect(inspectWatch(f.file('chapter'))).toMatchObject({ state: 'paused' });
    expect(paused.entries).toMatchObject([{ state: 'unavailable', next: 'check_access' }]);
    expect(JSON.stringify(paused)).not.toContain(headRevisionId);
    expect(sent.every((request) => request.method === 'GET')).toBe(true);
  }));

test('a paired digest withholds earlier evidence on pause, isolates denied reads and fences old hosts on reapproval', () =>
  review(async (f) => {
    const documentId = uuid();
    const before = uuid();
    const after = uuid();
    const left = { documentId, revisionId: before, references: [], title: 'private title' };
    const right = { documentId, revisionId: after, references: [{ id: 'ref-1', role: 'cites', target: {} }] };
    const source = { scope: { kind: 'knowledge', notebookId: uuid(), documentId } } as const;
    let revision = before;
    let denied = false;
    let onSecond: (() => void) | undefined;
    const session: PersonalAgentSession = {
      origin,
      accountId,
      sessionId: uuid(),
      clientId: 'test',
      scopes: ['agent_notes:read', 'agent_studio:read'],
      expiresAt: Date.now() + 100_000,
      isActive: () => true,
      allows: (id) =>
        ['knowledge_document.history', 'knowledge_document.compare', 'manuscript.list_revisions'].includes(id),
      fetch: (async (input, init) => {
        const url = new URL(new Request(input, init).url);
        if (!url.pathname.includes(documentId)) {
          onSecond?.();
          return Response.json({ items: [], nextCursor: null, headRevisionId: before });
        }
        if (denied) return Response.json({ secret: 'denied body' }, { status: 403 });
        if (url.searchParams.get('leftRevisionId')) return Response.json({ documentId, left, right });
        return Response.json({ documentId, headRevisionId: revision, revisions: [], next: null });
      }) as typeof fetch,
    };
    const connection = { personalSession: session };
    const host = () => f.host(connection, 'citations', 'draft');
    const initial = await f.add(connection, 'citations', source);
    await f.add(connection, 'draft', { scope: { kind: 'manuscript', catalogueId: uuid(), documentId: uuid() } });
    revision = after;
    const old = host();
    const view = await old.digest({ limit: 1 });
    expect(view.entries[0]).toMatchObject({ items: [{ evidence: { added: ['ref-1'] } }] });
    expect(JSON.stringify(view)).not.toContain('private title');
    denied = true;
    const blocked = await old.digest();
    const withheld = blocked.entries[0];
    if (withheld?.state !== 'unavailable') throw new Error('Expected a withheld source.');
    expect(JSON.stringify(blocked)).not.toContain(documentId);
    await expect(host().acknowledge('citations', firstPage(view).receipt, 'review')).rejects.toThrow();
    expect(inspectWatch(f.file('citations'))).toEqual(initial);
    denied = false;
    const recovered = await host().digest(withheld.retry);
    expect(recovered.entries).toHaveLength(1);
    expect(firstPage(recovered).name).toBe('citations');
    onSecond = () => pauseWatch(f.file('citations'), initial);
    const paused = await old.digest();
    expect(JSON.stringify(paused)).not.toContain('ref-1');
    expect(paused.entries[1]).toMatchObject({ state: 'unchanged' });
    onSecond = undefined;
    const renewed = await host().resume('citations', inspectWatch(f.file('citations')));
    expect((await old.digest()).entries[0]).toMatchObject({ state: 'unavailable' });
    await expect(host().digest({ cursor: view.next! })).rejects.toThrow('changed');
    expect(f.host({ personalSession: { ...session, sessionId: uuid() } }, 'citations').agent.tools).toHaveLength(0);
    expect(
      f.host({ personalSession: { ...session, allows: (id) => id === 'knowledge_document.history' } }, 'citations')
        .agent.tools,
    ).toHaveLength(0);
    const current = await host().openPage('citations');
    expect(current.view.items).toHaveLength(1);
    const removing = f.host(
      {
        ...connection,
        host: {
          observe({ phase }) {
            if (phase === 'returned') removeWatch(f.file('citations'), renewed);
          },
        },
      },
      'citations',
      'draft',
    );
    const delivered = await removing.agent.call('watch_digest', {});
    expect(delivered).toMatchObject({
      entries: [{ state: 'unavailable', next: 'check_access' }, { state: 'unchanged', name: 'draft' }],
    });
    expect(JSON.stringify(delivered)).not.toContain(documentId);
    f.reopen();
    expect(f.file('citations').load().value).toBeNull();
    await expect(host().acknowledge('citations', current.view.receipt, 'review')).rejects.toThrow();
  }));

test('a completion review keeps its exact range across new arrivals, partial decisions and offline pause', () =>
  review(async (f) => {
    const source = { scope: { kind: 'completions' } } as const;
    const subject = { subjectId: uuid(), subjectType: 'schema:Book' };
    const entry = { ...subject, kind: 'entry', position: '1' };
    const session = { ...subject, kind: 'session', position: '2' };
    const next = { ...entry, subjectId: uuid(), position: '3' };
    let arrived = false;
    let retired = false;
    const reads: (string | null)[] = [];
    const paired = (scopes: string[]): AgentOptions => ({
      personalSession: {
        origin,
        accountId,
        sessionId: 'reader',
        clientId: 'test',
        expiresAt: Date.now() + 60_000,
        scopes,
        isActive: () => true,
        allows: (id) => personalAgentAllows(scopes, id),
        fetch: (async (input, init) => {
          const from = new URL(new Request(input, init).url).searchParams.get('checkpoint');
          reads.push(from);
          const base = { completions: [], unavailable: 0, end: true };
          if (!from) return Response.json({ ...base, checkpoint: arrived ? 'latest' : 'head', replay: 'initial' });
          if (from === 'seen' || from === 'reviewNext')
            return Response.json({ ...base, completions: [next], checkpoint: 'latest', replay: 'reviewNext' });
          if (from === 'head' && arrived)
            return Response.json({ ...base, completions: [entry, session, next], checkpoint: 'latest', replay: 'all' });
          if (from !== 'head' && from !== 'reviewPair') throw new Error('Unexpected range.');
          return Response.json({
            ...base,
            completions: retired ? [entry] : [entry, session],
            checkpoint: 'seen',
            replay: 'reviewPair',
          });
        }) as typeof fetch,
      },
    });
    const scopes = ['agent_library:read', 'agent_progress:read'];
    const connection = paired(scopes);
    const host = () => f.host(connection, 'finished');
    const inspect = () => inspectWatch(f.file('finished'));
    const added = await f.add(connection, 'finished', source);
    for (const scope of scopes) expect(f.host(paired([scope]), 'finished').agent.tools).toHaveLength(0);
    const original = firstPage(await host().digest());
    const assistant = await host().agent.call('watch_digest', {});
    expect(assistant).toMatchObject({ entries: [{ items: [{ evidence: entry }, { evidence: session }] }] });
    expect(JSON.stringify(assistant)).not.toMatch(/receipt|checkpoint|replay|reviewPair/);
    expect(reads).toEqual([null, 'head', 'head']);
    expect(inspect()).toEqual(added);
    arrived = true;
    f.reopen();
    await host().acknowledge('finished', original.receipt, [1]);
    expect(reads.at(-1)).toBe('reviewPair');
    expect(JSON.stringify(f.file('finished').load())).not.toContain(subject.subjectId);
    const paused = pauseWatch(f.file('finished'), inspect());
    expect(host().agent.tools).toHaveLength(0);
    expect(inspect()).toMatchObject({ state: 'paused', acknowledged: [1] });
    expect(JSON.stringify(inspect())).not.toMatch(/replay|reviewPair/);
    f.reopen();
    await host().resume('finished', paused);
    const { view, acceptDisplayed } = await host().openPage('finished');
    expect(acceptDisplayed).toBeUndefined();
    expect(view.items).toEqual([{ position: 2, evidence: session }]);
    const partial = inspect();
    retired = true;
    await expect(host().acknowledge('finished', view.receipt, 'acknowledge')).rejects.toThrow();
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'restart' }]);
    expect(inspect()).toEqual(partial);
    retired = false;
    await host().acknowledge('finished', view.receipt, 'acknowledge');
    expect(firstPage(await host().digest()).items).toEqual([{ position: 1, evidence: next }]);
    expect(reads.at(-1)).toBe('seen');
  }));

test('a reissued completion replay keeps partial decisions until the owner restarts from the completed position', () =>
  review(async (f) => {
    const completions = ['1', '2'].map((position) => ({
      kind: 'entry',
      subjectId: uuid(),
      subjectType: 'schema:Book',
      position,
    }));
    const reads: (string | null)[] = [];
    let rotated = false;
    const connection = {
      ...options,
      fetch: (async (input, init) => {
        const from = new URL(new Request(input, init).url).searchParams.get('checkpoint');
        reads.push(from);
        const base = { unavailable: 0, end: true };
        if (!from) return Response.json({ ...base, completions: [], checkpoint: 'head', replay: 'initial' });
        const tokens = rotated ? { checkpoint: 'newSeen', replay: 'newPair' } : { checkpoint: 'seen', replay: 'pair' };
        return Response.json({ ...base, completions, ...tokens });
      }) as typeof fetch,
    };
    const host = () => f.host(connection, 'finished');
    await f.add(connection, 'finished', { scope: { kind: 'completions' } });
    const { view } = await host().openPage('finished');
    const partial = await host().acknowledge('finished', view.receipt, [1]);
    rotated = true;
    f.reopen();
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'restart' }]);
    expect(inspectWatch(f.file('finished'))).toEqual(partial);
    host().restart('finished', partial);
    expect(firstPage(await host().digest()).items.map((item) => item.evidence)).toEqual(completions);
    expect(reads.slice(-2)).toEqual(['pair', 'head']);
  }));

test('withheld completions need a gap decision and lost progress preserves the completed boundary', () =>
  review(async (f) => {
    const source = { scope: { kind: 'completions' } } as const;
    let lost = false;
    const reads: (string | null)[] = [];
    const connection = {
      ...options,
      fetch: (async (input, init) => {
        const from = new URL(new Request(input, init).url).searchParams.get('checkpoint');
        reads.push(from);
        if (!from)
          return Response.json({ completions: [], unavailable: 0, end: true, checkpoint: 'head', replay: 'initial' });
        if (from === 'pending' || lost) return staleCursor();
        return Response.json({ completions: [], unavailable: 20, end: false, checkpoint: 'pending', replay: 'same' });
      }) as typeof fetch,
    };
    const host = () => f.host(connection, 'finished');
    const inspect = () => inspectWatch(f.file('finished'));
    const added = await f.add(connection, 'finished', source);
    const { view } = await host().openPage('finished');
    expect(view).toMatchObject({ next: 'gap', unavailable: 20, items: [], end: false });
    await expect(host().acknowledge('finished', view.receipt, 'acknowledge')).rejects.toThrow();
    expect(inspect()).toEqual(added);
    await host().acknowledge('finished', view.receipt, 'gap');
    f.reopen();
    const pending = inspect();
    expect(pending).toMatchObject({ continuing: true, completedAt: view.completedAt, gapAt: expect.any(Number) });
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'restart' }]);
    const restarted = host().restart('finished', pending);
    lost = true;
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'rebaseline' }]);
    expect(inspect()).toEqual(restarted);
    expect(reads.slice(-3)).toEqual(['same', 'pending', 'head']);
  }));

test('a published head watch needs no chapter grant and cannot accept a withdrawn or superseded review', () =>
  review(async (f) => {
    const routed = () => {
      const id = Bun.randomUUIDv7();
      return id.slice(0, 24) + 'b00c' + id.slice(28);
    };
    const catalogueId = routed();
    const scope = { kind: 'publication', catalogueId } as const;
    const release = () => ({ ...scope, revisionId: routed(), sourceRevisionId: routed(), title: 'Published Book' });
    const first = release();
    let current = first;
    let withdrawn = false;
    const reads: (string | null)[] = [];
    const personalSession: PersonalAgentSession = {
      origin,
      accountId,
      sessionId: uuid(),
      clientId: 'test',
      scopes: ['agent_progress:read'],
      expiresAt: Date.now() + 100_000,
      isActive: () => true,
      allows: (id) => id === 'hosted_catalogue.get',
      fetch: (async (input, init) => {
        const url = new URL(new Request(input, init).url);
        const revision = url.searchParams.get('revisionId');
        reads.push(revision);
        if (revision === first.revisionId) return Response.json(first);
        if (withdrawn) return Response.json({}, { status: 404 });
        return Response.json(current);
      }) as typeof fetch,
    };
    const connection = { personalSession };
    const host = () => f.host(connection, 'releases');
    await expect(
      f.add(connection, 'chapter', { scope: { ...scope, chapter: { occurrenceId: routed() } } }),
    ).rejects.toThrow();
    const added = await f.add(connection, 'releases', { scope });
    expect(added.publicationHead).toEqual({ publicationRevisionId: first.revisionId });
    f.reopen();
    expect(firstPage(await host().digest())).toMatchObject({ state: 'unchanged', coverage: 'head' });
    expect(reads).toEqual([null, null]);

    current = release();
    const displayed = firstPage(await host().digest());
    expect(displayed).toMatchObject({
      next: 'review',
      publicationHead: { publicationRevisionId: current.revisionId },
      items: [{ evidence: { operation: 'release_changed', priorPublicationRevisionId: first.revisionId } }],
    });
    expect(reads.slice(2)).toEqual([null, first.revisionId, null]);
    expect(JSON.stringify(displayed)).not.toContain(first.sourceRevisionId);
    withdrawn = true;
    await expect(host().acknowledge('releases', displayed.receipt, 'review')).rejects.toThrow();
    const blocked = (await host().digest()).entries[0];
    if (blocked?.state !== 'unavailable') throw new Error('Expected a withheld publication.');
    expect(JSON.stringify(blocked)).not.toContain(catalogueId);
    withdrawn = false;
    current = release();
    await expect(host().acknowledge('releases', displayed.receipt, 'review')).rejects.toThrow('changed');
    f.reopen();
    expect(inspectWatch(f.file('releases')).version).toBe(added.version);
    const retried = firstPage(await host().digest(blocked.retry));
    expect(retried).toMatchObject({ publicationHead: { publicationRevisionId: current.revisionId } });
    await host().acknowledge('releases', retried.receipt, 'review');
    f.reopen();
    expect(firstPage(await host().digest())).toMatchObject({ state: 'unchanged', items: [] });
  }));

test('sparse Following pages survive restart and a busy inbox can advance only through the exact displayed post', () =>
  review(async (f) => {
    const source = {
      rule: {
        version: 1,
        name: 'Tides',
        kind: 'following',
        language: 'en',
        itemKind: 'post',
        filters: { anyOf: ['tide'] },
      },
    } satisfies WatchSource;
    const occurredAt = '2026-12-01T00:00:00Z';
    const post = (title: string) => {
      const id = uuid();
      const threadId = uuid();
      return {
        id,
        occurredAt,
        source: 'following',
        key: { kind: 'post', id },
        summary: { id, threadId, revision: { postId: id, revisionId: uuid() } },
        destination: { kind: 'post', id, postId: id, threadId, title },
      };
    };
    const old = post('old');
    const filtered = post('unrelated');
    const first = post('first tide');
    const later = post('later tide');
    const cursor = 'c'.repeat(24_000);
    let pages = [old];
    let more = false;
    let expired = false;
    let reads = 0;
    const connection = {
      ...options,
      fetch: (async (input, init) => {
        const query = new URL(new Request(input, init).url).searchParams;
        if (query.get('stream') !== 'following' || query.get('kind') !== 'post') throw Error();
        const continued = query.get('cursor') === cursor;
        reads++;
        if (continued && expired) return staleCursor();
        return Response.json({
          feedItems: continued ? [first, old] : pages,
          next: !continued && more ? cursor : null,
          asOf: occurredAt,
          sources: { discovery: 'not_requested', following: 'ready', continue: 'not_requested' },
        });
      }) as typeof fetch,
    };
    const host = () => f.host(connection, 'posts');
    await f.add(connection, 'posts', source);
    pages = [filtered];
    more = true;
    const sparse = await host().digest();
    expect(sparse.entries[0]).toMatchObject({ items: [], end: false, filtered: 1 });
    expect(JSON.stringify(sparse)).not.toContain(cursor);
    await host().acknowledge('posts', firstPage(sparse).receipt, 'acknowledge');
    f.reopen();
    const position = inspectWatch(f.file('posts'));
    const beforeExpiry = reads;
    expired = true;
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'restart' }]);
    expect(inspectWatch(f.file('posts'))).toEqual(position);
    host().restart('posts', position);
    expect(reads).toBe(beforeExpiry + 1);
    expired = false;
    const replay = firstPage(await host().digest());
    expect(replay).toMatchObject({ end: false, state: 'activity' });
    await host().acknowledge('posts', replay.receipt, 'acknowledge');
    f.reopen();
    const displayed = await host().openPage('posts');
    expect(displayed.view).toMatchObject({
      end: true,
      items: [
        {
          evidence: {
            id: first.id,
            post: first.summary.revision,
            destination: { threadId: first.destination.threadId },
          },
        },
      ],
    });
    pages = [later, filtered];
    more = false;
    await displayed.acceptDisplayed!();
    expect(JSON.stringify(f.file('posts').load())).not.toContain('first tide');
    f.reopen();
    const next = await host().openPage('posts');
    expect(next.view.items).toMatchObject([{ evidence: { id: later.id } }]);
    pages = [later];
    const missing = await host().openPage('posts');
    expect(missing.view).toMatchObject({ next: 'rebaseline', reason: 'missing_activity' });
    await expect(host().acknowledge('posts', missing.view.receipt, 'gap')).rejects.toThrow();
    await host().edit('posts', inspectWatch(f.file('posts')), source);
    expect((await host().openPage('posts')).view).toMatchObject({ items: [], gapAt: expect.any(Number) });
  }));

test('a related Books watch rechecks sparse pages and exact evidence across fresh owner sessions', () =>
  review(async (f) => {
    const id = () => Bun.randomUUIDv7();
    const scope = {
      kind: 'related_books',
      subjectId: id(),
      relation: 'editions',
      resourceLanguage: 'zh-Hant',
    } as const;
    const release = 'sha256:' + 'a'.repeat(64);
    const property = 'schema:exampleOfWork';
    const common = { context: '00000000-0000-8000-8000-000000000000', revision: 7, release, resolution: {} };
    const work = { ...common, id: scope.subjectId, type: 'schema:Book' };
    const freshness = { consistency: 'eventual', target_seconds: 10, caught_up: true };
    function fact(propertyId: string, value: string, dataType: string) {
      return {
        id: id(),
        property: { id: propertyId, data_type: dataType },
        rank: 'normal',
        value: { type: 'value', content: value },
        qualifiers: [],
        references: [],
        rezics: { revision: 5, release },
      };
    }
    function edition() {
      const assertion = fact(property, work.id, 'wikibase-item');
      const tag = fact('schema:inLanguage', scope.resourceLanguage, 'string');
      const subject = {
        ...common,
        id: id(),
        type: 'bf:Instance',
        relationCounts: { [property]: 1 },
        statements: { [property]: [assertion], 'schema:inLanguage': [tag] },
      };
      const summary = { id: subject.id, type: subject.type, label: { language: 'en', value: 'Selected Edition' } };
      const link = { subject: subject.id, type: subject.type, statement: assertion.id, assertion, property, summary };
      return { subject, link, tag };
    }
    const first = edition();
    const second = edition();
    const selection = [first, second];
    const initial = 'a_' + 'a'.repeat(80);
    const completed = 'a_' + 'b'.repeat(80);
    const reads: string[] = [];
    const pending = () => 'p_' + 'c'.repeat(80) + reads.length;
    let stage: 'sparse' | 'expired' | 'partial' | 'ready' | 'lost' = 'sparse';
    const scopes = ['agent_subjects:read'];
    const session: PersonalAgentSession = {
      origin,
      accountId,
      sessionId: uuid(),
      clientId: 'test',
      scopes,
      expiresAt: Date.now() + 100_000,
      isActive: () => true,
      allows: (op) => personalAgentAllows(scopes, op),
      fetch: (async (input, init) => {
        const url = new URL(new Request(input, init).url);
        const [, , , selected, method] = url.pathname.split('/');
        if (selected === work.id && !method) return Response.json({ subject: work });
        if (selected === work.id && method === 'links') {
          const from = url.searchParams.get('arrivals')!;
          reads.push(from);
          if (from === 'start') return Response.json({ links: [], freshness, next: null, arrivalCheckpoint: initial });
          if (stage === 'expired' || stage === 'lost') return staleCursor();
          if (stage === 'partial')
            return Response.json({ links: [], freshness, next: null, arrivalCheckpoint: completed, partial: true });
          if (from === initial) {
            const next = pending();
            return Response.json({ links: [], freshness, next, arrivalCheckpoint: next });
          }
          return Response.json({
            links: from === completed ? [] : selection.map(({ link }) => link),
            freshness,
            next: null,
            arrivalCheckpoint: completed,
          });
        }
        const row = selection.find(({ subject }) => subject.id === selected);
        if (!row) throw new Error('Unexpected Subject.');
        if (!method) return Response.json({ subject: row.subject });
        if (method !== 'relations' || url.searchParams.get('property') !== property)
          throw new Error('Unexpected proof.');
        return Response.json({
          freshness,
          next: null,
          relations: [{ target: work.id, statement: row.link.assertion, summary: work }],
        });
      }) as typeof fetch,
    };
    const connection = { personalSession: session };
    const host = () => f.host(connection, 'arrivals');
    const inspect = () => inspectWatch(f.file('arrivals'));
    await f.add(connection, 'arrivals', { scope });
    const missing = { ...session, allows: (op: string) => op !== 'subject.relations' && session.allows(op) };
    expect(f.host({ personalSession: missing }, 'arrivals').agent.tools).toHaveLength(0);
    const sparse = await host().openPage('arrivals');
    expect(sparse.acceptDisplayed).toBeUndefined();
    expect(sparse.view).not.toHaveProperty('checkpoint');
    expect(sparse.view).toMatchObject({
      state: 'changed',
      coverage: 'arrivals',
      next: 'acknowledge',
      end: false,
      items: [],
    });
    expect(JSON.stringify(sparse.view)).not.toContain(pending());
    f.reopen();
    await host().acknowledge('arrivals', sparse.view.receipt, 'acknowledge');
    const reissued = pending();
    f.reopen();
    const interrupted = inspect();
    expect(interrupted).toMatchObject({ continuing: true, completedAt: sparse.view.completedAt });
    stage = 'expired';
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'restart' }]);
    expect(reads.at(-1)).toBe(reissued);
    expect(inspect()).toEqual(interrupted);

    host().restart('arrivals', interrupted);
    stage = 'partial';
    const blocked = (await host().digest()).entries[0];
    if (blocked?.state !== 'unavailable') throw new Error('Expected incomplete evidence.');
    expect(blocked.next).toBe('retry');
    expect(reads.at(-1)).toBe(initial);
    stage = 'ready';
    const again = firstPage(await host().digest(blocked.retry));
    await host().acknowledge('arrivals', again.receipt, 'acknowledge');
    const { view, acceptDisplayed } = await host().openPage('arrivals');
    expect(acceptDisplayed).toBeUndefined();
    expect(view).toMatchObject({
      end: true,
      items: selection.map(({ subject, link, tag }) => ({
        evidence: {
          kind: 'related_book',
          subjectId: subject.id,
          statementId: link.statement,
          evidence: {
            target: work.id,
            resourceLanguage: { code: scope.resourceLanguage, fact: { statementId: tag.id } },
          },
        },
      })),
    });
    // A new language assertion can support the same visible language at review time.
    first.tag.id = id();
    await expect(host().acknowledge('arrivals', view.receipt, [1])).rejects.toThrow('changed');
    expect(inspect().version).toBe(view.receipt.version);
    const current = firstPage(await host().digest());
    await host().acknowledge('arrivals', current.receipt, [1]);
    f.reopen();
    const remaining = firstPage(await host().digest());
    expect(remaining).toMatchObject({
      acknowledged: [1],
      items: [{ position: 2, evidence: { subjectId: second.subject.id } }],
    });
    await host().acknowledge('arrivals', remaining.receipt, 'acknowledge');
    const idle = firstPage(await host().digest());
    expect(idle).toMatchObject({ state: 'unchanged', end: true, items: [] });
    // An unrelated edit can advance the home without installing a link. The completed tuple still matches.
    work.revision++;
    await host().acknowledge('arrivals', idle.receipt, 'acknowledge');
    expect(reads.at(-1)).toBe(completed);
    stage = 'lost';
    const before = inspect();
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'rebaseline' }]);
    expect(inspect()).toEqual(before);
    expect(await host().edit('arrivals', before, { scope })).toMatchObject({
      baselineReady: true,
      gapAt: expect.any(Number),
    });
  }));

test('a reopened Subject watch resumes after a fully acknowledged page and keeps partial decisions on the next', () =>
  review(async (f) => {
    const source = { scope: { kind: 'subject', subjectId: uuid() } } as const;
    let head = 40;
    let denied = false;
    const queries: Record<string, string>[] = [];
    const connection = {
      ...options,
      fetch: (async (input, init) => {
        const query = new URL(new Request(input, init).url).searchParams;
        queries.push(Object.fromEntries(query));
        if (query.has('cursor')) return staleCursor();
        if (denied) return Response.json({}, { status: 403 });
        const top = query.has('beforeRevision') ? Number(query.get('beforeRevision')) - 1 : head;
        const length = Math.min(top, Number(query.get('limit')));
        const revisions = Array.from({ length }, (_, index) => ({ revision: top - index, kind: 'record' }));
        return Response.json({ revisions, next: length < top ? 'opaque-' + queries.length : null });
      }) as typeof fetch,
    };
    const host = () => f.host(connection, 'edits');
    const approval = await f.add(connection, 'edits', source);
    expect(approval.subjectHead).toEqual({ through: 40, window: 'baseline' });
    head = 83;
    const start = firstPage(await host().digest());
    expect(start.end).toBe(false);
    const pending = { afterRevision: 40, through: 83, window: 'in_progress' };
    expect(start).toMatchObject({ subjectHead: pending });
    expect(start).not.toHaveProperty('checkpoint');
    expect(start.items).toHaveLength(20);
    await expect(
      host().acknowledge('edits', { ...start.receipt, checkedAt: Date.now() - 600_001 }, 'acknowledge'),
    ).rejects.toThrow();
    expect(() => f.host({ ...connection, token: token(uuid()) }, 'edits')).toThrow('matching');
    await expect(
      f.host({ ...connection, token: async () => token(uuid()) }, 'edits').openPage('edits'),
    ).rejects.toThrow();
    expect(queries).toHaveLength(2);
    await host().acknowledge('edits', start.receipt, 'acknowledge');
    f.reopen();

    const interrupted = inspectWatch(f.file('edits'));
    expect(interrupted).toMatchObject({ continuing: true });
    const expires = Math.ceil(Date.now() / 1000) + 60;
    const waiting = f.host({ ...connection, token: token(accountId, expires) }, 'edits');
    try {
      setSystemTime(new Date(expires * 1000));
      expect(() => waiting.restart('edits', interrupted)).toThrow();
      expect(inspectWatch(f.file('edits'))).toEqual(interrupted);
    } finally {
      setSystemTime();
    }
    head = 85;
    denied = true;
    expect((await host().digest()).entries).toMatchObject([{ state: 'unavailable', next: 'check_access' }]);
    expect(inspectWatch(f.file('edits'))).toEqual(interrupted);
    denied = false;
    const middle = firstPage(await host().digest());
    expect(middle).toMatchObject({ subjectHead: pending });
    expect(middle.items).toHaveLength(20);
    expect(middle.items[0]).toMatchObject({ evidence: { revision: 63 } });
    expect(middle.items.at(-1)).toMatchObject({ evidence: { revision: 44 } });
    await host().acknowledge('edits', middle.receipt, [1, 20]);
    f.reopen();

    head = 86;
    const remaining = firstPage(await host().digest());
    expect(remaining.acknowledged).toEqual([1, 20]);
    expect(remaining.items).toHaveLength(18);
    expect(remaining.items[0]).toMatchObject({ position: 2, evidence: { revision: 62 } });
    await host().acknowledge('edits', remaining.receipt, 'acknowledge');
    expect(queries.slice(3)).toEqual(Array(5).fill({ beforeRevision: '64', limit: '20' }));
    f.reopen();

    const { view: last } = await host().openPage('edits');
    expect(queries.at(-1)).toEqual({ beforeRevision: '44', limit: '3' });
    expect(last).toMatchObject({
      end: true,
      subjectHead: { afterRevision: 40, through: 83, window: 'complete' },
      items: [43, 42, 41].map((revision) => ({ evidence: { revision } })),
    });
    expect(last).not.toHaveProperty('checkpoint');
    expect(inspectWatch(f.file('edits'))).toMatchObject({ version: last.receipt.version, continuing: true });
    await host().acknowledge('edits', last.receipt, 'acknowledge');
    f.reopen();
    const later = firstPage(await host().digest());
    expect(later).toMatchObject({
      end: true,
      subjectHead: { afterRevision: 83, through: 86, window: 'complete' },
      items: [86, 85, 84].map((revision) => ({ evidence: { revision } })),
    });
    expect(later.items).toHaveLength(3);
  }));
