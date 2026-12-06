import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { notFound } from '@tanstack/react-router';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { VerificationConfig } from '../report/turnstile';
import { reportVerificationConfig } from '../report/verification-config';
import { readReportQueueTargets } from '../moderation/community/admission';
import type { SessionEnv } from '../session/client';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { kernelClient } from '../kernel/client';
import { threadTitle } from './thread-href';
import { loadBoardPageWithAuthors, loadThreadPageWithAuthors } from '../identity/page-loaders';
import { boardQuestionStatus, type BoardQuestionStatus } from './board-question-status';
import type { ThreadPost, ThreadSlugRedirect } from './thread-page';
import { readAuthorRevisionVotes, readRevisionSubjects, type RevisionVotes } from './revision-provenance';
import { loadPostHistoryPage, type PostHistoryReadData } from './post-history-read';
import {
  loadNewThreadPage,
  loadSubjectPublicationPage,
  type NewThreadPageResult,
  type SubjectPublicationInput,
  type SubjectPublicationPageResult,
} from './new-thread-read';
import { isPublicationScopeId } from './publication-scope';
import { loadReplyParent, validateReplyParentInput } from './reply-parent-read';
import {
  historicalReadEnvelope,
  preparedReaderProvenance,
  validateHistoricalReadBinding,
  type HistoricalReadBinding,
  type HistoricalReadEnvelope,
  type HistoricalReadTarget,
} from './historical-reader-provenance';

type ThreadResource = ReturnType<KernelClient['threads']>;
type Thread = NonNullable<Awaited<ReturnType<ThreadResource['get']>>['data']>;
export type { ThreadPost };

export type BoardPageReaderOrigin =
  | { kind: 'session'; subject: string; csrfFingerprint: string }
  | { kind: 'anonymous' }
  | { kind: 'unavailable' };

export type BoardPageRead = {
  page: Awaited<ReturnType<typeof loadBoardPageWithAuthors>> & {
    reportVerification?: VerificationConfig;
    canReviewReports?: boolean;
  };
  readerOrigin: BoardPageReaderOrigin;
};

export const readReplyParent = createServerFn({ method: 'GET' })
  .validator(validateReplyParentInput)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadReplyParent(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

type PageInput = {
  id: string;
  cursor?: string;
  post?: string;
  sort?: 'hot' | 'new';
  questionStatus?: BoardQuestionStatus;
  expectedSlug?: string;
  expectedReaderSubject?: string;
  credentialMode?: ReadCredentialMode;
};
function validatePageInput(input: unknown): PageInput {
  if (
    !input ||
    typeof input !== 'object' ||
    !('id' in input) ||
    typeof input.id !== 'string' ||
    input.id.length > 128 ||
    ('cursor' in input && input.cursor !== undefined && typeof input.cursor !== 'string') ||
    ('post' in input && input.post !== undefined && (typeof input.post !== 'string' || input.post.length > 128)) ||
    ('sort' in input && input.sort !== undefined && input.sort !== 'hot' && input.sort !== 'new') ||
    ('questionStatus' in input && input.questionStatus !== undefined && !boardQuestionStatus(input.questionStatus)) ||
    ('expectedSlug' in input && input.expectedSlug !== undefined && typeof input.expectedSlug !== 'string') ||
    ('expectedReaderSubject' in input &&
      input.expectedReaderSubject !== undefined &&
      (!('credentialMode' in input) ||
        input.credentialMode !== 'session' ||
        typeof input.expectedReaderSubject !== 'string' ||
        input.expectedReaderSubject.length === 0 ||
        input.expectedReaderSubject.length > 128)) ||
    ('credentialMode' in input &&
      input.credentialMode !== undefined &&
      input.credentialMode !== 'anonymous' &&
      input.credentialMode !== 'session')
  )
    throw notFound();
  const questionStatus = 'questionStatus' in input ? boardQuestionStatus(input.questionStatus) : undefined;
  return {
    id: input.id,
    ...('cursor' in input && typeof input.cursor === 'string' ? { cursor: input.cursor } : {}),
    ...('post' in input && typeof input.post === 'string' ? { post: input.post } : {}),
    ...('sort' in input && (input.sort === 'hot' || input.sort === 'new') ? { sort: input.sort } : {}),
    ...(questionStatus === undefined ? {} : { questionStatus }),
    ...('expectedSlug' in input && typeof input.expectedSlug === 'string' ? { expectedSlug: input.expectedSlug } : {}),
    ...('expectedReaderSubject' in input && typeof input.expectedReaderSubject === 'string'
      ? { expectedReaderSubject: input.expectedReaderSubject }
      : {}),
    ...('credentialMode' in input && (input.credentialMode === 'anonymous' || input.credentialMode === 'session')
      ? { credentialMode: input.credentialMode }
      : {}),
  };
}

type NewThreadPageInput = { id: string; expectedReaderSubject: string };
function validateNewThreadPageInput(input: unknown): NewThreadPageInput {
  if (
    !input ||
    typeof input !== 'object' ||
    !('id' in input) ||
    typeof input.id !== 'string' ||
    input.id.length > 128 ||
    !('expectedReaderSubject' in input) ||
    typeof input.expectedReaderSubject !== 'string' ||
    input.expectedReaderSubject.length === 0 ||
    input.expectedReaderSubject.length > 128
  )
    throw notFound();
  return { id: input.id, expectedReaderSubject: input.expectedReaderSubject };
}

function checkRead<T>(result: { error?: unknown; status?: number; data?: T | null }, resource: string): NonNullable<T> {
  if (result.error) {
    if (result.status === 404) throw notFound();
    throw new Error(`Kernel ${resource} read failed`);
  }
  return result.data as NonNullable<T>;
}

export const readBoardPage = createServerFn({ method: 'GET' })
  .validator(validatePageInput)
  .handler(async ({ data }): Promise<BoardPageRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | null = null;
    let preparationCompleted = data.credentialMode !== 'session';
    if (data.credentialMode === 'session') {
      try {
        await prepareSession(request, env as Partial<SessionEnv>);
        authorization = viewerCredential(request);
        preparationCompleted = true;
      } catch {
        authorization = null;
      }
    }
    const subject = data.credentialMode === 'session' && preparationCompleted ? sessionSubject(request) : undefined;
    const csrfToken = data.credentialMode === 'session' && preparationCompleted ? requestCsrfToken(request) : null;
    const readerOrigin: BoardPageReaderOrigin =
      authorization === null
        ? { kind: 'anonymous' }
        : subject
          ? { kind: 'session', subject, csrfFingerprint: await pageReadCsrfFingerprint(csrfToken) }
          : { kind: 'unavailable' };
    const client = kernelClient();
    const page = await loadBoardPageWithAuthors(client, data, authorization);
    const canReviewReports =
      authorization !== null &&
      readerOrigin.kind === 'session' &&
      (
        await readReportQueueTargets(
          client,
          authorization,
          [{ kind: 'board', id: page.board.id }],
          request.signal,
        ).catch(() => [])
      ).length === 1;
    return {
      page: {
        ...page,
        canReviewReports,
        reportVerification: reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
      },
      readerOrigin,
    };
  });

