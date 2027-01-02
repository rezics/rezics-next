import { companionPath } from '@rezics/account-sync/identity';
import { presenceResponse } from './presence/bridge.server';
import { companionRequest } from './account-sync/companion.server';
import { env, WorkerEntrypoint, WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { NonRetryableError } from 'cloudflare:workflows';
import { telegramCallback } from './session/telegram-callback.server';
import { authRequest } from './session/routes.ts';
import { nativeHandoffCompletePath } from './session/native-handoff';
import { prepareSession } from './session/request.ts';
import { cookie, clearCookie, SESSION_COOKIE, sessionStoreName, validId } from './session/cookies.ts';
import type { SessionEnv } from './session/client.ts';
import { sessionSubject } from './session/request.ts';
import { readSessionIdentity } from './session/state.ts';
import { desktopBookDownloadViewer, desktopBookDownloadViewerPath } from './session/desktop-book-download-viewer';
import {
  carriesSession,
  csrfTokenFromRequest,
  csrfTokenMatches,
  isActiveSession,
  isAllowedSiteOrigin,
  isUnsafeRequest,
} from './session/csrf.ts';
import { problem, problemResponse } from './media/kernel.ts';
import { mediaRequest, type MediaEnv } from './media/index.ts';
import { interactiveRequest } from './interactive/transport/index.ts';
import { localRenderer } from './interactive/transport/origin.ts';
import { openInteractive } from './interactive/transport/output.ts';
import { renderInteractive } from './interactive/transport/renderer.ts';
import type { InteractiveEnv } from './interactive/transport/tickets.ts';
import { videoRequest, type VideoEnv } from './video/transport/index.ts';
import { nativeVideoPrefix, nativeVideoStorage } from './video/transport/native.ts';
import { agentGuideResponse, type AgentGuideEnv } from './sitemap/agent-guides.ts';
import { sitemapResponse, type SitemapEnv } from './sitemap/serve.ts';
import { sitemapFeeds } from './sitemap/feeds.ts';
import { cleanupSitemapExportSegment } from './sitemap/workflow.ts';
import {
  exportSitemapFeedSegment,
  publishSitemapExport,
  sitemapR2Store,
  sitemapStepRetryPolicy,
  startDailySitemapExport,
  startSitemapWorkflow,
  type SitemapStepRunner,
  type SitemapWorkflowBinding,
} from './sitemap/export.ts';
import { trendingResponse } from './search/trending.ts';
import { suggestionResponse } from './search/suggestions.ts';
import { identityIntakeResponse } from './features/catalogue/identity-intake-server.ts';
import { scriptRelease, scriptReleasePath } from './features/pages/script-release.server';
import { connectChoices, connectChoicesPath } from './features/pages/connect-choices.server';
import { connectDiscussions, connectDiscussionsPath } from './features/pages/connect-discussions.server';
import { publicSubjectAdmission, publicSubjectAdmissionPrefix } from './features/pages/public-subject-admission';
import {
  desktopPublicChapterAdmission,
  desktopPublicChapterAdmissionPath,
} from './books/reader/desktop-public-chapter-admission';
import { offlineBookOfferPath, offlineBookOfferResponse } from './books/reader/offline-offer.server';
import { hostedEpubPath, type HostedEpubBinding } from './books/reader/epub-offer';
import { hostedBookEpubResponse } from './books/reader/epub.server';
import { chapterPrintPath, type ChapterPrintBinding } from './books/reader/chapter-print-offer';
import { chapterPrintResponse } from './books/reader/chapter-print.server';
import { blogFeedVisit, blogFeedResponse } from './blog/bridge/feed.server.ts';
import { authorReleaseAtomId, authorReleaseFeedResponse } from './syndication/author-releases.server.ts';
import { limitRead, readLimitKey, type ReadRateLimitEnv } from './rate-limit/read.ts';
import { orderStatusResponse } from './checkout/order.server.ts';
import { startCheckout } from './checkout/start.ts';
import { submitNotificationForm } from './settings/actions.server.ts';
import { createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server';
import { paraglideMiddleware } from './paraglide/server.js';
import { isPublicCacheRequest } from './router.tsx';
import { productEntryResponse, type ProductEntryEnv } from './product-entry.server';
import type { ProductEntryConfig } from './product-entry-config';
import { productManifestResponse } from './product-manifest.server';
import {
  cachePublicPage,
  consumeDehydratedPageData,
  dehydratedPageDataFromRouter,
  isPublicCacheRender,
  privateServerFunctionResponse,
  recordDehydratedPageData,
  recordPublicPageFailure,
} from './security/page-cache.ts';
import { isPlatformClosedError } from './kernel/platform-closed.ts';
import { configuredKernelOrigin, kernelClient } from './kernel/client';
import { createHostedCatalogueApi } from './books/reader/native-api';
import { createNonce, requestNonce } from './security/nonce.ts';
import { adaptUnavailableDocument } from './shell/dependency-recovery/document';
import { adaptSignInDocument } from './session/settings-sign-in-document';
import {
  baseLocale,
  defineCustomServerStrategy,
  extractLocaleFromRequestAsync,
  extractLocaleFromRequestWithStrategies,
  localizeUrl,
  isLocale,
  locales,
} from './paraglide/runtime.js';

export { SessionStore } from './session/store.ts';

export class InteractivePostDelivery extends WorkerEntrypoint<InteractiveEnv> {
  open(site: string, renderer: string, ticket: string) {
    return openInteractive(this.env, site, renderer, ticket);
  }
}

type SitemapWorkflowEnv = SitemapEnv & {
  PUBLIC_ORIGIN: string;
  SITEMAP_EXPORT: SitemapWorkflowBinding;
};

type SitemapWorkflowParams = { runId?: string; feedType?: string; segment?: number; cleanupSegment?: number };

class WorkflowSitemapSteps implements SitemapStepRunner {
  constructor(private readonly step: WorkflowStep) {}

  do<T>(name: string, run: () => Promise<T>, retry: Parameters<SitemapStepRunner['do']>[2]): Promise<T> {
    const result = this.step.do(
      name,
      {
        retries: {
          limit: retry.limit,
          delay: ({ ctx, error }) => {
            if (!retry.shouldRetry(error)) throw new NonRetryableError(error.message);
            return retry.delay(error, ctx.attempt);
          },
        },
      },
      async () => {
        try {
          return (await run()) as never;
        } catch (error) {
          if (!retry.shouldRetry(error)) {
            throw new NonRetryableError(error instanceof Error ? error.message : String(error));
          }
          throw error;
        }
      },
    );
    return result as Promise<T>;
  }
}

export class SitemapExport extends WorkflowEntrypoint<SitemapWorkflowEnv, SitemapWorkflowParams> {
  async run(event: Readonly<WorkflowEvent<SitemapWorkflowParams>>, step: WorkflowStep): Promise<void> {
    const log = (record: { message: 'sitemap export failed'; feed: string; step: string; error: unknown }) =>
      console.error(record.message, {
        feed: record.feed,
        step: record.step,
        error: record.error instanceof Error ? record.error.message : String(record.error),
      });
    try {
      const params = event.payload ?? {};
      const runId = params.runId ?? event.instanceId;
      const store = sitemapR2Store(this.env.SITEMAPS);
      const runner = new WorkflowSitemapSteps(step);
      if (params.cleanupSegment !== undefined) {
        const completed = await cleanupSitemapExportSegment(
          store,
          runner,
          runId,
          event.timestamp,
          params.cleanupSegment,
        );
        if (!completed) {
          const cleanupSegment = params.cleanupSegment + 1;
          await runner.do(
            `start-cleanup-${cleanupSegment}`,
            () =>
              startSitemapWorkflow(this.env.SITEMAP_EXPORT, `${runId}-cleanup-${cleanupSegment}`, {
                runId,
                cleanupSegment,
              }),
            sitemapStepRetryPolicy(),
          );
        }
        return;
      }
      const feeds = sitemapFeeds();
      if (params.feedType) {
        const feed = feeds.find((candidate) => candidate.type === params.feedType);
        if (!feed) throw new Error(`Sitemap feed ${params.feedType} is not registered`);
        const completed = await exportSitemapFeedSegment(
          runId,
          feed,
          { runId, origin: this.env.PUBLIC_ORIGIN, store, runner, feeds: [feed], now: () => event.timestamp, log },
          params.segment ?? 0,
        );
        if (!completed) {
          const nextSegment = (params.segment ?? 0) + 1;
          const nextId = `${runId}-${feed.type}-${nextSegment}`;
          await runner.do(
            `start-continuation-${nextSegment}`,
            () =>
              startSitemapWorkflow(this.env.SITEMAP_EXPORT, nextId, {
                runId,
                feedType: feed.type,
                segment: nextSegment,
              }),
            sitemapStepRetryPolicy(),
          );
        }
        return;
      }

      const indexSnapshot = await runner.do('capture-index', () => store.head('index.xml'), sitemapStepRetryPolicy());
      for (const feed of feeds) {
        if (!/^[a-z]+$/.test(feed.type))
          throw new Error(`Sitemap feed type must contain lowercase letters: ${feed.type}`);
      }
      if (new Set(feeds.map((feed) => feed.type)).size !== feeds.length)
        throw new Error('Sitemap feed types must be unique');
      await Promise.all(
        feeds.map((feed) =>
          runner.do(
            `start-feed-${feed.type}`,
            () =>
              startSitemapWorkflow(this.env.SITEMAP_EXPORT, `${runId}-${feed.type}`, {
                runId,
                feedType: feed.type,
                segment: 0,
              }),
            sitemapStepRetryPolicy(),
          ),
        ),
      );
      const manifests = await Promise.all(
        feeds.map(async (feed) => {
          let segment = 0;
          for (;;) {
            const childId = segment === 0 ? `${runId}-${feed.type}` : `${runId}-${feed.type}-${segment}`;
            let poll = 0;
            for (;;) {
              const status = await runner.do(
                `status-${feed.type}-${segment}-${poll}`,
                async () => this.env.SITEMAP_EXPORT.get(childId).then((instance) => instance.status()),
                sitemapStepRetryPolicy(),
              );
              if (status.status === 'complete') break;
              if (status.status === 'errored' || status.status === 'terminated')
                throw new Error(status.error?.message ?? `Sitemap feed ${feed.type} workflow ${childId} failed`);
              await step.sleep(`wait-${feed.type}-${segment}-${poll}`, '5 minutes');
              poll += 1;
            }
            const list = await runner.do(
              `check-feed-list-${feed.type}-${segment}`,
              () => store.head(`runs/${runId}/${feed.type}.json`),
              sitemapStepRetryPolicy(),
            );
            if (list) return { type: feed.type, etag: list.etag };
            segment += 1;
          }
        }),
      );
      await publishSitemapExport({
        runId,
        origin: this.env.PUBLIC_ORIGIN,
        store,
        runner,
        indexSnapshot,
        manifests,
        now: event.timestamp,
        log,
      });
      await runner.do(
        'start-cleanup',
        () => startSitemapWorkflow(this.env.SITEMAP_EXPORT, `${runId}-cleanup`, { runId, cleanupSegment: 0 }),
        sitemapStepRetryPolicy(),
      );
    } catch (error) {
      const params = event.payload ?? {};
      log({
        message: 'sitemap export failed',
        feed: params.feedType ?? 'publication',
        step: params.feedType ? `feed-segment-${params.segment ?? 0}` : 'publish-index',
        error,
      });
      throw error;
    }
  }
}

export function scheduled(
  controller: ScheduledController,
  workerEnv: SitemapWorkflowEnv,
  context: ExecutionContext,
): void {
  context.waitUntil(startDailySitemapExport(workerEnv.SITEMAP_EXPORT, controller.scheduledTime));
}

defineCustomServerStrategy('custom-accept-language', {
  getLocale(request) {
    if (!request) return undefined;
    try {
      return extractLocaleFromRequestWithStrategies(request, ['url', 'cookie']);
    } catch {
      // Continue to the custom header strategy when neither runtime strategy matches.
    }
    return matchUiLocaleTag(request.headers.get('accept-language'));
  },
});

const fetchHandler = createStartHandler((options) => {
  if (isPublicCacheRender(options.request)) {
    const matches = options.router.stores.matches.get();
    if (matches.some((match) => isPlatformClosedError(match.error))) recordPublicPageFailure(options.request, 403);
    else if (matches.some((match) => match.status === 'error')) recordPublicPageFailure(options.request, 500);
    else if (matches.some((match) => match.status === 'pending')) recordPublicPageFailure(options.request, 503);
    else if (matches.some((match) => match.status === 'notFound')) recordPublicPageFailure(options.request, 404);
    recordDehydratedPageData(options.request, () => dehydratedPageDataFromRouter(options.router));
  }
  return defaultStreamHandler(options);
});

const nativeMediaStoragePath = '/_native/media-storage';
const mediaKeyPattern =
  /^m\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/i;
const mediaPrefixPattern = /^m\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/$/i;

async function documentResponse(request: Request, response: Response): Promise<Response> {
  return adaptUnavailableDocument(request, response, {
    fallbackLocale: () => extractLocaleFromRequestAsync(request),
    stylesheet: async () => (await import('./styles.css?url')).default,
    nonce: (source) => requestNonce(source) ?? createNonce(source),
    ...((env as Partial<SessionEnv>).AUTH_ISSUER ? { issuer: (env as Partial<SessionEnv>).AUTH_ISSUER } : {}),
    development: import.meta.env.DEV,
  });
}

function xml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** Native acceptance bridges the kernel's real S3 adapter to this Worker-owned local R2 bucket. */
async function nativeMediaStorageRequest(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (url.pathname !== nativeMediaStoragePath && !url.pathname.startsWith(`${nativeMediaStoragePath}/`)) return;
  const nativeEnv = env as Partial<{ MEDIA: R2Bucket; NATIVE_MEDIA_STORAGE_TOKEN: string }>;
  const token = nativeEnv.NATIVE_MEDIA_STORAGE_TOKEN;
  const media = nativeEnv.MEDIA;
  if (!token || request.headers.get('x-native-media-storage-key') !== token)
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!media) return new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } });

  let path: string[];
  try {
    path = url.pathname.slice(nativeMediaStoragePath.length).split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  if (path[0] !== 'content-media') return new Response(null, { status: 404 });
  const key = path.slice(1).join('/');
  if (key.startsWith('v/')) return nativeVideoStorage(request, media, key);
  if (key && (key.length > 1024 || !mediaKeyPattern.test(key))) return new Response(null, { status: 404 });

  if (request.method === 'GET' && !key) {
    const prefix = url.searchParams.get('prefix') ?? '';
    const maxKeys = Number(url.searchParams.get('max-keys') ?? '1000');
    const cursor = url.searchParams.get('continuation-token') ?? undefined;
    if (
      url.searchParams.get('list-type') !== '2' ||
      url.searchParams.get('encoding-type') !== 'url' ||
      (!mediaPrefixPattern.test(prefix) && !nativeVideoPrefix(prefix)) ||
      !Number.isInteger(maxKeys) ||
      maxKeys < 1 ||
      maxKeys > 1000
    )
      return new Response(null, { status: 400 });
    try {
      const result = await media.list({ prefix, limit: maxKeys, ...(cursor ? { cursor } : {}) });
      const entries = result.objects
        .map(
          ({ key: objectKey, size, httpEtag }) =>
            `<Contents><Key>${encodeURIComponent(objectKey)}</Key><Size>${size}</Size><ETag>${xml(httpEtag)}</ETag></Contents>`,
        )
        .join('');
      const continuation =
        result.truncated && result.cursor ? `<NextContinuationToken>${xml(result.cursor)}</NextContinuationToken>` : '';
      const body =
        `<ListBucketResult><EncodingType>url</EncodingType><Prefix>${encodeURIComponent(prefix)}</Prefix>` +
        `<KeyCount>${result.objects.length}</KeyCount><IsTruncated>${result.truncated}</IsTruncated>${entries}${continuation}</ListBucketResult>`;
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/xml', 'cache-control': 'no-store' },
      });
    } catch {
      return new Response(null, { status: 503 });
    }
  }

  if (!key) return new Response(null, { status: 404 });
  if (request.method === 'GET') {
    try {
      const object = await media.get(key);
      if (!object)
        return new Response('<Error><Code>NoSuchKey</Code></Error>', {
          status: 404,
          headers: { 'content-type': 'application/xml', 'cache-control': 'no-store' },
        });
      const headers = new Headers({
        'content-length': String(object.size),
        'cache-control': 'no-store',
      });
      if (object.httpMetadata?.contentType) headers.set('content-type', object.httpMetadata.contentType);
      return new Response(object.body, { status: 200, headers });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  if (request.method === 'PUT') {
    try {
      if (!request.body) return new Response(null, { status: 400 });
      const contentType = request.headers.get('content-type');
      await media.put(key, request.body, {
        ...(contentType ? { httpMetadata: { contentType } } : {}),
      });
      return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  if (request.method === 'DELETE') {
    try {
      await media.delete(key);
      return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  return new Response(null, { status: 405, headers: { allow: 'GET, PUT, DELETE' } });
}

// Each of these endpoints bypasses page redirects and uses session-aware read admission.
function sessionApiHandler(pathname: string) {
  switch (pathname) {
    case '/api/search/trending':
      return trendingResponse;
    case '/api/search/suggestions':
      return suggestionResponse;
    case '/api/catalogue/identity-intake':
      return identityIntakeResponse;
  }
}

async function fetchRequest(request: Request, zoneReadAdmitted: boolean, context: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === 'GET') {
    const callback = telegramCallback(url);
    if (callback) return callback;
  }
  if (url.pathname.startsWith('/api/presence/')) {
    return presenceResponse(request, env as Partial<SessionEnv> & { KERNEL_ORIGIN?: string });
  }
  const nativeStorage = await nativeMediaStorageRequest(request);
  if (nativeStorage) return nativeStorage;
  // Crawler files read no session and make no kernel request.
  if (url.pathname === '/robots.txt') return fetchHandler(request);
  const publicEnv = env as Partial<SitemapEnv> & AgentGuideEnv;
  if (url.pathname === '/llms.txt' || url.pathname.startsWith('/agents/')) {
    const guide = await agentGuideResponse(request, url.pathname, publicEnv);
    if (guide) return guide;
  }
  const crawlerFile = await sitemapResponse(request, publicEnv);
  if (crawlerFile) return crawlerFile;

  const blogFeed = blogFeedVisit(url.pathname);
  if (blogFeed) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      'blog-feed:' + (request.headers.get('CF-Connecting-IP') ?? ''),
    );
    return refused ?? blogFeedResponse(request, blogFeed, publicEnv.PUBLIC_ORIGIN);
  }
  const atomAuthor = authorReleaseAtomId(url.pathname);
  if (atomAuthor !== undefined) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `author-atom:${request.headers.get('CF-Connecting-IP') ?? ''}`,
    );
    return (
      refused ??
      authorReleaseFeedResponse(request, atomAuthor, publicEnv.PUBLIC_ORIGIN, baseLocale, () =>
        configuredKernelOrigin() ? kernelClient(baseLocale) : undefined,
      )
    );
  }
  if (
    url.pathname === connectDiscussionsPath ||
    url.pathname === connectChoicesPath ||
    url.pathname === scriptReleasePath
  ) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      'connect:' + (request.headers.get('CF-Connecting-IP') ?? ''),
    );
    const read =
      url.pathname === connectDiscussionsPath
        ? connectDiscussions
        : url.pathname === connectChoicesPath
          ? connectChoices
          : scriptRelease;
    return refused ?? read(request, () => kernelClient('en'));
  }
  if (url.pathname.startsWith(publicSubjectAdmissionPrefix)) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `desktop-public-subject:${request.headers.get('CF-Connecting-IP') ?? ''}`,
    );
    return refused ?? publicSubjectAdmission(request, (locale) => kernelClient(locale));
  }
  if (url.pathname === desktopPublicChapterAdmissionPath) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `desktop-public-book-chapter:${request.headers.get('CF-Connecting-IP') ?? ''}`,
    );
    return (
      refused ??
      desktopPublicChapterAdmission(request, (locale, signal) =>
        configuredKernelOrigin() ? createHostedCatalogueApi(kernelClient(locale), null, signal) : undefined,
      )
    );
  }
  const sessionEnv = env as Partial<SessionEnv>;
  if (url.pathname === companionPath) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `account-companion:${readLimitKey(request)}`,
    );
    return refused ?? companionRequest(request, sessionEnv);
  }
  if (url.pathname === desktopBookDownloadViewerPath) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `desktop-book-download-viewer:${request.headers.get('CF-Connecting-IP') ?? ''}`,
    );
    return refused ?? desktopBookDownloadViewer(request, sessionEnv);
  }
  if (url.pathname === '/game-saves/connect' || url.pathname === '/api/game-saves') {
    const limited = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `game-saves:${readLimitKey(request)}`,
    );
    if (limited) return limited;
    try {
      const { gameSaveResponse } = await import('./game-saves/bridge.server');
      return await gameSaveResponse(
        request,
        env,
        await extractLocaleFromRequestAsync(request),
        async () => (await import('./styles.css?url')).default,
      );
    } catch (error) {
      return problemResponse(error, { 'cache-control': 'private, no-store' });
    }
  }
  if (url.pathname.startsWith('/api/narrata/')) {
    const limited = await limitRead(request, env as typeof env & ReadRateLimitEnv, `narrata:${readLimitKey(request)}`);
    if (limited) return limited;
    try {
      const { narrataReaderResponse } = await import('./narrata/reader.server');
      return await narrataReaderResponse(request, env);
    } catch (error) {
      return problemResponse(error, { 'cache-control': 'private, no-store' });
    }
  }
  if (url.pathname === hostedEpubPath) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `book-epub:${readLimitKey(request)}`,
    );
    return refused ?? hostedBookEpubResponse(request, env as Partial<SessionEnv> & HostedEpubBinding);
  }
  if (url.pathname === offlineBookOfferPath) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `offline-book-offer:${request.headers.get('CF-Connecting-IP') ?? ''}`,
    );
    if (refused) return refused;
    return offlineBookOfferResponse(
      request,
      (env as { NATIVE_OFFLINE_BOOK_OFFER?: string }).NATIVE_OFFLINE_BOOK_OFFER,
      (locale, signal) =>
        configuredKernelOrigin() ? createHostedCatalogueApi(kernelClient(locale), null, signal) : undefined,
    );
  }
  if (url.pathname === chapterPrintPath) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `book-chapter-print:${readLimitKey(request)}`,
    );
    return refused ?? chapterPrintResponse(request, env as Partial<SessionEnv> & ChapterPrintBinding);
  }
  if (url.pathname === nativeHandoffCompletePath) {
    const refused = await limitRead(
      request,
      env as typeof env & ReadRateLimitEnv,
      `native-sign-in:${request.headers.get('CF-Connecting-IP') ?? ''}`,
    );
    // The complete action has its own origin and device-proof admission independent of an old WebView cookie.
    return refused ?? authRequest(request, sessionEnv);
  }
  if (
    isUnsafeRequest(request) &&
    carriesSession(request) &&
    !isAllowedSiteOrigin(request, request.headers.get('origin'), sessionEnv.SITE_ORIGINS)
  )
    return problemResponse(problem(403, 'forbidden', 'Forbidden'));
  if (url.pathname === '/library/entry') {
    try {
      const { libraryEntryFormResponse } = await import('./library/entry-form');
      const { kernelClient } = await import('./kernel/client');
      const { default: stylesheet } = await import('./styles.css?url');
      return documentResponse(request, await libraryEntryFormResponse(request, sessionEnv, kernelClient(), stylesheet));
    } catch (error) {
      return documentResponse(request, problemResponse(error));
    }
  }
  const orderStatus = /^\/orders\/([^/]+)\/status$/.exec(url.pathname);
  if (orderStatus && request.method === 'GET') {
    try {
      await prepareSession(request, sessionEnv);
      const refused = await limitRead(
        request,
        env as typeof env & ReadRateLimitEnv,
        readLimitKey(request, sessionSubject(request)),
      );
      if (refused) return refused;
      return await orderStatusResponse(request, orderStatus[1]!);
    } catch (error) {
      return problemResponse(error);
    }
  }
  if (url.pathname === '/checkout') {
    if (request.method !== 'POST')
      return problemResponse(problem(405, 'invalid_request', 'Invalid Request'), { allow: 'POST' });
    try {
      return documentResponse(request, await startCheckout(request, sessionEnv));
    } catch (error) {
      return documentResponse(request, problemResponse(error));
    }
  }
  if (request.method === 'POST' && locales.some((locale) => url.pathname === `/${locale}/settings`)) {
    try {
      return documentResponse(request, await submitNotificationForm(request));
    } catch (error) {
      return documentResponse(request, problemResponse(error));
    }
  }
  const isRead = request.method === 'GET' || request.method === 'HEAD';
  const [, prefix, ...segments] = url.pathname.split('/');
  if (isRead && isLocale(prefix) && segments.join('/') === 'auth/sign-in')
    return new Response(null, {
      status: 307,
      headers: { location: `/auth/sign-in${url.search}`, 'cache-control': 'private, no-store' },
    });
  const isServerFn = url.pathname === '/_serverFn' || url.pathname.startsWith('/_serverFn/');
  const isMedia = url.pathname === '/media' || url.pathname.startsWith('/media/');
  const sessionApi = sessionApiHandler(url.pathname);
  if (isRead && !isMedia && !isServerFn && !url.pathname.startsWith('/auth/') && !sessionApi) {
    const redirect = await pageRedirect(request, url);
    if (redirect) return redirect;
  }
  let clearSessionCookie = false;
  let mediaSessionError: unknown;

  if (isRead && !zoneReadAdmitted) {
    let subject: string | undefined;
    if (isMedia) {
      try {
        clearSessionCookie = await prepareSession(request, env as Partial<SessionEnv>);
      } catch (error) {
        mediaSessionError = error;
      }
      subject = sessionSubject(request);
    } else if (isServerFn || sessionApi) {
      const identity = await readSessionIdentity(request, sessionEnv);
      if (identity.state === 'signed-in') subject = identity.subject;
    }

    // Public document admission must not resolve or inspect a reader's session.
    const publicPage =
      !isMedia && !isServerFn && !url.pathname.startsWith('/auth/') && !url.pathname.startsWith('/api/');
    const key = publicPage ? `ip:${request.headers.get('CF-Connecting-IP') ?? ''}` : readLimitKey(request, subject);
    const refused = await limitRead(request, env as typeof env & ReadRateLimitEnv, key);
    if (refused) return refused;
    if (mediaSessionError !== undefined) return problemResponse(mediaSessionError);
  }

  if (isServerFn) return privateServerFunctionResponse(await fetchHandler(request));

  if (url.pathname.startsWith('/auth/')) {
    if (isUnsafeRequest(request) && carriesSession(request)) {
      const id = cookie(request, SESSION_COOKIE);
      const token = await csrfTokenFromRequest(request);
      if (url.pathname === '/auth/sign-out') {
        if (!validId(id) || !sessionEnv.SESSIONS) return problemResponse(problem(403, 'forbidden', 'Forbidden'));
        try {
          const ended = await sessionEnv.SESSIONS.get(
            sessionEnv.SESSIONS.idFromName(sessionStoreName(request, id, sessionEnv)),
          ).end(token);
          if (typeof ended !== 'object' || ended === null || !ended.allowed)
            return problemResponse(problem(403, 'forbidden', 'Forbidden'));
          return authRequest(request, sessionEnv, { idToken: ended.idToken });
        } catch (error) {
          return problemResponse(error);
        }
      }
      if (!validId(id) || !sessionEnv.SESSIONS || token === null)
        return problemResponse(problem(403, 'forbidden', 'Forbidden'));
      try {
        const result = await sessionEnv.SESSIONS.get(
          sessionEnv.SESSIONS.idFromName(sessionStoreName(request, id, sessionEnv)),
        ).signedIn();
        if (!isActiveSession(result) || !csrfTokenMatches(result.csrfToken, token))
          return problemResponse(problem(403, 'forbidden', 'Forbidden'));
      } catch {
        return problemResponse(problem(403, 'forbidden', 'Forbidden'));
      }
    }
    return documentResponse(request, await authRequest(request, sessionEnv));
  }
  if (sessionApi) return sessionApi(request, sessionEnv);
  if (!isMedia) return siteRequest(request);
  try {
    if (!isRead) {
      const interactiveLaunch =
        url.pathname === '/media/interactive/launch' && Boolean(sessionEnv.INTERACTIVE_RENDERER_ORIGIN);
      clearSessionCookie = await prepareSession(request, sessionEnv, { interactiveLaunch });
      const subject = interactiveLaunch && sessionSubject(request);
      if (subject) {
        const refused = await limitRead(request, env as typeof env & ReadRateLimitEnv, 'interactive-launch:' + subject);
        if (refused) return refused;
      }
    }
    const response = url.pathname.startsWith('/media/interactive/')
      ? await interactiveRequest(request, env as InteractiveEnv)
      : url.pathname.startsWith('/media/video/')
        ? await videoRequest(request, env as VideoEnv, {
            open: () => caches.open('rezics-video-objects'),
            retain: (write) => context.waitUntil(write),
          })
        : await mediaRequest(request, env as Partial<MediaEnv>);
    if (!clearSessionCookie) return response;
    const headers = new Headers(response.headers);
    headers.append('set-cookie', clearCookie(SESSION_COOKIE));
    headers.set('cache-control', 'private, no-store');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (error) {
    return problemResponse(error);
  }
}

