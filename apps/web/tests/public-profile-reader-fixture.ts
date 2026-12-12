import { mock } from 'bun:test';
import type { Window } from 'happy-dom';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import preferenceRecording from '../src/kernel/recorded/settings-preferences.json';

// Importing another test registers its mounted React roots and pending session gates in this suite.
// Use the story server adapter so the real reader validator, session preparation and cancellation run here.
const sessions = new Map([
  ['reader-a', 'a'.repeat(43)],
  ['reader-b', 'b'.repeat(43)],
]);
let preparedReader: string | null = null;

export function setReader(reader: 'reader-a' | 'reader-b' | null) {
  preparedReader = reader;
}

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest() {
    const { url, signal } = start.getRequest();
    const id = preparedReader && sessions.get(preparedReader);
    const headers = new Headers();
    if (id) headers.set('cookie', `__Host-rezics_session=${id}`);
    return new Request(url, { headers, signal });
  },
}));
mock.module('cloudflare:workers', () => ({
  env: {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'website',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (id: string) => id,
      get(id: string) {
        const subject = [...sessions].find(([, value]) => value === id)?.[0];
        return {
          credential: async () =>
            subject
              ? { status: 'active', subject, accessToken: `${subject}-access-token`, csrfToken: null }
              : { status: 'absent' },
        };
      },
    },
  },
}));

type PreferenceResult = { status: number; data?: unknown; error?: unknown; headers: Headers };
export const nativeReads: Array<{
  accountId: string;
  authorization: string;
  signal: AbortSignal;
  work: ReturnType<typeof Promise.withResolvers<PreferenceResult>>;
}> = [];
mock.module('../src/kernel/client', () => ({
  requestLocale: () => 'en',
  acceptLanguage: (locale: string) => locale,
  preparePrivatePage: () => {},
  hasKernelOrigin: () => false,
  configuredKernelOrigin: () => undefined,
  kernelClient: () => ({
    accounts: ({ accountId }: { accountId: string }) => ({
      preferences: {
        get({ headers, fetch }: { headers: { authorization: string }; fetch: { signal: AbortSignal } }) {
          const work = Promise.withResolvers<PreferenceResult>();
          nativeReads.push({ accountId, authorization: headers.authorization, signal: fetch.signal, work });
          return work.promise;
        },
      },
    }),
  }),
}));

export function installWindow(window: Window) {
  // This DOM has no image decoder. Keep images pending instead of treating its zero natural width as a failure.
  Object.defineProperty(window.HTMLImageElement.prototype, 'complete', { configurable: true, get: () => false });
  const values = {
    window,
    // The story server adapter wraps Request to preserve cookies on copies.
    Request: globalThis.Request,
    scrollTo: window.scrollTo.bind(window),
    document: window.document,
    navigator: window.navigator,
    location: window.location,
    HTMLElement: window.HTMLElement,
    HTMLAnchorElement: window.HTMLAnchorElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(values).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(values))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const releaseRequests = start.prepareStoryServerRequests();
  nativeReads.length = 0;
  return () => {
    releaseRequests();
    preparedReader = null;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  };
}

export function markCoversWithheld(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    if (
      (key === 'cover' || key === 'avatar') &&
      entry &&
      typeof entry === 'object' &&
      'media' in entry &&
      'variants' in entry
    )
      Object.assign(entry, { withheld: 'suitability' });
    markCoversWithheld(entry);
  }
}

export function result(suitability: 'blur' | 'show'): PreferenceResult {
  return {
    status: 200,
    data: {
      ...structuredClone(preferenceRecording),
      spoilerLevel: 0,
      suitability,
      reading: { ...preferenceRecording.reading, effective: { spoilerLevel: 0, suitability } },
    },
    headers: new Headers(),
  };
}

export async function settle() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
