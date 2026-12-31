import { expect, setSystemTime, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { parseTaskReview, readTaskSelection, taskSelectionCode } from '@rezics/client/task-review';
import {
  createContinuityHost,
  purgeContinuity,
  revokeContinuity,
  rezicsAgent,
  type AgentOptions,
  type ContinuityStore,
} from '@rezics/client/agent';
import { mcpSession } from './cli.ts';
import { openContinuityStore } from './reader-store.ts';
import { runTaskDesk } from './task-desk.ts';
import { taskSnapshot, webReview } from './task-web.ts';
import type { Screen } from './task-terminal.ts';
import { agentToken as token } from '../../packages/client/tests/agent-token.ts';

function example(path: string, count: number) {
  const accountId = crypto.randomUUID();
  const assistantId = crypto.randomUUID();
  const taskId = crypto.randomUUID();
  const body = fromPlainText('Private writing stays on the host.');
  const memo = {
    memoId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    subjectIds: [] as (string | null)[],
    body,
    sha256: createHash('sha256').update(serializeDocument(body)).digest('hex'),
  };
  const rows = Array.from({ length: count }, (_, index) => {
    const subjectId = '00000000-0000-7000-8000-' + (index + 1).toString().padStart(12, '0');
    return {
      subjectId,
      revision: 1,
      incarnationId: crypto.randomUUID(),
      state: 'planned',
      audience: 'private',
      subject: { id: subjectId, label: 'Title ' + (index + 1) } as { id: string; label: string } | null,
    };
  });
  const reads: URLSearchParams[] = [];
  const writes: { key: string | null; payload: string }[] = [];
  const action: { onRead?: () => void; onSend?: () => void; denied?: boolean } = {};
  const connection = {
    origin: 'https://kernel.test',
    access: 'draft' as const,
    token: token(accountId),
    accountId,
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const { pathname, searchParams } = new URL(request.url);
      if (request.headers.get('authorization') !== 'Bearer ' + connection.token) throw Error();
      if (pathname === '/v1/libraryRecords' && request.method === 'GET') {
        reads.push(searchParams);
        action.onRead?.();
        if (action.denied) return Response.json({ private: 'forbidden' }, { status: 403 });
        const size = Number(searchParams.get('limit'));
        const after = searchParams.get('afterSubjectId') ?? '';
        const rest = rows.filter((row) => row.subjectId > after);
        return Response.json({ records: rest.slice(0, size), next: rest.length > size ? 'short_lived' : null });
      }
      if (pathname !== '/v1/accounts/' + accountId + '/knowledge/memos/' + memo.memoId) throw Error();
      if (request.method === 'GET') return Response.json(memo);
      if (request.method !== 'PUT') throw Error();
      writes.push({ key: request.headers.get('idempotency-key'), payload: await request.text() });
      action.onSend?.();
      memo.versionId = crypto.randomUUID();
      memo.subjectIds.push(JSON.parse(writes.at(-1)!.payload).link.add);
      return Response.json({ memoId: memo.memoId, revisionId: memo.revisionId, versionId: memo.versionId });
    }) as typeof fetch,
  };
  let store = openContinuityStore(path);
  const selection = (assignment = assistantId) => ({ store, taskId, assistantId: assignment });
  const owner = (overrides: AgentOptions = {}) => createContinuityHost({ ...connection, ...selection(), ...overrides });
  const agent = (assignment = assistantId) =>
    rezicsAgent({ ...connection, topics: ['continuity'], continuity: selection(assignment) });
  return {
    connection,
    selection,
    owner,
    agent,
    rows,
    reads,
    memo,
    writes,
    action,
    allowRetry() {
      const { version, value } = store.load();
      (value as { pending: { retryAt: number } }).pending.retryAt = 0;
      expect(store.commit(version, value, () => true)).toBe(true);
      return store.load().version;
    },
    reopen() {
      store.close();
      store = openContinuityStore(path);
    },
    close: () => store.close(),
  };
}

