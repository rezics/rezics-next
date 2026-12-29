import { expect, test } from 'bun:test';
import { createBrowserVideoClient, createVideoClient, type VideoResponse } from '@rezics/client/video';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';

const origin = 'https://web.test';
const id = '01960000-0000-7000-8000-000000000001';
const context = '00000000-0000-8000-8000-000000000000';
const bytes = new Uint8Array([97, 98, 99]).buffer;
const part = {
  trackId: 2,
  index: 0,
  byteCount: bytes.byteLength,
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
};
const slot: VideoResponse['reserve']['slots'][number] = {
  part,
  url: '/media/video/upload/' + id + '/t2-0.m4s',
  mediaType: 'audio/mp4',
  confirmed: false,
};

test('a lost audio init acknowledgement reuses the original reservation and skips a second PUT', async () => {
  const sent: Request[] = [];
  let credentials = 0;
  const client = createVideoClient({
    origin,
    token: async () => 'binding-' + ++credentials,
    async fetch(url, init) {
      const request = new Request(url, init);
      sent.push(request);
      if (request.method === 'PUT') throw new Error('Lost confirmation');
      return Response.json({ slots: [{ ...slot, confirmed: sent.length === 3 }] });
    },
  });
  await client.upload(id, part, bytes);
  expect(sent.map((request) => request.url)).toEqual([
    origin + '/media/video/api/reserve',
    origin + slot.url,
    origin + '/media/video/api/reserve',
  ]);
  for (const request of sent) {
    expect(request.headers.get('authorization')).toBe('Bearer binding-1');
    expect(request.headers.has('x-csrf-token')).toBe(false);
    expect(request.credentials).toBe('omit');
    expect(request.redirect).toBe('error');
  }
  const key = sent[0]!.headers.get('idempotency-key');
  expect(key).toBeTruthy();
  expect(sent[2]!.headers.get('idempotency-key')).toBe(key);
  expect(await sent[2]!.json()).toEqual({ id, parts: [part] });
  expect(sent[1]!.method).toBe('PUT');
  expect(sent[1]!.headers.get('content-type')).toBe('audio/mp4');
  expect(await sent[1]!.arrayBuffer()).toEqual(bytes);
});

test('cancelling a batch while its bearer renews stops the pending seal before dispatch', async () => {
  const batch = new AbortController();
  const stopped = new Error('Batch cancelled');
  let dispatched = false;
  const client = createVideoClient({
    origin,
    async token() {
      batch.abort(stopped);
      return 'renewed';
    },
    async fetch() {
      dispatched = true;
      return Response.json({});
    },
  });
  const input = { id, revision: 2, counts: [{ trackId: 1, count: 4 }] };
  await expect(client.seal(input, { signal: batch.signal })).rejects.toBe(stopped);
  expect(dispatched).toBe(false);
});

test('host configuration and a returned slot cannot move an authorized upload to another destination', async () => {
  const sent: string[] = [];
  let current = slot;
  const authorizedFetch = async (url: string) => {
    sent.push(url);
    return Response.json({ slots: [current] });
  };
  for (const address of ['http://web.test', 'https://user@web.test', origin + '/media', origin + '?account=1'])
    expect(() => createVideoClient({ origin: address, authorizedFetch })).toThrow(TypeError);
  const client = createVideoClient({ origin, authorizedFetch });
  for (const invalid of [
    { ...slot, url: 'https://other.test' + slot.url },
    { ...slot, url: slot.url + '?token=1' },
    { ...slot, mediaType: 'text/vtt' },
    { ...slot, confirmed: true, part: { ...part, index: 3 } },
  ]) {
    current = invalid;
    await expect(client.upload(id, part, bytes)).rejects.toMatchObject({ code: 'invalid_slot' });
  }
  expect(sent).toEqual(Array(4).fill(origin + '/media/video/api/reserve'));
});

test('retiring the browser owner while reserving suppresses readback and the subsequent PUT', async () => {
  let csrf: string | null = 'first';
  const sent: RequestInit[] = [];
  const client = createBrowserVideoClient(
    () => csrf,
    async (_path, init) => {
      sent.push(init);
      csrf = null;
      return Response.json({ slots: [slot] });
    },
  );
  await expect(client.upload(id, part, bytes)).rejects.toMatchObject({ code: 'session_changed' });
  expect(sent).toHaveLength(1);
  expect(sent[0]!.mode).toBe('same-origin');
  expect(sent[0]!.credentials).toBe('same-origin');
  const headers = new Headers(sent[0]!.headers);
  expect(headers.get('x-csrf-token')).toBe('first');
  expect(headers.has('authorization')).toBe(false);
});

test('an applied work restriction returns its effect and leaves reconciliation to a deliberate policy read', async () => {
  const scope = { subjectId: id, context };
  const change = { ...scope, workRevision: 0, suspended: true, reason: 'Suspended by the rights holder' };
  const policy = { subjectId: id, workRevision: 1, workSuspended: true };
  const sent: Request[] = [];
  const client = createVideoClient({
    origin,
    async authorizedFetch(url, init) {
      sent.push(new Request(url, init));
      if (url.endsWith('/policy')) return Response.json(policy);
      return Response.json(
        {
          ...PROBLEMS.internal_error,
          code: 'internal_error',
          type: PROBLEM_TYPE_BASE + 'internal_error',
          request_id: crypto.randomUUID(),
          effect_status: 'applied',
        },
        { status: 500, headers: { 'content-type': 'application/problem+json', 'retry-after': '3' } },
      );
    },
  });
  const idempotencyKey = 'approved "hold"';
  await expect(client.restrict(change, { idempotencyKey })).rejects.toMatchObject({
    code: 'internal_error',
    effectStatus: 'applied',
    retryAfter: 3,
  });
  expect(sent).toHaveLength(1);
  expect(sent[0]!.url).toEqual(origin + '/media/video/api/restrict');
  expect(sent[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
  expect(await sent[0]!.json()).toEqual(change);
  expect(await client.policy(scope)).toEqual(policy);
  expect(sent[1]!.headers.has('idempotency-key')).toBe(false);
});
