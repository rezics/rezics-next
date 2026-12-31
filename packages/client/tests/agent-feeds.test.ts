import { expect, test } from 'bun:test';
import { json } from './recording-client.ts';
import { defaultSidebar } from '@rezics/client';
import { AgentError, rezicsAgent, type RezicsAgentOptions } from '@rezics/client/agent';
import { agentAccount, agentToken } from './agent-token.ts';

function host(replies: Response[], credentials: Pick<RezicsAgentOptions, 'accountId' | 'token' | 'access'> = {}) {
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

const account = agentAccount();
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

test('guest Home can reopen a ready first page and respects current disclosure on return', async () => {
  const replay = 'guest.opening/+?=%2F';
  const sources = { discovery: 'ready', following: 'not_requested', continue: 'not_requested' };
  const page = { asOf, sources, feedItems: [], next: null };
  const first = { ...page, replay, next: 'more' };
  const { agent, sent } = host([
    Response.json(first),
    Response.json(page),
    Response.json(first),
    Response.json({ ...first, sources: { ...sources, discovery: 'preparing' } }),
  ]);
  const query = { stream: 'home', kind: 'schema:Book', language: 'en' };
  const opened = await agent.call('feed_read', query);
  expect(opened).toMatchObject({ replay, next: 'more' });
  const returnToPage = { ...query, cursor: replay };
  expect(await agent.call('feed_read', returnToPage)).toEqual({ stream: 'home', sources, items: [], next: null, asOf });
  const url = new URL(sent[1]!.url);
  expect(url.searchParams.get('cursor')).toBe(replay);
  expect(url.searchParams.get('kind')).toBe(query.kind);
  expect(sent[1]!.headers.get('accept-language')).toBe('en');
  expect(sent[1]!.headers.has('authorization')).toBe(false);
  await expect(agent.call('feed_read', returnToPage)).rejects.toThrow('scope');
  await expect(agent.call('feed_read', query)).rejects.toThrow('scope');
});

test('an image-only Subject introduction keeps its exact origin without substituting a catalogue description', async () => {
  const id = crypto.randomUUID();
  const revision = { postId: crypto.randomUUID(), revisionId: crypto.randomUUID() };
  const kind = 'schema:Organization';
  const row = {
    id: 'discovery:semantic:' + id,
    source: 'discovery',
    key: { owner: 'semantic', kind, id, route: 0 },
    destination: { kind: 'subject', id, title: null },
    occurredAt: null,
    summary: {
      id,
      type: kind,
      label: null,
      creativeWork: false,
      description: { value: 'Short description', language: 'en' },
      about: { language: 'ja', revision, photos: [{ alt: 'A stitched map' }] },
    },
  };
  const { agent } = host([
    Response.json({
      asOf,
      feedItems: [row],
      next: null,
      sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
    }),
  ]);
  const page = await agent.call('feed_read', { stream: 'home' });
  expect(page).toMatchObject({
    items: [
      { destination: { kind: 'subject', id }, title: null, post: { ...revision, language: 'ja' }, imageCount: 1 },
    ],
  });
  expect(JSON.stringify(page)).not.toContain('Short description');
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
    account,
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
  const requestId = crypto.randomUUID();
  const sources = { discovery: 'not_requested', following: 'ready', continue: 'not_requested' };
  const reply = {
    id: 'activity-1',
    source: 'following',
    key: { owner: 'content', kind: 'post', id: postId, route: 12 },
    occurredAt: asOf,
    summary: {
      id: postId,
      threadId,
      createdAt: '2026-01-01T00:00:00.000Z',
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
        request_id: requestId,
        detail: cursor,
      }),
    ],
    account,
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
        createdAt: reply.summary.createdAt,
        title: reply.summary.title,
        excerpt: reply.summary.excerpt,
        destination,
      },
    ],
    next: null,
  });
  expect(sent).toHaveLength(2);
  try {
    await agent.call('feed_read', { ...input, cursor });
    throw new Error('Expected a stale cursor refusal');
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
    const serialized = JSON.stringify(error);
    expect(serialized).not.toContain(cursor);
    expect(JSON.parse(serialized)).toEqual({
      code: 'stale_cursor',
      status: 409,
      effect_status: 'not_applicable',
      retryable: false,
      request_id: requestId,
      next: 'restart_selection',
      message: expect.stringContaining('first page'),
    });
  }
  expect(sent).toHaveLength(3);
  for (const [index, request] of sent.entries()) {
    const url = new URL(request.url);
    expect(request.method).toBe('GET');
    expect(url.pathname).toBe('/v1/feedItems');
    expect(Object.fromEntries(url.searchParams)).toEqual({ ...query, limit: '6', ...(index ? { cursor } : {}) });
    expect(request.headers.get('accept-language')).toBe('zh-Hant');
    expect(request.headers.get('authorization')).toBe('Bearer ' + account.token);
  }
});

