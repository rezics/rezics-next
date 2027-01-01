import { expect, test } from 'bun:test';
import {
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_SCOPES,
  personalAgentActions,
  personalAgentAllows,
  personalAgentPageCommandAllowed,
  personalAgentPageQueryAllowed,
} from '@rezics/auth-contract';
import { defaultBlogTheme, type PageResultFor } from '@rezics/blog';
import { fromPlainText } from '@rezics/document';
import { blogClient } from '../src/blog.ts';
import { rezicsAgent } from '../src/agent/index.ts';
import { agentAccount } from './agent-token.ts';
import { recordingClient } from './recording-client.ts';

const origin = 'https://kernel.test';
const topics = ['blog'] as const;
const pageId = Bun.randomUUIDv7();
const articleId = Bun.randomUUIDv7();

test('Page subscriptions use native follows and reject replies for other readers or target families', async () => {
  const ownerId = Bun.randomUUIDv7();
  const follow = { ownerId, targetType: 'page', targetId: pageId, state: 'following' };
  const { client, sent } = recordingClient([
    Response.json({ follow }),
    Response.json({ follow: { ...follow, ownerId: Bun.randomUUIDv7() } }),
    Response.json({ follow: { ...follow, state: 'unfollowed', targetType: 'zone' } }),
    Response.json({ follow: { ...follow, state: 'unfollowed' } }),
  ]);
  const api = blogClient(client);
  const subscribe = crypto.randomUUID();
  const remove = crypto.randomUUID();
  await expect(api.setFollow(ownerId, pageId, false, true, subscribe)).rejects.toThrow(TypeError);
  expect(sent).toHaveLength(0);
  expect(await api.setFollow(ownerId, pageId, true, true, subscribe)).toEqual({ pageId });
  await expect(api.setFollow(ownerId, pageId, true, false, crypto.randomUUID())).rejects.toMatchObject({
    code: 'malformed',
  });
  await expect(api.setFollow(ownerId, pageId, false, false, remove)).rejects.toMatchObject({ code: 'malformed' });
  expect(await api.setFollow(ownerId, pageId, false, false, remove)).toEqual({ pageId });
  const target = origin + '/v1/follows/' + pageId;
  expect(sent.map(({ method, url }) => [method, url])).toEqual([
    ['PUT', target + '?pageSubscription=yes'],
    ['PUT', target + '?pageSubscription=no'],
    ['DELETE', target + '?targetType=page'],
    ['DELETE', target + '?targetType=page'],
  ]);
  for (const request of sent.slice(2)) expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(remove));
});

test('the signed Page operation retains only its own reviewed permissions across direct calls and replays', () => {
  const other = PERSONAL_AGENT_SCOPES.filter((scope) => !scope.startsWith('agent_blog:'));
  for (const operation of ['page.read', 'page.change']) expect(personalAgentActions(other, operation)).toBeUndefined();
  expect(personalAgentActions(['agent_blog:read'], 'page.change')).toBeUndefined();
  expect(personalAgentActions(['agent_blog:publish', 'agent_blog:manage'], 'page.change')).toBeUndefined();
  const desk = personalAgentActions(['agent_blog:read'], 'page.read')!;
  expect(personalAgentPageQueryAllowed(desk, 'draft')).toBe(true);
  expect(personalAgentPageQueryAllowed(desk, 'following')).toBe(false);
  expect(personalAgentPageQueryAllowed(desk, 'moderation')).toBe(false);
  const draft = ['agent_blog:draft'];
  const writer = personalAgentActions(draft, 'page.change')!;
  expect(personalAgentPageCommandAllowed(writer, 'saveArticle')).toBe(true);
  expect(personalAgentPageCommandAllowed(writer, 'publish')).toBe(false);
  const release = personalAgentActions([...draft, 'agent_blog:publish'], 'page.change')!;
  expect(personalAgentPageCommandAllowed(release, 'publish')).toBe(true);
  expect(personalAgentPageCommandAllowed(release, 'updatePage')).toBe(false);
  const all = personalAgentActions(PERSONAL_AGENT_SCOPES, 'page.change')!;
  expect(personalAgentPageCommandAllowed(all, 'updatePage')).toBe(true);
  for (const op of ['comment', 'moderate', 'setTeam', 'trashPage', 'trashArticle', 'follow', 'other'])
    expect(personalAgentPageCommandAllowed(all, op)).toBe(false);
  expect(personalAgentActions(['agent_blog:draft', 'agent_blog:manage'], 'account.update')).toBeUndefined();
});

test('a paired manager can change a Page theme or classification without team or publishing authority', async () => {
  const accountId = Bun.randomUUIDv7();
  const scopes = ['agent_blog:read', 'agent_blog:draft', 'agent_blog:manage'];
  const sent: Request[] = [];
  const reviewed: string[] = [];
  const receipt = { pageId, versionId: Bun.randomUUIDv7() };
  const agent = rezicsAgent({
    topics,
    access: 'publish',
    host: {
      authorize: ({ tool }) => {
        reviewed.push(tool);
        return true;
      },
    },
    personalSession: {
      origin,
      accountId,
      scopes,
      clientId: PERSONAL_AGENT_CLIENT_ID,
      sessionId: crypto.randomUUID(),
      expiresAt: Date.now() + 60000,
      isActive: () => true,
      allows: (operation) => personalAgentAllows(scopes, operation),
      fetch: (async (input, init) => {
        sent.push(new Request(input, init));
        return Response.json(receipt);
      }) as typeof fetch,
    },
  });
  const names = agent.tools.map((tool) => tool.name);
  expect(names).toContain('blog_draft');
  expect(names).not.toContain('blog_release');
  expect(names).not.toContain('blog_moderation');
  const key = crypto.randomUUID();
  const target = { pageId, expectedVersionId: Bun.randomUUIDv7() };
  await expect(agent.call('page_configure', { key, change: { ...target, op: 'setTeam', grants: [] } })).rejects.toThrow(
    'arguments',
  );
  expect(reviewed).toEqual([]);
  const change = { ...target, op: 'setTheme', theme: defaultBlogTheme };
  expect(await agent.call('page_configure', { key, change })).toEqual(receipt);
  expect(reviewed).toEqual(['page_configure']);
  expect(sent).toHaveLength(1);
  expect(await sent[0]!.json()).toEqual(change);
});

