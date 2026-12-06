import { checkDocument, hasDocumentContent, type DocumentSnapshot } from '@rezics/document';
import { threadTitleCodeUnitLimit } from './authoring-limits';
import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedProblem } from '../kernel/platform-closed.ts';
import type { SessionEnv } from '../session/client.ts';
import { prepareSession, viewerCredential } from '../session/request.ts';
import type { DraftMediaState } from './media-state';
import { replyParentId } from './reply-context-intent';
import { replyToThreadRequest } from './reply-context-request';
import {
  erasePostRequest,
  discussionSubjectIds,
  findExistingReview,
  restorePostRequest,
  revisePostRequest,
  startThreadRequest,
  type RevisePostInput,
  type StartThreadInput,
  type VoteCitation,
} from './post-writes';
import { forgetThreadSlug, rememberThreadSlug } from './thread-href';
import { STANDARD_QUESTION_ID } from './review-vote';
import { communityPollInput } from './community-poll-draft';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type FailureReason =
  | 'closed'
  | 'forbidden'
  | 'not-found'
  | 'conflict'
  | 'media-unavailable'
  | 'invalid'
  | 'rate-limited'
  | 'unavailable';
export type WriteFailure = {
  ok: false;
  reason: FailureReason;
  retryAfter?: number;
  existingReviewId?: string;
  media?: DraftMediaState[];
};
export type ThreadResource = ReturnType<KernelClient['threads']>;
export type PostResource = ReturnType<KernelClient['posts']>;
export type ThreadCreated = NonNullable<Awaited<ReturnType<KernelClient['threads']['post']>>['data']>;
export type PostCreated = NonNullable<Awaited<ReturnType<ThreadResource['posts']['post']>>['data']>;
export type CreatedPost = PostCreated['post'];
export type CurrentPost = NonNullable<Awaited<ReturnType<PostResource['get']>>['data']>['post'];
export type RevisedPost = NonNullable<Awaited<ReturnType<PostResource['revisions']['post']>>['data']>['post'];
export type EditFailure =
  | WriteFailure
  | { ok: false; reason: 'stale'; currentPost?: CurrentPost; currentTitle?: string };

function validateMediaIds(input: object): string[] | undefined {
  if (!('mediaIds' in input) || input.mediaIds === undefined) return undefined;
  const value = input.mediaIds;
  if (!Array.isArray(value) || value.length > 32) throw new Error('Invalid contribution draft');
  const seen = new Set<string>();
  for (const id of value) {
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) throw new Error('Invalid contribution draft');
    seen.add(id);
  }
  return value;
}

function validateDraft(
  input: unknown,
  { allowText = false, allowEmptyBody = false }: { allowText?: boolean; allowEmptyBody?: boolean } = {},
): { body: DocumentSnapshot; idempotencyKey: string; mediaIds?: string[] } {
  if (
    !input ||
    typeof input !== 'object' ||
    !('body' in input) ||
    !checkDocument(input.body) ||
    (!allowText && input.body.profile !== 'blocks') ||
    (!allowEmptyBody && !hasDocumentContent(input.body)) ||
    !('idempotencyKey' in input) ||
    typeof input.idempotencyKey !== 'string' ||
    !uuid.test(input.idempotencyKey)
  )
    throw new Error('Invalid contribution draft');
  const mediaIds = validateMediaIds(input);
  return {
    body: input.body as DocumentSnapshot,
    idempotencyKey: input.idempotencyKey,
    ...(mediaIds === undefined ? {} : { mediaIds }),
  };
}

function validateVoteCitation(value: unknown): VoteCitation | undefined {
  if (value === undefined) return undefined;
  if (
    !value ||
    typeof value !== 'object' ||
    !('questionId' in value) ||
    typeof value.questionId !== 'string' ||
    !uuid.test(value.questionId) ||
    !('units' in value) ||
    typeof value.units !== 'number' ||
    !Number.isInteger(value.units) ||
    value.units < 0 ||
    value.units > (value.questionId === STANDARD_QUESTION_ID ? 20 : 4096) ||
    !('revision' in value) ||
    typeof value.revision !== 'number' ||
    !Number.isInteger(value.revision) ||
    value.revision < 1 ||
    value.revision > 2_147_483_647
  )
    throw new Error('Invalid review vote citation');
  return { questionId: value.questionId, units: value.units as number, revision: value.revision as number };
}

