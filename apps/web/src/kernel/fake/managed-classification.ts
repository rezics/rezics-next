import type {
  DiscussionAssignmentInput,
  DiscussionClassificationsPage,
  ManagedDiscussionSearchInput,
  SelectionSearchPage,
} from '@rezics/client';
import {
  documentTextOutsideSpoilers,
  documentTextWithoutSpoilers,
  normalizeReplyText,
  visibleTextExcerpt,
} from '@rezics/document';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { japaneseEdition, linkedModel, translationConcept } from './realm-discovery';
import {
  clubAccessDenied,
  interfaceRealmDiscussionThreads,
  interfaceRealmId,
  interfaceRealmReplies,
  isProtectedClub,
  newestRealmDiscussions,
  prepareBugReports,
  realmDiscussionReplies,
} from './realm-home-interface';
import { realmSettingsOwnerId } from './realm-home-interface-settings';

const key = (n: number) => '01a1a800-0000-7000-8000-' + String(3000 + n).padStart(12, '0');
export const readingSection = key(2);
export const bugsSection = key(13);
export const comparingEditions = key(3);
export const featured = key(6);
export const verifiedModel = key(10);
const other = key(4);
const assigned = [
  [comparingEditions],
  [other, featured],
  [other],
  [readingSection],
  [comparingEditions, featured, key(8), verifiedModel],
];

export function managedDiscussionFixture(realmId: string): DiscussionClassificationsPage {
  const { id, type, name } = linkedModel;
  return {
    realmId,
    canManage: storyAccountId() === realmSettingsOwnerId,
    policyRevision: 3,
    supportsAnswerStatus: true,
    coverage: 'current',
    fields: [
      {
        id: key(1),
        name: 'Section',
        source: 'assignment',
        required: true,
        maximum: 1,
        options: [
          ...(active?.bugs ? [{ id: bugsSection, label: 'Bugs', managerOnly: false }] : []),
          { id: readingSection, label: 'Reading notes', managerOnly: false },
          {
            id: comparingEditions,
            label: 'Comparing editions',
            description: 'Compare passages, translations or printings side by side.',
            managerOnly: false,
            parentId: readingSection,
          },
          {
            id: other,
            label: 'Book club',
            description: 'Pick our next read or arrange a group session.',
            managerOnly: false,
            parentId: readingSection,
          },
        ],
      },
      {
        id: key(5),
        name: 'Status',
        source: 'assignment',
        required: false,
        maximum: 2,
        options: [
          { id: featured, label: 'Featured', managerOnly: true },
          { id: key(7), label: 'Open for suggestions', managerOnly: false },
        ],
      },
      {
        id: key(9),
        name: 'Topic',
        source: 'assignment',
        required: false,
        maximum: 2,
        options: [
          {
            id: key(8),
            subjectId: translationConcept.id,
            description: 'Discuss how a passage changes between languages.',
            managerOnly: false,
          },
          { id: key(11), label: 'Group reading', managerOnly: false, restrictedWith: [comparingEditions] },
        ],
      },
      {
        id: key(12),
        name: 'Verified model',
        source: 'approval',
        required: false,
        maximum: 1,
        options: [{ id: verifiedModel, subjectId: id, managerOnly: true }],
      },
    ],
    subjects: [
      ...(active?.scenario === 'edition'
        ? [{ id: japaneseEdition.id, type: japaneseEdition.type, name: japaneseEdition.labels.en }]
        : []),
      { id, type, name },
      { id: translationConcept.id, type: translationConcept.type, name: translationConcept.name },
    ],
    thread: null,
    discussions: [],
    nextCursor: null,
  };
}

type Scenario =
  | 'current'
  | 'bugs'
  | 'edition'
  | 'lost'
  | 'conflict'
  | 'sparse'
  | 'none'
  | 'incomplete'
  | 'missing-starter'
  | 'manager-only'
  | 'delegate'
  | 'losing-delegation'
  | 'revoked'
  | 'manager-to-author'
  | 'after-refusal';
