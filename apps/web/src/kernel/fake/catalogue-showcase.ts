import type { SubjectRead } from '@rezics/client';
import {
  BOOK_REVIEW_QUESTION_ID,
  PAGE_GLOBAL_CONTEXT,
  profileDigest,
  resolveCatalogueSubjectView,
  type PageContinuation,
  type PresentationProfile,
  type View,
} from '@rezics/composition';
import platform from '@rezics/composition/profiles/platform.json';
import { collectionProfile, isCollectionMembership, type Release } from '@rezics/definitions/contract';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import type { SubjectPageData } from '../../features/pages/page-model';
import { GREGORIAN_CALENDAR } from '../../subject/time-presentation';
import type { FakeRoute } from '../fake-modules';
import recorded from '../recorded/definitions-release.json';
import { createShowcaseSubjectPlan } from './showcase-subject-plan';
import {
  communityThread,
  communityThreadPage,
  communityCurrentEntry,
  communityFeedRecording,
} from './subject-community';
import { openingPostLocation, workThreadReadPath, workThreadReadingPage } from './book-review-fixtures';
import { storyAccountId } from './identities';
import { prepareDiscussionControls } from './thread-reading-page';

const profile = platform as PresentationProfile;
const definitions = recorded.release as Release;
const digest = recorded.digest;
const plan = createShowcaseSubjectPlan(definitions, digest);
const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' as const } };
type Item = SubjectRead['subject'];
type Statement = Item['statements'][string][number];
type Snak = Statement['qualifiers'][number];

type CatalogueCover = NonNullable<SubjectRead['summary']>['cover'];
type Discussion = { title: string; body: string };
type CatalogueShowcase = {
  items: Item[];
  cover: (item: Item) => CatalogueCover;
  conversation?: (item: Item, kind: 'review' | 'discussion') => Discussion | undefined;
  id: (value: number) => string;
  active?: () => boolean;
  listing?: (subject: Item, query: URLSearchParams) => { limit: number } | { status: 400 | 404 | 503 } | undefined;
};

export function catalogueExamples(prefix: string, name: string, source: string) {
  const id = (n: number) => `${prefix}-0000-7000-8000-${String(n).padStart(12, '0')}`;
  let serial = 1000;
  function snak(property: string, content: unknown): Snak {
    return {
      property: { id: property, data_type: definitions.properties[property]!.datatype },
      value: { type: 'value', content },
    };
  }
  function fact(property: string, content: unknown, qualifiers: Snak[] = []): Statement {
    return {
      ...snak(property, content),
      id: id(serial++),
      rank: 'normal',
      qualifiers,
      references: [{ hash: prefix, parts: [snak('schema:url', source)] }],
      rezics: { release: digest, revision: 1 },
    };
  }
  function item(n: number, type: string, label: string, facts: Statement[] = [], description = ''): Item {
    const statements = Object.groupBy(facts, (row) => row.property.id) as Item['statements'];
    return {
      id: id(n),
      type,
      revision: 1,
      release: digest,
      context: PAGE_GLOBAL_CONTEXT,
      labels: { en: label },
      descriptions: description ? { en: description } : {},
      aliases: {},
      statements,
      relationCounts: Object.fromEntries(
        Object.entries(statements)
          .filter(([property]) => definitions.properties[property]!.relation)
          .map(([property, rows]) => [property, rows.length]),
      ),
      resolution: {},
      sourceRecords: facts.length ? [{ name, url: source, licence: { id: 'CC0-1.0' } }] : [],
    };
  }
  const date = (value: string, property = 'schema:datePublished') =>
    fact(property, {
      time: `+${value}T00:00:00Z`,
      precision: 11,
      timezone: 0,
      before: 0,
      after: 0,
      calendarmodel: GREGORIAN_CALENDAR,
    });

  const synopses = new Map<string, Record<string, unknown>>();
  function synopsis(n: number, text: string, property = 'schema:abstract', blockIds?: readonly string[]) {
    const documentId = id(n);
    const digest = 'b'.repeat(64);
    const statement = fact(property, { document: documentId, language: 'en', digest });
    const body = fromPlainText(text, 'text');
    synopses.set(statement.id, {
      id: documentId,
      candidateId: statement.id,
      language: 'en',
      digest,
      availability: 'available',
      origin: 'account',
      author: id(91),
      licence: 'CC0-1.0',
      revision: 1,
      body: !blockIds
        ? body
        : normalizeDocument({
            ...body,
            doc: {
              ...body.doc,
              content: body.doc.content!.map((block, index) => ({
                ...block,
                attrs: { ...block.attrs, id: blockIds[index] ?? block.attrs?.id },
              })),
            },
          }),
    });
    return statement;
  }
  return {
    id,
    snak,
    fact,
    item,
    date,
    synopsis,
    routes: (options: Omit<CatalogueShowcase, 'id'>) => catalogueRoutes({ ...options, id }, synopses),
  };
}

