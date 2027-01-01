import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { isRecord } from '../../../features/pages/shared';
import { realmProfilePost } from '../../../kernel/fake/realm-home-interface';
import { authoredReadingPage } from '../../../kernel/fake/thread-reading-page';
import recordedRealm from '../../../kernel/recorded/realm.json';
import recordedProfile from '../../../kernel/recorded/agent-page-reader.json';
import recordedPosts from '../../../kernel/recorded/thread-posts.json';
import recordedThread from '../../../kernel/recorded/thread.json';
import type { ReadingPage } from '../../../threads/thread-page';
import { contributionPage, profilePage } from './fixtures';

const recorded = recordedProfile.reads.r11.body.posts;
const first = recorded[2]!;
const later = recorded[1]!;
const survivor = recorded[0]!;
const recordedAccount = recordedProfile.reads.r1.body.accounts[0]!;

export const activityReturnProfile = { name: recordedAccount.displayName, handle: recordedAccount.handle };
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
export function installActivityReturnFixture(
  initial: 'populated' | 'sparse' | 'withheld' | 'author' | 'preparing' | 'lists' | 'realms' = 'populated',
) {
  // The older activity recording predates the UUID checks on the personal account read.
  const authorSearch = initial === 'author';
  const modernId = initial === 'withheld' || authorSearch;
  const account = modernId ? { ...recordedAccount, id: realmProfilePost.authorId } : recordedAccount;
  const overview = profilePage({
    accountOnly: modernId,
    ...(authorSearch
      ? {
          profile: {
            bio: 'I host a weekly reading group on the train. Start with the reading guide, then join the discussion.',
            links: [
              { label: 'Reading guide', url: 'https://example.test/guide' },
              { label: 'Past selections', url: 'https://example.test/books' },
            ],
          },
        }
      : {}),
  });
  const posts = contributionPage('posts', modernId);
  if (initial === 'withheld') {
    const avatar = {
      media: '0192f3a0-6c1e-7b2a-a001-000000000001',
      width: 512,
      height: 512,
      placeholder: { thumbhash: '', color: '#46607a' },
      variants: [
        { format: 'webp', width: 160 },
        { format: 'webp', width: 320 },
      ],
      focalPoint: null,
      withheld: 'suitability',
      credit: { rightsHolder: 'Mira Okabe', license: 'CC BY 4.0' },
    };
    for (const page of [overview, posts])
      for (const { body } of Object.values(page.reads))
        if (isRecord(body) && Array.isArray(body.accounts))
          for (const row of body.accounts) if (isRecord(row) && row.id === recordedAccount.id) row.avatar = avatar;
  }
  const postPages = initial === 'withheld' ? [overview, posts] : [posts];
  for (const read of postPages.flatMap((page) => Object.values(page.reads))) {
    if (isRecord(read.body) && Array.isArray(read.body.posts))
      read.body = {
        posts: initial === 'sparse' ? [] : initial === 'withheld' ? [realmProfilePost] : [first],
        next: initial === 'withheld' ? null : activityReturnCursor,
      };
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

  let preparing = initial === 'preparing';
  let lists = initial === 'lists';
  const existingFetch = globalThis.fetch;
  const intercept = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return existingFetch(input, init);
    if (initial === 'realms') {
      if (pathname === `/v1/accounts/${account.id}/realms`) {
        const later = searchParams.get('cursor') === 'signed+/=continuation';
        return Response.json({
          realms: [{ id: later ? recordedRealm.realm.realmId : 'hidden', role: 'member' }],
          next: later ? null : 'signed+/=continuation',
        });
      }
      if (pathname === '/v1/realms/hidden') return Response.json({}, { status: 404 });
      if (pathname === `/v1/realms/${recordedRealm.realm.realmId}`) return Response.json(recordedRealm);
    }
    if (request.method === 'POST' && pathname === '/v1/pages:read') {
      const { target } = (await request.clone().json()) as { target?: { account?: string; view?: string } };
      if (authorSearch && target?.account === account.handle && target.view === 'discussion') {
        const page = contributionPage('reviews', true);
        for (const node of page.document.content)
          if (node.type === 'AccountThreads') node.props.threadKind = 'discussion';
        for (const read of Object.values(page.reads))
          if (isRecord(read.body) && Array.isArray(read.body.threads)) read.body = { threads: [thread], next: null };
        return Response.json(
          JSON.parse(JSON.stringify({ ...page, account: account.id }).replaceAll(recordedAccount.id, account.id)),
        );
      }
      if (target?.account === activityReturnProfile.handle && (target.view === 'posts' || !target.view)) {
        if (lists) {
          lists = false;
          return Response.json({ ...profilePage({ activityStatus: 202 }), account: account.id });
        }
        if (preparing) {
          preparing = false;
          return Response.json({ code: 'presentation_not_ready' }, { status: 202, headers: { 'retry-after': '2' } });
        }
        const page = target.view === 'posts' ? posts : overview;
        const response = { ...page, account: account.id };
        return Response.json(
          modernId ? JSON.parse(JSON.stringify(response).replaceAll(recordedAccount.id, account.id)) : response,
        );
      }
    }
    if (
      initial === 'withheld' &&
      pathname === '/v1/accounts' &&
      request.method === 'GET' &&
      searchParams.get('ids') === account.id
    )
      return Response.json({ accounts: [account], next: null });
    if (
      initial === 'withheld' &&
      request.method === 'POST' &&
      pathname === '/v1/viewerActions' &&
      request.headers.get('authorization') === 'Bearer recorded-story-token'
    ) {
      const { resources } = await request.clone().json();
      const resource = resources?.[0];
      if (resources?.length === 1 && resource?.type === 'access.account' && resource.id === account.id)
        return Response.json({ resources: [{ ...resource, viewerActions: [] }] });
    }
    if (authorSearch && request.method === 'POST' && pathname === `/v1/accounts/${account.id}:searchContributions`) {
      const { handle, text, view, cursor } = (await request.json()) as {
        handle: string;
        text?: string;
        view: 'comments' | 'posts' | 'discussion';
        cursor?: string;
      };
      if (handle !== account.handle) return new Response(null, { status: 404 });
      const comment = view === 'comments';
      const post = comment ? reply : thread.firstPost;
      const source = comment ? activityReturnPost.text : thread.title;
      if (text && !source.toLowerCase().includes(text.toLowerCase())) return Response.json({ hits: [], next: null });
      // The first candidate window has no disclosed openings. The second contains the exact post.
      if (view === 'posts' && !cursor) return Response.json({ hits: [], next: 'openings/next+==' });
      return Response.json({
        hits: [
          {
            id: view === 'discussion' ? thread.id : post.id,
            kind: comment ? 'comment' : view === 'discussion' ? 'discussion' : 'post',
            postId: post.id,
            threadId: thread.id,
            revisionId: post.revisionId,
            placeId: thread.placeId,
            title: thread.title,
            createdAt: post.createdAt,
          },
        ],
        next: null,
      });
    }
    if (request.method === 'GET') {
      if (pathname === feedPath) {
        if (initial === 'withheld') return Response.json({ posts: [realmProfilePost], next: null });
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
      if (
        pathname === `${threadPath}/posts/${activityReturnPost.id}/location` ||
        (authorSearch && pathname === `${threadPath}/posts/${thread.firstPost.id}/location`)
      )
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
