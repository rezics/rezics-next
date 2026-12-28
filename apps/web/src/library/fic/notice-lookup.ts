import { ficSourceNotice, isFicSource, reviewedFicSources } from '@rezics/operations/fic-source';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';

const binding = createServerOnlyFn(() => (env as { REZICS_FIC_NOTICES?: string }).REZICS_FIC_NOTICES);
export const approvedFicLink = createServerOnlyFn((source: string, notice?: { postId: string; revisionId: string }) => {
  const approved = ficSourceNotice(source, binding());
  return !!approved && approved.postId === notice?.postId && approved.revisionId === notice.revisionId;
});

// An author or a reporter can reach the public opt-in, without disclosing the existence of any group.
export const ficNotice = createServerFn({ method: 'POST', strict: false })
  .validator((raw: unknown) =>
    v.parse(
      v.strictObject({
        source: v.exactOptional(v.custom<string>((value) => typeof value === 'string' && isFicSource(value))),
      }),
      raw,
    ),
  )
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!data.source) return { state: reviewedFicSources(binding()).length ? 'open' : 'closed' } as const;
    const notice = ficSourceNotice(data.source, binding());
    if (!notice) return { state: 'unavailable' } as const;
    const result = await kernelClient()
      .posts({ id: notice.postId })
      .get({ fetch: { cache: 'no-store', redirect: 'manual', signal: getRequest().signal } });
    const post = result.data?.post;
    if (
      result.error ||
      result.status !== 200 ||
      post?.availability !== 'available' ||
      post.publishedByDelegate ||
      post.id !== notice.postId ||
      post.threadId !== notice.threadId ||
      post.authorId !== notice.authorId ||
      post.revisionId !== notice.revisionId
    )
      return { state: 'unavailable' } as const;
    return { state: 'current', notice } as const;
  });
