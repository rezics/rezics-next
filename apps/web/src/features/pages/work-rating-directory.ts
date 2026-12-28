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
import { QUESTION_CURSOR_LIMIT, readQuestionDirectory } from './home-feed-questions';
import { readRatingPopulationWindow } from './subject-rating-populations';
import { isPopulationAddress } from './rating-population-value';
import {
  communityChoice,
  exactWorkCommunity,
  joinedWorkCommunities,
  workCommunityLabels,
  workQuestionPage,
  type CommunityChoice,
  type WorkQuestionChoice,
} from './work-rating-directory-read';

export type { CommunityChoice, WorkQuestionChoice };
type Window<Row> = { rows: Row[]; next: string | null; incomplete?: boolean };
const scope = {
  locale: v.pipe(
    v.string(),
    v.check((value) => locales.some((locale) => locale === value)),
  ),
  subjectId: v.pipe(v.string(), v.uuid()),
  expectedReader: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(128))),
};
const groups = v.strictObject({
  ...scope,
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(32768))),
  domain: v.picklist(['book', 'game', 'screen', 'asset']),
  source: v.picklist(['rated', 'following', 'mine', 'search', 'exact']),
  text: v.pipe(v.string(), v.maxLength(256)),
});
const questionWindow = v.strictObject({
  ...scope,
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(QUESTION_CURSOR_LIMIT))),
  prefix: v.pipe(
    v.string(),
    v.maxLength(128),
    v.check((text) => !text.includes('\0') && [...text].length <= 64 && [...text.normalize('NFKC')].length <= 64),
  ),
});
const questions = v.strictObject({
  ...questionWindow.entries,
  realmId: v.pipe(
    v.string(),
    v.check((id) => !!workRealmId(id)),
  ),
});

async function directoryReader(data: { expectedReader: string | null; locale: string }) {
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
  return { client: kernelClient(data.locale), signal, authorization, settings };
}

/** Each source consumes one native page. Public discovery is independent of the Work's rating populations. */
export const readWorkCommunities = createServerFn({ method: 'POST' })
  .validator((input: v.InferOutput<typeof groups>) => v.parse(groups, input))
  .handler(async ({ data }): Promise<Window<CommunityChoice>> => {
    const { client, signal, authorization, settings } = await directoryReader(data);
    const { cursor, locale, subjectId, text } = data;
    if (data.source === 'exact') {
      if (cursor) throw new Error('Unexpected point cursor');
      const match = await exactWorkCommunity(client, authorization, signal, text);
      return { rows: match ? [match] : [], next: null };
    }
    if (data.source === 'mine') {
      if (!authorization) throw new Error('Signed out');
      return joinedWorkCommunities(client, authorization, signal, cursor);
    }
    if (data.source === 'search') {
      const { readDiscovery } = await import('../../search/discovery');
      const { requestLanguages } = await import('../../kernel/languages');
      if (!text.trim()) throw new Error('Missing search');
      // A bare address need not appear in the public name index. Preserve
      // discovery when a title and a different Realm's address both match.
      let incomplete = false;
      const [search, exact] = await Promise.all([
        readDiscovery(
          {
            representation: 'discovery-v1',
            languages: requestLanguages(locale),
            limit: 10,
            text,
            filter: { kind: { in: ['realm'] } },
            ...(cursor ? { cursor } : {}),
          },
          (body) => client.subjects.$search.post(body, { fetch: { signal, cache: 'no-store' } }),
        ),
        !cursor && isPopulationAddress(text)
          ? exactWorkCommunity(client, authorization, signal, 'r/' + text).catch(() => {
              incomplete = true;
              return null;
            })
          : null,
      ]);
      signal.throwIfAborted();
      const { discovery } = search;
      if (discovery.status !== 'ready') {
        if (exact) return { rows: [exact], next: null, incomplete: true };
        throw new Error('Realm search unavailable');
      }
      if (discovery.page.hits.length > 10 || (cursor && discovery.page.next === cursor))
        throw new Error('Unexpected search page');
      const rows = discovery.page.hits.map((hit) => {
        if (hit.summary.kind !== 'realm' || hit.key.id !== hit.summary.value.id)
          throw new Error('Unexpected search hit');
        return communityChoice(hit.summary.value);
      });
      return {
        rows: exact ? [exact, ...rows.filter(({ id }) => id !== exact.id)] : rows,
        next: discovery.page.next,
        incomplete,
      };
    }
    if (data.source === 'following') {
      if (!authorization) throw new Error('Signed out');
      const { followedRealmPage } = await import('./work-rating-sources-read');
      const page = await followedRealmPage(client, authorization, signal, cursor ?? undefined);
      if (!page || (cursor && page.next === cursor)) throw new Error('Followed Realms unavailable');
      return { ...(await workCommunityLabels(client, authorization, signal, page.ids)), next: page.next };
    }
    if (cursor && cursor.length > 4096) throw new Error('Invalid population cursor');
    const result = await readRatingPopulationWindow(
      client,
      { id: subjectId, question: QUESTION, cursor: cursor ?? undefined },
      authorization,
      signal,
    );
    if (result.kind !== 'ready') throw new Error('Population directory unavailable');
    const { ids, next } = result.value;
    if (cursor && next === cursor) throw new Error('Repeated population cursor');
    const labels = await workCommunityLabels(client, authorization, signal, ids);
    const media = workRealmId(workRatingAssignments(settings.WORK_RATING_SOURCES).press?.[data.domain]);
    // The configured press can still be found when it has only answered a specialist question.
    if (media && !cursor && !ids.includes(media)) {
      const label = await exactWorkCommunity(client, authorization, signal, media).catch(() => {
        labels.incomplete = true;
        return null;
      });
      signal.throwIfAborted();
      if (label) labels.rows.unshift(label);
    }
    return {
      rows: labels.rows.map((row) => ({ ...row, media: row.id === media })),
      next,
      incomplete: labels.incomplete,
    };
  });

/** Question-first discovery is independent of memberships, follows and existing votes on this Work. */
export const readWorkQuestionDirectory = createServerFn({ method: 'POST' })
  .validator((input: v.InferOutput<typeof questionWindow>) => v.parse(questionWindow, input))
  .handler(async ({ data }): Promise<Window<WorkQuestionChoice>> => {
    const { client, signal, authorization } = await directoryReader(data);
    return workQuestionPage(client, authorization, signal, data);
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
