import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromMarkdown, type DocumentSnapshot } from '@rezics/document';
import { getLocale } from '../../paraglide/runtime.js';
import type { ReadingPage, ThreadPageAuthor } from '../../threads/thread-page';
import { momentReference, videoHref, videoTime } from '../../video/links';
import type { FakeRoute } from '../fake-modules';
import { gameId, gameSubjectMap, gameSummary } from '../fixtures/game-showcase';
import { storyAccountId } from './identities';
import { communityCurrentEntry, communityThread, communityThreadPage } from './subject-community';
import { authoredReadingPage, prepareDiscussionControls } from './thread-reading-page';

type Post = Extract<ReadingPage['replies']['items'][number], { availability: 'available' }>;
type Author = Exclude<ThreadPageAuthor, { state: 'deleted' }>;
let sequence = 87000;
const newId = () => gameId(++sequence);
type Discussion = { subject: string; opening: Post; replies: Post[] };
type Visit = {
  discussions: Map<string, Discussion>;
  authors: Map<string, Author>;
  sent: Map<string, Post>;
  unlisted?: string;
};
const trailer = gameId(930);
let visit: Visit | undefined;

function stamp(seconds: number) {
  const target = momentReference({ subjectId: trailer, timelineId: gameId(2111) }, seconds * 1000);
  return '[' + videoTime(seconds * 1000) + '](' + videoHref('https://rezics.com/subjects/' + trailer, target) + ')';
}

function post(
  id: string,
  threadId: string,
  subject: string,
  authorId: string,
  body: DocumentSnapshot,
  age: number,
  parentId: string | null = null,
): Post {
  const first = communityThread('discussion', false, {
    id: subject,
    label: gameSummary(subject).label.value,
  }).firstPost;
  return {
    ...first,
    id,
    threadId,
    authorId,
    parentId,
    body,
    revisionId: newId(),
    subjectIds: parentId ? [] : [subject],
    createdAt: new Date(Date.now() - age * 86400000).toISOString(),
    reactions: { upvote: age === 1 ? 12 : age === 0 ? 0 : 6 },
    viewerReaction: null,
  };
}

