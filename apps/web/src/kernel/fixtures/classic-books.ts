import { chapterKinds } from './chapter-kinds';
import { pickText } from '@rezics/composition';
import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import classics from '../../../../../fixtures/literature/classics.json';
import redChamberContents from '../../../../../fixtures/literature/red-chamber-contents.json';
import recordedDefinitions from '../recorded/definitions-release.json';

type Subject = SubjectRead['subject'];
type Summary = NonNullable<SubjectRead['summary']>;
type Statement = Subject['statements'][string][number];
type Labels = Record<string, string>;

export type ClassicBook = {
  key: string;
  id: string;
  title: Labels;
  author: { id: string; label: Labels };
  descriptions: Labels;
  synopsis: Labels;
  source: string;
  year: number;
  language: string;
  characters: { id: string; label: Labels }[];
  relations: { from: string; property: string; to: string; source: string; spoiler?: boolean }[];
  cover?: {
    media: string;
    width?: number;
    height?: number;
    source: string;
    credit: NonNullable<NonNullable<Summary['cover']>['credit']>;
  };
};

export const classicBooks: readonly ClassicBook[] = classics.works;
export const classicBookDefinitions = {
  digest: recordedDefinitions.digest,
  release: recordedDefinitions.release as Release,
};
const { digest, release } = classicBookDefinitions;
const globalContext = '00000000-0000-8000-8000-000000000000';

export function classicFixtureId(id: string, suffix: number): string {
  const number = Number(id.slice(-12)) * 1_000 + suffix;
  return `0193d101-0000-7000-8000-${String(number).padStart(12, '0')}`;
}

const nodes = new Map<string, Subject>();
const books = new Map(classicBooks.map((book) => [book.id, book]));

function statement(
  id: string,
  property: string,
  content: unknown,
  source: string,
  spoiler: boolean | 2 = false,
): Statement {
  return {
    id,
    property: { id: property, data_type: release.properties[property]!.datatype },
    rank: 'normal',
    value: { type: 'value', content },
    qualifiers: spoiler
      ? [
          {
            property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
            value: { type: 'value', content: { amount: spoiler === 2 ? '+2' : '+1', unit: '1' } },
          },
        ]
      : [],
    references: [
      {
        hash: source,
        parts: [
          {
            property: { id: 'schema:url', data_type: release.properties['schema:url']!.datatype },
            value: { type: 'value', content: source },
          },
        ],
      },
    ],
    rezics: { release: digest, revision: 1 },
  };
}

function node(id: string, type: string, labels: Labels, descriptions: Labels = {}, source?: string): Subject {
  const item: Subject = {
    id,
    type,
    revision: 1,
    release: digest,
    context: globalContext,
    resolution: {},
    labels,
    descriptions,
    aliases: {},
    statements: {},
    relationCounts: {},
    sourceRecords: source ? [{ name: new URL(source).hostname, url: source }] : [],
  };
  nodes.set(id, item);
  return item;
}

type Relation = { owner: Subject; row: Statement; target: string; position: number };
const relations = new Map<string, Relation[]>();
function relationKey(id: string, property: string, inverse: boolean) {
  return `classic:${id}:${property}:${inverse ? 'in' : 'out'}:`;
}

function add(owner: Subject, row: Statement) {
  (owner.statements[row.property.id] ??= []).push(row);
  if (row.property.data_type === 'wikibase-item') {
    const counts = (owner.relationCounts ??= {});
    counts[row.property.id] = (counts[row.property.id] ?? 0) + 1;
    if (row.value.type !== 'value' || typeof row.value.content !== 'string') return;
    const ordinal = row.qualifiers.find((q) => q.property.id === 'schema:position')?.value;
    const position = ordinal?.type === 'value' ? Number(ordinal.content) : Infinity;
    for (const inverse of [false, true]) {
      const key = relationKey(inverse ? row.value.content : owner.id, row.property.id, inverse);
      const rows = relations.get(key) ?? [];
      rows.push({ owner, row, target: inverse ? owner.id : row.value.content, position });
      if (inverse && row.property.id === 'rezics:chapter')
        rows.sort(
          (a, b) => a.position - b.position || a.target.localeCompare(b.target) || a.row.id.localeCompare(b.row.id),
        );
      relations.set(key, rows);
    }
  }
}

