import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { expect, test } from 'bun:test';
import { rezicsAgent, type PersonalAgentSession } from '../src/agent/index.ts';
import { json } from './recording-client.ts';

const id = () => Bun.randomUUIDv7();
const origin = 'https://kernel.test';
const accountId = id();
const threadId = id();
const boardId = id();
const topics = ['community'] as const;
const opening = {
  id: id(),
  threadId,
  boardId,
  revisionId: id(),
  parentId: null,
  authorId: id(),
  visibility: 'published',
  availability: 'available',
  securityRevision: '1',
  body: fromPlainText('Opening'),
};
const reply = {
  ...opening,
  id: id(),
  parentId: opening.id,
  revisionId: id(),
  visibility: 'protected',
  body: {
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'preview' },
          content: [
            { type: 'text', text: 'Early chapters' },
            { type: 'text', text: 'secret ending', marks: [{ type: 'spoiler' }] },
          ],
        },
      ],
    },
  },
  translation: { body: 'secret translation' },
};
const viewer = { kind: 'account', id: accountId };
const page = {
  viewer,
  target: { threadId, boardId, boardSecurityRevision: '3' },
  thread: {
    id: threadId,
    placeId: PAGE_GLOBAL_CONTEXT,
    boardId,
    title: 'Reading Circle',
    kind: 'discussion',
    authorId: opening.authorId,
    firstPost: opening,
    visibility: 'published',
    availability: 'available',
    securityRevision: '2',
  },
  replies: { items: [reply], next: null },
  currentness: { source: 'current', place: 'current' },
  query: { limit: 20, cursor: null },
};
const live = () => [{ cursor: null }, page];
const address = { threadId, postId: reply.id };
const target = { postId: reply.id, revisionId: reply.revisionId };
const none = { state: 'none' };
const restart = { state: 'restart' };
const tracked = {
  state: 'marked',
  version: id(),
  mark: { postId: opening.id, edge: 'through' },
  next: { state: 'unread', postId: reply.id },
};

function connection(...replies: unknown[]) {
  const sent: Request[] = [];
  const scopes = ['agent_community:read', 'agent_community:write'];
  const personalSession: PersonalAgentSession = {
    origin,
    accountId,
    clientId: PERSONAL_AGENT_CLIENT_ID,
    sessionId: id(),
    expiresAt: Date.now() + 60_000,
    scopes,
    allows: (operation) => personalAgentAllows(scopes, operation),
    isActive: () => true,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      const reply = replies.shift();
      return reply instanceof Response ? reply : json(200, reply);
    }) as typeof fetch,
  };
  const settings = { personalSession, topics, access: 'draft' as const };
  const reader = rezicsAgent(settings);
  function approve(tool: string, exact: Record<string, unknown>, allowDiscard = false) {
    const { expiresAt, sessionId } = personalSession;
    return rezicsAgent({
      ...settings,
      allowDiscard,
      host: { policy: { origin, accountId, sessionId, expiresAt, rules: [{ tool, exact }] } },
    });
  }
  const query = (index: number) => Object.fromEntries(new URL(sent[index]!.url).searchParams);
  return { reader, approve, sent, query };
}

test('an empty private range continues independently of a sparse unread destination or unavailable follow', async () => {
  const heading = { threadId, title: 'Thread', kind: 'discussion' };
  const hidden = id();
  const targetId = id();
  const destination = { resourceKind: 'subject', resourceId: id(), title: 'Current name' };
  const { reader, sent, query } = connection(
    { items: [], next: 'account-range' },
    { items: [{ ...heading, position: restart }], next: null },
    { items: [{ ...heading, frontier: { ...tracked, next: { state: 'more', cursor: 'posts' } } }], next: 'list' },
    {
      entries: [
        { id: hidden, audience: 'private', target: null },
        { id: targetId, audience: 'private', target: destination },
      ],
      next: 'next',
    },
    { entries: [{ id: hidden, audience: 'public', target: null }], next: null },
  );
  const shelf = 'discussion_shelf';
  await expect(rezicsAgent({ origin, topics }).call(shelf, { kind: 'saved' })).rejects.toThrow('disabled');
  expect(await reader.call(shelf, { kind: 'saved' })).toMatchObject({ items: [], nextCursor: 'account-range' });
  expect(await reader.call(shelf, { kind: 'saved', cursor: 'account-range' })).toMatchObject({
    items: [{ ...heading, destination: restart }],
  });
  expect(query(1)).toEqual({ cursor: 'account-range' });
  expect(await reader.call(shelf, { kind: 'tracked' })).toEqual({
    kind: 'tracked',
    items: [{ ...heading, destination: { state: 'more', cursor: 'posts' } }],
    nextCursor: 'list',
  });
  expect(await reader.call('follow_records', { audience: 'private' })).toEqual({
    items: [{ audience: 'private', destination: null }, { audience: 'private', targetId, destination }],
    nextCursor: 'next',
  });
  await expect(reader.call('follow_records', { audience: 'private', cursor: 'next' })).rejects.toThrow('scoped');
  expect(query(4)).toEqual({ audience: 'private', cursor: 'next' });
  expect(sent.every((request) => request.method === 'GET')).toBe(true);
});