async function pageReadCsrfFingerprint(token: string | null): Promise<string> {
  const value = token === null ? 'null\u0000' : `token\u0000${token}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const readNewThreadPage = createServerFn({ method: 'GET' })
  .validator(validateNewThreadPageInput)
  .handler(async ({ data }): Promise<NewThreadPageResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadNewThreadPage(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const readSubjectPublicationPage = createServerFn({ method: 'GET' })
  .validator((input: SubjectPublicationInput) => {
    if (
      !input ||
      !isPublicationScopeId(input.placeId) ||
      (input.kind !== 'discussion' && input.kind !== 'review') ||
      !isPublicationScopeId(input.subjectId) ||
      ('audienceId' in input && !isPublicationScopeId(input.audienceId))
    )
      throw notFound();
    const reader = validateNewThreadPageInput({
      id: input.placeId,
      expectedReaderSubject: input.expectedReaderSubject,
    });
    return {
      placeId: input.placeId,
      subjectId: input.subjectId,
      kind: input.kind,
      ...(input.audienceId === undefined ? {} : { audienceId: input.audienceId }),
      expectedReaderSubject: reader.expectedReaderSubject,
    };
  })
  .handler(async ({ data }): Promise<SubjectPublicationPageResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadSubjectPublicationPage(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

/** The thread read that decides the slug. A redirect stops here and does not read posts. */
export const readThreadSlug = createServerFn({ method: 'GET' })
  .validator(validatePageInput)
  .handler(async ({ data }): Promise<{ id: string; title: string | null }> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | null = null;
    if (data.credentialMode === 'session') {
      try {
        await prepareSession(request, env as Partial<SessionEnv>);
        authorization = viewerCredential(request);
      } catch {
        authorization = null;
      }
    }
    if (
      data.expectedReaderSubject !== undefined &&
      (!authorization || sessionSubject(request) !== data.expectedReaderSubject)
    )
      throw notFound();
    const result = authorization
      ? await kernelClient().threads({ id: data.id }).get({ headers: { authorization } })
      : await kernelClient().threads({ id: data.id }).get();
    const thread = checkRead<Thread>(result, 'thread');
    if (thread.thread.id !== data.id) throw notFound();
    return { id: thread.thread.id, title: threadTitle(thread.thread) };
  });

export const readThreadPersonal = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('id' in input) ||
      typeof input.id !== 'string' ||
      !('postIds' in input) ||
      !Array.isArray(input.postIds) ||
      input.postIds.length > 101 ||
      input.postIds.some((id) => typeof id !== 'string' || id.length > 128) ||
      !('readReactions' in input) ||
      typeof input.readReactions !== 'boolean' ||
      (!input.readReactions && input.postIds.length !== 0)
    )
      throw notFound();
    return { id: input.id, postIds: input.postIds as string[], readReactions: input.readReactions };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const signal = request.signal;
    signal.throwIfAborted();
    await prepareSession(request, env as Partial<SessionEnv>);
    signal.throwIfAborted();
    const authorization = viewerCredential(request);
    const viewerId = sessionSubject(request);
    if (!authorization || !viewerId) {
      const reviewVotes: RevisionVotes = {};
      return { viewerId: null, reactions: {} as Record<string, PersonalReactionSlot>, reviewVotes };
    }
    const client = kernelClient();
    const reviewVotesRead = (async (): Promise<RevisionVotes> => {
      try {
        const result = await client.threads({ id: data.id }).get({ headers: { authorization }, fetch: { signal } });
        const thread = result.error ? undefined : result.data?.thread;
        if (!thread || thread.kind !== 'review' || thread.authorId !== viewerId) return {};
        return readAuthorRevisionVotes(client, [thread.firstPost], { id: viewerId, authorization }, signal);
      } catch (error) {
        if (signal.aborted) throw error;
        return {};
      }
    })();
    const reactions = data.readReactions
      ? await Promise.all(
          [data.id, ...data.postIds].map(async (target) => {
            const resource = target === data.id ? client.threads({ id: target }) : client.posts({ id: target });
            try {
              const result = await (
                resource as unknown as {
                  reaction: {
                    get(options: {
                      headers: { authorization: string };
                      fetch: { signal: AbortSignal };
                    }): Promise<{ error?: unknown; data?: { kind?: string | null } }>;
                  };
                }
              ).reaction.get({ headers: { authorization }, fetch: { signal } });
              if (
                result.error ||
                !result.data ||
                !('kind' in result.data) ||
                (result.data.kind !== null && typeof result.data.kind !== 'string')
              )
                return [target, { state: 'unavailable' } as const] as const;
              return [target, { state: 'ready', value: result.data.kind } as const] as const;
            } catch (error) {
              if (signal.aborted) throw error;
              return [target, { state: 'unavailable' } as const] as const;
            }
          }),
        )
      : [];
    const reviewVotes = await reviewVotesRead;
    signal.throwIfAborted();
    return { viewerId, reactions: Object.fromEntries(reactions), reviewVotes };
  });

export type PersonalReactionSlot = { state: 'ready'; value: string | null } | { state: 'unavailable' };

export type PostHistoryReadEnvelope = HistoricalReadEnvelope<PostHistoryReadData>;

export const readPostHistory = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('postId' in input) ||
      typeof input.postId !== 'string' ||
      input.postId.length > 128 ||
      ('cursor' in input &&
        input.cursor !== undefined &&
        (typeof input.cursor !== 'string' || input.cursor.length > 4096)) ||
      !('locale' in input) ||
      typeof input.locale !== 'string' ||
      input.locale.length < 1 ||
      input.locale.length > 64 ||
      !('credentialMode' in input) ||
      (input.credentialMode !== 'anonymous' && input.credentialMode !== 'session')
    )
      throw notFound();
    const cursor = 'cursor' in input && typeof input.cursor === 'string' ? input.cursor : undefined;
    const target: HistoricalReadTarget = {
      kind: 'post-history',
      postId: input.postId,
      cursor: cursor ?? null,
      locale: input.locale,
      credentialMode: input.credentialMode,
    };
    const binding = validateHistoricalReadBinding('binding' in input ? input.binding : undefined, target);
    if (!binding) throw notFound();
    return {
      postId: input.postId,
      ...(cursor !== undefined ? { cursor } : {}),
      locale: input.locale,
      credentialMode: input.credentialMode,
      binding,
    };
  })
  .handler(async ({ data }): Promise<PostHistoryReadEnvelope> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | null = null;
    let subject: string | undefined;
    if (data.credentialMode === 'session') {
      try {
        await prepareSession(request, env as Partial<SessionEnv>);
        authorization = viewerCredential(request);
        subject = sessionSubject(request);
      } catch {
        authorization = null;
        subject = undefined;
      }
    }
    const actualReader = preparedReaderProvenance(authorization, subject);
    const page = await loadPostHistoryPage(kernelClient(), data, { authorization, subject });
    return historicalReadEnvelope(data.binding as HistoricalReadBinding, actualReader, page);
  });

export const readThreadPage = createServerFn({ method: 'GET' })
  .validator(validatePageInput)
  .handler(async ({ data }): Promise<import('./thread-reading').ThreadReadingPage | ThreadSlugRedirect> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const client = kernelClient();
    const page = await loadThreadPageWithAuthors(
      client,
      request,
      env as Partial<SessionEnv>,
      data,
      reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
      data.credentialMode ?? 'anonymous',
    );
    if ('redirect' in page) return page;
    return {
      ...page,
      provenanceSubjects: await readRevisionSubjects(
        client,
        page.posts.posts.filter((post) => post.availability === 'available'),
        page.subjects,
      ),
    };
  });
