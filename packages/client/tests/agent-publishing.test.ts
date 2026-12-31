import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';
import { agentToken } from './agent-token.ts';

test('a publisher is host-bound, retries the same document across processes and stops on withdrawal', async () => {
  const id = () => Bun.randomUUIDv7();
  const executor = id();
  const token = agentToken(executor);
  const publishingAs = { accountId: id(), grantId: id() };
  const authorId = publishingAs.accountId;
  const placeId = id();
  const threadId = id();
  const parentId = id();
  const postId = id();
  const input = {
    authorId,
    placeId,
    permissionConfirmed: true,
    destination: { kind: 'reply', threadId, parentId },
    key: crypto.randomUUID(),
    text: 'First line\nSecond line',
  };
  const sent: string[] = [];
  let status = 'active';
  const origin = 'https://kernel.test';
  const fetcher = (async (url, init) => {
    const request = new Request(url, init);
    expect(request.headers.get('authorization')).toBe('Bearer ' + token);
    if (request.method === 'GET') {
      expect(request.url).toBe(origin + '/v1/accounts/' + authorId + '/publishing-grants/' + publishingAs.grantId);
      return Response.json({
        grant: {
          ...publishingAs,
          recipient: { kind: 'account', id: executor },
          actions: ['post:create'],
          placeId,
          threadId,
          status,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      });
    }
    expect(request.url).toBe(origin + '/v1/threads/' + threadId + '/posts');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
    sent.push(await request.text());
    return Response.json(
      { post: { id: postId, threadId, authorId, parentId, publishedByDelegate: true } },
      { status: 201 },
    );
  }) as typeof fetch;
  const options = {
    origin,
    accountId: executor,
    token: async () => token,
    fetch: fetcher,
    topics: ['publishing'] as const,
  };
  const run = () => rezicsAgent({ ...options, publishingAs, access: 'publish' });
  await expect(rezicsAgent({ ...options, access: 'publish' }).call('discussion_publish', input)).rejects.toThrow(
    'disabled',
  );
  await expect(rezicsAgent({ ...options, publishingAs }).call('discussion_publish', input)).rejects.toThrow('disabled');
  const capabilities = await run().call('rezics_capabilities', { tool: 'discussion_publish' });
  expect(capabilities).toMatchObject({
    access: 'publish',
    operations: ['publishing_grant.get', 'thread.create', 'post.create'],
  });
  expect(JSON.stringify(capabilities)).not.toContain(publishingAs.grantId);
  expect(JSON.stringify(await run().call('publishing_scope', {}))).not.toContain(publishingAs.grantId);
  await expect(run().call('discussion_publish', { ...input, permissionConfirmed: false })).rejects.toThrow();
  await expect(run().call('discussion_publish', { ...input, authorId: executor })).rejects.toThrow();
  await expect(run().call('discussion_publish', { ...input, grantId: id() })).rejects.toThrow();
  await expect(
    run().call('discussion_publish', { ...input, destination: { ...input.destination, threadId: id() } }),
  ).rejects.toThrow();
  expect(sent).toHaveLength(0);
  for (let i = 0; i < 2; i++) {
    expect(await run().call('discussion_publish', input)).toMatchObject({ postId, authorId, threadId });
  }
  expect(sent[0]).toEqual(sent[1]);
  expect(JSON.parse(sent[0]!)).toMatchObject({ publishingAs, parentId });
  // The author token cannot replace the contributor's between grant lookup and submission.
  const attempts: string[] = [];
  const switched = rezicsAgent({
    ...options,
    publishingAs,
    access: 'publish',
    token: async () => (attempts.length ? agentToken(authorId) : token),
    fetch: (async (input, init) => {
      attempts.push(new Request(input, init).method);
      return fetcher(input, init);
    }) as typeof fetch,
  });
  await expect(switched.call('discussion_publish', input)).rejects.toThrow();
  expect(attempts).toEqual(['GET']);
  status = 'revoked';
  await expect(run().call('discussion_publish', input)).rejects.toThrow('unavailable');
  expect(sent).toHaveLength(2);
});