function reviewCitationSelection(input: object): { voteCitation?: VoteCitation; voteCitations?: VoteCitation[] } {
  if ('voteCitations' in input) {
    const values = input.voteCitations;
    if ('voteCitation' in input || !Array.isArray(values) || values.length > 5)
      throw new Error('Invalid review vote selection');
    const citations = values.map((value) => {
      const checked = validateVoteCitation(value);
      if (!checked) throw new Error('Invalid review vote citation');
      return checked;
    });
    if (new Set(citations.map((entry) => entry.questionId)).size !== citations.length)
      throw new Error('Duplicate review vote question');
    return { voteCitations: citations };
  }
  const citation = 'voteCitation' in input ? validateVoteCitation(input.voteCitation) : undefined;
  return citation ? { voteCitation: citation } : {};
}

const nativePublicationId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

function validateThreadDraft(input: unknown): StartThreadInput {
  if (
    !input ||
    typeof input !== 'object' ||
    !('title' in input) ||
    typeof input.title !== 'string' ||
    !input.title.trim() ||
    input.title.length > threadTitleCodeUnitLimit
  )
    throw new Error('Invalid thread draft');
  const licence = validateLicence(input);
  const visibility = validateThreadVisibility(input);
  const poll = 'poll' in input ? communityPollInput(input.poll) : null;
  if (
    'poll' in input &&
    (!poll || visibility === 'draft' || ('kind' in input && input.kind !== undefined && input.kind !== 'discussion'))
  )
    throw new Error('Invalid community poll');
  const draft = validateDraft(input, { allowEmptyBody: poll !== null });
  if ('placeId' in input) {
    if (
      typeof input.placeId !== 'string' ||
      !nativePublicationId.test(input.placeId) ||
      !('subjectId' in input) ||
      typeof input.subjectId !== 'string' ||
      !nativePublicationId.test(input.subjectId) ||
      'boardId' in input ||
      'realmId' in input ||
      'audienceId' in input
    )
      throw new Error('Invalid thread publication scope');
    const base = { ...draft, title: input.title, placeId: input.placeId, subjectId: input.subjectId };
    if ('kind' in input && input.kind === 'review') {
      if ('subjectIds' in input || 'mediaIds' in input || licence !== undefined || visibility !== undefined)
        throw new Error('Invalid review draft');
      return { ...base, kind: 'review', ...reviewCitationSelection(input) };
    }
    if (
      ('kind' in input && input.kind !== undefined && input.kind !== 'discussion') ||
      'voteCitation' in input ||
      'voteCitations' in input
    )
      throw new Error('Invalid discussion draft');
    const subjectIds = discussionSubjectIds(input);
    return {
      ...base,
      ...(subjectIds.length ? { subjectIds } : {}),
      ...(licence === undefined ? {} : { licence }),
      ...(visibility === undefined ? {} : { visibility }),
      ...(poll ? { poll } : {}),
    };
  }
  if (!('boardId' in input) || typeof input.boardId !== 'string' || !input.boardId || input.boardId.length > 128)
    throw new Error('Invalid thread draft');
  const base = { ...draft, boardId: input.boardId, title: input.title };
  if ('kind' in input && input.kind === 'rules') {
    if (
      'subjectIds' in input ||
      'subjectId' in input ||
      'voteCitation' in input ||
      'voteCitations' in input ||
      licence !== 'LicenseRef-rezics-terms' ||
      visibility !== undefined
    )
      throw new Error('Invalid rules draft');
    return { ...base, kind: 'rules', licence: 'LicenseRef-rezics-terms' };
  }
  if ('kind' in input && input.kind !== undefined) {
    if (
      input.kind !== 'review' ||
      'subjectIds' in input ||
      licence !== undefined ||
      visibility !== undefined ||
      !('subjectId' in input) ||
      typeof input.subjectId !== 'string' ||
      !uuid.test(input.subjectId)
    )
      throw new Error('Invalid review draft');
    const selection = reviewCitationSelection(input);
    return {
      ...base,
      kind: 'review',
      subjectId: input.subjectId,
      ...selection,
    };
  }
  if (('voteCitation' in input && input.voteCitation !== undefined) || 'voteCitations' in input)
    throw new Error('Invalid discussion draft');
  const subjectIds = discussionSubjectIds(input);
  return {
    ...base,
    ...(licence === undefined ? {} : { licence }),
    ...(visibility === undefined ? {} : { visibility }),
    ...(poll ? { poll } : {}),
    ...('subjectIds' in input
      ? { subjectIds }
      : 'subjectId' in input && typeof input.subjectId === 'string'
        ? { subjectId: subjectIds[0]! }
        : {}),
  };
}

