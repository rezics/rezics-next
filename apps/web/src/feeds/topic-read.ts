import type { KernelClient } from '@rezics/client';
import { parseBookSelection, pickText, planReads, platformRegistry } from '@rezics/composition';
import { zoneLists, zoneListName } from './zone-lists';
import { nativeTypeListPage } from '../features/pages/type-list-page-admission';
import { isCatalogueHit, readDiscovery, type CatalogueSearchPage } from '../search/discovery';
import { bookCatalogueSearchRequest, discoveryRequest } from '../search/search-request';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { readSearchOutcome } from '../search/search-recovery';
import { facetRequest, readFacetPage } from '../search/refinement/request';
import type { SearchLoaderDeps } from '../search/search-params';
import { interestLabel } from './interest-label';
import { appliesBookFilters, validZoneCursor } from '../zones/visit';
import type { ReceivedZonePage } from '../zones/receive';
import { readZonePage } from '../zones/zone-read';
import {
  bookFacetProperties,
  bookFacetSize,
  bookSearch,
  catalogueSearch,
  topicSelection,
  zoneListSelection,
  type ZoneList,
  type BookFacet,
  type BookFacets,
  type CatalogueQuery,
  type TopicBook,
  type TopicPage,
  type TopicQuery,
  type TopicZone,
} from './topics';

type Reader = {
  client: KernelClient;
  authorization?: string;
  locale: string;
  signal: AbortSignal;
  kernelSession?: string;
};

export function zoneTopicPage(
  page: ReceivedZonePage,
  zone: TopicZone,
  terms: TopicQuery['terms'] | undefined,
  locale: string,
): TopicPage {
  const unavailable = { state: 'unavailable' } as const;
  const sourceList = zoneLists(page).get(zone.node);
  if (
    !sourceList ||
    page.zone.id !== zone.id ||
    (page.alias ?? sourceList.zone.route) !== zone.route ||
    sourceList.zone.group !== zone.group
  )
    return { state: 'denied' };
  const { list } = sourceList;
  const primaryRoute = sourceList.zone.route;
  if (
    terms &&
    (list.props.paged !== true ||
      !Array.isArray(list.props.types) ||
      list.props.types.length !== 1 ||
      list.props.types[0] !== 'schema:Book')
  )
    return unavailable;
  // The page may have several lists and some may share a read. Only the requested node can supply this window.
  const plan = planReads(platformRegistry, page.document, { subject: null });
  const key = plan.nodes[zone.node];
  if (!key) return unavailable;
  const slot = page.reads[key];
  const read = plan.reads[key];
  if (read?.kind !== 'search') return unavailable;
  if (terms) {
    if (!terms.length) return unavailable;
    const selected = parseBookSelection(topicSelection(zone, terms)).filters;
    if (!selected || !appliesBookFilters(read.body.filter, selected)) return unavailable;
  }
  if (slot?.status === 401 || slot?.status === 403 || slot?.status === 404 || slot?.status === 204)
    return { state: 'denied' };
  if (slot?.status === 202) return { state: 'preparing' };
  if (slot?.status !== 200) return unavailable;
  const result = nativeTypeListPage(read, slot.body, list.props);
  if (!result || (result.next !== null && !validZoneCursor(result.next))) return unavailable;
  const books: TopicBook[] = [];
  for (const row of result.subjects) {
    const label = row.summary?.label;
    const fallback =
      label && typeof label !== 'string' && row.labels[label.language] === label.value ? label.language : undefined;
    const title = pickText(row.labels, locale, fallback);
    const { context } = row.catalogue;
    if (!context.target && terms) continue;
    const authors =
      context.state === 'ready'
        ? context.creators
            .filter(({ property }) => property === 'schema:author')
            .map(({ name }) => pickText(name, locale).text)
            .filter(Boolean)
        : [];
    books.push({
      id: row.id,
      type: row.type,
      ...(!context.target ? { withheldTarget: true as const } : {}),
      ...(authors.length || context.state !== 'ready'
        ? credit(authors, locale)
        : { medium: pickText(context.medium, locale).text }),
      title: title.text,
      ...(title.lang ? { language: title.lang } : {}),
      summary: row.summary,
    });
  }
  const source = zoneListName(page, list, locale);
  return { state: 'ready', books, next: result.next, source, primaryRoute };
}