/** Keep the example's written Posts through order, panel and route changes in the same visit. */
export function prepareVideoComments() {
  const authors: Author[] = [
    { id: gameId(83001), displayName: 'Mina Sato', handle: 'mina_sato', avatar: null },
    { id: gameId(83002), displayName: 'Jonas Lind', handle: 'jonas_lind', avatar: null },
    { id: gameId(83003), displayName: 'Ana Torres', handle: 'ana_torres', avatar: null },
    { id: gameId(83004), displayName: '林舟', handle: 'linzhou', avatar: null },
  ];
  const current: Visit = {
    discussions: new Map(),
    authors: new Map(authors.map((item) => [item.id, item])),
    sent: new Map(),
  };
  const zh = getLocale().startsWith('zh');
  const notes = [
    [
      stamp(37) + ' 海湾对面也闪了一下。那是渡轮，还是另一座信号塔？',
      stamp(37) + ' There’s a flash across the bay. Is that the ferry or another beacon?',
    ],
    ['镜片转起来的时候，能看到玻璃上有好几圈水纹。', 'Watch the ripples in the glass when the lens starts to turn.'],
    [
      '我走过这段海堤，第二次发现退潮后还有另一条路。',
      'On my second walk along the sea wall I found another path at low tide.',
    ],
    ['那盏灯的颜色跟船上的灯一样。', 'The light is the same colour as the one on the boat.'],
    ['地图角落里还有一个很小的岛。', 'There’s a tiny island in the corner of the chart.'],
    ['木栈道尽头的那个箱子可以打开吗？', 'Can you open the crate at the end of the pier?'],
    ['从港口小屋的窗户也能看到灯塔。', 'You can see the beacon through the cottage window too.'],
    ['想知道守塔人的日志里写了什么。', 'I wonder what’s in the keeper’s log.'],
    ['原来灯塔后面还有一条小路。', 'I missed the track behind the tower.'],
    ['暴雨前码头上还有一艘小船。', 'There was a little boat tied up before the storm.'],
    ['船长的地图上标了两条返航路线。', 'The captain marked two ways home on the map.'],
  ];
  notes.forEach((note, index) => {
    const threadId = gameId(84000 + index);
    const author = authors[index === 0 ? 0 : (index + 1) % authors.length]!;
    const opening = post(
      gameId(85000 + index),
      threadId,
      trailer,
      author.id,
      fromMarkdown(note[zh ? 0 : 1]!),
      index + 1,
    );
    const reply = zh
      ? '看 ' + stamp(12) + ' 的海图，那里正好是旧航线的终点。'
      : 'Look at the chart at ' + stamp(12) + '. That’s the end of the old route.';
    current.discussions.set(threadId, {
      subject: trailer,
      opening,
      replies: index
        ? []
        : [post(gameId(86000), threadId, trailer, authors[1]!.id, fromMarkdown(reply), 0.5, opening.id)],
    });
  });
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

function participant(request: Request) {
  if (!request.headers.has('authorization') || !visit) return;
  const id = storyAccountId();
  if (!visit.authors.has(id)) visit.authors.set(id, { id, displayName: 'Mira Okabe', handle: 'mira', avatar: null });
  return id;
}

function view(discussion: Discussion, reader: string | undefined) {
  const { subject, opening, replies } = discussion;
  const author = visit!.authors.get(opening.authorId)!;
  const { threadId, authorId, createdAt } = opening;
  const thread = communityThread('discussion', false, { id: subject, label: gameSummary(subject).label.value });
  const page = authoredReadingPage(
    {
      ...thread,
      id: threadId,
      authorId,
      createdAt,
      title: null,
      comment: true,
      firstPost: opening,
    },
    replies,
    [...new Set([authorId, ...replies.map((item) => item.authorId)])].map((id) => visit!.authors.get(id)!),
  );
  prepareDiscussionControls(page, reader);
  const state = reader ? ('available' as const) : ('sign_in_required' as const);
  delete page.actions.references[0]!.sourceRevisionId;
  page.actions.references[0]!.operations.push({ operationId: 'post.create', action: 'post:create', state });
  page.actions.references.push({
    type: 'content.post',
    id: opening.id,
    sourceRevisionId: opening.revisionId,
    state: 'current',
    operations: ['post.set_reaction', 'post.clear_reaction'].map((operationId) => ({
      operationId,
      action: operationId === 'post.set_reaction' ? 'reaction:set' : 'reaction:clear',
      state,
    })),
  });
  const latest = replies.at(-1);
  const count = { kind: 'exact' as const, value: replies.length };
  const lastActivityAt = latest?.createdAt ?? null;
  page.conversationActivity = { state: 'current', cohort: 'public', count, lastActivityAt };
  const identity = { displayName: author.displayName, handle: author.handle, avatar: null };
  const byline = { state: 'current', identity };
  const row = {
    ...page.thread,
    activity: { replyStatus: latest ? 'unaccepted' : 'no-replies' },
    card: {
      ...thread.card,
      authors: { thread: byline, openingPost: byline },
      actions: { state: 'current', retryable: false, references: page.actions.references },
      reply: page.actions.reply,
      comments: reader
        ? { state: 'withheld' }
        : { state: 'current', cohort: 'public', count, lastActivityAt, source: { epoch: 1, position: '1' } },
      currentness: { ...thread.card.currentness, actions: 'current', comments: reader ? 'not_applicable' : 'current' },
    },
  };
  return { row, page };
}

const invalid = { status: 400, code: 'invalid_request' };

async function publish(request: Request, target?: Discussion) {
  const input = (await request.clone().json()) as {
    subjectId?: string;
    placeId?: string;
    comment?: boolean;
    title?: string | null;
    body: DocumentSnapshot;
    parentId?: string;
    mediaIds?: string[];
  };
  if (!visit || (!target && input.comment !== true)) return;
  const subject = target?.subject ?? input.subjectId;
  if (!subject || gameSubjectMap.get(subject)?.type !== 'rezics:VideoWork') return;
  const viewer = participant(request);
  if (!viewer) return { status: 401, code: 'authentication_required' };
  const key = request.headers.get('idempotency-key');
  if (
    !key ||
    !input.body ||
    input.mediaIds?.length ||
    (!target && (input.title !== null || input.placeId !== PAGE_GLOBAL_CONTEXT)) ||
    (target && input.parentId && ![target.opening, ...target.replies].some((post) => post.id === input.parentId))
  )
    return invalid;
  const previous = visit.sent.get(key);
  const posted =
    previous ??
    post(newId(), target?.opening.threadId ?? newId(), subject, viewer, input.body, 0, input.parentId ?? null);
  if (!previous) {
    visit.sent.set(key, posted);
    if (target) target.replies.push(posted);
    else {
      visit.discussions.set(posted.threadId, { subject, opening: posted, replies: [] });
      visit.unlisted = posted.threadId;
    }
  }
  return target
    ? { status: 201, post: posted }
    : { status: 201, thread: view(visit.discussions.get(posted.threadId)!, viewer).page.thread };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)\/threads$/,
    story: ({ request, match }) => {
      const id = match?.[1];
      const query = new URL(request.url).searchParams;
      if (!visit || !id || gameSubjectMap.get(id)?.type !== 'rezics:VideoWork' || query.get('comments') !== '1') return;
      if (query.get('place') !== PAGE_GLOBAL_CONTEXT || query.get('kind') !== 'discussion') return invalid;
      const reader = participant(request);
      // The first range read lags a confirmed opening. The direct discussion is already available.
      const unlisted = visit.unlisted;
      if (unlisted && visit.discussions.get(unlisted)?.subject === id) delete visit.unlisted;
      const all = [...visit.discussions.values()].filter(
        (item) => item.subject === id && item.opening.threadId !== unlisted,
      );
      const order = query.get('sort') === 'oldest' ? 1 : -1;
      all.sort((a, b) => order * a.opening.createdAt.localeCompare(b.opening.createdAt));
      const cursor = query.get('cursor');
      const start = cursor ? all.findIndex((item) => item.opening.id === cursor) + 1 : 0;
      if (cursor && !start) return invalid;
      const entries = all.slice(start, start + Number(query.get('limit')));
      const next = start + entries.length < all.length ? entries.at(-1)!.opening.id : null;
      const subject = { id, label: gameSummary(id).label.value };
      const entry = communityCurrentEntry('discussion', subject, PAGE_GLOBAL_CONTEXT, reader ? 'allowed' : 'sign-in');
      return {
        status: 200,
        ...communityThreadPage(
          'discussion',
          subject,
          entries.map((item) => view(item, reader).row),
          next,
          PAGE_GLOBAL_CONTEXT,
          entry,
        ),
      };
    },
  },
  { method: 'POST', path: '/v1/threads', story: ({ request }) => publish(request) },
  {
    method: 'POST',
    path: /^\/v1\/threads\/([^/]+)\/posts$/,
    story: ({ request, match }) => {
      const item = visit?.discussions.get(match?.[1] ?? '');
      if (item) return publish(request, item);
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(?:\/(reading-page|reply-lock))?$/,
    story: ({ request, match }) => {
      const item = visit?.discussions.get(match?.[1] ?? '');
      if (!item) return;
      if (match?.[2] === 'reply-lock')
        return { status: 200, __responseBody: { version: null, reason: null, canManage: false } };
      const page = view(item, participant(request)).page;
      return match?.[2] ? { status: 200, __responseBody: page } : { status: 200, thread: page.thread };
    },
  },
  ...['PUT', 'DELETE'].map((method): FakeRoute => ({
    method,
    path: /^\/v1\/posts\/([^/]+)\/reaction$/,
    story: async ({ request, match }) => {
      const item =
        visit &&
        [...visit.discussions.values()]
          .flatMap((item) => [item.opening, ...item.replies])
          .find((post) => post.id === match?.[1]);
      if (!item || !participant(request)) return;
      const kind = method === 'PUT' ? ((await request.clone().json()) as { kind: Post['viewerReaction'] }).kind : null;
      const old = item.viewerReaction;
      const counts = item.reactions ?? {};
      if (old) counts[old] = Math.max(0, (counts[old] ?? 0) - 1);
      if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
      item.reactions = counts;
      item.viewerReaction = kind ?? null;
      return { status: 200, kind };
    },
  })),
];
