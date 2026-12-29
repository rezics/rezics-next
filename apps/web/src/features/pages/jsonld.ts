import { isWatchDestination, watchDestinations, type WatchDestinations } from '../catalogue/watch-evidence';
import { hasPublicMean, PUBLIC_RATING_SCALE } from './subject-ratings';
import type { PublicFigure } from './subject-ratings';
import { pageDocumentReferences, pickLanguage } from '@rezics/composition';
import {
  checkDocument,
  documentParagraphs,
  documentText,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { spoilerLevel, webUrl, type Stmt } from './shared.tsx';
import { statementDocument } from './documents.ts';
import { projectCoverMetadata } from '../../media/cover-metadata';
import { originalLanguage } from '../../subject/language.ts';
import { keepSearch, subjectHref } from '../../subject/subject-href';
import { timePresentation } from '../../subject/time-presentation';
import type { Related, Subject, Summary } from '../../subject/read-contract.ts';

export { originalLanguage, timePresentation };

type JsonValue = string | number | JsonValue[] | { [key: string]: JsonValue };
// The kernel client infers statement values as one union. Indexing it is too large for the compiler,
// and every field below is checked again at run time.
type Statement = {
  id?: string;
  rank: string;
  value: { type: string; content?: unknown };
  property: { data_type: string };
  qualifiers?: { property: { id: string }; value: { type: string; content?: unknown } }[];
};

const idBase = 'https://rezics.com/id/';
const prefixes = new Map([
  ['wd', 'http://www.wikidata.org/entity/'],
  ['wdt', 'http://www.wikidata.org/prop/direct/'],
  ['bf', 'http://id.loc.gov/ontologies/bibframe/'],
]);
const reserved = new Set([
  '@context',
  '@graph',
  '@id',
  '@type',
  'additionalType',
  'url',
  'name',
  'description',
  'alternateName',
  'identifier',
  'image',
  'video',
  'aggregateRating',
]);

/** Released explicit class, existing schema CURIE mapping, then the truthful generic fallback. */
function schemaType(type: string, annotation?: string): string {
  return (
    /^https:\/\/schema\.org\/([A-Za-z0-9_-]+)$/.exec(annotation ?? '')?.[1] ??
    /^schema:([A-Za-z0-9_-]+)$/.exec(type)?.[1] ??
    'Thing'
  );
}

/** The public label and concrete type are supplied by the native read; handles are never guessed. */
export function publicSubjectReference(
  id: string,
  label: string | undefined,
  type: string | undefined,
  locale: string,
  origin: string,
  { sameAs, schemaOrgType }: { sameAs?: string | undefined; schemaOrgType?: string | undefined } = {},
): Record<string, JsonValue> {
  return {
    '@id': `${idBase}${id}`,
    ...(label === undefined ? {} : { name: label }),
    ...(type ? { '@type': schemaType(type, schemaOrgType) } : {}),
    ...(type && label ? { url: `${origin}${keepSearch(subjectHref({ id, label }, locale).href)}` } : {}),
    ...(sameAs && webUrl(sameAs) ? { sameAs } : {}),
  };
}

function text<T extends string | string[]>(
  values: Record<string, T>,
  locale: string,
  original?: string,
): T | undefined {
  const language = pickLanguage(
    Object.keys(values).filter((key) => values[key]?.length),
    locale,
    original,
  );
  return language === undefined ? undefined : values[language];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function date(value: unknown): string | undefined {
  const result = timePresentation(value, 'en');
  return result.state === 'supported' ? result.structuredDate : undefined;
}

/** Both released durations require exact whole units. */
function duration(value: unknown, property: 'schema:cookTime' | 'schema:duration'): string | undefined {
  const minutes = property === 'schema:cookTime';
  const unit = minutes ? 'http://www.wikidata.org/entity/Q7727' : 'http://www.wikidata.org/entity/Q11574';
  if (!record(value) || value.unit !== unit) return;
  if (typeof value.amount !== 'string' || !/^\+?(?:0|[1-9]\d*)$/.test(value.amount)) return;
  if (Object.keys(value).some((key) => !['amount', 'unit', 'lowerBound', 'upperBound'].includes(key))) return;
  for (const key of ['lowerBound', 'upperBound']) {
    const bound = value[key];
    if (bound !== undefined && bound !== value.amount) return;
  }
  const amount = Number(value.amount);
  if (!Number.isSafeInteger(amount)) return;
  return `PT${amount}${minutes ? 'M' : 'S'}`;
}

/** Remove concealed inline branches before using the document package's reading traversal. */
function publicNode(node: DocumentNode): DocumentNode | undefined {
  if (node.marks?.some((mark) => mark.type === 'spoiler')) return;
  return {
    ...node,
    ...(node.content ? { content: node.content.flatMap((child) => publicNode(child) ?? []) } : {}),
  };
}

/** Use the document reader's text while omitting concealed inline branches. */
export function publicDocumentText(document: DocumentSnapshot): string {
  const doc = publicNode(document.doc);
  return doc ? documentText({ ...document, doc }) : '';
}

function instructions(content: unknown): JsonValue[] | undefined {
  if (!record(content) || typeof content.language !== 'string' || !checkDocument(content.document)) return;
  const document: DocumentSnapshot = { ...content.document, doc: publicNode(content.document.doc)! };
  // All text comes from the same validated reading units as documentText: ruby base text,
  // hard breaks, unresolved mentions and opaque extension fallbacks, never extension payloads.
  const paragraphs = new Map(documentParagraphs(document).map((unit) => [unit.id, unit.text]));
  const textOf = (node: DocumentNode): string => {
    const unit = paragraphs.get(String(node.attrs?.id));
    return unit ?? (node.content ?? []).map(textOf).filter(Boolean).join('\n');
  };
  const steps: JsonValue[] = [];
  let section: { [key: string]: JsonValue } | undefined;
  const append = (step: JsonValue) => {
    if (section) (section.itemListElement as JsonValue[]).push(step);
    else steps.push(step);
  };
  const visit = (node: DocumentNode, language: string): void => {
    const lang = typeof node.attrs?.lang === 'string' ? node.attrs.lang : language;
    if (node.type === 'heading') {
      const name = textOf(node);
      if (name) {
        section = { '@type': 'HowToSection', name, inLanguage: lang, itemListElement: [] };
        steps.push(section);
      }
    } else if (
      [
        'orderedList',
        'bulletList',
        'taskList',
        'listItem',
        'taskItem',
        'blockquote',
        'table',
        'tableRow',
        'tableCell',
        'tableHeader',
      ].includes(node.type)
    ) {
      // Containers preserve reading order; each leaf keeps its own authored language.
      // In particular, a nested list must not be folded into its parent's step.
      for (const child of node.content ?? []) visit(child, lang);
    } else {
      const text = textOf(node);
      if (text) append({ '@type': 'HowToStep', text, inLanguage: lang });
    }
  };
  for (const node of document.doc.content ?? []) visit(node, content.language);
  return steps.length ? steps : undefined;
}

function statementValue(
  statement: Statement,
  references: Map<string, JsonValue>,
  property: string,
  subject: string,
  documents: unknown,
): JsonValue | undefined {
  if (statement.value.type !== 'value') return;
  const content = statement.value.content;
  if (property === 'schema:cookTime' || property === 'schema:duration')
    return statement.property.data_type === 'quantity' ? duration(content, property) : undefined;
  if (property === 'schema:recipeIngredient')
    return statement.property.data_type === 'monolingualtext' &&
      record(content) &&
      typeof content.text === 'string' &&
      typeof content.language === 'string'
      ? content.text
      : undefined;
  if (property === 'schema:recipeInstructions')
    return statement.property.data_type === 'document' && record(content)
      ? instructions({ language: content.language, document: statementDocument(subject, statement, documents) })
      : undefined;
  if (property === 'schema:sameAs')
    return statement.property.data_type === 'url' && typeof content === 'string' && webUrl(content)
      ? content
      : undefined;
  switch (statement.property.data_type) {
    case 'wikibase-item':
      return typeof content === 'string' ? references.get(content) : undefined;
    case 'string':
    case 'external-id':
    case 'url':
      return typeof content === 'string' ? content : undefined;
    case 'monolingualtext':
      if (record(content) && typeof content.text === 'string' && typeof content.language === 'string')
        return { '@value': content.text, '@language': content.language };
      return;
    case 'quantity': {
      if (!record(content) || typeof content.amount !== 'string' || typeof content.unit !== 'string') return;
      const amount = Number(content.amount);
      if (!content.amount.trim() || !Number.isFinite(amount)) return;
      return content.unit === '1' ? amount : { '@type': 'QuantitativeValue', value: amount, unitText: content.unit };
    }
    case 'time':
      return date(content);
    case 'document':
    case 'media':
      return;
  }
}

/** Choose rank and document language only after applying the public statement eligibility rules. */
function publicStatements(statements: Statement[], locale: string, original?: string): Statement[] {
  const eligible = statements.filter((statement) => {
    if (statement.value === undefined) return false;
    if (statement.rank !== 'normal' && statement.rank !== 'preferred') return false;
    return !spoilerLevel(statement as unknown as Stmt);
  });
  const rank = eligible.some((statement) => statement.rank === 'preferred') ? 'preferred' : 'normal';
  const ranked = eligible.filter((statement) => statement.rank === rank);
  const documentLanguages = ranked.flatMap((statement) => {
    const content = statement.value.type === 'value' ? statement.value.content : undefined;
    return statement.property.data_type === 'document' && record(content) && typeof content.language === 'string'
      ? [content.language]
      : [];
  });
  const language = documentLanguages.length > 1 ? pickLanguage(documentLanguages, locale, original) : undefined;
  return ranked.filter((statement) => {
    const content = statement.value.content;
    return language === undefined || !record(content) || content.language === language;
  });
}

/** Map only the public subject representation and the related labels it discloses. */
export function subjectJsonLd({
  subject,
  related,
  locale,
  url,
  origin,
  typeLabel,
  subjectLabel,
  schemaOrgType,
  watches = watchDestinations(subject.statements['rezics:watchUrl']),
  ratings,
  summary,
  documents,
}: {
  subject: Subject;
  documents?: unknown;
  related: Related;
  locale: string;
  url: string;
  origin?: string;
  typeLabel?: string;
  subjectLabel?: string;
  schemaOrgType?: string;
  watches?: WatchDestinations;
  ratings?: { figure: PublicFigure };
  summary?: Summary | null;
}) {
  const original = originalLanguage(subject);
  const site = (origin ?? new URL(url).origin).replace(/\/+$/, '');
  const label = subjectLabel ?? text(subject.labels, locale, original) ?? '';
  const entries: [string, JsonValue][] = [
    ['@id', `${idBase}${subject.id}`],
    ['@type', schemaType(subject.type, schemaOrgType)],
    ['url', url],
  ];
  const additionalTypes: JsonValue[] = [];
  if (!subject.type.startsWith('schema:')) {
    const separator = subject.type.indexOf(':');
    const base = separator > 0 ? prefixes.get(subject.type.slice(0, separator)) : undefined;
    if (base) additionalTypes.push(base + subject.type.slice(separator + 1));
  }
  const name = text(subject.labels, locale, original);
  const description = text(subject.descriptions, locale, original);
  const aliases = text(subject.aliases, locale, original);
  if (name !== undefined) entries.push(['name', name]);
  if (description !== undefined) entries.push(['description', description]);
  if (aliases !== undefined) entries.push(['alternateName', [...aliases]]);
  const image = projectCoverMetadata(summary?.cover, { alt: label })?.image;
  if (image)
    entries.push([
      'image',
      {
        '@type': 'ImageObject',
        url: new URL(image.url, `${site}/`).href,
        width: image.width,
        height: image.height,
      },
    ]);

  // Select each related label once, even when many statements reference the same subject.
  const references = new Map<string, JsonValue>();
  for (const [id, entry] of Object.entries(related)) {
    const label = text(entry.labels, locale);
    const sameAs =
      'sameAs' in entry && typeof entry.sameAs === 'string' && !isWatchDestination(watches, entry.sameAs)
        ? entry.sameAs
        : undefined;
    references.set(id, publicSubjectReference(entry.redirect ?? id, label, entry.type, locale, site, { sameAs }));
  }

  const identifiers: JsonValue[] = [];
  for (const [property, statements] of Object.entries(subject.statements)) {
    const form = property === 'wdt:P7937';
    const key = property.startsWith('schema:') ? property.slice(7) : undefined;
    const externalId = /^wdt:P\d+$/.test(property) && !form;
    if ((key === undefined && !externalId && !form) || (key !== undefined && reserved.has(key))) continue;
    const values: JsonValue[] = [];
    const hasDocuments = statements.some((statement) => statement.property.data_type === 'document');
    const selectedCandidate = hasDocuments
      ? pageDocumentReferences(subject, [property], locale)[0]?.candidate
      : undefined;
    const visible = hasDocuments
      ? statements.filter((statement) => selectedCandidate !== undefined && statement.id === selectedCandidate)
      : statements;
    for (const statement of publicStatements(visible, locale, original)) {
      if (externalId && statement.property.data_type !== 'external-id') continue;
      if (statement.value.type !== 'value') continue;
      if (statement.property.data_type === 'url' && isWatchDestination(watches, statement.value.content)) continue;
      const value = statementValue(statement, references, property, subject.id, documents);
      if (value === undefined) continue;
      if (externalId) {
        identifiers.push({
          '@type': 'PropertyValue',
          propertyID: `http://www.wikidata.org/entity/${property.slice(4)}`,
          value,
        });
      } else if (form) {
        additionalTypes.push(value);
      } else {
        if (property === 'schema:recipeInstructions' && Array.isArray(value)) values.push(...value);
        else values.push(value);
      }
    }
    if (key !== undefined && values.length) entries.push([key, values.length === 1 ? values[0]! : values]);
  }
  if (additionalTypes.length)
    entries.push(['additionalType', additionalTypes.length === 1 ? additionalTypes[0]! : additionalTypes]);
  if (identifiers.length) entries.push(['identifier', identifiers]);
  const global = ratings?.figure;
  if (global && hasPublicMean(global)) {
    entries.push([
      'aggregateRating',
      {
        '@type': 'AggregateRating',
        ratingValue: global.mean,
        bestRating: PUBLIC_RATING_SCALE.max,
        worstRating: PUBLIC_RATING_SCALE.min,
        ratingCount: global.count,
      },
    ]);
  }
  const breadcrumbs = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'REZICS',
        item: `${site}/${encodeURIComponent(locale)}`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: typeLabel ?? subject.type,
        item: `${site}/${encodeURIComponent(locale)}/search?type=${encodeURIComponent(subject.type)}`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: label,
        item: url,
      },
    ],
  };
  // fromEntries also preserves hostile property names such as __proto__ as ordinary own keys.
  return { '@context': 'https://schema.org', '@graph': [Object.fromEntries(entries), breadcrumbs] as const };
}

/** Describe the localized site home and its search entry point. */
export function homeJsonLd({ origin, locale }: { origin: string; locale: string }): Record<string, JsonValue> {
  const site = origin.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'REZICS',
    alternateName: 'rezics.com',
    url: `${site}/${encodeURIComponent(locale)}`,
    inLanguage: locale,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${site}/${encodeURIComponent(locale)}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

/** Escape HTML-sensitive characters while preserving the JSON value exactly. */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}
