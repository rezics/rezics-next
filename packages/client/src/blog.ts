import {
  PageReceiptSchema,
  PageResultSchema,
  type PageCommand,
  type PageQuery,
  type PageReceipt,
  type PageResult,
  type PageResultFor,
} from '@rezics/blog';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import type { KernelClient } from './index.ts';
import { decodeKernelFailure, PlatformClosedError, type KernelFailure } from './problem.ts';

export interface BlogClient {
  read<Q extends PageQuery>(query: Q, signal?: AbortSignal): Promise<PageResultFor<Q['op']>>;
  change(accountId: string, command: PageCommand, key: string, signal?: AbortSignal): Promise<PageReceipt>;
  setFollow(
    accountId: string,
    pageId: string,
    following: boolean,
    subscribed: boolean,
    key: string,
    signal?: AbortSignal,
  ): Promise<PageReceipt>;
}

export class BlogClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(readonly failure: KernelFailure) {
    const code = failure.kind === 'problem' ? failure.problem.code : failure.kind;
    super(code);
    this.name = 'BlogClientError';
    this.code = code;
    this.status = failure.status === 200 ? 502 : (failure.status ?? 0);
  }
}

function malformed(): never {
  throw new BlogClientError({ kind: 'malformed', status: 200, retryAfter: null });
}

async function request(
  send: (options: RequestInit) => Promise<{ status: number; data: unknown }>,
  signal?: AbortSignal,
): Promise<unknown> {
  signal?.throwIfAborted();
  const response = await send({ cache: 'no-store', redirect: 'error', ...(signal && { signal }) }).catch((error) => {
    signal?.throwIfAborted();
    if (error instanceof PlatformClosedError) throw error;
    throw new BlogClientError(decodeKernelFailure(error));
  });
  signal?.throwIfAborted();
  if (response.status !== 200) throw new BlogClientError(decodeKernelFailure(response));
  return response.data;
}

// A structurally valid response can still belong to a different selection.
function matches(query: PageQuery, result: PageResult): boolean {
  if (query.op !== result.op) return false;
  if ('page' in result && (!('pageId' in query) || result.page.id !== query.pageId)) return false;
  if ('export' in query && query.export === 'yes') {
    if (result.op !== 'entry' && result.op !== 'entries') return false;
    if (!result.page.blogEnabled || result.page.visibility !== 'public') return false;
    if (result.op === 'entry' && result.article.visibility !== 'public') return false;
  }
  switch (result.op) {
    case 'draft':
      return (
        query.op === 'draft' &&
        result.article.pageId === query.pageId &&
        result.article.articleId === query.articleId &&
        result.revision.revisionId === (query.revisionId ?? result.article.headRevisionId)
      );
    case 'entry':
      return query.op === 'entry' && result.article.pageId === query.pageId && result.article.slug === query.slug;
    case 'entries':
      return (
        query.op === 'entries' &&
        result.items.every((item) => item.pageId === query.pageId && item.visibility === 'public')
      );
    case 'articles':
      return query.op === 'articles' && result.items.every((item) => item.pageId === query.pageId);
    case 'comments':
      return query.op === 'comments' && result.items.every((item) => item.articleId === query.articleId);
    case 'following':
      return result.items.every(
        (item) =>
          'unavailable' in item ||
          item.latest === null ||
          (item.latest.pageId === item.id && item.latest.visibility === 'public'),
      );
    default:
      return true;
  }
}

function received(command: PageCommand, receipt: PageReceipt): boolean {
  if ('pageId' in command && receipt.pageId !== command.pageId) return false;
  switch (command.op) {
    case 'comment':
      return !!receipt.commentId;
    case 'moderate':
      return receipt.commentId === command.commentId;
    case 'createArticle':
      return !!(receipt.articleId && receipt.revisionId && receipt.versionId);
    case 'publish':
      return (
        !!receipt.versionId && receipt.articleId === command.articleId && receipt.revisionId === command.revisionId
      );
    default:
      return (
        !!receipt.versionId &&
        (!('articleId' in command) || (!!receipt.revisionId && receipt.articleId === command.articleId))
      );
  }
}

const id = PageReceiptSchema.properties.pageId;
const followReceipt = t.Object({
  follow: t.Object({
    targetId: id,
    ownerId: id,
    targetType: t.Literal('page'),
    state: t.Union([t.Literal('following'), t.Literal('unfollowed')]),
  }),
});

function writeHeaders(accountId: string, key: string) {
  if (!Value.Check(id, accountId)) throw new TypeError('Expected the current account ID.');
  if (typeof key !== 'string' || !/^[\x20-\x7e]{1,255}$/.test(key))
    throw new TypeError('Expected an idempotency key of 1–255 printable ASCII characters.');
  return { [IDEMPOTENCY_HEADER]: JSON.stringify(key) };
}

/** Reuse one viewer's Kernel session. A write is never automatically retried. */
export function blogClient(kernel: KernelClient): BlogClient {
  return {
    async read<Q extends PageQuery>(query: Q, signal?: AbortSignal): Promise<PageResultFor<Q['op']>> {
      const selection = { ...query };
      const data = await request((fetch) => kernel.pages.get({ query: selection, fetch }), signal);
      if (!Value.Check(PageResultSchema, data) || !matches(selection, data)) malformed();
      return data as PageResultFor<Q['op']>;
    },
    async change(accountId, command, key, signal) {
      const headers = writeHeaders(accountId, key);
      const change = { ...command };
      const data = await request(
        (fetch) => kernel.accounts({ accountId }).pages.post(change, { headers, fetch }),
        signal,
      );
      if (!Value.Check(PageReceiptSchema, data) || !received(change, data)) malformed();
      return data;
    },
    async setFollow(accountId, pageId, following, subscribed, key, signal) {
      const headers = writeHeaders(accountId, key);
      if (
        !Value.Check(id, pageId) ||
        typeof following !== 'boolean' ||
        typeof subscribed !== 'boolean' ||
        (subscribed && !following)
      )
        throw new TypeError('Choose a Page and an active follow for a subscription.');
      const route = kernel.follows({ targetId: pageId });
      const data = await request(
        (fetch) =>
          following
            ? route.put(undefined, { headers, fetch, query: { pageSubscription: subscribed ? 'yes' : 'no' } })
            : route.delete(undefined, { headers, fetch, query: { targetType: 'page' } }),
        signal,
      );
      if (
        !Value.Check(followReceipt, data) ||
        data.follow.ownerId !== accountId ||
        data.follow.targetId !== pageId ||
        data.follow.state !== (following ? 'following' : 'unfollowed')
      )
        malformed();
      return { pageId };
    },
  };
}
