import type { Release } from '@rezics/definitions';
import type { SubjectRead } from '@rezics/client';
import {
  PAGE_GLOBAL_CONTEXT,
  pickText,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type CompositionNode,
  type PageFilter,
} from '@rezics/composition';
import { copy } from './configured-zones/rainfall-station';
import release from '../recorded/definitions-release.json';
import { discoveryArtwork } from './manga-anime-discovery-artwork';
import { catalogue, entryById, stores, type CatalogueEntry } from './zone-catalogue';

const types: Record<string, { bases: string[] }> = release.release.types;
const { properties } = release.release as Release;

function summary(entry: CatalogueEntry, locale: string): NonNullable<SubjectRead['summary']> {
  const label = pickText(entry.labels, locale);
  const bases = types[entry.type]!.bases;
  const description = pickText(entry.descriptions, locale);
  const image = entry.artwork && discoveryArtwork(entry.artwork, '#1b3a59');
  const landscape = entry.artwork?.startsWith('0193d000-');
  return {
    id: entry.id,
    type: entry.type,
    types: [entry.type, ...bases],
    label: { language: label.lang ?? 'en', value: label.text },
    creativeWork: bases.includes('schema:CreativeWork'),
    ...(entry.values && description.text
      ? { description: { language: description.lang ?? 'en', value: description.text } }
      : {}),
    cover: image
      ? landscape
        ? {
            ...image,
            width: 960,
            height: 540,
            variants: ([320, 480, 960] as const).map((width) => ({ format: 'webp' as const, width })),
          }
        : image
      : null,
  };
}

type Statement = SubjectRead['subject']['statements'][string][number];
type Snak = Statement['qualifiers'][number];

function part(id: string, content: unknown): Snak {
  return { property: { id, data_type: properties[id]!.datatype }, value: { type: 'value', content } };
}

export function exampleSubjectRead(entry: CatalogueEntry, locale: string, characters = entry.characters): SubjectRead {
  const statements: SubjectRead['subject']['statements'] = {};
  const related: SubjectRead['related'] = {};
  let sequence = catalogue.indexOf(entry) * 100;
  function add(id: string, value: unknown, qualifiers: Snak[] = []) {
    const statement: Statement = {
      id: '0193cb00-0004-7000-8000-' + String(++sequence).padStart(12, '0'),
      rank: 'normal',
      rezics: { release: release.digest, revision: 1 },
      ...part(id, value),
      qualifiers,
      references:
        (id === 'rezics:licenseName' || id === 'schema:license') && entry.values?.['schema:license']
          ? [{ hash: 'asset-terms', parts: [part('schema:url', entry.values['schema:license'])] }]
          : [],
    };
    (statements[id] ??= []).push(statement);
  }
  for (const [property, ids] of Object.entries(entry.items ?? {})) {
    for (const target of ids) {
      const item = entryById.get(target)!;
      related[target] = { type: item.type, labels: item.labels };
      const qualifiers: Snak[] = [];
      if (property === 'rezics:distributedOn' && entry.shopItem) {
        const store = stores.find(({ id }) => id === target)!;
        const url =
          'https://' + store.host + '/' + encodeURIComponent(locale) + '/' + encodeURIComponent(entry.shopItem);
        qualifiers.push(part('rezics:purchaseUrl', url), part('rezics:platformItemId', entry.shopItem));
      }
      add(property, target, qualifiers);
    }
  }
  for (const [property, value] of Object.entries(entry.values ?? {})) add(property, value);
  if (entry.year)
    add('schema:datePublished', {
      time: '+' + entry.year + '-00-00T00:00:00Z',
      precision: 9,
      calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
    });
  if (characters !== undefined) add('rezics:characterCount', { amount: '+' + characters, unit: '1' });
  return {
    subject: {
      id: entry.id,
      type: entry.type,
      labels: entry.labels,
      descriptions: entry.descriptions,
      revision: 1,
      context: PAGE_GLOBAL_CONTEXT,
      release: release.digest,
      aliases: {},
      statements,
      sourceRecords: [],
      resolution: {},
      relationCounts: {},
    },
    related,
    summary: summary(entry, locale),
    account: null,
  };
}

export function exampleVersionLinks(parent: string, request: Request) {
  const query = new URL(request.url).searchParams;
  const property = 'rezics:versionOfAsset';
  if (
    entryById.get(parent)?.type !== 'rezics:CreativeAsset' ||
    query.get('property') !== property ||
    query.get('context') !== PAGE_GLOBAL_CONTEXT ||
    query.has('cursor')
  )
    return;
  const locale = query.get('language') ?? 'en';
  const links = catalogue.flatMap((entry) => {
    if (!entry.items?.[property]?.includes(parent)) return [];
    const { subject, summary } = exampleSubjectRead(entry, locale);
    return (subject.statements[property] ?? []).map((assertion) => ({
      subject: subject.id,
      summary,
      assertion,
      statement: assertion.id,
    }));
  });
  const limit = Number(query.get('limit'));
  if (!Number.isSafeInteger(limit) || limit < 1) return;
  return { status: 200, links: links.slice(0, limit), partial: links.length > limit, next: null };
}

