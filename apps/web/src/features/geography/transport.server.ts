import { shortenIdentifier } from '@rezics/ui/short-identifier';
import {
  geoBatchGet,
  geoPlaceGet,
  geoQuery,
  geoSearchClusters,
  geoZoneClusters,
  isPlatformClosedError,
  zoneReadPage,
  type GeoScopedClusterResult,
  type KernelClient,
} from '@rezics/client';
import { env } from 'cloudflare:workers';
import { typeListGeoMatch } from '@rezics/composition';
import type { GeoClusterPage, GeoLocation, GeoScopedClusterRequest, GeoSearchCriteria } from '@rezics/geo-contract';
import { kernelClient, type SessionEnv } from '../../kernel/client';
import { requestLanguages } from '../../kernel/languages';
import { parseRetryAfterDeadline } from '../../kernel/retry-after';
import { realmSearchRequest } from '../../search/search-request';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { geoAreaCursorLimit, hasAreaBoundary } from './model';
import type { GeoArea, GeoDetails, GeoLayer, GeoPage, GeoQuery, GeoReply, GeoRow, GeoSource } from './model';
import { readGeoSearchVisit } from './search-handoff';
import type { GeoClusterReply } from './use-scoped-geo-clusters';
import type { WebGeoRequest, WebGeoResult } from './transport';

type SearchBody = ReturnType<typeof realmSearchRequest> & {
  geo: GeoSearchCriteria;
};

type GeoFailure = Exclude<GeoReply<never>, { state: 'ready' }>;
type ConcreteLayer = Exclude<GeoLayer, 'all' | 'other'>;
type Read = {
  authorization: string;
  client: KernelClient;
  locale: string;
  fetch: { signal: AbortSignal; cache: 'no-store'; redirect: 'manual' };
};

const unavailable = { state: 'unavailable' } as const;
const denied = { state: 'denied' } as const;
const emptyPage: GeoPage = { items: [], next: null };
const layerTypes: Record<ConcreteLayer, string[]> = {
  cities: ['schema:City'],
  areas: ['schema:AdministrativeArea', 'schema:Country'],
  places: ['schema:Place', 'schema:MusicVenue'],
  events: ['schema:Event', 'schema:MusicEvent'],
};
const concreteLayers: readonly ConcreteLayer[] = ['cities', 'areas', 'places', 'events'];
const pageSize = 30;

function ready<Data>(data: Data): GeoReply<Data> {
  return { state: 'ready', data };
}

function failed(status: unknown): GeoFailure {
  return status === 401 || status === 403 ? denied : unavailable;
}

function pageFailure(status: number, cursor: string | undefined): GeoFailure {
  if (cursor && (status === 400 || status === 409)) return { state: 'unavailable', restart: true };
  return failed(status);
}

function displayLayer(type: string): GeoRow['kind'] {
  return concreteLayers.find((layer) => layerTypes[layer].includes(type)) ?? 'other';
}

function mapRow(location: GeoLocation, distanceMeters?: number): GeoRow | undefined {
  if (!location.subject) return;
  return {
    id: location.versionId,
    subjectId: location.subjectId,
    label: location.subject.label || shortenIdentifier(location.subjectId),
    kind: displayLayer(location.subject.type),
    areaBoundary: hasAreaBoundary(location.subject.type, location.geometry),
    geometry: location.geometry,
    accuracyMeters: location.accuracyMeters,
    ...(distanceMeters === undefined ? {} : { distanceMeters }),
  };
}

async function readBatch(read: Read, subjectIds: string[]): Promise<GeoReply<Map<string, GeoLocation>>> {
  const response = await geoBatchGet(read.client, { subjectIds }, { fetch: read.fetch });
  if (response.status !== 200 || !response.data) return failed(response.status);
  const byId = new Map(response.data.locations.map((location) => [location.subjectId, location]));
  if (byId.size !== response.data.locations.length || [...byId.keys()].some((id) => !subjectIds.includes(id)))
    return unavailable;
  return ready(byId);
}

async function readExact(read: Read, subjectId: string): Promise<GeoReply<GeoLocation | undefined>> {
  const result = await readBatch(read, [subjectId]);
  return result.state === 'ready' ? ready(result.data.get(subjectId)) : result;
}

