export { storyAccountId } from '../src/kernel/fake/identities';

type Visitor = 'Signed In' | 'Signed Out';
type StoryContext = { visitor: Visitor; url: string; accountId?: string | undefined };

type StoryGlobals = typeof globalThis & { __rezicsStoryContext?: StoryContext };

const defaultCsrfToken = 'story-csrf-token';
const serverRequestCsrfToken = 'AAAAAAAAAAAAAAAAAAAAAA';
let simulateServerRequests: { fallbackRequest: (() => Request) | undefined } | undefined;
let activeServerRequest: Request | undefined;
let beforeSessionRead: (() => void) | undefined;

/** Let a mounted page fixture control the recorded session worker's read outcome. */
export function prepareStorySessionReads(read: () => void): () => void {
  beforeSessionRead = read;
  return () => {
    if (beforeSessionRead === read) beforeSessionRead = undefined;
  };
}

export function runStorySessionReadFixture(): void {
  beforeSessionRead?.();
}

/** Opt in to the browser request method, headers and CSRF session for a mounted page fixture. */
export function prepareStoryServerRequests(fallbackRequest?: () => Request): () => void {
  const fixture = { fallbackRequest };
  simulateServerRequests = fixture;
  return () => {
    if (simulateServerRequests === fixture) simulateServerRequests = undefined;
  };
}

export function storySessionCsrfToken(): string {
  return simulateServerRequests ? serverRequestCsrfToken : defaultCsrfToken;
}

export function storyServerOrigin(): string | undefined {
  return simulateServerRequests ? window.location.origin : undefined;
}

export function setStoryRequestContext(context: StoryContext): void {
  (globalThis as StoryGlobals).__rezicsStoryContext = context;
}

// A browser drops Cookie when constructing a Request. Only local server-function requests
// carry this metadata. Explicitly built network requests still use the native constructor.
const storyRequest = Symbol.for('rezics.storybook.server-request');
const copyAdapter = Symbol.for('rezics.storybook.request-copy-adapter');
type StoryRequest = Request & { [storyRequest]?: true };

function supportServerRequestCopies() {
  if (typeof window === 'undefined') return;
  const NativeRequest = globalThis.Request;
  if (Reflect.get(NativeRequest, copyAdapter)) return;
  const Adapter = new Proxy(NativeRequest, {
    construct(target, args, newTarget) {
      const copy = Reflect.construct(target, args, newTarget) as Request;
      const source: StoryRequest | undefined = args[0];
      if (source?.[storyRequest] && args[1] === undefined) {
        return withStoryHeaders(copy, new Headers(source.headers), source.headers.get('cookie'));
      }
      return copy;
    },
    get(target, key, receiver) {
      return key === copyAdapter ? true : Reflect.get(target, key, receiver);
    },
  });
  globalThis.Request = Adapter;
}

function withStoryHeaders(request: Request, headers: Headers, cookie: string | null): Request {
  // Browser Request guards strip Cookie. Keep this server-only observation local,
  // including when a reader clones the request for a fresh session preparation.
  Object.defineProperty(request, storyRequest, { value: true });
  const getHeader = headers.get.bind(headers);
  Object.defineProperty(headers, 'get', {
    value: (name: string) => (name.toLowerCase() === 'cookie' ? cookie : getHeader(name)),
  });
  const clone = request.clone.bind(request);
  Object.defineProperty(request, 'headers', { value: headers });
  Object.defineProperty(request, 'clone', {
    value: () => withStoryHeaders(clone() as Request, new Headers(headers), headers.get('cookie')),
  });
  return request;
}

export function requestForStory(input?: RequestInfo | URL, init?: RequestInit): Request {
  supportServerRequestCopies();
  const storyContext = (globalThis as StoryGlobals).__rezicsStoryContext;
  const page = new URL(storyContext?.url ?? window.location.href, window.location.origin);
  const target = input instanceof Request ? input : new URL(input === undefined ? page.href : String(input), page);
  const credentials = init?.credentials ?? (input instanceof Request ? input.credentials : undefined);
  const request = new Request(target, init);
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  // Browsers strip the synthetic Origin while constructing the server-only request.
  const origin = new Headers(init?.headers).get('origin');
  if (origin !== null) headers.set('origin', origin);
  if (!headers.has('host')) headers.set('host', url.host);
  if (!headers.has('x-forwarded-proto')) headers.set('x-forwarded-proto', url.protocol.slice(0, -1));
  if (input !== undefined && !headers.has('referer'))
    headers.set('referer', request.referrer && request.referrer !== 'about:client' ? request.referrer : page.href);
  const cookie =
    headers.get('cookie') ??
    (storyContext?.visitor === 'Signed In' && credentials !== 'omit'
      ? `__Host-rezics_session=${'a'.repeat(43)}`
      : null);
  return withStoryHeaders(request, headers, cookie);
}

