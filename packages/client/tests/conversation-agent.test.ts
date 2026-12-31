import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';
import { conversationAgent } from '../src/conversation-agent.ts';

test('publication and private draft workflows resolve to separate operations under the current host grant', async () => {
  const origin = 'https://kernel.test';
  const agent = rezicsAgent({
    origin,
    topics: ['api', 'conversations'],
    accountId: crypto.randomUUID(),
    token: 'test-only',
    fetch: (async () =>
      Response.json({
        paths: {
          '/v1/conversations/{id}': { get: { operationId: 'conversation.read' } },
          '/v1/accounts/{accountId}/conversations/{id}': {
            get: { operationId: 'conversation.draft' },
            put: { operationId: 'conversation.replace' },
          },
        },
      })) as typeof fetch,
  });
  const page = (await agent.call('rezics_operations', { linked: true })) as {
    items: { operationId: string; tools: string[] }[];
  };
  const links = Object.fromEntries(page.items.map(({ operationId, tools }) => [operationId, [...tools].sort()]));
  expect(links).toEqual({
    'conversation.draft': ['conversation_draft', 'conversation_draft_context', 'conversation_draft_find'],
    'conversation.read': ['conversation_context', 'conversation_find', 'conversation_fork', 'conversation_get'],
  });
});

test('a conversation-only host can verify a developer after the preview and keeps the attribution scope', async () => {
  const subjectId = crypto.randomUUID();
  const property = 'wdt:P178';
  const credits = Array.from({ length: 13 }, () => ({
    id: crypto.randomUUID(),
    property: { id: property, data_type: 'wikibase-item' },
    rank: 'normal',
    value: { type: 'value', content: crypto.randomUUID() },
  }));
  const subject = {
    id: subjectId,
    type: 'rezics:AIModel',
    revision: 4,
    release: 'one',
    labels: { en: 'Echo' },
    descriptions: {},
    statements: { [property]: credits.slice(0, 12) },
  };
  const agent = conversationAgent({
    origin: 'https://kernel.test',
    fetch: (async (input, init) => {
      const url = new URL(new Request(input, init).url);
      if (url.pathname === '/v1/subjects/' + subjectId) return Response.json({ subject });
      if (url.pathname !== '/v1/subjects/' + subjectId + '/relations' || url.searchParams.get('property') !== property)
        throw new Error('Unexpected lookup');
      const more = url.searchParams.get('cursor') === 'more';
      return Response.json({
        relations: (more ? credits.slice(10) : credits.slice(0, 10)).map((statement) => ({ statement })),
        next: more ? null : 'more',
        freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
      });
    }) as typeof fetch,
  });
  const inspect = (args: object) => agent.call('conversation_inspect', { subjectId, ...args });
  await expect(inspect({ relation: 'schema:translator' })).rejects.toThrow('Invalid arguments');
  expect(await inspect({})).toMatchObject({ scope: 'preview', revision: 4, nextOffset: 10 });
  expect(await inspect({ relation: property })).toMatchObject({ nextCursor: 'more' });
  expect(await inspect({ relation: property, revision: 4, cursor: 'more' })).toMatchObject({
    nextCursor: null,
    evidence: credits.slice(10).map(({ id, rank, value }) => ({ id, property, rank, value })),
  });
});

