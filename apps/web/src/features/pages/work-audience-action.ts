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