for (const scheme of classics.schemes) node(scheme.id, 'skos:ConceptScheme', scheme.labels);
for (const concept of Object.values(classics.concepts)) {
  const item = node(concept.id, 'skos:Concept', concept.labels);
  add(item, statement(classicFixtureId(item.id, 1), 'skos:inScheme', concept.scheme, classics.classificationSource));
}

for (const book of classicBooks) {
  const owner = node(book.id, 'schema:Book', book.title, book.descriptions, book.source);
  node(book.author.id, 'schema:Person', book.author.label);
  for (const character of book.characters) node(character.id, 'wd:Q95074', character.label);

  const rows: [string, unknown][] = [
    ['schema:author', book.author.id],
    ['schema:inLanguage', book.language],
    [
      'schema:datePublished',
      {
        time: `+${book.year}-00-00T00:00:00Z`,
        precision: 9,
        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
      },
    ],
    ...book.characters.map(({ id }): [string, unknown] => ['schema:character', id]),
    ...Object.values(classics.concepts)
      .filter(({ works }) => works.includes(book.id))
      .map(({ property, id }): [string, unknown] => [property, id]),
  ];
  rows.forEach(([property, value], index) =>
    add(owner, statement(classicFixtureId(book.id, index + 200), property, value, book.source)),
  );
}

for (const book of classicBooks) {
  book.relations.forEach(({ from, property, to, source, spoiler }, index) => {
    const owner = nodes.get(from);
    if (owner && nodes.has(to) && release.properties[property])
      add(owner, statement(classicFixtureId(book.id, index + 300), property, to, source, spoiler));
  });
}

const redChamber = classicBook('dream-of-the-red-chamber');
const hostedPositions = new Map<string, number>();
export function redChamberHostedPosition(id: string) {
  return hostedPositions.get(id);
}

export function redChamberChapterId(position: number) {
  return classicFixtureId(redChamber.id, 600 + position - 1);
}

const indexRevision = `https://zh.wikisource.org/w/index.php?oldid=${redChamberContents.revision}`;
for (const [index, [chapterLabel, page]] of redChamberContents.chapters.entries()) {
  const position = index + 1;
  const source = new URL(encodeURIComponent(page!), redChamberContents.source).href;
  const id = redChamberChapterId(position);
  // Keep a print-only record beside a same-titled online chapter with no approved match.
  if (position !== 120) hostedPositions.set(id, position);
  node(
    id,
    'schema:Chapter',
    {
      en: `Chapter ${position}`,
      'zh-Hans': chapterLabel!,
      'zh-Hant': chapterLabel!,
    },
    {},
    source,
  );
  const membership = statement(classicFixtureId(redChamber.id, 800 + index), 'rezics:chapter', id, indexRevision);
  membership.qualifiers.push({
    property: { id: 'schema:position', data_type: release.properties['schema:position']!.datatype },
    value: { type: 'value', content: String(position) },
  });
  add(nodes.get(redChamber.id)!, membership);
}

export function classicBook(key: string): ClassicBook {
  const book = classicBooks.find((candidate) => candidate.key === key);
  if (!book) throw new Error(`Unknown classic book: ${key}`);
  return book;
}

export function isClassicBookSubject(id: string | undefined): id is string {
  return id !== undefined && nodes.has(id);
}

/** Resolve a placement beyond the first page of a classic's table of contents. */
export function classicChapterHolder(id: string) {
  const item = nodes.get(id);
  if (item?.statements['rezics:chapter']) return item;
}

export function classicSummary(id: string, locale = 'en'): Summary & { label: NonNullable<Summary['label']> } {
  const item = nodes.get(id)!;
  const book = books.get(id);
  const label = pickText(item.labels, locale, book?.language);
  const description = pickText(item.descriptions, locale, book?.language);
  const cover = book?.cover;
  return {
    id,
    type: item.type,
    types: [item.type, ...(release.types[item.type]?.bases ?? [])],
    label: { value: label.text, language: label.lang ?? locale },
    ...(description.text && { description: { value: description.text, language: description.lang ?? locale } }),
    creativeWork: item.type === 'schema:Book' || item.type === 'schema:CreativeWork',
    cover: cover
      ? {
          media: cover.media,
          width: cover.width ?? 640,
          height: cover.height ?? 960,
          placeholder: { thumbhash: '', color: '#584231' },
          variants: [
            { format: 'webp', width: 320 },
            { format: 'webp', width: 640 },
          ],
          focalPoint: null,
          credit: cover.credit,
        }
      : null,
  };
}

