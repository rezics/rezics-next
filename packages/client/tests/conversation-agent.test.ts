import { expect, test } from 'bun:test';
import { conversationAgent } from '../src/conversation-agent.ts';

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
