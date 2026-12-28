import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { KernelClient } from '@rezics/client';
import { activeRealmQuestion, workRealmId } from '../../ratings/work-sources-config';
import { createOwnVoteClient } from '../../ratings/own-votes/transport';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import type { SessionEnv } from '../../session/client';
import { QUESTION_CURSOR_LIMIT, readQuestionDirectory } from './home-feed-questions';
import type { RatingQuestion } from '../../ratings/question-contract';

type DirectoryRequest = ExpectedReader & { realmId: string; cursor: string | null; prefix: string };
type Page = { rows: RatingQuestion[]; name: string; next: string | null };

/** The Realm may contain questions for several kinds of release. A reader must choose the actual question. */
async function releaseQuestions(
  client: KernelClient,
  authorization: string,
  { realmId, cursor, prefix }: DirectoryRequest,
  signal: AbortSignal,
): Promise<Page> {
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

export const readReleaseQuestions = createServerFn({ method: 'POST' })
  .validator((input: DirectoryRequest) => {
    if (
      !validExpectedReader(input) ||
      !workRealmId(input.realmId) ||
      typeof input.prefix !== 'string' ||
      input.prefix.length > 128 ||
      input.prefix.includes('\0') ||
      [...input.prefix].length > 64 ||
      [...input.prefix.normalize('NFKC')].length > 64 ||
      (input.cursor !== null &&
        (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > QUESTION_CURSOR_LIMIT))
    )
      throw new Error('Invalid release question selection');
    return input;
  })
  .handler(async ({ data }): Promise<Page> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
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
  });
