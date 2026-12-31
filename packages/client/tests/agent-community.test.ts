import { expect, test } from 'bun:test';
import { agentAccount } from './agent-token.ts';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { PAGE_GLOBAL_CONTEXT as global } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import type { CommunitySelection } from '../src/agent/community.ts';
import { rezicsAgent, type PersonalAgentSession } from '../src/agent/index.ts';
import { json } from './recording-client.ts';

const id = () => Bun.randomUUIDv7();
const origin = 'https://kernel.test';
const accountId = id();
const owner = { origin, ...agentAccount(accountId) };
const topics = ['community'] as const;
const selected = { ...owner, topics };
const draft = { ...selected, access: 'draft' as const };
type Prepared = Pick<CommunitySelection, 'change'>;
const selection = (change: CommunitySelection['change'], key: string = crypto.randomUUID()): CommunitySelection => ({
  version: 1,
  origin,
  accountId,
  key,
  change,
  expiresAt: Date.now() + 60_000,
});

function transport(...responses: Response[]) {
  const sent: Request[] = [];
  const fetcher = (async (input, init) => {
    sent.push(new Request(input, init));
    return responses.shift()!;
  }) as typeof fetch;
  return { fetch: fetcher, sent };
}

function session(scopes: string[], fetch: typeof globalThis.fetch): PersonalAgentSession {
  return {
    origin,
    accountId,
    clientId: PERSONAL_AGENT_CLIENT_ID,
    sessionId: id(),
    expiresAt: Date.now() + 60_000,
    scopes,
    isActive: () => true,
    allows: (operation) => personalAgentAllows(scopes, operation),
    fetch,
  };
}

test('a paired sidebar editor can inspect delivery preferences without receiving a notification write', async () => {
  const scopes = ['agent_feeds:read', 'agent_feeds:write', 'agent_community:read', 'agent_community:write'];
  const { sent, fetch } = transport(
    json(200, {
      version: 2,
      page: { version: 2, kinds: [{ kind: 'reply', enabled: true, optional: true, default: true }] },
      viewerState: 'current',
      allowedActions: { read: { allowed: true }, update: { allowed: true } },
    }),
  );
  const paired = rezicsAgent({
    topics: ['community', 'feeds'],
    access: 'draft',
    host: { authorize: () => true },
    personalSession: session(scopes, fetch),
  });
  expect(await paired.call('notification_preferences', {})).toMatchObject({
    editable: false,
    kinds: [{ kind: 'reply', enabled: true }],
  });
  const update = 'notification_preference_set';
  expect(rezicsAgent(draft).tools.some(({ name }) => name === update)).toBe(true);
  expect(paired.tools.some(({ name }) => name === 'feed_configuration_save')).toBe(true);
  expect(paired.tools.some(({ name }) => name === update)).toBe(false);
  await expect(paired.call(update, { kind: 'reply', enabled: false, expectedVersion: 2, key: id() })).rejects.toThrow(
    'disabled',
  );
  expect(sent.map(({ method }) => method)).toEqual(['GET']);
});

function reading() {
  const threadId = id();
  const boardId = id();
  const opening = {
    id: id(),
    revisionId: id(),
    boardId,
    threadId,
    parentId: null,
    authorId: id(),
    availability: 'available',
    visibility: 'published',
    securityRevision: '1',
    body: fromPlainText('Opening'),
  };
  const reply = { ...opening, parentId: opening.id, id: id(), revisionId: id(), body: fromPlainText('Reply') };
  const cursor = 'later-page';
  const page = {
    viewer: { kind: 'account', id: accountId },
    target: { threadId, boardId, boardSecurityRevision: '2' },
    thread: {
      id: threadId,
      securityRevision: '3',
      authorId: opening.authorId,
      kind: 'discussion',
      placeId: global,
      boardId,
      firstPost: opening,
      availability: 'available',
      visibility: 'published',
    },
    replies: { items: [reply], next: null },
    currentness: { source: 'current', place: 'current', actions: 'current' },
    actions: { state: 'current', reply: { state: 'available' } },
    query: { limit: 20, cursor },
  };
  return { page, reply, threadId, boardId, cursor };
}

