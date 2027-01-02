import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import {
  GEO_BATCH_LIMIT,
  GEO_DEFAULT_LIMIT,
  GEO_PAGE_LIMIT,
  type GeoBatchPage,
  type GeoBatchQuery,
  type GeoFeature,
  type GeoLocation,
  type GeoQuery,
  type GeoQueryPage,
  type GeoSubjectDisplay,
  type GeoWindow,
} from '@rezics/geo-contract';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';

export interface GeoReader {
  query(actor: Actor, input: GeoQuery, deadline: number): Promise<GeoQueryPage>;
  batchGet(actor: Actor, input: GeoBatchQuery, deadline: number): Promise<GeoBatchPage>;
}

type Marker = { generation: string; asOf: string };
type Candidate = GeoFeature & { cursor: string };
type CandidatePage = { items: Candidate[]; next: string | null; marker: Marker };
export type SelectedLocation = Pick<GeoLocation, 'subjectId' | 'versionId'>;

/** Internal query service. Its output is never sent directly to an HTTP or composition caller. */
export interface GeoProjection {
  readMany(input: { subjectIds: string[] }, deadline: number): Promise<GeoBatchPage>;
  candidates(input: GeoQuery, marker: Marker | undefined, deadline: number): Promise<CandidatePage>;
  clusters(input: GeoQuery, versions: SelectedLocation[], marker: Marker, deadline: number): Promise<GeoQueryPage>;
  verify(marker: Marker, deadline: number): Promise<void>;
}

export type GeoSpatialProjection = GeoProjection & {
  observe(deadline: number): Promise<Marker & { validityBoundary: string | null }>;
  query(input: GeoQuery, subjectIds: readonly string[], deadline: number): Promise<GeoQueryPage>;
  evaluate(
    input: { window: GeoWindow; location: Pick<GeoLocation, 'geometry'> },
    deadline: number,
  ): Promise<{ matches: boolean }>;
};

type CurrentDisclosure = {
  admitted: ReadonlyMap<string, GeoSubjectDisplay>;
  /** Fails unavailable if either an allowed or a denied decision changed while assembling the response. */
  verify(): Promise<void>;
};

export type GeoReaderDependencies = {
  projection: GeoProjection;
  cursorKeys: KeyRing;
  clock: () => Date;
  admit(actor: Actor, deadline: number): Promise<void>;
  disclose(actor: Actor, locations: readonly SelectedLocation[], deadline: number): Promise<CurrentDisclosure>;
};

const CANDIDATE_PAGES = 8;
const RESPONSE_BYTES = 512 * 1024;
type Position = {
  projectionMarker: Marker;
  rawCursor: string | null;
  admittedDigest: string;
};

function digest(value: unknown): string {
  return createHash('sha256').update(canonicalize(value)!).digest('base64url');
}

function boundedResponse<T>(value: T): T {
  if (Buffer.byteLength(JSON.stringify(value)) > RESPONSE_BYTES) throw new ProblemError('dependency_unavailable');
  return value;
}

function displayLocation(location: GeoLocation, subject: GeoSubjectDisplay): GeoLocation {
  const { subjectId, versionId, space, geometry, accuracyMeters } = location;
  return { subjectId, versionId, space, geometry, accuracyMeters, subject };
}

function makeBinding(actor: Actor, input: GeoQuery): ListCursorBinding {
  if (actor.kind !== 'account') throw new ProblemError('platform_closed');
  return {
    route: 'POST /v1/geo/query',
    viewer: actor.accountId,
    query: {
      filter: digest(input),
      client: actor.clientId,
      principal: actor.requestedBy,
      session: actor.authnEpoch,
    },
  };
}

function checkSelected(locations: readonly GeoLocation[]): void {
  if (locations.length > GEO_BATCH_LIMIT || locations.some(({ subjectId }) => routeOf(subjectId) === null))
    throw new ProblemError('dependency_unavailable');
}

function checkMarker(observed: Marker, expected: Marker): void {
  if (observed.generation !== expected.generation || observed.asOf !== expected.asOf)
    throw new ProblemError('stale_cursor');
}

async function readPosition(
  deps: GeoReaderDependencies,
  binding: ListCursorBinding,
  cursor: string,
): Promise<Position> {
  const read = await decodeListCursor(deps.cursorKeys, binding, cursor, deps.clock());
  if (!read.ok || read.epoch !== 1) throw new ProblemError('invalid_cursor');
  const [generation, asOf, rawCursor, admittedDigest] = read.after;
  if (
    read.after.length !== 4 ||
    typeof generation !== 'string' ||
    typeof asOf !== 'string' ||
    typeof rawCursor !== 'string' ||
    typeof admittedDigest !== 'string'
  )
    throw new ProblemError('invalid_cursor');
  return { projectionMarker: { generation, asOf }, rawCursor: rawCursor || null, admittedDigest };
}

function sealPosition(deps: GeoReaderDependencies, binding: ListCursorBinding, position: Position): Promise<string> {
  const { projectionMarker, rawCursor, admittedDigest } = position;
  return encodeListCursor(
    deps.cursorKeys,
    binding,
    { epoch: 1, after: [projectionMarker.generation, projectionMarker.asOf, rawCursor ?? '', admittedDigest] },
    deps.clock(),
  );
}

