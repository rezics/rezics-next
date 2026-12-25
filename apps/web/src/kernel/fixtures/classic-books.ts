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

function statement(id: string, property: string, content: unknown, source: string, spoiler = false): Statement {
  return {
    id,
    property: { id: property, data_type: release.properties[property]!.datatype },
    rank: 'normal',
    value: { type: 'value', content },
    qualifiers: spoiler
      ? [
          {
            property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
            value: { type: 'value', content: { amount: '+1', unit: '1' } },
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

function add(owner: Subject, row: Statement) {
  (owner.statements[row.property.id] ??= []).push(row);
  if (row.property.data_type === 'wikibase-item') {
    const counts = (owner.relationCounts ??= {});
    counts[row.property.id] = (counts[row.property.id] ?? 0) + 1;
  }
}

for (const scheme of classics.schemes) node(scheme.id, 'skos:ConceptScheme', scheme.labels);
for (const concept of Object.values(classics.concepts)) {
  const item = node(concept.id, 'skos:Concept', concept.labels);
  add(item, statement(classicFixtureId(item.id, 1), 'skos:inScheme', concept.scheme, classics.classificationSource));
}

for (const book of classicBooks) {
  const owner = node(book.id, 'schema:Book', book.title, book.synopsis, book.source);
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
const indexRevision = `https://zh.wikisource.org/w/index.php?oldid=${redChamberContents.revision}`;
for (const [index, [chapterLabel, page]] of redChamberContents.chapters.entries()) {
  const position = index + 1;
  const source = new URL(encodeURIComponent(page!), redChamberContents.source).href;
  const id = classicFixtureId(redChamber.id, 600 + index);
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

export function classicSummary(id: string, locale = 'en'): Summary & { label: NonNullable<Summary['label']> } {
  const item = nodes.get(id)!;
  const book = books.get(id);
  const label = pickText(item.labels, locale, book?.language);
  const cover = book?.cover;
  return {
    id,
    type: item.type,
    types: [item.type, ...(release.types[item.type]?.bases ?? [])],
    label: { value: label.text, language: label.lang ?? locale },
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

export function classicRelationRows(id: string, property: string, inverse: boolean, locale: string) {
  const owners = inverse ? nodes.values() : [nodes.get(id)!];
  return Array.from(owners).flatMap((owner) =>
    (owner.statements[property] ?? []).flatMap((row) => {
      if (row.value.type !== 'value' || typeof row.value.content !== 'string') return [];
      if (inverse && row.value.content !== id) return [];
      const target = inverse ? owner.id : row.value.content;
      if (!nodes.has(target)) return [];
      const summary = classicSummary(target, locale);
      return [
        {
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
        },
      ];
    }),
  );
}
