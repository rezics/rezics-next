import { expect, test } from 'bun:test';
import type { CrossMediaSeedResult } from '../../services/importer/src/dev-fixtures/seed/cross-media-seed.ts';
import { GLOBAL_CONTEXT } from '../../services/importer/src/dev-fixtures/seed/ordinary-owner-grants.ts';
import { createDevelopmentShowcaseClient, seedDevelopmentCommunity } from './showcase-community.ts';

const accountId = '20000000-0000-7000-8000-000000000001';
const subjectId = '10000000-0000-7000-8000-000000000001';
const threadId = '40000000-0000-7000-8000-000000000001';
const postId = '50000000-0000-7000-8000-000000000001';
const revisionId = '60000000-0000-7000-8000-000000000001';
const sha256 = 'a'.repeat(64);

const imported = {
  readings: [
    {
      source: 'vndb',
      externalId: 'v2002',
      selection: 'selected',
      route: '202',
      subject: { subject: { id: subjectId } },
    },
  ],
  workLinks: [{ source: { provider: 'vndb', externalId: 'v2002', subject: { subjectId, route: '202' } } }],
} as unknown as Pick<CrossMediaSeedResult, 'readings' | 'workLinks'>;

class MemoryJournal {
  readonly actions = new Map<string, { body: string; idempotencyKey: string; state: string }>();

  prepareAction(key: string, body: unknown, idempotencyKey: string): unknown {
    const prior = this.actions.get(key);
    if (prior) return JSON.parse(prior.body) as unknown;
    this.actions.set(key, { body: JSON.stringify(body), idempotencyKey, state: 'prepared' });
    return body;
  }
  action(key: string) {
    const prior = this.actions.get(key);
    return prior ? { idempotency_key: prior.idempotencyKey } : null;
  }
  acknowledgeAction(key: string) {
    this.actions.get(key)!.state = 'acknowledged';
  }
  refuseAction(key: string) {
    this.actions.get(key)!.state = 'refused';
  }
}

test('the authored Global discussion resumes unknown delivery and repeated seed without duplicate effects', async () => {
  const journal = new MemoryJournal();
  const actor = { accountId, clientId: 'rezics-dev-showcase' };
  const response = {
    thread: {
      id: threadId,
      placeId: GLOBAL_CONTEXT,
      kind: 'discussion',
      authorId: accountId,
      availability: 'available',
      visibility: 'published',
      firstPost: {
        id: postId,
        revisionId,
        sha256,
        authorId: accountId,
        licence: 'CC-BY-4.0',
        subjectIds: [subjectId],
      },
    },
  };
  const commands: { key: string; body: unknown }[] = [];
  let effects = 0;
  let publicReads = 0;
  const fetcher: typeof fetch = async (request, init) => {
    const url = new URL(String(request));
    const headers = new Headers(init?.headers);
    if (init?.method === 'GET') {
      expect(url.pathname).toBe(`/v1/threads/${threadId}`);
      expect(headers.has('authorization')).toBe(false);
      publicReads++;
      return Response.json(response);
    }

    expect(init?.method).toBe('POST');
    expect(url.pathname).toBe('/v1/threads');
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('authorization')).toBe('Bearer showcase-token');
    const key = JSON.parse(headers.get('idempotency-key') ?? 'null') as string;
    if (!commands.some((entry) => entry.key === key)) effects++;
    commands.push({ key, body: JSON.parse(String(init?.body)) as unknown });
    if (commands.length === 1) throw new Error('connection closed after commit');
    return Response.json(response, { status: 201 });
  };
  const client = createDevelopmentShowcaseClient({
    origin: 'http://kernel.test',
    actor,
    credential: { keyId: 'credential-1' },
    tokenProvider: async () => 'showcase-token',
    journal,
    fetch: fetcher,
  });

  const input = { result: imported, actor, client };
  expect(await seedDevelopmentCommunity(input)).toMatchObject({
    state: 'unknown_delivery',
    operation: 'thread.create',
  });
  const resumed = await seedDevelopmentCommunity(input);
  const repeated = await seedDevelopmentCommunity(input);
  expect(resumed).toEqual({
    state: 'published',
    source: { provider: 'vndb', externalId: 'v2002', subjectId },
    placeId: GLOBAL_CONTEXT,
    thread: { threadId, postId, revisionId, sha256 },
  });
  expect(repeated).toEqual(resumed);
  expect(effects).toBe(1);
  expect(publicReads).toBe(2);
  expect(commands).toHaveLength(3);
  for (const command of commands) {
    expect(command).toEqual(commands[0]!);
    expect(command.key).toBe('local-showcase-subject-discussion:' + subjectId);
    expect(command.body).toMatchObject({
      placeId: GLOBAL_CONTEXT,
      subjectId,
      licence: 'CC-BY-4.0',
      visibility: 'published',
    });
  }
});

test('a refused discussion command stops before public readback, and a missing source performs no request', async () => {
  const journal = new MemoryJournal();
  const actor = { accountId, clientId: 'rezics-dev-showcase' };
  const refusedClient = createDevelopmentShowcaseClient({
    origin: 'http://kernel.test',
    actor,
    credential: { keyId: 'credential-1' },
    tokenProvider: async () => 'showcase-token',
    journal,
    fetch: async () => Response.json({ code: 'forbidden' }, { status: 403 }),
  });
  const refused = await seedDevelopmentCommunity({ result: imported, actor, client: refusedClient });
  expect(refused).toMatchObject({ state: 'refused', operation: 'thread.create', code: 'http-403' });

  const missing = await seedDevelopmentCommunity({
    result: { readings: [], workLinks: [] } as Pick<CrossMediaSeedResult, 'readings' | 'workLinks'>,
    actor,
    client: {
      read: async () => {
        throw new Error('no request expected');
      },
      command: async () => {
        throw new Error('no request expected');
      },
    },
  });
  expect(missing).toEqual({ state: 'missing_source', operation: 'vndb:v2002' });

  const stale = await seedDevelopmentCommunity({
    result: {
      ...imported,
      workLinks: [{ source: { provider: 'vndb', externalId: 'v2002', subject: { subjectId: postId, route: '202' } } }],
    } as unknown as Pick<CrossMediaSeedResult, 'readings' | 'workLinks'>,
    actor,
    client: {
      read: async () => {
        throw new Error('no request expected');
      },
      command: async () => {
        throw new Error('no request expected');
      },
    },
  });
  expect(stale).toEqual({ state: 'missing_source', operation: 'vndb:v2002' });
});
