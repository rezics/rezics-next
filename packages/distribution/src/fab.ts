// Read-only Fab Agent API. All acquisition decisions stay with the provider.
const origin = 'https://www.fab.com';
const uid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const limit = 2 * 1024 ** 2;
type Data = Record<string, unknown>;
function record(value: unknown): Data {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a Fab record.');
  return value as Data;
}
function records(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max) throw new Error('Invalid Fab result size.');
  return value.map(record);
}
function label(value: unknown, max = 200) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)
  )
    throw new Error('Invalid Fab metadata.');
  return value.trim();
}
function listingId(value: unknown) {
  if (typeof value !== 'string' || !uid.test(value)) throw new Error('Choose a Fab listing UUID.');
  return value;
}
const flag = (value: unknown) => (typeof value === 'boolean' ? value : null);
const strings = (input: unknown) => (Array.isArray(input) ? input.slice(0, 80).map((value) => label(value)) : []);
export type FabReaderOptions = {
  fetcher?: (url: string, init: RequestInit) => Promise<Response>;
  signal?: AbortSignal;
};

async function read(path: string, options: FabReaderOptions) {
  const signal = AbortSignal.timeout(15000);
  const url = origin + '/p/agents/' + path;
  const response = await (options.fetcher ?? fetch)(url, {
    method: 'GET',
    headers: { accept: 'application/json' },
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: options.signal ? AbortSignal.any([signal, options.signal]) : signal,
  });
  if (
    response.status !== 200 ||
    response.redirected ||
    !response.body ||
    Number(response.headers.get('content-length')) > limit
  ) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 429) throw new Error('Fab rate limit reached. Wait before requesting another page.');
    if (response.status === 403) throw new Error('Fab restricted this listing. Check its availability on Fab.');
    throw new Error('Fab metadata unavailable (HTTP ' + response.status + ').');
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      if (part.value.length > limit - size) throw new Error('Fab metadata exceeds 2 MiB.');
      bytes.set(part.value, size);
      size += part.value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))));
}
function seller(row: Data) {
  return { sellerId: label(row.sellerId, 128), name: label(row.sellerName) };
}
function project(row: Data) {
  const id = listingId(row.uid);
  const url = origin + '/listings/' + id;
  if (row.isMature !== false || row.fabUrl !== url) throw new Error('Fab listing is unavailable for anonymous review.');
  const score = row.ratings ? record(row.ratings) : {};
  return {
    provider: 'fab' as const,
    id,
    url,
    title: label(row.title),
    seller: seller(record(row.user)),
    category:
      typeof row.productType === 'string'
        ? label(row.productType)
        : row.productType === null
          ? 'bundle'
          : label(row.listingType),
    free: flag(row.isFree),
    availableInEurope: flag(row.availableInEurope),
    aiGenerated: flag(row.isAiGenerated),
    aiForbidden: flag(row.isAiForbidden),
    ratings:
      typeof score.total === 'number' &&
      Number.isSafeInteger(score.total) &&
      score.total > 0 &&
      typeof score.averageRating === 'number' &&
      score.averageRating >= 0 &&
      score.averageRating <= 5
        ? { average: score.averageRating, count: score.total }
        : null,
    licenses: records(row.licenses, 64).map((item) => ({
      id: label(item.uid),
      name: label(item.name),
      free: flag(item.isFree),
    })),
    formats: records(row.assetFormats, 128).map((item) => {
      const details = item.technicalSpecs ? record(item.technicalSpecs) : {};
      return {
        code: label(record(item.assetFormatType).code),
        unreal: strings(details.unrealEngineEngineVersions),
        unity:
          typeof details.unityMinimalCompatibleVersion === 'string'
            ? label(details.unityMinimalCompatibleVersion)
            : null,
      };
    }),
  };
}

export type FabSearch = {
  query?: string;
  format?: string;
  kind?: string;
  free?: boolean;
  seller?: string;
  withinBundle?: string;
  license?: string;
  minRating?: number;
  aiGenerated?: boolean;
  engineVersion?: string;
  count?: number;
  cursor?: string;
};