test('a private Following cursor stays with its reader through renewal, review and delivery', async () => {
  const { accountId } = account;
  const other = agentAccount().token;
  const renewed = agentToken(accountId, undefined, 'renewed');
  let active: string | AgentError = account.token;
  let approvals = 0;
  let credentials = 0;
  const sent: (string | null)[] = [];
  const input = { stream: 'following' };
  const cursor = 'private-position';
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['feeds'],
    accountId,
    token: async () => {
      credentials++;
      if (active instanceof AgentError) throw active;
      return active;
    },
    host: {
      authorize: () => {
        approvals++;
        return true;
      },
    },
    fetch: (async (input, init) => {
      sent.push(new Request(input, init).headers.get('authorization'));
      if (sent.length === 3) active = other;
      return Response.json({
        asOf,
        sources: { discovery: 'not_requested', following: 'ready', continue: 'not_requested' },
        feedItems: [],
        next: cursor,
      });
    }) as typeof fetch,
  });
  expect(await agent.call('rezics_capabilities', { tool: 'feed_read' })).toMatchObject({ access: 'private' });
  expect(credentials).toBe(0);
  expect(await agent.call('feed_read', input)).toMatchObject({ next: cursor });
  const resume = () => agent.call('feed_read', { ...input, cursor });
  active = renewed;
  expect(await resume()).toMatchObject({ next: cursor });
  active = other;
  await expect(resume()).rejects.toThrow('matching access token');
  active = new AgentError('private provider path ' + other);
  const refusal = await resume().catch((error) => error);
  expect(refusal).toBeInstanceOf(AgentError);
  expect(JSON.stringify(refusal)).not.toContain(other);
  expect(JSON.stringify(refusal)).not.toContain('private');
  expect(approvals).toBe(2);
  active = renewed;
  await expect(resume()).rejects.toThrow('Reconcile');
  expect(sent).toEqual([account.token, renewed, renewed].map((token) => 'Bearer ' + token));
});

test('Explore carries only explicit literal focus and keeps the opening replay separate from next', async () => {
  const selection = { stream: 'home', mix: 'explore', limit: 2, focus: 'urban design,建築' };
  const page = {
    asOf,
    sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
    feedItems: [],
    next: 'next',
  };
  const { agent, sent } = host([Response.json({ ...page, replay: 'first' }), Response.json(page)], account);
  await expect(host([]).agent.call('feed_read', selection)).rejects.toThrow('Invalid arguments');
  await expect(agent.call('feed_read', { ...selection, stream: 'following' })).rejects.toThrow('Home');
  await expect(agent.call('feed_read', { stream: 'home', focus: 'travel' })).rejects.toThrow('explore');
  for (const focus of ['maps, maps', 'books,books', '日本語'.repeat(17), '', 'maps;books']) {
    await expect(agent.call('feed_read', { ...selection, focus })).rejects.toThrow();
  }
  expect(sent).toHaveLength(0);
  expect(await agent.call('feed_read', selection)).toMatchObject({ replay: 'first', next: 'next' });
  expect(await agent.call('feed_read', { ...selection, cursor: 'first' })).toMatchObject({ next: 'next' });
  expect(Object.fromEntries(new URL(sent[1]!.url).searchParams)).toEqual({ ...selection, limit: '2', cursor: 'first' });
});

function preferences(sidebar: unknown, version = 5, editable = true) {
  return Response.json({
    version,
    sidebar,
    spoilerLevel: 1,
    suitability: 'blur',
    viewerState: 'current',
    notifications: { private: 'private-notifications' },
    editor: { private: 'editor-data' },
    allowedActions: {
      read: { allowed: true },
      update: editable ? { allowed: true } : { allowed: false, reason: 'not_authorized' },
    },
    reading: {
      supported: { spoilerLevels: [0, 1, 2], suitability: ['blur', 'show'] },
      effective: { spoilerLevel: 1, suitability: 'blur' },
      defaults: { spoilerLevel: 0, suitability: 'blur' },
    },
  });
}

