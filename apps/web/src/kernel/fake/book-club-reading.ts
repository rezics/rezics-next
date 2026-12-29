import type { SubjectRead } from '@rezics/client';
import {
  definedViews,
  PAGE_GLOBAL_CONTEXT,
  pickText,
  profileDigest,
  resolveView,
  type PresentationProfile,
  type SelectedContext,
  type View,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import { fromPlainText, serializeDocument } from '@rezics/document';
import type { NativeRealmPublicationPage } from '../../community/realm-home-native';
import type { SubjectPageData } from '../../features/pages/page-model';
import type { FakeRoute } from '../fake-modules';
import { getLocale } from '../../paraglide/runtime.js';
import { classicBookDefinitions, classicBooks, classicSummary } from '../fixtures/classic-books';
import { interfaceRealmDiscussionThreads, interfaceRealmHome } from './realm-home-interface';
import { storyAccountId } from './identities';
import { authoredReadingPage } from './thread-reading-page';
import { fakeSelectedSynopsis } from './subject-candidates';
import { createShowcaseSubjectPlan } from './showcase-subject-plan';
import {
  communityAuthor,
  communityCurrentEntry,
  communityFeedRecording,
  communityThreadPage,
} from './subject-community';

// Fictional readings. Only the Kernel boundary is controlled. The router, shelf, Subject,
// source admission, document reader and return links are the installed Web implementations.
const id = (n: number) => `01a2b408-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const clubBook = id(1);
export const otherBook = id(2);
export const east = { id: id(11), context: id(21), address: 'tide-east', title: 'Night Readers' };
export const west = { id: id(12), context: id(22), address: 'tide-west', title: 'Night Readers' };
export const social = { id: id(13), context: null, address: 'tide-talk', title: 'Harbour Café' };
export const secondWindow = 'east.books.2';
export const memberWindow = 'east.reader.2';
const clubs = [east, west, social];
type Club = (typeof clubs)[number];
const { release, digest } = classicBookDefinitions;
const profile = profileJson as PresentationProfile;
const planBook = createShowcaseSubjectPlan(release, digest);
const labels = { en: 'The Return Tide', 'zh-Hans': '回潮' };
const novel = { en: 'Lin Yu · a novel about a lighthouse', 'zh-Hans': '林屿著 · 灯塔题材长篇小说' };
const poems = { en: 'Xu Tao · collected poems', 'zh-Hans': '许涛著 · 诗集' };
const titles = [
  ['The Paper Bridge', '纸桥'],
  ['Moon Almanac', '月历'],
  ['The Quiet Shore', '静岸'],
  ['Driftwood', '浮木'],
  ['An Empty Pier', '空码头'],
  ['Three Ferries', '三班渡轮'],
  ['The Last Train', '末班车'],
  ['Marsh Birds', '水鸟'],
  ['The Glass House', '玻璃屋'],
  ['Harbour Lights', '港灯'],
  ['River Stones', '河石'],
  ['Fog Signals', '雾笛'],
];
export const clubMember = id(900);
export const missingClubId = id(14);
export type ClubScenario =
  | 'reading'
  | 'reverted'
  | 'withdrawn'
  | 'denied'
  | 'offline'
  | 'opening-failure'
  | 'hidden'
  | 'empty'
  | 'reader'
  | 'member-bookmark'
  | 'missing-bookmark';
let visit: { scenario: ClubScenario; changed: boolean; interrupted: boolean } | undefined;

export function prepareClubVisit(scenario: ClubScenario) {
  const current = { scenario, changed: false, interrupted: false };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

/** Advance on navigation, never on an arbitrary number of speculative or duplicate reads. */
export function openClubSources() {
  if (visit) visit.changed = true;
}

/** Only a later change in the fixture's current readership can make the same bookmark readable. */
export function admitClubReader() {
  if (visit?.scenario !== 'missing-bookmark') throw new Error('Expected a hidden club bookmark.');
  visit.scenario = 'member-bookmark';
}

const localize = (terms: Record<string, string>, locale: string) => {
  const { text, lang } = pickText(terms, locale, 'en');
  return { value: text, language: lang ?? locale };
};
function bookSummary(subject: string, locale: string) {
  const index = Number(subject.slice(-3)) - 100;
  const title = titles[index];
  return {
    id: subject,
    type: 'schema:Book',
    types: ['schema:Book', ...release.types['schema:Book']!.bases],
    creativeWork: true,
    label: localize(title ? { en: title[0]!, 'zh-Hans': title[1]! } : labels, locale),
    ...(title ? {} : { description: localize(subject === clubBook ? novel : poems, locale) }),
    cover: null,
  };
}

function shelf(club: Club, locale: string, later: boolean, signedIn: boolean): NativeRealmPublicationPage {
  const items =
    club === social
      ? []
      : club === east && !later
        ? titles.map((_, index) => bookSummary(id(100 + index), locale))
        : [
            classicSummary(classicBooks[0]!.id, locale),
            bookSummary(otherBook, locale),
            bookSummary(clubBook, locale),
            ...classicBooks.slice(1).map((book) => classicSummary(book.id, locale)),
          ];
  return {
    items: items
      .map((summary, index) => ({
        summary,
        publication: {
          realmId: club.id,
          subjectId: summary.id,
          publicationId: id((club === east ? (later ? 300 : 200) : 400) + index),
          verdict: 'adopt' as const,
          subjectRevisionId: null,
          publishedAt: '2026-11-01T18:00:00.000Z',
        },
      }))
      .filter(
        ({ summary }) =>
          !(visit?.scenario === 'withdrawn' && visit.changed && club === east && summary.id === clubBook),
      ),
    next: club === east && !later ? (signedIn ? memberWindow : secondWindow) : null,
  };
}

const translation = interfaceRealmDiscussionThreads[0]!;
const conversation = {
  ...translation,
  id: id(501),
  placeId: social.id,
  boardId: id(500),
  firstPost: { ...translation.firstPost, id: id(502), threadId: id(501), boardId: id(500), revisionId: id(503) },
};

function bookmarkVisit() {
  return visit?.scenario === 'member-bookmark' || visit?.scenario === 'missing-bookmark';
}

function clubVisibility(realmId: string | undefined) {
  return bookmarkVisit() && realmId === east.id ? 'protected' : 'public';
}

function clubDescription(club: Club, locale: string) {
  return localize(
    club === east
      ? { en: 'East pier · close readings of fiction', 'zh-Hans': '东码头 · 一起细读小说' }
      : club === west
        ? { en: 'West pier · reading across languages', 'zh-Hans': '西码头 · 对照不同语言阅读' }
        : { en: 'Talk about books over coffee.', 'zh-Hans': '喝杯咖啡，聊聊最近在读的书。' },
    locale,
  ).value;
}

function home(club: Club, locale: string, signedIn: boolean) {
  const data = structuredClone(interfaceRealmHome(signedIn, [locale]));
  const description = clubDescription(club, locale);
  Object.assign(data.realm, {
    realmId: club.id,
    visibility: clubVisibility(club.id),
    title: club.title,
    summary: description,
    address: club.address,
    contextId: club.context,
    presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
  });
  Object.assign(data.presentation, {
    realmId: club.id,
    name: club.title,
    description,
    contextId: club.context,
    avatar: { state: 'none', value: null },
    banner: { state: 'none', value: null },
  });
  if (bookmarkVisit() && club !== east && data.actions.state === 'current' && 'membership' in data.viewer) {
    data.viewer.membership = { state: 'none', since: null, reservationId: null, transactionId: null };
    data.actions.leave = { state: 'prohibited', reason: 'not_authorized' };
  }
  if (data.actions.state === 'current') {
    const path = `/v1/realms/${club.id}`;
    if (data.actions.enter.state === 'available') data.actions.enter.path = path;
    if (data.actions.leave.state === 'available') data.actions.leave.path = path + '/membership';
  }
  data.publications = shelf(club, locale, false, signedIn);
  const card = data.discussions.state === 'current' && data.discussions.threads.at(-1);
  data.discussions = { state: 'current', complete: true, pinRevision: '0', threads: [] };
  if (club === social && card) {
    card.thread = conversation;
    card.target = { kind: 'thread', id: conversation.id, boardId: conversation.boardId };
    card.interaction.target = { kind: 'thread', id: conversation.id };
    data.discussions.threads.push(card);
  }
  return data;
}

const synopsis = {
  east: {
    'zh-Hans': '守灯人每晚点亮的第二盏灯，是给失踪姐姐的回信。',
    en: 'The second lamp the keeper lights each night is her reply to her missing sister.',
  },
  global: {
    'zh-Hans': '一名年轻的守灯人重返故乡，在潮汐表中发现姐姐留下的暗号。',
    en: 'A young lighthouse keeper comes home and finds a code her sister left in the tide tables.',
  },
};
const citations = {
  east: { 'zh-Hans': '林屿《回潮》读书会批注本', en: 'The Return Tide · Lin Yu, annotated reading copy' },
  global: { 'zh-Hans': '林屿《回潮》初版', en: 'The Return Tide · Lin Yu, first edition' },
};
const locations = {
  east: { 'zh-Hans': '第七章《两盏灯》，第 84 页', en: 'Chapter 7, “Two Lamps”, p. 84' },
  global: { 'zh-Hans': '第一章《潮汐表》，第 9 页', en: 'Chapter 1, “Tide Tables”, p. 9' },
};

async function bookRead(subjectId: string, locale: string, context: string = PAGE_GLOBAL_CONTEXT) {
  const summary = bookSummary(subjectId, locale);
  const subject: SubjectRead['subject'] = {
    id: subjectId,
    type: summary.type,
    labels:
      subjectId === clubBook || subjectId === otherBook ? labels : { [summary.label.language]: summary.label.value },
    descriptions: subjectId === clubBook ? novel : subjectId === otherBook ? poems : {},
    aliases: {},
    revision: 1,
    release: digest,
    context,
    resolution: {},
    statements: {},
    relationCounts: {},
    sourceRecords: [],
  };
  const related: SubjectRead['related'] = {};
  const read = { subject, summary, related, account: null };
  if (subjectId !== clubBook) return read;
  const local = context === east.context && !(visit?.scenario === 'reverted' && visit.changed);
  if (local && visit?.scenario === 'empty') return read;
  if (local && visit?.scenario === 'hidden') {
    subject.resolution['schema:abstract'] = 'suppressed';
    return read;
  }
  const choice = local ? 'east' : 'global';
  const { language, value } = localize(synopsis[choice], locale);
  const candidateId = id((local ? 51 : 61) + Number(language === 'en'));
  // The same fictional edition must have the same document digest on a second read.
  let block = (local ? 600 : 700) + (language === 'en' ? 20 : 0);
  const body = fromPlainText(value, 'blocks', () => id(++block));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serializeDocument(body)));
  const document = {
    id: id((local ? 71 : 81) + Number(language === 'en')),
    candidateId,
    subjectId,
    language,
    body,
    revision: 1,
    origin: 'account',
    author: communityAuthor.id,
    availability: 'available',
    licence: 'CC0-1.0',
    digest: Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  };
  const property = (name: string) => {
    const definition = release.properties[name]!;
    related[name] = { labels: definition.labels };
    return { id: name, data_type: definition.datatype };
  };
  subject.statements['schema:abstract'] = [
    {
      id: candidateId,
      rank: 'normal',
      property: property('schema:abstract'),
      value: { type: 'value', content: { language, document: document.id, digest: document.digest } },
      qualifiers: [],
      rezics: { release: digest, revision: 1 },
      references: [
        {
          hash: candidateId,
          parts: [
            {
              property: property('schema:name'),
              value: {
                type: 'value',
                content: {
                  text: localize(citations[choice], locale).value,
                  language,
                },
              },
            },
            {
              property: property('rezics:chapterLocator'),
              value: { type: 'value', content: localize(locations[choice], locale).value },
            },
          ],
        },
      ],
    },
  ];
  if (context !== PAGE_GLOBAL_CONTEXT) subject.statementSelections = { [candidateId]: local ? 'replace' : 'inherit' };
  return { ...read, documents: { [candidateId]: document } };
}

const ownBook = (value: string | undefined): value is string =>
  value === clubBook || value === otherBook || titles.some((_, i) => value === id(100 + i));
const missing = { status: 404, code: 'not_found' };
function obscured(club: Club | undefined, request: Request) {
  if (club !== east) return false;
  if (bookmarkVisit())
    return (
      visit?.scenario === 'missing-bookmark' || !request.headers.has('authorization') || storyAccountId() !== clubMember
    );
  if (visit?.scenario === 'reader') return !request.headers.has('authorization');
  return visit?.scenario === 'denied' && visit.changed;
}
const language = (request: Request) => request.headers.get('accept-language')?.split(',')[0] ?? getLocale();
const pageRead: FakeRoute['story'] = async ({ request }) => {
  if (!visit) return;
  const { target, languages } = (await request.json()) as {
    target?: { subject?: string; view?: View; realm?: string };
    languages?: string[];
  };
  if (!target || !ownBook(target.subject)) return;
  const club = clubs.find(({ id }) => id === target.realm);
  if (target.realm && !club?.context) return missing;
  const changed = club === east && visit.changed;
  if (obscured(club, request)) return missing;
  if (
    !visit.interrupted &&
    ((changed && visit.scenario === 'offline') ||
      (club === east && visit.scenario === 'opening-failure' && (target.view ?? 'overview') === 'overview'))
  ) {
    visit.interrupted = true;
    return { status: 503, code: 'dependency_unavailable' };
  }
  const context: SelectedContext | undefined = !club
    ? undefined
    : changed && visit.scenario === 'withdrawn'
      ? { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } }
      : { id: club.context!, population: { kind: 'realm', id: club.id, title: club.title, address: club.address } };
  const locale = languages?.[0] ?? language(request);
  const read = await bookRead(target.subject, locale, context?.id);
  const view = target.view ?? 'overview';
  const template = { type: 'schema:Book', bases: release.types['schema:Book']!.bases };
  const resolved = resolveView(profile, template, view);
  if (!resolved) return missing;
  const { document, plan, directions, streams } = planBook(read.subject, view, resolved.document, {
    subject: target.subject,
    ...(context ? { context } : {}),
    literaryReviewPreview: view === 'overview',
  });
  const reads: SubjectPageData['reads'] = {};
  for (const [key, descriptor] of Object.entries(plan.reads)) {
    const body =
      descriptor.kind === 'subject'
        ? read
        : descriptor.kind === 'relatedWorks'
          ? { items: [], next: null }
          : descriptor.kind === 'collections'
            ? { collections: [], count: { value: 0, exact: true }, next: null }
            : descriptor.kind === 'subjectThreads'
              ? communityThreadPage(
                  descriptor.threadKind,
                  { id: target.subject, label: read.summary.label.value },
                  [],
                  null,
                  descriptor.place,
                  communityCurrentEntry(
                    descriptor.threadKind,
                    { id: target.subject, label: read.summary.label.value },
                    descriptor.place,
                    'sign-in',
                  ),
                  club?.title,
                  clubVisibility(descriptor.place),
                )
              : { links: [], next: null };
    reads[key] = { status: 200, body };
  }
  return {
    status: 200,
    subject: target.subject,
    ...(context ? { context } : {}),
    profile: profileDigest(profile),
    template: { scope: resolved.scope, key: resolved.key },
    document,
    streams,
    views: definedViews(profile, template),
    catalogue: { state: 'released', type: template.type, digest, definitions: release, directions },
    reads,
  };
};

export const routes: FakeRoute[] = [
  { method: 'POST', path: '/v1/pages:read', story: pageRead },
  {
    method: 'GET',
    path: '/v1/realms/' + missingClubId,
    story: () => (bookmarkVisit() ? missing : undefined),
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!bookmarkVisit() || !request.headers.has('authorization') || storyAccountId() !== clubMember) return;
      const { resources } = (await request.json()) as { resources: { id: string; type: string }[] };
      const target = resources[0];
      if (resources.length !== 1 || target?.type !== 'community.realm') return;
      const club = clubs.find(({ id }) => id === target.id);
      if (!club || obscured(club, request)) return;
      const viewerActions = club === east ? [] : [{ action: 'realm:join', operations: ['realm.join'] }];
      return { status: 200, resources: [{ ...target, viewerActions }] };
    },
  },
  {
    method: 'GET',
    path: '/v1/realms/discovery',
    story: ({ request }) => {
      if (!bookmarkVisit()) return;
      return {
        status: 200,
        realms: [social, west].map((club) => ({
          realmId: club.id,
          address: club.address,
          name: club.title,
          description: clubDescription(club, language(request)),
          visibility: 'public',
          joinPolicy: 'open',
          avatar: null,
        })),
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/threads/${conversation.id}/reading-page`,
    story: () => {
      if (!visit) return;
      const page = authoredReadingPage(
        conversation,
        [],
        [{ id: conversation.authorId, handle: null, avatar: null, displayName: 'Nina Laurent' }],
      );
      page.conversationActivity = {
        state: 'current',
        cohort: 'public',
        count: { kind: 'exact', value: 0 },
        lastActivityAt: null,
      };
      return { status: 200, __responseBody: page };
    },
  },
  {
    method: 'GET',
    path: `/v1/threads/${conversation.id}/reply-lock`,
    story: () => visit && { status: 200, __responseBody: { version: null, reason: null, canManage: false } },
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([^/]+)(?:\/(community-realms|community|threads|relations|links))?$/,
    story: async ({ request, match }) => {
      const book = match?.[1];
      if (!visit || !ownBook(book)) return;
      const subject = { id: book, label: localize(labels, language(request)).value };
      if (match?.[2] === 'community-realms')
        return {
          status: 200,
          realms: [east, west]
            .filter(
              (club) =>
                !obscured(club, request) && !(club === east && visit?.changed && visit.scenario === 'withdrawn'),
            )
            .map(({ id, title, address }) => ({
              id,
              title,
              address,
              visibility: clubVisibility(id),
              official: false,
              includeInFeed: false,
            })),
          next: null,
        };
      if (match?.[2] === 'community') return communityFeedRecording(request, subject, []);
      if (match?.[2] === 'threads') {
        const query = new URL(request.url).searchParams;
        const place = query.get('place') ?? undefined;
        return {
          status: 200,
          ...communityThreadPage(
            query.get('kind') === 'review' ? 'review' : 'discussion',
            subject,
            [],
            null,
            place,
            communityCurrentEntry(query.get('kind') === 'review' ? 'review' : 'discussion', subject, place, 'sign-in'),
            clubs.find((club) => club.id === place)?.title,
            clubVisibility(place),
          ),
        };
      }
      if (match?.[2]) return { status: 200, links: [], next: null };
      const query = new URL(request.url).searchParams;
      const read = await bookRead(book, query.get('language') ?? language(request));
      const selected = query.get('selectedSynopsis');
      return {
        status: 200,
        ...read,
        ...(selected && { selectedSynopsis: fakeSelectedSynopsis(read.subject, selected) }),
      };
    },
  },
  ...clubs.flatMap((club): FakeRoute[] => [
    {
      method: 'GET',
      path: '/v1/realmAddresses/' + club.address,
      story: ({ request }) => visit && (obscured(club, request) ? missing : { status: 200, realmId: club.id }),
    },
    {
      method: 'GET',
      path: new RegExp('^/v1/realms/' + club.id + '(?:/(home|presentation|publicationShelf))?$'),
      story: ({ request, match }) => {
        if (!visit) return;
        if (obscured(club, request)) return missing;
        const signedIn = request.headers.has('authorization');
        const query = new URL(request.url).searchParams;
        const locale = query.get('languages')?.split(',')[0] ?? language(request);
        if (match?.[1] === 'publicationShelf') {
          const cursor = query.get('cursor');
          if (cursor && (club !== east || cursor !== (signedIn ? memberWindow : secondWindow)))
            return { status: 400, code: 'invalid_cursor' };
          const category = query.get('category');
          const page = shelf(club, locale, !!cursor, signedIn);
          if (category && category !== 'works') page.items = [];
          return {
            status: 200,
            ...page,
            ...(category && { category: { id: id(club === east ? 91 : 92), key: category } }),
          };
        }
        const data = home(club, locale, signedIn);
        if (match?.[1] === 'home') return { status: 200, ...data };
        if (match?.[1] === 'presentation')
          return {
            status: 200,
            community: { ...data.presentation, join: { membership: 'unknown', action: 'sign-in' } },
          };
        return { status: 200, realm: data.realm };
      },
    },
  ]),
];
