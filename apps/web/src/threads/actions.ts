import { isInteractiveAttachment } from '@rezics/operations/interactive-post';
import { classifiedOpeningFailure, openingClassification } from './opening-classification';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { REVIEW_TAG_LIMIT } from '@rezics/composition';
import { checkDocument, hasDocumentContent, type DocumentSnapshot } from '@rezics/document';
import { threadTitleCodeUnitLimit } from './authoring-limits';
import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { problemCode } from '../kernel/problem-code';
import { isPlatformClosedProblem } from '../kernel/platform-closed.ts';
import { retryAfterSeconds } from '../kernel/retry-after.ts';
import type { SessionEnv } from '../session/client.ts';
import { prepareReaderSession, prepareSession, viewerCredential } from '../session/request.ts';
import { readDraftMediaStates, type DraftMediaState } from './media-state';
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
import { publicationAuthor } from '../accounts/publishing/contract';
import { isPublicationScopeId } from './publication-scope';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type FailureReason =
  | 'closed'
  | 'thread-locked'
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
  recheckClassification?: true;
  idempotencyConflict?: true;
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
  {
    allowText = false,
    allowEmptyBody = false,
    openingKey = false,
  }: {
    allowText?: boolean;
    allowEmptyBody?: boolean;
    openingKey?: boolean;
  } = {},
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
    !(openingKey ? /^[ -~]{1,255}$/u : uuid).test(input.idempotencyKey)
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

function reviewThemeSelection(input: object) {
  if (!('reviewTagIds' in input)) return {};
  const tags = input.reviewTagIds;
  if (
    !Array.isArray(tags) ||
    tags.length > REVIEW_TAG_LIMIT ||
    !tags.every(isPublicationScopeId) ||
    new Set(tags).size !== tags.length
  )
    throw new Error('Invalid review themes');
  return { reviewTagIds: [...tags] };
}

function presentationInput(input: object, draft: boolean) {
  if (!('presentation' in input) || input.presentation === undefined) return {};
  if (!isInteractiveAttachment(input.presentation) || (!draft && !input.presentation.approvalId))
    throw new Error('Invalid interactive presentation');
  return { presentation: input.presentation };
}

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
  const presentation = presentationInput(input, visibility === 'draft');
  const draft = validateDraft(input, {
    allowEmptyBody: poll !== null,
    openingKey: !!presentation.presentation,
    allowText: !!presentation.presentation,
  });
  const author = publicationAuthor(input);
  const placeId = 'placeId' in input ? input.placeId : undefined;
  const subjectId = 'subjectId' in input ? input.subjectId : undefined;
  const question = 'question' in input;
  if (
    presentation.presentation &&
    (question || poll || author.publishingAs || ('kind' in input && input.kind === 'review'))
  )
    throw new Error('Invalid interactive discussion');
  if (question && (input.question !== true || !isPublicationScopeId(subjectId)))
    throw new Error('A question must name a subject');
  if (
    !isPublicationScopeId(placeId) ||
    ('subjectId' in input && !isPublicationScopeId(subjectId)) ||
    'audienceId' in input ||
    'boardId' in input ||
    'realmId' in input
  )
    throw new Error('Invalid thread publication scope');
  const base = {
    ...draft,
    title: input.title,
    placeId,
  };
  if ('kind' in input && input.kind === 'review') {
    if (
      'classification' in input ||
      author.publishingAs ||
      typeof subjectId !== 'string' ||
      question ||
      'subjectIds' in input ||
      'mediaIds' in input ||
      licence !== undefined ||
      visibility !== undefined
    )
      throw new Error('Invalid review draft');
    return {
      ...base,
      kind: 'review',
      subjectId,
      ...reviewThemeSelection(input),
      ...reviewCitationSelection(input),
    };
  }
  if (
    ('kind' in input && input.kind !== undefined && input.kind !== 'discussion') ||
    'reviewTagIds' in input ||
    'voteCitation' in input ||
    'voteCitations' in input
  )
    throw new Error('Invalid discussion draft');
  const subjectIds = discussionSubjectIds(input);
  if (
    author.publishingAs &&
    (poll || visibility === 'draft' || question || subjectId || subjectIds.length || draft.mediaIds?.length)
  )
    throw new Error('Invalid delegated discussion');
  return {
    ...base,
    ...author,
    ...presentation,
    ...openingClassification(input, visibility !== 'draft'),
    ...(typeof subjectId === 'string' ? { subjectId } : {}),
    ...(subjectIds.length ? { subjectIds } : {}),
    ...(question ? { question: true as const } : {}),
    ...(licence === undefined ? {} : { licence }),
    ...(visibility === undefined ? {} : { visibility }),
    ...(poll ? { poll } : {}),
  };
}

function refusal(status: number, headers: HeadersInit | undefined, body?: unknown): WriteFailure {
  if (isPlatformClosedProblem(status, body)) return { ok: false, reason: 'closed' };
  if (status === 403 || status === 401) return { ok: false, reason: 'forbidden' };
  if (status === 404) return { ok: false, reason: 'not-found' };
  if (status === 409) {
    const code = problemCode(body);
    if (code === 'thread_locked') return { ok: false, reason: 'thread-locked' };
    if (code === 'media_unavailable') return { ok: false, reason: 'media-unavailable' };
    const existingReviewId = findExistingReview(body);
    return { ok: false, reason: 'conflict', ...(existingReviewId ? { existingReviewId } : {}) };
  }
  if (status === 400 || status === 413 || status === 422) return { ok: false, reason: 'invalid' };
  if (status === 429) {
    const retryAfter = retryAfterSeconds(new Headers(headers).get('retry-after'), 86400);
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
    if (result.ok && result.thread.visibility === 'published')
      rememberThreadSlug(result.thread.id, result.thread.title);
    return result;
  });

