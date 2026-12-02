import { isPlatformClosedError, type RealmThreadTagPage, type RealmThreadTagQuery } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const cursor = /^[a-zA-Z0-9_-]{1,4096}$/;
export type RealmTagAddress = RealmThreadTagQuery;

export function realmTagAddress(params: URLSearchParams): RealmTagAddress {
  const tag = params.get('tag');
  const tagCursor = params.get('tagCursor');
  const threadCursor = params.get('threadCursor');
  const validTag = tag !== null && uuid.test(tag);
  return {
    ...(validTag ? { tag } : {}),
    ...(tagCursor !== null && cursor.test(tagCursor) ? { tagCursor } : {}),
    ...(validTag && threadCursor !== null && cursor.test(threadCursor) ? { threadCursor } : {}),
  };
}

type Input = RealmTagAddress & { realmId: string; subject: string; locale: string };
type Result =
  | { kind: 'ready'; page: RealmThreadTagPage }
  | { kind: 'denied'; refreshExposure?: true }
  | { kind: 'stale' | 'unavailable' };

function inputOf(value: Input): Input {
  if (
    typeof value?.realmId !== 'string' ||
    !uuid.test(value.realmId) ||
    typeof value.subject !== 'string' ||
    !value.subject ||
    value.subject.length > 256 ||
    typeof value.locale !== 'string' ||
    value.locale.length > 64 ||
    (value.tag !== undefined && (typeof value.tag !== 'string' || !uuid.test(value.tag))) ||
    (value.tagCursor !== undefined && (typeof value.tagCursor !== 'string' || !cursor.test(value.tagCursor))) ||
    (value.threadCursor !== undefined &&
      (!value.tag || typeof value.threadCursor !== 'string' || !cursor.test(value.threadCursor)))
  )
    throw new Error('Invalid Realm tag request');
  return value;
}

export const readRealmTags = createServerFn({ method: 'GET' })
  .validator(inputOf)
  .handler(async ({ data }): Promise<Result> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { realmId, subject, locale, tag, tagCursor, threadCursor } = data;
    const request = getRequest();
    try {
      return await readWithin(
        async (signal): Promise<Result> => {
          await prepareSession(request, env as Partial<SessionEnv>);
          const authorization = viewerCredential(request);
          if (!authorization || sessionSubject(request) !== subject) return { kind: 'denied', refreshExposure: true };
          signal.throwIfAborted();
          const result = await kernelClient(locale, authorization)
            .realms({ realmId })
            .threadTags.get({
              query: {
                ...(tag ? { tag } : {}),
                ...(tagCursor ? { tagCursor } : {}),
                ...(threadCursor ? { threadCursor } : {}),
              },
              fetch: { cache: 'no-store', redirect: 'manual', signal },
            });
          if (result.status === 401 || result.status === 403) return { kind: 'denied', refreshExposure: true };
          if (result.status === 404) return { kind: 'denied' };
          if (result.status === 400 && (tagCursor || threadCursor)) return { kind: 'stale' };
          if (result.status !== 200 || result.error || result.data?.realmId !== realmId) return { kind: 'unavailable' };
          return { kind: 'ready', page: result.data };
        },
        request.signal,
        2_000,
      );
    } catch (error) {
      return isPlatformClosedError(error) ? { kind: 'denied', refreshExposure: true } : { kind: 'unavailable' };
    }
  });
