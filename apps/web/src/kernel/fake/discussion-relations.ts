import type {
  DiscussionAssignmentInput,
  DiscussionClassificationsPage,
  DiscussionLinkInput,
  DiscussionLinksPage,
} from '@rezics/client';
import { documentText, fromPlainText } from '@rezics/document';
import type { ReplyLock } from '../../threads/reply-lock-actions';
import type { KernelRecording } from '../fake';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { discussionAuthors } from './board-conversation';
import { storyAccountId } from './identities';
import { interfaceRealmDiscussionThreads, interfaceRealmId as realmId } from './realm-home-interface';
import { realmSettingsOwnerId } from './realm-home-interface-settings';
import { authoredHistory } from './thread-history';
import { authoredReadingPage, prepareDiscussionControls } from './thread-reading-page';

// Fictional reports attached to a single release in Readers Across Languages.
const id = (n: number) => '01a2b759-0000-7000-8000-' + String(n).padStart(12, '0');
export const reportRelease = { id: id(1), type: 'rezics:AIModelRelease', name: 'Drift 2 · February 2026' };
export const openReport = id(3);
const fixed = id(4);
const statusField = {
  id: id(2),
  name: 'Status',
  status: true as const,
  source: 'assignment' as const,
  maximum: 1,
  required: false,
  options: [
    { id: openReport, label: 'Open', managerOnly: true },
    { id: fixed, label: 'Fixed', managerOnly: true },
  ],
};
const { mira, jonas, ana } = discussionAuthors;
const authors = [mira, jonas, ana];
const base = interfaceRealmDiscussionThreads[1]!;

function report(n: number, title: string, opening: string, response?: string) {
  const authorId = n % 2 ? mira.id : jonas.id;
  const createdAt = `2026-02-${26 - n}T09:00:00.000Z`;
  const subjectIds = [reportRelease.id];
  const firstPost = {
    ...base.firstPost,
    id: id(100 + n),
    threadId: id(10 + n),
    revisionId: id(200 + n),
    subjectIds,
    authorId,
    createdAt,
    body: fromPlainText(opening, 'blocks', () => id(300 + n)),
    sha256: String(n).padStart(64, '0'),
  };
  const thread = {
    ...base,
    id: firstPost.threadId,
    title,
    firstPost,
    subjectIds,
    authorId,
    createdAt,
    publishedAt: createdAt,
    ...(n === 2 ? { question: true as const } : {}),
  };
  const replies = response
    ? [
        {
          ...firstPost,
          id: id(400 + n),
          revisionId: id(500 + n),
          parentId: firstPost.id,
          createdAt: createdAt.replace('09:', '11:'),
          authorId: ana.id,
          subjectIds: [],
          body: fromPlainText(response, 'blocks', () => id(600 + n)),
          sha256: String(10 + n).padStart(64, '0'),
        },
      ]
    : [];
  return { thread, replies };
}

