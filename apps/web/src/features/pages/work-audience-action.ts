import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';

type Selection = { subjectId: string; viewer: string; locale: string };
type FollowedRecord = {
  accountId: string;
  handle: string;
  displayName: string | null;
  state: string;
  label: { value: string; language: string };
};

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// A public work page may be shared. Keep this viewer's selection outside its URL and loader data.
export const readWorkAudience = createServerFn({ method: 'POST' })
  .validator(({ subjectId, viewer, locale }: Selection) => {
    if (
      typeof subjectId !== 'string' ||
      !id.test(subjectId) ||
      typeof viewer !== 'string' ||
      !viewer ||
      viewer.length > 128 ||
      !isLocale(locale)
    )
      throw new TypeError('Invalid work audience selection');
    return { subjectId, viewer, locale };
  })
  .handler(async ({ data }): Promise<FollowedRecord[]> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../../session/request');
    const { kernelClient } = await import('../../kernel/client');
    if (await prepareSession(request, env as Partial<SessionEnv>)) return [];
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.viewer) return [];
    const response = await kernelClient(data.locale, authorization).followedLibraryRecords.get({
      query: { subjectId: data.subjectId },
      fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' },
    });
    if (response.status !== 200 || response.error || response.data?.subjectId !== data.subjectId) return [];
    return response.data.records;
  });

export type AudiencePage = NonNullable<Awaited<ReturnType<KernelClient['workAudience']['get']>>['data']>;
export type AudiencePerson = AudiencePage['groups'][number]['records'][number];

type PageSelection = {
  subjectId: string;
  locale: string;
  viewer: string | null;
  role?: 'active' | 'planned';
  following?: boolean;
  cursor?: string;
};

// An anonymous read never forwards a session, even when invoked in a signed-in browser.
export const readAudiencePage = createServerFn({ method: 'POST' })
  .validator(({ subjectId, locale, viewer, role, following, cursor }: PageSelection) => {
    if (
      typeof subjectId !== 'string' ||
      !id.test(subjectId) ||
      !isLocale(locale) ||
      (viewer !== null && (typeof viewer !== 'string' || !viewer || viewer.length > 128)) ||
      (role !== undefined && role !== 'active' && role !== 'planned') ||
      (following !== undefined && typeof following !== 'boolean') ||
      (following && (!viewer || !role)) ||
      (cursor !== undefined && (!role || typeof cursor !== 'string' || !cursor || cursor.length > 4096))
    )
      throw new TypeError('Invalid audience selection');
    return { subjectId, locale, viewer, role, following, cursor };
  })
  .handler(async ({ data }): Promise<AudiencePage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | undefined;
    if (data.viewer) {
      const { env } = await import('cloudflare:workers');
      const { prepareSession, sessionSubject, viewerCredential } = await import('../../session/request');
      if ((await prepareSession(request, env as Partial<SessionEnv>)) || sessionSubject(request) !== data.viewer)
        throw new Error('Audience session changed');
      authorization = viewerCredential(request) ?? undefined;
      if (!authorization) throw new Error('Audience session unavailable');
    }
    const { kernelClient } = await import('../../kernel/client');
    const response = await kernelClient(data.locale, authorization).workAudience.get({
      query: {
        subjectId: data.subjectId,
        ...(data.role ? { role: data.role } : {}),
        ...(data.following ? { following: 'true' as const } : {}),
        ...(data.cursor ? { cursor: data.cursor } : {}),
      },
      fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' },
    });
    if (response.status !== 200 || response.error || response.data?.subjectId !== data.subjectId)
      throw new Error('Audience unavailable');
    return response.data;
  });
