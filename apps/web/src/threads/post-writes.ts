import { classifiedOpeningFailure } from './opening-classification';
import type { InteractiveAttachment } from '@rezics/operations/interactive-post';
import type { KernelClient, PublishingAs } from '@rezics/client';
import { hasDocumentContent, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { isPlatformClosedError } from '../kernel/platform-closed.ts';
import type { SessionEnv } from '../session/client.ts';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request.ts';
import { readDraftMediaStates } from './media-state';
import type { EditFailure, RevisedPost, WriteFailure } from './actions';
import type { CommunityPollInput } from './community-poll-draft';
import {
  discussionSubjectLimit,
  isPublicationScopeId,
  type OpeningClassification,
  type PublicationScope,
} from './publication-scope';

type Refusal = (status: number, headers: HeadersInit | undefined, body?: unknown) => WriteFailure;
export type StartedThread = NonNullable<Awaited<ReturnType<KernelClient['threads']['post']>>['data']>['thread'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type StartThreadBase = {
  title: string;
  body: DocumentSnapshot;
  idempotencyKey: string;
  mediaIds?: string[];
};

export type VoteCitation = { questionId: string; units: number; revision: number };
type ReviewFields = {
  kind: 'review';
  subjectId: string;
  subjectIds?: never;
  question?: never;
  reviewTagIds?: string[];
  voteCitation?: VoteCitation;
  voteCitations?: VoteCitation[];
};
type DiscussionFields = {
  presentation?: InteractiveAttachment;
  classification?: OpeningClassification;
  kind?: undefined;
  publishingAs?: PublishingAs;
  question?: true;
  voteCitation?: undefined;
  licence?: string;
  visibility?: 'published' | 'draft';
  poll?: CommunityPollInput;
};
export type StartThreadInput = StartThreadBase &
  PublicationScope &
  (ReviewFields | (DiscussionFields & { subjectId?: string; subjectIds?: string[] }));

/** Validate without coercion, deduplication or truncation; order is part of the command intent. */
export function discussionSubjectIds(input: object): string[] {
  if ('subjectId' in input && !('placeId' in input)) throw new Error('Invalid discussion subject');
  if (!('subjectIds' in input)) return [];
  const ids = input.subjectIds;
  if (!Array.isArray(ids) || ids.length > discussionSubjectLimit) throw new Error('Invalid discussion subjects');
  const seen = new Set<string>();
  for (const id of ids) {
    if (!isPublicationScopeId(id) || seen.has(id)) throw new Error('Invalid discussion subjects');
    seen.add(id);
  }
  return [...ids];
}

/** Reads the optional author-owned review id returned by the native conflict response. */
export function findExistingReview(problem: unknown): string | undefined {
  if (!problem || typeof problem !== 'object' || !('existingThreadId' in problem)) return undefined;
  const id = problem.existingThreadId;
  return typeof id === 'string' && uuid.test(id) ? id : undefined;
}

export async function startThreadRequest(
  input: StartThreadInput,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  client: KernelClient,
  refusal: Refusal,
): Promise<{ ok: true; thread: StartedThread } | WriteFailure> {
  if (input.kind === 'review' && 'subjectIds' in input) throw new Error('Invalid review draft');
  const subjectIds = input.kind === 'review' ? undefined : discussionSubjectIds(input);
  await prepareSession(request, sessionEnv);
  const authorization = viewerCredential(request);
  if (!authorization) throw new Error('A signed-in session is required to post.');
  try {
    const citations =
      input.kind === 'review'
        ? {
            kind: 'review' as const,
            ...(input.reviewTagIds ? { reviewTagIds: input.reviewTagIds } : {}),
            ...(input.voteCitations ? { voteCitations: input.voteCitations } : {}),
            ...(input.voteCitation ? { voteCitation: input.voteCitation } : {}),
          }
        : undefined;
    const poll = input.kind === undefined && input.poll ? { poll: input.poll } : {};
    const result = await client.threads.post(
      {
        placeId: input.placeId,
        ...(input.subjectId === undefined ? {} : { subjectId: input.subjectId }),
        ...(citations ?? (subjectIds?.length ? { subjectIds } : {})),
        ...poll,
        ...(input.kind === undefined && input.presentation ? { presentation: input.presentation } : {}),
        ...(input.kind === undefined && input.classification ? { classification: input.classification } : {}),
        ...(input.kind === undefined && input.publishingAs ? { publishingAs: input.publishingAs } : {}),
        ...(input.question ? { question: true as const } : {}),
        title: input.title,
        body: input.body,
        licence: 'licence' in input ? (input.licence ?? 'LicenseRef-rezics-terms') : 'LicenseRef-rezics-terms',
        visibility: input.kind === undefined ? (input.visibility ?? 'published') : 'published',
        ...(input.mediaIds === undefined || input.mediaIds.length === 0 ? {} : { mediaIds: input.mediaIds }),
      },
      {
        headers: { authorization, 'idempotency-key': JSON.stringify(input.idempotencyKey) } as {
          'idempotency-key': string;
        },
      },
    );
    if (result.error) {
      if (input.kind === undefined && input.classification) {
        const classified = classifiedOpeningFailure(result);
        if (classified) return classified;
      }
      const failure = refusal(result.status, result.headers, result.error.value);
      if (failure.reason === 'media-unavailable') {
        failure.media = await readDraftMediaStates(client, authorization, input.mediaIds ?? []);
      }
      if (failure.reason === 'conflict' && input.kind === 'review') {
        const authorId = sessionSubject(request);
        if (authorId) {
          const existingReviewId = findExistingReview(result.error.value);
          if (existingReviewId) return { ...failure, existingReviewId };
        }
      }
      return failure;
    }
    return { ok: true, thread: result.data.thread };
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}

export type RevisePostInput = {
  presentation?: InteractiveAttachment | null;
  reviewTagIds?: string[];
  translation?: { language: string; sourceLanguage: string; title?: string };
  voteCitations?: VoteCitation[];
  voteCitation?: VoteCitation;
  postId: string;
  revisionId: string;
  body: import('@rezics/document').DocumentSnapshot;
  idempotencyKey: string;
  mediaIds?: string[];
  licence?: string;
  subjectIds?: string[];
  boardId?: string;
  title?: string;
  visibility?: 'draft' | 'published';
  classification?: OpeningClassification;
  readCurrentOpeningTitle?: 'review' | 'discussion';
};

export type ErasePostInput = { postId: string; idempotencyKey: string };
export type RestorePostInput = { postId: string; idempotencyKey: string };

async function sessionAuthorization(request: Request, sessionEnv: Partial<SessionEnv>): Promise<string> {
  await prepareSession(request, sessionEnv);
  const authorization = viewerCredential(request);
  if (!authorization) throw new Error('A signed-in session is required to edit posts.');
  return authorization;
}

export async function revisePostRequest(
  input: RevisePostInput,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  client: KernelClient,
  refusal: Refusal,
): Promise<{ ok: true; post: RevisedPost } | EditFailure> {
  const authorization = await sessionAuthorization(request, sessionEnv);
  try {
    const openingLinks =
      input.visibility === undefined &&
      input.subjectIds !== undefined &&
      input.readCurrentOpeningTitle === 'discussion' &&
      !input.translation;
    if (
      input.presentation === undefined &&
      ((input.visibility === 'draft' && input.body.profile === 'text') ||
        (openingLinks && (input.body.profile === 'text' || !hasDocumentContent(input.body))))
    ) {
      if (
        input.subjectIds === undefined ||
        (!openingLinks && input.title !== undefined) ||
        input.voteCitation ||
        input.voteCitations
      )
        return { ok: false, reason: 'invalid' };
      // Read the pinned base so an exact retry can still dispatch after its first revision commits.
      const base = await client
        .posts({ id: input.postId })
        .revisions({ revisionId: input.revisionId })
        .get({ headers: { authorization }, fetch: { cache: 'no-store', signal: request.signal } });
      if (base.error) return refusal(base.status, base.headers, base.error.value);
      const original = base.data?.post;
      if (
        original?.availability !== 'available' ||
        original.id !== input.postId ||
        original.revisionId !== input.revisionId ||
        (openingLinks && (original.visibility !== 'published' || original.parentId !== null))
      )
        return { ok: false, reason: 'not-found' };
      if (
        serializeDocument(input.body) !== serializeDocument(original.body) ||
        (input.boardId !== undefined && input.boardId !== original.boardId) ||
        (input.licence !== undefined && input.licence !== original.licence) ||
        JSON.stringify(input.mediaIds ?? []) !== JSON.stringify(original.mediaIds)
      )
        return { ok: false, reason: 'invalid' };
    }
    const result = await client.posts({ id: input.postId }).revisions.post(
      {
        body: input.body,
        ...(input.reviewTagIds !== undefined ? { reviewTagIds: input.reviewTagIds } : {}),
        ...(input.voteCitations ? { voteCitations: input.voteCitations } : {}),
        ...(input.voteCitation ? { voteCitation: input.voteCitation } : {}),
        ...(input.translation ? { translation: input.translation } : { mediaIds: input.mediaIds ?? [] }),
        ...(input.presentation === undefined ? {} : { presentation: input.presentation }),
        ...(input.licence === undefined ? {} : { licence: input.licence }),
        ...(input.subjectIds === undefined ? {} : { subjectIds: input.subjectIds }),
        ...(input.boardId === undefined ? {} : { boardId: input.boardId }),
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.visibility === undefined ? {} : { visibility: input.visibility }),
        ...(input.classification ? { classification: input.classification } : {}),
      },
      {
        headers: {
          authorization,
          'idempotency-key': JSON.stringify(input.idempotencyKey),
          'if-match': `"${input.revisionId}"`,
        } as { 'idempotency-key': string; 'if-match': string },
      },
    );
    if (result.error) {
      if (input.classification) {
        const classified = classifiedOpeningFailure(result);
        if (classified) return classified;
      }
      if (result.status === 412) {
        const current = await client.posts({ id: input.postId }).get({ headers: { authorization } });
        if (!current.error && current.data) {
          const etag = new Headers(current.headers).get('etag')?.replace(/^"|"$/g, '');
          const post = etag ? { ...current.data.post, revisionId: etag } : current.data.post;
          const revisionId = post.availability === 'available' ? post.revisionId : undefined;
          const threadRead =
            input.readCurrentOpeningTitle && typeof revisionId === 'string'
              ? await client
                  .threads({ id: post.threadId })
                  .get({ headers: { authorization } })
                  .catch(() => undefined)
              : undefined;
          const thread = threadRead?.data?.thread;
          const title =
            thread?.id === post.threadId &&
            thread.kind === input.readCurrentOpeningTitle &&
            thread.firstPost.id === post.id &&
            thread.firstPost.availability === 'available' &&
            thread.firstPost.revisionId === revisionId
              ? thread.title
              : undefined;
          return {
            ok: false,
            reason: 'stale',
            currentPost: post,
            ...(typeof title === 'string' ? { currentTitle: title } : {}),
          };
        }
        return { ok: false, reason: 'stale' };
      }
      const failure = refusal(result.status, result.headers, result.error.value);
      if (failure.reason === 'media-unavailable') {
        failure.media = await readDraftMediaStates(client, authorization, input.mediaIds ?? []);
      }
      return failure;
    }
    return { ok: true, post: result.data.post };
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}

export async function erasePostRequest(
  input: ErasePostInput,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  client: KernelClient,
  refusal: Refusal,
): Promise<{ ok: true } | WriteFailure> {
  const authorization = await sessionAuthorization(request, sessionEnv);
  try {
    const result = await client.posts({ id: input.postId }).delete(undefined, {
      headers: {
        authorization,
        'idempotency-key': JSON.stringify(input.idempotencyKey),
      } as { 'idempotency-key': string },
    });
    if (result.error) return refusal(result.status, result.headers, result.error.value);
    return { ok: true };
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}

export async function restorePostRequest(
  input: RestorePostInput,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  client: KernelClient,
  refusal: Refusal,
): Promise<{ ok: true } | WriteFailure> {
  const authorization = await sessionAuthorization(request, sessionEnv);
  try {
    const result = await client.posts({ id: input.postId }).$restore.post(undefined, {
      headers: {
        authorization,
        'idempotency-key': JSON.stringify(input.idempotencyKey),
      } as { 'idempotency-key': string },
    });
    if (result.error) return refusal(result.status, result.headers, result.error.value);
    return { ok: true };
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}