export const latestReport = report(
  1,
  'Batch translation drops the last paragraph',
  'I sent six paragraphs in French and received five in English. The last one translates fine on its own.',
  'I see the same thing with Japanese. My last sentence is missing too.',
);
export const originalReport = report(
  2,
  'Last paragraph missing from long translations',
  'The February release stops one paragraph early on longer chapters. Is there a way to get the full text?',
  'Split the chapter at a paragraph break and translate each half separately. That kept every line for me.',
);
const related = [
  report(3, 'Footnotes disappear at page breaks', 'The translation skips the last footnote before a page break.'),
  report(4, 'A blank line ends the export', 'Blank lines in the source cut the translation short in exported files.'),
  report(5, 'Repeated text between batches', 'The translation repeats two lines where the batches overlap.'),
  report(6, 'Long chapter titles wrap mid-word', 'The translation preview breaks long titles in the middle of a word.'),
  report(7, 'Punctuation missing at the end of a chapter', 'The translation loses the last full stop.'),
];
const revisedOpening = id(899);
const similar = [
  report(
    8,
    originalReport.thread.title,
    'I get all six paragraphs in the preview. The sixth disappears only when I export a PDF.',
  ),
  report(
    9,
    originalReport.thread.title,
    'I pasted six paragraphs into the translator. Only five appeared in the preview, before exporting.',
  ),
];
export const previewReport = similar[1]!;
function readerQuestion(n: number, title: string, opening: string, reply?: string) {
  const item = report(n, title, opening, reply);
  return { ...item, thread: { ...item.thread, question: true as const } };
}
const waiting = readerQuestion(
  11,
  'Can I keep the footnotes in an export?',
  'The preview includes notes but the downloaded file ends after the last paragraph.',
);
const suggested = readerQuestion(
  13,
  'Can I preserve paragraph breaks?',
  'Two paragraphs became one after translation. Is there a setting for this?',
  'Try keeping a blank line between them.',
);
const releaseReports = [latestReport, originalReport, ...related];
const reports = [...releaseReports, ...similar];
function lookup(threadId?: string | null) {
  if (active?.scenario === 'questions' && threadId === waiting.thread.id) return waiting;
  if (active?.scenario === 'questions' && threadId === suggested.thread.id) return suggested;
  if (active && threadId === previewReport.thread.id) return active.preview;
  return reports.find(({ thread }) => thread.id === threadId);
}
const accepted = originalReport.replies[0]!;
type Report = typeof originalReport;
type Link = { from: Report; to: Report; linkId: string; related: boolean };
type Scenario =
  | 'unconfirmed-link'
  | 'competing-link'
  | 'questions'
  | 'manager'
  | 'guest'
  | 'related'
  | 'lost'
  | 'compare'
  | 'changed'
  | 'withdrawn';
type Visit = {
  scenario: Scenario;
  inspections: number;
  selectionId: string | null;
  solved: boolean;
  preview?: Report;
  links: Link[];
  assignments: Map<Report, { revision: number; choices: string[] }>;
  locks: Map<Report, Pick<ReplyLock, 'version' | 'reason'>>;
  receipts: Map<string, { intent: string; result: KernelRecording }>;
  nextLink: number;
  watching: Set<Report>;
  moderator: boolean;
  loseSave: boolean;
};

