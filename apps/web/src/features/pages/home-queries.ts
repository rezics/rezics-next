import { loadRoutePage } from './route-page-load';
import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import type { SessionEnv } from '../../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../../session/request';
import { kernelClient } from '../../kernel/client';
import { requestLanguages } from '../../kernel/languages';
import { readDiscoveryKindDirectory } from '../../search/discovery';
import { readDirectoryDescriptor } from '../catalogue/type-directory-client';
import {
  homeFeedId,
  homeRealmAddress,
  readHomeRealm,
  type HomeRealmRequest,
  type HomeRealmResult,
} from './home-feed-realms';
import { homeFeedKind, type HomeKindsState } from './home-feed-kinds';
import { homeKindDescriptions } from './home-kind-descriptions';
import {
  homeQuestionId,
  readHomeQuestionPage,
  readHomeQuestion,
  type QuestionPageResult,
  type QuestionPointResult,
} from './home-feed-questions';
import { publicRead } from '../../kernel/query';
import { validatePublicOrigin } from '../../shell/origin';
import { loadPublicHomeFeed, readHomeFeedPage, type FeedInput, type HomeFeedResult } from './home-feed-read';

function localeInput(locale: unknown): string {
  if (typeof locale !== 'string' || !locale || locale.length > 35) throw new Error('Invalid locale');
  return locale;
}
function feedInput(input: FeedInput & { locale: string }) {
  localeInput(input.locale);
  homeFeedKind(input.kind);
  homeFeedId(input.realmId);
  homeFeedId(input.ratingQuestionId);
  if (
    !['home', 'following'].includes(input.stream) ||
    (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 32768))
  )
    throw new Error('Invalid feed request');
  return input;
}

