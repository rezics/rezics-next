import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { isRecord } from '../../../features/pages/shared';
import { authoredReadingPage } from '../../../kernel/fake/thread-reading-page';
import recordedProfile from '../../../kernel/recorded/agent-page-reader.json';
import recordedPosts from '../../../kernel/recorded/thread-posts.json';
import recordedThread from '../../../kernel/recorded/thread.json';
import type { ReadingPage } from '../../../threads/thread-page';
import { contributionPage, profilePage } from './fixtures';

const recorded = recordedProfile.reads.r11.body.posts;
const first = recorded[2]!;
const later = recorded[1]!;
const survivor = recorded[0]!;
const account = recordedProfile.reads.r1.body.accounts[0]!;

export const activityReturnProfile = { name: account.displayName, handle: account.handle };
export const activityReturnFirstTitle = first.thread.title;
export const activityReturnPost = {
  id: later.id,
  threadId: later.threadId,
  title: later.thread.title!,
  text: later.body.doc.content[0]!.content[0]!.text,
};
export const activityReturnCursor = 'profile/posts/later+==';

type LaterWindowHold = { started: Promise<void>; release: () => void };
type ActivityReturnFixture = { holdLaterWindow: () => LaterWindowHold; withdraw: () => void };
let current: ActivityReturnFixture | undefined;

export function currentActivityReturnFixture(): ActivityReturnFixture {
  if (!current) throw new Error('The public Activity return fixture was not initialized');
  return current;
}

/** Bind the exact contribution and its conversation to one set of current, public route fixtures. */
export function installActivityReturnFixture(initial: 'populated' | 'sparse' = 'populated') {
  const overview = profilePage();
  const posts = contributionPage('posts');
  for (const read of Object.values(posts.reads)) {
    if (isRecord(read.body) && Array.isArray(read.body.posts))
      read.body = { posts: initial === 'sparse' ? [] : [first], next: activityReturnCursor };
  }

  const replySource = recordedPosts.posts[1];
  if (!replySource) throw new Error('The Activity return conversation needs a recorded reply');
  const thread = {
    ...recordedThread.thread,
    kind: 'discussion',
    placeId: PAGE_GLOBAL_CONTEXT,
    visibility: 'published',
    availability: 'available',
    createdAt: survivor.createdAt,
    id: activityReturnPost.threadId,
    title: activityReturnPost.title,
    authorId: account.id,
    subjectIds: [],
    firstPost: {
      ...recordedThread.thread.firstPost,
      visibility: 'published',
      availability: 'available',
      createdAt: survivor.createdAt,
      revisedAt: null,
      body: fromPlainText('Where did you read this week’s chapters?', 'text'),
      threadId: activityReturnPost.threadId,
      authorId: account.id,
      subjectIds: [],
    },
  } satisfies ReadingPage['thread'];
  const reply = {
    ...replySource,
    visibility: 'published',
    availability: 'available',
    revisedAt: null,
    id: activityReturnPost.id,
    threadId: activityReturnPost.threadId,
    authorId: account.id,
    createdAt: later.createdAt,
    body: fromPlainText(activityReturnPost.text, 'text'),
    subjectIds: [],
  } satisfies ReadingPage['replies']['items'][number];
  const author = { id: account.id, displayName: account.displayName, handle: account.handle, avatar: null };
  const threadPath = `/v1/threads/${activityReturnPost.threadId}`;
  const feedPath = `/v1/accounts/${account.id}/posts`;

  let withheld: { start: () => void; ready: Promise<void>; release: () => void } | undefined;
  let withdrawn = false;
  const fixture: ActivityReturnFixture = {
    holdLaterWindow() {
      if (withheld) throw new Error('The later Posts window already has a held read');
      const started = Promise.withResolvers<void>();
      const ready = Promise.withResolvers<void>();
      const hold = { start: started.resolve, ready: ready.promise, release };
      withheld = hold;

      function release() {
        if (withheld === hold) withheld = undefined;
        ready.resolve();
      }

      return { started: started.promise, release };
    },
    withdraw() {
      withdrawn = true;
    },
  };

  const existingFetch = globalThis.fetch;
  const intercept = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return existingFetch(input, init);
    if (request.method === 'POST' && pathname === '/v1/pages:read') {
      const { target } = (await request.clone().json()) as { target?: { account?: string; view?: string } };
      if (target?.account === activityReturnProfile.handle && (target.view === 'posts' || !target.view))
        return Response.json({ ...(target.view === 'posts' ? posts : overview), account: account.id });
    }
    if (request.method === 'GET') {
      if (pathname === feedPath) {
        if (searchParams.get('order') === 'oldest') {
          const cursor = searchParams.get('cursor');
          if (!cursor) return Response.json({ posts: [survivor], next: 'oldest/next' });
          if (cursor === 'oldest/next')
            return Response.json({ posts: withdrawn ? [first] : [later, first], next: null });
          return Response.json({ code: 'invalid_cursor' }, { status: 400 });
        }
        if (searchParams.get('cursor') !== activityReturnCursor || searchParams.get('limit') !== '20')
          return Response.json({ code: 'invalid_cursor' }, { status: 400 });
        const hold = withheld;
        if (hold) {
          hold.start();
          await hold.ready;
        }
        return Response.json({ posts: withdrawn ? [survivor] : [later, survivor], next: null });
      }
      if (pathname === threadPath) return Response.json({ thread });
      if (pathname === `${threadPath}/posts/${activityReturnPost.id}/location`)
        return withdrawn ? Response.json({ code: 'not_found' }, { status: 404 }) : Response.json({ cursor: null });
      if (pathname === `${threadPath}/reading-page`)
        return Response.json(authoredReadingPage(thread, withdrawn ? [] : [reply], [author]));
    }
    return existingFetch(input, init);
  }) as typeof fetch;
  current = fixture;
  globalThis.fetch = intercept;
  return () => {
    withheld?.release();
    if (current === fixture) current = undefined;
    if (globalThis.fetch === intercept) globalThis.fetch = existingFetch;
  };
}
