import profile from '../recorded/agent-page-reader.json';
import { exampleSearchLink } from './search-link';
import { reviewBooks, reviewCover } from '../fixtures/collection-showcase';
import { discoveryKey, parseCatalogueSearchPage, type DiscoveryPage } from '../../search/discovery';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';
import { chosenLabels, isRecord } from './languages';

const mira = profile.reads.r1.body.accounts[0]!;
const sameId = mira.id;
const handlelessId = '00000000-0000-4000-8000-000000000812';
const bookId = '00000000-0000-4000-8000-000000000813';

/** Explicit UI fixtures for the adopted wire, not recordings or evidence of native readiness. */
export const discoveryExample: DiscoveryPage = {
  hits: [
    {
      key: { owner: 'semantic', kind: 'schema:Person', route: 0, id: sameId },
      matchEvidence: { state: 'unavailable' },
      summary: {
        kind: 'subject',
        value: {
          id: sameId,
          type: 'schema:Person',
          types: ['schema:Person'],
          label: { value: 'Mira', language: 'en' },
          creativeWork: false,
          cover: null,
        },
      },
    },
    {
      key: { owner: 'accounts', kind: 'account', route: 0, id: sameId },
      matchEvidence: { state: 'unsupported' },
      summary: {
        kind: 'account',
        value: {
          id: sameId,
          accountKind: 'actor',
          handle: mira.handle,
          displayName: mira.displayName,
          automated: false,
          operatorId: null,
          avatar: mira.avatar,
          context: {
            biography: {
              state: 'available',
              text: mira.bio,
              truncated: false,
            },
            followTarget: { state: 'unavailable' },
          },
          verifiedAgent: { id: sameId, label: 'Mira', type: 'schema:Person' },
        },
      },
    },
    {
      key: { owner: 'accounts', kind: 'account', route: 0, id: handlelessId },
      matchEvidence: { state: 'unsupported' },
      summary: {
        kind: 'account',
        value: {
          id: handlelessId,
          accountKind: 'organization',
          handle: null,
          displayName: 'Mira Reading Room',
          automated: false,
          operatorId: null,
          avatar: null,
          context: {
            biography: {
              state: 'available',
              text: 'A volunteer library hosting a monthly reading group at the harbour.',
              truncated: false,
            },
            followTarget: { state: 'unavailable' },
          },
          verifiedAgent: null,
        },
      },
    },
    {
      key: { owner: 'semantic', kind: 'schema:Book', route: 0, id: bookId },
      matchEvidence: { state: 'unavailable' },
      summary: {
        kind: 'subject',
        value: {
          id: bookId,
          type: 'schema:Book',
          types: ['schema:Book', 'schema:CreativeWork'],
          label: { value: 'Mira’s Atlas', language: 'en' },
          creativeWork: true,
          cover: reviewCover(reviewBooks[0]!),
        },
      },
    },
  ],
  kinds: {
    values: [
      { id: 'schema:Person', labels: { en: 'Person', 'zh-Hans': '人物', 'zh-Hant': '人物' }, icon: 'person' },
      { id: 'account', labels: { en: 'Account', 'zh-Hans': '帐号', 'zh-Hant': '帳號' }, icon: 'account' },
      {
        id: 'schema:Book',
        labels: {
          en: 'Book',
          'zh-Hans': '图书',
          'zh-Hant': '圖書',
          de: 'Buch',
          es: 'Libro',
          fr: 'Livre',
          ja: '書籍',
          ko: '책',
        },
        icon: 'book',
      },
    ],
    next: null,
  },
  next: null,
  as_of: '2026-10-31T00:00:00Z',
};