async function review(count: number, run: (task: ReturnType<typeof example>) => Promise<void>) {
  const scratch = join(import.meta.dir, '../../.temp');
  mkdirSync(scratch, { recursive: true });
  const folder = mkdtempSync(join(scratch, 'continuity-'));
  const task = example(join(folder, 'checkpoint'), count);
  try {
    await run(task);
  } finally {
    task.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

// Simulate a lock wait crossing a deadline only at SQLite's final approval check.
function atCommit(store: ContinuityStore, deadline: () => number): ContinuityStore {
  return {
    ...store,
    commit(version, value, isCurrent, page) {
      return store.commit(
        version,
        value,
        () => {
          try {
            setSystemTime(new Date(deadline()));
            return isCurrent();
          } finally {
            setSystemTime();
          }
        },
        page,
      );
    },
  };
}

test('MCP suggestions survive restart and the owner reaches the last Subject after the first key disappears', () =>
  review(7, async (f) => {
    f.rows[0]!.subject = null;
    const initial = await f.owner().start({ kind: 'shelf' });
    const session = mcpSession({ ...f.connection, topics: ['continuity'], continuity: f.selection() });
    let id = 0;
    const rpc = async (method: string, params: object) =>
      session(Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params })));
    await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'review', version: '1' } });
    await session(Buffer.from(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })));
    const response = await rpc('tools/call', { name: 'continuity_step', arguments: { version: initial.version } });
    const staged = JSON.parse(JSON.stringify(response)).result.structuredContent;
    expect(staged.preview.items[0]).toMatchObject({ position: 1, available: false });
    expect(staged.preview.end).toBe(false);
    const proposal = { version: staged.version, previewId: staged.preview.previewId, selected: [6] };
    await expect(f.agent().call('continuity_propose', { ...proposal, selected: [1] })).rejects.toThrow();
    await expect(f.agent().call('continuity_propose', { ...proposal, path: '/private' })).rejects.toThrow();
    await expect(f.agent().call('continuity_review', proposal)).rejects.toThrow();
    const reason = { position: 6, text: 'Matches the requested edition.' };
    const suggest = (reasons: (typeof reason)[]) => f.agent().call('continuity_propose', { ...proposal, reasons });
    await expect(suggest([{ ...reason, position: 2 }])).rejects.toThrow();
    await expect(suggest([reason, { ...reason, text: 'A second explanation.' }])).rejects.toThrow();
    await expect(suggest([{ ...reason, text: 'A\u202e disguised instruction' }])).rejects.toThrow();
    await expect(suggest([{ ...reason, text: 'a'.repeat(161) }])).rejects.toThrow();
    expect(JSON.stringify(await suggest([reason]))).not.toContain(reason.text);
    expect(JSON.stringify(await f.agent().call('continuity_status', {}))).not.toContain(reason.text);
    await expect(f.agent().call('continuity_propose', proposal)).rejects.toThrow();
    f.reopen();
    const host = f.owner();
    const view = await host.status();
    expect(view.preview?.proposed).toEqual([6]);
    expect(view.preview?.reasons).toEqual([reason]);
    expect(view.processed).toBe(0);
    const page = await host.review(view.version, ({ preview }) => {
      expect(preview?.reasons).toEqual([reason]);
      return { selected: [2] };
    });
    expect(JSON.stringify(f.selection().store.page(1))).not.toContain(reason.text);
    expect(JSON.stringify(f.selection().store.load())).not.toContain(reason.text);
    expect(page).toMatchObject({ processed: 6, unavailable: 1, pages: 1, selected: 1, state: 'running' });
    const previous = f.rows[5]!.subjectId;
    f.rows.splice(5, 1);
    const last = await host.step(page.version);
    expect(f.reads.at(-1)!.get('afterSubjectId')).toBe(previous);
    expect(last.preview?.items).toMatchObject([{ subjectId: f.rows.at(-1)!.subjectId }]);
    expect(await host.review(last.version, () => ({ selected: [1] }))).toMatchObject({
      processed: 7, selected: 2, state: 'completed',
    });
    const first = await host.outcomes(1);
    expect(first.next).toBe(2);
    expect(first.outcomes[1]).toMatchObject({ outcome: 'selected' });
    expect(first.outcomes[5]).toMatchObject({ subjectId: previous, outcome: 'passed' });
    expect((await host.outcomes(first.next!)).next).toBeNull();
    expect(JSON.stringify(f.selection().store.load())).not.toContain('Title');
  }));

