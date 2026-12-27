import { linkRequest, matchesLinks } from './discussion-links-schema';
import {
  isPlatformClosedError,
  type KernelClient,
  type DiscussionLinksPage,
  type PublicDiscussionClassificationsPage,
  type PublicDiscussionLabelsPage,
  type PublicDiscussionSubjectsPage,
} from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { problemCode } from '../../kernel/problem-code';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { displayClassifications } from './discussion-starters';
import { linkedTypeLabels } from './linked-subject-type-labels';
import {
  directoryRequest,
  labelsRequest,
  linkedRequest,
  matchesPublicDirectory,
  matchesPublicLabels,
  matchesPublicSubjects,
} from './public-discussion-schema';

type Failure = { kind: 'denied'; refreshExposure?: true } | { kind: 'stale' | 'unavailable' };
type Ready<Page> = { kind: 'ready'; page: Page };
type RequestOptions = { cache: 'no-store'; redirect: 'manual'; signal: AbortSignal };
type Audience = { subject: string | null; locale: string };

function failed(result: { status: number; error: unknown }, filtered = false): Failure {
  if (result.status === 401 || result.status === 403) return { kind: 'denied', refreshExposure: true };
  if (result.status === 404) return { kind: 'denied' };
  if (result.status === 400 && (filtered || problemCode(result.error) === 'invalid_cursor')) return { kind: 'stale' };
  return { kind: 'unavailable' };
}

/** Resolve the current visitor once. A refused personal read must never retry without its credential. */
async function publicRead<T>(
  { subject, locale }: Audience,
  read: (client: KernelClient, options: RequestOptions) => Promise<T | Failure>,
): Promise<T | Failure> {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  try {
    return await readWithin(
      async (signal): Promise<T | Failure> => {
        if (await prepareSession(request, env as Partial<SessionEnv>)) return { kind: 'denied', refreshExposure: true };
        const authorization = viewerCredential(request);
        if (
          subject === null
            ? authorization !== null || carriesSession(request)
            : !authorization || sessionSubject(request) !== subject
        )
          return { kind: 'denied', refreshExposure: true };
        signal.throwIfAborted();
        return read(kernelClient(locale, authorization ?? undefined), {
          cache: 'no-store',
          redirect: 'manual',
          signal,
        });
      },
      request.signal,
      2_000,
    );
  } catch (error) {
    return isPlatformClosedError(error) ? { kind: 'denied', refreshExposure: true } : { kind: 'unavailable' };
  }
}

export const readPublicDiscussionClassifications = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(directoryRequest, input))
  .handler(async ({ data }) => {
    const { realmId, subject, locale, ...query } = data;
    const signal = getRequest().signal;
    const result = await publicRead<Ready<PublicDiscussionClassificationsPage> & { client: KernelClient }>(
      { subject, locale },
      async (client, fetch) => {
        const result = await client.realms({ realmId }).publicDiscussionClassifications.get({ query, fetch });
        if (result.status !== 200 || result.error)
          return failed(
            result,
            !!(query.query || query.filters || query.emptyFieldId || query.answerStatus || query.replyStatus),
          );
        if (!matchesPublicDirectory(result.data, realmId, query)) return { kind: 'unavailable' };
        return { kind: 'ready', page: result.data, client };
      },
    );
    if (result.kind !== 'ready') return result;
    return displayClassifications(result.client, result.page, locale, signal, query.subjectId);
  });

export const readPublicDiscussionSubjects = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(linkedRequest, input))
  .handler(async ({ data }) => {
    const { realmId, subject, locale, ...query } = data;
    return publicRead<Ready<PublicDiscussionSubjectsPage> & { typeLabels: Record<string, string> }>(
      { subject, locale },
      async (client, fetch) => {
        const result = await client.realms({ realmId }).publicDiscussionSubjects.get({ query, fetch });
        if (result.status !== 200 || result.error) return failed(result);
        if (!matchesPublicSubjects(result.data, realmId, query)) return { kind: 'unavailable' };
        const typeLabels = await linkedTypeLabels(result.data, locale);
        fetch.signal.throwIfAborted();
        return { kind: 'ready', page: result.data, typeLabels };
      },
    );
  });

export const readPublicDiscussionLabels = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(labelsRequest, input))
  .handler(async ({ data }) => {
    const { realmId, subject, locale, threadId, openingRevisionId } = data;
    return publicRead<Ready<PublicDiscussionLabelsPage>>({ subject, locale }, async (client, fetch) => {
      const result = await client
        .realms({ realmId })
        .publicDiscussionLabels({ threadId })
        .get({ query: { openingRevisionId }, fetch });
      if (result.status !== 200 || result.error) return failed(result);
      if (!matchesPublicLabels(result.data, realmId, threadId, openingRevisionId)) return { kind: 'unavailable' };
      return { kind: 'ready', page: result.data };
    });
  });

// Use the same session-bound transport for both audiences. A refusal never retries on the other route.
export const readDiscussionLinks = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(linkRequest, input))
  .handler(async ({ data }) => {
    const { realmId, threadId, subject, locale, directory, ...query } = data;
    return publicRead<Ready<DiscussionLinksPage>>({ subject, locale }, async (client, fetch) => {
      const realm = client.realms({ realmId });
      const result = directory
        ? await realm.publicDiscussionLinks({ threadId }).get({ query, fetch })
        : await realm.discussionLinks({ threadId }).get({ query, fetch });
      if (result.status !== 200 || result.error) return failed(result);
      if (!matchesLinks(result.data, data)) return { kind: 'unavailable' };
      return { kind: 'ready', page: result.data };
    });
  });