/** Only the two Book stories use this illustrative wire. Never promote an arbitrary Subject response. */
export function bookSearchDiscoveryExample(recording: unknown, languages: readonly string[]): DiscoveryPage {
  const recorded = parseCatalogueSearchPage(recording);
  if (!recorded) throw new Error('The Search recording is invalid.');
  return {
    hits: recorded.subjects.map(({ id, type, summary, labels, descriptions, facts, matchEvidence }) => {
      // The general recording has null summaries. Match the canonical story cast by identity, never title.
      const book = storySubjects.find((subject) => subject.id === id && subject.type === type);
      const original = summary ? summary.label?.language : book?.originalLanguage;
      if (
        type !== 'schema:Book' ||
        !original ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
      )
        throw new Error('Search needs a recorded Book identity and original language.');
      const selected = chosenLabels(labels, languages, original);
      const language = Object.keys(selected)[0];
      if (!language) throw new Error('The recorded Book has no available label.');
      return {
        // Semantic stores the route in UUID bytes 10–11.
        key: { owner: 'semantic', kind: type, route: Number.parseInt(id.slice(24, 28), 16), id },
        summary: {
          kind: 'subject',
          value: {
            ...(summary ?? {
              id,
              type,
              types: [type, 'schema:CreativeWork', 'schema:Thing'],
              creativeWork: true,
              cover: null,
            }),
            label: { value: selected[language]!, language },
          },
        },
        matchEvidence: matchEvidence ?? { state: 'unavailable' as const },
        labels: selected,
        ...(descriptions ? { descriptions: chosenLabels(descriptions, languages, original) } : {}),
        ...(facts ? { facts } : {}),
      };
    }),
    kinds: {
      values: discoveryExample.kinds.values
        .filter(({ id }) => id === 'schema:Book')
        .map((kind) => ({ ...kind, labels: chosenLabels(kind.labels, languages) })),
      next: null,
    },
    next: recorded.next,
    as_of: recorded.as_of,
  };
}

export function currentLinkRefusal(): DiscoveryPage {
  const result = structuredClone(discoveryExample);
  result.hits = result.hits
    .filter((hit) => hit.summary.kind === 'account')
    .map<DiscoveryPage['hits'][number]>((hit) => {
      if (hit.summary.kind !== 'account' || hit.key.owner !== 'accounts') return hit;
      return {
        key: hit.key,
        matchEvidence: { state: 'unsupported' },
        summary: { ...hit.summary, value: { ...hit.summary.value, handle: null, verifiedAgent: null } },
      };
    });
  return result;
}

/** Presentation-only examples, explicitly separate from native readiness evidence. */
export function factualDiscoveryExample(): DiscoveryPage {
  const result = structuredClone(discoveryExample);
  result.hits.push({
    key: { owner: 'semantic', kind: 'catalogue:Atlas', route: 0, id: '00000000-0000-4000-8000-000000000814' },
    matchEvidence: { state: 'unavailable' },
    summary: {
      kind: 'subject',
      value: {
        id: '00000000-0000-4000-8000-000000000814',
        type: 'catalogue:Atlas',
        types: ['catalogue:Atlas'],
        label: { value: 'Mira Star Atlas', language: 'en' },
        creativeWork: true,
        cover: null,
      },
    },
    labels: { en: 'Mira Star Atlas' },
    aliases: { en: ['Maps of Mira'] },
    descriptions: { en: 'An atlas of nearby stars.' },
    facts: {
      'schema:author': [{ kind: 'item', id: sameId, labels: { en: 'Mira' } }],
      'schema:datePublished': [{ kind: 'time', year: 2026 }],
    },
    figure: {
      questionId: '00000000-0000-7000-8000-000000000001',
      populationId: '00000000-0000-8000-8000-000000000000',
      scale: { min: 0, max: 100, displayStep: 1 },
      count: 12,
      state: 'ready',
      mean: 8,
      score: 7.8,
    },
    listPresentation: { imageAspect: 'landscape', keyFacts: ['schema:author', 'schema:datePublished'] },
  });
  result.kinds.values[0]!.count = { kind: 'schema:Person', value: 1, exact: false };
  result.kinds.values[1]!.count = { kind: 'account', value: 2, exact: true };
  result.kinds.values.push({
    id: 'schema:Event',
    labels: { en: 'Event' },
    icon: 'calendar',
    count: { kind: 'schema:Event', value: 0, exact: true },
  });
  result.kinds.next = 'opaque-kind-page+/=';
  return result;
}