test('takeover fences an in-flight read and assignment, access and incarnation are checked again on return', () =>
  review(2, async (f) => {
    const host = f.owner();
    const initial = await host.start({ kind: 'shelf' });
    const agent = f.agent();
    f.action.onRead = () => {
      delete f.action.onRead;
      host.control(initial.version, 'takeover');
    };
    await expect(agent.call('continuity_step', { version: initial.version })).rejects.toThrow();
    await expect(agent.call('continuity_status', {})).rejects.toThrow();
    const paused = await host.status();
    expect(paused).toMatchObject({ state: 'paused', preview: null });
    const assigned = host.control(paused.version, 'assign');
    if (!('assigned' in assigned)) throw Error();
    const resumed = host.control(assigned.version, 'resume');
    const next = f.agent(assigned.assigned);
    await next.call('continuity_step', { version: resumed.version });
    const presented = await host.status();
    f.rows[0]!.incarnationId = crypto.randomUUID();
    await expect(host.review(presented.version, () => ({ selected: [1] }))).rejects.toThrow();
    expect(await host.status()).toMatchObject({ stale: true, processed: 0 });
    const before = f.reads.length;
    await expect(f.owner({ token: token(crypto.randomUUID()) }).status()).rejects.toThrow();
    await expect(f.owner({ origin: 'https://other.test' }).status()).rejects.toThrow();
    expect(f.reads).toHaveLength(before);
    f.action.denied = true;
    await expect(next.call('continuity_status', {})).rejects.toThrow();
    const store = f.selection().store;
    revokeContinuity(store, presented.version);
    await expect(next.call('continuity_status', {})).rejects.toThrow();
    expect(purgeContinuity(store).done).toBe(true);
    expect(JSON.stringify(store.load())).not.toContain(f.rows[0]!.subjectId);
  }));

test('owner takeover during the final activity callback withholds an already prepared private page', () =>
  review(1, async (f) => {
    const owner = f.owner();
    const start = await owner.start({ kind: 'shelf' });
    const page = await owner.step(start.version);
    const previous = rezicsAgent({
      ...f.connection,
      topics: ['continuity'],
      continuity: f.selection(),
      host: {
        observe({ phase }) {
          if (phase === 'returned') owner.control(page.version, 'takeover');
        },
      },
    });
    await expect(previous.call('continuity_status', {})).rejects.toThrow('Access changed');
    expect(await owner.status()).toMatchObject({ state: 'paused', assigned: null, preview: page.preview });
  }));

test('local controls preserve a pending decision when the account, token or host approval changes', () =>
  review(1, async (f) => {
    class Approval {
      live = true;
      activity: string[] = [];
      isCurrent() {
        return this.live;
      }
      authorize() {
        return this.live;
      }
      observe({ phase }: { phase: string }) {
        this.activity.push(phase);
      }
    }
    const host = new Approval();
    const owner = f.owner({ host });
    const initial = await owner.start({ kind: 'shelf', memoId: f.memo.memoId });
    expect(host.activity).toEqual(['started', 'returned']);
    const page = await owner.step(initial.version);
    await owner.propose(page.version, page.preview!.previewId, [1], [{ position: 1, text: 'Keep this.' }]);
    const { store } = f.selection();
    const before = store.load();
    const reads = f.reads.length;
    for (const stale of [token(crypto.randomUUID()), token(f.connection.accountId, 1)]) {
      const terminal = f.owner({ token: stale });
      expect(() => terminal.control(before.version, 'assign')).toThrow();
      expect(() => terminal.control(before.version, 'refresh')).toThrow();
    }
    host.live = false;
    expect(() => owner.control(before.version, 'takeover')).toThrow();
    expect(f.reads).toHaveLength(reads);
    expect(store.load()).toEqual(before);
    expect(f.owner().control(before.version, 'takeover')).toMatchObject({ state: 'paused' });
  }));

