import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { prepareZoneDirectoryStory } from '../../kernel/fake/zone-directory';
import { discoveryRealm } from '../realms/directory/discovery/fixtures';

export function prepareDirectories() {
  const release = prepareZoneDirectoryStory();
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    if (
      url.origin === storyKernelOrigin &&
      url.pathname === '/v1/realms/discovery' &&
      request.method === 'GET' &&
      !request.headers.has('authorization')
    ) {
      return Response.json({ realms: [discoveryRealm], next: null });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}
