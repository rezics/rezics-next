import { afterAll, expect, mock, test } from 'bun:test';
import { createKernelClient, type KernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000091';
const viewerId = '0192f3a0-6c1e-7b2a-9d4e-000000000092';
let client: KernelClient;
let request: Request;
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({ ...start, getRequest: () => request }));
const session = { ...(await import('../src/session/request')) };
mock.module('../src/session/request', () => ({
  ...session,
  prepareSession: async () => undefined,
  viewerCredential: (current: Request) => current.headers.get('authorization'),
  sessionSubject: () => viewerId,
}));
const kernel = { ...(await import('../src/kernel/client')) };
mock.module('../src/kernel/client', () => ({ ...kernel, kernelClient: () => client }));
const { realmPublicationControl } = await import('../src/community/realm-community/publication-controls-server');
afterAll(() => mock.restore());

const policy = {
  intervalSeconds: 45,
  retryAt: null,
  nextEligibleAt: null,
  canChange: true,
  exempt: true,
  admissionState: 'ready',
  retryAfterSeconds: 0,
};

test('only the original exact PUT body acknowledges; malformed/opposite results never trigger readback', async () => {
  for (const body of [policy, { ...policy, intervalSeconds: 300 }, {}, { policy }]) {
    const calls: Request[] = [];
    client = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        calls.push(new Request(input, init));
        return Response.json(body);
      }) as typeof fetch,
    });
    request = new Request('https://web.test', { headers: { authorization: 'Bearer original' } });
    const result = await realmPublicationControl({
      data: { placeId, viewerId, kind: 'discussion', operation: 'set-slow-mode', intervalSeconds: 45, key: placeId },
    });
    expect(result.value.kind).toBe(body === policy ? 'applied' : 'unknown');
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe(`/v1/publication-places/${placeId}/slow-mode`);
    expect(url.searchParams.get('kind')).toBe('discussion');
    expect(calls[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(placeId));
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer original');
  }
});

test('the installed reader preserves pending and a nonpreset policy', async () => {
  const pendingPolicy = { ...policy, exempt: false, canChange: false, admissionState: 'pending' };
  client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const native = new Request(input, init);
      expect(native.method).toBe('GET');
      expect(native.headers.get('authorization')).toBe('Bearer ordinary');
      expect(new URL(native.url).searchParams.get('kind')).toBe('review');
      return Response.json(pendingPolicy);
    }) as typeof fetch,
  });
  request = new Request('https://web.test', { headers: { authorization: 'Bearer ordinary' } });
  expect(
    await realmPublicationControl({ data: { placeId, viewerId, kind: 'review', operation: 'read-slow-mode' } }),
  ).toEqual({ operation: 'read-slow-mode', value: { kind: 'available', policy: pendingPolicy } });
});