export function catalogueSummary(item: Item, cover: CatalogueCover): NonNullable<SubjectRead['summary']> {
  return {
    id: item.id,
    type: item.type,
    types: [item.type, ...definitions.types[item.type]!.bases],
    label: { language: 'en', value: item.labels.en! },
    creativeWork: definitions.types[item.type]!.bases.includes('schema:CreativeWork'),
    cover,
  };
}

/** A Zone detail read must resolve the same terms and reference labels as a direct Subject visit. */
export function catalogueSubjectRead(
  subject: Item,
  byId: ReadonlyMap<string, Item>,
  summary: (item: Item) => NonNullable<SubjectRead['summary']>,
): SubjectRead {
  const related: SubjectRead['related'] = {};
  for (const statements of Object.values(subject.statements))
    for (const statement of statements) {
      for (const part of [statement, ...statement.qualifiers]) {
        related[part.property.id] = { labels: definitions.properties[part.property.id]!.labels };
        const target =
          part.value.type === 'value' && typeof part.value.content === 'string' && byId.get(part.value.content);
        if (target) related[target.id] = { ...summary(target), labels: target.labels };
      }
    }
  return { subject, summary: summary(subject), account: null, related };
}

/** Use one graph for the composed page, its membership pages and native detail requests. */
function catalogueRoutes(
  { items, cover, conversation, id, active, listing }: CatalogueShowcase,
  synopses: Map<string, Record<string, unknown>>,
): FakeRoute[] {
  const byId = new Map(items.map((item) => [item.id, item]));

  const summary = (item: Item) => catalogueSummary(item, cover(item));
  const subjectRead = (subject: Item) => catalogueSubjectRead(subject, byId, summary);
  function pageRead(subject: Item) {
    const read = subjectRead(subject);

    const documents = Object.fromEntries(
      Object.values(subject.statements).flatMap((statements) =>
        statements.flatMap(({ id }) => {
          const document = synopses.get(id);
          return document ? [[id, { ...document, subjectId: subject.id }]] : [];
        }),
      ),
    );
    return Object.keys(documents).length ? { ...read, documents } : read;
  }
  const freshness = { consistency: 'eventual', caught_up: true, target_seconds: 10 };
  function relations(
    subject: Item,
    property: string,
    inverse: boolean,
    limit: number,
    cursor?: string,
    filter?: string,
    membership = false,
  ) {
    const matches = (inverse ? items : [subject]).flatMap((owner) =>
      (owner.statements[property] ?? []).flatMap((statement) => {
        if (statement.value.type !== 'value' || typeof statement.value.content !== 'string') return [];
        if (
          filter &&
          !statement.qualifiers.some(
            (part) => part.property.id === 'wdt:P518' && part.value.type === 'value' && part.value.content === filter,
          )
        )
          return [];
        const target = inverse ? owner : byId.get(statement.value.content);
        if (!target || (inverse && statement.value.content !== subject.id)) return [];
        const related = Object.fromEntries(
          statement.qualifiers.flatMap((part) => {
            const item =
              part.value.type === 'value' && typeof part.value.content === 'string' && byId.get(part.value.content);
            return item ? [[item.id, summary(item)]] : [];
          }),
        );
        const row = { summary: summary(target), related };
        return [
          inverse
            ? {
                ...row,
                subject: owner.id,
                statement: statement.id,
                property,
                label: owner.labels.en,
                type: owner.type,
                assertion: statement,
              }
            : { ...row, label: target.labels.en, type: target.type, target: target.id, external: null, statement },
        ];
      }),
    );
    const start = cursor ? Number(cursor.split(':').at(-1)) : 0;
    const page = {
      count: { value: matches.length, exact: true },
      next: start + limit < matches.length ? `catalogue:${start + limit}` : null,
      freshness,
    };
    const rows = matches.slice(start, start + limit);
    if (!membership) return { ...page, [inverse ? 'links' : 'relations']: rows };
    const profile = collectionProfile(definitions, subject.type);
    const direction = inverse ? 'inverse' : 'forward';
    return {
      ...page,
      collection: {
        id: subject.id,
        type: subject.type,
        revision: subject.revision,
        context: subject.context,
        release: subject.release,
        property,
        direction,
        capabilities: profile?.property === property && profile.direction === direction ? profile.capabilities : [],
      },
      members: rows.map((row) => {
        const statement = 'assertion' in row ? row.assertion! : row.statement;
        return {
          id: statement.id,
          holder: 'subject' in row ? row.subject : subject.id,
          target: { family: 'subject', id: row.summary.id },
          statement,
          summary: row.summary,
          related: row.related,
        };
      }),
    };
  }

  // Preview, community feed and the linked thread all read the same conversation.
  const conversations = items.flatMap((subject) =>
    (['discussion', 'review'] as const).flatMap((kind) => {
      const content = conversation?.(subject, kind);
      if (!content) return [];
      const base = communityThread(kind, false, { id: subject.id, label: subject.labels.en! });
      const review = kind === 'review';
      const threadId = id(review ? 300 : 301);
      const thread: ReturnType<typeof communityThread> = {
        ...base,
        id: threadId,
        viewerReaction: null,
        title: content.title,
        firstPost: {
          ...base.firstPost,
          voteCitation: review ? { questionId: BOOK_REVIEW_QUESTION_ID, units: 14, revision: 2 } : null,
          id: id(review ? 310 : 311),
          revisionId: id(review ? 320 : 321),
          threadId,
          body: fromPlainText(content.body, 'blocks'),
        },
      };
      return [{ subject, thread }];
    }),
  );
  const conversationRows = (item: Item) =>
    conversations.filter(({ subject }) => subject === item).map(({ thread }) => thread);

  function threads(subject: Item, kind: 'review' | 'discussion', place: string, member: boolean) {
    const target = { id: subject.id, label: subject.labels.en! };
    const rows = conversationRows(subject).filter((thread) => thread.kind === kind);
    const entry = communityCurrentEntry(kind, target, place, member ? 'allowed' : 'sign-in');
    return {
      ...communityThreadPage(kind, target, rows, null, place, entry),
      count: { value: rows.length, exact: true },
    };
  }
  function cataloguePage(
    subject: Item,
    member: boolean,
    view: View = 'overview',
    continuation?: PageContinuation,
    stream?: string,
  ): SubjectPageData {
    const { resolved, views } = resolveCatalogueSubjectView(profile, definitions, subject.type, view)!;
    const {
      document,
      plan: readsPlan,
      directions,
      streams,
      selected,
    } = plan(
      subject,
      view,
      resolved.document,
      {
        subject: subject.id,
        context,
        ...(continuation ? { continuation } : {}),
      },
      stream,
    );
    const reads: SubjectPageData['reads'] = {};
    for (const [key, read] of Object.entries(readsPlan.reads)) {
      if (selected && selected !== key && read.kind !== 'subject') {
        reads[key] = { status: 204, body: null };
        continue;
      }
      let body: unknown;
      switch (read.kind) {
        case 'subject':
          body = pageRead(subject);
          break;
        case 'links':
        case 'relations':
          body = relations(subject, read.property, read.kind === 'links', read.limit, read.cursor);
          break;
        case 'subjectThreads':
          body = threads(subject, read.threadKind, read.place, member);
          break;
        case 'collections':
          body = { collections: [], count: { value: 0, exact: true }, next: null };
          break;
        case 'reactions':
          body = { counts: [], watermark: null };
          break;
      }
      if (body !== undefined) reads[key] = { status: 200, body };
    }
    return {
      subject: subject.id,
      context,
      document,
      reads,
      views,
      streams,
      profile: profileDigest(profile),
      template: { scope: resolved.scope, key: resolved.key },
      catalogue: { state: 'released', digest, definitions, type: subject.type, directions },
      ...(continuation ? { continuation } : {}),
    };
  }

  return [
    // Cooking requests the same public method separately after the overview is gone.
    ...items.flatMap((subject) =>
      (subject.statements['schema:recipeInstructions'] ?? []).flatMap(({ id }): FakeRoute[] => {
        const document = synopses.get(id);
        if (!document) return [];
        return [
          {
            method: 'GET',
            path: `/v1/documents/${document.id}`,
            story: () => {
              if (active && !active()) return;
              return { status: 200, document: { ...document, subjectId: subject.id } };
            },
          },
        ];
      }),
    ),
    {
      method: 'GET',
      path: '/v1/subjects/previews',
      story: ({ request }) => {
        if (active && !active()) return;
        const query = new URL(request.url).searchParams;
        const original = query.get('ids');
        const subject = original && byId.get(original);
        if (!subject || query.has('artworkStatement')) return;
        return {
          status: 200,
          previews: [
            { original, summary: summary(subject), typeLabel: definitions.types[subject.type]?.labels.en, artwork: [] },
          ],
        };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/]+)\/(community|community-realms)$/,
      story: ({ request, match }) => {
        if (active && !active()) return;
        const subject = byId.get(match![1]!);
        if (!subject) return;
        if (match![2] === 'community-realms') return { status: 200, realms: [], next: null };
        return communityFeedRecording(
          request,
          { id: subject.id, label: subject.labels.en! },
          conversationRows(subject),
        );
      },
    },
    ...conversations.map(({ thread }): FakeRoute => ({
      method: 'GET',
      path: `/v1/threads/${thread.id}/reply-lock`,
      story: () => {
        if (active && !active()) return;
        return { status: 200, __responseBody: { version: null, reason: null, canManage: false } };
      },
    })),
    {
      method: 'GET',
      path: workThreadReadPath,
      story: ({ request, match }) => {
        if (active && !active()) return;
        const current = conversations.find(({ thread }) => thread.id === match?.[1]);
        if (!current) return;
        const { thread, subject } = current;
        if (match?.[3]) return openingPostLocation(thread, match[3]);
        if (match?.[2] === '/posts') return { status: 200, posts: [thread.firstPost], next: null };
        if (!match?.[2]) return { status: 200, thread };
        const page = workThreadReadingPage(thread, {
          id: subject.id,
          type: subject.type,
          label: { language: 'en', value: subject.labels.en! },
        });
        prepareDiscussionControls(page, request.headers.has('authorization') ? storyAccountId() : undefined);
        return { status: 200, __responseBody: page };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/]+)\/threads$/,
      story: ({ request, match }) => {
        if (active && !active()) return;
        const subject = byId.get(match![1]!);
        if (!subject) return;
        const query = new URL(request.url).searchParams;
        const kind = query.get('kind');
        if (kind === 'review' || kind === 'discussion')
          return {
            status: 200,
            ...threads(subject, kind, query.get('place') ?? PAGE_GLOBAL_CONTEXT, request.headers.has('authorization')),
          };
      },
    },
    {
      method: 'POST',
      path: '/v1/pages:read',
      story: async ({ request }) => {
        if (active && !active()) return;
        const { target, continuation, stream } = (await request.json()) as {
          target?: { subject?: string; view?: View };
          continuation?: PageContinuation;
          stream?: string;
        };
        const subject = target?.subject && byId.get(target.subject);
        if (subject)
          return {
            status: 200,
            ...cataloguePage(subject, request.headers.has('authorization'), target?.view, continuation, stream),
          };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/]+)\/knowledgeDocuments$/,
      story: ({ request, match }) => {
        if ((active && !active()) || !byId.has(match![1]!)) return;
        const query = new URL(request.url).searchParams;
        if (query.size !== 1 || query.get('limit') !== '20') return;
        return {
          status: 200,
          state: 'ready',
          documents: [],
          next: null,
          headers: { 'cache-control': 'private, no-store' },
        };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/]+)$/,
      story: ({ match }) => {
        if (active && !active()) return;
        const subject = byId.get(match![1]!);
        if (subject) return { status: 200, ...subjectRead(subject) };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/]+)\/(links|relations|members)$/,
      story: ({ request, match }) => {
        if (active && !active()) return;
        const subject = byId.get(match![1]!);
        if (!subject) return;
        const query = new URL(request.url).searchParams;
        const page = listing?.(subject, query);
        if (page && 'status' in page) return page;
        const requested = Number(query.get('limit') ?? 20);
        const membership = match![2] === 'members';
        const profile = membership ? collectionProfile(definitions, subject.type) : undefined;
        const property = query.get('property') ?? profile?.property;
        const direction = membership
          ? (query.get('direction') ?? profile?.direction)
          : match![2] === 'links'
            ? 'inverse'
            : 'forward';
        if (
          !property ||
          !direction ||
          (direction !== 'forward' && direction !== 'inverse') ||
          (membership && !isCollectionMembership(definitions, subject.type, property, direction))
        )
          return { status: 400 };
        return {
          status: 200,
          ...relations(
            subject,
            property,
            direction === 'inverse',
            page ? Math.min(page.limit, requested) : requested,
            query.get('cursor') ?? undefined,
            query.get('filter') ?? undefined,
            membership,
          ),
        };
      },
    },
  ];
}