test('paired discovery can reopen a protected reply but cannot request private Realm classifications', async () => {
  const { page, reply, threadId, cursor } = reading();
  const realmId = id();
  const subjectId = id();
  const place = { kind: 'realm', id: realmId, visibility: 'protected' };
  const thread = {
    ...page.thread,
    placeId: realmId,
    visibility: 'protected',
    firstPost: { ...page.thread.firstPost, visibility: 'protected' },
    card: { state: 'current', currentness: page.currentness },
  };
  const entry = { kind: 'discussion', source: 'realm', context: { place, subject: { id: subjectId } }, thread };
  const match = { kind: 'reply', threadId, postId: reply.id, revisionId: reply.revisionId, excerpt: 'Reply' };
  const { sent, fetch } = transport(
    json(200, { entries: [entry], next: null }),
    json(200, { matches: [match], coverage: 'current', nextCursor: null }),
    json(200, { cursor }),
    json(200, { ...page, thread, replies: { items: [{ ...reply, visibility: 'protected' }], next: null } }),
  );
  const input = { subjectId, selection: { kind: 'discussion' } };
  const scopes = ['agent_subjects:read', 'agent_community:read'];
  for (const scope of scopes) {
    const partial = rezicsAgent({ topics, personalSession: session([scope], fetch) });
    await expect(partial.call('subject_discussions', input)).rejects.toThrow('disabled');
    await expect(partial.call('realm_discussions', { realmId, directory: 'public' })).rejects.toThrow('disabled');
  }
  const agent = rezicsAgent({ topics, personalSession: session(scopes, fetch) });
  for (const tool of ['realm_discussions', 'realm_discussion_search']) {
    expect(await agent.call('rezics_capabilities', { tool })).toMatchObject({
      inputSchema: { properties: { directory: { const: 'public' } } },
    });
    const request = { realmId, directory: 'private', ...(tool.endsWith('search') && { phrase: 'Reply' }) };
    await expect(agent.call(tool, request)).rejects.toThrow('Invalid arguments');
  }
  expect(sent).toHaveLength(0);
  expect(await agent.call('subject_discussions', input)).toMatchObject({ items: [{ threadId, place }] });
  expect(await agent.call('subject_discussion_search', { ...input, phrase: 'Reply' })).toMatchObject({
    matches: [match],
  });
  expect(await sent[1]!.json()).toEqual({ selection: input.selection, phrase: 'Reply' });
  const result = await agent.call('discussion_post', { threadId, postId: reply.id, revisionId: reply.revisionId });
  expect(result).toMatchObject({
    placeId: realmId,
    authorId: reply.authorId,
    visibility: 'protected',
    text: 'Reply',
  });
});

test('opted-in search carries the original filters through an empty private search page and never puts the phrase in a URL', async () => {
  const placeId = id();
  const query = {
    selection: { sort: 'recent', replyStatus: 'unaccepted', questionsOnly: 'yes', query: 'translation' },
    phrase: 'private phrase',
  };
  const match = {
    threadId: id(),
    postId: id(),
    revisionId: id(),
    kind: 'reply',
    title: 'Which copy?',
    excerpt: query.phrase,
  };
  const nextCursor = 'second-search-page';
  const { sent, fetch } = transport(
    json(200, { matches: [], coverage: 'incomplete', nextCursor }),
    json(200, { matches: [match], coverage: 'current', nextCursor: null }),
  );
  for (const options of [owner, { origin, token: owner.token, topics }])
    await expect(rezicsAgent({ ...options, fetch }).call('discussion_search', { placeId, ...query })).rejects.toThrow();
  expect(sent).toHaveLength(0);
  const agent = rezicsAgent({ origin, topics, fetch });
  const first = await agent.call('discussion_search', { placeId, ...query });
  expect(first).toMatchObject({ matches: [], nextCursor, coverage: 'incomplete' });
  const resumed = { ...query, cursor: nextCursor };
  expect(await agent.call('discussion_search', { placeId, ...resumed })).toMatchObject({
    matches: [match],
    nextCursor: null,
  });
  expect(sent[1]!.url).toBe(origin + '/v1/publication-places/' + placeId + '/discussion-search');
  expect(await sent[1]!.json()).toEqual(resumed);
  expect(sent[1]!.headers.has('authorization')).toBe(false);
});

