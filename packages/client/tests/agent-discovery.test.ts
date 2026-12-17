import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';

test('exact contract reads use the current viewer and cannot retain a permission after it closes', async () => {
  const requests: Request[] = [];
  const operationId = 'conversation.publish';
  const path = '/v1/accounts/{accountId}/conversations/{id}/publish';
  let visible = true;
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    token: 'test-only',
    topics: ['api'],
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      const url = new URL(request.url);
      const post =
        url.searchParams.get('view') === 'index'
          ? { operationId }
          : { operationId, requestBody: { schema: { $ref: '#/components/schemas/Input' } } };
      return Response.json({
        paths: visible ? { [path]: { post } } : {},
        components: { schemas: { Input: { required: ['permissionConfirmed'] } } },
      });
    }) as typeof fetch,
  });
  expect(await agent.call('rezics_operations', { query: 'publish conversation' })).toEqual({
    items: [{ method: 'POST', operationId, path }],
    nextOffset: null,
  });
  const request = { operationId, section: ['requestBody', 'schema', '@schema', 'required'] };
  expect(await agent.call('rezics_operation', request)).toMatchObject({ value: ['permissionConfirmed'] });
  visible = false;
  await expect(agent.call('rezics_operation', request)).rejects.toThrow('unavailable');
  expect(requests.map((req) => req.url)).toEqual([
    'https://kernel.test/v1/openapi.json?view=index',
    'https://kernel.test/v1/openapi.json?operationId=conversation.publish',
    'https://kernel.test/v1/openapi.json?operationId=conversation.publish',
  ]);
  for (const req of requests) {
    expect(req.method).toBe('GET');
    expect(req.redirect).toBe('error');
    expect(req.headers.get('authorization')).toBe('Bearer test-only');
  }
});

test('a private note made from a public answer never needs a write grant for local preparation', async () => {
  const agent = rezicsAgent();
  const calls = agent.tools.map((entry) => entry.name);
  expect(calls).toContain('knowledge_prepare');
  expect(calls).not.toContain('knowledge_create');
  const content = {
    title: 'Measuring an echo',
    licence: 'CC-BY-4.0',
    markdown: 'Use half the round-trip distance.',
    subjectIds: [],
  };
  await expect(agent.call('knowledge_create', { content })).rejects.toThrow('disabled');
  const input = {
    content: {
      ...content,
      citations: [
        {
          id: 'turn',
          role: 'cites',
          label: 'The first answer',
          target: {
            kind: 'conversation',
            conversationId: crypto.randomUUID(),
            revisionId: crypto.randomUUID(),
            messageId: 'm2',
          },
        },
      ],
    },
  };
  expect(await agent.call('knowledge_prepare', input)).toMatchObject({
    document: { references: [{ target: input.content.citations[0]!.target }] },
  });
});
