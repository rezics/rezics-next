import { positionKey } from './position-key';
import type { KernelClient, SubjectRead } from '@rezics/client';
import { literaryReaderType, pickText, subjectOriginalLanguage } from '@rezics/composition';
import { readCalendarDate, readNativeCalendarDate } from '@rezics/filter';
import { gameTypes } from '../features/catalogue/contract/media-types';
import { admitWorkReleaseCards, editionProperty } from '../features/catalogue/work-release-cards';
import { bestRank } from '../features/pages/reading-values';
import { pageText, spoilerLevel } from '../features/pages/shared';
import { StaleCursorError } from '../library/read-result';
import { subjectHref } from '../subject/subject-href';
import type { BookPosition, GamePosition, FeedDefinition, FeedEntry, FeedSource } from './model';
import { authorPublications, chapterUpdates } from './works-hosted';

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
type Publication = { id: string; type: string; title: string; day: string | undefined; format: string | undefined };
const publicationDate = 'schema:datePublished';
const editionFormat = 'wdt:P437';
const gameRelease = 'wd:Q20631656';
const gameAddon = 'wd:Q209163';
const replaces = 'rezics:releaseSupersedes';
const expands = 'wdt:P8646';
const author = 'schema:author';
const studioRoles = ['schema:publisher', 'wdt:P178'];
const gameKinds = new Set<string>(gameTypes);
const linkLimit = 20;

function workSelection(source: FeedSource, { sources, events }: FeedDefinition) {
  if (source.kind !== 'subject' || (!events.includes('releases') && !events.includes('updates'))) return;
  const types = new Set([source.type, ...(source.types ?? [])]);
  if (sources.includes('books') && literaryReaderType(source.type ?? '', source.types))
    return { kind: 'books' } as const;
  if (sources.includes('games') && gameTypes.some((type) => types.has(type))) return { kind: 'games' } as const;
  if (!source.accountId && !types.has('schema:Person') && !types.has('schema:Organization')) return;
  const books = sources.includes('authors') && events.includes('releases');
  const studio = sources.includes('studios');
  if (books || studio) return { kind: 'credits', books, studio } as const;
}

export function acceptsWork(source: FeedSource, feed: FeedDefinition): boolean {
  return !!workSelection(source, feed);
}

/** Keep calendar precision. A year, an uncertain date or an editorial revision cannot date a release. */
function publicationDay(statements: Statement[] | undefined): string | undefined {
  const dates = bestRank(statements ?? []);
  const date = dates[0];
  if (
    dates.length !== 1 ||
    date?.property.id !== publicationDate ||
    date.value.type !== 'value' ||
    date.qualifiers.length
  )
    return;
  const value = readNativeCalendarDate(date.value.content);
  if (!value?.day || value.year <= 0 || value.year > 9999) return;
  return [
    String(value.year).padStart(4, '0'),
    String(value.month).padStart(2, '0'),
    String(value.day).padStart(2, '0'),
  ].join('-');
}

function formatLabel(statements: Statement[] | undefined, label: (id: string) => string | undefined) {
  const formats = bestRank(statements ?? []);
  const fact = formats[0];
  if (
    formats.length !== 1 ||
    fact?.property.id !== editionFormat ||
    fact.property.data_type !== 'wikibase-item' ||
    fact.value.type !== 'value' ||
    typeof fact.value.content !== 'string' ||
    fact.qualifiers.length
  )
    return;
  return label(fact.value.content)?.trim() || undefined;
}

function bookRelease(type: string, format?: string): FeedEntry['bookRelease'] {
  switch (type) {
    case 'schema:Book':
      return { kind: 'book' };
    case 'schema:BookSeries':
      return { kind: 'series' };
    case 'bf:Instance':
      return { kind: 'edition', ...(format && { format }) };
  }
}

function publication({ subject, related }: SubjectRead, locale: string): Publication {
  return {
    id: subject.id,
    type: subject.type,
    title: pickText(subject.labels, locale, subjectOriginalLanguage(subject.statements)).text,
    day: publicationDay(subject.statements[publicationDate]),
    format:
      subject.type === 'bf:Instance'
        ? formatLabel(subject.statements[editionFormat], (id) => {
            const target = related?.[id];
            if (target && !target.redirect) return pageText(target.labels, locale).text;
          })
        : undefined,
  };
}