test('a revision window keeps a split emoji intact and cannot recover hidden text, an edit or another reader’s page', async () => {
  const { page, reply, threadId, cursor } = reading();
  const shown = 'x'.repeat(639);
  const body = {
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'preview' },
          content: [
            { type: 'text', text: shown + '📖' },
            { type: 'text', text: 'hidden ending', marks: [{ type: 'spoiler' }] },
          ],
        },
      ],
    },
  };
  const current = {
    ...page,
    replies: {
      items: [
        { ...reply, body, translation: { body: 'hidden translation' } },
        { ...reply, id: id(), availability: 'withheld', removed: true, body: null, authorId: 'hidden author' },
        { ...reply, id: id(), visibility: 'draft', body: fromPlainText('hidden draft') },
      ],
      next: 'more',
    },
  };
  const moved = { ...page, replies: { items: [{ ...reply, revisionId: id() }], next: null } };
  const { fetch, sent } = transport(
    json(200, current),
    json(200, { cursor }),
    json(200, current),
    json(200, { cursor }),
    json(200, moved),
    json(200, { ...current, viewer: { kind: 'account', id: id() } }),
  );
  const agent = rezicsAgent({ ...selected, fetch });
  const result = await agent.call('discussion_read', { threadId, cursor });
  expect(result).toMatchObject({
    nextCursor: 'more',
    replies: [
      { postId: reply.id, text: shown, nextOffset: 639 },
      { availability: 'withheld' },
      { availability: 'withheld' },
    ],
  });
  expect(JSON.stringify(result)).not.toContain('hidden');
  const input = { threadId, postId: reply.id, revisionId: reply.revisionId, offset: 639 };
  expect(await agent.call('discussion_post', input)).toMatchObject({ text: '📖', nextOffset: null });
  expect(new URL(sent[2]!.url).searchParams.get('cursor')).toBe(cursor);
  await expect(agent.call('discussion_post', input)).rejects.toThrow('changed');
  await expect(agent.call('discussion_read', { threadId, cursor })).rejects.toThrow('reader');
});

test('one host-approved reply binds the parent revision and author across retries and stops when replies close', async () => {
  const { page, reply, threadId, cursor, boardId } = reading();
  const text = 'One line\nTwo lines';
  const destination = { kind: 'reply', threadId, parentId: reply.id, parentRevisionId: reply.revisionId };
  const input = { draft: { placeId: global, text, destination } };
  let paragraph = 0;
  const post = {
    ...reply,
    authorId: accountId,
    id: id(),
    parentId: reply.id,
    revisionId: id(),
    licence: 'LicenseRef-rezics-terms',
    body: fromPlainText(text, 'text', () => 'paragraph-' + ++paragraph),
  };
  const key = crypto.randomUUID();
  const live = () => [json(200, { cursor }), json(200, page)];
  const { sent, fetch } = transport(
    ...live(),
    ...live(),
    json(201, { post }),
    ...live(),
    json(201, { post }),
    json(200, { cursor }),
    json(200, { ...page, replies: { items: [{ ...reply, revisionId: id() }], next: null } }),
    json(200, { cursor }),
    json(200, { ...page, target: { ...page.target, boardSecurityRevision: '4' } }),
    json(200, { cursor }),
    json(200, { ...page, actions: { state: 'current', reply: { state: 'denied' } } }),
  );
  const reader = rezicsAgent({ ...selected, fetch });
  const { change } = (await reader.call('discussion_prepare', input)) as Prepared;
  expect(change).toMatchObject({ ...input, authorId: accountId, audience: { visibility: 'public' } });
  const communitySelection = structuredClone(selection(change, key));
  const host = { ...selected, access: 'publish' as const, fetch, communitySelection };
  const apply = 'discussion_publish_own';
  await expect(rezicsAgent({ ...selected, access: 'publish', fetch }).call(apply, { change })).rejects.toThrow();
  await expect(rezicsAgent({ ...host, access: 'draft' }).call(apply, { change })).rejects.toThrow();
  expect(() => rezicsAgent({ ...host, ...agentAccount(id()) })).toThrow();
  expect(() => rezicsAgent({ ...host, origin: 'https://other.test' })).toThrow();
  expect(() => rezicsAgent({ ...host, communitySelection: { ...communitySelection, expiresAt: Date.now() } })).toThrow(
    'approval time',
  );
  expect(() =>
    rezicsAgent({ ...host, communitySelection: { origin, accountId, key, change } as CommunitySelection }),
  ).toThrow('community selection');
  const agent = rezicsAgent(host);
  expect(agent.tools.some(({ name }) => name === 'follow_set')).toBe(false);
  expect(JSON.stringify(await agent.call('rezics_capabilities', {}))).not.toContain(key);
  if (communitySelection.change.kind !== 'publish') throw new Error('Expected publication');
  communitySelection.change.draft.text = 'Different text';
  await expect(agent.call(apply, { change: communitySelection.change })).rejects.toThrow();
  await expect(agent.call(apply, { change, permissionConfirmed: true })).rejects.toThrow();
  expect(sent).toHaveLength(2);
  const replay = rezicsAgent({ ...host, communitySelection: { ...communitySelection, change } });
  for (const session of [agent, replay]) {
    expect(await session.call(apply, { change })).toMatchObject({ threadId, postId: post.id, authorId: accountId });
  }
  await expect(agent.call(apply, { change })).rejects.toThrow('changed');
  await expect(agent.call(apply, { change })).rejects.toThrow('destination changed');
  await expect(agent.call(apply, { change })).rejects.toThrow('permission');
  const writes = sent.filter((request) => request.method !== 'GET');
  expect(writes).toHaveLength(2);
  for (const request of writes) {
    expect(request.url).toBe(origin + '/v1/threads/' + threadId + '/posts');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await request.json()).toEqual({
      parentId: reply.id,
      boardId,
      precondition: {
        authorId: accountId,
        realmHeadRevisionId: null,
        placeId: global,
        parentRevisionId: reply.revisionId,
        openingRevisionId: page.thread.firstPost.revisionId,
        boardSecurityRevision: page.target.boardSecurityRevision,
        threadSecurityRevision: page.thread.securityRevision,
        parentSecurityRevision: reply.securityRevision,
      },
      body: post.body,
      visibility: 'published',
      licence: 'LicenseRef-rezics-terms',
    });
  }
});