const missingStarter = key(88);
type Visit = {
  scenario: Scenario;
  changed: Map<string, string[]>;
  receipt?: string;
  bugs?: ReturnType<typeof prepareBugReports>;
};
let active: Visit | undefined;
export function prepareManagedDiscussions(scenario: Scenario) {
  const visit: Visit = { scenario, changed: new Map() };
  if (scenario === 'bugs' || scenario === 'edition')
    visit.bugs = prepareBugReports(scenario === 'edition' ? japaneseEdition.id : linkedModel.id);
  active = visit;
  return () => {
    visit.bugs?.release();
    if (active === visit) active = undefined;
  };
}
function allowed(request: Request) {
  const operation =
    request.method === 'GET' ? 'realm.discussion_classifications' : 'realm.discussion_classifications_set';
  return request.headers.has('authorization') && fakeAdmitted.includes(operation);
}

function discussions() {
  return active?.bugs ? [...active.bugs.discussions, ...newestRealmDiscussions] : newestRealmDiscussions;
}

function discussionPage(params: URLSearchParams, signedIn = false) {
  const page = managedDiscussionFixture(interfaceRealmId);
  if (active?.scenario === 'manager-only') {
    const status = page.fields.find((field) => field.id === key(5))!;
    page.fields = [{ ...status, options: status.options.filter((option) => option.managerOnly) }];
    page.subjects = [];
    page.canManage = false;
  }
  if (active?.scenario === 'manager-to-author') page.canManage = true;
  if (active?.scenario === 'after-refusal') page.canManage = false;
  if (params.has('fieldsOnly')) {
    if (params.get('fieldsOnly') !== 'yes' || params.size !== 1) return { status: 400, code: 'invalid_request' };
    page.supportsAnswerStatus = false;
    if (active?.scenario === 'none') return { status: 200, ...page, fields: [], subjects: [] };
    return { status: 200, ...page };
  }
  if (active?.scenario === 'none') {
    page.fields = [];
    page.subjects = [];
  }
  if (active?.scenario === 'incomplete') page.coverage = 'incomplete';
  const threadId = params.get('threadId');
  const fold = (text: string) => text.replace(/\s+/gu, ' ').trim().toLowerCase();
  const raw = params.get('query');
  const term = fold(raw ?? '');
  if (
    raw !== null &&
    (!term || raw.length > 256 || /\p{Cc}/u.test(raw) || threadId || params.getAll('query').length !== 1)
  )
    return { status: 400, code: 'invalid_request' };
  const filters = params.get('filters')?.split(',') ?? [];
  const subjectId = params.get('subjectId');
  const field = page.fields.find((row) => row.id === params.get('emptyFieldId'));
  const cursor = params.get('cursor');
  if (cursor && !['more_discussions', 'past_hidden_rows'].includes(cursor))
    return { status: 400, code: 'invalid_cursor' };
  for (const item of discussions()) {
    const index = interfaceRealmDiscussionThreads.findIndex((row) => row.id === item.id);
    const original = index < 0 ? [bugsSection] : (assigned[index] ?? []);
    const choices =
      active?.scenario === 'none'
        ? []
        : active?.scenario === 'manager-only'
          ? [featured]
          : (active?.changed.get(item.id) ?? original);
    const references: readonly string[] =
      index < 0
        ? item.firstPost.subjectIds
        : linkedModel.discussions.some((row) => row.id === item.id)
          ? [linkedModel.id, translationConcept.id]
          : [];
    const { id, boardId, title } = item;
    const row = { id, boardId, title, choices };
    if (threadId) {
      if (threadId === id)
        page.thread = {
          ...row,
          revision: active?.changed.has(id) ? 2 : 1,
          openingRevisionId: item.firstPost.revisionId,
          filingAs: page.canManage
            ? 'manager'
            : storyAccountId() === item.authorId
              ? 'author'
              : active?.scenario === 'delegate' || active?.scenario === 'losing-delegation'
                ? 'delegate'
                : null,
          approvable: references.includes(linkedModel.id) ? [verifiedModel] : [],
        };
      continue;
    }
    const question = item.question === true;
    if (params.has('questionsOnly') && !question) continue;
    const accepted = index === 0 ? interfaceRealmReplies[0] : undefined;
    const latest = realmDiscussionReplies(item.id, signedIn).at(-1);
    const replyStatus = accepted
      ? 'answered'
      : latest
        ? 'unaccepted'
        : active?.scenario === 'incomplete'
          ? 'unknown'
          : 'no-replies';
    if (params.has('replyStatus') && params.get('replyStatus') !== replyStatus) continue;
    if (params.has('answerStatus') && (params.get('answerStatus') === 'accepted') !== !!accepted) continue;
    if (subjectId && !references.includes(subjectId)) continue;
    if (field?.options.some((value) => choices.includes(value.id))) continue;
    const matches = (filter: string) =>
      choices.includes(filter) ||
      (filter === readingSection &&
        params.get('descendants') === 'yes' &&
        choices.some((id) => [comparingEditions, other].includes(id)));
    if (filters.length && !(params.get('match') === 'any' ? filters.some(matches) : filters.every(matches))) continue;
    if (
      term &&
      !fold(title ?? '').includes(term) &&
      !fold(documentTextWithoutSpoilers(item.firstPost.body)).includes(term)
    )
      continue;
    const missing = active?.scenario === 'missing-starter';
    page.discussions.push({
      ...row,
      authorId: missing ? missingStarter : item.firstPost.authorId,
      publishedAt: item.publishedAt,
      activity: { replyStatus, ...(latest ? { latestReply: { postId: latest.id, at: latest.createdAt } } : {}) },
      ...(accepted
        ? { hasAcceptedAnswer: true as const, acceptedAnswer: { postId: accepted.id, revisionId: accepted.revisionId } }
        : {}),
      ...('publishedByDelegate' in item && item.publishedByDelegate ? { publishedByDelegate: true } : {}),
      question,
    });
  }
  if (threadId && !page.thread) return { status: 404 };
  if (params.get('sort') === 'active')
    page.discussions.sort((a, b) =>
      (b.activity.latestReply?.at ?? b.publishedAt).localeCompare(a.activity.latestReply?.at ?? a.publishedAt),
    );
  if (params.get('sort') === 'oldest') page.discussions.reverse();
  if (!threadId) {
    if (active?.scenario === 'sparse' && !cursor) {
      page.discussions = [];
      page.nextCursor = 'past_hidden_rows';
    } else if (cursor === 'more_discussions') {
      page.discussions = page.discussions.slice(3);
    } else if (page.discussions.length > 3) {
      page.discussions = page.discussions.slice(0, 3);
      page.nextCursor = 'more_discussions';
    }
  }
  return { status: 200, ...page };
}