export async function readTopic(
  reader: Reader,
  query: TopicQuery | ZoneList,
  cursor?: string,
  revision?: string,
): Promise<TopicPage> {
  const { client, locale, authorization, signal } = reader;
  const { zone } = query;
  const terms = 'terms' in query ? query.terms : undefined;
  if (zone) {
    const selection = terms ? topicSelection(zone, terms) : zoneListSelection(zone);
    const outcome = await readZonePage(
      client,
      zone.id,
      {
        target: { route: zone.route },
        languages: [locale],
        ...(selection ? { selection } : {}),
      },
      {
        ...(authorization ? { authorization, session: true } : {}),
        ...(reader.kernelSession ? { kernelSession: reader.kernelSession } : {}),
        ...(cursor ? { cursor } : {}),
        signal,
      },
    );
    if (outcome.cursorRestarted) return { state: 'restart' };
    if (outcome.kind === 'preparing')
      return { state: 'preparing', ...(outcome.cursor ? { cursor: outcome.cursor } : {}) };
    if (outcome.kind !== 'page') return { state: outcome.kind === 'missing' ? 'denied' : 'unavailable' };
    if (revision && outcome.page.zone.revision !== revision) return { state: 'unavailable' };
    return zoneTopicPage(outcome.page, zone, terms, locale);
  }

  if (!authorization || !terms?.length) return { state: 'denied' };
  return readFilteredBooks(reader, bookSearch(terms, locale, cursor));
}

type Facts = CatalogueSearchPage['subjects'][number]['facts'];

function authorCredit(facts: Facts, locale: string) {
  const names = (facts?.['schema:author'] ?? []).flatMap((fact) => {
    if (fact.kind !== 'item') return [];
    const name = pickText(fact.labels, locale).text;
    return name ? [name] : [];
  });
  return credit(names, locale);
}

function credit(names: string[], locale: string) {
  return names.length ? { author: new Intl.ListFormat(locale, { style: 'short' }).format(names) } : {};
}

function bookFacet(property: BookFacet['property'], concept: string, labels: Record<string, string>, locale: string) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(concept)) return;
  const label = interestLabel(pickText(labels, locale).text);
  if (label) return { property, concept, label };
}

/** One native page for each visible selection. Never fetch extra books to fill a sparse preview. */
async function readFilteredBooks(
  { locale, client, authorization, signal }: Reader,
  state: SearchLoaderDeps,
): Promise<TopicPage> {
  const request = discoveryRequest(state, [locale]);
  let retryAt: number | undefined;
  let limited = false;
  const { discovery } = await readDiscovery({ ...request, spoilerThreshold: 0 }, async (body) => {
    const response = await client.subjects.$search.post(body, {
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
    });
    limited = response.status === 429;
    retryAt = parseRetryAfterDeadline(response.response?.headers.get('retry-after') ?? null, Date.now());
    return response;
  });
  if (discovery.status !== 'ready') {
    if (limited) return { state: 'limited', retryAt };
    switch (discovery.status) {
      case 'not-ready':
      case 'preparing':
        return { state: 'preparing', retryAt };
      case 'restart':
        return { state: 'restart', retryAt };
      case 'unsupported':
        return { state: 'unsupported' };
      case 'closed':
      case 'denied':
        return { state: 'denied' };
      default:
        return { state: 'unavailable', retryAt };
    }
  }
  const books: TopicBook[] = [];
  for (const hit of discovery.page.hits) {
    if (
      !isCatalogueHit(hit) ||
      hit.key.kind !== 'schema:Book' ||
      hit.key.id !== hit.summary.value.id ||
      hit.summary.value.type !== 'schema:Book'
    )
      return { state: 'unavailable' };
    const summary = hit.summary.value;
    books.push({
      id: summary.id,
      title: summary.label?.value ?? '',
      ...authorCredit(hit.facts, locale),
      ...(summary.label?.language ? { language: summary.label.language } : {}),
      summary,
    });
  }
  return { state: 'ready', books, next: discovery.page.next };
}