export function classicSubjectRead(id: string, locale: string, context = globalContext): SubjectRead {
  const item = nodes.get(id)!;
  const related: SubjectRead['related'] = {};
  const statements = Object.fromEntries(
    Object.entries(item.statements).map(([property, rows]) => [
      property,
      property === 'rezics:chapter' ? rows.slice(0, 12) : rows,
    ]),
  );
  for (const row of Object.values(statements).flat()) {
    const property = row.property.id;
    related[property] = { labels: release.properties[property]!.labels };
    if (row.value.type !== 'value' || typeof row.value.content !== 'string') continue;
    const target = nodes.get(row.value.content);
    if (target) related[target.id] = { ...classicSummary(target.id, locale), labels: target.labels };
  }
  return { subject: { ...item, statements, context }, summary: classicSummary(id, locale), related, account: null };
}

// The serial is a separate fictional work. Keep the sourced Cheng–Jia contents intact.
export const longSerial = {
  id: '0193d120-0000-7000-8000-000000000001',
  edition: '0193d120-0000-7000-8000-000000000002',
  series: '0193d120-0000-7000-8000-000000000004',
  companion: '0193d120-0000-7000-8000-000000000005',
  revised: '0193d120-0000-7000-8000-000000000008',
  pocket: '0193d120-0000-7000-8000-000000000009',
  keeper: '0193d120-0000-7000-8000-000000000006',
  pilot: '0193d120-0000-7000-8000-000000000007',
  chapter: (number: number) => `0193d120-0000-7000-8000-${String(10000 + number).padStart(12, '0')}`,
  membership: (number: number) => `0193d120-0000-7000-8000-${String(20000 + number).padStart(12, '0')}`,
};