async function checkZoneSubject(
  read: Read,
  zone: string | undefined,
  subjectId: string,
): Promise<GeoFailure | undefined> {
  if (!zone) return;
  const response = await zoneReadPage(read.client, zone).post(
    { target: { subject: subjectId }, languages: [read.locale] },
    { fetch: read.fetch },
  );
  if (response.status === 404) return denied;
  if (response.status !== 200 || !response.data) return failed(response.status);
  if (!('zone' in response.data) || response.data.zone.id !== zone || response.data.subject !== subjectId)
    return unavailable;
}

async function readFeatures(read: Read, query: GeoQuery): Promise<GeoReply<GeoPage>> {
  const response = await geoQuery(
    read.client,
    { window: query.window, mode: 'features', limit: pageSize, ...(query.cursor ? { cursor: query.cursor } : {}) },
    { fetch: read.fetch },
  );
  if (response.status !== 200 || !response.data) return pageFailure(response.status, query.cursor);
  const items: GeoRow[] = [];
  for (const item of response.data.items) {
    if (item.kind !== 'feature') return unavailable;
    const row = mapRow(item.location, item.distanceMeters);
    if (!row) return unavailable;
    items.push(row);
  }
  return ready({ items, next: response.data.next });
}

function layerFilter(layer: GeoLayer | undefined) {
  if (!layer || layer === 'all') return;
  if (layer === 'other') return { not: { type: { in: concreteLayers.flatMap((kind) => layerTypes[kind]) } } };
  return { type: { in: layerTypes[layer] } };
}

function geographicSearchRequest(read: Read, query: GeoQuery): SearchBody | undefined {
  if (query.searchVisit !== undefined) {
    const visit = readGeoSearchVisit(query.searchVisit);
    if (!visit?.geo) return;
    return { ...realmSearchRequest({ ...visit, cursor: query.cursor }, requestLanguages(read.locale)), geo: visit.geo };
  }
  const { area, layer, q, subject, zone } = query.search;
  if (subject || zone || (!area && !q && (!layer || layer === 'all'))) return;

  const filter = layerFilter(layer);
  const window = area ? { kind: 'administrativeArea' as const, subjectId: area } : query.window;
  return {
    geo: { window },
    languages: [read.locale],
    limit: pageSize,
    ...(filter ? { filter } : {}),
    ...(q ? { text: q } : {}),
    ...(window.kind === 'radius' ? { sort: 'distance' as const } : {}),
    ...(query.cursor ? { cursor: query.cursor } : {}),
  };
}

function validClusterPage(page: GeoClusterPage | null): page is GeoClusterPage {
  if (
    !page ||
    !Array.isArray(page.items) ||
    page.items.length > 100 ||
    (page.next !== null && (typeof page.next !== 'string' || page.next.length === 0))
  )
    return false;
  const cells = new Set<string>();
  for (const cluster of page.items) {
    if (
      cluster?.kind !== 'cluster' ||
      typeof cluster.cellId !== 'string' ||
      !cluster.cellId ||
      cells.has(cluster.cellId) ||
      !Number.isSafeInteger(cluster.count) ||
      cluster.count < 1 ||
      !Array.isArray(cluster.center) ||
      cluster.center.length !== 2
    )
      return false;
    const [longitude, latitude] = cluster.center;
    if (
      !Number.isFinite(longitude) ||
      Math.abs(longitude) > 180 ||
      !Number.isFinite(latitude) ||
      Math.abs(latitude) > 90
    )
      return false;
    cells.add(cluster.cellId);
  }
  return true;
}

function receiveClusters(response: GeoScopedClusterResult): GeoClusterReply {
  if (response.status === 200 && validClusterPage(response.data)) return ready(response.data);
  if (response.status === 503) {
    const now = Date.now();
    const retryAt = parseRetryAfterDeadline(
      response.headers?.get('retry-after') ?? response.response?.headers.get('retry-after') ?? null,
      now,
    );
    if (retryAt !== undefined && retryAt - now <= 30_000)
      return { state: 'preparing', retryAfterMs: Math.max(250, retryAt - now) };
  }
  return failed(response.status);
}

