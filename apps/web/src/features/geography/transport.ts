import type { GeoLocation, GeoScopedClusterRequest } from '@rezics/geo-contract';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../paraglide/runtime.js';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../../search/search-input/intake';
import { sessionCsrfToken } from '../../session/query';
import {
  geographySearchCursorLimit,
  geoAreaCursorLimit,
  geoSearch,
  parseGeoBox,
  type GeoDetails,
  type GeoPage,
  type GeoQuery,
  type GeoReaderPort,
  type GeoReply,
} from './model';

import type { GeoClusterReply } from './use-scoped-geo-clusters';

type ZoneClusterScope = {
  zone: string;
  revision: string;
  target: { route: string };
  criteria: GeoScopedClusterRequest;
};

type RequestBase = { expectedReader: string; locale: string };
export type SubjectGeoRequest = RequestBase & { subjectId: string; zone?: string };
export type WebGeoRequest = RequestBase &
  (
    | { kind: 'query'; query: GeoQuery }
    | { kind: 'clusters'; query: GeoQuery; criteria: GeoScopedClusterRequest }
    | ({ kind: 'zone-clusters' } & ZoneClusterScope)
    | { kind: 'subject'; subjectId: string; zone?: string }
    | { kind: 'placements'; subjectIds: string[] }
    | { kind: 'details'; subjectId: string; versionId: string; zone?: string; areaCursor?: string }
  );
export type WebGeoResult =
  | { kind: 'query'; reply: GeoReply<GeoPage> }
  | { kind: 'clusters' | 'zone-clusters'; reply: GeoClusterReply }
  | { kind: 'subject'; reply: GeoReply<boolean> }
  | { kind: 'placements'; reply: GeoReply<GeoLocation[]> }
  | { kind: 'details'; reply: GeoReply<GeoDetails> };

function scopedClusterCriteria(raw: GeoScopedClusterRequest): GeoScopedClusterRequest {
  const viewport =
    Array.isArray(raw?.viewport) && raw.viewport.every(Number.isFinite)
      ? parseGeoBox(raw.viewport.join(','))
      : undefined;
  if (
    !viewport ||
    !Number.isInteger(raw.zoom) ||
    raw.zoom < 0 ||
    raw.zoom > 22 ||
    raw.cursor !== undefined ||
    (raw.limit !== undefined && (!Number.isInteger(raw.limit) || raw.limit < 1 || raw.limit > 100))
  )
    throw new Error('Invalid geographic cluster viewport');
  return { viewport, zoom: raw.zoom, ...(raw.limit !== undefined ? { limit: raw.limit } : {}) };
}

function parseWebGeoRequest(input: WebGeoRequest): WebGeoRequest {
  if (
    !input ||
    !isLocale(input.locale) ||
    typeof input.expectedReader !== 'string' ||
    !input.expectedReader ||
    input.expectedReader.length > 256
  )
    throw new Error('Invalid geography request');
  const { locale, expectedReader } = input;
  if (input.kind === 'query' || input.kind === 'clusters') {
    const { cursor, search, searchVisit, window } = input.query;
    if (
      searchVisit !== undefined &&
      (typeof searchVisit !== 'string' ||
        !searchVisit ||
        searchVisit.length > SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT ||
        Object.keys(search).length > 0 ||
        window?.kind !== 'viewport')
    )
      throw new Error('Invalid exact Search visit');
    const nativeSearch = searchVisit || search.q || search.area || (search.layer && search.layer !== 'all');
    const cursorLimit = nativeSearch ? geographySearchCursorLimit : 4096;
    if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > cursorLimit))
      throw new Error('Invalid geography cursor');
    if (
      window?.kind === 'viewport' &&
      (!Array.isArray(window.bbox) || !window.bbox.every(Number.isFinite) || !parseGeoBox(window.bbox.join(',')))
    )
      throw new Error('Invalid geography viewport');
    if (window?.kind === 'radius') {
      const [longitude, latitude] = window.center;
      if (
        window.center.length !== 2 ||
        !Number.isFinite(longitude) ||
        Math.abs(longitude) > 180 ||
        !Number.isFinite(latitude) ||
        Math.abs(latitude) > 90 ||
        !Number.isInteger(window.radiusMeters) ||
        window.radiusMeters < 1 ||
        window.radiusMeters > 100_000
      )
        throw new Error('Invalid geography radius');
    } else if (window?.kind !== 'viewport') {
      throw new Error('Invalid geography window');
    }
    const clean = geoSearch(search);
    for (const key of ['subject', 'area', 'zone', 'layer'] as const) {
      if (search[key] !== undefined && clean[key] === undefined && !(key === 'layer' && search.layer === 'all'))
        throw new Error('Invalid geography filter');
    }
    const query: GeoQuery = {
      search: clean,
      window,
      ...(cursor ? { cursor } : {}),
      ...(searchVisit ? { searchVisit } : {}),
    };
    if (input.kind === 'query') return { locale, expectedReader, kind: 'query', query };
    if (cursor !== undefined || window.kind !== 'viewport') throw new Error('Cluster scope must be a committed query');
    return { locale, expectedReader, kind: 'clusters', query, criteria: scopedClusterCriteria(input.criteria) };
  }
  if (input.kind === 'zone-clusters') {
    const zone = geoSearch({ zone: input.zone }).zone;
    const route = input.target?.route;
    if (
      !zone ||
      typeof route !== 'string' ||
      route.length > 255 ||
      typeof input.revision !== 'string' ||
      !/^[1-9]\d{0,18}$/u.test(input.revision) ||
      BigInt(input.revision) > 9_223_372_036_854_775_807n
    )
      throw new Error('Invalid Zone cluster scope');
    return {
      kind: 'zone-clusters',
      locale,
      expectedReader,
      zone,
      revision: input.revision,
      target: { route },
      criteria: scopedClusterCriteria(input.criteria),
    };
  }
  if (input.kind === 'placements') {
    if (!Array.isArray(input.subjectIds) || input.subjectIds.length < 1 || input.subjectIds.length > 100)
      throw new Error('Invalid geographic cohort');
    const ids = input.subjectIds.map((value) => geoSearch({ subject: value }).subject);
    if (!ids.every((id) => id !== undefined) || new Set(ids).size !== ids.length)
      throw new Error('Invalid geographic cohort identity');
    return { locale, expectedReader, kind: 'placements', subjectIds: ids };
  }
  const { subject: subjectId, zone } = geoSearch({ subject: input.subjectId, zone: input.zone });
  if (!subjectId || (input.zone !== undefined && !zone)) throw new Error('Invalid geographic Subject or Zone');
  const scope = zone ? { zone } : {};
  if (input.kind === 'subject') return { locale, expectedReader, kind: input.kind, subjectId, ...scope };
  if (input.kind !== 'details') throw new Error('Invalid geography operation');
  const versionId = geoSearch({ subject: input.versionId }).subject;
  if (!versionId) throw new Error('Invalid geography revision');
  const { areaCursor } = input;
  if (
    areaCursor !== undefined &&
    (typeof areaCursor !== 'string' || !areaCursor || areaCursor.length > geoAreaCursorLimit)
  )
    throw new Error('Invalid area relation cursor');
  return {
    locale,
    expectedReader,
    kind: input.kind,
    subjectId,
    versionId,
    ...scope,
    ...(areaCursor && { areaCursor }),
  };
}