const readHomePage = createServerFn({ method: 'GET' })
  .validator(localeInput)
  .handler(async ({ data: locale }) => {
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const client = kernelClient(locale);
    const feed = await loadPublicHomeFeed(client, undefined, undefined, request.signal);
    // The native mixed feed supplies discovery when ready. Keep catalogue navigation as outage recovery.
    const catalogue =
      feed.state === 'ready' && feed.page.sources.discovery === 'ready'
        ? undefined
        : await loadRoutePage(client, '/', locale);
    const origin = validatePublicOrigin((env as typeof env & { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN, request.url);
    const config = env as { TURNSTILE_SITE_KEY?: string; TURNSTILE_SCRIPT_URL?: string };
    const verification = config.TURNSTILE_SITE_KEY
      ? {
          sitekey: config.TURNSTILE_SITE_KEY,
          scriptUrl:
            (import.meta.env.DEV && config.TURNSTILE_SCRIPT_URL) ||
            'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
        }
      : undefined;
    return { feed, origin, catalogue, verification };
  });

/** Only this anonymous result enters the reusable page query cache or hydration payload. */
export const homePageQuery = (locale: string) =>
  queryOptions({
    ...publicRead,
    queryKey: ['home-page', locale],
    queryFn: ({ signal }) => readHomePage({ data: locale, signal }),
    // A mounted stream already checks its own head. Avoid a second read and the catalogue fan-out on focus.
    refetchOnWindowFocus: (query) => query.state.data?.feed.state !== 'ready',
    refetchOnReconnect: (query) => query.state.data?.feed.state !== 'ready',
  });

export const readPublicHomePage = createServerFn({ method: 'GET' })
  .validator((input: Omit<FeedInput, 'stream'> & { locale: string }) => feedInput({ ...input, stream: 'home' }))
  .handler(({ data }) =>
    loadPublicHomeFeed(kernelClient(data.locale), data.cursor, data.kind, getRequest().signal, {
      ...(data.realmId === undefined ? {} : { realmId: data.realmId }),
      ...(data.ratingQuestionId === undefined ? {} : { ratingQuestionId: data.ratingQuestionId }),
    }),
  );

/** Private feed data lives in the mounted viewer's component, outside shared query/hydration caches. */
export const readPrivateHomePage = createServerFn({ method: 'POST' })
  .validator((input: FeedInput & { locale: string; viewer: string; focus?: string }) => {
    feedInput(input);
    if (
      input.focus !== undefined &&
      (input.stream !== 'home' ||
        typeof input.focus !== 'string' ||
        !input.focus ||
        new TextEncoder().encode(input.focus).length > 512)
    )
      throw new Error('Invalid Home direction');
    if (typeof input.viewer !== 'string' || !input.viewer || input.viewer.length > 256)
      throw new Error('Invalid viewer');
    return input;
  })
  .handler(async ({ data }): Promise<HomeFeedResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    // Bind session and follow advice to the same incoming request, before yielding to another read.
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    try {
      await prepareSession(request, env as Partial<SessionEnv>, { refresh: false });
      const authorization = viewerCredential(request) ?? undefined;
      if (!authorization || sessionSubject(request) !== data.viewer)
        return { state: 'auth', code: 'authentication_required' };
      const result = await readHomeFeedPage(
        kernelClient(data.locale),
        {
          stream: data.stream,
          ...(data.realmId === undefined ? {} : { realmId: data.realmId }),
          ...(data.ratingQuestionId === undefined ? {} : { ratingQuestionId: data.ratingQuestionId }),
          ...(data.kind === undefined ? {} : { kind: data.kind }),
          ...(data.cursor === undefined ? {} : { cursor: data.cursor }),
        },
        authorization,
        request.signal,
        data.focus,
      );
      if (
        result.state === 'ready' &&
        'viewerFollows' in result.page &&
        requestCsrfToken(request) !== request.headers.get('X-CSRF-Token')
      ) {
        const { viewerFollows: _retired, ...page } = result.page;
        return { state: 'ready', page };
      }
      return result;
    } catch {
      return { state: 'unavailable', code: 'dependency_unavailable' };
    }
  });

/** Home keeps admitted native choices and serves exact catalogue Types when Search is closed. */
export const readHomeKinds = createServerFn({ method: 'GET', strict: false })
  .validator((input: { locale: string; cursor?: string }) => {
    localeInput(input.locale);
    if (
      input.cursor !== undefined &&
      (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 32768)
    )
      throw new Error('Invalid kind cursor');
    return input;
  })
  .handler(async ({ data }): Promise<HomeKindsState> => {
    const client = kernelClient(data.locale);
    const { signal } = getRequest();
    const result = await readDiscoveryKindDirectory(requestLanguages(data.locale), data.cursor, (body) =>
      client.subjects.$search.post(body, { fetch: { signal, cache: 'no-store', redirect: 'manual' } }),
    );
    if (result.status === 'ready') {
      try {
        for (const kind of result.kinds.values) homeFeedKind(kind.id);
        return { ...result, kinds: homeKindDescriptions(result.kinds) };
      } catch {
        return { status: 'unavailable' };
      }
    }
    if (result.status !== 'closed') return result;
    if (data.cursor !== undefined) return { status: 'restart' };
    const reads = await Promise.all(
      BOOK_CATALOGUE_TYPES.map((id) => readDirectoryDescriptor(client, id, data.locale, signal)),
    );
    const descriptors = reads.flatMap((read) => (read.ok ? [read.descriptor] : []));
    if (descriptors.length !== BOOK_CATALOGUE_TYPES.length) return { status: 'unavailable' };
    return {
      status: 'ready',
      kinds: homeKindDescriptions({
        values: descriptors.map(({ typeId, label, language }) => ({
          id: typeId,
          labels: { [language ?? 'und']: label },
          icon: 'file-text',
        })),
        next: null,
      }),
      asOf: new Date().toISOString(),
    };
  });

/** Exact Home metadata stays out of shared query caches and hydration, including viewer-derived Realm. */
export const readHomeRealmChoice = createServerFn({ method: 'GET' })
  .validator((input: HomeRealmRequest & { locale: string; viewer?: string }) => {
    localeInput(input.locale);
    if (input.viewer !== undefined && (typeof input.viewer !== 'string' || !input.viewer || input.viewer.length > 256))
      throw new Error('Invalid viewer');
    if (input.realmId !== undefined) {
      homeFeedId(input.realmId);
      if (input.address !== undefined) throw new Error('Invalid Realm request');
    } else if (typeof input.address !== 'string' || !input.address || input.address.length > 2048)
      throw new Error('Invalid Realm address');
    return input;
  })
  .handler(async ({ data }): Promise<HomeRealmResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    let input: HomeRealmRequest;
    try {
      input =
        data.realmId === undefined
          ? { address: homeRealmAddress(data.address, new URL(request.url).origin) }
          : { realmId: data.realmId };
    } catch {
      return { status: 'invalid' };
    }
    try {
      let authorization: string | undefined;
      if (data.viewer !== undefined) {
        const { env } = await import('cloudflare:workers');
        await prepareSession(request, env as Partial<SessionEnv>, { refresh: false });
        authorization = viewerCredential(request) ?? undefined;
        if (!authorization || sessionSubject(request) !== data.viewer) return { status: 'auth' };
      }
      return readHomeRealm(kernelClient(data.locale), input, authorization, request.signal);
    } catch {
      return { status: 'unavailable' };
    }
  });

/** Viewer-local metadata shares the feed's prepared identity, never its hydration/cache. */
export const readHomeQuestions = createServerFn({ method: 'GET' })
  .validator((input: { locale: string; cursor?: string; questionId?: string; viewer?: string }) => {
    localeInput(input.locale);
    homeQuestionId(input.questionId);
    if (
      input.cursor !== undefined &&
      (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 32768)
    )
      throw new Error('Invalid question cursor');
    if (input.questionId !== undefined && input.cursor !== undefined) throw new Error('Invalid question request');
    if (input.viewer !== undefined && (typeof input.viewer !== 'string' || !input.viewer || input.viewer.length > 256))
      throw new Error('Invalid viewer');
    return input;
  })
  .handler(async ({ data }): Promise<QuestionPageResult | QuestionPointResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    try {
      let authorization: string | undefined;
      if (data.viewer !== undefined) {
        const { env } = await import('cloudflare:workers');
        await prepareSession(request, env as Partial<SessionEnv>, { refresh: false });
        authorization = viewerCredential(request) ?? undefined;
        if (!authorization || sessionSubject(request) !== data.viewer)
          return { status: 'auth', code: 'authentication_required' };
      }
      return data.questionId === undefined
        ? readHomeQuestionPage(kernelClient(data.locale), data.cursor, authorization, request.signal)
        : readHomeQuestion(kernelClient(data.locale), data.questionId, authorization, request.signal);
    } catch {
      return { status: 'unavailable', code: 'dependency_unavailable' };
    }
  });