/** The story route handlers run in the browser against the Storybook request context. */
export function createServerFn({ method = 'GET' }: { method?: 'GET' | 'POST' } = {}) {
  let validate: ((input: unknown) => unknown) | undefined;
  const chain = {
    validator(next: (input: unknown) => unknown) {
      validate = next;
      return chain;
    },
    handler<T extends (...args: never[]) => unknown>(handler: T): T {
      return ((input?: unknown) => {
        const supplied = input as { headers?: HeadersInit; signal?: AbortSignal } | undefined;
        const fixtureSession = beforeSessionRead;
        const previous = activeServerRequest;
        let result: unknown;
        try {
          if (simulateServerRequests) {
            const headers = new Headers(supplied?.headers);
            if (method === 'POST') headers.set('Origin', window.location.origin);
            activeServerRequest = requestForStory(undefined, { method, headers, signal: supplied?.signal ?? null });
          }
          if (validate && input && typeof input === 'object' && 'data' in input) {
            result = handler({ ...input, data: validate(input.data) } as never);
          } else {
            result = handler((input ?? {}) as never);
          }
        } finally {
          // Each handler captures its own Request before awaiting session or network work.
          activeServerRequest = previous;
        }
        return Promise.resolve(result).then((value) => {
          const context = (globalThis as StoryGlobals).__rezicsStoryContext;
          // Label read envelopes carry CSRF too; preserve their page-state discriminant.
          if (
            value &&
            typeof value === 'object' &&
            (('labels' in value && 'operations' in value) || ('label' in value && 'entries' in value))
          )
            return value;
          if (
            context &&
            value &&
            typeof value === 'object' &&
            'subject' in value &&
            (value.subject === null || typeof value.subject === 'string') &&
            'state' in value &&
            (value.state === 'signed-in' || value.state === 'signed-out' || value.state === 'unavailable') &&
            'csrfToken' in value
          ) {
            // An explicit worker outage must reach the real route guard.
            if (fixtureSession && value.state === 'unavailable') return value;
            return {
              ...value,
              state: context.visitor === 'Signed In' ? 'signed-in' : 'signed-out',
              csrfToken: context.visitor === 'Signed In' ? storySessionCsrfToken() : null,
            };
          }
          return value;
        });
      }) as unknown as T;
    },
  };
  return chain;
}

/** Use the client implementation of isomorphic functions while Storybook renders in a browser. */
export function createIsomorphicFn() {
  let clientHandler: (...args: never[]) => unknown = () => undefined;
  const client = ((...args: never[]) => clientHandler(...args)) as (...args: never[]) => unknown;
  const chain = {
    server(_handler: (...args: never[]) => unknown) {
      return chain;
    },
    client(handler: (...args: never[]) => unknown) {
      clientHandler = handler;
      return client;
    },
  };
  return chain;
}

export function getRequest(): Request {
  // Some application handlers read the browser fixture after asynchronous preparation.
  return activeServerRequest ?? simulateServerRequests?.fallbackRequest?.() ?? requestForStory();
}

export function getRequestHeader(name: string): string | null {
  return getRequest().headers.get(name);
}

// Browser stories have no HTTP response to read or mutate.
export function getResponseHeader(_name: string): undefined {
  return undefined;
}

export function setResponseHeader(_name: string, _value: string): void {}

export function setResponseStatus(_status: number, _statusText?: string): void {}

export function getResponseStatus(): number {
  return 200;
}

/** Story handlers execute locally against the fake, including server-only transports. */
export function createServerOnlyFn<T extends (...args: never[]) => unknown>(handler: T): T {
  return handler;
}
