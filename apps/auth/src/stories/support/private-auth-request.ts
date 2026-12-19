import { env } from 'cloudflare:workers';
import { prepareStoryServerRequests, requestForStory } from '../../../../../scripts/storybook/react-start';

function setStoryBinding(target: object, key: string, value: string) {
  const previous = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
  return () => {
    if (previous) Object.defineProperty(target, key, previous);
    else Reflect.deleteProperty(target, key);
  };
}

/** Give the mounted Auth page a same-origin request and the native response bounds used by its fixture. */
export function preparePrivateAuthStoryRequest(path: string) {
  const origin = window.location.origin;
  const releaseRequests = prepareStoryServerRequests(() => {
    const request = requestForStory(new URL(path, origin), { method: 'POST', credentials: 'omit' });
    request.headers.set('Origin', origin);
    return request;
  });
  const restoreOrigin = setStoryBinding(globalThis, '__AUTH_ORIGIN__', '');
  const restoreConfig = setStoryBinding(env, 'AUTH_SECURITY_SCOPE_CONFIGURATION', 'native-no-catalogue');
  return () => {
    restoreConfig();
    restoreOrigin();
    releaseRequests();
  };
}