const requestGeo = createServerFn({ method: 'POST' })
  .validator(parseWebGeoRequest)
  .handler(async ({ data }): Promise<WebGeoResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const { loadWebGeo } = await import('./transport.server');
    return loadWebGeo(data, getRequest());
  });

async function runGeo(request: WebGeoRequest, signal: AbortSignal): Promise<WebGeoResult> {
  const token = sessionCsrfToken();
  if (!token || signal.aborted) return { kind: request.kind, reply: { state: 'denied' } };
  try {
    return await requestGeo({ data: request, signal, headers: { 'X-CSRF-Token': token } });
  } catch (error) {
    const status = error instanceof Response ? error.status : undefined;
    return { kind: request.kind, reply: { state: status === 401 || status === 403 ? 'denied' : 'unavailable' } };
  }
}

export async function readGeoSubject(input: SubjectGeoRequest, signal: AbortSignal): Promise<boolean> {
  const result = await runGeo({ ...input, kind: 'subject' }, signal);
  return result.kind === 'subject' && result.reply.state === 'ready' && result.reply.data;
}

export async function readGeoPlacements(
  input: RequestBase & { subjectIds: string[] },
  signal: AbortSignal,
): Promise<GeoReply<GeoLocation[]>> {
  const result = await runGeo({ ...input, kind: 'placements' }, signal);
  return result.kind === 'placements' ? result.reply : { state: 'unavailable' };
}

export async function readGeoZoneClusters(
  scope: RequestBase & ZoneClusterScope,
  signal: AbortSignal,
): Promise<GeoClusterReply> {
  const result = await runGeo({ ...scope, kind: 'zone-clusters' }, signal);
  return result.kind === 'zone-clusters' ? result.reply : { state: 'unavailable' };
}

type ReaderLease = { subject: string; isCurrent(): boolean };

export function createGeoReaderPort(reader: ReaderLease, locale: string): GeoReaderPort {
  const base = { locale, expectedReader: reader.subject };
  return {
    async query(query, signal) {
      if (!reader.isCurrent()) return { state: 'denied' };
      const result = await runGeo({ ...base, kind: 'query', query }, signal);
      if (!reader.isCurrent()) return { state: 'denied' };
      return result.kind === 'query' ? result.reply : { state: 'unavailable' };
    },
    async clusters(query, criteria, signal) {
      if (!reader.isCurrent()) return { state: 'denied' };
      const result = await runGeo({ ...base, kind: 'clusters', query, criteria }, signal);
      if (!reader.isCurrent()) return { state: 'denied' };
      return result.kind === 'clusters' ? result.reply : { state: 'unavailable' };
    },
    async details(row, signal, zone, areaCursor) {
      if (!reader.isCurrent()) return { state: 'denied' };
      const result = await runGeo(
        {
          ...base,
          kind: 'details',
          subjectId: row.subjectId,
          versionId: row.id,
          ...(zone && { zone }),
          ...(areaCursor && { areaCursor }),
        },
        signal,
      );
      if (!reader.isCurrent()) return { state: 'denied' };
      return result.kind === 'details' ? result.reply : { state: 'unavailable' };
    },
    async basemap(signal, selection) {
      const { loadGeoBasemap, geoBasemapManifestPath, defaultGeoBasemapRegion } = await import('../../geo/geo-basemap');
      const { region, style } = await loadGeoBasemap(geoBasemapManifestPath, selection ?? defaultGeoBasemapRegion, {
        signal,
      });
      const [west, south, east, north] = region.bounds;
      return { ...style, center: [(west + east) / 2, (south + north) / 2], zoom: region.minZoom };
    },
  };
}
