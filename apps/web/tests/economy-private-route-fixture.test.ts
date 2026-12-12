import { expect, test } from 'bun:test';
import { storyKernelOrigin } from '../.storybook/kernel-origin';
import { preparePrivateRoute } from '../src/stories/commerce/economy/private-route-fixture';

test('private stories inspect only authorized Kernel requests and preserve unhandled writes for the recorded route', async () => {
  const original = globalThis.fetch;
  const recorded = new Proxy(original, {
    async apply(_target, _receiver, [input, init]: [RequestInfo | URL, RequestInit?]) {
      const request = new Request(input, init);
      return Response.json({ path: new URL(request.url).pathname, body: await request.text() });
    },
  });
  globalThis.fetch = recorded;
  const inspected: string[] = [];
  const release = preparePrivateRoute(async (path, request) => {
    inspected.push(path);
    if (request.method === 'POST') await request.json();
    if (path === '/handled') return new Response('handled');
  });
  try {
    const headers = { authorization: 'Bearer story' };
    const body = JSON.stringify({ resources: [{ type: 'access.account', id: 'story-viewer' }] });
    const input = new Request(storyKernelOrigin + '/v1/viewerActions', { method: 'POST', body });
    const response = await fetch(input, { headers });
    expect(await response.json()).toEqual({ path: '/v1/viewerActions', body });
    expect(await (await fetch(new URL('/handled', storyKernelOrigin), { headers })).text()).toBe('handled');
    await fetch(new URL('/anonymous', storyKernelOrigin));
    await fetch(new URL('https://outside.invalid/other'), { headers });
    expect(inspected).toEqual(['/v1/viewerActions', '/handled']);
  } finally {
    release();
    const restored = globalThis.fetch;
    globalThis.fetch = original;
    expect(restored).toBe(recorded);
  }
});