test('a direct unlisted article cannot enter a public build even when the service returns the linked document', async () => {
  const slug = 'walking-notes';
  const publishedAt = '2026-10-01T00:00:00.000Z';
  const shared = { language: 'en', commentsEnabled: true };
  const linked: PageResultFor<'entry'> = {
    op: 'entry',
    stamp: 'snapshot',
    page: {
      ...shared,
      id: pageId,
      versionId: Bun.randomUUIDv7(),
      name: 'Field notes',
      description: '',
      visibility: 'public',
      blogEnabled: true,
      classification: { revision: 0, fields: [] },
      theme: defaultBlogTheme,
    },
    article: {
      ...shared,
      pageId,
      articleId,
      slug,
      kind: 'article',
      revisionId: Bun.randomUUIDv7(),
      publishedAt,
      updatedAt: publishedAt,
      title: 'Walking notes',
      summary: '',
      authorId: null,
      visibility: 'unlisted',
      filing: { policyRevision: 0, choices: [] },
      body: fromPlainText('A route shared with friends.'),
      licence: 'LicenseRef-rezics-terms',
      subjectIds: [],
    },
  };
  const { client, sent } = recordingClient(() => Response.json(linked));
  const api = blogClient(client);
  const query = { op: 'entry', pageId, slug } as const;
  expect(await api.read(query)).toEqual(linked);
  await expect(api.read({ ...query, export: 'yes' })).rejects.toMatchObject({ code: 'malformed' });
  expect(new URL(sent[1]!.url).searchParams.get('export')).toBe('yes');
});

test('a guest can follow a sparse comment window but cannot substitute a private query or read a different thread', async () => {
  const cursor = 'opaque/+?=';
  const comment = {
    id: Bun.randomUUIDv7(),
    articleId,
    authorId: null,
    authorName: null,
    body: 'First correction',
    parentId: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    state: 'visible',
    canRemove: false,
    canModerate: false,
  };
  const sent: Request[] = [];
  const agent = rezicsAgent({
    topics,
    origin,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      const first = sent.length === 1;
      const item = sent.length === 2 ? comment : { ...comment, articleId: Bun.randomUUIDv7() };
      return Response.json({
        op: 'comments',
        items: first ? [] : [item],
        next: first ? cursor : null,
        canComment: false,
      });
    }) as typeof fetch,
  });
  const query = { pageId, articleId, limit: '1' };
  await expect(agent.call('blog_draft', { pageId, articleId })).rejects.toThrow('disabled');
  await expect(agent.call('blog_comments', { ...query, op: 'draft' })).rejects.toThrow('Invalid arguments');
  expect(sent).toHaveLength(0);
  expect(await agent.call('blog_comments', query)).toMatchObject({ items: [], next: cursor });
  const next = { ...query, cursor };
  expect(await agent.call('blog_comments', next)).toMatchObject({ items: [comment], next: null });
  const url = new URL(sent[1]!.url);
  expect(url.pathname).toBe('/v1/pages');
  expect(Object.fromEntries(url.searchParams)).toEqual({ op: 'comments', ...next });
  await expect(agent.call('blog_comments', next)).rejects.toThrow('Invalid Kernel response');
});

test('release approval pins the actor, revision, audience and key through replay and receipt verification', async () => {
  const account = agentAccount();
  const revisionId = Bun.randomUUIDv7();
  const change = {
    op: 'publish',
    pageId,
    articleId,
    expectedVersionId: Bun.randomUUIDv7(),
    revisionId,
    visibility: 'unlisted',
  };
  const exact = { key: crypto.randomUUID(), change };
  const tool = 'blog_release';
  const receipt = { pageId, articleId, versionId: Bun.randomUUIDv7(), revisionId };
  const sent: Request[] = [];
  const options = {
    ...account,
    origin,
    topics,
    access: 'publish' as const,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      return Response.json(sent.length === 1 ? { ...receipt, revisionId: Bun.randomUUIDv7() } : receipt);
    }) as typeof fetch,
  };
  await expect(rezicsAgent(options).call(tool, exact)).rejects.toThrow('disabled');
  const policy = { accountId: account.accountId, origin, expiresAt: Date.now() + 60000, rules: [{ tool, exact }] };
  const agent = rezicsAgent({ ...options, host: { policy } });
  await expect(agent.call(tool, { ...exact, change: { ...change, visibility: 'public' } })).rejects.toThrow('approval');
  expect(sent).toHaveLength(0);
  await expect(agent.call(tool, exact)).rejects.toThrow('Invalid Kernel response');
  expect(sent).toHaveLength(1);
  expect(await agent.call(tool, exact)).toEqual(receipt);
  expect(sent).toHaveLength(2);
  for (const request of sent) {
    expect(request.url).toBe(origin + '/v1/accounts/' + account.accountId + '/pages');
    expect(request.method).toBe('POST');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(exact.key));
    expect(request.headers.get('authorization')).toBe('Bearer ' + account.token);
    expect(await request.json()).toEqual(change);
  }
});
