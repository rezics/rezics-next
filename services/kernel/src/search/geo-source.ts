import canonicalize from 'canonicalize';
import {
  GEO_BATCH_LIMIT,
  type GeoBatchPage,
  type GeoLocation,
  type GeoQuery,
  type GeoQueryPage,
  type GeoScopedClusterRequest,
  type GeoWindow,
} from '@rezics/geo-contract';
import type { Pool } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { boundedActiveRelease } from '../semantic/definitions.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import type { AccountActor } from '../request/access.ts';
import type {
  SearchGeoCandidate,
  SearchGeoMatch,
  SearchGeoObservation,
  SearchGeoPin,
  SearchGeoSource,
} from './geo-contract.ts';
import { GEO_SEARCH_PREFIX_LIMIT } from './geo-execution.ts';

type Marker = { generation: string; asOf: string };
type NativeCandidate = { location: GeoLocation; cursor: string };
type GeoDisclosure = { admitted: ReadonlyMap<string, unknown>; verify(): Promise<void> };

export interface SearchGeoProjection {
  observe(deadline: number): Promise<Marker & { validityBoundary: string | null }>;
  verify(marker: Marker, deadline: number): Promise<void>;
  candidates(
    input: GeoQuery,
    marker: Marker,
    deadline: number,
  ): Promise<{
    items: readonly NativeCandidate[];
    next: string | null;
    marker: Marker;
  }>;
  query(input: GeoQuery, subjectIds: readonly string[], deadline: number): Promise<GeoQueryPage>;
  readMany(input: { subjectIds: string[] }, deadline: number): Promise<GeoBatchPage>;
  clusters?(input: GeoQuery, versions: SearchGeoPin[], marker: Marker, deadline: number): Promise<GeoQueryPage>;
}

export type SearchGeoDependencies = {
  pool: Pool;
  projection: SearchGeoProjection;
  admit(reader: LeafOptions): Promise<void>;
  readerAuthority(reader: LeafOptions): Promise<{ basis: string } | null>;
  disclose(reader: LeafOptions, versions: readonly SearchGeoPin[]): Promise<GeoDisclosure>;
  discloseAdministrative(
    reader: LeafOptions,
    versions: readonly SearchGeoPin[],
    administrativeArea: string,
  ): Promise<GeoDisclosure>;
  administrativeCandidates?(
    reader: LeafOptions,
    administrativeArea: string,
    limit: number,
  ): Promise<readonly string[] | undefined>;
};

const MAX_RAW_PREFIXES = 2;

function indexNotReady(): ProblemError {
  return new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function restart(): never {
  throw new ProblemError('search_restart_required');
}

async function project<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ProblemError) {
      if (error.code === 'stale_cursor') restart();
      if (error.code === 'invalid_request' || error.code === 'deadline_exceeded' || error.code === 'forbidden')
        throw error;
    }
    if (error instanceof Error && error.name === 'GeoProjectionChangedError') restart();
    if (error instanceof Error && error.name === 'GeoInputError')
      throw new ProblemError('invalid_request', { errors: [{ pointer: '/geo', code: 'invalid_format' }] });
    throw indexNotReady();
  }
}

function readRawPosition(generation: string, after: string | null, current: Marker) {
  if (after === null) return { marker: current, cursor: null };
  let keys: unknown;
  try {
    keys = JSON.parse(after);
  } catch {
    restart();
  }
  if (!Array.isArray(keys) || keys.length !== 2 || typeof keys[0] !== 'string' || typeof keys[1] !== 'string')
    restart();
  return { marker: { generation, asOf: keys[0] }, cursor: keys[1] };
}

