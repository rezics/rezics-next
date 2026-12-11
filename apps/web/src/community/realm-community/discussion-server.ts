import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { readWithin } from '../../kernel/read-deadline';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { discussionCursor, realmPlace } from './discussion-address';
import { readRealmDiscussions, type RealmDiscussionPage } from './discussion-reader';

type Input = { realmId: string; subject: string | null; locale: string; sort: 'new' | 'hot'; cursor?: string };

function inputOf(input: Input): Input {
  if (
    !realmPlace(input?.realmId) ||
    (input.subject !== null && (typeof input.subject !== 'string' || !input.subject || input.subject.length > 256)) ||
    !locales.some((locale) => locale === input.locale) ||
    (input.sort !== 'new' && input.sort !== 'hot') ||
    (input.cursor !== undefined && !discussionCursor(input.cursor))
  )
    throw new Error('Invalid Realm discussion request');
  return input;
}

export const loadRealmDiscussions = createServerFn({ method: 'GET' })
  .validator(inputOf)
  .handler(async ({ data }): Promise<RealmDiscussionPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      return await readWithin(
        async (signal): Promise<RealmDiscussionPage> => {
          let authorization: string | undefined;
          if (data.subject !== null) {
            await prepareSession(request, env as Partial<SessionEnv>);
            const credential = viewerCredential(request);
            if (!credential || sessionSubject(request) !== data.subject) return { state: 'denied' };
            authorization = credential;
          }
          signal.throwIfAborted();
          return readRealmDiscussions(kernelClient(data.locale, authorization), data.realmId, data, signal);
        },
        request.signal,
        3_000,
      );
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
    }
  });
