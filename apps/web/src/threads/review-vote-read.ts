import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ownWorkReviews } from './own-work-reviews';
import { readBoardRealm } from './board-context';
import { activeRealmQuestion, workRealmId } from '../ratings/work-sources-config';
import { QUESTION_CURSOR_LIMIT, readQuestionDirectory, readQuestionPoint } from '../features/pages/home-feed-questions';
import { preparedRatingReader } from '../features/pages/subject-ratings';
import { readRatingRealmLabels } from '../features/pages/subject-rating-populations';
import { locales } from '../paraglide/runtime.js';
import * as v from 'valibot';
import type { ReviewRatingQuestionChoice } from './review-rating-display';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import {
  CURRENT_REVIEW_VOTE_UNAVAILABLE,
  loadCurrentReviewVote,
  type CurrentReviewVoteReadResult,
} from './review-vote';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Existing private read seam; callers never submit a vote the viewer did not explicitly select. */
export const readCurrentReviewVote = createServerFn({ method: 'GET' })
  .validator((input: unknown): { expectedReader: string; subjectId: string; questionId?: string } => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('expectedReader' in input) ||
      typeof input.expectedReader !== 'string' ||
      !uuid.test(input.expectedReader) ||
      !('subjectId' in input) ||
      typeof input.subjectId !== 'string' ||
      !uuid.test(input.subjectId)
    )
      throw new Error('Invalid review subject');
    const reader = { expectedReader: input.expectedReader, subjectId: input.subjectId };
    if (!('questionId' in input)) return reader;
    if (typeof input.questionId !== 'string' || !uuid.test(input.questionId))
      throw new Error('Invalid rating question');
    return { ...reader, questionId: input.questionId };
  })
  .handler(async ({ data }): Promise<CurrentReviewVoteReadResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.expectedReader) return CURRENT_REVIEW_VOTE_UNAVAILABLE;
    return loadCurrentReviewVote(kernelClient(), data.subjectId, authorization, data.questionId, request.signal);
  });

export const readReviewRatingChoices = createServerFn({ method: 'GET' })
  .validator((value: { source: 'realms'; expectedReader?: string; cursor?: string }) => {
    if (
      !value ||
      value.source !== 'realms' ||
      (value.expectedReader !== undefined && !uuid.test(value.expectedReader)) ||
      (value.cursor !== undefined &&
        (typeof value.cursor !== 'string' || !value.cursor.length || value.cursor.length > 8192))
    )
      throw new Error('Invalid review rating source');
    return value;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || (data.expectedReader && sessionSubject(request) !== data.expectedReader))
      throw new Error('Review reader changed');
    const result = await kernelClient().me.realms.get({
      query: data.cursor ? { cursor: data.cursor } : {},
      headers: { authorization },
      fetch: { signal: request.signal, cache: 'no-store' },
    });
    if (result.error || !result.data) throw new Error('Realm directory unavailable');
    return { rows: result.data.items.map((row) => ({ id: row.realmId, label: row.name })), next: result.data.next };
  });

const audience = {
  expectedReader: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(128))),
  locale: v.picklist(locales),
};
const directory = v.strictObject({
  ...audience,
  grain: v.picklist(['work', 'release']),
  realmId: v.optional(
    v.pipe(
      v.string(),
      v.check((id) => !!workRealmId(id)),
    ),
  ),
  prefix: v.pipe(
    v.string(),
    v.maxLength(128),
    v.check((s) => !s.includes('\0') && [...s].length <= 64 && [...s.normalize('NFKC')].length <= 64),
  ),
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(QUESTION_CURSOR_LIMIT))),
});
const criterion = v.strictObject({ ...audience, questionId: v.pipe(v.string(), v.uuid()) });

/** Anonymous windows stay anonymous even if the browser signs in while a request is pending. */
async function reviewReader({ expectedReader, locale }: v.InferOutput<typeof criterion | typeof directory>) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  let authorization: string | undefined;
  if (expectedReader !== null) {
    await prepareSession(request, env as Partial<SessionEnv>);
    authorization = viewerCredential(request) ?? undefined;
    if (!authorization || (await preparedRatingReader(request, authorization)) !== expectedReader)
      throw new Error('Review reader changed');
  }
  return { client: kernelClient(locale), authorization, signal: request.signal };
}

