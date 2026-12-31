import type {
  ContributedPostEntry,
  KernelClient,
  PublicationThreadsResponse,
  PublishingAs,
  PublishingGrant,
  ReadingPageResponse,
} from '@rezics/client';
import { checkDocument, documentTextWithoutSpoilers } from '@rezics/document';
import {
  RemoteError,
  resourceId,
  type Address,
  type Candidate,
  type Card,
  type Kernel,
  type Page,
  type Publication,
  type Source,
  type Target,
} from './model.ts';

type Thread = ReadingPageResponse['thread'];
type Entry = ContributedPostEntry | ReadingPageResponse['replies']['items'][number] | Thread['firstPost'];
type SubjectPage = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['subjects']>['community']['get']>>['data']>;

function available(post: Entry) {
  return (
    post?.availability === 'available' &&
    post.visibility === 'published' &&
    !!post.body &&
    resourceId(post.id) &&
    resourceId(post.threadId) &&
    (post.parentId === null || resourceId(post.parentId))
  );
}

function publicThread(thread: Thread) {
  return (
    thread?.availability === 'available' &&
    thread.visibility === 'published' &&
    resourceId(thread.placeId) &&
    available(thread.firstPost) &&
    thread.firstPost.threadId === thread.id
  );
}

function refusal(): never {
  throw new RemoteError('REZICS', 404);
}

function item(post: Entry, orderedAt: string | undefined): Candidate[] {
  if (!available(post) || !orderedAt) return [];
  const time = Date.parse(orderedAt);
  if (!Number.isFinite(time)) return [];
  return [{ time, threadId: post.threadId, postId: post.id, parentId: post.parentId }];
}

function page(items: Candidate[], next: string | null): Page {
  if (next !== null && (!next || typeof next !== 'string' || next.length > 4096)) throw new RemoteError('REZICS', 502);
  return { items, next };
}

export class KernelApi implements Kernel {
  constructor(
    private readonly origin: string,
    private readonly token: (fresh?: boolean) => Promise<string>,
    private readonly request: typeof fetch = fetch,
  ) {}