async function withArea(deps: SearchGeoDependencies, reader: LeafOptions, actor: AccountActor, id: string) {
  const { pool } = deps;
  const [active, read] = await Promise.all([
    boundedActiveRelease(pool, reader.deadline, indexNotReady),
    project(() =>
      readCurrentSubjectSummaries(
        { access: reader.access, actor, deadline: reader.deadline, pool, routeKey: reader.routeKey },
        [id],
      ),
    ),
  ]);
  if (!active) throw indexNotReady();
  const { types } = active.release;
  const area = read.summaries.get(id);
  const visited = new Set<string>();
  function isAdministrativeArea(type: string): boolean {
    if (type === 'schema:AdministrativeArea') return true;
    if (visited.has(type)) return false;
    visited.add(type);
    return types[type]?.bases?.some(isAdministrativeArea) ?? false;
  }
  if (!area || area.id !== id || !isAdministrativeArea(area.type)) throw new ProblemError('not_found');
  return read.verify;
}

function checkBatch(locations: readonly GeoLocation[], ids: readonly string[]) {
  const wanted = new Set(ids);
  const seen = new Set<string>();
  if (
    locations.length > wanted.size ||
    locations.some(({ subjectId }) => !wanted.has(subjectId) || !seen.add(subjectId))
  )
    throw indexNotReady();
}

