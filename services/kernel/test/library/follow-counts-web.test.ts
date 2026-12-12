import { expect, test } from 'bun:test';

test('an old Follow receipt stays exact after Unfollow while private reads and counts show the current edge', async () => {
  const { createKernelClient } = await import('@rezics/client');
  const { readFollowRecord, writeFollowRecord } = await import('../../../../apps/web/src/library/follow-records.ts');
  const { createFollowCountsDriver } = await import('./support/follow-counts-driver.ts');
  const native = await createFollowCountsDriver();
  try {
    const { follower, target, manager } = await native.fixture('person');
    const authorization = `Bearer ${follower.credential}`;
    const followPath = `/v1/follows/${target.targetId}`;
    const countPath = `/v1/followCounts/${target.targetType}/${target.targetId}`;
    const intent = { targetId: target.targetId, following: true, idempotencyKey: crypto.randomUUID() };
    const removal = { ...intent, following: false, idempotencyKey: crypto.randomUUID() };
    const receipts: unknown[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: Object.assign(
        async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
          const request = new Request(input, init);
          const url = new URL(request.url);
          expect(url.pathname).toBe(followPath);
          expect(request.headers.get('authorization')).toBe(authorization);
          const method = request.method;
          const key = method === 'PUT' ? intent.idempotencyKey : method === 'DELETE' ? removal.idempotencyKey : null;
          if (key !== null) expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
          const response = await native.request(follower.credential, url.pathname + url.search, {
            method,
            headers: request.headers,
            ...(request.body ? { body: await request.text() } : {}),
          });
          if (method === 'PUT' && response.status === 200) {
            receipts.push(await response.clone().json());
            if (receipts.length === 1) throw new TypeError('Follow response lost after native commit');
          }
          return response;
        },
        { preconnect: fetch.preconnect },
      ),
    });
    const read = () => readFollowRecord(client, target.targetId, authorization);
    const write = (command: typeof intent) =>
      writeFollowRecord(
        client,
        new Request('https://web.test/action', { method: 'POST', headers: { authorization } }),
        {},
        command,
      );

    expect(await read()).toEqual({ state: 'ready', following: false });
    expect(await write(intent)).toEqual({ ok: false, reason: 'unavailable' });
    expect(receipts).toHaveLength(1);
    const originalReceipt = receipts[0];
    expect(originalReceipt).toMatchObject({ follow: { targetId: target.targetId, state: 'following' } });
    const followed = (await native.inspect(follower, target)).source;
    expect(followed?.state).toBe('following');

    expect(await write(intent)).toEqual({ ok: true, following: true });
    expect(receipts).toEqual([originalReceipt, originalReceipt]);
    expect((await native.inspect(follower, target)).source).toEqual(followed);
    await native.reconcile(follower, target);
    const followedCount = await native.request(manager.credential, countPath);
    expect(followedCount.status).toBe(200);
    expect(await followedCount.json()).toEqual({ ...target, followerCount: 1 });

    expect(await write(removal)).toEqual({ ok: true, following: false });
    const unfollowed = (await native.inspect(follower, target)).source;
    expect(unfollowed?.state).toBe('unfollowed');
    expect(await write(intent)).toEqual({ ok: true, following: true });
    expect(receipts).toEqual([originalReceipt, originalReceipt, originalReceipt]);
    expect(await read()).toEqual({ state: 'ready', following: false });
    expect((await native.inspect(follower, target)).source).toEqual(unfollowed);

    await native.reconcile(follower, target);
    const unfollowedCount = await native.request(manager.credential, countPath);
    expect(unfollowedCount.status).toBe(200);
    expect(await unfollowedCount.json()).toEqual({ ...target, followerCount: 0 });
    const outgoingCount = await native.request(follower.credential, '/v1/followCounts/outgoing');
    expect(outgoingCount.status).toBe(200);
    expect(await outgoingCount.json()).toEqual({ followingCount: 0 });
  } finally {
    await native.close();
  }
}, 240_000);