/** A rating source and a publication place are independent. Only Realm directories accept native filters. */
export const readReviewQuestions = createServerFn({ method: 'GET' })
  .validator((input: v.InferOutput<typeof directory>) => v.parse(directory, input))
  .handler(async ({ data }) => {
    const { client, authorization, signal } = await reviewReader(data);
    const { cursor, realmId, grain, prefix } = data;
    const result = await readQuestionDirectory(
      client,
      cursor ?? undefined,
      authorization,
      signal,
      realmId,
      realmId ? { grain, ...(prefix ? { prefix } : {}) } : undefined,
    );
    signal.throwIfAborted();
    if (result.status !== 'ready') throw new Error('Review questions unavailable');
    return {
      rows: result.page.ratingQuestions.filter((q) =>
        realmId ? activeRealmQuestion(q, realmId, grain) : q.grain === grain,
      ),
      next: result.page.next,
    };
  });

export const readSelectedReviewCriterion = createServerFn({ method: 'GET' })
  .validator((input: v.InferOutput<typeof criterion>) => v.parse(criterion, input))
  .handler(async ({ data }) => {
    const { client, authorization, signal } = await reviewReader(data);
    const result = await readQuestionPoint(client, data.questionId, authorization, signal);
    signal.throwIfAborted();
    if (result.status !== 'ready') return null;
    const { question } = result;
    if (!question.realmId) return question;
    const [realm] = await readRatingRealmLabels(client, [question.realmId], authorization ?? null, signal);
    return realm ? { ...question, realmLabel: realm.name } : question;
  });

export const readOwnRatingReviews = createServerFn({ method: 'GET' })
  .validator((value: { expectedReader: string; subjectId: string; questionId?: string; cursor?: string }) => {
    if (
      !value ||
      typeof value.expectedReader !== 'string' ||
      !uuid.test(value.expectedReader) ||
      typeof value.subjectId !== 'string' ||
      !uuid.test(value.subjectId) ||
      (value.questionId !== undefined && (typeof value.questionId !== 'string' || !uuid.test(value.questionId))) ||
      (value.cursor !== undefined &&
        (typeof value.cursor !== 'string' || !value.cursor.length || value.cursor.length > 4096))
    )
      throw new Error('Invalid review reference');
    return value;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const author = sessionSubject(request);
    if (!authorization || !author || author !== data.expectedReader) throw new Error('Review reader changed');
    const client = kernelClient();
    const page = await ownWorkReviews(client, authorization, author, data.subjectId, request.signal, {
      ...(data.questionId ? { questionId: data.questionId } : {}),
      ...(data.cursor ? { cursor: data.cursor } : {}),
    });
    // At most one live review per place. Never substitute a rating question's Realm for the publication place.
    const rows = await Promise.all(
      page.rows.map(async (row) => {
        if (row.placeId === PAGE_GLOBAL_CONTEXT) return { ...row, realm: null };
        const realm = await readBoardRealm(client, row.placeId, authorization);
        return { ...row, realm: realm?.title ?? null };
      }),
    );
    request.signal.throwIfAborted();
    return { rows, next: page.next };
  });

export const readReviewRatingQuestion = createServerFn({ method: 'GET' })
  .validator((value: { expectedReader: string; questionId: string }) => {
    if (!value || !uuid.test(value.expectedReader) || !uuid.test(value.questionId))
      throw new Error('Invalid rating question');
    return value;
  })
  .handler(async ({ data }): Promise<ReviewRatingQuestionChoice | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.expectedReader) return null;
    const client = kernelClient();
    const options = { headers: { authorization }, fetch: { signal: request.signal, cache: 'no-store' as const } };
    const result = await client['rating-questions']({ questionId: data.questionId }).get(options);
    const question = result.data;
    if (result.error || !question || question.id !== data.questionId) return null;
    let realmLabel: string | undefined;
    if (question.realmId) {
      const realm = await client.realms({ realmId: question.realmId }).get(options);
      if (!realm.data || realm.error || realm.data.realm.realmId !== question.realmId) return null;
      realmLabel = realm.data.realm.title ?? undefined;
    }
    return {
      id: question.id,
      label: question.label,
      scale: question.scale,
      ...(question.meaning ? { meaning: question.meaning } : {}),
      ...(question.realmId ? { realmId: question.realmId } : {}),
      ...(realmLabel ? { realmLabel } : {}),
      ...(question.lifecycle?.state === 'retired' ? { retired: true } : {}),
    };
  });
