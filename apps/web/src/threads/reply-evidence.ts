import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../paraglide/runtime.js';
import { readWithin } from '../kernel/read-deadline';
import { discussionSubjectLimit, isPublicationScopeId } from './publication-scope';
import type { ExactRevisionIdentity } from './exact-revision';

export type ReplyEvidence = ExactRevisionIdentity;
type EditionRequest = { id: string; locale: string };
export type ReplyEdition = { id: string; revision: number; facts: string };
export type ReplyDisclosure =
  | { state: 'ready'; subjects: string[]; edition?: ReplyEdition }
  | { state: 'lost' | 'failed' };

function unavailable(status: number): ReplyDisclosure {
  return { state: [401, 403, 404, 410].includes(status) ? 'lost' : 'failed' };
}

/** A reply can have no parent. Only the current opening establishes the discussion and its linked Subjects. */
async function discloseReply(
  client: KernelClient,
  { postId, revisionId }: ReplyEvidence,
  signal: AbortSignal,
  authorization?: string,
): Promise<ReplyDisclosure> {
  const options = {
    fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' } as const,
    ...(authorization ? { headers: { authorization } } : {}),
  };
  const exact = await client.posts({ id: postId }).revisions({ revisionId }).get(options);
  if (exact.status !== 200 || exact.error || !exact.data) return unavailable(exact.status);
  const post = exact.data.post;
  if (post.availability !== 'available' || post.visibility !== 'published') return { state: 'lost' };
  if (post.id !== postId || post.revisionId !== revisionId || !isPublicationScopeId(post.threadId))
    return { state: 'failed' };
  const result = await client.threads({ id: post.threadId }).get(options);
  if (result.status !== 200 || result.error || !result.data) return unavailable(result.status);
  const { thread } = result.data;
  const opening = thread.firstPost;
  if (
    thread.availability !== 'available' ||
    thread.visibility !== 'published' ||
    thread.kind !== 'discussion' ||
    opening.availability !== 'available' ||
    opening.visibility !== 'published' ||
    opening.id === postId
  )
    return { state: 'lost' };
  if (
    thread.id !== post.threadId ||
    thread.boardId !== post.boardId ||
    opening.threadId !== thread.id ||
    opening.boardId !== thread.boardId ||
    !isPublicationScopeId(opening.id) ||
    ![thread.subjectIds, opening.subjectIds, post.subjectIds].every(
      (ids) => Array.isArray(ids) && ids.length <= discussionSubjectLimit && ids.every(isPublicationScopeId),
    )
  )
    return { state: 'failed' };
  const atRevision = new Set(post.subjectIds);
  const attached = new Set(opening.subjectIds);
  const subjects = [...new Set(thread.subjectIds)].filter((id) => attached.has(id) && atRevision.has(id));
  return { state: 'ready', subjects };
}

/** Use a public client. A reader's credential may narrow the public result, never expand it. */
export async function readReplyEvidence(
  client: KernelClient,
  reply: ReplyEvidence,
  signal: AbortSignal,
  authorization?: string,
): Promise<ReplyDisclosure> {
  const visible = await discloseReply(client, reply, signal);
  if (visible.state !== 'ready' || !authorization) return visible;
  const personal = await discloseReply(client, reply, signal, authorization);
  if (personal.state !== 'ready') return personal;
  const admitted = new Set(personal.subjects);
  return { state: 'ready', subjects: visible.subjects.filter((id) => admitted.has(id)) };
}

export const checkReplyEvidence = createServerFn({ method: 'GET' })
  .validator(({ postId, revisionId, reader, edition }: ReplyEvidence & {
    reader: string | null;
    edition?: EditionRequest;
  }) => {
    if (
      !isPublicationScopeId(postId) ||
      !isPublicationScopeId(revisionId) ||
      (edition !== undefined && (!isPublicationScopeId(edition?.id) || !isLocale(edition.locale))) ||
      (reader !== null && (typeof reader !== 'string' || !reader || reader.length > 128))
    )
      throw new TypeError('Invalid reply evidence');
    return { postId, revisionId, reader, edition };
  })
  .handler(async ({ data }): Promise<ReplyDisclosure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    return readWithin(
      async (signal): Promise<ReplyDisclosure> => {
        const { kernelClient } = await import('../kernel/client');
        const { edition } = data;
        const client = kernelClient(edition?.locale);
        let authorization: string | undefined;
        if (data.reader) {
          const { prepareSession, sessionSubject, viewerCredential } = await import('../session/request');
          const { env } = await import('cloudflare:workers');
          await prepareSession(request, env);
          authorization = viewerCredential(request) ?? undefined;
          if (!authorization || sessionSubject(request) !== data.reader) return { state: 'lost' };
        }
        const result = await readReplyEvidence(client, data, signal, authorization);
        if (!edition || result.state !== 'ready' || !result.subjects.includes(edition.id)) return result;

        // Only the selected original, after both disclosure checks. Never follow a merge or forward viewer credentials.
        const { editionCorrectionFacts } = await import('../subject/reader');
        const read = await client.subjects({ id: edition.id }).get({
          fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' },
        });
        if (read.status !== 200 || read.error || !read.data?.subject) return result;
        const { subject, summary, account } = read.data;
        if (
          account ||
          subject.id !== edition.id ||
          (summary && summary.id !== edition.id) ||
          !Number.isSafeInteger(subject.revision) ||
          subject.revision < 1
        )
          return result;
        const facts = editionCorrectionFacts(read.data, edition.locale);
        if (facts === null) return result;
        return { ...result, edition: { id: subject.id, revision: subject.revision, facts } };
      },
      request.signal,
      8000,
    );
  });