function gameUpdate(subject: Subject) {
  if (subject.type !== gameRelease && subject.type !== gameAddon) return false;
  const property = subject.type === gameRelease ? replaces : expands;
  return bestRank(subject.statements[property] ?? []).some(
    ({ value }) => value.type === 'value' && typeof value.content === 'string' && value.content !== subject.id,
  );
}

function hasRelation(subject: Subject, property: string, target: string) {
  return bestRank(subject.statements[property] ?? []).some(
    (statement) =>
      statement.property.id === property &&
      statement.value.type === 'value' &&
      statement.value.content === target &&
      spoilerLevel(statement) === 0,
  );
}

/** Software releases need a disclosed game association before appearing in a studio's games. */
function gameVersion(read: SubjectRead) {
  return bestRank(read.subject.statements[editionProperty] ?? []).some((statement) => {
    if (statement.value.type !== 'value' || typeof statement.value.content !== 'string' || spoilerLevel(statement) > 0)
      return false;
    const work = read.related?.[statement.value.content];
    return !!work?.type && !work.redirect && work.type !== gameRelease && gameKinds.has(work.type);
  });
}

/** The caller supplies an anonymous client. Author and game windows hydrate only the few
 * public Subjects whose credit or replacement status the inverse page alone cannot establish. */
export async function readWorkEntries(
  client: KernelClient,
  source: FeedSource,
  feed: FeedDefinition,
  locale: string,
  signal: AbortSignal,
  onPartial?: () => void,
  position?: BookPosition | GamePosition,
): Promise<{ entries: FeedEntry[]; next: BookPosition | GamePosition | null }> {
  signal.throwIfAborted();
  const selection = workSelection(source, feed);
  if (
    position &&
    (position.source !== positionKey(source.id) ||
      ('versions' in position
        ? selection?.kind !== 'games'
        : selection?.kind !== 'books' || !feed.events.includes('updates')))
  )
    throw new StaleCursorError();
  if (!selection) return { entries: [], next: null };
  const { id } = source;
  let next: BookPosition | GamePosition | null = null;
  const fetch = { cache: 'no-store', credentials: 'omit', redirect: 'manual', signal } as const;
  const entries = new Map<string, FeedEntry>();

  async function optional<T>(request: Promise<T>, fallback: T): Promise<T> {
    try {
      return await request;
    } catch (error) {
      signal.throwIfAborted();
      // A failed continuation must retry the same publication page, without skipping a sibling.
      if (position || !onPartial || error instanceof StaleCursorError) throw error;
      onPartial();
      return fallback;
    }
  }

  function record({ id, type, title, day, format }: Publication, update = false, credits?: FeedEntry['credits']) {
    const event = update ? 'updates' : 'releases';
    if (
      !feed.events.includes(event) ||
      !day ||
      !title.trim() ||
      !readCalendarDate(day)?.day ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      day.startsWith('0000') ||
      Date.parse(day) > Date.now()
    )
      return;
    const key = 'release:' + id;
    const release = !update && bookRelease(type, format);
    entries.set(key, {
      id: key,
      event,
      title,
      at: day,
      href: subjectHref({ id, label: title }, locale).href,
      ...(release && { bookRelease: release }),
      ...(credits ? { credits } : {}),
    });
  }

  async function current(id: string, type: string | undefined) {
    const result = await client.subjects({ id }).get({ query: { language: locale }, fetch });
    if (position && [401, 410].includes(result.status)) throw new StaleCursorError();
    if (result.status === 403 || result.status === 404 || result.status === 308) return;
    if (result.status !== 200 || !result.data) throw new Error('Publication unavailable');
    const { subject } = result.data;
    if (subject.id === id && (!type || subject.type === type)) return result.data;
  }

  async function associated(property: string, type?: string, limit = linkLimit, cursor?: string | null) {
    const result = await client.subjects({ id }).links.get({
      query: { property, language: locale, limit, ...(type ? { type } : {}), ...(cursor ? { cursor } : {}) },
      fetch,
    });
    if (position && [308, 400, 401, 403, 404, 410].includes(result.status)) throw new StaleCursorError();
    if (result.status === 403 || result.status === 404 || result.status === 308) return { rows: [], next: null };
    if (result.status !== 200 || !result.data || !result.data.freshness.caught_up)
      throw new Error('Publication links unavailable');
    const { links, workReleaseCards, next } = result.data;
    if (links.length > limit || (next !== null && (!next || next.length > 8192)) || (result.data.partial && !next))
      throw new Error('Invalid publication page');
    if (cursor && cursor === next) throw new StaleCursorError();
    const cards = workReleaseCards && admitWorkReleaseCards(workReleaseCards, links, id);
    const linked = new Map<string, Publication>();
    for (const row of links) {
      const { assertion, summary } = row;
      if (
        !summary ||
        summary.id !== row.subject ||
        (type && summary.type !== type) ||
        row.property !== property ||
        !assertion ||
        assertion.id !== row.statement ||
        assertion.property.id !== property ||
        assertion.rank === 'deprecated' ||
        assertion.value.type !== 'value' ||
        assertion.value.content !== id ||
        spoilerLevel(assertion) > 0
      )
        continue;
      const fields =
        cards?.state === 'available'
          ? cards.cards.find((card) => card.subject === row.subject && card.membership.id === row.statement)?.fields
          : undefined;
      const field = fields?.[publicationDate];
      const format = fields?.[editionFormat];
      linked.set(summary.id, {
        id: summary.id,
        type: summary.type,
        title: summary.label?.value ?? '',
        day: field?.state === 'available' ? publicationDay(field.statements) : row.date,
        format:
          summary.type === 'bf:Instance' && format?.state === 'available'
            ? formatLabel(format.statements, (id) => format.related[id]?.label?.value)
            : undefined,
      });
    }
    return { rows: [...linked.values()].sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')), next };
  }

  function links(property: string, type?: string) {
    return optional(
      associated(property, type).then((page) => page.rows),
      [],
    );
  }

  async function details(rows: Publication[], limit: number, property: string) {
    const reads = await Promise.all(rows.slice(0, limit).map((row) => optional(current(row.id, row.type), undefined)));
    return reads.flatMap((read) => (read && hasRelation(read.subject, property, id) ? [read] : []));
  }

  async function credited(books: boolean, studio: boolean) {
    const roles = [...(books ? [author] : []), ...(studio ? studioRoles : [])];
    const windows = await Promise.all(
      roles.map(async (property) => {
        const rows = (await links(property)).filter((row) =>
          property === author ? literaryReaderType(row.type) : gameKinds.has(row.type),
        );
        return { property, rows };
      }),
    );
    // Alternate roles before applying the detail budget. One work can carry both studio credits.
    const candidates = new Map<string, { work: Publication; properties: string[] }>();
    for (let index = 0; index < linkLimit; index++) {
      for (const { property, rows } of windows) {
        const work = rows[index];
        if (!work) continue;
        const existing = candidates.get(work.id);
        if (existing) existing.properties.push(property);
        else candidates.set(work.id, { work, properties: [property] });
      }
    }
    const limit = studio ? 8 - roles.length : source.accountId ? 3 : 5;
    await Promise.all(
      [...candidates.values()].slice(0, limit).map(async ({ work, properties }) => {
        const read = await optional(current(work.id, work.type), undefined);
        if (!read || (work.type === gameRelease && !gameVersion(read))) return;
        const credits: FeedEntry['credits'] = properties
          .filter((property) => hasRelation(read.subject, property, id))
          .map((property) =>
            property === author ? 'author' : property === 'schema:publisher' ? 'publisher' : 'developer',
          );
        if (credits.length) record(publication(read, locale), gameUpdate(read.subject), credits);
      }),
    );
  }

  if (selection.kind === 'credits') {
    const [, hosted] = await Promise.all([
      credited(selection.books, selection.studio),
      selection.books && source.accountId
        ? optional(authorPublications(client, source.accountId, locale, signal), [])
        : [],
    ]);
    for (const entry of hosted) entries.set(entry.id, { ...entry, credits: ['author'] });
  } else {
    const read = await current(id, source.type);
    if (!read) {
      if (position) throw new StaleCursorError();
      return { entries: [], next: null };
    }
    const { subject } = read;
    if (!position) record(publication(read, locale), gameUpdate(subject));
    if (selection.kind === 'books') {
      if (position && 'versions' in position) throw new StaleCursorError();
      const series = subject.type === 'schema:BookSeries' || source.types?.includes('schema:BookSeries');
      const instance = subject.type === 'bf:Instance' || source.types?.includes('bf:Instance');
      const updates = feed.events.includes('updates');
      const outstanding = position?.catalogues ?? [];
      const limit = updates ? 2 : linkLimit;
      if (instance && position?.links) throw new StaleCursorError();
      const window = instance
        ? { rows: [], next: null }
        : await optional(
            series
              ? associated('wdt:P179', 'schema:Book', limit, position?.links)
              : associated(editionProperty, 'bf:Instance', limit, position?.links),
            { rows: [], next: null },
          );
      const children = window.rows;
      if (!outstanding.length && feed.events.includes('releases')) {
        for (const row of children) record(row);
        if (series)
          for (const member of await details(
            children.filter((row) => !row.day),
            3,
            'wdt:P179',
          ))
            record(publication(member, locale));
      }
      if (updates) {
        // Drain only unfinished publication pages before advancing the direct membership window.
        // Re-admit every subject from the current link read, never from a supplied continuation.
        const targets = position?.links ? children : [source, ...children];
        const pending = new Map(outstanding.map((item) => [item.subject, item.cursor]));
        const selected = outstanding.length ? targets.filter((target) => pending.has(positionKey(target.id))) : targets;
        if (outstanding.length && selected.length !== outstanding.length) throw new StaleCursorError();
        const chapters = await Promise.all(
          selected.map((target) =>
            optional(chapterUpdates(client, target, locale, signal, pending.get(positionKey(target.id))), {
              entries: [],
              next: null,
            }),
          ),
        );
        const catalogues: BookPosition['catalogues'] = [];
        for (const [index, page] of chapters.entries()) {
          for (const entry of page.entries) if (!entries.has(entry.id)) entries.set(entry.id, entry);
          if (page.next) catalogues.push({ subject: positionKey(selected[index]!.id), cursor: page.next });
        }
        if (catalogues.length || window.next)
          next = {
            source: positionKey(id),
            links: catalogues.length ? (position?.links ?? null) : window.next,
            catalogues,
          };
      }
    } else {
      const property = subject.type === gameRelease ? replaces : editionProperty;
      const showAddons = feed.events.includes('updates') && subject.type !== gameAddon && subject.type !== gameRelease;
      if (position && (!('versions' in position) || (!showAddons && position.addons))) throw new StaleCursorError();
      // Page before filtering by date or supersession. Null means exhausted, undefined means first page.
      const empty = { rows: [], next: null };
      const [versions, addons] = await Promise.all([
        position?.versions === null
          ? empty
          : optional(associated(property, gameRelease, showAddons ? 3 : 5, position?.versions), empty),
        !showAddons || position?.addons === null
          ? empty
          : optional(associated(expands, gameAddon, 2, position?.addons), empty),
      ]);
      for (const addon of addons.rows) record(addon, true);
      const pages = await Promise.all([
        details(versions.rows, 5, property),
        details(addons.rows.filter((row) => !row.day), 2, expands),
      ]);
      if (versions.next || addons.next)
        next = { source: positionKey(id), versions: versions.next, addons: addons.next };
      for (const version of pages.flat()) record(publication(version, locale), gameUpdate(version.subject));
    }
  }
  return {
    entries: [...entries.values()].sort(
      (left, right) => Date.parse(right.at) - Date.parse(left.at) || left.id.localeCompare(right.id),
    ),
    next,
  };
}