export function prepareLongSerial() {
  if (nodes.has(longSerial.id)) return;
  const book = node(longSerial.id, 'schema:Book', {
    en: 'The Lantern Ships',
    'zh-Hant': '燈船記',
    'zh-Hans': '灯船记',
  });
  const edition = node(longSerial.edition, 'bf:Instance', {
    en: 'The Lantern Ships · Selected chapters',
    'zh-Hant': '燈船記選集',
    'zh-Hans': '灯船记选集',
  });
  const preview = node('0193d120-0000-7000-8000-000000000003', 'skos:Concept', { en: 'Flash-forward' });
  const source = 'https://example.org/lantern-ships';
  const revised = node(longSerial.revised, 'bf:Instance', {
    en: 'The Lantern Ships · Expanded edition',
    'zh-Hant': '燈船記增訂版',
    'zh-Hans': '灯船记增订版',
  });
  const pocket = node(longSerial.pocket, 'bf:Instance', {
    en: 'The Lantern Ships · Pocket edition',
    'zh-Hant': '燈船記袖珍版',
    'zh-Hans': '灯船记袖珍版',
  });
  for (const [i, holder] of [edition, revised, pocket].entries()) {
    add(holder, statement(longSerial.membership(3030 + i), 'schema:exampleOfWork', book.id, source));
    add(holder, statement(longSerial.membership(3040 + i), 'schema:inLanguage', 'en', source));
  }
  for (const [i, holder] of [edition, revised].entries()) {
    const translator = node(longSerial.chapter(3050 + i), 'schema:Person', { en: i ? 'Elena Park' : 'Jon Reed' });
    add(holder, statement(longSerial.membership(3050 + i), 'schema:translator', translator.id, source));
  }
  const series = node(longSerial.series, 'schema:BookSeries', { en: 'The Lantern Fleet', 'zh-Hant': '燈船系列' });
  const companion = node(longSerial.companion, 'schema:Book', { en: 'The Winter Crossing', 'zh-Hant': '冬渡' });
  const keeper = node(longSerial.keeper, 'wd:Q95074', { en: 'Mira Vale', 'zh-Hant': '米拉', 'zh-Hans': '米拉' });
  const pilot = node(longSerial.pilot, 'wd:Q95074', { en: 'Sol Reed', 'zh-Hant': '索爾', 'zh-Hans': '索尔' });
  const hidden = node(longSerial.chapter(3002), 'wd:Q95074', { en: 'The returning captain' });
  const voyage = node(longSerial.chapter(3003), 'skos:Concept', {
    en: 'Voyages',
    'zh-Hant': '航海',
    'zh-Hans': '航海',
  });
  const memory = node(longSerial.chapter(3004), 'skos:Concept', { en: 'Memory', 'zh-Hant': '記憶', 'zh-Hans': '记忆' });
  for (const kind of chapterKinds) node(kind.id, 'skos:Concept', kind.labels);
  for (const [index, volume] of [book, companion].entries()) {
    const row = statement(longSerial.membership(3010 + index), 'wdt:P179', series.id, source);
    row.qualifiers.push({
      property: { id: 'schema:position', data_type: 'string' },
      value: { type: 'value', content: String(index + 1) },
    });
    add(volume, row);
  }
  add(book, statement(longSerial.membership(3020), 'schema:character', keeper.id, source));
  function place(
    owner: Subject,
    chapter: number,
    number: number,
    position?: number | string,
    spoiler: false | 2 = false,
  ) {
    const membership = statement(
      longSerial.membership(number),
      'rezics:chapter',
      longSerial.chapter(chapter),
      source,
      spoiler,
    );
    if (position !== undefined)
      membership.qualifiers.push({
        property: { id: 'schema:position', data_type: release.properties['schema:position']!.datatype },
        value: { type: 'value', content: String(position) },
      });
    const member = [1600, 1602, 2005, 2010, 2020].includes(number) ? 'extra' : number === 2000 ? 'epilogue' : 'main';
    membership.qualifiers.push({
      property: { id: 'rezics:chapterKind', data_type: 'wikibase-item' },
      value: { type: 'value', content: chapterKinds.find((kind) => kind.member === member)!.id },
    });
    if (number === 16 || number === 2010 || number === 2020)
      membership.qualifiers.push({
        property: { id: 'wdt:P642', data_type: 'wikibase-item' },
        value: { type: 'value', content: preview.id },
      });
    add(owner, membership);
  }
  for (let number = 1; number <= 2000; number++) {
    const title =
      number === 1600
        ? 'The last ferry from the western lighthouse'
        : number === 1602
          ? 'Interlude · A letter from the harbour'
          : `Chapter ${number}`;
    if (number !== 16)
      node(longSerial.chapter(number), 'schema:Chapter', {
        en: title,
        'zh-Hant': number === 1600 ? '西岸燈塔的末班船' : number === 1602 ? '插曲 · 港口來信' : `第${number}章`,
        'zh-Hans': number === 1600 ? '西岸灯塔的末班船' : number === 1602 ? '插曲 · 港口来信' : `第${number}章`,
      });
    // A repeated passage and an interlude sharing a number with its predecessor.
    place(book, number === 16 ? 1600 : number, number, number === 1602 ? 1601 : number);
  }
  place(edition, 1590, 2001, 1);
  place(edition, 1600, 2002, 2);
  place(edition, 1610, 2003, 3);
  node(longSerial.chapter(2001), 'schema:Chapter', { en: 'First ice', 'zh-Hant': '初冰' });
  node(longSerial.chapter(2002), 'schema:Chapter', { en: 'The ice pilot', 'zh-Hant': '引水人' });
  place(companion, 2001, 2004, 1);
  place(companion, 2002, 2005, 2);
  // The same essay is reprinted twice. Two different afterwords share a title.
  node(longSerial.chapter(2003), 'schema:Chapter', {
    en: 'Harbour lanterns',
    fr: 'Les lanternes du port',
    'zh-Hant': '港燈',
    'zh-Hans': '港灯',
  });
  node(longSerial.chapter(2004), 'schema:Chapter', { en: 'Afterword', 'zh-Hant': '後記', 'zh-Hans': '后记' });
  node(longSerial.chapter(2005), 'schema:Chapter', { en: 'Afterword', 'zh-Hant': '後記', 'zh-Hans': '后记' });
  place(edition, 2003, 2006, 4);
  place(edition, 2004, 2007, 5);
  place(revised, 2003, 2010, 1);
  place(revised, 1610, 2011, 2);
  place(revised, 1600, 2012, 3);
  place(revised, 1602, 2013, 3);
  place(revised, 2001, 2014, 4);
  place(revised, 2002, 2015, 5);
  place(revised, 2003, 2016, 6);
  place(revised, 2005, 2017, 7);
  // A match that only becomes visible after the first eight placements.
  place(revised, 1590, 2018, 8);
  // Two distinct placements share an unnumbered caption. A third has a printed, nonnumeric label.
  place(pocket, 2001, 2020);
  place(pocket, 2001, 2021);
  place(pocket, 2002, 2022, 'B');
  node(longSerial.chapter(2006), 'schema:Chapter', { en: 'The captain’s secret' });
  place(pocket, 2006, 2023, undefined, 2);
  let witness = 3100;
  for (const [chapter, cast, tags] of [
    [1600, [keeper, pilot], [memory, voyage]],
    [1602, [keeper], [memory]],
    [1610, [pilot], [voyage]],
    [2002, [pilot], [memory]],
  ] as const) {
    const subject = nodes.get(longSerial.chapter(chapter))!;
    for (const person of cast)
      add(subject, statement(longSerial.membership(witness++), 'schema:character', person.id, source));
    for (const tag of tags)
      add(subject, statement(longSerial.membership(witness++), 'schema:keywords', tag.id, source));
  }
  add(
    nodes.get(longSerial.chapter(1602))!,
    statement(longSerial.membership(witness++), 'schema:character', hidden.id, source, 2),
  );
  // Sol's voyage crosses a trail page. Only one repeated passage lists both characters.
  for (let number = 1611; number <= 1621; number++)
    add(
      nodes.get(longSerial.chapter(number))!,
      statement(longSerial.membership(witness++), 'schema:character', pilot.id, source),
    );
}

