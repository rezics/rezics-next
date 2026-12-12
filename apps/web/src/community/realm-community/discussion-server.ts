import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { readWithin } from '../../kernel/read-deadline';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { discussionFilters, discussionSort } from '../../threads/discussion-filter-values';
import { discussionCursor, realmPlace, type RealmDiscussionSearch } from './discussion-address';
import { readRealmDiscussions, type RealmDiscussionPage } from './discussion-reader';

type Input = Omit<RealmDiscussionSearch, 'expired'> & { realmId: string; subject: string | null; locale: string };

function inputOf(input: Input): Input {
  if (
    !realmPlace(input?.realmId) ||
    (input.subject !== null && (typeof input.subject !== 'string' || !input.subject || input.subject.length > 256)) ||
    !locales.some((locale) => locale === input.locale) ||
    discussionSort(input.sort) !== input.sort ||
    (input.cursor !== undefined && !discussionCursor(input.cursor))
  )
    throw new Error('Invalid Realm discussion request');
  const filters = discussionFilters(input);
  if (
    filters.query !== input.query ||
    filters.questionStatus !== input.questionStatus ||
    filters.questionsOnly !== input.questionsOnly
  )
    throw new Error('Invalid Realm discussion filter');
  const { realmId, subject, locale, sort, cursor } = input;
  return { realmId, subject, locale, sort, ...(cursor ? { cursor } : {}), ...filters };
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
