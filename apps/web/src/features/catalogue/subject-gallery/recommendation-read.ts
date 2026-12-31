import type { KernelClient } from '@rezics/client';
import type { Reader } from '../../../subject/reader';
import type { Related, Subject, Summary } from '../../../subject/read-contract';
import { pageText, type Stmt } from '../../pages/shared';
import { roleOptions } from '../role-options';
import { canonicalMediaId } from '../subject-artwork/read';
import { videoProperty, videoType, visible, type GalleryPurpose } from './model';

const groups = {
  'wdt:P179': 'series',
  'schema:author': 'creator',
  'schema:director': 'creator',
  'schema:productionCompany': 'creator',
  'schema:keywords': 'topic',
  'schema:genre': 'topic',
} as const;
type Property = keyof typeof groups | typeof videoProperty;
type Reason = (typeof groups)[keyof typeof groups] | 'gallery' | 'work';

export type Recommendation = {
  id: string;
  type: string;
  title: string;
  language?: string | undefined;
  cover: Summary['cover'];
  reason: Reason;
  purpose?: GalleryPurpose;
  credit?: string;
  contextLabel?: string;
};

export type Source = {
  property: Property;
  id: string;
  cursor?: string;
  gallery?: { id: string; cursor: string };
};
export type Request = {
  context: string;
  locale: string;
  expectedReader: string | null;
  spoilerLevel: Reader['spoilerLevel'];
  sources: Source[];
};
type Window = { rows: Recommendation[]; next?: Source; failed?: boolean };

function target(statement: Stmt | undefined, property: string, level: Reader['spoilerLevel']) {
  if (
    !statement ||
    statement.property.id !== property ||
    statement.property.data_type !== 'wikibase-item' ||
    (statement.rank !== 'normal' && statement.rank !== 'preferred') ||
    statement.value.type !== 'value' ||
    !canonicalMediaId(statement.value.content) ||
    !visible(statement, level)
  )
    return;
  return statement.value.content;
}

/** Sample one disclosed series, creator and topic from the current page. Use exact targets, never title overlap. */
export function recommendationSources(
  subject: Subject,
  related: Related,
  level: Reader['spoilerLevel'],
  locale: string,
) {
  const sources: Source[] = [{ property: videoProperty, id: subject.id }];
  const names = new Map<string, string>();
  const works: Recommendation[] = [];
  const chosen = new Set<Reason>();
  for (const property of [
    ...Object.keys(groups),
    'rezics:featuresWork',
    'wdt:P361',
    'wdt:P155',
    'rezics:crossMediaCounterpart',
    'rezics:alternativeVersion',
    'schema:citation',
  ]) {
    const reason = groups[property as keyof typeof groups];
    if (subject.resolution[property] === 'unresolved' || (reason ? chosen.has(reason) : works.length === 2)) continue;
    for (const statement of subject.statements[property] ?? []) {
      const id = target(statement, property, level);
      const entry = id ? related[id] : undefined;
      if (!id || id === subject.id || !entry?.type || entry.redirect) continue;
      const label = pageText(entry.labels, locale);
      if (!label.text) continue;
      if (reason) {
        chosen.add(reason);
        sources.push({ property: property as Property, id });
        names.set(id, label.text);
        break;
      }
      if (works.length < 2 && entry.types?.includes('schema:CreativeWork'))
        works.push({
          id,
          type: entry.type,
          title: label.text,
          language: label.lang,
          cover: entry.cover ?? null,
          reason: 'work',
        });
    }
  }
  return { sources, names, works };
}

function validCursor(cursor: string) {
  return typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 4096;
}

export function validRecommendationRequest(input: Request) {
  return (
    input &&
    canonicalMediaId(input.context) &&
    typeof input.locale === 'string' &&
    input.locale.length <= 35 &&
    (input.expectedReader === null ||
      (typeof input.expectedReader === 'string' && input.expectedReader.length <= 128)) &&
    [0, 1, 2].includes(input.spoilerLevel) &&
    Array.isArray(input.sources) &&
    input.sources.length <= 4 &&
    input.sources.every(
      (source) =>
        source &&
        canonicalMediaId(source.id) &&
        typeof source.property === 'string' &&
        (source.property === videoProperty || Object.hasOwn(groups, source.property)) &&
        (source.cursor === undefined || validCursor(source.cursor)) &&
        (source.gallery === undefined ||
          (source.property === videoProperty &&
            canonicalMediaId(source.gallery.id) &&
            validCursor(source.gallery.cursor))),
    )
  );
}

