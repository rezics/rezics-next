import { classifyArtifactSource, type ArtifactSource } from './artifacts.ts';

export const catalogueFileLimits = { files: 12, locations: 32 } as const;
// One direct holder plus its separately reviewed MediaObjects.
export const maxCatalogueLocations = (1 + catalogueFileLimits.files) * catalogueFileLimits.locations;

type Part = {
  property: { id: string; data_type?: string };
  value: { type: string; content?: unknown };
};

export type CatalogueFileStatement = Part & { id?: string; qualifiers?: readonly Part[] };
type FileIdentity =
  | { status: 'complete'; sha256: string; size: number }
  | { status: 'partial'; sha256?: string; size?: number }
  | { status: 'ambiguous'; sha256?: never; size?: never };

export type CatalogueFileLocation = {
  url: string;
  source: ArtifactSource;
  statement?: string;
  format?: string;
  formats?: string[];
} & FileIdentity;

function content(part: Part, datatype: string) {
  if (part.property.data_type !== undefined && part.property.data_type !== datatype) return;
  return part.value.type === 'value' ? part.value.content : undefined;
}

function digest(part: Part) {
  const value = content(part, 'string');
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : undefined;
}

function byteSize(part: Part) {
  const value = content(part, 'quantity');
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  if (Object.keys(value).length !== 2 || !('unit' in value) || value.unit !== 'http://www.wikidata.org/entity/Q8799')
    return;
  if (!('amount' in value) || typeof value.amount !== 'string' || !/^\+[1-9][0-9]*(?:\.0+)?$/.test(value.amount))
    return;
  const size = Number(value.amount);
  return Number.isSafeInteger(size) ? size : undefined;
}

function parts(values: readonly Part[], property: string) {
  return values.filter((value) => value.property.id === property);
}

function formats(values: readonly Part[]) {
  return [
    ...new Set(
      parts(values, 'schema:encodingFormat').flatMap((part) => {
        const value = content(part, 'string');
        return typeof value === 'string' && value.trim() ? [value] : [];
      }),
    ),
  ];
}

type Evidence = { sizes: Set<number | undefined>; digests: Set<string | undefined> };
const evidence = (): Evidence => ({ sizes: new Set(), digests: new Set() });
function observe(target: Evidence, claims: Evidence) {
  for (const size of claims.sizes) target.sizes.add(size);
  for (const hash of claims.digests) target.digests.add(hash);
}
function ambiguous({ sizes, digests }: Evidence) {
  return sizes.size > 1 || digests.size > 1 || sizes.has(undefined) || digests.has(undefined);
}

function fileClaims(statements: readonly CatalogueFileStatement[]) {
  const result = evidence();
  for (const row of statements) {
    if (row.property.id === 'wdt:P3575') result.sizes.add(byteSize(row));
    if (row.property.id !== 'wdt:P4092') continue;
    const algorithms = parts(row.qualifiers ?? [], 'rezics:hashAlgorithm').map((part) => content(part, 'string'));
    if (algorithms.some((algorithm) => typeof algorithm === 'string' && /^sha-?256$/i.test(algorithm))) {
      result.digests.add(algorithms.length === 1 ? digest(row) : undefined);
    }
  }
  return result;
}

function identity(claims: Evidence): FileIdentity {
  if (ambiguous(claims)) return { status: 'ambiguous' };
  const [sha256] = claims.digests;
  const [size] = claims.sizes;
  if (sha256 && size !== undefined) return { status: 'complete', sha256, size };
  return { status: 'partial', ...(sha256 ? { sha256 } : {}), ...(size !== undefined ? { size } : {}) };
}

/** A file inside a bundle may have a checksum and byte length but no independent origin. */
export function catalogueFileIdentity(type: string, statements: readonly CatalogueFileStatement[]) {
  if (type !== 'schema:MediaObject') return;
  const claims = fileClaims(statements);
  if (claims.sizes.size || claims.digests.size) return identity(claims);
}

/**
 * Read a single Subject's already selected and disclosed statements. A bare URL stays a link.
 * File-wide evidence applies only to an exact MediaObject. An asset or package may ship different
 * files. Never borrow one location's checksum, length or format for its neighbours.
 */
export function catalogueFileSources(
  type: string,
  statements: readonly CatalogueFileStatement[],
): CatalogueFileLocation[] {
  const file = type === 'schema:MediaObject';
  const shared = file ? fileClaims(statements) : evidence();
  const commonFormats = file ? formats(statements) : [];
  const observations = new Map<string, Evidence>();
  const expectedSizes = new Map<string, Set<number>>();
  const records = statements.flatMap((statement) => {
    if (statement.property.id !== 'schema:contentUrl') return [];
    const address = content(statement, 'url');
    if (typeof address !== 'string' || address.length > 1500) return [];
    const source = classifyArtifactSource(address);
    if (!source) return [];
    const qualifiers = statement.qualifiers ?? [];
    const claims = evidence();
    observe(claims, shared);
    for (const part of parts(qualifiers, 'schema:sha256')) claims.digests.add(digest(part));
    for (const part of parts(qualifiers, 'wdt:P3575')) claims.sizes.add(byteSize(part));
    const key = file ? '' : new URL(source.url).href;
    const observed = observations.get(key) ?? evidence();
    observe(observed, claims);
    observations.set(key, observed);
    if (!ambiguous(claims)) {
      const [hash] = claims.digests;
      const [size] = claims.sizes;
      if (hash && size !== undefined) {
        const sizes = expectedSizes.get(hash) ?? new Set();
        sizes.add(size);
        expectedSizes.set(hash, sizes);
      }
    }
    const labels = parts(qualifiers, 'schema:encodingFormat').length ? formats(qualifiers) : commonFormats;
    return [
      {
        observed,
        claims,
        location: {
          url: source.url,
          source,
          ...(statement.id ? { statement: statement.id } : {}),
          ...(labels.length ? { formats: labels } : {}),
          ...(labels.length === 1 ? { format: labels[0]! } : {}),
        },
      },
    ];
  });
  return records.map(({ observed, claims, location }): CatalogueFileLocation => {
    if (ambiguous(observed)) return { ...location, status: 'ambiguous' };
    const [sha256] = claims.digests;
    if (sha256 && (expectedSizes.get(sha256)?.size ?? 0) > 1) return { ...location, status: 'ambiguous' };
    return { ...location, ...identity(claims) };
  });
}
