import type { DiscussionAssignmentInput, DiscussionClassificationsPage } from '@rezics/client';
import { documentTextWithoutSpoilers } from '@rezics/document';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { linkedModel, translationConcept } from './realm-discovery';
import {
  interfaceRealmReplies,
  lateComparisonReply,
  interfaceRealmDiscussionThreads,
  interfaceRealmId,
  newestRealmDiscussions,
} from './realm-home-interface';
import { realmSettingsOwnerId } from './realm-home-interface-settings';

const key = (n: number) => '01a1a800-0000-7000-8000-' + String(3000 + n).padStart(12, '0');
export const readingSection = key(2);
export const comparingEditions = key(3);
export const featured = key(6);
const other = key(4);
const assigned = [
  [comparingEditions],
  [other, featured],
  [other],
  [readingSection],
  [comparingEditions, featured, key(8), key(10)],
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
        options: [{ id: key(10), subjectId: id, managerOnly: true }],
      },
    ],
    subjects: [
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
  | 'lost'
  | 'conflict'
  | 'sparse'
  | 'none'
  | 'incomplete'
  | 'missing-starter'
  | 'manager-only'
  | 'manager-to-author'
  | 'after-refusal';
const missingStarter = key(88);
type Visit = { scenario: Scenario; changed: Map<string, string[]>; receipt?: string };
let active: Visit | undefined;
export function prepareManagedDiscussions(scenario: Scenario) {
  const visit: Visit = { scenario, changed: new Map() };
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}
function allowed(request: Request) {
  const operation =
    request.method === 'GET' ? 'realm.discussion_classifications' : 'realm.discussion_classifications_set';
  return request.headers.has('authorization') && fakeAdmitted.includes(operation);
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
  for (const item of newestRealmDiscussions) {
    const index = interfaceRealmDiscussionThreads.findIndex((row) => row.id === item.id);
    const choices =
      active?.scenario === 'none'
        ? []
        : active?.scenario === 'manager-only'
          ? [featured]
          : (active?.changed.get(item.id) ?? assigned[index] ?? []);
    const linked = linkedModel.discussions.some((row) => row.id === item.id);
    const { id, boardId, title } = item;
    const row = { id, boardId, title, choices };
    if (threadId) {
      if (threadId === id)
        page.thread = {
          ...row,
          revision: active?.changed.has(id) ? 2 : 1,
          openingRevisionId: item.firstPost.revisionId,
          canClassify: page.canManage || storyAccountId() === item.authorId,
          approvable: linked ? [key(10)] : [],
        };
      continue;
    }
    const question = item.question === true;
    if (params.has('questionsOnly') && !question) continue;
    const accepted = index === 0 ? interfaceRealmReplies[0] : undefined;
    const latest =
      index === 0
        ? interfaceRealmReplies.at(-1)
        : index === 4 && signedIn && storyAccountId() === realmSettingsOwnerId
          ? lateComparisonReply
          : undefined;
    const replyStatus = accepted
      ? 'answered'
      : latest
        ? 'unaccepted'
        : active?.scenario === 'incomplete'
          ? 'unknown'
          : 'no-replies';
    if (params.has('replyStatus') && params.get('replyStatus') !== replyStatus) continue;
    if (params.has('answerStatus') && (params.get('answerStatus') === 'accepted') !== !!accepted) continue;
    if (subjectId && (!linked || ![linkedModel.id, translationConcept.id].includes(subjectId))) continue;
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

export const routes: FakeRoute[] = [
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
      if (!allowed(request)) return { status: 403 };
      return discussionPage(params, true);
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/publicDiscussionClassifications`,
    story: ({ request }) => {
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
      if (visit.scenario === 'after-refusal' && (body.asManager || body.choices.includes(featured)))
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