test('catch-up locates the first unread reply once, conceals unavailable rows and never advances a mark', async () => {
  const { reader, sent, query } = connection(
    tracked,
    { cursor: 'predecessor' },
    {
      posts: [
        reply,
        { ...reply, id: id(), availability: 'withheld', removed: true, body: null },
        { ...reply, id: id(), visibility: 'draft', body: fromPlainText('secret draft') },
      ],
      next: 'page-two',
    },
    { posts: [], next: 'page-three' },
    { cursor: null },
    { posts: [opening], next: null },
    { ...tracked, next: { state: 'more', cursor: 'sparse' } },
    { posts: [], next: null },
  );
  const read = 'discussion_catch_up';
  await expect(reader.call(read, { threadId, start: 'tail', cursor: 'other' })).rejects.toThrow();
  const result = await reader.call(read, { threadId, start: 'unread' });
  expect(result).toEqual({
    threadId,
    state: 'page',
    items: [{ ...target, visibility: 'protected', text: 'Early chapters', kind: 'reply', nextOffset: null }],
    nextCursor: 'page-two',
  });
  expect(new URL(sent[1]!.url).pathname).toBe('/v1/threads/' + threadId + '/posts/' + reply.id + '/location');
  expect(query(2)).toEqual({ cursor: 'predecessor', limit: '20' });
  expect(await reader.call(read, { threadId, cursor: 'page-two' })).toMatchObject({ items: [], nextCursor: 'page-three' });
  expect(query(3).cursor).toBe('page-two');
  expect(await reader.call(read, { threadId, start: 'tail' })).toMatchObject({ items: [], nextCursor: null });
  expect(new URL(sent[4]!.url).pathname).toEndWith('/reply-tail');
  await reader.call(read, { threadId, start: 'unread' });
  expect(query(7).cursor).toBe('sparse');
  expect(sent.every((request) => request.method === 'GET')).toBe(true);
});

test('a saved Post lost between seek and disclosure cannot be replaced by the next visible reply', async () => {
  const position = { state: 'saved', postId: reply.id };
  const { reader, sent } = connection(
    position,
    position,
    { cursor: 'seek' },
    { posts: [{ ...reply, id: id() }], next: null },
    restart,
    none,
    { ...tracked, next: { state: 'caught_up' } },
  );
  expect(await reader.call('discussion_resume', { threadId, kind: 'saved' })).toMatchObject({ position });
  const read = (start: string) => reader.call('discussion_catch_up', { threadId, start });
  await expect(read('saved')).rejects.toThrow('unavailable');
  expect(await read('saved')).toEqual({ threadId, state: 'restart' });
  expect(await read('unread')).toEqual({ threadId, state: 'none' });
  expect(await read('unread')).toEqual({ threadId, state: 'caught_up' });
  expect(sent).toHaveLength(7);
});

test('historical text stays on the selected revision and viewer even when the current reply differs', async () => {
  const old = { ...reply, revisionId: id(), body: fromPlainText('x'.repeat(639) + '📖') };
  const current = { post: reply };
  const context = {
    viewer,
    conversation: { id: threadId, boardId, placeId: PAGE_GLOBAL_CONTEXT },
    place: { kind: 'global', id: PAGE_GLOBAL_CONTEXT },
    head: { state: 'current', ...target },
    currentness: { source: 'current', head: 'current', place: 'current', conversation: 'current' },
  };
  const history = { revisions: [old], next: 'later-revisions', page: context };
  const { reader } = connection(
    current,
    history,
    { post: old },
    current,
    { ...history, page: { ...context, viewer: { kind: 'account', id: id() } } },
    current,
    { ...history, page: { ...context, currentness: { ...context.currentness, place: 'unavailable' } } },
    current,
    { ...history, page: { ...context, head: { ...context.head, revisionId: id() } } },
  );
  const result = await reader.call('discussion_history', address);
  expect(result).toMatchObject({
    head: { revisionId: reply.revisionId, text: 'Early chapters' },
    items: [{ revisionId: old.revisionId, nextOffset: 639 }],
    nextCursor: 'later-revisions',
  });
  expect(JSON.stringify(result)).not.toContain('secret');
  expect(await reader.call('discussion_revision', { ...address, revisionId: old.revisionId, offset: 639 })).toMatchObject({
    text: '📖',
    nextOffset: null,
  });
  await expect(reader.call('discussion_history', address)).rejects.toThrow('scoped');
  await expect(reader.call('discussion_history', address)).rejects.toThrow('scoped');
  await expect(reader.call('discussion_history', address)).rejects.toThrow('changed');
});

