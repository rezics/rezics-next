import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { m } from '../paraglide/messages.js';
import { getLocale, isLocale, type Locale } from '../paraglide/runtime.js';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { CurrentPost } from '../threads/studio-document';
import type { StudioResult } from './contract';

type AvailablePost = Extract<CurrentPost, { availability: 'available' }>;
export type PostDocumentHead = Readonly<{ post: AvailablePost; title: string; viewerId: string; placeId?: string }>;
const contentId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const accountId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Current Content disclosure only. Project membership remains the mounted consumer's native admission. */
export const readPostDocumentHead = createServerFn({ method: 'GET' })
  .validator(
    (input: {
      postId: string;
      accountId: string;
      locale?: Locale;
      ownDiscussionOpening?: true;
      deviceRecovery?: true;
    }) => {
      if (
        !input ||
        !contentId.test(input.postId) ||
        !accountId.test(input.accountId) ||
        (input.locale !== undefined && !isLocale(input.locale)) ||
        (input.ownDiscussionOpening !== undefined && input.ownDiscussionOpening !== true) ||
        (input.deviceRecovery !== undefined && input.deviceRecovery !== true)
      )
        throw new Error('Invalid Studio document address');
      return {
        postId: input.postId,
        accountId: input.accountId,
        locale: input.locale,
        ownDiscussionOpening: input.ownDiscussionOpening,
        deviceRecovery: input.deviceRecovery,
      };
    },
  )
  .handler(async ({ data }): Promise<StudioResult<PostDocumentHead>> => {
    setResponseHeader('cache-control', 'private, no-store');
    const messageOptions = { locale: data.locale ?? getLocale() };
    const unavailable = (): StudioResult<PostDocumentHead> => ({
      ok: false,
      error: { kind: 'unavailable', message: m.studio_document_unavailable({}, messageOptions) },
    });
    const denied = (): StudioResult<PostDocumentHead> => ({
      ok: false,
      error: { kind: 'denied', message: m.studio_document_unavailable({}, messageOptions) },
    });
    try {
      const request = getRequest();
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      const viewerId = sessionSubject(request);
      if (!authorization || viewerId !== data.accountId)
        return { ok: false, error: { kind: 'denied', message: m.studio_original_account({}, messageOptions) } };
      const client = kernelClient(data.locale);
      const options = { headers: { authorization }, fetch: { cache: 'no-store' as const, signal: request.signal } };
      const result = await client.posts({ id: data.postId }).get(options);
      if (data.deviceRecovery && [401, 403, 404].includes(result.status)) return denied();
      if (result.error || !result.data) return unavailable();
      const post = result.data.post;
      if (post.id !== data.postId) return unavailable();
      if (post.availability !== 'available') return data.deviceRecovery ? denied() : unavailable();
      if (
        (data.ownDiscussionOpening || data.deviceRecovery) &&
        (post.authorId !== viewerId ||
          post.visibility !== 'draft' ||
          (data.ownDiscussionOpening && post.parentId !== null))
      )
        return data.deviceRecovery ? denied() : unavailable();
      // A head must carry the strong native revision used by the existing If-Match writer.
      if (new Headers(result.headers).get('etag') !== JSON.stringify(post.revisionId)) return unavailable();
      const context = await client.threads({ id: post.threadId }).get(options);
      if (data.deviceRecovery && [401, 403, 404].includes(context.status)) return denied();
      if (context.error || !context.data) return unavailable();
      const thread = context.data.thread;
      if (thread.id !== post.threadId || thread.firstPost.availability !== 'available' || thread.title === null)
        return unavailable();
      if (data.ownDiscussionOpening && (thread.kind !== 'discussion' || thread.firstPost.id !== post.id))
        return unavailable();
      // Post revisions have no title field. This is the current conversation label, never a saved title.
      return {
        ok: true,
        value: {
          post, title: thread.title, viewerId,
          ...(data.ownDiscussionOpening && thread.boardId === post.boardId ? { placeId: thread.placeId } : {}),
        },
      };
    } catch {
      return unavailable();
    }
  });