function parseRetryAfter(value: unknown): number | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(3600, Math.ceil(seconds));
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return undefined;
  return Math.min(3600, Math.max(0, Math.ceil((date - Date.now()) / 1000)));
}

function refusal(status: number, headers: HeadersInit | undefined, body?: unknown): WriteFailure {
  if (isPlatformClosedProblem(status, body)) return { ok: false, reason: 'closed' };
  if (status === 403 || status === 401) return { ok: false, reason: 'forbidden' };
  if (status === 404) return { ok: false, reason: 'not-found' };
  if (status === 409) {
    const code = body && typeof body === 'object' && 'code' in body ? body.code : undefined;
    if (code === 'media_unavailable') return { ok: false, reason: 'media-unavailable' };
    const existingReviewId = findExistingReview(body);
    return { ok: false, reason: 'conflict', ...(existingReviewId ? { existingReviewId } : {}) };
  }
  if (status === 400 || status === 413 || status === 422) return { ok: false, reason: 'invalid' };
  if (status === 429) {
    const retryAfter = parseRetryAfter(new Headers(headers).get('retry-after'));
    return { ok: false, reason: 'rate-limited', ...(retryAfter === undefined ? {} : { retryAfter }) };
  }
  return { ok: false, reason: 'unavailable' };
}

export { refusal as threadWriteRefusal };

async function sessionBearer(): Promise<string> {
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  const credential = viewerCredential(request);
  if (!credential) throw new Error('A signed-in session is required to post.');
  return credential;
}

export const startThread = createServerFn({ method: 'POST' })
  .validator(validateThreadDraft)
  .handler(async ({ data }): Promise<{ ok: true; thread: ThreadCreated['thread'] } | WriteFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const result = await startThreadRequest(data, getRequest(), env as Partial<SessionEnv>, kernelClient(), refusal);
    if (result.ok) rememberThreadSlug(result.thread.id, result.thread.title);
    return result;
  });

export const replyToThread = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const draft = validateDraft(input);
    if (
      !input ||
      typeof input !== 'object' ||
      !('threadId' in input) ||
      typeof input.threadId !== 'string' ||
      !input.threadId ||
      input.threadId.length > 128
    )
      throw new Error('Invalid thread id');
    const parentId = replyParentId(input);
    return { ...draft, threadId: input.threadId, ...(parentId === undefined ? {} : { parentId }) };
  })
  .handler(async ({ data }): Promise<{ ok: true; post: CreatedPost } | WriteFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const authorization = await sessionBearer();
    return replyToThreadRequest(data, kernelClient(), authorization, refusal);
  });

function validatePostId(input: unknown): { postId: string } {
  if (
    !input ||
    typeof input !== 'object' ||
    !('postId' in input) ||
    typeof input.postId !== 'string' ||
    !input.postId ||
    input.postId.length > 128
  )
    throw new Error('Invalid post id');
  return { postId: input.postId };
}

function validateLicence(input: object): string | undefined {
  if (!('licence' in input) || input.licence === undefined) return undefined;
  if (typeof input.licence !== 'string' || input.licence.length < 1 || input.licence.length > 128)
    throw new Error('Invalid post licence');
  return input.licence;
}

function validateThreadVisibility(input: object): 'published' | 'draft' | undefined {
  if (!('visibility' in input) || input.visibility === undefined) return undefined;
  if (input.visibility !== 'published' && input.visibility !== 'draft') throw new Error('Invalid thread visibility');
  return input.visibility;
}