/** Correlate native geography with current Subject and selected-version disclosure before Search consumes candidates. */
export function createSearchGeoSource(deps: SearchGeoDependencies): SearchGeoSource {
  return {
    async observe({ window }, reader) {
      const { projection } = deps;
      const { actor, deadline } = reader;
      if (actor?.kind !== 'account') throw new ProblemError('platform_closed');
      await deps.admit(reader);
      const authority = await project(() => deps.readerAuthority(reader));
      if (!authority) throw indexNotReady();
      const administrative = window.kind === 'administrativeArea';
      const verifyArea = administrative ? await withArea(deps, reader, actor, window.subjectId) : undefined;
      const { generation, asOf, validityBoundary } = await project(() => projection.observe(deadline));
      if (
        validityBoundary !== null &&
        (typeof validityBoundary !== 'string' || !/^-?\d{1,16}(?:\.\d{1,6})?$/.test(validityBoundary))
      )
        throw indexNotReady();
      const marker = { generation, asOf };
      const checks: (() => Promise<void>)[] = [];
      const markers = new Map([[marker.asOf, marker]]);
      const disclose = async (locations: readonly GeoLocation[]) => {
        if (!locations.length) return new Map<string, unknown>();
        const versions = locations.map(({ subjectId, versionId }) => ({ subjectId, versionId }));
        const proof = await project(() =>
          administrative
            ? deps.discloseAdministrative(reader, versions, window.subjectId)
            : deps.disclose(reader, versions),
        );
        checks.push(proof.verify);
        return proof.admitted;
      };
      async function prefix(geoWindow: GeoWindow, after: string | null, limit: number) {
        const position = readRawPosition(marker.generation, after, marker);
        markers.set(position.marker.asOf, position.marker);
        const candidates: SearchGeoCandidate[] = [];
        const seen = new Set<string>();
        const positions = new Set(position.cursor === null ? [] : [position.cursor]);
        let cursor = position.cursor;
        for (let turn = 0; turn < MAX_RAW_PREFIXES; turn++) {
          const page = await project(() =>
            projection.candidates(
              { window: geoWindow, limit, ...(cursor ? { cursor } : {}) },
              position.marker,
              deadline,
            ),
          );
          if (page.marker.generation !== marker.generation || page.marker.asOf !== position.marker.asOf) restart();
          if (page.items.length > limit) throw indexNotReady();
          const readable = await disclose(page.items.map(({ location }) => location));
          let lookahead = false;
          for (const value of page.items) {
            const {
              location: { subjectId },
              cursor: raw,
            } = value;
            if (seen.has(subjectId) || positions.has(raw)) throw indexNotReady();
            seen.add(subjectId);
            positions.add(raw);
            if (!readable.has(subjectId)) continue;
            if (candidates.length === limit) {
              lookahead = true;
              break;
            }
            candidates.push({ subjectId, after: JSON.stringify([position.marker.asOf, raw]) });
          }
          if (lookahead) return { candidates, exhausted: false };
          if (page.next === null) return { candidates, exhausted: true };
          if (!page.items.length || page.next !== page.items.at(-1)?.cursor || page.next === cursor)
            throw indexNotReady();
          if (candidates.length > 0) return { candidates, exhausted: false };
          cursor = page.next;
        }
        if (!cursor) throw indexNotReady();
        return { candidates, exhausted: false, frontier: JSON.stringify([position.marker.asOf, cursor]) };
      }
      const administrativeCandidates = deps.administrativeCandidates;
      const projectClusters = projection.clusters?.bind(projection);
      const observation: SearchGeoObservation = {
        basis: canonicalize([
          marker.generation,
          validityBoundary,
          actor.accountId,
          actor.requestedBy,
          actor.clientId,
          actor.authnEpoch,
          authority.basis,
        ])!,
        ...(administrative ? {} : { prefix: (after: string | null, limit: number) => prefix(window, after, limit) }),
        async match(ids) {
          if (ids.length > GEO_SEARCH_PREFIX_LIMIT) throw indexNotReady();
          const matches = new Map<string, SearchGeoMatch>();
          if (!ids.length) return matches;
          let located: readonly { location: GeoLocation; distanceMeters?: number }[];
          if (administrative) {
            const { locations } = await project(() => projection.readMany({ subjectIds: [...ids] }, deadline));
            located = locations.map((location) => ({ location }));
          } else {
            const page = await project(() => projection.query({ window, limit: ids.length }, ids, deadline));
            if (page.next !== null || page.items.some(({ kind }) => kind !== 'feature')) throw indexNotReady();
            located = page.items.filter((item) => item.kind === 'feature');
          }
          const locations = located.map(({ location }) => location);
          checkBatch(locations, ids);
          const admitted = await disclose(locations);
          for (const {
            location: { subjectId, versionId },
            distanceMeters,
          } of located) {
            if (admitted.has(subjectId))
              matches.set(subjectId, { versionId, ...(distanceMeters === undefined ? {} : { distanceMeters }) });
          }
          return matches;
        },
        ...(projectClusters
          ? {
              async clusters(
                { viewport, zoom }: Pick<GeoScopedClusterRequest, 'viewport' | 'zoom'>,
                pins: SearchGeoPin[],
              ) {
                if (pins.length > GEO_BATCH_LIMIT) throw indexNotReady();
                if (!pins.length) return [];
                const page = await project(() =>
                  projectClusters(
                    { mode: 'clusters', window: { kind: 'viewport', bbox: viewport }, zoom, limit: GEO_BATCH_LIMIT },
                    pins,
                    marker,
                    deadline,
                  ),
                );
                if (page.next !== null || page.items.length > pins.length) throw indexNotReady();
                const seen = new Set<string>();
                let count = 0;
                return page.items.map((item) => {
                  if (
                    item.kind !== 'cluster' ||
                    seen.has(item.cellId) ||
                    !Number.isSafeInteger(item.count) ||
                    item.count <= 0
                  )
                    throw indexNotReady();
                  seen.add(item.cellId);
                  count += item.count;
                  if (count > pins.length) throw indexNotReady();
                  return { kind: item.kind, cellId: item.cellId, center: item.center, count: item.count };
                });
              },
            }
          : {}),
        async current() {
          if (verifyArea) await project(verifyArea);
          for (const check of checks) await project(check);
          const latest = await project(() => deps.readerAuthority(reader));
          if (latest?.basis !== authority.basis) return false;
          await deps.admit(reader);
          // A validity boundary can pass during native disclosure even when a selected version stays current.
          for (const cut of markers.values()) await project(() => projection.verify(cut, deadline));
          return true;
        },
      };
      if (!administrative || !administrativeCandidates) return observation;
      return {
        ...observation,
        async cohort() {
          const ids = await project(() => administrativeCandidates(reader, window.subjectId, GEO_SEARCH_PREFIX_LIMIT));
          if (!ids) return undefined;
          const matched = await observation.match(ids);
          return ids.filter((id) => matched.has(id));
        },
      };
    },
  };
}
