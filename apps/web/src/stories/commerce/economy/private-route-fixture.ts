import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';

/** Retain the real route guard, viewer and CSRF checks. Only answer this story's synthetic reads and writes. */
export function preparePrivateRoute(
  answer: (
    path: string,
    request: Pick<Request, 'method' | 'headers' | 'json'>,
  ) => Response | undefined | Promise<Response | undefined>,
) {
  const release = prepareStoryServerRequests();
  const original = globalThis.fetch;
  const recorded = new Proxy(original, {
    async apply(target, _receiver, [input, init]: [RequestInfo | URL, RequestInit?]) {
      const url =
        typeof input === 'string'
          ? new URL(input, window.location.href)
          : input instanceof URL
            ? input
            : new URL(input.url);
      if (url.origin !== storyKernelOrigin) return target(input, init);
      const request = new Request(input, init);
      if (request.headers.has('authorization')) {
        // The recorded route still needs the body if this story declines the request.
        const result = await answer(url.pathname, request.clone());
        if (result) return result;
      }
      return target(request);
    },
  });
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = original;
    release();
  };
}