test('a lost memo reply persists only the original key and operands, then cancellation preserves the receipt', () =>
  review(7, async (f) => {
    const first = f.owner();
    const { memoId, versionId } = f.memo;
    const staged = await first.step((await first.start({ kind: 'shelf', memoId })).version);
    f.action.onSend = () => { throw Error('private transport detail'); };
    const result = await first.review(staged.version, () => ({ selected: [2], link: 2 }));
    expect(result).toMatchObject({ processed: 0, pending: { position: 2, effect: 'unknown' } });
    expect(JSON.parse(f.writes[0]!.payload)).toEqual({
      expectedVersionId: versionId, link: { add: f.rows[1]!.subjectId },
    });
    f.reopen();
    const store = f.selection().store;
    const record = store.load();
    expect(JSON.stringify(record)).not.toContain('Private writing');
    const reply = JSON.stringify(await f.agent().call('continuity_status', {}));
    expect(reply).not.toContain(JSON.parse(f.writes[0]!.key!));
    expect(reply).not.toContain(memoId);
    delete f.action.onSend;
    const resumed = f.owner();
    const saved = await resumed.review(f.allowRetry(), () => 'retry');
    expect(f.writes).toHaveLength(2);
    expect(f.writes[1]).toEqual(f.writes[0]!);
    const assistant = f.agent();
    const cancelled = resumed.control(saved.version, 'cancel');
    const retired = resumed.control(cancelled.version, 'takeover');
    await expect(assistant.call('continuity_outcomes', { page: 1 })).rejects.toThrow();
    await expect(resumed.step(retired.version)).rejects.toThrow();
    expect((await resumed.outcomes(1)).outcomes[1]).toMatchObject({
      outcome: 'selected', link: { effect: 'applied', versionId: f.memo.versionId },
    });
  }));

test('a cancellation during transport prevents a late receipt from reopening the task', () =>
  review(1, async (f) => {
    const host = f.owner();
    const staged = await host.step((await host.start({ kind: 'shelf', memoId: f.memo.memoId })).version);
    f.action.onSend = () => {
      host.control(f.selection().store.load().version, 'cancel');
    };
    await expect(host.review(staged.version, () => ({ selected: [1], link: 1 }))).rejects.toThrow();
    expect(f.memo.subjectIds).toEqual([f.rows[0]!.subjectId]);
    expect(await host.status()).toMatchObject({ state: 'cancelled', pending: { effect: 'unknown' } });
    const store = f.selection().store;
    expect(revokeContinuity(store, store.load().version)).toMatchObject({ outstanding: true });
  }));

test('a delayed start needs a live credential and renewal cannot approve itself after the old deadline', () =>
  review(1, async (f) => {
    const exp = Math.ceil(Date.now() / 1000) + 120;
    f.connection.token = token(f.connection.accountId, exp);
    const settings = { ...f.connection, ...f.selection() };
    const { store } = settings;
    let deadline = exp * 1000;
    const delayed = createContinuityHost({ ...settings, store: atCommit(store, () => deadline) });
    await expect(delayed.start({ kind: 'shelf' })).rejects.toThrow();
    expect(store.load()).toEqual({ version: 0, value: null });

    const owner = f.owner();
    await owner.start({ kind: 'shelf' });
    const initial = store.load();
    deadline -= 60_000;
    expect(store.commit(initial.version, { ...(initial.value as object), expiresAt: deadline }, () => true)).toBe(true);
    const before = store.load();
    await expect(delayed.renew(before.version)).rejects.toThrow();
    expect(store.load()).toEqual(before);
    expect((await owner.renew(before.version)).expiresAt).toBeGreaterThan(deadline);
  }));

test('expiry withholds past results immediately and removes them in bounded batches', () =>
  review(6 * 17, async (f) => {
    const host = f.owner();
    let state = await host.start({ kind: 'shelf' });
    for (let page = 0; page < 17; page++) {
      const staged = await host.step(state.version);
      state = await host.review(staged.version, () => ({ selected: [] }));
    }
    const store = f.selection().store;
    const record = store.load();
    store.commit(record.version, { ...(record.value as object), expiresAt: 1 }, () => true);
    await expect(host.outcomes(17)).rejects.toThrow();
    expect(purgeContinuity(store).done).toBe(false);
    expect(() => store.page(1)).toThrow();
    expect(purgeContinuity(store).done).toBe(true);
    expect(() => store.page(17)).toThrow();
  }));

