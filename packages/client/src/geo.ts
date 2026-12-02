import type { GeoBatchPage, GeoBatchQuery, GeoQuery, GeoQueryPage } from '@rezics/geo-contract';
import type { KernelClient } from './index.ts';

export type GeoReadOptions = {
  headers?: Record<string, string>;
  fetch?: Pick<RequestInit, 'signal' | 'credentials'>;
};

type Options = Omit<GeoReadOptions, 'fetch'> & { fetch: GeoReadOptions['fetch'] & { cache: 'no-store' } };
type Result<T> = Promise<{ data: T | null; error?: unknown; status: number }>;
type ReadEndpoint<Body, Page> = { post(body: Body, options: Options): Result<Page> };

type GeoReadClient = {
  query: ReadEndpoint<GeoQuery, GeoQueryPage>;
  locations: { $batchGet: ReadEndpoint<GeoBatchQuery, GeoBatchPage> };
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