export const publishVideoComment = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    const draft = validateDraft(input);
    if (
      !input ||
      typeof input !== 'object' ||
      !('subjectId' in input && isPublicationScopeId(input.subjectId)) ||
      !('placeId' in input && isPublicationScopeId(input.placeId)) ||
      !('viewerId' in input && isPublicationScopeId(input.viewerId))
    )
      throw new TypeError('Invalid comment destination');
    return {
      ...draft,
      subjectId: input.subjectId,
      placeId: input.placeId,
      viewerId: input.viewerId,
      ...openingClassification(input, true),
    };
  })
  .handler(async ({ data }): Promise<{ ok: true; threadId: string } | WriteFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { viewerId, subjectId, placeId, idempotencyKey, body, mediaIds, classification } = data;
    const reader = await prepareReaderSession(getRequest(), env as Partial<SessionEnv>, viewerId);
    if (reader.kind !== 'ready') return { ok: false, reason: reader.kind === 'denied' ? 'forbidden' : 'unavailable' };
    const client = kernelClient();
    const headers = { authorization: reader.authorization, 'idempotency-key': JSON.stringify(idempotencyKey) };
    const result = await client.threads.post(
      {
        subjectId,
        placeId,
        comment: true,
        title: null,
        visibility: 'published',
        body,
        ...(classification ? { classification } : {}),
        licence: 'LicenseRef-rezics-terms',
        ...(mediaIds?.length ? { mediaIds } : {}),
      },
      { headers },
    );
    if (result.error) {
      if (classification) {
        const classified = classifiedOpeningFailure(result);
        if (classified) return classified;
      }
      const failure = refusal(result.status, result.headers, result.error.value);
      if (failure.reason === 'media-unavailable')
        failure.media = await readDraftMediaStates(client, reader.authorization, mediaIds ?? []);
      return failure;
    }
    const thread = result.data.thread;
    if (
      thread.comment !== true ||
      thread.placeId !== placeId ||
      thread.subjectIds.length !== 1 ||
      thread.subjectIds[0] !== subjectId ||
      thread.kind !== 'discussion' ||
      thread.title !== null ||
      thread.authorId !== viewerId ||
      thread.visibility !== 'published'
    )
      return { ok: false, reason: 'unavailable' };
    return { ok: true, threadId: thread.id };
  });

export const replyToThread = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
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
    const author = publicationAuthor(input);
    const presentation = presentationInput(input, false);
    const draft = validateDraft(input, { allowText: !!presentation.presentation });
    const licence = presentation.presentation ? validateLicence(input) : undefined;
    if (author.publishingAs && (draft.mediaIds?.length || presentation.presentation))
      throw new Error('Invalid delegated reply');
    return {
      ...draft,
      ...author,
      ...presentation,
      ...(licence ? { licence } : {}),
      threadId: input.threadId,
      ...(parentId === undefined ? {} : { parentId }),
    };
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
  let translation: RevisePostInput['translation'];
  if ('translation' in input) {
    const choice = input.translation;
    if (
      !choice ||
      typeof choice !== 'object' ||
      !('language' in choice) ||
      !('sourceLanguage' in choice) ||
      typeof choice.language !== 'string' ||
      canonicalLanguageKey(choice.language) !== choice.language ||
      typeof choice.sourceLanguage !== 'string' ||
      canonicalLanguageKey(choice.sourceLanguage) !== choice.sourceLanguage ||
      choice.sourceLanguage === choice.language ||
      ('title' in choice &&
        (typeof choice.title !== 'string' || !choice.title.trim() || [...choice.title].length > 1024))
    )
      throw new Error('Invalid translation');
    translation = {
      language: choice.language,
      sourceLanguage: choice.sourceLanguage,
      ...('title' in choice && typeof choice.title === 'string' ? { title: choice.title } : {}),
    };
  }
  const presentation =
    'presentation' in input && input.presentation === null
      ? { presentation: null }
      : presentationInput(input, visibility === 'draft');
  if (
    'presentation' in presentation &&
    (translation || 'reviewTagIds' in input || 'voteCitation' in input || 'voteCitations' in input)
  )
    throw new Error('Invalid interactive revision');
  const readCurrentOpeningTitle =
    'readCurrentOpeningTitle' in input &&
    (input.readCurrentOpeningTitle === 'review' || input.readCurrentOpeningTitle === 'discussion')
      ? input.readCurrentOpeningTitle
      : undefined;
  // For text-only sources and empty poll openings the writer verifies the pinned original bytes.
  const openingLinks =
    visibility === undefined &&
    !translation &&
    subjectIds !== undefined &&
    readCurrentOpeningTitle === 'discussion' &&
    boardId === undefined;
  const draft = validateDraft(input, {
    allowEmptyBody: openingLinks,
    allowText:
      'presentation' in presentation ||
      openingLinks ||
      !!translation ||
      visibility === 'published' ||
      (visibility === 'draft' && subjectIds !== undefined && title === undefined),
  });
  return {
    ...draft,
    ...presentation,
    postId,
    revisionId: input.revisionId,
    ...openingClassification(input, visibility === 'published' && !translation),
    ...reviewThemeSelection(input),
    ...(translation ? { translation } : {}),
    ...reviewCitationSelection(input),
    ...(licence === undefined ? {} : { licence }),
    ...(subjectIds === undefined ? {} : { subjectIds }),
    ...(boardId === undefined ? {} : { boardId }),
    ...(title === undefined ? {} : { title }),
    ...(visibility === undefined ? {} : { visibility }),
    ...(readCurrentOpeningTitle ? { readCurrentOpeningTitle } : {}),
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