test('a local preview explains hard filters and carries rolling caps without a Kernel or account', async () => {
  const agent = rezicsAgent({ topics: ['feeds'] });
  const rule = { more: ['architecture'], exclude: ['spoiler'], caps: [{ phrase: 'travel', percent: 50 }] };
  const rows = [
    { id: 'a', title: 'Travel architecture' },
    { id: 'b', title: 'Local reviews' },
    { id: 'c', title: 'Travel spoiler' },
    { id: 'd', title: 'More travel' },
  ];
  const preview = { rule, rows };
  expect(await agent.call('feed_tuning_preview', preview)).toMatchObject({
    order: ['b', 'a'],
    omitted: ['c', 'd'],
    filtered: 1,
    limited: 1,
    proposedFocus: 'architecture',
    tail: [0, 1],
  });
  const next = { rule, rows: [rows[0]], previous: [0, 1] };
  expect(
    await agent.call('feed_tuning_preview', {
      rule: { homeOnly: ['architecture'] },
      reserved: ['Inez'],
      rows: [
        { id: 'one', title: 'Architecture', bylines: ['Inez Martin'] },
        { id: 'two', title: 'Architecture' },
      ],
    }),
  ).toMatchObject({ order: ['two'], filtered: 1, proposedFocus: 'architecture' });
  expect(await agent.call('feed_tuning_preview', next)).toMatchObject({ order: [], limited: 1 });
  await expect(agent.call('feed_tuning_preview', { ...next, previous: [2] })).rejects.toThrow('tail');
  await expect(agent.call('feed_tuning_preview', { rule, rows: [rows[0], rows[0]] })).rejects.toThrow('distinct');
  await expect(agent.call('feed_configuration_read', {})).rejects.toThrow('disabled');
});

test('a private tuning patch preserves advanced controls, pins and other records through confirmed write and retry', async () => {
  const rule = {
    id: 'home',
    more: [],
    less: ['anime'],
    keep: [],
    variety: true,
    learning: 'private',
    caps: [{ phrase: 'travel', percent: 25 }],
  };
  const bookId = crypto.randomUUID();
  const current = {
    ...defaultSidebar,
    favorites: ['link:Map:/map'],
    feedTuning: [{ ...rule, pause: { phrases: ['video'], until: 1800000000000 } }],
    searchFeeds: [{ id: bookId, title: 'Books', pinned: true, query: 'language=en&type=schema%3ABook' }],
    bookShelfPins: [bookId],
  };
  const changes = { feedTuning: [{ id: 'home', more: ['architecture'], pause: null }] };
  const expected = { ...current, feedTuning: [{ ...rule, more: ['architecture'] }] };
  const write = { changes, key: crypto.randomUUID(), expectedVersion: 5 };
  const { agent, sent } = host(
    [
      preferences(current),
      preferences(current),
      preferences(current),
      preferences(expected, 6),
      preferences(expected, 6),
      preferences(expected, 6),
    ],
    { ...account, access: 'draft' },
  );
  const view = await agent.call('feed_configuration_read', {});
  expect(view).toMatchObject({ editable: true, version: 5, configuration: { searchFeeds: current.searchFeeds } });
  expect(JSON.stringify(view)).not.toMatch(/private-notifications|editor-data|link:Map/);
  expect(await agent.call('rezics_capabilities', { tool: 'feed_configuration_preview' })).toMatchObject({
    operations: ['account.read_preferences'],
  });
  expect(await agent.call('rezics_capabilities', { tool: 'feed_configuration_save' })).toMatchObject({
    operations: ['account.read_preferences', 'account.set_preferences'],
    annotations: { destructiveHint: true },
  });
  expect(await agent.call('feed_configuration_preview', { expectedVersion: 5, changes })).toMatchObject({
    changed: ['feedTuning'],
    proposed: { feedTuning: expected.feedTuning },
  });
  expect(await agent.call('feed_configuration_save', write)).toEqual({
    status: 'confirmed',
    version: 6,
    changed: ['feedTuning'],
  });
  expect(await agent.call('feed_configuration_save', write)).toEqual({ status: 'already_current', version: 6 });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'GET', 'GET', 'PATCH', 'GET', 'GET']);
  const patch = sent[3]!;
  expect(new URL(patch.url).pathname).toBe('/v1/accounts/' + account.accountId + '/preferences');
  expect(patch.headers.get('idempotency-key')).toBe(JSON.stringify(write.key));
  expect(await patch.json()).toEqual({ expectedVersion: 5, sidebar: expected });
});