test('a Collection window resumes at the exact change even when two actions name the same occurrence', () =>
  review(0, async (f) => {
    const collectionId = crypto.randomUUID();
    const occurrenceId = crypto.randomUUID();
    let latest = 0;
    let pruned = false;
    const seen: URLSearchParams[] = [];
    const transport = (async (input, init) => {
      const { searchParams: query, pathname } = new URL(new Request(input, init).url);
      if (pathname !== '/v1/collections/' + collectionId + '/structure-history') throw Error();
      seen.push(query);
      const limit = Number(query.get('limit'));
      const through = Number(query.get('throughChangeNo') ?? latest);
      const before = Number(query.get('beforeChangeNo') ?? through + 1);
      const visible = Array.from({ length: before - 1 }, (_, i) => before - 1 - i).filter((n) => !pruned || n === latest);
      return Response.json({
        collectionId,
        changes: visible.slice(0, limit).map((n) => ({
          changeNo: String(n), operation: n === 1 ? 'added' : 'moved', occurrenceId,
          memberRevision: String(n), recordedAt: '2026-04-11T12:00:00Z',
        })),
        coverage: { retainedChanges: pruned ? 1 : latest, latestRecordedChangeNo: latest ? String(latest) : null },
        basis: { throughChangeNo: String(through), hadUnknownPrehistory: false },
        next: visible.length > limit ? 'next' : null,
      });
    }) as typeof fetch;
    const host = f.owner({ fetch: transport });
    const start = await host.start({ kind: 'collection', collectionId });
    latest = 21;
    const first = await host.step(start.version);
    expect(first.preview?.items).toHaveLength(20);
    const accepted = await host.review(first.version, () => ({ selected: [20] }));
    f.reopen();
    latest = 22;
    const resumed = f.owner({ fetch: transport });
    const last = await resumed.step(accepted.version);
    expect(last.preview?.items).toMatchObject([{ changeNo: '1', occurrenceId, operation: 'added' }]);
    expect(seen.at(-1)!.get('throughChangeNo')).toBe('21');
    expect(seen.at(-1)!.get('beforeChangeNo')).toBe('2');
    const complete = await resumed.review(last.version, () => ({ selected: [] }));
    expect(complete).toMatchObject({ state: 'completed', processed: 21, selected: 1 });
    pruned = true;
    latest = 23;
    const gap = await resumed.step(resumed.control(complete.version, 'resume').version);
    expect(gap.preview?.gap).toBe(true);
    await expect(resumed.review(gap.version, () => ({ selected: [] }))).rejects.toThrow();
    expect(await resumed.review(gap.version, () => 'acknowledge_gap')).toMatchObject({
      processed: 21, gaps: 1, coverage: 'partial',
    });
  }));

test('paired staging needs host approval and an owner memo write is scoped to the reviewed operand', () =>
  review(7, async (f) => {
    const allowed = new Set(['library_record.list', 'knowledge_memo.read']);
    const personalSession = {
      origin: f.connection.origin,
      accountId: f.connection.accountId,
      clientId: 'review',
      sessionId: crypto.randomUUID(),
      scopes: ['agent_library:read', 'agent_memos:read', 'agent_memos:revise'],
      expiresAt: Date.now() + 60_000,
      isActive: () => true,
      allows: (name: string) => allowed.has(name),
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        request.headers.set('authorization', 'Bearer ' + f.connection.token);
        return f.connection.fetch(request);
      }) as typeof fetch,
    };
    const owner = createContinuityHost({ ...f.selection(), personalSession, access: 'draft' });
    const started = await owner.start({ kind: 'shelf', memoId: f.memo.memoId });
    const settings = {
      personalSession,
      topics: ['continuity'] as const,
      access: 'draft' as const,
      continuity: f.selection(),
    };
    await expect(rezicsAgent(settings).call('continuity_step', { version: started.version })).rejects.toThrow();
    const approved = rezicsAgent({
      ...settings,
      host: { authorize: (call) => call.tool === 'continuity_step' },
    });
    await approved.call('continuity_step', { version: started.version });
    const { version } = await owner.status();
    await expect(owner.review(version, () => ({ selected: [1], link: 1 }))).rejects.toThrow();
    expect(f.writes).toHaveLength(0);
    allowed.add('knowledge_memo.revise');
    f.memo.subjectIds.push(null);
    const previous = f.selection().store.load();
    await owner.review(version, ({ memo }) => {
      expect(memo).toMatchObject({ hiddenLinks: true, canAddSubject: false });
      return 'cancel';
    });
    await expect(owner.review(version, () => ({ selected: [1], link: 1 }))).rejects.toThrow('catalogue reads');
    expect(f.selection().store.load()).toEqual(previous);
    expect(f.writes).toHaveLength(0);
    f.memo.subjectIds.pop();
    const withCatalogue = createContinuityHost({
      ...f.selection(),
      personalSession: {
        ...personalSession,
        sessionId: crypto.randomUUID(),
        scopes: [...personalSession.scopes, 'agent_subjects:read'],
      },
      access: 'draft',
    });
    const saved = await withCatalogue.review(version, () => ({ selected: [1], link: 1 }));
    expect(f.writes).toHaveLength(1);
    expect(f.memo.subjectIds).toEqual([f.rows[0]!.subjectId]);
    allowed.delete('knowledge_memo.read');
    const next = await owner.step(saved.version);
    await expect(owner.review(next.version, () => ({ selected: [1] }))).rejects.toThrow();
    expect(await owner.review(next.version, () => ({ selected: [1] }), 'local')).toMatchObject({
      state: 'completed', selected: 2,
    });
    expect(f.writes).toHaveLength(1);
  }));

