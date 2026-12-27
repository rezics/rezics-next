import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests, storyAccountId } from '../../../../.storybook/react-start';

export const draftReader = '01a17a3a-20f5-72aa-9f14-f4cc56678189';
export const replacementReader = '01a17a3a-20f5-72aa-9f14-f4cc56678188';
export const refusedCreates: { reader: string; body: unknown }[] = [];

// Exposure normally resolves before the recorded routes. Scope both failures to this visit.
export function collectionCreationFixture(unavailable = false) {
  const release = prepareStoryServerRequests();
  refusedCreates.length = 0;
  const original = globalThis.fetch;
  const installed = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return original(input, init);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (unavailable && method === 'GET' && url.pathname === '/v1/platform/exposure')
      return Response.json({ code: 'unavailable' }, { status: 503 });
    if (method === 'POST' && url.pathname === '/v1/collections') {
      const request = new Request(input, init);
      if (!request.headers.has('authorization')) return new Response(null, { status: 401 });
      refusedCreates.push({ reader: storyAccountId(), body: await request.json() });
      return Response.json({ code: 'forbidden' }, { status: 403 });
    }
    return original(input, init);
  }) as typeof fetch;
  globalThis.fetch = installed;
  return () => {
    if (globalThis.fetch === installed) {
      globalThis.fetch = original;
      refusedCreates.length = 0;
    }
    release();
  };
}
