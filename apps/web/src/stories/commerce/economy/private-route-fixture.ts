import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';

/** Retain the real route guard, viewer and CSRF checks. Only answer this story's synthetic reads and writes. */
export function preparePrivateRoute(
  answer: (path: string, request: Request) => Response | undefined | Promise<Response | undefined>,
) {
  const release = prepareStoryServerRequests();
  const original = globalThis.fetch;
  const recorded = new Proxy(original, {
    async apply(target, _receiver, [input, init]: [RequestInfo | URL, RequestInit?]) {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.origin !== storyKernelOrigin) return target(input, init);
      const request = new Request(input instanceof Request ? input.clone() : input, init);
      if (request.headers.has('authorization')) {
        const result = await answer(url.pathname, request);
        if (result) return result;
      }
      return target(input, init);
    },
  });
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = original;
    release();
  };
}
