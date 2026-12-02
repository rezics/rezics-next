import type {
  GeoBatchPage,
  GeoBatchQuery,
  GeoPlaceAdoption,
  GeoPlaceBoundaryCandidate,
  GeoPlaceBoundaryCandidateRef,
  GeoPlaceBoundaryProposal,
  GeoPlaceCandidate,
  GeoPlaceCandidateRef,
  GeoPlaceDetails,
  GeoPlaceMatches,
  GeoPlaceProposal,
  GeoPlaceRetired,
  GeoPlaceRetirement,
  GeoPlaceRef,
  GeoPlaceReverse,
  GeoPlaceSearch,
  GeoPlaceSelection,
  GeoQuery,
  GeoQueryPage,
} from '@rezics/geo-contract';
import type { KernelClient } from './index.ts';

export type GeoReadOptions = {
  headers?: Record<string, string>;
  fetch?: Pick<RequestInit, 'signal' | 'credentials' | 'cache' | 'redirect'>;
};

export type GeoCommandOptions = GeoReadOptions & { headers: { 'idempotency-key': string } };

type Options = Omit<GeoReadOptions, 'fetch'> & { fetch: GeoReadOptions['fetch'] & { cache: 'no-store' } };
type Result<T> = Promise<{ data: T | null; error?: unknown; status: number }>;
type ReadEndpoint<Body, Page> = { post(body: Body, options: Options): Result<Page> };

type GeoReadClient = {
  query: ReadEndpoint<GeoQuery, GeoQueryPage>;
  locations: { $batchGet: ReadEndpoint<GeoBatchQuery, GeoBatchPage> };
  places: {
    $get: ReadEndpoint<GeoPlaceRef, GeoPlaceDetails>;
    $search: ReadEndpoint<GeoPlaceSearch, GeoPlaceMatches>;
    $reverse: ReadEndpoint<GeoPlaceReverse, GeoPlaceMatches>;
    $candidate: ReadEndpoint<GeoPlaceCandidateRef, GeoPlaceCandidate>;
    $boundaryCandidate: ReadEndpoint<GeoPlaceBoundaryCandidateRef, GeoPlaceBoundaryCandidate>;
    $proposeBoundary: ReadEndpoint<GeoPlaceBoundaryProposal, GeoPlaceBoundaryCandidateRef>;
    $adopt: ReadEndpoint<GeoPlaceAdoption, GeoPlaceSelection>;
    $propose: ReadEndpoint<GeoPlaceProposal, GeoPlaceCandidateRef>;
    $retire: ReadEndpoint<GeoPlaceRetirement, GeoPlaceRetired>;
  };
};

function geoReads(client: KernelClient): GeoReadClient {
  return (client as unknown as { geo: GeoReadClient }).geo;
}

function readOptions(options?: GeoReadOptions): Options {
  return { ...options, fetch: { ...options?.fetch, cache: 'no-store' } };
}

export function geoQuery(client: KernelClient, body: GeoQuery, options?: GeoReadOptions): Result<GeoQueryPage> {
  return geoReads(client).query.post(body, readOptions(options));
}

export function geoBatchGet(client: KernelClient, body: GeoBatchQuery, options?: GeoReadOptions): Result<GeoBatchPage> {
  return geoReads(client).locations.$batchGet.post(body, readOptions(options));
}

export function geoPlaceGet(
  client: KernelClient,
  body: GeoPlaceRef,
  options?: GeoReadOptions,
): Result<GeoPlaceDetails> {
  return geoReads(client).places.$get.post(body, readOptions(options));
}

export function geoPlaceSearch(
  client: KernelClient,
  body: GeoPlaceSearch,
  options?: GeoReadOptions,
): Result<GeoPlaceMatches> {
  return geoReads(client).places.$search.post(body, readOptions(options));
}

export function geoPlaceReverse(
  client: KernelClient,
  body: GeoPlaceReverse,
  options?: GeoReadOptions,
): Result<GeoPlaceMatches> {
  return geoReads(client).places.$reverse.post(body, readOptions(options));
}

export function geoPlaceCandidate(
  client: KernelClient,
  body: GeoPlaceCandidateRef,
  options?: GeoReadOptions,
): Result<GeoPlaceCandidate> {
  return geoReads(client).places.$candidate.post(body, readOptions(options));
}

export function geoPlaceAdopt(
  client: KernelClient,
  body: GeoPlaceAdoption,
  options: GeoCommandOptions,
): Result<GeoPlaceSelection> {
  return geoReads(client).places.$adopt.post(body, readOptions(options));
}

export function geoPlacePropose(
  client: KernelClient,
  body: GeoPlaceProposal,
  options: GeoCommandOptions,
): Result<GeoPlaceCandidateRef> {
  return geoReads(client).places.$propose.post(body, readOptions(options));
}

export function geoPlaceRetire(
  client: KernelClient,
  body: GeoPlaceRetirement,
  options: GeoCommandOptions,
): Result<GeoPlaceRetired> {
  return geoReads(client).places.$retire.post(body, readOptions(options));
}

export function geoPlaceBoundaryCandidate(
  client: KernelClient,
  body: GeoPlaceBoundaryCandidateRef,
  options?: GeoReadOptions,
): Result<GeoPlaceBoundaryCandidate> {
  return geoReads(client).places.$boundaryCandidate.post(body, readOptions(options));
}

export function geoPlaceProposeBoundary(
  client: KernelClient,
  body: GeoPlaceBoundaryProposal,
  options: GeoCommandOptions,
): Result<GeoPlaceBoundaryCandidateRef> {
  return geoReads(client).places.$proposeBoundary.post(body, readOptions(options));
}