function validateRevisionVisibility(input: object): 'published' | 'draft' | undefined {
  if (!('visibility' in input) || input.visibility === undefined) return undefined;
  if (input.visibility !== 'published' && input.visibility !== 'draft') throw new Error('Invalid revision visibility');
  return input.visibility;
}

function validateEdit(input: unknown): RevisePostInput {
  const postId = validatePostId(input).postId;
  if (
    !input ||
    typeof input !== 'object' ||
    !('revisionId' in input) ||
    typeof input.revisionId !== 'string' ||
    !input.revisionId ||
    input.revisionId.length > 128
  )
    throw new Error('Invalid post revision');
  const licence = validateLicence(input);
  const subjectIds = 'subjectIds' in input ? discussionSubjectIds(input) : undefined;
  let boardId: string | undefined;
  if ('boardId' in input && input.boardId !== undefined) {
    if (typeof input.boardId !== 'string' || input.boardId.length === 0 || input.boardId.length > 128)
      throw new Error('Invalid post board');
    boardId = input.boardId;
  }
  let title: string | undefined;
  if ('title' in input && input.title !== undefined) {
    if (
      typeof input.title !== 'string' ||
      input.title.trim().length === 0 ||
      input.title.length > threadTitleCodeUnitLimit
    )
      throw new Error('Invalid post title');
    title = input.title;
  }
  const visibility = validateRevisionVisibility(input);
  const readCurrentDiscussionTitle = 'readCurrentDiscussionTitle' in input && input.readCurrentDiscussionTitle === true;
  // The revision writer verifies the original Text bytes for a draft Subject update.
  const draft = validateDraft(input, {
    allowText:
      visibility === 'published' || (visibility === 'draft' && subjectIds !== undefined && title === undefined),
  });
  return {
    ...draft,
    postId,
    revisionId: input.revisionId,
    ...reviewCitationSelection(input),
    ...(licence === undefined ? {} : { licence }),
    ...(subjectIds === undefined ? {} : { subjectIds }),
    ...(boardId === undefined ? {} : { boardId }),
    ...(title === undefined ? {} : { title }),
    ...(visibility === undefined ? {} : { visibility }),
    ...(readCurrentDiscussionTitle ? { readCurrentDiscussionTitle } : {}),
  };
}

export const revisePost = createServerFn({ method: 'POST' })
  .validator(validateEdit)
  .handler(async ({ data }): Promise<{ ok: true; post: RevisedPost } | EditFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    return revisePostRequest(data, getRequest(), env as Partial<SessionEnv>, kernelClient(), refusal);
  });

export const erasePost = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const { postId } = validatePostId(input);
    if (
      !input ||
      typeof input !== 'object' ||
      !('idempotencyKey' in input) ||
      typeof input.idempotencyKey !== 'string' ||
      !uuid.test(input.idempotencyKey)
    )
      throw new Error('Invalid post deletion');
    if (
      'openingThreadId' in input &&
      (typeof input.openingThreadId !== 'string' || !input.openingThreadId || input.openingThreadId.length > 128)
    )
      throw new Error('Invalid opening thread id');
    return {
      postId,
      idempotencyKey: input.idempotencyKey,
      ...('openingThreadId' in input && typeof input.openingThreadId === 'string'
        ? { openingThreadId: input.openingThreadId }
        : {}),
    };
  })
  .handler(async ({ data }): Promise<{ ok: true } | WriteFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const result = await erasePostRequest(data, getRequest(), env as Partial<SessionEnv>, kernelClient(), refusal);
    if (result.ok && data.openingThreadId) forgetThreadSlug(data.openingThreadId);
    return result;
  });

export const restorePost = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const { postId } = validatePostId(input);
    if (
      !input ||
      typeof input !== 'object' ||
      !('idempotencyKey' in input) ||
      typeof input.idempotencyKey !== 'string' ||
      !uuid.test(input.idempotencyKey)
    )
      throw new Error('Invalid post restoration');
    return { postId, idempotencyKey: input.idempotencyKey };
  })
  .handler(async ({ data }): Promise<{ ok: true } | WriteFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    return restorePostRequest(data, getRequest(), env as Partial<SessionEnv>, kernelClient(), refusal);
  });