  private async call<T>(
    path: string,
    signed = false,
    command?: { key: string; data: object },
    refresh = false,
  ): Promise<T> {
    try {
      const headers = new Headers({ accept: 'application/json' });
      if (signed) headers.set('authorization', `Bearer ${await this.token(refresh)}`);
      if (command) {
        headers.set('content-type', 'application/json');
        headers.set('idempotency-key', JSON.stringify(command.key));
      }
      const response = await this.request(`${this.origin}/v1${path}`, {
        headers,
        ...(command ? { method: 'POST', body: JSON.stringify(command.data) } : {}),
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (signed && !refresh && response.status === 401) return this.call<T>(path, true, command, true);
        const delay = Number(response.headers.get('retry-after'));
        throw new RemoteError('REZICS', response.status, Number.isFinite(delay) ? delay * 1000 : 0);
      }
      const value = await response.json();
      if (!value || typeof value !== 'object') throw new RemoteError('REZICS', 502);
      return value as T;
    } catch (error) {
      throw error instanceof RemoteError ? error : new RemoteError('REZICS', 0);
    }
  }

  async claim(as: PublishingAs, pairing: string, key: string) {
    const result = await this.call<{ grant: PublishingGrant }>(
      `/accounts/${as.accountId}/publishing-grants/${as.grantId}/claim`,
      true,
      { key, data: { pairing } },
    );
    return result.grant;
  }

  async grant(as: PublishingAs) {
    const result = await this.call<{ grant: PublishingGrant }>(
      `/accounts/${as.accountId}/publishing-grants/${as.grantId}`,
      true,
    );
    return result.grant;
  }

  // This allowlist is the only path for chat content into a public command.
  async publish({
    key,
    publishingAs,
    relayAccountId,
    externalContribution,
    body,
    placeId,
    destination,
  }: Publication): Promise<Target> {
    const author = publishingAs?.accountId ?? relayAccountId;
    if (!resourceId(author)) throw new RemoteError('REZICS', 400);
    const fields = {
      ...(publishingAs ? { publishingAs } : {}),
      ...(externalContribution
        ? { externalContribution: { provider: 'telegram', userId: externalContribution.userId } }
        : {}),
      body,
      visibility: 'published' as const,
      licence: 'LicenseRef-rezics-terms',
    };
    let post: Entry;
    if ('title' in destination) {
      const { thread } = await this.call<{ thread: Thread }>('/threads', true, {
        key,
        data: { ...fields, kind: 'discussion', placeId, title: destination.title },
      });
      if (
        !publicThread(thread) ||
        thread.placeId !== placeId ||
        thread.kind !== 'discussion' ||
        thread.authorId !== author
      )
        throw new RemoteError('REZICS', 502);
      post = thread.firstPost;
    } else {
      const result = await this.call<{ post: Entry }>(`/threads/${destination.threadId}/posts`, true, {
        key,
        data: { ...fields, parentId: destination.postId },
      });
      post = result.post;
      if (post?.threadId !== destination.threadId || post.parentId !== destination.postId)
        throw new RemoteError('REZICS', 502);
    }
    if (
      !available(post) ||
      !('authorId' in post) ||
      post.authorId !== author ||
      ('publishedByDelegate' in post && post.publishedByDelegate === true) !== !!publishingAs
    )
      throw new RemoteError('REZICS', 502);
    return { threadId: post.threadId, postId: post.id };
  }

  // Even after a successful signed write, only a fresh guest Post can supply a Telegram preview.
  async read(address: Address): Promise<Card> {
    let page = address.threadId ? await this.discussion(address.threadId) : undefined;
    const id = address.postId ?? page?.thread.firstPost.id;
    if (!resourceId(id)) refusal();
    const { post } = await this.call<{ post: ContributedPostEntry }>(`/posts/${id}`);
    if (!available(post) || post.id !== id || post.availability !== 'available' || !checkDocument(post.body)) refusal();
    page ??= await this.discussion(post.threadId);
    const { thread } = page;
    if (post.threadId !== thread.id) refusal();
    return {
      postId: id,
      threadId: thread.id,
      placeId: thread.placeId,
      parentId: post.parentId,
      discussion: thread.kind === 'discussion' && !thread.question && !page.hasPoll,
      publishedByDelegate: 'publishedByDelegate' in post && post.publishedByDelegate === true,
      title: thread.title ?? '',
      author: post.attribution?.displayName ?? null,
      text: documentTextWithoutSpoilers(post.body),
    };
  }

  private async discussion(id: string, cursor?: string) {
    if (!resourceId(id)) refusal();
    const query = new URLSearchParams({ sort: 'new', ...(cursor ? { cursor } : {}) });
    const result = await this.call<ReadingPageResponse>(`/threads/${id}/reading-page?${query}`);
    if (result.viewer?.kind !== 'anonymous' || !publicThread(result.thread) || result.thread.id !== id) refusal();
    return result;
  }

  async page(source: Source, cursor?: string): Promise<Page> {
    const query = new URLSearchParams(cursor ? { cursor } : {});
    if (source.kind === 'thread') {
      const result = await this.discussion(source.id, cursor);
      return page(
        result.replies.items.flatMap((post) =>
          post.threadId === source.id && 'createdAt' in post ? item(post, post.createdAt) : [],
        ),
        result.replies.next,
      );
    }
    query.set('kind', 'discussion');
    query.set('sort', 'newest');
    query.set('limit', '20');
    if (source.kind === 'subject') {
      const result = await this.call<SubjectPage>(`/subjects/${source.id}/community?${query}`);
      return page(
        result.entries.flatMap((entry) =>
          entry.kind === 'discussion' && publicThread(entry.thread)
            ? item(entry.thread.firstPost, entry.publishedAt)
            : [],
        ),
        result.next,
      );
    }
    const result = await this.call<PublicationThreadsResponse>(`/publication-places/${source.id}/threads?${query}`);
    if (result.placeId !== source.id) refusal();
    // The board orders drafts by first publication. An unknown time cannot end a scan.
    const openings = (thread: PublicationThreadsResponse['threads'][number]) =>
      thread.placeId === source.id && publicThread(thread) ? item(thread.firstPost, thread.publishedAt) : [];
    return page(
      [
        ...result.threads.flatMap(openings),
        ...result.pinnedThreads.flatMap(openings).map((post) => ({ ...post, pinned: true })),
      ],
      result.next,
    );
  }
}
