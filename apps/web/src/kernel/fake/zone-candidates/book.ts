import starter from '@rezics/definitions/presentation/book/zone.json';
import { bookCharacterRange } from '@rezics/filter';
import type { SubjectRead } from '@rezics/client';
import {
  PAGE_GLOBAL_CONTEXT,
  planReads,
  platformRegistry,
  selectListPage,
  type CompositionDocument,
  type ListSelection,
} from '@rezics/composition';
import release from '../../recorded/definitions-release.json';
import prince from '../../recorded/subject-page.json';
import princeRecord from '../../recorded/subject.json';
import { matchesBookFilter } from '../../../zones/visit';
import type { ZonePageResponse, ZonePageTarget, ZonePublic } from '../../../zones/appearance';

/** Synthetic gated development preview, deferred from official-site and public-release claims. */
export const BOOK_CANDIDATE_ZONE_IDS = {
  admitted: '0193c000-0002-7000-8000-000000000000',
  readyEmpty: '0193c000-0002-7000-8000-000000000001',
  sparse: '0193c000-0002-7000-8000-000000000002',
  platformClosed: '0193c000-0002-7000-8000-000000000003',
  semanticNotReady: '0193c000-0002-7000-8000-000000000004',
  private: '0193c000-0002-7000-8000-000000000005',
  missing: '0193c000-0002-7000-8000-000000000006',
  printings: '0193c000-0002-7000-8000-000000000007',
} as const;

export const BOOK_CANDIDATE_SUBJECT_IDS = {
  archive: '0193c100-0002-7000-8000-000000000001',
  orchard: '0193c100-0002-7000-8000-000000000002',
  winter: '0193c100-0002-7000-8000-000000000003',
  illustrated: '0193c200-0002-7000-8000-000000000003',
  paperback: '0193c200-0002-7000-8000-000000000016',
} as const;

export const BOOK_CANDIDATE_SAVED_SCOPES = starter.scope;
export const bookZoneName = 'Night Train Reading Room';

type BookCandidateState = keyof typeof BOOK_CANDIDATE_ZONE_IDS;

type BookCandidateSubject = {
  id: string;
  type: 'schema:Book' | 'bf:Instance';
  labels: { en: string };
  descriptions: { en: string };
  format?: string;
  aliases: Record<string, never>;
  statements: Record<string, never>;
};

type CandidateRead =
  | { kind: 'page'; response: ZonePageResponse }
  | {
      kind: 'error';
      status: 403 | 404 | 503;
      code: 'platform_closed' | 'not_found' | 'semantic_not_ready';
      message: string;
      retryAfter?: '1';
    }
  | { kind: 'decline' };

type ShelfEntry = [title: string, synopsis: string, format: string, editionNote?: string];

const shelf: ShelfEntry[] = [
  ['The Archive of Quiet Stars', 'A night archivist maps messages found between constellations.', 'Pocket edition'],
  ['Salt Beneath the Orchard', 'Each generation of a coastal family keeps a different map.', 'Second edition'],
  [
    'The Mapmaker’s Winter',
    'A cartographer redraws the roads after the first snow.',
    'Illustrated edition (2023)',
    'This printing includes twelve full-page watercolours and a revised route map.',
  ],
  ['A House in Transit', 'A carpenter travels north with the last house in a flooded village.', 'Large print'],
  ['Birds of the Inland Sea', 'A diary of the spring migration, kept from a ferry deck.', 'Field edition'],
  ['Collected Night Letters', 'Two sisters trade letters during a winter apart.', 'Bilingual edition'],
  ['Days on the Western Line', 'Twelve station portraits from the last years of the steam railway.', 'Revised edition'],
  ['Estuary', 'A boat builder returns to the river where she grew up.', 'Paperback'],
  ['Five Miles to Dawn', 'A long walk home after the last train leaves early.', 'Paperback'],
  ['Glass Signals', 'A lighthouse apprentice discovers a code in the morning fog.', 'Hardback'],
  ['Inside the Observatory', 'A guide to the instruments of a mountain observatory.', 'Illustrated edition'],
  ['June in the Alps', 'A journal of village life written by a visiting teacher.', 'First edition'],
  ['Lanterns for the Crossing', 'A travelling theatre company sets out for the islands.', 'Paperback'],
  [
    'Midnight in the Reading Car',
    'On the overnight express, a passenger finds a library book due in 1926.',
    'Anniversary edition',
  ],
  ['Winter Mail', 'The last postal boat of the year must cross before the sea freezes.', 'Hardback'],
];