for (const change of ['end', 'items'] as const) {
  test('a lost link reply cannot close a shelf with changed ' + change, () =>
    review(7, async (f) => {
      const seventh = f.rows.pop()!;
      const host = f.owner();
      const start = await host.start({ kind: 'shelf', memoId: f.memo.memoId });
      const staged = await host.step(start.version);
      expect(staged.preview?.end).toBe(true);
      f.action.onSend = () => {
        throw Error('Reply lost');
      };
      const sent = await host.review(staged.version, () => ({ selected: [2], link: 2 }));
      expect(sent.pending?.effect).toBe('unknown');
      delete f.action.onSend;
      const version = f.allowRetry();
      await expect(
        host.review(version, () => {
          if (change === 'items') f.rows[0]!.revision++;
          f.rows.push(seventh);
          return 'retry';
        }),
      ).rejects.toThrow();
      expect(f.writes).toHaveLength(1);
      expect(await host.status()).toMatchObject({ version, stale: true, pending: { position: 2, effect: 'unknown' } });
      const saved = await host.review(version, () => 'reconcile', 'local');
      expect(saved).toMatchObject({ state: 'running', coverage: 'incomplete', uncertainLinks: 1, pending: null });
      const page = await host.outcomes(1);
      expect(page.shelfChange).toBe(change);
      expect(page.outcomes[1]).toMatchObject({ outcome: 'selected', link: { effect: 'unknown' } });
      const next = await host.step(saved.version);
      if (change === 'items') {
        expect(next.preview?.items[0]).toMatchObject({ subjectId: f.rows[0]!.subjectId, revision: 2 });
        expect(next.preview?.end).toBe(false);
      } else {
        expect(next.preview?.items).toMatchObject([{ subjectId: seventh.subjectId }]);
        expect(next.preview?.end).toBe(true);
      }
    }),
  );
}