type Preview = { tool: string; review: Record<string, unknown> };
const acknowledged = () => new Response(null, { status: 204 });

test('an approved boundary uses the reviewed version and a repeat reconciles without another PUT', async () => {
  const change = { kind: 'tracked', edge: 'from', ...target };
  const mark = { edge: 'from', postId: reply.id };
  const after = { ...tracked, version: id(), mark };
  const { reader, sent, approve } = connection(
    ...live(),
    tracked,
    ...live(),
    { ...tracked, next: { state: 'caught_up' } },
    acknowledged(),
    after,
    ...live(),
    after,
  );
  const preview = (await reader.call('discussion_mark_preview', { threadId, change })) as Preview;
  expect(JSON.stringify(preview)).not.toContain('secret');
  const exact = { review: preview.review, confirmed: true, key: id() };
  await expect(reader.call('discussion_mark', exact)).rejects.toThrow('disabled');
  const agent = approve('discussion_mark', exact);
  await expect(agent.call('discussion_mark', { ...exact, key: id() })).rejects.toThrow('approval');
  expect(sent).toHaveLength(3);
  expect(await agent.call('discussion_mark', exact)).toMatchObject({ verification: 'current' });
  expect(await agent.call('discussion_mark', exact)).toMatchObject({ state: 'already_current' });
  const writes = sent.filter(({ method }) => method === 'PUT');
  expect(writes).toHaveLength(1);
  expect(new URL(writes[0]!.url).pathname).toEndWith('/read-frontier');
  expect(await writes[0]!.json()).toEqual({ mark, expectedVersion: tracked.version });
  expect(writes[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(exact.key));
});

test('moving the saved slot, editing the selected reply or changing board authority invalidates a review', async () => {
  const change = { kind: 'saved', ...target };
  const { reader, approve, sent } = connection(
    ...live(),
    none,
    ...live(),
    { state: 'saved', postId: id() },
    { cursor: null },
    { ...page, replies: { items: [{ ...reply, revisionId: id() }], next: null } },
    { cursor: null },
    { ...page, target: { ...page.target, boardSecurityRevision: '4' } },
    ...live(),
    none,
    acknowledged(),
    { state: 'saved', postId: id() },
  );
  const { review } = (await reader.call('discussion_mark_preview', { threadId, change })) as Preview;
  const input = { review, key: id(), confirmed: true };
  const save = () => approve('discussion_mark', input).call('discussion_mark', input);
  await expect(save()).rejects.toThrow('moved');
  await expect(save()).rejects.toThrow('changed');
  await expect(save()).rejects.toThrow('changed');
  expect(await save()).toMatchObject({ verification: 'changed', receipt: { acknowledged: true } });
  const writes = sent.filter(({ method }) => method === 'PUT');
  expect(writes).toHaveLength(1);
  expect(new URL(writes[0]!.url).pathname).toEndWith('/reading-position');
  expect(await writes[0]!.json()).toEqual({ postId: reply.id });
});

test('clearing a lost marker requires discard permission and failed verification preserves the acknowledgement', async () => {
  const lost = { state: 'restart', version: id() };
  const { reader, approve, sent } = connection(page, lost, page, lost, acknowledged(), json(404, {}));
  const change = { kind: 'tracked', clear: true };
  const { tool, review } = (await reader.call('discussion_mark_preview', { threadId, change })) as Preview;
  const input = { review, key: id(), confirmed: true };
  await expect(approve(tool, input).call(tool, input)).rejects.toThrow('disabled');
  expect(await approve(tool, input, true).call(tool, input)).toMatchObject({
    verification: 'unavailable',
    recovery: { effect_status: 'applied', next: 'read_state' },
  });
  expect(await sent[4]!.json()).toEqual({ expectedVersion: lost.version, mark: null });
});