// Reuse the filtered list and the actual reading pages. A sparse window can still advance.
async function search(request: Request) {
  const { phrase, includeOpenings, cursor, selection } = (await request.json()) as ManagedDiscussionSearchInput;
  const term = normalizeReplyText(phrase).toLowerCase();
  if (!term) return { status: 400, code: 'invalid_request' };
  const [position, start = '0'] = cursor?.split('-') ?? [];
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(selection)) params.set(name, value);
  params.set('sort', selection.sort === 'oldest' ? 'oldest' : 'newest');
  if (position) params.set('cursor', position);
  const signedIn = request.headers.has('authorization');
  const page = discussionPage(params, signedIn);
  if (!('discussions' in page)) return page;
  const source = discussions();
  const candidates = page.discussions.flatMap(({ id, title }) => {
    const opening = source.find((item) => item.id === id)!.firstPost;
    return [opening, ...realmDiscussionReplies(id, signedIn)].map((post) => ({ post, title }));
  });
  let index = Number(start);
  if (!Number.isSafeInteger(index) || index < 0 || index > candidates.length)
    return { status: 400, code: 'invalid_cursor' };
  const matches: SelectionSearchPage['matches'] = [];
  const end = Math.min(candidates.length, index + 24);
  for (; index < end && matches.length < 12; index++) {
    const { post, title } = candidates[index]!;
    const opening = post.parentId === null;
    if (opening && !includeOpenings) continue;
    let excerpt = opening && title ? visibleTextExcerpt(title, term) : undefined;
    for (const run of documentTextOutsideSpoilers(post.body)) {
      if (excerpt) break;
      excerpt = visibleTextExcerpt(run, term);
    }
    if (excerpt)
      matches.push({
        threadId: post.threadId,
        title,
        postId: post.id,
        revisionId: post.revisionId,
        kind: opening ? 'opening' : 'reply',
        excerpt,
      });
  }
  const nextCursor = index < candidates.length ? `${position ?? ''}-${index}` : page.nextCursor;
  return { status: 200, matches, coverage: page.coverage, nextCursor };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: `/v1/realms/${interfaceRealmId}/publicDiscussionSearch`,
    story: ({ request }) => {
      if (isProtectedClub()) return { status: 404 };
      return fakeAdmitted.includes('realm_discussion_directory') ? search(request) : { status: 403 };
    },
  },
  {
    method: 'POST',
    path: `/v1/realms/${interfaceRealmId}/discussionSearch`,
    story: ({ request }) => {
      if (!request.headers.has('authorization') || !fakeAdmitted.includes('realm.discussion_search'))
        return { status: 403 };
      if (clubAccessDenied(request)) return { status: 404 };
      return search(request);
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (new URL(request.url).searchParams.get('ids') === missingStarter)
        return { status: 200, accounts: [], next: null };
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/discussionClassifications`,
    story: ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (params.has('fieldsOnly') && !active) return;
      if (clubAccessDenied(request)) return { status: 404 };
      if (!allowed(request)) return { status: 403 };
      return discussionPage(params, true);
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/publicDiscussionClassifications`,
    story: ({ request }) => {
      if (isProtectedClub()) return { status: 404 };
      if (!fakeAdmitted.includes('realm_discussion_directory')) return { status: 403 };
      const page = discussionPage(new URL(request.url).searchParams, request.headers.has('authorization'));
      if (!('fields' in page)) return page;
      const { realmId, coverage, supportsAnswerStatus, fields, subjects, discussions, nextCursor } = page;
      return {
        status: 200,
        realmId,
        coverage,
        supportsAnswerStatus,
        subjects,
        nextCursor,
        fields: fields.map(({ id, name, source, options }) => ({
          id,
          name,
          source,
          canFilterEmpty: true,
          options: options.map(({ managerOnly, restrictedWith, ...display }) => display),
        })),
        discussions: discussions.map(({ boardId, ...row }) => row),
      };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^/v1/realms/${interfaceRealmId}/publicDiscussionLabels/([^/]+)$`),
    story: ({ request, match }) => {
      if (isProtectedClub()) return { status: 404 };
      if (!fakeAdmitted.includes('realm_discussion_directory')) return { status: 403 };
      const threadId = match?.[1];
      if (!threadId) return;
      const page = discussionPage(new URLSearchParams({ threadId }));
      const openingRevisionId = new URL(request.url).searchParams.get('openingRevisionId');
      if (!('fields' in page) || !page.thread || page.thread.openingRevisionId !== openingRevisionId)
        return { status: 404 };
      const selected = new Set(page.thread.choices);
      return {
        status: 200,
        realmId: interfaceRealmId,
        threadId,
        openingRevisionId,
        labels: page.fields.flatMap((field) =>
          field.options
            .filter((item) => selected.has(item.id))
            .map((item) => ({
              choiceId: item.id,
              fieldName: field.name,
              source: field.source,
              name: item.label ?? page.subjects.find((value) => value.id === item.subjectId)!.name,
            })),
        ),
      };
    },
  },
  {
    method: 'PUT',
    path: new RegExp(`^/v1/realms/${interfaceRealmId}/discussionClassifications/([^/]+)$`),
    story: async ({ request, match }) => {
      const visit = active;
      if (!visit || !match?.[1]) return;
      if (clubAccessDenied(request)) return { status: 404 };
      if (!allowed(request)) return { status: 403 };
      const key = request.headers.get('idempotency-key');
      if (!key) return { status: 400 };
      const body = (await request.json()) as DiscussionAssignmentInput;
      const receipt = JSON.stringify([key, match[1], body]);
      if (visit.receipt === receipt) return { status: 200, revision: body.revision + 1 };
      if (visit.scenario === 'manager-to-author') {
        visit.scenario = 'after-refusal';
        return { status: 403 };
      }
      if (visit.scenario === 'losing-delegation') {
        visit.scenario = 'revoked';
        return { status: 403 };
      }
      if (visit.scenario === 'revoked' || (visit.scenario === 'delegate' && body.filingAs !== 'delegate'))
        return { status: 403 };
      if (visit.scenario === 'after-refusal' && (body.filingAs !== 'author' || body.choices.includes(featured)))
        return { status: 403 };
      if (visit.scenario === 'conflict') {
        visit.scenario = 'current';
        return { status: 409 };
      }
      visit.changed.set(match[1], body.choices);
      visit.receipt = receipt;
      if (visit.scenario === 'lost') {
        visit.scenario = 'current';
        return { status: 503 };
      }
      return { status: 200, revision: body.revision + 1 };
    },
  },
];