async function harbourResults(): Promise<DiscoveryPage> {
  const { traversalSubjects, traversalRelease } = await import('./edition-work');
  const { original, namesake, creator } = traversalSubjects;
  const pair = [original, namesake];
  return {
    hits: pair.map<DiscoveryPage['hits'][number]>(({ id, type, label }) => ({
      key: { owner: 'semantic', kind: type, route: Number.parseInt(id.slice(24, 28), 16), id },
      summary: {
        kind: 'subject',
        value: {
          id,
          type,
          types: [type, ...traversalRelease.types[type].bases],
          label: { value: label, language: 'en' },
          creativeWork: true,
          cover: null,
        },
      },
      ...(id === namesake.id
        ? {
            facts: {
              'schema:author': [{ kind: 'item', id: creator.id, labels: { en: creator.label } }],
              'schema:datePublished': [{ kind: 'time', year: 2018, month: 3, day: 6 }],
              'schema:exampleOfWork': [{ kind: 'item', id: original.id, labels: { en: original.label } }],
            },
          }
        : {}),
    })),
    kinds: {
      values: pair.map(({ type }) => ({ id: type, labels: traversalRelease.types[type].labels, icon: 'book' })),
      next: null,
    },
    next: null,
    as_of: discoveryExample.as_of,
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const body: unknown = await request
        .clone()
        .json()
        .catch(() => undefined);
      if (!isRecord(body) || body.representation !== 'discovery-v1') return;
      if (body.prepareShare) return exampleSearchLink(body);
      if (isRecord(body.kindPage) && body.kindPage.cursor === 'opaque-kind-page+/=')
        return {
          status: 200,
          kinds: { values: [{ id: 'catalogue:Atlas', labels: { en: 'Atlas' }, icon: 'map' }], next: null },
          as_of: discoveryExample.as_of,
        };
      if (body.text === 'Mira facts') return { status: 200, ...factualDiscoveryExample() };
      if (body.text === 'Mira continued') {
        const result = structuredClone(discoveryExample);
        result.hits = body.cursor ? result.hits.slice(1) : result.hits.slice(0, 1);
        result.next = body.cursor ? null : 'opaque-hits-page+/=';
        return { status: 200, ...result };
      }
      if (body.text === 'Mira restart' && body.cursor) return { status: 409, code: 'search_restart_required' };
      if (body.text === 'Mira restart') return { status: 200, ...structuredClone(discoveryExample) };
      if (body.text === 'Mira closed') return { status: 403, code: 'platform_closed' };
      const term = isRecord(body.text) && body.text.kind === 'term' ? body.text.value : body.text;
      if ((term === 'Mira' || term === 'Aizawa') && isRecord(body.filter) && Array.isArray(body.filter.and)) {
        const [clause] = body.filter.and;
        if (
          body.filter.and.length === 1 &&
          isRecord(clause) &&
          isRecord(clause.type) &&
          Array.isArray(clause.type.in) &&
          clause.type.in.length === 1 &&
          clause.type.in[0] === 'schema:Person'
        ) {
          const page = structuredClone(discoveryExample);
          page.hits = page.hits.filter((hit) => term === 'Mira' && hit.key.kind === 'schema:Person');
          page.kinds.values = page.kinds.values.filter((kind) => kind.id === 'schema:Person');
          return { status: 200, ...page };
        }
      }
      if (term === 'Mira' || term === 'lighthouse') {
        const page = term === 'Mira' ? structuredClone(discoveryExample) : await harbourResults();
        const clauses = isRecord(body.filter) ? body.filter.and : undefined;
        const leaf =
          Array.isArray(clauses) && typeof body.kindCountLeaf === 'number' ? clauses[body.kindCountLeaf] : undefined;
        const kinds = isRecord(leaf) && isRecord(leaf.kind) ? leaf.kind.in : undefined;
        if (Array.isArray(kinds)) page.hits = page.hits.filter((hit) => kinds.includes(hit.key.kind));
        if (term === 'lighthouse' && request.headers.has('authorization')) {
          const { traversalBookEntry } = await import('./edition-work');
          page.viewerFacts = {
            state: 'current',
            question: null,
            rows: page.hits.map((hit) => {
              const entry = traversalBookEntry(hit.key.id);
              return {
                rowKey: discoveryKey(hit),
                subjectId: hit.key.id,
                resolvedSubjectId: hit.key.id,
                entry: entry
                  ? {
                      state: 'present',
                      incarnationId: entry.incarnationId,
                      entryState: entry.state,
                      audience: entry.audience,
                      revision: entry.revision,
                    }
                  : { state: 'absent' },
                vote: { state: 'unavailable', reason: 'question' },
              };
            }),
          };
        }
        return { status: 200, ...page };
      }
      if (body.text === 'Mira empty') return { status: 200, ...structuredClone(discoveryExample), hits: [] };
      if (body.text === 'Mira unavailable') return { status: 503, code: 'unavailable' };
      if (body.text === 'Mira preparing') return { status: 503, code: 'index_not_ready' };
      if (body.text === 'Mira current') return { status: 200, ...currentLinkRefusal() };
    },
  },
];