function catalogue(edition: boolean): BookCandidateSubject[] {
  const rows: ShelfEntry[] = edition
    ? [...shelf, ['The Mapmaker’s Winter', 'The original text with a folding route map.', 'Paperback (2017)']]
    : shelf;
  return rows
    .map(([work, description, format, note], index) => ({
      id: `0193c${edition ? '2' : '1'}00-0002-7000-8000-${String(index + 1).padStart(12, '0')}`,
      type: edition ? ('bf:Instance' as const) : ('schema:Book' as const),
      labels: { en: work },
      descriptions: { en: edition ? `${format}. ${note ?? description}` : description },
      ...(edition ? { format } : {}),
      aliases: {},
      statements: {},
    }))
    .sort((a, b) => a.labels.en.localeCompare(b.labels.en, 'en'));
}

const works = catalogue(false);
// Include a complete recorded work so a member can choose an actual Collection after continuing.
works.push({
  id: prince.subject,
  type: 'schema:Book',
  labels: princeRecord.subject.labels,
  descriptions: princeRecord.subject.descriptions,
  aliases: {},
  statements: {},
});
works.sort((a, b) => a.labels.en.localeCompare(b.labels.en, 'en'));
const editions = catalogue(true);

function zone(id: string): ZonePublic {
  return {
    id,
    revision: '1',
    labels: { en: bookZoneName },
    primaryLanguage: 'en',
    visibility: 'public',
    appearance: {},
    navigation: starter.pages.map(({ route }) => ({ route })),
  };
}

const stateForId = new Map<string, BookCandidateState>(
  Object.entries(BOOK_CANDIDATE_ZONE_IDS).map(([state, id]) => [id, state as BookCandidateState]),
);

export function readBookCandidateSubject(id: string, view?: string) {
  if (id === prince.subject) return; // The recorded global subject already has a reader.
  const book = [...works, ...editions].find((candidate) => candidate.id === id);
  if (!book || (view && view !== 'overview')) return;
  const document: CompositionDocument = {
    root: { props: {} },
    content: [{ type: 'SubjectHeader', props: { id: 'work' } }],
  };
  const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } } as const;
  const { descriptions, labels, type } = book;
  const body: SubjectRead = {
    subject: {
      id,
      type,
      labels,
      descriptions,
      aliases: {},
      statements: {},
      sourceRecords: [],
      revision: 1,
      release: release.digest,
      context: context.id,
      resolution: {},
      relationCounts: {},
    },
    related: {},
    account: null,
    summary: null,
  };
  const key = planReads(platformRegistry, document, { subject: id, context }).nodes['work']!;
  return {
    subject: id,
    context,
    views: ['overview'],
    profile: 'book',
    template: { scope: 'type' as const, key: type },
    document,
    reads: { [key]: { status: 200, body } },
  };
}

function notFound(): CandidateRead {
  return {
    kind: 'error',
    status: 404,
    code: 'not_found',
    message: 'The requested page was not found.',
  };
}

function listRow({ id, labels, type, format }: BookCandidateSubject) {
  return {
    id,
    labels,
    type,
    summary: {
      id,
      type,
      types: [type],
      label: { language: 'en', value: labels.en },
      ...(format ? { description: { language: 'en', value: format } } : {}),
      creativeWork: type === 'schema:Book',
      cover: null,
    },
  };
}

// Only Any includes the Work without a recorded count.
const lengths = new Map(
  works
    .filter(({ id }) => id !== prince.subject)
    .map(({ id }, index) => [id, [78000, 120000, 350000, 650000, 1100000][index % 5]!] as const),
);

function matchesLength(id: string, selection?: ListSelection) {
  const bands = selection?.characterBands?.works;
  if (!bands) return true;
  const count = lengths.get(id);
  return (
    count !== undefined &&
    bands.some((band) => {
      const { gte, lte } = bookCharacterRange(band);
      return (gte === undefined || count >= Number(gte)) && (lte === undefined || count <= Number(lte));
    })
  );
}

