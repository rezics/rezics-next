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
import { isCatalogueHit, readDiscovery } from '../search/discovery';
import { discoveryRequest } from '../search/search-request';
import { appliesBookFilters, validZoneCursor } from '../zones/visit';
import type { ReceivedZonePage } from '../zones/receive';
import { readZonePage } from '../zones/zone-read';
import { bookSearch, topicSelection, type TopicBook, type TopicPage, type TopicQuery, type TopicZone } from './topics';

type Reader = {
  client: KernelClient;
  authorization: string;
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
    books.push({
      id: row.id,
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
        authorization,
        session: true,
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

  const request = discoveryRequest(bookSearch(terms, locale, cursor), [locale]);
  const { discovery } = await readDiscovery({ ...request, spoilerThreshold: 0 }, (body) =>
    client.subjects.$search.post(body, { headers: { authorization }, fetch: { signal, cache: 'no-store' } }),
  );
  if (discovery.status !== 'ready') {
    switch (discovery.status) {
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
      ...(summary.label?.language ? { language: summary.label.language } : {}),
      summary,
    });
  }
  return { state: 'ready', books, next: discovery.page.next };
}