export function classicRelationPage(
  id: string,
  property: string,
  inverse: boolean,
  locale: string,
  limit: number,
  cursor?: string,
  query?: URLSearchParams,
) {
  const key = relationKey(id, property, inverse);
  const rows = relations.get(key) ?? [];
  const before = query?.get('direction') === 'before';
  const position = query?.get('position');
  const subject = query?.get('positionSubject') ?? '';
  const statement = query?.get('positionStatement') ?? '';
  const prefix = key + (before ? 'before:' : '');
  let offset = before ? rows.length : 0;
  if (cursor) offset = cursor.startsWith(prefix) ? Number(cursor.slice(prefix.length)) : before ? 0 : rows.length;
  else if (position) {
    // Find the lower bound without hydrating the intervening chapter summaries.
    const ordinal = position === '~' ? Infinity : Number(position);
    let end = rows.length;
    offset = 0;
    while (offset < end) {
      const middle = Math.floor((offset + end) / 2);
      const item = rows[middle]!;
      const order =
        item.position - ordinal || item.target.localeCompare(subject) || item.row.id.localeCompare(statement);
      if (order < 0) offset = middle + 1;
      else end = middle;
    }
  }
  const selected = before
    ? rows.slice(Math.max(0, offset - limit), offset).reverse()
    : rows.slice(offset, offset + limit);
  const next = before ? offset - selected.length : offset + selected.length;
  const page = selected
    .filter(({ target }) => nodes.has(target))
    .map(({ owner, row, target }) => {
      const summary = classicSummary(target, locale);
      return {
        subject: target,
        target,
        external: null,
        property,
        label: summary.label.value,
        type: summary.type,
        summary,
        statement: inverse ? row.id : row,
        assertion: row,
        related: classicSubjectRead(owner.id, locale).related,
      };
    });
  return {
    [inverse ? 'links' : 'relations']: page,
    count: { value: rows.length, exact: true },
    next: next > 0 && next < rows.length ? `${prefix}${next}` : null,
  };
}

/** In-memory fixture index shared with normal chapter links and reverse appearance reads. */
export function classicChapterRows(id: string, volumes: boolean) {
  const rows = (holder: string, volume?: Relation) =>
    (relations.get(relationKey(holder, 'rezics:chapter', false)) ?? []).map(({ row, position, target }) => ({
      holder,
      row,
      position,
      volume,
      chapter: nodes.get(target)!,
    }));
  return volumes
    ? (relations.get(relationKey(id, 'wdt:P179', true)) ?? []).flatMap((volume) => rows(volume.target, volume))
    : rows(id);
}