test('the desk edits one suggestion, backs out of a memo link and reads back both saved pages', () =>
  review(7, async (f) => {
    const owner = f.owner();
    const first = f.rows[0]!;
    const second = f.rows[1]!;
    first.subject!.label = second.subject!.label = 'River\u001b[2J\u202e\nAtlas';
    const start = await owner.start({ kind: 'shelf', memoId: f.memo.memoId });
    const staged = await owner.step(start.version);
    const text = 'Compare these two editions.';
    await f.agent().call('continuity_propose', {
      version: staged.version,
      previewId: staged.preview!.previewId,
      selected: [1, 6],
      reasons: [{ position: 1, text }],
    });
    const keys = [
      'enter',
      'space',
      'down',
      'm',
      'enter',
      'escape', // Decline the link to the second Subject.
      'space',
      'enter',
      'save',
      'escape', // Keep only the sixth Subject.
      'enter',
      'l',
      'space',
      'enter',
      'save', // Next page, local only.
      'p',
      'n',
      'escape',
      'q',
    ];
    const screens: Screen[] = [];
    await runTaskDesk(
      { ...f.connection, ...f.selection() },
      {
        stopped: () => false,
        async read(screen, current) {
          const key = keys.shift();
          if (!current() || !key) throw Error('Unexpected question');
          screens.push(screen);
          return key;
        },
      },
    );
    const lines = (screen: Screen) =>
      screen.lines.map((line) => (typeof line === 'string' ? line : line.clip)).join('\n');
    expect(keys).toHaveLength(0);
    expect(lines(screens[0]!)).toContain(text);
    expect(lines(screens[0]!)).not.toContain('\u001b[2J');
    expect(lines(screens[0]!)).not.toContain('\u202e');
    const approval = screens.find((s) => s.confirm === 'link')!;
    expect(lines(approval)).toContain(second.subjectId);
    expect(lines(approval)).toContain(f.memo.versionId);
    expect(f.writes).toHaveLength(0);
    expect(await owner.status()).toMatchObject({ state: 'completed', processed: 7, selected: 2, pages: 2 });
    expect((await owner.outcomes(1)).outcomes[5]).toMatchObject({ outcome: 'selected' });
    expect((await owner.outcomes(2)).outcomes[0]).toMatchObject({
      subjectId: f.rows[6]!.subjectId,
      outcome: 'selected',
    });
    expect(lines(screens.at(-4)!)).toContain(f.rows[6]!.subjectId);
    expect(lines(screens.at(-3)!)).toContain(first.subjectId);
    expect(lines(screens.at(-2)!)).toContain(f.rows[6]!.subjectId);
  }));

test('a short-lived manual token closes both the desk and its Web copy before the task expires', () =>
  review(1, async (f) => {
    const exp = Math.ceil(Date.now() / 1000) + 60;
    f.connection.token = token(f.connection.accountId, exp);
    const settings = { ...f.connection, ...f.selection() };
    const owner = f.owner();
    const task = await owner.start({ kind: 'shelf' });
    const { file } = await taskSnapshot(settings, owner, task.version);
    expect(file.expiresAt).toBe(exp * 1000);
    expect(task.expiresAt).toBeGreaterThan(file.expiresAt);
    let current = () => false;
    await runTaskDesk(settings, {
      stopped: () => false,
      async read(screen, active) {
        if (screen.keys.w) current = active;
        return 'q';
      },
    });
    expect(current()).toBe(true);
    try {
      setSystemTime(new Date(file.expiresAt));
      expect(current()).toBe(false);
    } finally {
      setSystemTime();
    }
  }));