function realmHome() {
  const realmId = id();
  const realm = {
    realmId,
    headRevisionId: id(),
    state: 'active',
    title: 'Translation group',
    visibility: 'protected',
    ownershipState: 'owned',
    governanceReadOnly: false,
  };
  const presentation = {
    realmId,
    rules: { state: 'none' },
    readingSchedule: [
      { id: id(), date: '2027-01-02', edition: { id: id(), label: 'Selected Edition' }, reading: 'Club only' },
    ],
  };
  const viewer = { membership: { state: 'member' }, readability: 'allowed', participation: 'allowed' };
  return { realm, presentation, viewer, actions: { state: 'current', manage: { state: 'available' } } };
}

test('a private Realm opening does not disclose the club schedule and a changed audience blocks publication', async () => {
  const home = realmHome();
  const placeId = home.realm.realmId;
  const option = id();
  const form = {
    realmId: placeId,
    coverage: 'current',
    thread: null,
    nextCursor: null,
    discussions: [],
    subjects: [],
    policyRevision: 4,
    canManage: false,
    fields: [
      {
        name: 'Section',
        source: 'assignment',
        required: true,
        maximum: 1,
        options: [{ id: option, label: 'Suggestions' }],
      },
    ],
  };
  const destination = {
    kind: 'thread',
    title: 'Which edition?',
    subjectId: id(),
    question: true,
    classification: { policyRevision: 4, choices: [option] },
  };
  const input = { draft: { placeId, destination, text: 'Does this edition include the notes?' } };
  const { fetch, sent } = transport(
    json(200, home),
    json(200, form),
    json(200, { ...home, realm: { ...home.realm, headRevisionId: id(), visibility: 'public' } }),
    json(200, form),
    json(200, home),
    json(200, { ...form, policyRevision: 5 }),
  );
  const preview = (await rezicsAgent({ ...selected, fetch }).call('discussion_prepare', input)) as Prepared;
  expect(preview).toMatchObject({
    change: { audience: { visibility: 'protected', headRevisionId: home.realm.headRevisionId } },
    choices: [{ choiceId: option, labels: ['Suggestions'] }],
  });
  expect(JSON.stringify(preview)).not.toContain('Club only');
  const host = rezicsAgent({
    ...selected,
    fetch,
    access: 'publish',
    communitySelection: selection(preview.change),
  });
  await expect(host.call('discussion_publish_own', { change: preview.change })).rejects.toThrow('changed');
  await expect(host.call('discussion_publish_own', { change: preview.change })).rejects.toThrow('policy');
  expect(sent.every((request) => request.method === 'GET')).toBe(true);
});