function nextPage(next: string | null, cursor?: string) {
  if (next !== null && (!validCursor(next) || next === cursor)) throw new Error('Invalid relation continuation');
  return next;
}

function item(summary: Summary, reason: Reason): Recommendation {
  return {
    id: summary.id,
    type: summary.type,
    title: summary.label!.value,
    language: summary.label!.language,
    cover: summary.cover,
    reason,
  };
}

/** One inverse page per source. Recheck the original holder before following a nested gallery cursor. */
async function readSource(client: KernelClient, input: Request, source: Source, signal: AbortSignal): Promise<Window> {
  const { context, locale, spoilerLevel } = input;
  const { id, property, cursor, gallery } = source;
  const holder = property === videoProperty;
  const fetch = { cache: 'no-store', redirect: 'manual', signal } as const;
  const query = { property, context, language: locale };
  const limit = holder ? 1 : 6;
  const response = await client.subjects({ id }).links.get({
    query: { ...query, limit, ...(cursor && { cursor }), ...(!holder && { type: videoType }) },
    fetch,
  });
  if ([308, 403, 404, 410].includes(response.status)) return { rows: [] };
  if (response.status !== 200 || !response.data || response.data.links.length > limit) throw new Error('Missing links');
  const rows: Recommendation[] = [];
  const next = nextPage(response.data.next, cursor);
  const result: Window = { rows, ...(next && { next: { id, property, cursor: next } }) };
  for (const link of response.data.links) {
    const { summary, assertion } = link;
    if (
      !summary?.label?.value.trim() ||
      !canonicalMediaId(summary.id) ||
      summary.id !== link.subject ||
      link.property !== property ||
      assertion?.id !== link.statement ||
      target(assertion, property, spoilerLevel) !== id
    )
      continue;
    if (!holder) {
      if (summary.type === videoType) rows.push(item(summary, groups[property]));
      continue;
    }
    if (gallery && gallery.id !== summary.id) continue;
    if (!gallery && summary.creativeWork) rows.push(item(summary, 'work'));
    const siblings = await client.subjects({ id: summary.id }).relations.get({
      query: { ...query, limit: 8, ...(gallery && { cursor: gallery.cursor }) },
      fetch,
    });
    if ([308, 403, 404, 410].includes(siblings.status)) return { rows: [], ...(result.next && { next: result.next }) };
    if (siblings.status !== 200 || !siblings.data || siblings.data.relations.length > 8)
      return { ...result, failed: true };
    for (const row of siblings.data.relations) {
      const video = row.summary;
      if (
        !video?.label?.value.trim() ||
        video.type !== videoType ||
        video.id !== row.target ||
        video.id === id ||
        target(row.statement, property, spoilerLevel) !== video.id
      )
        continue;
      const qualifier = (key: string) => row.statement.qualifiers.filter((q) => q.property.id === key);
      const roles = qualifier('rezics:galleryVideoPurpose');
      const role = roles[0]?.value;
      const purpose =
        role?.type === 'value' ? roleOptions('rezics:galleryVideoPurpose')!.find((p) => p === role.content) : undefined;
      if (roles.length && (roles.length !== 1 || !purpose)) continue;
      const credit = qualifier('rezics:galleryCredit')[0]?.value;
      rows.push({
        ...item(video, 'gallery'),
        ...(purpose && { purpose }),
        ...(credit?.type === 'value' &&
          typeof credit.content === 'string' && { credit: credit.content.trim().slice(0, 512) }),
      });
    }
    const more = nextPage(siblings.data.next, gallery?.cursor);
    if (more) result.next = { ...source, gallery: { id: summary.id, cursor: more } };
  }
  return result;
}

export async function recommendationWindows(
  client: KernelClient,
  input: Request,
  signal: AbortSignal,
): Promise<Window[]> {
  return Promise.all(
    input.sources.map((source) => readSource(client, input, source, signal).catch(() => ({ rows: [], failed: true }))),
  );
}
