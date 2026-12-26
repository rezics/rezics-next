import type { KernelClient } from '@rezics/client';
import {
  parseBookSelection,
  pickText,
  pickZoneName,
  planReads,
  platformRegistry,
  walkStructuralContent,
} from '@rezics/composition';
import { pageText } from '../features/pages/shared';
import { nativeTypeListPage } from '../features/pages/type-list-page-admission';
import { isCatalogueHit, readDiscovery, type CatalogueSearchPage } from '../search/discovery';
import { bookCatalogueSearchRequest, discoveryRequest } from '../search/search-request';
import { readSearchOutcome } from '../search/search-recovery';
import { facetRequest, readFacetPage } from '../search/refinement/request';
import type { SearchLoaderDeps } from '../search/search-params';
import { interestLabel } from './interest-label';
import { appliesBookFilters, validZoneCursor } from '../zones/visit';
import type { ReceivedZonePage } from '../zones/receive';
import { readZonePage } from '../zones/zone-read';
import {
  bookSearch,
  catalogueSearch,
  topicSelection,
  type BookFacet,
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

function zoneTopicPage(page: ReceivedZonePage, zone: TopicZone, terms: TopicQuery['terms'], locale: string): TopicPage {
  const unavailable = { state: 'unavailable' } as const;
  const primaryRoute = page.template.key;
  if (
    page.zone.id !== zone.id ||
    page.template.scope !== 'route' ||
    primaryRoute === null ||
    (page.alias ?? primaryRoute) !== zone.route ||
    !page.zone.navigation.some(({ route }) => route === primaryRoute)
  )
    return unavailable;
  const nodes = [...walkStructuralContent(platformRegistry, page.document.content)];
  const list = nodes.find(({ props }) => props.id === zone.node);
  const group = nodes.find(
    ({ type, props }) =>
      type === 'BookTabs' &&
      Array.isArray(props.children) &&
      props.children.some((item) => item.props.id === zone.node),
  );
  if (
    list?.type !== 'TypeList' ||
    list.props.paged !== true ||
    list.props.geo !== undefined ||
    !Array.isArray(list.props.types) ||
    list.props.types.length !== 1 ||
    list.props.types[0] !== 'schema:Book' ||
    group?.props.id !== zone.group ||
    (group && group.props.active !== zone.node)
  )
    return unavailable;
  // The page may have several lists and some may share a read. Only the requested node can supply this window.
  const plan = planReads(platformRegistry, page.document, { subject: null });
  const key = plan.nodes[zone.node];
  if (!key) return unavailable;
  const slot = page.reads[key];
  const read = plan.reads[key];
  const selected = parseBookSelection(topicSelection(zone, terms)).filters;
  if (!selected || read?.kind !== 'search' || !appliesBookFilters(read.body.filter, selected)) return unavailable;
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
    if (!context.target) continue;
    const authors =
      context.state === 'ready'
        ? context.creators
            .filter(({ property }) => property === 'schema:author')
            .map(({ name }) => pickText(name, locale).text)
            .filter(Boolean)
        : [];
    books.push({
      id: row.id,
      ...credit(authors, locale),
      title: title.text,
      ...(title.lang ? { language: title.lang } : {}),
      summary: row.summary,
    });
  }
  const source = [pickZoneName(page.zone, locale).text, pageText(list.props.title, locale).text]
    .filter(Boolean)
    .join(' · ');
  return { state: 'ready', books, next: result.next, source, primaryRoute };
}

export async function readTopic(
  reader: Reader,
  { zone, terms }: TopicQuery,
  cursor?: string,
  revision?: string,
): Promise<TopicPage> {
  const { client, locale, authorization, signal } = reader;
  if (zone) {
    const outcome = await readZonePage(
      client,
      zone.id,
      {
        target: { route: zone.route },
        languages: [locale],
        selection: topicSelection(zone, terms),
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

  if (!authorization) return { state: 'denied' };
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

/** One native page for each visible selection. Never fetch extra books to fill a sparse preview. */
async function readFilteredBooks(
  { locale, client, authorization, signal }: Reader,
  state: SearchLoaderDeps,
): Promise<TopicPage> {
  const request = discoveryRequest(state, [locale]);
  const { discovery } = await readDiscovery({ ...request, spoilerThreshold: 0 }, (body) =>
    client.subjects.$search.post(body, {
      ...(authorization ? { headers: { authorization } } : {}),
      fetch: { signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
    }),
  );
  if (discovery.status !== 'ready') {
    switch (discovery.status) {
      case 'not-ready':
      case 'preparing':
        return { state: 'preparing' };
      case 'restart':
        return { state: 'restart' };
      case 'closed':
      case 'denied':
        return { state: 'denied' };
      default:
        return { state: 'unavailable' };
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
): Promise<TopicPage> {
  const { client, locale, signal } = reader;
  const state = catalogueSearch(query, language);
  if (query.kind !== 'all') return readFilteredBooks(reader, state);
  const request = bookCatalogueSearchRequest(state, [locale])!;
  const outcome = await readSearchOutcome(
    { ...request, spoilerThreshold: 0 },
    (body) =>
      client.subjects.$search.post(body, {
        fetch: { signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
      }),
    signal,
  );
  if (!outcome.result) {
    const status = outcome.recovery.status;
    if (status === 'closed' || status === 'denied') return { state: 'denied' };
    return { state: status === 'index-not-ready' || status === 'source-not-ready' ? 'preparing' : 'unavailable' };
  }
  const books: TopicBook[] = [];
  for (const { id, type, summary, facts } of outcome.result.subjects) {
    if (type !== 'schema:Book') return { state: 'unavailable' };
    if (!summary) continue;
    books.push({
      id,
      title: summary.label?.value ?? '',
      ...(summary.label?.language ? { language: summary.label.language } : {}),
      ...authorCredit(facts, locale),
      summary,
    });
  }
  return { state: 'ready', books, next: outcome.result.next };
}

/** The native facet page identifies Concepts but does not supply scheme membership. */
export async function readBookFacets({ client, locale, signal }: Reader): Promise<BookFacet[] | null> {
  const request = facetRequest({ filter: { type: { in: ['schema:Book'] } }, languages: [locale] }, [
    { property: 'schema:keywords', size: 8 },
    { property: 'schema:genre', size: 8 },
  ]);
  const result = await readFacetPage(request, (body) =>
    client.subjects.$facets.post(body, {
      fetch: { signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
    }),
  );
  if (result.status !== 'ready') return null;
  const terms: BookFacet[] = [];
  for (let index = 0; index < 8; index++) {
    for (const { property, values } of result.page.facets) {
      const item = values[index];
      if (!item || (property !== 'schema:keywords' && property !== 'schema:genre')) continue;
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.value)) continue;
      const label = interestLabel(pickText(item.labels, locale).text);
      if (label) terms.push({ property, concept: item.value, label });
    }
  }
  return terms;
}
