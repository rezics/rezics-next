import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { locales } from '../../paraglide/runtime.js';
import { activeWorkQuestion, workRatingAssignments, workRealmId } from '../../ratings/work-sources-config';
import type { RatingQuestion } from '../../ratings/question-contract';
import { QUESTION } from '../../ratings/question-ids';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { preparedRatingReader } from './subject-ratings';
import { readQuestionDirectory } from './home-feed-questions';
import { readPreparedRatingPopulations } from './subject-rating-populations';
import { readRatingRealmLabels } from './rating-realm-labels';

export type CommunityChoice = { id: string; name: string; address?: string | null; media?: boolean };
type Window<Row> = { rows: Row[]; next: string | null; incomplete?: boolean };
const scope = {
  locale: v.pipe(
    v.string(),
    v.check((value) => locales.some((locale) => locale === value)),
  ),
  subjectId: v.pipe(v.string(), v.uuid()),
  expectedReader: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(128))),
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(32768))),
};
const groups = v.strictObject({
  ...scope,
  domain: v.picklist(['book', 'game', 'screen', 'asset']),
  source: v.picklist(['rated', 'following', 'search']),
  text: v.pipe(v.string(), v.maxLength(256)),
});
const questions = v.strictObject({
  ...scope,
  realmId: v.pipe(
    v.string(),
    v.check((id) => !!workRealmId(id)),
  ),
  prefix: v.pipe(
    v.string(),
    v.maxLength(128),
    v.check((text) => [...text].length <= 64 && [...text.normalize('NFKC')].length <= 64),
  ),
});

async function directoryReader(data: v.InferOutput<typeof groups> | v.InferOutput<typeof questions>) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const { signal } = request;
  const { env } = await import('cloudflare:workers');
  const settings = env as Partial<SessionEnv> & { WORK_RATING_SOURCES?: string };
  const { kernelClient } = await import('../../kernel/client');
  await prepareSession(request, settings);
  const authorization = viewerCredential(request);
  const reader = await preparedRatingReader(request, authorization);
  signal.throwIfAborted();
  if (reader !== data.expectedReader) throw new Error('Changed ratings reader');
  return { client: kernelClient(data.locale), request, signal, reader, authorization, settings };
}

/** Each source consumes one native page. Public discovery is independent of the Work's rating populations. */
export const readWorkCommunities = createServerFn({ method: 'POST' })
  .validator((input: v.InferOutput<typeof groups>) => v.parse(groups, input))
  .handler(async ({ data }): Promise<Window<CommunityChoice>> => {
    const { client, request, signal, reader, authorization, settings } = await directoryReader(data);
    const { cursor, locale, subjectId } = data;
    if (data.source === 'search') {
      const { readDiscovery } = await import('../../search/discovery');
      const { requestLanguages } = await import('../../kernel/languages');
      if (!data.text.trim()) throw new Error('Missing search');
      const { discovery } = await readDiscovery(
        {
          representation: 'discovery-v1',
          languages: requestLanguages(locale),
          limit: 10,
          text: data.text,
          filter: { kind: { in: ['realm'] } },
          ...(cursor ? { cursor } : {}),
        },
        (body) => client.subjects.$search.post(body, { fetch: { signal, cache: 'no-store' } }),
      );
      signal.throwIfAborted();
      if (discovery.status !== 'ready' || discovery.page.hits.length > 10) throw new Error('Realm search unavailable');
      const rows = discovery.page.hits.map((hit) => {
        if (hit.summary.kind !== 'realm' || !workRealmId(hit.key.id) || hit.key.id !== hit.summary.value.id)
          throw new Error('Unexpected search hit');
        const { id, title, address } = hit.summary.value;
        return { id, name: title, address };
      });
      return { rows, next: discovery.page.next };
    }
    if (data.source === 'following') {
      if (!authorization) throw new Error('Signed out');
      const { followedRealmPage } = await import('./work-rating-sources-read');
      const page = await followedRealmPage(client, authorization, signal, cursor ?? undefined);
      if (!page) throw new Error('Followed Realms unavailable');
      const names = await readRatingRealmLabels(client, page.ids, authorization, signal);
      return { rows: names.flatMap((name) => name ?? []), next: page.next, incomplete: names.includes(null) };
    }
    if (cursor && cursor.length > 4096) throw new Error('Invalid population cursor');
    const result = await readPreparedRatingPopulations(
      client,
      request,
      {
        id: subjectId,
        question: QUESTION,
        locale,
        expectedReader: reader,
        cursor: cursor ?? undefined,
      },
      reader,
      authorization,
    );
    if (result.result.kind !== 'ready') throw new Error('Population directory unavailable');
    const { items, next, incomplete } = result.result.value;
    const media = workRealmId(workRatingAssignments(settings.WORK_RATING_SOURCES).press?.[data.domain]);
    const rows: CommunityChoice[] = items.map(({ id, name, address }) => ({
      id,
      name,
      ...(address ? { address } : {}),
      media: id === media,
    }));
    // The configured press can still be found when it has only answered a specialist question.
    if (media && !cursor && !rows.some(({ id }) => id === media)) {
      const [label] = await readRatingRealmLabels(client, [media], authorization, signal);
      if (label) rows.unshift({ ...label, media: true });
    }
    return { rows, next, incomplete };
  });

/** Preserve all eligible rows and the native continuation, including an empty window. */
export const readWorkQuestions = createServerFn({ method: 'POST' })
  .validator((input: v.InferOutput<typeof questions>) => v.parse(questions, input))
  .handler(async ({ data }): Promise<Window<RatingQuestion>> => {
    const { client, signal, authorization } = await directoryReader(data);
    const { prefix, cursor, realmId } = data;
    const directory = await readQuestionDirectory(
      client,
      cursor ?? undefined,
      authorization ?? undefined,
      signal,
      realmId,
      { grain: 'work', ...(prefix ? { prefix } : {}) },
    );
    signal.throwIfAborted();
    if (directory.status !== 'ready') throw new Error('Question directory unavailable');
    return {
      rows: directory.page.ratingQuestions.filter((row) => activeWorkQuestion(row, realmId)),
      next: directory.page.next,
    };
  });