let active: Visit | undefined;
export function prepareReleaseReports(scenario: Scenario) {
  const preview = structuredClone(previewReport);
  const visit: Visit = {
    preview,
    scenario,
    inspections: 0,
    selectionId: null,
    solved: scenario !== 'questions',
    links: related.map((to, index) => ({ from: originalReport, to, linkId: id(700 + index), related: true })),
    assignments: new Map(
      reports.map((item) => [
        item === previewReport ? preview : item,
        { revision: 1, choices: [related.includes(item) ? fixed : openReport] },
      ]),
    ),
    locks: new Map(),
    receipts: new Map(),
    nextLink: 800,
    watching: new Set(),
    moderator: scenario === 'manager',
    loseSave: scenario === 'lost',
  };
  if (scenario === 'questions') {
    visit.links = [];
    for (const item of [waiting, suggested]) visit.assignments.set(item, { revision: 1, choices: [openReport] });
  }
  if (scenario === 'guest' || scenario === 'related') {
    visit.links.unshift({ from: latestReport, to: originalReport, linkId: id(710), related: false });
    visit.locks.set(latestReport, { version: id(711), reason: 'concluded' });
  }
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

function manager(request: Request) {
  return request.headers.has('authorization') && storyAccountId() === realmSettingsOwnerId;
}

const missing = { status: 404, code: 'not_found' };
const denied = { status: 403, code: 'forbidden' };
const conflict = { status: 409, code: 'conflict' };
const invalidCursor = { status: 400, code: 'invalid_cursor' };

function classifications(visit: Visit, query: URLSearchParams, shared: boolean) {
  const threadId = query.get('threadId');
  const subjectId = query.get('subjectId');
  const term = query.get('query')?.toLowerCase();
  const filters = query.get('filters')?.split(',') ?? [];
  const after = query.get('cursor');
  const page: DiscussionClassificationsPage = {
    realmId,
    coverage: 'current',
    supportsAnswerStatus: !threadId && !query.has('fieldsOnly'),
    canManage: !shared,
    policyRevision: 1,
    subjects: subjectId === reportRelease.id ? [reportRelease] : [],
    fields: [statusField],
    thread: null,
    discussions: [],
    nextCursor: null,
  };
  if (threadId) {
    const item = lookup(threadId);
    if (!item) return missing;
    const { boardId, title, firstPost } = item.thread;
    if (item === visit.preview && ++visit.inspections === 2) {
      if (visit.scenario === 'withdrawn') {
        delete visit.preview;
        return missing;
      }
      if (visit.scenario === 'changed') {
        firstPost.revisionId = revisedOpening;
        firstPost.body = fromPlainText(
          'Correction: the preview shows six paragraphs. The last one disappears when printing.',
          'blocks',
          () => revisedOpening,
        );
        firstPost.sha256 = '9'.repeat(64);
      }
    }
    page.thread = {
      id: item.thread.id,
      boardId,
      title,
      ...visit.assignments.get(item)!,
      openingRevisionId: firstPost.revisionId,
      filingAs: shared ? null : 'manager',
      approvable: [],
    };
  } else if (!query.has('fieldsOnly')) {
    const compare = ['compare', 'changed', 'withdrawn'].includes(visit.scenario);
    const source = visit.scenario === 'questions' ? [latestReport, originalReport, waiting, suggested] : releaseReports;
    for (const item of compare ? [similar[0], visit.preview] : source) {
      if (!item) continue;
      const { id, title, boardId, authorId, publishedAt, firstPost } = item.thread;
      const { choices } = visit.assignments.get(item)!;
      const question = item.thread.question === true;
      const answered = item === originalReport && visit.solved;
      const last = item.replies.at(-1);
      const replyStatus = answered ? 'answered' : last ? 'unaccepted' : 'no-replies';
      if (query.has('replyStatus') && query.get('replyStatus') !== replyStatus) continue;
      if (subjectId && subjectId !== reportRelease.id) continue;
      if (query.has('questionsOnly') && !question) continue;
      if (query.has('answerStatus') && (query.get('answerStatus') === 'accepted') !== answered) continue;
      if (query.has('emptyFieldId') && choices.length) continue;
      const matches = (key: string) => choices.includes(key);
      if (filters.length && !(query.get('match') === 'any' ? filters.some(matches) : filters.every(matches))) continue;
      if (term && ![title, documentText(firstPost.body)].some((value) => value.toLowerCase().includes(term))) continue;
      page.discussions.push({
        id,
        title,
        boardId,
        authorId,
        publishedAt,
        choices,
        question,
        activity: { replyStatus, ...(last ? { latestReply: { postId: last.id, at: last.createdAt } } : {}) },
        ...(answered
          ? {
              hasAcceptedAnswer: true as const,
              acceptedAnswer: { postId: accepted.id, revisionId: accepted.revisionId },
            }
          : {}),
      });
    }
    if (query.get('sort') === 'oldest') page.discussions.reverse();
    if (query.get('sort') === 'active')
      page.discussions.sort((a, b) =>
        (b.activity.latestReply?.at ?? b.publishedAt).localeCompare(a.activity.latestReply?.at ?? a.publishedAt),
      );
    const start = after ? page.discussions.findIndex((row) => row.id === after) + 1 : 0;
    if (after && !start) return invalidCursor;
    const rows = page.discussions;
    const end = start + (compare || visit.scenario === 'competing-link' ? 1 : visit.scenario === 'questions' ? 2 : 4);
    page.discussions = rows.slice(start, end);
    if (end < rows.length) page.nextCursor = rows[end - 1]!.id;
  }
  if (!shared) return { status: 200, ...page };
  const { id, name, source, options } = statusField;
  const { subjects, supportsAnswerStatus, coverage, nextCursor } = page;
  return {
    status: 200,
    realmId,
    subjects,
    supportsAnswerStatus,
    coverage,
    nextCursor,
    fields: [{ id, name, source, canFilterEmpty: true, options: options.map(({ id, label }) => ({ id, label })) }],
    discussions: page.discussions.map(({ boardId, ...row }) => row),
  };
}

function links(visit: Visit, item: Report, query: URLSearchParams, canManage: boolean) {
  const { id: threadId, firstPost } = item.thread;
  if (query.get('openingRevisionId') !== firstPost.revisionId) return missing;
  const rows: DiscussionLinksPage['links'] = [];
  for (const edge of visit.links) {
    if (edge.from !== item && edge.to !== item) continue;
    const forward = edge.from === item;
    const { id, title, firstPost } = (forward ? edge.to : edge.from).thread;
    rows.push({
      id,
      title,
      openingRevisionId: firstPost.revisionId,
      relation: edge.related ? 'related' : forward ? 'duplicateOf' : 'duplicate',
      linkId: edge.linkId,
    });
  }
  rows.sort(
    (a, b) => Number(b.relation === 'duplicateOf') - Number(a.relation === 'duplicateOf') || a.id.localeCompare(b.id),
  );
  const cursor = query.get('cursor');
  const start = cursor ? rows.findIndex((row) => row.linkId === cursor) + 1 : 0;
  if (cursor && !start) return invalidCursor;
  const page: DiscussionLinksPage = {
    realmId,
    threadId,
    openingRevisionId: firstPost.revisionId,
    canManage,
    links: rows.slice(start, start + 4),
    nextCursor: start + 4 < rows.length ? rows[start + 3]!.linkId : null,
  };
  return { status: 200, ...page };
}

function changeLink(visit: Visit, source: Report, body: DiscussionLinkInput) {
  const target = lookup(body.targetId);
  if (!target) return missing;
  if (target === source) return { status: 400, code: 'invalid_request' };
  if (
    source.thread.firstPost.revisionId !== body.openingRevisionId ||
    target.thread.firstPost.revisionId !== body.targetOpeningRevisionId
  )
    return conflict;
  const from = body.relation === 'duplicate' ? target : source;
  const to = body.relation === 'duplicate' ? source : target;
  const related = body.relation === 'related';
  if (visit.scenario === 'competing-link' && !body.removeLinkId) {
    visit.scenario = 'manager';
    visit.links.unshift({ from: source, to: target, linkId: id(712), related: false });
    return conflict;
  }
  const pair = visit.links.find(
    (edge) => (edge.from === from && edge.to === to) || (edge.from === to && edge.to === from),
  );
  if (pair && (pair.related !== related || (!related && pair.from !== from))) return conflict;
  if (body.removeLinkId) {
    if (pair?.linkId !== body.removeLinkId) return conflict;
    visit.links.splice(visit.links.indexOf(pair), 1);
  } else if (!pair) {
    if (
      !related &&
      visit.links.some((edge) => !edge.related && (edge.from === from || edge.to === from || edge.from === to))
    )
      return conflict;
    visit.links.push({ from, to, related, linkId: id(visit.nextLink++) });
  }
  return { status: 200, linked: !body.removeLinkId };
}

const realm = '/v1/realms/' + realmId;
export const routes: FakeRoute[] = [
  ...['GET', 'PUT'].map((method): FakeRoute => ({
    method,
    path: '/v1/threads/' + originalReport.thread.id + '/accepted-answer',
    story: async ({ request }) => {
      const visit = active;
      if (visit?.scenario !== 'questions') return;
      const { authorId, firstPost } = originalReport.thread;
      if (!request.headers.has('authorization') || storyAccountId() !== authorId) return denied;
      const answer = { postId: accepted.id, revisionId: accepted.revisionId };
      if (method === 'GET')
        return {
          status: 200,
          selectionId: visit.selectionId,
          answer: visit.solved ? answer : null,
          canChange: true,
          writerOpening: { revisionId: firstPost.revisionId, securityRevision: firstPost.securityRevision },
        };
      const change = (await request.json()) as { expectedSelectionId: string | null; answer: typeof answer | null };
      if (
        visit.selectionId !== change.expectedSelectionId ||
        (change.answer !== null &&
          (change.answer.postId !== answer.postId || change.answer.revisionId !== answer.revisionId))
      )
        return { status: 412, code: 'stale' };
      visit.solved = !!change.answer;
      visit.selectionId = crypto.randomUUID();
      return { status: 204 };
    },
  })),

  {
    method: 'GET',
    path: new RegExp(`^${realm}/(discussionClassifications|publicDiscussionClassifications)$`),
    story: ({ request, match }) => {
      if (!active) return;
      const shared = match?.[1] === 'publicDiscussionClassifications';
      const admission = shared ? 'realm_discussion_directory' : 'realm.discussion_classifications';
      if (!fakeAdmitted.includes(admission) || (!shared && !manager(request))) return denied;
      return classifications(active, new URL(request.url).searchParams, shared);
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^${realm}/publicDiscussionLabels/([^/]+)$`),
    story: ({ request, match }) => {
      if (!active) return;
      if (!fakeAdmitted.includes('realm_discussion_directory')) return denied;
      const item = lookup(match?.[1]);
      const openingRevisionId = new URL(request.url).searchParams.get('openingRevisionId');
      if (!item || item.thread.firstPost.revisionId !== openingRevisionId) return missing;
      const labels = active.assignments.get(item)!.choices.map((choiceId) => ({
        choiceId,
        fieldName: statusField.name,
        source: statusField.source,
        name: statusField.options.find((option) => option.id === choiceId)!.label,
      }));
      return { status: 200, realmId, threadId: item.thread.id, openingRevisionId, labels };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^${realm}/(discussionLinks|publicDiscussionLinks)/([^/]+)$`),
    story: ({ request, match }) => {
      if (!active) return;
      const shared = match?.[1] === 'publicDiscussionLinks';
      const admission = shared ? 'realm_discussion_directory' : 'realm.discussion_links';
      if (!fakeAdmitted.includes(admission) || (!shared && !manager(request))) return denied;
      const item = lookup(match?.[2]);
      return item ? links(active, item, new URL(request.url).searchParams, !shared) : missing;
    },
  },
  {
    method: 'PUT',
    path: new RegExp(`^${realm}/(discussionLinks|discussionClassifications)/([^/]+)$`),
    story: async ({ request, match }) => {
      const visit = active;
      if (!visit || !match) return;
      const linking = match[1] === 'discussionLinks';
      const operation = linking ? 'realm.discussion_links_set' : 'realm.discussion_classifications_set';
      if (!manager(request) || !fakeAdmitted.includes(operation)) return denied;
      const item = lookup(match[2]);
      if (!item) return missing;
      const key = request.headers.get('idempotency-key');
      if (!key) return { status: 400 };
      const body: unknown = await request.json();
      const receipt = operation + '/' + key;
      const intent = JSON.stringify([match[0], body]);
      const saved = visit.receipts.get(receipt);
      if (saved) return saved.intent === intent ? saved.result : { status: 409, code: 'idempotency_conflict' };
      if (linking) {
        if (visit.scenario === 'unconfirmed-link') {
          visit.scenario = 'manager';
          return { status: 503, code: 'dependency_unavailable' };
        }
        const result = changeLink(visit, item, body as DiscussionLinkInput);
        if (result.status !== 200) return result;
        visit.receipts.set(receipt, { intent, result });
        if (visit.loseSave) {
          visit.loseSave = false;
          return { status: 503, code: 'dependency_unavailable' };
        }
        return result;
      }
      const input = body as DiscussionAssignmentInput;
      const assignment = visit.assignments.get(item)!;
      if (
        input.filingAs !== 'manager' ||
        input.policyRevision !== 1 ||
        input.revision !== assignment.revision ||
        input.openingRevisionId !== item.thread.firstPost.revisionId
      )
        return conflict;
      if (input.choices.length > 1 || input.choices.some((key) => key !== fixed && key !== openReport))
        return { status: 400 };
      assignment.choices = input.choices;
      const result = { status: 200, revision: ++assignment.revision };
      visit.receipts.set(receipt, { intent, result });
      return result;
    },
  },
  {
    method: 'GET',
    path: '/v1/subjects/' + reportRelease.id,
    story: () => {
      if (!active) return;
      return {
        status: 200,
        subject: { id: reportRelease.id, type: reportRelease.type, labels: { en: reportRelease.name } },
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (!active) return;
      const ids = new URL(request.url).searchParams.get('ids')?.split(',');
      const accounts = authors.filter((author) => ids?.includes(author.id));
      if (accounts.length)
        return {
          status: 200,
          accounts: accounts.map((row) => ({ ...row, state: 'active', kind: 'actor', automated: false })),
          next: null,
        };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(?:\/(reading-page|reply-lock|posts\/([^/]+)\/location))?$/,
    story: ({ request, match }) => {
      const item = lookup(match?.[1]);
      if (!active || !item) return;
      const { thread, replies } = item;
      const lock = active.locks.get(item);
      if (match?.[2] === 'reply-lock')
        return {
          status: 200,
          version: lock?.version ?? null,
          reason: lock?.reason ?? null,
          canManage: active.moderator && manager(request),
        };
      if (match?.[3])
        return [thread.firstPost, ...replies].some((post) => post.id === match[3])
          ? { status: 200, cursor: null }
          : missing;
      if (!match?.[2]) return { status: 200, thread };
      const viewer = request.headers.has('authorization') ? storyAccountId() : undefined;
      const votes = { reactions: { upvote: 0, downvote: 0 }, viewerReaction: null };
      const page = authoredReadingPage(
        { ...thread, ...votes },
        replies.map((reply) => ({ ...reply, ...votes })),
        authors,
      );
      page.reactionsAsOf = { epoch: 1, position: '1' };
      prepareDiscussionControls(page, viewer, !!lock?.reason);
      if (viewer) {
        page.watch = { state: 'current', watching: active.watching.has(item) };
        page.currentness.watch = 'current';
      }
      page.conversationActivity = {
        state: 'current',
        cohort: 'public',
        count: { kind: 'exact', value: replies.length },
        lastActivityAt: replies.at(-1)?.createdAt ?? null,
      };
      if (active.scenario === 'questions' && viewer === originalReport.thread.authorId && item === originalReport)
        page.answerSelectionEnabled = true;
      if (item === originalReport && active.solved)
        page.acceptedAnswer = {
          postId: accepted.id,
          revisionId: accepted.revisionId,
          excerpt: documentText(accepted.body),
        };
      return { status: 200, __responseBody: page };
    },
  },
  ...['GET', 'PUT', 'DELETE'].map((method): FakeRoute => ({
    method,
    path: /^\/v1\/threads\/([^/]+)\/watch$/,
    story: ({ request, match }) => {
      const item = lookup(match?.[1]);
      if (!active || !item) return;
      if (!manager(request)) return denied;
      if (method === 'GET') return { status: 200, watching: active.watching.has(item) };
      if (method === 'PUT') active.watching.add(item);
      else active.watching.delete(item);
      return { status: 204 };
    },
  })),
  {
    method: 'PUT',
    path: /^\/v1\/threads\/([^/]+)\/reply-lock$/,
    story: async ({ request, match }) => {
      const visit = active;
      const item = lookup(match?.[1]);
      if (!visit || !item) return;
      if (!visit.moderator || !manager(request)) return denied;
      const body = (await request.json()) as { expectedVersion: string | null; reason: ReplyLock['reason'] };
      if (body.expectedVersion !== (visit.locks.get(item)?.version ?? null)) return conflict;
      visit.locks.set(item, { version: crypto.randomUUID(), reason: body.reason });
      return { status: 204 };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)\/revisions(?:\/([^/]+))?$/,
    story: ({ request, match }) => {
      if (!active) return;
      for (const { thread, replies } of reports) {
        const post = [thread.firstPost, ...replies].find((row) => row.id === match?.[1]);
        if (!post) continue;
        if (match?.[2]) return post.revisionId === match[2] ? { status: 200, post } : missing;
        const { id, kind, title, authorId, boardId, placeId, subjectIds, createdAt } = thread;
        const history = authoredHistory(
          request,
          { id, kind, title, authorId, boardId, placeId, subjectIds, createdAt },
          { id: placeId, kind: 'realm' },
          post,
          [post],
          authors.map((author) => ({ ...author, state: 'available' })),
        );
        return { status: 200, ...history };
      }
    },
  },
];