test('a manager replaces only the reviewed schedule at the observed head and losing membership closes the read', async () => {
  const home = realmHome();
  const { realmId, headRevisionId } = home.realm;
  const member = { ...home, actions: { state: 'current', manage: { state: 'prohibited' } } };
  const next = { ...home.realm, headRevisionId: id(), predecessor: headRevisionId };
  const { fetch, sent } = transport(
    json(200, { ...member, viewer: { ...home.viewer, participation: 'denied' } }),
    json(200, member),
    json(200, member),
    json(200, home),
    json(200, home),
    json(200, home),
    json(200, { realm: next }),
  );
  const reader = rezicsAgent({ ...selected, fetch });
  await expect(reader.call('club_read', { realmId })).rejects.toThrow('participation');
  expect(await reader.call('club_read', { realmId })).toMatchObject({
    canManage: false,
    readingSchedule: home.presentation.readingSchedule,
  });
  const entry = { editionId: id(), date: '2028-02-29', reading: 'Chapter 3', discussionThreadId: id() };
  const schedule = { realmId, headRevisionId, readingSchedule: [entry] };
  await expect(reader.call('club_prepare', schedule)).rejects.toThrow('management');
  await expect(
    reader.call('club_prepare', { ...schedule, readingSchedule: [{ ...entry, date: '2027-02-29' }] }),
  ).rejects.toThrow('dates');
  await expect(reader.call('club_prepare', { ...schedule, readingSchedule: [{ ...entry, id: id() }] })).rejects.toThrow(
    'existing meeting IDs',
  );
  const { change } = (await reader.call('club_prepare', schedule)) as Prepared;
  if (change.kind !== 'schedule') throw new Error('Expected schedule');
  const key = crypto.randomUUID();
  const host = rezicsAgent({
    ...selected,
    fetch,
    access: 'publish',
    communitySelection: selection(change, key),
  });
  await expect(host.call('club_apply', { change: { ...change, readingSchedule: [] } })).rejects.toThrow('exact');
  await expect(host.call('discussion_publish_own', { change })).rejects.toThrow();
  expect(await host.call('club_apply', { change })).toEqual({ realmId, headRevisionId: next.headRevisionId });
  const writes = sent.filter((request) => request.method !== 'GET');
  expect(writes).toHaveLength(1);
  const write = writes[0]!;
  expect(write.method).toBe('PATCH');
  expect(write.headers.get('if-match')).toBe(JSON.stringify(headRevisionId));
  expect(write.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  expect(await write.json()).toEqual({ readingSchedule: [{ ...entry, id: change.readingSchedule[0]!.id }] });
});

test('a private moderation receipt survives withholding without exposing the former post or marking other notices', async () => {
  const noticeId = id();
  const decisionId = id();
  const path = '/v1/accounts/' + accountId + '/notifications/' + noticeId + ':markSeen';
  const notice = {
    id: noticeId,
    kind: 'moderation_decision',
    actor: { state: 'system' },
    unread: true,
    decisionId,
    threadId: id(),
    postId: id(),
    target: { state: 'withheld', threadId: null, postId: null },
    summary: 'a moderation outcome was recorded',
    createdAt: '2026-12-15T14:30:00.000Z',
    actions: { open: { kind: 'moderation_decision', decisionId }, markSeen: { method: 'POST', path } },
  };
  const query = { selection: 'unread', kind: notice.kind };
  const page = { ...query, viewer: { accountId }, items: [notice], next: 'older' };
  const { fetch, sent } = transport(
    json(200, { ...page, viewer: { accountId: id() } }),
    json(200, page),
    json(200, { viewer: { state: 'current' }, notice }),
    new Response(null, { status: 204 }),
  );
  const agent = rezicsAgent({ ...draft, fetch });
  await expect(agent.call('notification_list', query)).rejects.toThrow('scope');
  const inbox = await agent.call('notification_list', query);
  expect(inbox).toMatchObject({ nextCursor: 'older', items: [{ noticeId, destination: notice.actions.open }] });
  for (const concealed of [notice.postId, notice.threadId, path])
    expect(JSON.stringify(inbox)).not.toContain(concealed);
  const key = crypto.randomUUID();
  await expect(agent.call('notification_mark_seen', { through: noticeId, key })).rejects.toThrow();
  expect(await agent.call('notification_mark_seen', { noticeId, key })).toEqual({ noticeId, acknowledged: true });
  const writes = sent.filter((request) => request.method !== 'GET');
  expect(writes).toHaveLength(1);
  expect(writes[0]!.url).toBe(origin + path);
  expect(writes[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(key));
});

test('following an author uses the Subject ID and a private edge, while a scoped watch retains its own revision', async () => {
  const targetId = id();
  const edge = { ownerId: accountId, targetId, state: 'following', targetType: 'subject', reason: 'explicit' };
  const placeId = id();
  const { sent, fetch } = transport(
    json(200, { follows: [{ ...edge, target: { id: id(), displayName: 'Rae', kind: 'actor' } }], next: 'next' }),
    json(200, { follow: edge }),
    json(200, { watching: true, revision: 5 }),
  );
  const agent = rezicsAgent({ ...draft, fetch });
  expect(await agent.call('follow_list', { kind: 'actor' })).toMatchObject({
    items: [{ targetId }],
    nextCursor: 'next',
  });
  expect(Object.fromEntries(new URL(sent[0]!.url).searchParams)).toMatchObject({
    targetType: 'subject',
    accountKind: 'actor',
  });
  const follow = { targetId, following: true, key: id() };
  await expect(agent.call('follow_set', { ...follow, audience: 'public' })).rejects.toThrow();
  await expect(agent.call('follow_set', { ...follow, following: false, expectedAudience: 'public' })).rejects.toThrow(
    'publish',
  );
  await expect(agent.call('follow_set', { ...follow, expectedAudience: 'private' })).rejects.toThrow(
    'only when removing',
  );
  expect(await agent.call('follow_set', follow)).toMatchObject({ targetId, state: 'following' });
  expect(sent[1]!.url).toBe(origin + '/v1/follows/' + targetId + '?audience=private');
  const watch = {
    watching: true,
    expectedRevision: 4,
    selection: { policyRevision: 2, choiceIds: [id(), id()] },
    replace: true,
  };
  const key = id();
  expect(await agent.call('publication_watch_set', { ...watch, placeId, kind: 'discussion', key })).toMatchObject({
    revision: 5,
  });
  expect(await sent[2]!.json()).toEqual(watch);
  expect(sent[2]!.headers.get('idempotency-key')).toBe(JSON.stringify(key));
});

test('unfollow binds the chosen audience through dispatch even after a public review', async () => {
  const targetId = id();
  const reply = () =>
    json(200, { follow: { ownerId: accountId, targetId, state: 'unfollowed', targetType: 'subject' } });
  const { sent, fetch } = transport(reply(), reply());
  const remove = { targetId, following: false, key: id() };
  await rezicsAgent({ ...draft, fetch }).call('follow_set', remove);
  await rezicsAgent({ ...selected, access: 'publish', fetch }).call('follow_set', {
    ...remove,
    key: id(),
    expectedAudience: 'public',
  });
  expect(sent.map((request) => [request.method, new URL(request.url).search])).toEqual([
    ['DELETE', '?expectedAudience=private'],
    ['DELETE', '?expectedAudience=public'],
  ]);
});

test('a handle reassigned between identity reads cannot supply another account’s follow target', async () => {
  const author = { id: id(), state: 'active', handle: 'writer' };
  const current = { ...author, subject: { id: id(), label: 'Writer', type: 'actor' } };
  const { fetch, sent } = transport(
    json(200, { accounts: [author] }),
    json(200, { accounts: [{ ...current, id: id() }] }),
    json(200, { accounts: [author] }),
    json(200, { accounts: [current] }),
  );
  const agent = rezicsAgent({
    topics,
    access: 'draft',
    host: { authorize: () => true },
    personalSession: session(['agent_community:read'], fetch),
  });
  const input = { authorId: author.id };
  await expect(agent.call('follow_target', input)).rejects.toThrow('author');
  expect(await agent.call('follow_target', input)).toEqual({
    ...input,
    handle: author.handle,
    targetId: current.subject.id,
  });
  await expect(agent.call('follow_set', { targetId: current.subject.id, following: true, key: id() })).rejects.toThrow(
    'disabled',
  );
  expect(sent.map((request) => new URL(request.url).search)).toEqual([
    '?ids=' + author.id,
    '?handle=writer',
    '?ids=' + author.id,
    '?handle=writer',
  ]);
});

test('unchanged subscriptions keep their revisions while a replacement needs a new one', async () => {
  const viewId = id();
  const placeId = id();
  const { fetch } = transport(
    json(200, { viewId, revision: 4 }),
    json(200, { watching: true, revision: 7 }),
    json(200, { watching: true, revision: 7 }),
  );
  const agent = rezicsAgent({ ...draft, fetch });
  const change = { viewId, action: 'subscribe', expectedRevision: 4 };
  expect(await agent.call('discussion_view_change', { key: id(), change })).toMatchObject({ viewId, revision: 4 });
  const watch = { placeId, kind: 'discussion', watching: true, expectedRevision: 7 };
  expect(await agent.call('publication_watch_set', { ...watch, key: id() })).toMatchObject({ revision: 7 });
  await expect(agent.call('publication_watch_set', { ...watch, key: id(), replace: true })).rejects.toThrow('receipt');
});
