import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent } from '@rezics/client/agent';
import { emptyReadingPlan } from '@rezics/operations/reading-choice';
import { json } from './recording-client.ts';

function paired(scopes: string[], reply: (request: Request) => Response) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    topics: ['reading', 'library'],
    access: 'publish',
    host: { authorize: () => true },
    personalSession: {
      origin: 'https://kernel.test',
      accountId: Bun.randomUUIDv7(),
      clientId: PERSONAL_AGENT_CLIENT_ID,
      sessionId: crypto.randomUUID(),
      expiresAt: Date.now() + 60_000,
      scopes,
      isActive: () => true,
      allows: (id) => personalAgentAllows(scopes, id),
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        sent.push(request);
        return reply(request);
      }) as typeof fetch,
    },
  });
  return { agent, sent };
}

test('a paired catalogue read needs no shelf grant and refuses private additions before the first request', async () => {
  const { agent, sent } = paired(['agent_subjects:read', 'agent_progress:read'], () =>
    json(200, { subjects: [], next: null }),
  );
  const { operations } = (await agent.call('rezics_capabilities', { tool: 'reading_choices' })) as {
    operations: string[];
  };
  expect(operations).toContain('subject.search');
  // Progress alone cannot supply a complete private source.
  expect(operations).not.toContain('progress_session.discovery');
  const query = { language: 'en', plan: emptyReadingPlan(), source: { kind: 'catalogue' } };
  for (const extra of [{ includeLibrary: true }, { source: { kind: 'stalled' } }, { source: { kind: 'next' } }])
    await expect(agent.call('reading_choices', { ...query, ...extra })).rejects.toThrow('host grant');
  expect(sent).toHaveLength(0);
  expect(await agent.call('reading_choices', query)).toMatchObject({ matches: [], next: null });
  expect(sent).toHaveLength(1);
  expect(new URL(sent[0]!.url).pathname).toBe('/v1/subjects:search');
});

test('Everything needs the Collection read while a selected book and personal catalogue facts do not', async () => {
  const scopes = ['agent_library:read', 'agent_progress:read', 'agent_subjects:read'];
  const { agent, sent } = paired(scopes, () => json(200, { subjects: [], next: null }));
  const input = { language: 'en', plan: emptyReadingPlan() };
  for (const kind of ['shelf', 'owned', 'planned'])
    await expect(agent.call('reading_choices', { ...input, source: { kind } })).rejects.toThrow('host grant');
  await expect(agent.call('library_book_candidates', { language: 'en' })).rejects.toThrow('disabled');
  await expect(agent.call('library_books', { language: 'en' })).rejects.toThrow('subjectId');
  expect(sent).toHaveLength(0);
  expect(
    await agent.call('reading_choices', { ...input, source: { kind: 'catalogue' }, includeLibrary: true }),
  ).toMatchObject({ matches: [] });
  expect(sent).toHaveLength(1);
  const full = paired([...scopes, 'agent_collections:read'], () => json(200, { records: [], next: null }));
  expect(await full.agent.call('library_book_candidates', { language: 'en' })).toMatchObject({ books: [] });
  expect(await full.agent.call('reading_choices', { ...input, source: { kind: 'shelf' } })).toMatchObject({
    matches: [],
  });
  expect(full.sent.map(({ url }) => new URL(url).searchParams.get('scope'))).toEqual(['everything', 'everything']);
});

test('a Collection designation grant never crosses into catalogue decisions with the same target ID', async () => {
  const id = Bun.randomUUIDv7();
  const change = { targetRevision: 4, revision: null, purpose: 'series' };
  const input = { id, key: crypto.randomUUID(), confirmed: true, change };
  const { agent, sent } = paired(['agent_collections:read', 'agent_collections:write'], (request) =>
    json(200, {
      targetRevision: 4,
      revision: request.method === 'GET' ? null : Bun.randomUUIDv7(),
      designation: request.method === 'GET' ? null : { purpose: 'series', issuer: { kind: 'global' } },
      canManage: true,
      purposes: ['series'],
    }),
  );
  expect(await agent.call('rezics_capabilities', { tool: 'collection_designation_put' })).toMatchObject({
    operations: ['collection_designation.put'],
  });
  await expect(agent.call('collection_designation_get', { source: 'subjects', id })).rejects.toThrow('grant');
  await expect(agent.call('collection_designation_put', { ...input, source: 'subjects' })).rejects.toThrow('grant');
  expect(sent).toHaveLength(0);
  expect(await agent.call('collection_designation_get', { id, source: 'collections' })).toMatchObject({
    revision: null,
  });
  expect(await agent.call('collection_designation_put', { ...input, source: 'collections' })).toMatchObject({
    designation: { purpose: 'series' },
  });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'PUT']);
  const path = '/v1/collections/' + id + '/designation';
  expect(sent.every((request) => new URL(request.url).pathname === path)).toBe(true);
});
