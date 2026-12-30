import {
  requestForStory,
  runStorySessionReadFixture,
  storyAccountId,
  storyServerOrigin,
  storySessionCsrfToken,
} from './react-start';
import { storyKernelOrigin as kernelOrigin } from './kernel-origin';
import type { VideoRequest } from '@rezics/definitions/video';
import type { SavedEditions } from '../src/narrata/saved-editions';
const runtime = globalThis as typeof globalThis & { __rezicsStoryFetchInstalled?: boolean };
let reportPreview = false;

export function setStoryReportPreview(enabled: boolean) {
  reportPreview = enabled;
}

/** Replay only the selected same-origin reads and the recorded kernel. */
export function createStoryFetch(liveFetch: typeof fetch, recordedFetch?: typeof fetch): typeof fetch {
  // The browser bridge is imported by routes that also appear in the recorded fixture graph.
  // Wait for the first kernel request so those modules can finish initialization.
  let kernelFetch = recordedFetch;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin === kernelOrigin) {
      if (!kernelFetch) {
        const { createStoryRecordedKernelFetch } = await import('../src/kernel/fake');
        kernelFetch ??= createStoryRecordedKernelFetch();
      }
      return kernelFetch(input, init);
    }
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    // The shared gallery thumbnail reader batches visible works independently of the selected player.
    if (url.origin === window.location.origin && url.pathname === '/media/video/api/summaries' && method === 'POST') {
      const request = requestForStory(input instanceof Request ? input : url, init);
      const { targets } = (await request.json()) as VideoRequest['summaries'];
      const { trailerStream } = await import('../src/stories/support/video-reader');
      request.signal.throwIfAborted();
      const { tracks, featured, label, chapters, chapterPreview, ...summary } = trailerStream.source;
      return Response.json({
        items: targets.map(({ reference }) => ({
          summary: reference.subjectId === summary.subjectId ? summary : null,
          nextCursor: null,
        })),
      });
    }
    if (url.origin === window.location.origin && url.pathname === '/media/video/api/resolve' && method === 'POST') {
      init?.signal?.throwIfAborted();
      return Response.json({ sources: [], watch: [], nextCursor: null, blocked: false });
    }
    if (
      url.origin !== window.location.origin ||
      (url.pathname !== '/api/search/suggestions' &&
        url.pathname !== '/api/search/trending' &&
        url.pathname !== '/api/narrata/saves' &&
        url.pathname !== '/api/catalogue/identity-intake' &&
        url.pathname !== '/media/avatar-upload-advice') ||
      method.toUpperCase() !== 'GET'
    )
      return liveFetch(input, init);
    const request = requestForStory(input instanceof Request ? input : url, init);
    request.signal.throwIfAborted();
    if (url.pathname === '/api/narrata/saves') {
      // Library and Continue share this reader's empty interactive save list.
      if (!request.headers.get('cookie') || request.headers.get('x-rezics-reader') !== storyAccountId())
        return new Response(null, { status: 401 });
      return Response.json({
        before: null,
        items: [],
        usedBytes: 0,
        maxBytes: 1048576,
        usedRecords: 0,
        maxRecords: 100,
        writable: true,
      } satisfies SavedEditions);
    }
    if (url.pathname === '/api/catalogue/identity-intake') {
      const { identityIntakeResponse } = await import('../src/features/catalogue/identity-intake-server');
      request.signal.throwIfAborted();
      return identityIntakeResponse(request, env);
    }
    if (url.pathname === '/media/avatar-upload-advice') {
      // Prepare the same request the site handler checks. No storage or upload route is installed.
      const [{ prepareSession }, { avatarUploadAdvice }, { problemResponse }] = await Promise.all([
        import('../src/session/request'),
        import('../src/media/reservation'),
        import('../src/media/kernel'),
      ]);
      request.signal.throwIfAborted();
      try {
        await prepareSession(request, env);
        request.signal.throwIfAborted();
        const response = await avatarUploadAdvice(request, { KERNEL_ORIGIN: kernelOrigin });
        request.signal.throwIfAborted();
        return response;
      } catch (error) {
        request.signal.throwIfAborted();
        return problemResponse(error);
      }
    }
    const respond =
      url.pathname === '/api/search/suggestions'
        ? (await import('../src/search/suggestions')).suggestionResponse
        : (await import('../src/search/trending')).trendingResponse;
    request.signal.throwIfAborted();
    const response = await respond(request, env);
    request.signal.throwIfAborted();
    return response;
  }) as typeof fetch;
}

if (typeof window !== 'undefined' && !runtime.__rezicsStoryFetchInstalled) {
  globalThis.fetch = createStoryFetch(globalThis.fetch.bind(globalThis));
  runtime.__rezicsStoryFetchInstalled = true;
}

const session = {
  signedIn: async () => {
    runStorySessionReadFixture();
    return { signedIn: true, subject: storyAccountId(), csrfToken: storySessionCsrfToken() };
  },
  credentialIfFresh: async () => ({
    status: 'active' as const,
    accessToken: 'recorded-story-token',
    subject: storyAccountId(),
    csrfToken: storySessionCsrfToken(),
  }),
  credential: async () => ({
    status: 'active' as const,
    accessToken: 'recorded-story-token',
    subject: storyAccountId(),
    csrfToken: storySessionCsrfToken(),
  }),
};

export const env = {
  KERNEL_ORIGIN: kernelOrigin,
  PUBLIC_ORIGIN: 'https://rezics.example',
  AUTH_ISSUER: 'https://auth.example.test',
  API_RESOURCE: 'https://kernel.local',
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'storybook',
  WEBSITE_CLIENT_KEY: '{}',
  COLLECTION_FILTERS: 'true',
  get TURNSTILE_SITE_KEY() {
    // Cloudflare's public test sitekey for the recorded report dialog.
    return reportPreview ? '1x00000000000000000000AA' : undefined;
  },
  get SITE_ORIGINS() {
    return storyServerOrigin();
  },
  SESSIONS: {
    idFromName: (name: string) => name,
    get: () => session,
  },
} as unknown as Record<string, never>;