/**
 * A radius continuation can also resume an unfinished scan. A viewport continuation requires
 * a further disclosed feature. Clusters need the complete verified cohort.
 */
export function createGeoReader(deps: GeoReaderDependencies): GeoReader {
  async function batchGet(actor: Actor, input: GeoBatchQuery, deadline: number): Promise<GeoBatchPage> {
    await deps.admit(actor, deadline);
    if (input.subjectIds.length > GEO_BATCH_LIMIT || input.subjectIds.some((id) => routeOf(id) === null))
      throw new ProblemError('invalid_request');
    const subjectIds = [...new Set(input.subjectIds)];
    if (!subjectIds.length) return { locations: [] };

    const { locations } = await deps.projection.readMany({ subjectIds }, deadline);
    checkSelected(locations);
    const byId = new Map(locations.map((location) => [location.subjectId, location]));
    if (byId.size !== locations.length || locations.some(({ subjectId }) => !subjectIds.includes(subjectId)))
      throw new ProblemError('dependency_unavailable');

    const proof = await deps.disclose(actor, locations, deadline);
    const admitted = subjectIds.flatMap((id) => {
      const location = byId.get(id);
      const subject = proof.admitted.get(id);
      return location && subject ? [displayLocation(location, subject)] : [];
    });
    const output = boundedResponse({ locations: admitted });
    await proof.verify();
    await deps.admit(actor, deadline);
    return output;
  }

  async function query(actor: Actor, input: GeoQuery, deadline: number): Promise<GeoQueryPage> {
    await deps.admit(actor, deadline);
    const { cursor: token, ...windowQuery } = input;
    const mode = input.mode ?? 'features';
    const limit = input.limit ?? GEO_DEFAULT_LIMIT;
    const normalized = { ...windowQuery, mode, limit };
    const binding = makeBinding(actor, normalized);
    const resume = token ? await readPosition(deps, binding, token) : undefined;
    const features: GeoFeature[] = [];
    const verify: (() => Promise<void>)[] = [];
    const seen = new Set<string>();
    let marker = resume?.projectionMarker;
    let rawCursor = mode === 'features' ? (resume?.rawCursor ?? null) : null;
    let next: Position | undefined;

    for (let page = 0; page < CANDIDATE_PAGES; page++) {
      const candidates = await deps.projection.candidates(
        {
          ...normalized,
          mode: 'features',
          limit: GEO_PAGE_LIMIT,
          ...(rawCursor ? { cursor: rawCursor } : {}),
        },
        marker,
        deadline,
      );
      if (marker) checkMarker(candidates.marker, marker);
      else marker = candidates.marker;
      const locations = candidates.items.map(({ location }) => location);
      checkSelected(locations);
      for (const { subjectId } of locations) {
        if (seen.has(subjectId)) throw new ProblemError('dependency_unavailable');
        seen.add(subjectId);
      }
      const proof = await deps.disclose(actor, locations, deadline);
      verify.push(proof.verify);

      let after = rawCursor;
      for (const { cursor, location, distanceMeters } of candidates.items) {
        const subject = proof.admitted.get(location.subjectId);
        if (subject) {
          if (mode === 'features' && features.length === limit) {
            next = { projectionMarker: marker, rawCursor: after, admittedDigest: '' };
            break;
          }
          features.push({
            kind: 'feature',
            location: displayLocation(location, subject),
            ...(distanceMeters === undefined ? {} : { distanceMeters }),
          });
        }
        after = cursor;
      }
      if (next || candidates.next === null) break;
      if (!candidates.next || candidates.next === rawCursor) throw new ProblemError('dependency_unavailable');
      if (page + 1 === CANDIDATE_PAGES) {
        if (mode !== 'features' || input.window.kind !== 'radius') throw new ProblemError('dependency_unavailable');
        // Nothing was skipped. Resume after this whole, verified window, even on a short or empty page.
        next = { projectionMarker: marker, rawCursor: candidates.next, admittedDigest: '' };
        break;
      }
      rawCursor = candidates.next;
    }

    if (!marker) throw new ProblemError('dependency_unavailable');
    let items: GeoQueryPage['items'] = features;
    if (mode === 'clusters') {
      const admittedDigest = digest(features.map(({ location }) => [location.subjectId, location.versionId]));
      if (resume && resume.admittedDigest !== admittedDigest) throw new ProblemError('stale_cursor');
      if (features.length) {
        const cluster = await deps.projection.clusters(
          { ...normalized, ...(resume?.rawCursor ? { cursor: resume.rawCursor } : {}) },
          features.map(({ location: { subjectId, versionId } }) => ({ subjectId, versionId })),
          marker,
          deadline,
        );
        if (cluster.items.length > limit || cluster.items.some(({ kind }) => kind !== 'cluster'))
          throw new ProblemError('dependency_unavailable');
        items = cluster.items;
        if (cluster.next !== null) next = { projectionMarker: marker, rawCursor: cluster.next, admittedDigest };
      }
    }
    const output = boundedResponse({ items, next: next ? await sealPosition(deps, binding, next) : null });
    await deps.projection.verify(marker, deadline);
    for (const check of verify) await check();
    await deps.admit(actor, deadline);
    return output;
  }

  return { batchGet, query };
}
