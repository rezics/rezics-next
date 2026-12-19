import type { KernelClient, SubjectRead } from '@rezics/client';
import { literaryReaderType, pickText, subjectOriginalLanguage } from '@rezics/composition';
import { readCalendarDate, readNativeCalendarDate } from '@rezics/filter';
import { gameTypes } from '../features/catalogue/game-profile';
import { selectedStatements } from '../features/catalogue/release-fidelity/model';
import { admitWorkReleaseCards, editionProperty } from '../features/catalogue/work-release-cards';
import { spoilerLevel } from '../features/pages/shared';
import { subjectHref } from '../subject/subject-href';
import type { FeedDefinition, FeedEntry, FeedSource } from './model';
import { authorPublications, chapterUpdates } from './works-hosted';

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
type Publication = { id: string; type: string; title: string; day: string | undefined };
const publicationDate = 'schema:datePublished';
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
  const dates = selectedStatements(statements);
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

function publication(subject: Subject, locale: string): Publication {
  return {
    id: subject.id,
    type: subject.type,
    title: pickText(subject.labels, locale, subjectOriginalLanguage(subject.statements)).text,
    day: publicationDay(subject.statements[publicationDate]),
  };
}

function gameUpdate(subject: Subject) {
  if (subject.type !== gameRelease && subject.type !== gameAddon) return false;
  const property = subject.type === gameRelease ? replaces : expands;
  return selectedStatements(subject.statements[property]).some(
    ({ value }) => value.type === 'value' && typeof value.content === 'string' && value.content !== subject.id,
  );
}

function hasRelation(subject: Subject, property: string, target: string) {
  return selectedStatements(subject.statements[property]).some(
    (statement) =>
      statement.property.id === property &&
      statement.value.type === 'value' &&
      statement.value.content === target &&
      spoilerLevel(statement) === 0,
  );
}

/** Software releases need a disclosed game association before appearing in a studio's games. */
function gameVersion(read: SubjectRead) {
  return selectedStatements(read.subject.statements[editionProperty]).some((statement) => {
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
): Promise<FeedEntry[]> {
  signal.throwIfAborted();
  const selection = workSelection(source, feed);
  if (!selection) return [];
  const { id } = source;
  const fetch = { cache: 'no-store', credentials: 'omit', redirect: 'manual', signal } as const;
  const entries = new Map<string, FeedEntry>();

  async function optional<T>(request: Promise<T>, fallback: T): Promise<T> {
    try {
      return await request;
    } catch (error) {
      signal.throwIfAborted();
      if (!onPartial) throw error;
      onPartial();
      return fallback;
    }
  }

  function record({ id, title, day }: Publication, update = false, credits?: FeedEntry['credits']) {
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
    entries.set(key, {
      id: key,
      event,
      title,
      at: day,
      href: subjectHref({ id, label: title }, locale).href,
      ...(credits ? { credits } : {}),
    });
  }

  async function current(id: string, type: string | undefined) {
    const result = await client.subjects({ id }).get({ query: { language: locale }, fetch });
    if (result.status === 403 || result.status === 404 || result.status === 308) return;
    if (result.status !== 200 || !result.data) throw new Error('Publication unavailable');
    const { subject } = result.data;
    if (subject.id === id && (!type || subject.type === type)) return result.data;
  }

  async function associated(property: string, type?: string): Promise<Publication[]> {
    const result = await client.subjects({ id }).links.get({
      query: { property, language: locale, limit: linkLimit, ...(type ? { type } : {}) },
      fetch,
    });
    if (result.status === 403 || result.status === 404 || result.status === 308) return [];
    if (result.status !== 200 || !result.data || !result.data.freshness.caught_up)
      throw new Error('Publication links unavailable');
    const { links, workReleaseCards } = result.data;
    const cards = workReleaseCards && admitWorkReleaseCards(workReleaseCards, links, id);
    const linked = new Map<string, Publication>();
    for (const row of links.slice(0, linkLimit)) {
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
      const field =
        cards?.state === 'available'
          ? cards.cards.find((card) => card.subject === row.subject && card.membership.id === row.statement)?.fields[
              publicationDate
            ]
          : undefined;
      linked.set(summary.id, {
        id: summary.id,
        type: summary.type,
        title: summary.label?.value ?? '',
        day: field?.state === 'available' ? publicationDay(field.statements) : row.date,
      });
    }
    return [...linked.values()].sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''));
  }

  function links(property: string, type?: string) {
    return optional(associated(property, type), []);
  }

  async function details(rows: Publication[], limit: number, property: string) {
    const reads = await Promise.all(rows.slice(0, limit).map((row) => optional(current(row.id, row.type), undefined)));
    return reads.flatMap((read) => (read && hasRelation(read.subject, property, id) ? [read.subject] : []));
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
        if (credits.length) record(publication(read.subject, locale), gameUpdate(read.subject), credits);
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
    const subject = (await current(id, source.type))?.subject;
    if (!subject) return [];
    record(publication(subject, locale), gameUpdate(subject));
    if (selection.kind === 'books') {
      const series = subject.type === 'schema:BookSeries';
      const children = series
        ? await links('wdt:P179', 'schema:Book')
        : subject.type === 'bf:Instance'
          ? []
          : await links(editionProperty, 'bf:Instance');
      if (feed.events.includes('releases')) {
        for (const row of children) record(row);
        if (series)
          for (const member of await details(
            children.filter((row) => !row.day),
            3,
            'wdt:P179',
          ))
            record(publication(member, locale));
      }
      if (feed.events.includes('updates')) {
        const ids = [id, ...children.slice(0, 2).map((row) => row.id)];
        const chapters = await Promise.all(
          ids.map((target) => optional(chapterUpdates(client, target, locale, signal), [])),
        );
        for (const entry of chapters.flat()) if (!entries.has(entry.id)) entries.set(entry.id, entry);
      }
    } else {
      const property = subject.type === gameRelease ? replaces : editionProperty;
      const showAddons = feed.events.includes('updates') && subject.type !== gameAddon && subject.type !== gameRelease;
      const [versions, addons] = await Promise.all([
        links(property, gameRelease),
        showAddons ? links(expands, gameAddon) : [],
      ]);
      for (const addon of addons) record(addon, true);
      // Leave room for a dated add-on whose relation summary lacks a publication day.
      const missing = addons.filter((row) => !row.day);
      const reserve = missing.length ? Math.min(missing.length, Math.max(1, 5 - versions.length)) : 0;
      const pages = await Promise.all([details(versions, 5 - reserve, property), details(missing, reserve, expands)]);
      for (const version of pages.flat()) record(publication(version, locale), gameUpdate(version));
    }
  }
  return [...entries.values()].sort(
    (left, right) => Date.parse(right.at) - Date.parse(left.at) || left.id.localeCompare(right.id),
  );
}