export async function readCataloguePreview(
  reader: Reader,
  query: CatalogueQuery,
  language = reader.locale,
  cursor?: string,
): Promise<TopicPage> {
  const { client, locale, signal } = reader;
  const state = catalogueSearch(query, language);
  if (query.kind !== 'all' && query.kind !== 'text') return readFilteredBooks(reader, state);
  const request = bookCatalogueSearchRequest({ ...state, cursor }, [locale])!;
  // An exact Type has no statement or spoiler predicate. Keep the same public shape as Catalogue.
  // The broad preview samples ID order. Search keeps its ordinary title order.
  const outcome = await readSearchOutcome(
    query.kind === 'all' ? { ...request, sort: 'id' } : request,
    (body) =>
      client.subjects.$search.post(body, {
        fetch: { signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
      }),
    signal,
  );
  if (!outcome.result) {
    const { recovery } = outcome;
    const status = recovery.status;
    const retryAt = 'retryAt' in recovery ? recovery.retryAt : undefined;
    const problem = 'problem' in recovery ? recovery.problem : undefined;
    if (problem?.code === 'rate_limited' || problem?.status === 429) return { state: 'limited', retryAt };
    if (status === 'invalid' && problem?.code === 'unsupported_query') return { state: 'unsupported' };
    if (status === 'closed' || status === 'denied') return { state: 'denied' };
    if (
      cursor &&
      (status === 'restart' || status === 'invalid-cursor' || status === 'exhausted' || status === 'sparse')
    )
      return { state: 'restart', retryAt };
    return {
      state: status === 'index-not-ready' || status === 'source-not-ready' ? 'preparing' : 'unavailable',
      retryAt,
    };
  }
  const books: TopicBook[] = [];
  for (const { id, type, summary, facts } of outcome.result.subjects) {
    if (type !== 'schema:Book' || (summary && (summary.id !== id || summary.type !== type)))
      return { state: 'unavailable' };
    if (!summary) continue;
    // Only this unprojected public ID opening supplies optional direct Concept witnesses.
    const sampleTopics =
      query.kind === 'all' && !cursor && facts
        ? bookFacetProperties.flatMap((property) => {
            const item = facts[property]?.[0];
            return item?.kind === 'item' ? (bookFacet(property, item.id, item.labels, language) ?? []) : [];
          })
        : [];
    books.push({
      id,
      title: summary.label?.value ?? '',
      ...(summary.label?.language ? { language: summary.label.language } : {}),
      ...authorCredit(facts, locale),
      ...(sampleTopics.length && { sampleTopics }),
      summary,
    });
  }
  return { state: 'ready', books, next: outcome.result.next };
}

/** The native facet page identifies Concepts but does not supply scheme membership. */
export async function readBookFacets(
  { client, locale, signal }: Reader,
  only?: BookFacet['property'],
): Promise<BookFacets> {
  const request = facetRequest(
    { filter: { type: { in: ['schema:Book'] } }, languages: [locale] },
    (only ? [only] : bookFacetProperties).map((property) => ({ property, size: bookFacetSize })),
  );
  const result = await readFacetPage(request, (body) =>
    client.subjects.$facets.post(body, {
      fetch: { signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
    }),
  );
  if (result.status !== 'ready') {
    if (result.httpStatus === 429) return { state: 'limited', retryAt: result.retryAt };
    if (result.status === 'refused' || result.status === 'withheld') return { state: 'denied' };
    return { state: result.status === 'preparing' ? 'preparing' : 'unavailable', retryAt: result.retryAt };
  }
  const terms: BookFacet[] = [];
  for (let index = 0; index < bookFacetSize; index++) {
    for (const { property, values } of result.page.facets) {
      const item = values[index];
      if (!item || (property !== 'schema:keywords' && property !== 'schema:genre')) continue;
      const term = bookFacet(property, item.value, item.labels, locale);
      if (term) terms.push(term);
    }
  }
  return { state: 'ready', facets: terms };
}