test('a Library selection belongs to one export and still needs an exact owner decision', () =>
  review(7, async (f) => {
    const owner = f.owner();
    const settings = { ...f.connection, ...f.selection() };
    f.rows[0]!.subject = null;
    const task = await owner.start({ kind: 'shelf', memoId: f.memo.memoId });
    await owner.step(task.version);
    const view = await owner.status();
    const { file } = await taskSnapshot(settings, owner, view.version);
    const title = f.rows[1]!.subject!.label;
    f.rows[1]!.subject!.label = f.memo.memoId;
    await expect(taskSnapshot(settings, owner, view.version)).rejects.toThrow();
    f.rows[1]!.subject!.label = title;
    const serialize = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
    const bytes = serialize(file);
    for (const privateValue of [settings.assistantId, f.memo.memoId, f.memo.versionId, f.connection.token])
      expect(JSON.stringify(file)).not.toContain(privateValue);
    expect(() => parseTaskReview(bytes, crypto.randomUUID())).toThrow();
    expect(() => parseTaskReview(serialize({ ...file, approved: true }), file.accountId)).toThrow();
    expect(() => parseTaskReview(serialize({ ...file, expiresAt: Date.now() }), file.accountId)).toThrow();
    await expect(taskSelectionCode(file, [1])).rejects.toThrow();
    const previous = await taskSelectionCode(file, [2]);
    const changed = structuredClone(file);
    const row = changed.page!.items[1]!;
    if (row.kind !== 'shelf') throw Error();
    row.title = 'Other book';
    await expect(readTaskSelection(file, await taskSelectionCode(changed, [2]))).rejects.toThrow();

    let path = '';
    let prompts = 0;
    const returned = await webReview(settings, owner, view, [], async (screen) => {
      if (screen.confirm === 'export') return 'export';
      if (screen.code) {
        path = String(screen.lines[1]);
        expect(statSync(path).mode & 0o777).toBe(0o600);
        if (!prompts++) return previous;
        const current = parseTaskReview(readFileSync(path), settings.accountId);
        return taskSelectionCode(current, [2, 6]);
      }
      expect(existsSync(path)).toBe(false);
      expect((await owner.status()).pages).toBe(0);
      if (screen.confirm === 'save') {
        expect(screen.lines.join(' ')).toContain(f.rows[5]!.subjectId);
        return 'save';
      }
      expect(screen.keys.m).toBeUndefined();
      return 'enter';
    });
    expect(prompts).toBe(2);
    expect(returned).toBe(1);
    expect((await owner.outcomes(1)).outcomes.map((row) => row.outcome)).toEqual([
      'unavailable',
      'selected',
      'passed',
      'passed',
      'passed',
      'selected',
    ]);
    const saved = await taskSnapshot(settings, owner, (await owner.status()).version, 1);
    await expect(taskSelectionCode(saved.file, [2])).rejects.toThrow();
    expect(f.writes).toHaveLength(0);
  }));

test('a Web copy expiring at commit leaves the approved page and the unfinished preview intact', () =>
  review(7, async (f) => {
    f.connection.token = token(f.connection.accountId, Math.ceil(Date.now() / 1000) + 3600);
    const owner = f.owner();
    const initial = await owner.start({ kind: 'shelf' });
    const first = await owner.step(initial.version);
    const saved = await owner.review(first.version, () => ({ selected: [2] }));
    await owner.step(saved.version);
    const view = await owner.status();
    const { store } = f.selection();
    const before = store.load();
    const approved = store.page(1);
    let deadline = 0;
    let checked = false;
    const delayed = atCommit(store, () => {
      checked = true;
      return deadline;
    });
    const settings = { ...f.connection, ...f.selection(), store: delayed };
    await expect(
      webReview(settings, owner, view, [], async (screen) => {
        if (screen.confirm === 'export') return 'export';
        if (screen.code) {
          const file = parseTaskReview(readFileSync(String(screen.lines[1])), settings.accountId);
          deadline = file.expiresAt;
          return taskSelectionCode(file, [1]);
        }
        return screen.confirm === 'save' ? 'save' : 'enter';
      }),
    ).rejects.toThrow();
    expect(checked).toBe(true);
    f.reopen();
    const reopened = f.selection().store;
    expect(reopened.load()).toEqual(before);
    expect(reopened.page(1)).toEqual(approved);
    expect(() => reopened.page(2)).toThrow();
    expect(await f.owner().review(view.version, () => ({ selected: [1] }))).toMatchObject({ pages: 2, processed: 7 });
  }));

test('a renamed Subject or a changed assignment invalidates a returning Web selection before approval', () =>
  review(2, async (f) => {
    const owner = f.owner();
    const settings = { ...f.connection, ...f.selection() };
    await owner.start({ kind: 'shelf' });
    await owner.step(1);
    for (const change of ['title', 'assignment']) {
      const view = await owner.status();
      let approvals = 0;
      let returned = false;
      await expect(
        webReview(settings, owner, view, [], async (screen) => {
          if (screen.confirm === 'export') return 'export';
          if (!screen.code) {
            approvals++;
            return 'escape';
          }
          const file = parseTaskReview(readFileSync(String(screen.lines[1])), settings.accountId);
          const code = await taskSelectionCode(file, [2]);
          if (change === 'title') f.rows[1]!.subject!.label = 'Changed while reviewing';
          else owner.control(view.version, 'takeover');
          returned = true;
          return code;
        }),
      ).rejects.toThrow();
      expect(returned).toBe(true);
      expect(approvals).toBe(0);
    }
    expect(await owner.status()).toMatchObject({ state: 'paused', pages: 0 });
  }));
