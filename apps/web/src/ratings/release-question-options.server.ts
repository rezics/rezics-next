import { getRequest } from '@tanstack/react-start/server';
import type { KernelClient } from '@rezics/client';
import { env } from 'cloudflare:workers';
import { readQuestionDirectory } from '../features/pages/home-feed-questions';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader, type ExpectedReader } from '../session/expected-reader';
import { createOwnVoteClient } from './own-votes/transport';
import type { RatingQuestion } from './question-contract';
import { activeRealmQuestion } from './work-sources-config';

export type ReleaseQuestionRequest = ExpectedReader & { realmId: string; cursor: string | null; prefix: string };
export type ReleaseQuestionPage = { rows: RatingQuestion[]; name: string; next: string | null };

/** The Realm may contain questions for several kinds of release. A reader must choose the actual question. */
async function releaseQuestions(
  client: KernelClient,
  authorization: string,
  { realmId, cursor, prefix }: ReleaseQuestionRequest,
  signal: AbortSignal,
): Promise<ReleaseQuestionPage> {
  const [directory, source] = await Promise.all([
    readQuestionDirectory(client, cursor ?? undefined, authorization, signal, realmId, {
      grain: 'release',
      ...(prefix ? { prefix } : {}),
    }),
    client
      .realms({ realmId })
      .get({ headers: { authorization }, fetch: { signal, cache: 'no-store', redirect: 'manual' } }),
  ]);
  signal.throwIfAborted();
  const realm = source.data?.realm;
  if (
    directory.status !== 'ready' ||
    source.status !== 200 ||
    realm?.realmId !== realmId ||
    realm.state !== 'active' ||
    !realm.title?.trim()
  )
    throw new Error('Release rating source unavailable');
  return {
    name: realm.title,
    rows: directory.page.ratingQuestions.filter((question) => activeRealmQuestion(question, realmId, 'release')),
    next: directory.page.next,
  };
}

export async function loadReleaseQuestions(data: ReleaseQuestionRequest): Promise<ReleaseQuestionPage> {
  const settings = env as Partial<SessionEnv> & { KERNEL_ORIGIN?: string };
  const request = getRequest();
  const authorization = await prepareExpectedReader(request, settings, data);
  if (!authorization || !settings.KERNEL_ORIGIN) throw new Error('Release questions unavailable');
  return releaseQuestions(
    createOwnVoteClient(settings.KERNEL_ORIGIN, authorization),
    authorization,
    data,
    request.signal,
  );
}
