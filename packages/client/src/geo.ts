import type {
  GeoBatchPage,
  GeoBatchQuery,
  GeoClusterPage,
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
  GeoScopedClusterRequest,
} from '@rezics/geo-contract';
import type { KernelClient } from './index.ts';
import type { ZoneReadPageBody } from './zones.ts';

export type GeoReadOptions = {
  headers?: Record<string, string>;
  fetch?: Pick<RequestInit, 'signal' | 'credentials' | 'cache' | 'redirect'>;
};

export type GeoCommandOptions = GeoReadOptions & { headers: { 'idempotency-key': string } };

type Options = Omit<GeoReadOptions, 'fetch'> & { fetch: GeoReadOptions['fetch'] & { cache: 'no-store' } };
type Result<T> = Promise<{
  data: T | null;
  error?: unknown;
  status: number;
  response?: Response;
  headers?: Headers;
}>;
async function geoResult<T>(
  request: Promise<{
    data: T | null;
    error: unknown;
    status: number;
    response: Response;
    headers: ResponseInit['headers'];
  }>,
): Result<T> {
  const result = await request;
  return { ...result, headers: result.response?.headers ?? new Headers(result.headers) };
}

function commandOptions(options: GeoCommandOptions) {
  return { ...readOptions(options), headers: options.headers };
}

function readOptions(options?: GeoReadOptions): Options {
  return { ...options, fetch: { ...options?.fetch, cache: 'no-store' } };
}

export function geoQuery(client: KernelClient, body: GeoQuery, options?: GeoReadOptions): Result<GeoQueryPage> {
  return geoResult(client.geo.query.post(body, readOptions(options)));
}

export function geoBatchGet(client: KernelClient, body: GeoBatchQuery, options?: GeoReadOptions): Result<GeoBatchPage> {
  return geoResult(client.geo.locations.$batchGet.post(body, readOptions(options)));
}

export function geoPlaceGet(
  client: KernelClient,
  body: GeoPlaceRef,
  options?: GeoReadOptions,
): Result<GeoPlaceDetails> {
  return geoResult(client.geo.places.$get.post(body, readOptions(options)));
}

export function geoPlaceSearch(
  client: KernelClient,
  body: GeoPlaceSearch,
  options?: GeoReadOptions,
): Result<GeoPlaceMatches> {
  return geoResult(client.geo.places.$search.post(body, readOptions(options)));
}

export function geoPlaceReverse(
  client: KernelClient,
  body: GeoPlaceReverse,
  options?: GeoReadOptions,
): Result<GeoPlaceMatches> {
  return geoResult(client.geo.places.$reverse.post(body, readOptions(options)));
}

export function geoPlaceCandidate(
  client: KernelClient,
  body: GeoPlaceCandidateRef,
  options?: GeoReadOptions,
): Result<GeoPlaceCandidate> {
  return geoResult(client.geo.places.$candidate.post(body, readOptions(options)));
}

export function geoPlaceAdopt(
  client: KernelClient,
  body: GeoPlaceAdoption,
  options: GeoCommandOptions,
): Result<GeoPlaceSelection> {
  return geoResult(client.geo.places.$adopt.post(body, commandOptions(options)));
}

export function geoPlacePropose(
  client: KernelClient,
  body: GeoPlaceProposal,
  options: GeoCommandOptions,
): Result<GeoPlaceCandidateRef> {
  return geoResult(client.geo.places.$propose.post(body, commandOptions(options)));
}

export function geoPlaceRetire(
  client: KernelClient,
  body: GeoPlaceRetirement,
  options: GeoCommandOptions,
): Result<GeoPlaceRetired> {
  return geoResult(client.geo.places.$retire.post(body, commandOptions(options)));
}

export function geoPlaceBoundaryCandidate(
  client: KernelClient,
  body: GeoPlaceBoundaryCandidateRef,
  options?: GeoReadOptions,
): Result<GeoPlaceBoundaryCandidate> {
  return geoResult(client.geo.places.$boundaryCandidate.post(body, readOptions(options)));
}

export function geoPlaceProposeBoundary(
  client: KernelClient,
  body: GeoPlaceBoundaryProposal,
  options: GeoCommandOptions,
): Result<GeoPlaceBoundaryCandidateRef> {
  return geoResult(client.geo.places.$proposeBoundary.post(body, commandOptions(options)));
}

type SubjectSearchBody = NonNullable<Parameters<KernelClient['subjects']['$search']['post']>[0]>;
export type GeoScopedSearchBody = Extract<SubjectSearchBody, { geoClusters: GeoScopedClusterRequest }>;

export type GeoScopedZoneBody = Pick<ZoneReadPageBody, 'languages'> & {
  target: { route: string };
  geoClusters: GeoScopedClusterRequest;
};

/** The caller supplies the quoted revision from its current native Zone head. */
export type GeoScopedZoneOptions = GeoReadOptions & { headers: { 'if-match': string } };

export type GeoScopedClusterResult = Awaited<Result<GeoClusterPage>>;

export async function geoSearchClusters(
  client: KernelClient,
  body: GeoScopedSearchBody,
  options?: GeoReadOptions,
): Promise<GeoScopedClusterResult> {
  const result = await geoResult(client.subjects.$search.post(body, readOptions(options)));
  return { ...result, data: result.data && 'items' in result.data ? result.data : null };
}

export async function geoZoneClusters(
  client: KernelClient,
  zoneId: string,
  body: GeoScopedZoneBody,
  options: GeoScopedZoneOptions,
): Promise<GeoScopedClusterResult> {
  const result = await geoResult(
    client.zones({ id: zoneId }).$readPage.post(body, {
      ...readOptions(options),
      headers: options.headers,
    }),
  );
  return { ...result, data: result.data && 'items' in result.data ? result.data : null };
}