function page(count = 6, cursor?: string) {
  if (!Number.isInteger(count) || count < 1 || count > 24) throw new Error('Choose 1 to 24 results.');
  const params = new URLSearchParams({ count: String(count) });
  if (cursor !== undefined) params.set('cursor', label(cursor, 4096));
  return params;
}
function next(data: Data) {
  const value = record(data.cursors).next;
  return value === null ? null : label(value, 4096);
}
export async function searchFab(query: FabSearch, options: FabReaderOptions = {}) {
  const params = page(query.count, query.cursor);
  if (!query.query && !query.seller && !query.withinBundle && !query.kind && !query.format)
    throw new Error('Narrow the Fab search.');
  if (query.query !== undefined) params.set('q', label(query.query, 500));
  for (const [name, value] of [
    ['asset_formats', query.format],
    ['listing_types', query.kind],
    ['licenses', query.license],
    ['sellers', query.seller],
    ['min_unreal_engine_version', query.engineVersion],
  ] as const) {
    if (value === undefined) continue;
    if (!/^[a-z0-9._-]{1,128}$/i.test(value)) throw new Error('Choose one Fab filter value.');
    params.set(name, value);
  }
  if (query.withinBundle !== undefined) params.set('bundle_id', listingId(query.withinBundle));
  if (query.free !== undefined) params.set('is_free', String(query.free));
  if (query.aiGenerated !== undefined) params.set('is_ai_generated', String(query.aiGenerated));
  if (query.minRating !== undefined) {
    if (!Number.isFinite(query.minRating) || query.minRating < 1 || query.minRating > 5)
      throw new Error('Choose a rating from 1 to 5.');
    params.set('min_average_rating', String(Math.floor(query.minRating)));
  }
  const data = await read('listings/search?' + params, options);
  const results = records(data.results, 24)
    .filter((row) => row.isMature === false)
    .map(project)
    .filter((row) => query.minRating === undefined || (row.ratings && row.ratings.average >= query.minRating));
  return { results, next: next(data) };
}
export async function searchFabSellers(
  query: string,
  options: FabReaderOptions & { count?: number; cursor?: string } = {},
) {
  const params = page(options.count, options.cursor);
  const name = label(query, 250);
  if (name.length < 3) throw new Error('Use at least three characters for the seller.');
  params.set('q', name);
  const data = await read('sellers/search?' + params, options);
  return { results: records(data.results, 24).map(seller), next: next(data) };
}
export async function readFabListing(id: string, options: FabReaderOptions = {}) {
  const listing = project(await read('listings/' + listingId(id), options));
  if (listing.id !== id) throw new Error('Unexpected Fab identity.');
  return listing;
}

// A marketplace listing is acquisition evidence. Never turn it into a download, grant or
// asserted creator identity. The caller chooses whether it represents one work or a pack.
export function fabDraft(listing: Awaited<ReturnType<typeof readFabListing>>, as: 'asset' | 'pack') {
  const kinds = new Map([
    ['3d-model', 'model'],
    ['material', 'material'],
    ['animation', 'animation'],
    ['audio', 'audio'],
    ['vfx', 'vfx'],
    ['hdri', 'texture'],
    ['ui', 'ui'],
    ['sprites-and-flipbooks', 'sprite'],
  ]);
  if (listing.category === 'bundle' && as !== 'pack')
    throw new Error('Review bundle members separately or use a package.');
  const key = as === 'pack' ? 'rezics:packageKind' : 'rezics:assetKind';
  const value = as === 'pack' ? 'asset-pack' : (kinds.get(listing.category) ?? 'other');
  const claim = (id: string, content: string) => [{ property: { id }, value: { type: 'value' as const, content } }];
  return {
    type: as === 'pack' ? 'rezics:Package' : 'rezics:CreativeAsset',
    labels: { en: label(listing.title) },
    statements: {
      [key]: claim(key, value),
      'schema:acquireLicensePage': claim('schema:acquireLicensePage', origin + '/listings/' + listingId(listing.id)),
    },
  };
}
