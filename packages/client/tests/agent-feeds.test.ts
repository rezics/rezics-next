import { expect, test } from 'bun:test';
import { json } from './recording-client.ts';
import { rezicsAgent, type RezicsAgentOptions } from '@rezics/client/agent';

function host(replies: Response[], credentials: Pick<RezicsAgentOptions, 'accountId' | 'token'> = {}) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    ...credentials,
    origin: 'https://kernel.test',
    topics: ['feeds'],
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      return replies.shift()!;
    }) as typeof fetch,
  });
  return { agent, sent };
}

const asOf = '2026-11-04T00:00:00Z';

test('public Home refuses private scope and incomplete account configuration before exposing records', async () => {
  const input = { stream: 'home', limit: 1 };
  const collection = crypto.randomUUID();
  const page = {
    asOf,
    sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
    feedItems: [
      {
        id: 'discovery:commerce:' + collection,
        source: 'discovery',
        key: { kind: 'collection', owner: 'commerce', id: collection, route: 0 },
        summary: { id: collection, title: 'Maps', description: '🗺'.repeat(5000), card: { preview: 'large' } },
        destination: { kind: 'collection', id: collection, title: 'Maps' },
        occurredAt: null,
      },
    ],
    next: null,
  };
  const { agent, sent } = host([
    Response.json(page),
    Response.json({ ...page, sources: { ...page.sources, following: 'ready' } }),
  ]);
  await expect(agent.call('feed_read', { stream: 'following' })).rejects.toThrow('Invalid arguments');
  await expect(agent.call('feed_read', { ...input, accountId: collection })).rejects.toThrow('Invalid arguments');
  await expect(agent.call('feed_read', { ...input, limit: 21 })).rejects.toThrow('Invalid arguments');
  expect(sent).toHaveLength(0);
  const result = await agent.call('feed_read', input);
  expect(result).toMatchObject({ items: [{ title: 'Maps', excerpt: '🗺'.repeat(320) + '…' }] });
  expect(JSON.stringify(result)).not.toContain('large');
  expect(sent[0]!.headers.has('authorization')).toBe(false);
  await expect(agent.call('feed_read', input)).rejects.toThrow('scope');
  const partial = host([], { token: 'test-only' });
  await expect(partial.agent.call('feed_read', input)).rejects.toThrow('disabled');
  expect(partial.sent).toHaveLength(0);
});

test('signed-in Home keeps partial source states and strips reading sessions and private votes', async () => {
  const id = crypto.randomUUID();
  const sources = { discovery: 'preparing', following: 'unavailable', continue: 'ready' };
  const row = {
    id: 'continue:' + id,
    source: 'continue',
    key: { owner: 'semantic', kind: 'schema:Book', id, route: 0 },
    summary: { id, label: { language: 'ja', value: '夜行列車' }, subjectReactions: { viewer: { kind: 'like' } } },
    destination: { kind: 'subject', id, title: '夜行列車' },
    occurredAt: asOf,
    continue: { activeProgressSession: { id: crypto.randomUUID() } },
  };
  const { agent } = host(
    [Response.json({ asOf, sources, feedItems: [row], viewerPersonalActions: { state: 'unavailable' }, next: null })],
    { accountId: crypto.randomUUID(), token: 'test-only' },
  );
  expect(await agent.call('feed_read', { stream: 'home' })).toEqual({
    asOf,
    stream: 'home',
    sources,
    next: null,
    items: [
      {
        id: row.id,
        kind: 'schema:Book',
        source: 'continue',
        title: '夜行列車',
        language: 'ja',
        occurredAt: asOf,
        destination: { kind: 'subject', id },
      },
    ],
  });
});

test('private Following advances a sparse page once and preserves the exact reply without parent spoilers', async () => {
  const threadId = crypto.randomUUID();
  const postId = crypto.randomUUID();
  const destination = { kind: 'post', id: postId, threadId, postId };
  const cursor = 'signed.payload/+?=%2F.signature';
  const sources = { discovery: 'not_requested', following: 'ready', continue: 'not_requested' };
  const reply = {
    id: 'activity-1',
    source: 'following',
    key: { owner: 'content', kind: 'post', id: postId, route: 12 },
    occurredAt: asOf,
    summary: {
      id: postId,
      threadId,
      createdAt: asOf,
      title: 'Night Train',
      excerpt: 'Where was the first edition printed?',
      viewerReaction: 'upvote',
      parentContext: { kind: 'reply', parent: { state: 'available', spoiler: true, excerpt: 'Ending' } },
    },
    destination: { ...destination, title: 'Night Train' },
  };
  const { agent, sent } = host(
    [
      Response.json({ asOf, sources, feedItems: [], next: cursor }),
      Response.json({ asOf, sources, feedItems: [reply], next: null }),
      json(409, {
        type: 'https://rezics.com/problems/stale_cursor',
        title: 'Stale Cursor',
        status: 409,
        code: 'stale_cursor',
        retryable: false,
        effect_status: 'not_applicable',
        request_id: crypto.randomUUID(),
      }),
    ],
    { accountId: crypto.randomUUID(), token: 'test-only' },
  );
  const query = {
    stream: 'following',
    kind: 'post',
    realmId: crypto.randomUUID(),
    ratingQuestionId: crypto.randomUUID(),
    limit: 6,
  };
  const input = { ...query, language: 'zh-Hant' };
  expect(agent.permissions).toContainEqual({ name: 'feed_read', access: 'private' });
  expect(await agent.call('feed_read', input)).toEqual({ stream: 'following', asOf, sources, items: [], next: cursor });
  expect(sent).toHaveLength(1);
  expect(await agent.call('feed_read', { ...input, cursor })).toEqual({
    stream: 'following',
    asOf,
    sources,
    items: [
      {
        id: reply.id,
        source: 'following',
        kind: 'post',
        occurredAt: asOf,
        title: reply.summary.title,
        excerpt: reply.summary.excerpt,
        destination,
      },
    ],
    next: null,
  });
  expect(sent).toHaveLength(2);
  for (const [index, request] of sent.entries()) {
    const url = new URL(request.url);
    expect(request.method).toBe('GET');
    expect(url.pathname).toBe('/v1/feedItems');
    expect(Object.fromEntries(url.searchParams)).toEqual({ ...query, limit: '6', ...(index ? { cursor } : {}) });
    expect(request.headers.get('accept-language')).toBe('zh-Hant');
    expect(request.headers.get('authorization')).toBe('Bearer test-only');
  }
  await expect(agent.call('feed_read', { ...input, cursor })).rejects.toThrow('Restart');
  expect(sent).toHaveLength(3);
});