export default {
  scheduled,
  fetch(request: Request, _bindings: unknown, context: ExecutionContext) {
    // Local stacks serve the isolated host on the same listener. Hosted releases have no loopback route.
    const renderer = (env as InteractiveEnv).INTERACTIVE_RENDERER_ORIGIN;
    if (renderer && !(env as ProductEntryEnv).RELEASE_DIGEST && localRenderer(new URL(request.url), renderer))
      return renderInteractive(request, env as InteractiveEnv, (site, origin, ticket) =>
        openInteractive(env as InteractiveEnv, site, origin, ticket),
      );
    return productEntryResponse(request, env as typeof env & ProductEntryEnv, {
      client: kernelClient,
      manifest: productManifestResponse,
      sessionApi: sessionApiHandler,
      serve: (source, path, admitted) => serveWebsite(source, path, admitted, context),
    });
  },
};

async function serveWebsite(request: Request, path: string, zoneReadAdmitted: boolean, context: ExecutionContext) {
  if (path.startsWith('/media/video/') || path.startsWith('/media/interactive/'))
    return fetchRequest(request, zoneReadAdmitted, context);
  if (path === '/.well-known/rezics-build' && request.method === 'GET')
    return Response.json(
      {
        revision: (env as { BUILD_ID?: string }).BUILD_ID,
        digest: (env as { RELEASE_DIGEST?: string }).RELEASE_DIGEST,
        bindingId: (env as { RELEASE_BINDING_ID?: string }).RELEASE_BINDING_ID,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  if (import.meta.env.DEV && path === '/_local/health' && request.method === 'GET')
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  const publicRoute = isPublicCacheRequest(request);
  // Route opt-in permits anonymous classification, never reuse without the current public render.
  const response = await cachePublicPage(request, {
    publicRoute,
    cache: (caches as CacheStorage & { default: Cache }).default,
    buildId: (env as Partial<{ BUILD_ID: string }>).BUILD_ID ?? 'development',
    dehydratedData: () => consumeDehydratedPageData(request),
    freshNonce: () => requestNonce(request) ?? createNonce(request),
    render: () => fetchRequest(request, zoneReadAdmitted, context),
  });
  if (!path.startsWith('/auth/') && !path.startsWith('/_serverFn/')) return response;
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function pageRedirect(request: Request, url: URL): Promise<Response | undefined> {
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
    url.pathname = url.pathname.replace(/\/+$/, '');
    return new Response(null, { status: 301, headers: { Location: url.href } });
  }
  const first = url.pathname.split('/')[1];
  if (!url.pathname.startsWith('/_serverFn/') && !locales.some((locale) => locale === first)) {
    const locale = await extractLocaleFromRequestAsync(request);
    const location = localizeUrl(url, { locale });
    return new Response(null, {
      status: 302,
      headers: { Location: location.href, Vary: 'Cookie, Accept-Language', 'Cache-Control': 'private, no-store' },
    });
  }
}

async function siteRequest(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  // Server function RPCs are locale-neutral and must reach Start at their root endpoint.
  const rendered = pathname.startsWith('/_serverFn/')
    ? await fetchHandler(request)
    : await paraglideMiddleware(request, () => fetchHandler(request));
  const response = await adaptSignInDocument(request, rendered, env as ProductEntryConfig);
  const headers = new Headers(response.headers);
  // Native result directives survive to the public cache classifier. Mutable redirects always resolve afresh.
  if (!isPublicCacheRender(request) || (response.status >= 300 && response.status < 400))
    headers.set('Cache-Control', 'private, no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function matchUiLocaleTag(header: string | null): string | undefined {
  const entries = (header ?? '').split(',').map((part, index) => ({
    tag: part.split(';')[0]!.trim().toLowerCase(),
    index,
    quality: Number(/;\s*q=([0-9.]+)/i.exec(part)?.[1] ?? 1),
  }));
  entries.sort((left, right) => right.quality - left.quality || left.index - right.index);
  for (const { tag, quality } of entries) {
    if (quality <= 0) continue;
    const exact = locales.find((locale) => locale.toLowerCase() === tag);
    if (exact) return exact;
    const [language, ...subtags] = tag.split('-');
    if (language === 'zh')
      return subtags.some((part) => ['hant', 'tw', 'hk', 'mo'].includes(part)) ? 'zh-Hant' : 'zh-Hans';
    const base = locales.find((locale) => locale.toLowerCase() === language);
    if (base) return base;
  }
  return undefined;
}