function relatedLabels(entry: CatalogueEntry) {
  const revision = entry.values?.['rezics:versionLabel'];
  if (!revision) return entry.labels;
  const format = entry.values?.['schema:encodingFormat'];
  return Object.fromEntries(
    Object.entries(entry.labels).map(([lang, title]) => [lang, [title, revision, format].filter(Boolean).join(' · ')]),
  );
}

// Derive all reading paths from the same assertions as the lists. The original subjects remain directly reachable.
function seeAlso(entry: CatalogueEntry): CompositionNode[] {
  const links = new Map<string, Record<string, string>>();
  for (const targets of Object.values(entry.items ?? {}))
    for (const id of targets) links.set(id, relatedLabels(entryById.get(id)!));
  for (const source of catalogue)
    if (Object.values(source.items ?? {}).some((targets) => targets.includes(entry.id)))
      links.set(source.id, relatedLabels(source));
  if (!links.size) return [];
  const title = copy('Related entries', '関連項目', '相關條目');
  return [
    {
      type: 'Section',
      props: {
        id: 'related',
        title,
        children: [
          {
            type: 'LinkGrid',
            props: {
              id: 'entries',
              links: Array.from(links, ([id, label]) => ({ label, href: '/subjects/' + id })),
            },
          },
        ],
      },
    },
  ];
}

export function exampleSubjectPage(subjectId: string, locale: string) {
  const entry = entryById.get(subjectId);
  if (!entry) return;
  const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } } as const;
  const document: CompositionDocument = {
    root: { props: {} },
    content: [
      {
        type: 'Slot',
        props: {
          id: 'header',
          name: 'header',
          children: [
            { type: 'SubjectHeader', props: { id: 'work' } },
            { type: 'Slot', props: { id: 'actions', name: 'actions', children: [] } },
          ],
        },
      },
      { type: 'Summary', props: { id: 'summary' } },
      ...seeAlso(entry),
    ],
  };
  const key = planReads(platformRegistry, document, { subject: entry.id, context }).nodes.work!;
  return {
    subject: entry.id,
    context,
    profile: 'configured-zone-examples',
    template: { scope: 'type', key: entry.type },
    document,
    views: ['overview'],
    reads: { [key]: { status: 200, body: exampleSubjectRead(entry, locale) } },
  };
}

// Only conditions authored in these examples. Unknown terms never broaden a list.
export function matches(entry: CatalogueEntry, filter: PageFilter): boolean {
  if ('and' in filter) return filter.and.every((child) => matches(entry, child));
  if ('or' in filter) return filter.or.some((child) => matches(entry, child));
  if ('type' in filter) return filter.type.in.includes(entry.type);
  if (!('statement' in filter)) return false;
  const term = filter.statement;
  if (term.qualifiers?.length) return false;
  if ('in' in term) {
    if (term.inverse || term.concept?.includeChildren) return false;
    const value = entry.values?.[term.property];
    if (value !== undefined) return !term.concept && term.in.includes(value);
    return !!entry.items?.[term.property]?.some(
      (id) =>
        term.in.includes(id) &&
        (!term.concept || entryById.get(id)?.items?.['skos:inScheme']?.includes(term.concept.scheme)),
    );
  }
  if (term.property === 'rezics:characterCount' && term.range.type === 'quantity' && term.range.unit === '1') {
    const { gte, lte } = term.range;
    return (
      entry.characters !== undefined &&
      entry.characters >= Number(gte ?? -Infinity) &&
      entry.characters <= Number(lte ?? Infinity)
    );
  }
  if (term.property !== 'schema:datePublished' || term.range.type || term.range.unit || !entry.year) return false;
  return entry.year >= (term.range.gte ?? -Infinity) && entry.year <= (term.range.lte ?? Infinity);
}

export function searchHit(entry: CatalogueEntry, locale: string, showYear = false) {
  const hit = { id: entry.id, type: entry.type, labels: entry.labels, summary: summary(entry, locale) };
  if (entry.collections === undefined) return hit;
  const observation = '2026-12-01T00:00:00.000Z';
  const source = { label: copy('Catalogue', '書誌', '書目'), observation };
  const form = entry.items?.['wdt:P7937']?.[0];
  const medium = form === undefined ? undefined : entryById.get(form)?.labels;
  const facts = [];
  if (showYear && entry.year !== undefined)
    facts.push({
      property: 'schema:datePublished',
      label: copy('Published', '刊行年', '出版年'),
      value: { kind: 'time', year: entry.year },
      source,
    });
  if (entry.characters !== undefined)
    facts.push({
      property: 'rezics:characterCount',
      label: copy('Characters', '文字数', '字數'),
      value: { kind: 'quantity', amount: String(entry.characters), unit: '1' },
      source,
    });
  return {
    ...hit,
    catalogueContext: {
      version: 1,
      subject: entry.id,
      target: { id: entry.id },
      state: 'ready',
      observation,
      medium: medium ?? (release.release as Release).types[entry.type]!.labels,
      creators: [],
      facts,
      statistic: {
        measure: copy('Collections', 'コレクション', '收藏數'),
        value: entry.collections,
        scale: null,
        count: null,
        source: { label: copy('Public', '公開', '公開'), observation },
      },
      more: false,
    },
  };
}