// A curator can place an independent Work filter beside a shelf of Works and Editions.
function printingsHome(id: string, selection?: ListSelection): CandidateRead {
  const maps = {
    node: 'works',
    property: 'schema:keywords' as const,
    label: 'Maps',
    scheme: '0193c100-0004-7000-8000-000000000011',
    concept: '0193c100-0004-7000-8000-000000000012',
  };
  if (
    selection?.filters?.some((filter) => !matchesBookFilter(filter, maps)) ||
    Object.keys(selection?.tabs ?? {}).length ||
    Object.keys(selection?.characterBands ?? {}).some((key) => key !== 'works')
  )
    return notFound();
  const document = selectListPage(
    {
      root: { props: {} },
      content: [
        {
          type: 'TypeList',
          props: { id: 'works', title: 'Reading group picks', types: ['schema:Book'], sort: 'name', limit: 3 },
        },
        {
          type: 'TypeList',
          props: {
            id: 'winter',
            title: 'Winter reading',
            types: ['schema:Book', 'bf:Instance'],
            sort: 'name',
            limit: 3,
          },
        },
      ],
    },
    selection,
  );
  const { nodes } = planReads(platformRegistry, document, { subject: null });
  const { archive, orchard, winter, illustrated, paperback } = BOOK_CANDIDATE_SUBJECT_IDS;
  const selected = selection?.filters?.length ? [orchard, winter] : [archive, orchard, winter];
  const list = (ids: string[]) => ({
    status: 200,
    body: { subjects: [...works, ...editions].filter((row) => ids.includes(row.id)).map(listRow), next: null },
  });
  return {
    kind: 'page',
    response: {
      profile: 'book',
      template: { scope: 'route', key: '' },
      zone: zone(id),
      document,
      classifications: [maps],
      reads: {
        [nodes.works!]: list(selected.filter((work) => matchesLength(work, selection))),
        [nodes.winter!]: list([winter, illustrated, paperback]),
      },
    },
  };
}

export function readBookCandidatePage(
  id: string,
  target: ZonePageTarget,
  cursor?: string | null,
  selection?: ListSelection,
): CandidateRead {
  const state = stateForId.get(id);
  if (!state) return { kind: 'decline' };
  if (state === 'platformClosed') {
    return {
      kind: 'error',
      status: 403,
      code: 'platform_closed',
      message: 'This Books development preview is closed by the platform gate.',
    };
  }
  if (state === 'semanticNotReady') {
    return {
      kind: 'error',
      status: 503,
      code: 'semantic_not_ready',
      message: 'The Books source is not ready yet; retry after the owner is available.',
      retryAfter: '1',
    };
  }
  if (state === 'private' || state === 'missing') return notFound();

  if (state === 'printings' && 'route' in target && target.route === '')
    return cursor ? notFound() : printingsHome(id, selection);
  const admitted = state === 'admitted' || state === 'printings';
  const shown = admitted
    ? works
    : state === 'sparse'
      ? works.filter(({ id }) => id === BOOK_CANDIDATE_SUBJECT_IDS.winter)
      : [];
  const published = admitted ? editions : [];
  if ('subject' in target) {
    if (![...shown, ...published].some(({ id }) => id === target.subject)) return notFound();
    if (target.subject === prince.subject && (!target.view || target.view === 'overview')) {
      const { profile, document, reads, subject } = prince;
      return {
        kind: 'page',
        response: {
          profile,
          document,
          reads,
          subject,
          template: { scope: 'base', key: prince.template.key },
          views: ['overview'],
          zone: zone(id),
        },
      };
    }
    const subject = readBookCandidateSubject(target.subject, target.view);
    if (!subject) return notFound();
    const { profile, template, subject: subjectId, views, document, reads } = subject;
    return {
      kind: 'page',
      response: { profile, template, subject: subjectId, views, document, reads, zone: zone(id) },
    };
  }
  const route = target.route;
  const configured = starter.pages.find((page) => page.route === route)?.document;
  if (!configured || selection?.filters?.length) return notFound();
  let document: CompositionDocument;
  try {
    document = selectListPage(configured, selection);
  } catch {
    return notFound();
  }
  const isEdition = route === 'editions';
  const rows = isEdition ? published : shown.filter((work) => matchesLength(work.id, selection));
  const plan = planReads(platformRegistry, document, { subject: null });
  const key = plan.nodes[isEdition ? 'editions' : 'works']!;
  const descriptor = plan.reads[key];
  if (descriptor?.kind !== 'search') return notFound();
  const limit = descriptor.body.limit;
  if (typeof limit !== 'number') return notFound();
  const bands = selection?.characterBands?.works;
  const continuation = 'night-train-' + route + '-second' + (bands ? '-' + bands.join('-') : '');
  if (cursor && (!route || cursor !== continuation || rows.length <= limit)) return notFound();
  const start = cursor ? limit : 0;
  const body = {
    ...(!bands ? { zoneStatistic: { count: rows.length, relation: 'exact' } } : {}),
    ...(!route ? { bookContinuation: { section: 'browse-works', node: 'works', route: 'works' } } : {}),
    subjects: rows.slice(start, start + limit).map(listRow),
    next: route && rows.length > start + limit ? continuation : null,
  };
  return {
    kind: 'page',
    response: {
      profile: 'book',
      template: { scope: 'route', key: route },
      zone: zone(id),
      document,
      reads: { [key]: { status: 200, body } },
    },
  };
}
