import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { LoadedThreadPage } from './thread-page';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import { isPublicationScopeId, type SubjectPublicationScope } from './publication-scope';

export const sourceWindow = 4;
const suggestionLimit = 5;
type Citation = { postId: string; revisionId: string };
type Request = SubjectPublicationScope & { citations: Citation[] };
type Thread = Pick<
  LoadedThreadPage['thread'],
  'id' | 'firstPost' | 'availability' | 'visibility' | 'kind' | 'placeId' | 'subjectIds' | 'boardId' | 'title'
>;
type Source = Citation & { title: string | null; date: string };
type Check = 'current' | 'unavailable' | 'outside' | 'failed' | { newer: Source };
export type SourceReport = {
  checkedAt: string;
  checks: Check[];
  page: { subject: string | null; realm: string | null; reviews: Source[] } | null;
};

function validate(input: Request): Request {
  const { subjectId, placeId, citations } = input;
  if (
    !isPublicationScopeId(subjectId) ||
    !isPublicationScopeId(placeId) ||
    !Array.isArray(citations) ||
    citations.length > sourceWindow ||
    !citations.every(({ postId, revisionId }) => isPublicationScopeId(postId) && isPublicationScopeId(revisionId))
  )
    throw new TypeError('Invalid review sources');
  return { subjectId, placeId, citations: citations.map(({ postId, revisionId }) => ({ postId, revisionId })) };
}

// A tag, reply or discussion mentioning the same Subject is not a review of it.
function opening(thread: Thread, scope: SubjectPublicationScope): Source | 'unavailable' | 'outside' {
  const post = thread.firstPost;
  if (
    thread.availability !== 'available' ||
    thread.visibility !== 'published' ||
    post.availability !== 'available' ||
    post.visibility !== 'published'
  )
    return 'unavailable';
  if (
    thread.kind !== 'review' ||
    thread.placeId !== scope.placeId ||
    thread.subjectIds.length !== 1 ||
    post.subjectIds.length !== 1 ||
    thread.subjectIds[0] !== scope.subjectId ||
    post.subjectIds[0] !== scope.subjectId ||
    post.threadId !== thread.id ||
    post.boardId !== thread.boardId ||
    post.parentId !== null ||
    !isPublicationScopeId(post.id) ||
    !isPublicationScopeId(post.revisionId)
  )
    return 'outside';
  return { postId: post.id, revisionId: post.revisionId, title: thread.title, date: post.revisedAt ?? post.createdAt };
}

function refusal(status: number) {
  return status === 401 || status === 403 || status === 404 || status === 410
    ? ('unavailable' as const)
    : ('failed' as const);
}

async function read(client: KernelClient, input: Request, signal: AbortSignal): Promise<SourceReport> {
  const fetch = { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' } as const;
  async function check({ postId, revisionId }: Citation): Promise<Check> {
    const exact = await client.posts({ id: postId }).revisions({ revisionId }).get({ fetch });
    if (exact.error || !exact.data) return refusal(exact.status);
    const post = exact.data.post;
    if (post.availability !== 'available' || post.visibility !== 'published') return 'unavailable';
    if (post.id !== postId || post.revisionId !== revisionId || !isPublicationScopeId(post.threadId)) return 'failed';
    if (post.parentId !== null || post.subjectIds.length !== 1 || post.subjectIds[0] !== input.subjectId)
      return 'outside';
    const result = await client.threads({ id: post.threadId }).get({ fetch });
    if (result.error || !result.data) return refusal(result.status);
    const thread = result.data.thread;
    if (thread.id !== post.threadId || thread.boardId !== post.boardId || thread.firstPost.id !== postId)
      return 'failed';
    const head = opening(thread, input);
    if (typeof head === 'string') return head;
    return head.revisionId === revisionId ? 'current' : { newer: head };
  }

  async function suggestions(): Promise<SourceReport['page']> {
    const result = await client.subjects({ id: input.subjectId }).threads.get({
      query: { place: input.placeId, kind: 'review', sort: 'newest', limit: String(suggestionLimit) },
      fetch,
    });
    if (result.error || !result.data) return null;
    const { context, threads } = result.data;
    if (
      context.kind !== 'review' ||
      context.subject.id !== input.subjectId ||
      context.place.id !== input.placeId ||
      (context.place.kind === 'global') !== (input.placeId === PAGE_GLOBAL_CONTEXT) ||
      threads.length > suggestionLimit
    )
      return null;
    return {
      subject: context.subject.label?.value ?? null,
      realm: context.place.kind === 'realm' ? context.place.title : null,
      reviews: threads.map((thread) => opening(thread, input)).filter((row) => typeof row !== 'string'),
    };
  }

  const [page, checks] = await Promise.all([
    suggestions().catch(() => null),
    Promise.all(input.citations.map((target) => check(target).catch(() => 'failed' as const))),
  ]);
  // A concurrent window must never reintroduce an unavailable citation or a conflicting head.
  if (page) {
    page.reviews = page.reviews.filter((row) =>
      input.citations.every((citation, index) => {
        if (citation.postId !== row.postId) return true;
        const check = checks[index];
        if (check === 'current') return citation.revisionId === row.revisionId;
        return typeof check === 'object' && check.newer.revisionId === row.revisionId;
      }),
    );
  }
  return { page, checks, checkedAt: new Date().toISOString() };
}

// Never forward the author's credentials, draft text, external URLs or link labels.
export const checkReviewSources = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<SourceReport> => {
    setResponseHeader('cache-control', 'private, no-store');
    return readWithin((signal) => read(kernelClient(), data, signal), getRequest().signal, 8000);
  });