test('agent publication requires the publisher grant, exact review, explicit permission and a replay key', async () => {
  const sent: Request[] = [];
  const settings = {
    accountId: crypto.randomUUID(),
    token: 'test-only',
    origin: 'https://kernel.test',
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      sent.push(request);
      return Response.json({ id: crypto.randomUUID() });
    }) as typeof fetch,
  };
  const local = conversationAgent();
  expect(local.tools.map((tool) => tool.name)).toEqual([
    'conversation_import',
    'conversation_project',
    'conversation_export',
  ]);
  const source = '## User\nQuestion\n## Assistant\nAnswer';
  expect(await local.call('conversation_import', { source })).toMatchObject({
    conversation: { title: 'Conversation' },
  });
  const selected = {
    id: crypto.randomUUID(),
    expectedRevisionId: crypto.randomUUID(),
    selection: { messageIds: ['m1', 'm2'], title: 'Echo', anonymous: true, edited: false },
  };
  const imported = (await local.call('conversation_import', { source })) as { conversation: unknown };
  const localExcerpt = await local.call('conversation_project', {
    conversation: imported.conversation,
    selection: { ...selected.selection, messageIds: ['m1'] },
  });
  expect(JSON.stringify(localExcerpt)).not.toContain('Answer');
  expect(localExcerpt).toMatchObject({ conversation: { excerpt: true } });
  const copy = await local.call('conversation_export', { ...(localExcerpt as object), format: 'md' });
  expect(JSON.stringify(copy)).toContain('Question');
  expect(JSON.stringify(copy)).not.toContain('Answer');
  const input = {
    ...selected,
    key: crypto.randomUUID(),
    previewSha256: 'a'.repeat(64),
    expectedPublicationId: null,
    permissionConfirmed: true,
  };
  const publicTools = conversationAgent({ origin: settings.origin }).tools.map(({ name }) => name);
  expect(publicTools).toContain('conversation_inspect');
  expect(publicTools).not.toContain('conversation_draft_context');
  expect(publicTools).not.toContain('conversation_draft_find');
  const editor = conversationAgent({ ...settings, access: 'draft' });
  const publisher = conversationAgent({ ...settings, access: 'publish' });
  await expect(editor.call('conversation_publish', input)).rejects.toThrow();
  await expect(publisher.call('conversation_publish', { ...input, permissionConfirmed: false })).rejects.toThrow();
  await expect(publisher.call('conversation_publish', { ...input, previewSha256: '' })).rejects.toThrow();
  await expect(publisher.call('conversation_publish', { ...input, origin: 'https://invalid.test' })).rejects.toThrow();
  await expect(
    publisher.call('conversation_withdraw', {
      id: input.id,
      key: input.key,
      expectedPublicationId: crypto.randomUUID(),
    }),
  ).rejects.toThrow('withdrawConfirmed');
  expect(sent).toHaveLength(0);
  await editor.call('conversation_preview', selected);
  await publisher.call('conversation_publish', input);
  await publisher.call('conversation_publish', input);
  expect(sent).toHaveLength(3);
  const endpoint = settings.origin + '/v1/accounts/' + settings.accountId + '/conversations/' + input.id;
  expect(sent.map((request) => request.url)).toEqual([
    endpoint + '/preview',
    endpoint + '/publish',
    endpoint + '/publish',
  ]);
  const { key, id, ...body } = input;
  for (const request of sent.slice(1)) {
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(request.headers.get('authorization')).toBe('Bearer test-only');
    expect(request.redirect).toBe('error');
    expect(await request.json()).toEqual(body);
  }
  expect(publisher.tools.map((tool) => tool.name)).not.toContain('conversation_discard');
});

test('private context pins the draft before revealing any selected text', async () => {
  const id = crypto.randomUUID(),
    revisionId = crypto.randomUUID();
  const imported = await conversationAgent().call('conversation_import', {
    source: '## User\nWhere?\n## Assistant\nPrivate alternative\n## User\nContinue here.',
  });
  const agent = conversationAgent({
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    token: 'test-only',
    fetch: Object.assign(
      async () => Response.json({ ...(imported as object), id, revisionId, publicationId: null, publicId: null }),
      { preconnect: () => {} },
    ),
  });
  const selected = { id, revisionId, messageId: 'm3' };
  const result = await agent.call('conversation_draft_context', selected);
  expect(JSON.stringify(result)).not.toContain('Private alternative');
  expect(JSON.stringify(result)).toContain('Continue here.');
  await expect(
    agent.call('conversation_draft_context', { ...selected, revisionId: crypto.randomUUID() }),
  ).rejects.toThrow('Stale private draft');
});

test('a search continues past the fiftieth matching message only within the selected version', async () => {
  const id = crypto.randomUUID();
  const revisionId = crypto.randomUUID();
  const source = Array.from({ length: 51 }, (_, i) => '## ' + (i % 2 ? 'User' : 'Assistant') + '\n[A] ' + i).join('\n');
  const imported = await conversationAgent().call('conversation_import', { source });
  const agent = conversationAgent({
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    token: 'test-only',
    fetch: (async () => Response.json({ ...(imported as object), id, revisionId })) as typeof fetch,
  });
  const input = { id, revisionId, text: '[a]' };
  for (const name of ['conversation_find', 'conversation_draft_find']) {
    const page = (await agent.call(name, input)) as { matches: unknown[]; nextAfterMessageId: string };
    expect(page.matches).toHaveLength(50);
    expect(page.nextAfterMessageId).toBe('m50');
    const next = { ...input, afterMessageId: page.nextAfterMessageId };
    expect(await agent.call(name, next)).toMatchObject({ matches: [{ messageId: 'm51' }], nextAfterMessageId: null });
    await expect(agent.call(name, { ...next, afterMessageId: 'gone' })).rejects.toThrow('Restart');
    await expect(agent.call(name, { ...next, revisionId: crypto.randomUUID() })).rejects.toThrow('revision');
  }
});