async function readScopedSearchClusters(
  read: Read,
  query: GeoQuery,
  criteria: GeoScopedClusterRequest,
): Promise<GeoClusterReply> {
  const search = geographicSearchRequest(read, query);
  if (!search || query.cursor !== undefined || query.window.kind !== 'viewport') return unavailable;
  const { geo, filter, text, sort, languages, spoilerThreshold } = search;
  const body = {
    geo,
    geoClusters: criteria,
    ...(filter !== undefined ? { filter } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(sort !== undefined ? { sort } : {}),
    ...(languages !== undefined ? { languages } : {}),
    ...(spoilerThreshold !== undefined ? { spoilerThreshold } : {}),
  };
  return receiveClusters(await geoSearchClusters(read.client, body, { fetch: read.fetch }));
}

async function readScopedZoneClusters(
  read: Read,
  input: Extract<WebGeoRequest, { kind: 'zone-clusters' }>,
): Promise<GeoClusterReply> {
  return receiveClusters(
    await geoZoneClusters(
      read.client,
      input.zone,
      { target: input.target, languages: [read.locale], geoClusters: input.criteria },
      { fetch: read.fetch, headers: { authorization: read.authorization, 'if-match': JSON.stringify(input.revision) } },
    ),
  );
}

async function readSearchFeatures(read: Read, body: SearchBody): Promise<GeoReply<GeoPage>> {
  const response = await read.client.subjects.$search.post(body, { fetch: read.fetch });
  if (response.status !== 200 || !response.data || !('subjects' in response.data))
    return pageFailure(response.status, body.cursor);
  const { subjects, next } = response.data;
  const subjectIds = subjects.map(({ id }) => id);
  if (!subjectIds.length) return ready({ items: [], next });
  if (subjectIds.length > (body.limit ?? pageSize) || new Set(subjectIds).size !== subjectIds.length)
    return unavailable;
  const locations = await readBatch(read, subjectIds);
  if (locations.state !== 'ready') return locations;
  const items: GeoRow[] = [];
  // Preserve Search order and its opaque cursor. A stale join retires the page.
  for (const subject of subjects) {
    const location = locations.data.get(subject.id);
    const pin = typeListGeoMatch('geo' in subject ? subject.geo : undefined);
    if (!location || location.subject?.type !== subject.type || location.versionId !== pin?.versionId)
      return unavailable;
    const row = mapRow(location, pin.distanceMeters);
    if (!row) return unavailable;
    items.push(row);
  }
  return ready({ items, next });
}

async function readPage(read: Read, query: GeoQuery): Promise<GeoReply<GeoPage>> {
  if (query.searchVisit !== undefined) {
    const request = geographicSearchRequest(read, query);
    return request ? readSearchFeatures(read, request) : unavailable;
  }
  const { subject, zone, area, q, layer } = query.search;
  if (zone && !subject) return unavailable;
  if (subject) {
    if (area || query.cursor) return unavailable;
    const exact = await readExact(read, subject);
    if (exact.state !== 'ready') return exact;
    const stopped = await checkZoneSubject(read, zone, subject);
    if (stopped) return stopped;
    if (!exact.data) return ready(emptyPage);
    const row = mapRow(exact.data);
    if (!row) return unavailable;
    if (layer && layer !== 'all' && layer !== row.kind) return ready(emptyPage);
    if (q && !row.label.toLocaleLowerCase(read.locale).includes(q.toLocaleLowerCase(read.locale)))
      return ready(emptyPage);
    return ready({ items: [row], next: null });
  }
  if (area && query.window.kind !== 'viewport') return unavailable;
  const request = geographicSearchRequest(read, query);
  return request ? readSearchFeatures(read, request) : readFeatures(read, query);
}

async function readSubject(read: Read, subjectId: string, zone?: string): Promise<GeoReply<boolean>> {
  const exact = await readExact(read, subjectId);
  if (exact.state !== 'ready') return exact;
  const stopped = await checkZoneSubject(read, zone, subjectId);
  return stopped ?? ready(exact.data?.subject !== undefined);
}

async function administrativeAreas(
  read: Read,
  location: GeoLocation,
  cursor?: string,
): Promise<GeoReply<Pick<GeoDetails, 'areas' | 'nextAreaCursor'>>> {
  if (!location.subject) return unavailable;
  const layer = displayLayer(location.subject.type);
  if (layer === 'other') return cursor ? unavailable : ready({ areas: [] });
  const response = await read.client.subjects({ id: location.subjectId }).relations.get({
    query: {
      property: layer === 'events' ? 'schema:location' : 'schema:containedInPlace',
      language: read.locale,
      limit: 20,
      ...(cursor && { cursor }),
    },
    fetch: read.fetch,
  });
  if (response.status === 404) return denied;
  if (response.status !== 200 || !response.data) return pageFailure(response.status, cursor);
  const { next } = response.data;
  if (next !== null && (!next || next === cursor || next.length > geoAreaCursorLimit)) return unavailable;
  const areas = new Map<string, GeoArea>();
  for (const { target, summary } of response.data.relations) {
    if (!target || summary?.id !== target) continue;
    const kind = displayLayer(summary.type);
    if (kind !== 'cities' && kind !== 'areas') continue;
    const label = summary.label?.value || shortenIdentifier(target);
    const description = summary.description?.value.trim();
    areas.set(target, {
      subjectId: target,
      label,
      ...(description && description !== label ? { description } : {}),
    });
  }
  return ready({ areas: [...areas.values()], ...(next && { nextAreaCursor: next }) });
}

async function readDetails(
  read: Read,
  { subjectId, versionId, zone, areaCursor }: Extract<WebGeoRequest, { kind: 'details' }>,
): Promise<GeoReply<GeoDetails>> {
  const exact = await readExact(read, subjectId);
  if (exact.state !== 'ready') return exact;
  const stopped = await checkZoneSubject(read, zone, subjectId);
  if (stopped) return stopped;
  if (!exact.data || exact.data.versionId !== versionId) return unavailable;
  const [areas, adopted] = await Promise.all([
    administrativeAreas(read, exact.data, areaCursor),
    geoPlaceGet(read.client, { subjectId }, { fetch: read.fetch }),
  ]);
  if (adopted.status === 401 || adopted.status === 403) return denied;
  if (areas.state !== 'ready') return areas;
  if (adopted.status !== 200 && adopted.status !== 404) return unavailable;
  const current =
    adopted.status === 200 && adopted.data?.subjectId === subjectId && adopted.data.geometryVersionId === versionId
      ? adopted.data
      : undefined;
  const sources: GeoSource[] = [];
  if (current) {
    const { external_id: id, record_revision: revision } = current.source;
    if (current.source.source !== 'wikidata' || !/^Q[1-9]\d{0,15}$/u.test(id) || !/^[1-9]\d{0,15}$/u.test(revision))
      return unavailable;
    const citation = current.citation;
    const entity = `https://www.wikidata.org/wiki/Special:EntityData/${id}.json?revision=${revision}`;
    sources.push({
      label: `Wikidata ${id} · ${revision}`,
      href: `https://www.wikidata.org/wiki/${id}?oldid=${revision}`,
      ...(citation !== entity ? { citation } : {}),
    });
    if (current.geometrySource && current.geometryCitation) {
      sources.push({
        label: `MLIT N03 ${current.geometrySource.external_id} · ${current.geometrySource.record_revision}`,
        citation: current.geometryCitation,
      });
    } else if (current.geometryCitation && current.geometryCitation !== citation) {
      sources.push({ label: current.geometryCitation });
    }
  }
  const record = current?.address;
  const address: string[] = [];
  if (record) {
    const language =
      [...requestLanguages(read.locale), 'en'].find((tag) => record.lines.some((line) => line.language === tag)) ??
      record.lines[0]?.language;
    address.push(...record.lines.filter((line) => line.language === language).map(({ value }) => value));
    if (record.postalCode && !address.includes(record.postalCode)) address.push(record.postalCode);
  }
  return ready({ ...areas.data, sources, ...(address.length ? { address } : {}) });
}

/** Use one prepared Website session for all native admissions in this request. */
export async function loadWebGeo(data: WebGeoRequest, request: Request): Promise<WebGeoResult> {
  try {
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.expectedReader) return { kind: data.kind, reply: denied };
    const read: Read = {
      authorization,
      client: kernelClient(data.locale, authorization),
      locale: data.locale,
      fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' },
    };
    switch (data.kind) {
      case 'query':
        return { kind: data.kind, reply: await readPage(read, data.query) };
      case 'clusters':
        return { kind: data.kind, reply: await readScopedSearchClusters(read, data.query, data.criteria) };
      case 'zone-clusters':
        return { kind: data.kind, reply: await readScopedZoneClusters(read, data) };
      case 'subject':
        return { kind: data.kind, reply: await readSubject(read, data.subjectId, data.zone) };
      case 'placements': {
        const placements = await readBatch(read, data.subjectIds);
        const reply = placements.state === 'ready' ? ready([...placements.data.values()]) : placements;
        return { kind: data.kind, reply };
      }
      case 'details':
        return { kind: data.kind, reply: await readDetails(read, data) };
    }
  } catch (error) {
    const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
    return { kind: data.kind, reply: isPlatformClosedError(error) ? denied : failed(status) };
  }
}
