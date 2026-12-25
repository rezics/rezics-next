import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ownWorkReviews } from './own-work-reviews';
import { readBoardRealm } from './board-context';
import { primaryWorkQuestion, workRatingAssignments } from '../ratings/work-sources-config';
import { QUESTION } from '../ratings/question-ids';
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
  .validator((value: { source: 'realms' | 'questions'; realmId?: string; cursor?: string }) => {
    if (
      !value ||
      !['realms', 'questions'].includes(value.source) ||
      (value.realmId !== undefined && !uuid.test(value.realmId)) ||
      (value.cursor !== undefined &&
        (typeof value.cursor !== 'string' || !value.cursor.length || value.cursor.length > 8192))
    )
      throw new Error('Invalid review rating source');
    return value;
  })
  .handler(
    async ({
      data,
    }): Promise<{
      rows: { id: string; label: string; scale?: ReviewRatingQuestionChoice['scale']; realmId?: string }[];
      next: string | null;
    }> => {
      setResponseHeader('cache-control', 'private, no-store');
      const request = getRequest();
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      if (!authorization) throw new Error('A signed-in session is required');
      const client = kernelClient();
      const options = { headers: { authorization }, fetch: { signal: request.signal, cache: 'no-store' as const } };
      const query = data.cursor ? { cursor: data.cursor } : {};
      if (data.source === 'realms') {
        const result = await client.me.realms.get({ query, ...options });
        if (result.error || !result.data) throw new Error('Realm directory unavailable');
        return { rows: result.data.items.map((row) => ({ id: row.realmId, label: row.name })), next: result.data.next };
      }
      if (data.realmId) {
        const realmId = data.realmId;
        const questionId = primaryWorkQuestion(
          workRatingAssignments((env as { WORK_RATING_SOURCES?: string }).WORK_RATING_SOURCES),
          realmId,
        );
        if (!questionId || data.cursor) return { rows: [], next: null };
        const realm = await client.realms({ realmId }).get(options);
        if (realm.error || realm.data?.realm.realmId !== realmId || realm.data.realm.state !== 'active')
          return { rows: [], next: null };
        const result = await client['rating-questions']({ questionId }).get(options);
        const question = result.data;
        if (
          result.error ||
          !question ||
          question.id !== questionId ||
          question.grain !== 'work' ||
          (questionId !== QUESTION && (question.realmId !== realmId || question.lifecycle?.state !== 'active')) ||
          (questionId === QUESTION && question.realmId !== undefined)
        )
          return { rows: [], next: null };
        return {
          rows: [
            {
              id: question.id,
              label: question.label,
              scale: question.scale,
              ...(question.realmId ? { realmId: question.realmId } : {}),
            },
          ],
          next: null,
        };
      }
      const result = await client['rating-questions'].get({
        query: { ...query, limit: 20 },
        ...options,
      });
      if (result.error || !result.data) throw new Error('Rating question directory unavailable');
      return {
        rows: result.data.ratingQuestions
          .filter((question) => question.grain === 'work' && question.lifecycle?.state !== 'retired')
          .map((question) => ({
            id: question.id,
            label: question.label,
            scale: question.scale,
            ...(question.realmId ? { realmId: question.realmId } : {}),
          })),
        next: result.data.next,
      };
    },
  );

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
  .validator((value: { questionId: string }) => {
    if (!value || !uuid.test(value.questionId)) throw new Error('Invalid rating question');
    return value;
  })
  .handler(async ({ data }): Promise<ReviewRatingQuestionChoice | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization) return null;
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
      ...(question.realmId ? { realmId: question.realmId } : {}),
      ...(realmLabel ? { realmLabel } : {}),
      ...(question.lifecycle?.state === 'retired' ? { retired: true } : {}),
    };
  });