test('a Search edit retires shelf membership on a changed predicate unless explicitly retained', async () => {
  const book = { id: crypto.randomUUID(), title: 'Books', pinned: true, query: 'language=en&type=schema%3ABook' };
  const shelf = { ...defaultSidebar, searchFeeds: [book], bookShelfPins: [book.id] };
  const { agent } = host([preferences(shelf), preferences(shelf), preferences(shelf)], account);
  const update = { ...book, query: 'language=en&sort=rating&type=schema%3ABook' };
  const preview = (changes: unknown) => agent.call('feed_configuration_preview', { expectedVersion: 5, changes });
  expect(await preview({ searchFeeds: [{ ...book, title: 'New label' }] })).toMatchObject({ changed: ['searchFeeds'] });
  expect(await preview({ searchFeeds: [update] })).toMatchObject({ proposed: { bookShelfPins: [] } });
  expect(await preview({ searchFeeds: [update], bookShelfPins: [book.id] })).toMatchObject({
    changed: ['searchFeeds'],
  });
});

test('explicit pin placement coalesces native groups and rejects updates without the current grant or version', async () => {
  const edit = {
    expectedVersion: 5,
    changes: {
      feeds: [{ id: 'subjects', title: 'My subjects', sources: ['subjects'], events: ['discussions'], pinned: true }],
      sections: [{ id: 'subjects', collapsed: true }],
      sectionOrder: ['subjects', 'zones'],
    },
  };
  const write = { ...edit, key: crypto.randomUUID() };
  const readonly = host([preferences(null)], account);
  const proposed = await readonly.agent.call('feed_configuration_preview', edit);
  expect(proposed).toMatchObject({
    proposed: {
      sections: [
        { ...defaultSidebar.sections.find((s) => s.id === 'subjects'), visible: true, collapsed: true },
        defaultSidebar.sections.find((s) => s.id === 'zones'),
        ...defaultSidebar.sections.filter((s) => s.id !== 'subjects' && s.id !== 'zones'),
      ],
    },
  });
  await expect(readonly.agent.call('feed_configuration_save', write)).rejects.toThrow('disabled');
  const { agent, sent } = host(
    [preferences(null, 5, false), preferences(null, 6), preferences(null), preferences(null)],
    { ...account, access: 'draft' },
  );
  await expect(agent.call('feed_configuration_save', write)).rejects.toThrow('cannot change');
  await expect(agent.call('feed_configuration_save', write)).rejects.toThrow('changed');
  await expect(
    agent.call('feed_configuration_save', { ...write, changes: { sections: [{ id: 'realms', visible: false }] } }),
  ).rejects.toThrow('pinned');
  await expect(
    agent.call('feed_configuration_save', { ...write, changes: { feedTabs: [crypto.randomUUID()] } }),
  ).rejects.toThrow('configuration');
  expect(sent.map((request) => request.method)).toEqual(['GET', 'GET', 'GET', 'GET']);
});

test('a command receipt cannot confirm a superseded layout', async () => {
  const { agent, sent } = host(
    [preferences(null), preferences({ ...defaultSidebar, feedTabs: ['following'] }, 6), preferences(null, 7)],
    { ...account, access: 'draft' },
  );
  await expect(
    agent.call('feed_configuration_save', {
      expectedVersion: 5,
      key: crypto.randomUUID(),
      changes: { feedTabs: ['following'] },
    }),
  ).rejects.toThrow('changed');
  expect(sent.map((request) => request.method)).toEqual(['GET', 'PATCH', 'GET']);
});

test('a Zone list can be pinned and removed independently of the followed Zones group', async () => {
  const zone = { id: crypto.randomUUID(), route: 'releases', node: 'new-games' };
  const list = { id: crypto.randomUUID(), title: 'Recent games', pinned: true, zone };
  const feedTabs = ['home', list.id];
  const current = { ...defaultSidebar, zoneFeeds: [list], feedTabs };
  const { agent } = host([preferences(current), preferences(current), preferences(current)], {
    ...account,
    access: 'draft',
  });
  expect(await agent.call('feed_configuration_read', {})).toMatchObject({ configuration: { zoneFeeds: [list] } });
  expect(
    await agent.call('feed_configuration_preview', {
      expectedVersion: 5,
      changes: {
        zoneFeeds: [{ ...list, pinned: false }],
      },
    }),
  ).toMatchObject({ proposed: { zoneFeeds: [{ ...list, pinned: false }] } });
  expect(
    await agent.call('feed_configuration_preview', {
      expectedVersion: 5,
      changes: {
        removeFeeds: [list.id],
      },
    }),
  ).toMatchObject({ proposed: { zoneFeeds: [], feedTabs: ['home'] } });
});
