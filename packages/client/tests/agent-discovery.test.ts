import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';
import { agentAccount } from './agent-token.ts';

test('a shared field keeps both meanings and suggests only readers enabled in this host', async () => {
  const local = rezicsAgent({ topics: ['api'] });
  const lookup = 'rezics_meaning';
  expect(await local.call(lookup, { field: 'occurrenceId' })).toMatchObject({
    terms: [{ term: 'chapter' }, { term: 'occurrence' }],
  });
  expect(await local.call(lookup, { term: 'chapter' })).toMatchObject({
    role: { kind: 'chapter', placements: { direction: 'inverse' } },
    readers: [],
  });
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['api', 'subjects'],
    fetch: (async () => {
      throw new Error('Local guidance must not fetch records');
    }) as typeof fetch,
  });
  const details = await agent.call(lookup, { term: 'work' });
  expect(details).toMatchObject({ role: { kind: 'work', editions: { direction: 'inverse' } } });
  expect(JSON.stringify(details)).toContain('subject_inspect');
  expect(JSON.stringify(details)).not.toContain('library_books');
});

test('exact contract reads use the current viewer and cannot retain a permission after it closes', async () => {
  const requests: Request[] = [];
  const operationId = 'library_copy_archive.progress_review';
  const path = '/v1/libraryCopyArchives/{id}/progressReviews';
  const action = 'progress_session:read';
  const exposure = 'gate:reading_progress';
  const requiredActions = ['copy:list', action];
  const requiredExposures = ['gate:personal_library', exposure];
  const properties = Object.fromEntries(Array.from({ length: 65 }, (_, i) => ['p' + i, { title: 'x'.repeat(200) }]));
  const header = {
    name: 'idempotency-key',
    in: 'header',
    required: true,
    description: 'Use a quoted Structured Field string.',
    example: '"review-1"',
  };
  const entry = {
    operationId,
    'x-action': action,
    'x-exposure': exposure,
    'x-required-actions': requiredActions,
    'x-required-exposures': requiredExposures,
  };
  let visible = true;
  const account = agentAccount();
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    ...account,
    topics: ['api'],
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      const url = new URL(request.url);
      const post =
        url.searchParams.get('view') === 'index'
          ? entry
          : { ...entry, parameters: [header], requestBody: { schema: { $ref: '#/components/schemas/Input' } } };
      return Response.json({
        paths: visible ? { [path]: { post } } : {},
        components: { schemas: { Input: { required: ['sessionId'], properties } } },
      });
    }) as typeof fetch,
  });
  const summary = { method: 'POST', operationId, path, action, exposure, requiredActions, requiredExposures };
  expect(await agent.call('rezics_operations', { query: 'archive progress' })).toEqual({
    items: [summary],
    nextOffset: null,
  });
  expect(await agent.call('rezics_operation', { operationId })).toMatchObject({
    ...summary,
    parameters: [{ name: header.name, location: 'header', description: header.description, example: header.example }],
  });
  const request = { operationId, section: ['requestBody', 'schema', '@schema', 'required'] };
  expect(await agent.call('rezics_operation', request)).toMatchObject({ value: ['sessionId'] });
  const fields = { operationId, section: ['requestBody', 'schema', '@schema', 'properties'] };
  expect(await agent.call('rezics_operation', fields)).toMatchObject({ keyCount: 65, nextKeyOffset: 64 });
  expect(await agent.call('rezics_operation', { ...fields, keyOffset: 64 })).toMatchObject({
    keys: ['p64'],
    nextKeyOffset: null,
  });
  visible = false;
  await expect(agent.call('rezics_operation', request)).rejects.toThrow('unavailable');
  expect(requests.map((req) => req.url)).toEqual([
    'https://kernel.test/v1/openapi.json?view=index',
    ...Array(5).fill(`https://kernel.test/v1/openapi.json?operationId=${operationId}`),
  ]);
  for (const req of requests) {
    expect(req.method).toBe('GET');
    expect(req.redirect).toBe('error');
    expect(req.headers.get('authorization')).toBe('Bearer ' + account.token);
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
