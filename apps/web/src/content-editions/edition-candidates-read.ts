import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { checkDocument } from '@rezics/document';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { SessionEnv } from '../session/client';
import { replyParentExcerpt } from '../threads/reply-parent-excerpt';
import { editionContentId } from './edition-create';
import type { CandidatePage } from './edition-candidates';

const schema = v.strictObject({
  accountId: v.pipe(v.string(), v.regex(editionContentId)),
  kind: v.picklist(['discussion', 'review', 'reply']),
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});

// Discover public candidates only. Selecting one still requires the exact, authenticated source read.
export const readEditionCandidates = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(schema, value))
  .handler(async ({ data }): Promise<CandidatePage | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const accountId = sessionSubject(request);
    if (!accountId || accountId !== data.accountId || !viewerCredential(request)) return null;
    const author = kernelClient().accounts({ accountId });
    const query = { limit: '8', ...(data.cursor ? { cursor: data.cursor } : {}) };
    const fetch = { cache: 'no-store' as const, signal: request.signal };
    async function page() {
      if (data.kind === 'reply') {
        const result = await author.posts.get({ query, fetch });
        if (result.error) return null;
        return { rows: result.data.posts.map((post) => ({ post, title: post.thread.title })), next: result.data.next };
      }
      const result = await author.threads.get({ query: { ...query, kind: data.kind }, fetch });
      if (result.error) return null;
      return {
        rows: result.data.threads
          .filter((t) => t.authorId === accountId && t.kind === data.kind && t.id === t.firstPost.threadId)
          .map((t) => ({ post: t.firstPost, title: t.title })),
        next: result.data.next,
      };
    }
    const result = await page();
    if (!result) return null;
    return {
      next: result.next,
      entries: result.rows.flatMap(({ post, title }) => {
        if (
          post.availability !== 'available' ||
          post.authorId !== accountId ||
          !post.subjectIds.length ||
          !['published', 'protected'].includes(post.visibility) ||
          !editionContentId.test(post.id) ||
          !editionContentId.test(post.revisionId) ||
          !checkDocument(post.body)
        )
          return [];
        return [
          {
            title,
            postId: post.id,
            revisionId: post.revisionId,
            date: post.revisedAt ?? post.createdAt,
            excerpt: replyParentExcerpt(post.body),
          },
        ];
      }),
    };
  });
