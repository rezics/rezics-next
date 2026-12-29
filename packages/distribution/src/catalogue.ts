import { readNativeSpoilerLevel } from '@rezics/filter';
import {
  catalogueFileIdentity,
  catalogueFileLimits,
  catalogueFileSources,
  type CatalogueFileStatement,
} from './catalogue-files.ts';
import {
  solvePackages,
  type ExternalRequirement,
  type PackageCandidate,
  type ReleaseRef,
  type Requirement,
  type SolveRequest,
} from './solver.ts';

export type CatalogueStatement = CatalogueFileStatement & { id: string; rank: string };
export type CatalogueRecord = {
  id: string;
  type: string;
  label: string;
  revision: number;
  context: string;
  release: string;
  statements: Readonly<Record<string, readonly CatalogueStatement[]>>;
  /** A relation omitted from a truncated or unresolved native read cannot be assumed empty. */
  incomplete?: readonly string[];
};
export type IncomingProperty = 'releaseOfPackage' | 'provides' | 'replacesPackage' | 'versionOfAsset';
export type CatalogueSource = {
  /** A solve needs constraints. A manifest reopens selected records for their contents and listings. */
  get: (id: string, purpose?: 'solve' | 'manifest' | 'files') => Promise<CatalogueRecord | undefined>;
  incoming: (id: string, property: IncomingProperty) => Promise<{ ids: string[]; partial: boolean }>;
};
export type CatalogueRequest = {
  ids: readonly string[];
  optional?: SolveRequest['optional'];
  allowReplacements?: boolean;
  external?: readonly ExternalRequirement[] | undefined;
  pins?: readonly ReleaseRef[] | undefined;
};
export const packageTerms = [
  'requires',
  'recommends',
  'suggests',
  'conflictsWith',
  'provides',
  'replacesPackage',
] as const;
export const catalogueLimits = {
  roots: 8,
  records: 64,
  inversePages: 32,
  pool: 24,
  assets: 24,
  ...catalogueFileLimits,
} as const;
const packageType = 'rezics:Package',
  releaseType = 'rezics:PackageRelease',
  conceptType = 'skos:Concept';
const belongs = 'rezics:releaseOfPackage';
const only = (items: readonly string[]) => (items.length === 1 ? items[0] : undefined);

export function visibleStatement(row: CatalogueStatement) {
  return (
    (row.rank === 'normal' || row.rank === 'preferred') &&
    (row.qualifiers ?? []).every(
      (q) =>
        q.property.id !== 'rezics:spoilerLevel' ||
        (q.value.type === 'value' && readNativeSpoilerLevel(q.value.content) === '0'),
    )
  );
}

export function selectedFacts(record: CatalogueRecord, property: string) {
  const rows = (record.statements[property] ?? []).filter(
    (row) => row.property.id === property && visibleStatement(row),
  );
  // Rank on a relation is scoped to its target slot. A preferred edge cannot remove another dependency.
  return rows.some((r) => r.rank === 'preferred' && r.property.data_type !== 'wikibase-item')
    ? rows.filter((r) => r.rank === 'preferred')
    : rows;
}
export function factValues(record: CatalogueRecord, property: string) {
  return selectedFacts(record, property).flatMap(({ value }) =>
    value.type === 'value' && typeof value.content === 'string' && value.content.trim() ? [value.content] : [],
  );
}

const fileProperties = ['schema:contentUrl', 'schema:encodingFormat', 'wdt:P4092', 'wdt:P3575'];
function fileFacts(record: CatalogueRecord) {
  return fileProperties.flatMap((p) => selectedFacts(record, p));
}
export function locationsOf(record: CatalogueRecord) {
  return catalogueFileSources(record.type, fileFacts(record));
}

export function fileEvidence(record: CatalogueRecord) {
  const facts = fileFacts(record);
  const locations = catalogueFileSources(record.type, facts);
  const identity = locations.length ? undefined : catalogueFileIdentity(record.type, facts);
  return {
    id: record.id,
    type: record.type,
    label: record.label,
    revision: record.revision,
    ...(identity && { identity }),
    locations: locations.slice(0, catalogueLimits.locations),
    partial:
      locations.length > catalogueLimits.locations || fileProperties.some((key) => record.incomplete?.includes(key)),
  };
}

/** A file linked through hasFile is independently identified and keeps its own evidence. */
export async function readCatalogueFiles(source: CatalogueSource, record: CatalogueRecord) {
  const files = [fileEvidence(record)];
  const ids = [...new Set(factValues(record, 'rezics:hasFile'))];
  let partial = !!record.incomplete?.includes('rezics:hasFile') || ids.length > catalogueLimits.files;
  for (const id of ids.slice(0, catalogueLimits.files)) {
    const file = await source.get(id, 'files');
    if (
      !file ||
      file.id !== id ||
      file.type !== 'schema:MediaObject' ||
      file.release !== record.release ||
      file.context !== record.context
    ) {
      partial = true;
      continue;
    }
    files.push(fileEvidence(file));
  }
  return { files, partial: partial || files.some((file) => file.partial) };
}

type Relation = (typeof packageTerms)[number];
type Edge = { target: string; constraint?: string };
function relations(record: CatalogueRecord, kind: Relation) {
  const key = 'rezics:' + kind;
  if (record.incomplete?.includes(key)) return;
  const edges: Edge[] = [];
  for (const row of record.statements[key] ?? []) {
    if (row.rank === 'deprecated') continue;
    if (
      row.property.id !== key ||
      !visibleStatement(row) ||
      row.value.type !== 'value' ||
      typeof row.value.content !== 'string' ||
      !row.value.content.trim()
    )
      return;
    const constraints = (row.qualifiers ?? []).filter((part) => part.property.id === 'rezics:versionConstraint');
    const value = constraints[0]?.value;
    if (
      constraints.length > 1 ||
      (value && (value.type !== 'value' || typeof value.content !== 'string' || !value.content.trim()))
    )
      return;
    edges.push({ target: row.value.content, ...(value ? { constraint: value.content as string } : {}) });
  }
  return edges;
}
const parent = (record: CatalogueRecord) =>
  record.incomplete?.includes(belongs) ? undefined : only(factValues(record, belongs));

/** Resolve a finite frontier of current visible evidence. Incoming links are discovery hints only.
 * Reopen each candidate to bind its exact version, parent and all constraints in the same context. */
export async function readPackagePlan(source: CatalogueSource, request: CatalogueRequest) {
  if (!request.ids.length || request.ids.length > catalogueLimits.roots) throw new Error('Choose one to eight roots.');
  if ((request.pins?.length ?? 0) > 128) throw new Error('Too many package pins.');
  const records = new Map<string, CatalogueRecord | undefined>();
  const unopened = new Set<string>();
  let context: string | undefined, release: string | undefined;
  async function read(id: string) {
    if (records.has(id)) return records.get(id);
    if (records.size >= catalogueLimits.records) {
      unopened.add(id);
      return;
    }
    const record = await source.get(id, 'solve');
    if (record?.id !== id || (context !== undefined && (context !== record.context || release !== record.release))) {
      records.set(id, undefined);
      unopened.add(id);
      return;
    }
    context = record.context;
    release = record.release;
    records.set(id, record);
    return record;
  }

  const roots: Requirement[] = [];
  const incomplete = new Set<string>();
  const todo = new Set<string>();
  const pools = new Set<string>();
  const poolFor = new Map<string, Set<string>>();
  const directTarget = (record: CatalogueRecord): Requirement | undefined => {
    if (record.type === releaseType) {
      const id = parent(record);
      if (id) return { packageId: id, releaseId: record.id };
      return;
    }
    return {
      packageId: record.id,
      ...(record.type === packageType || record.type === conceptType ? {} : { external: true }),
    };
  };
  function queue(id: string, pool: string) {
    if (todo.size >= catalogueLimits.records && !todo.has(id)) {
      incomplete.add(pool);
      return;
    }
    todo.add(id);
    const from = poolFor.get(id) ?? new Set<string>();
    from.add(pool);
    poolFor.set(id, from);
  }
  for (const id of new Set(request.ids)) {
    const record = await read(id);
    if (!record || ![packageType, releaseType, conceptType].includes(record.type))
      throw new Error('Package unavailable.');
    const root = directTarget(record);
    if (!root) throw new Error('Release has no unambiguous package.');
    roots.push(root);
    if (root.releaseId) queue(root.releaseId, root.packageId);
    else pools.add(root.packageId);
  }

  let pages = 0;
  const expanded = new Set<string>();
  const candidates: PackageCandidate[] = [];
  const environment = new Set<string>();
  const invalid = new Set<string>();
  const examined = new Set<string>();
  async function expand(pool: string) {
    const target = await read(pool);
    if (!target) {
      incomplete.add(pool);
      return;
    }
    // Open pins outside the first inverse page only after reaching their package.
    for (const pin of request.pins ?? []) if (pin.packageId === pool) queue(pin.releaseId, pool);
    const lookups: IncomingProperty[] = [];
    if (target.type === packageType) lookups.push('releaseOfPackage');
    lookups.push('provides');
    if (request.allowReplacements && target.type === packageType) lookups.push('replacesPackage');
    for (const property of lookups) {
      if (++pages > catalogueLimits.inversePages) {
        incomplete.add(pool);
        break;
      }
      const page = await source.incoming(pool, property);
      if (page.partial || page.ids.length > catalogueLimits.pool) incomplete.add(pool);
      for (const id of page.ids.slice(0, catalogueLimits.pool)) queue(id, pool);
    }
  }
  async function candidate(id: string) {
    const row = await read(id);
    if (!row || row.type !== releaseType) return;
    const packageId = parent(row);
    if (!packageId || (await read(packageId))?.type !== packageType) return;
    const versions = factValues(row, 'rezics:versionLabel');
    if (versions.length > 1 || row.incomplete?.includes('rezics:versionLabel')) return;
    const edges: Partial<Record<Relation, Requirement[]>> = {};
    for (const name of packageTerms) {
      const optional = name === 'suggests' || name === 'recommends';
      const active =
        name === 'requires' ||
        (name === 'recommends' && !!request.optional && request.optional !== 'none') ||
        (name === 'suggests' && request.optional === 'all');
      if (name === 'replacesPackage' && !request.allowReplacements) continue;
      const entries = relations(row, name);
      if (!entries) {
        if (!optional) return;
        if (active) incomplete.add(packageId);
        continue;
      }
      for (const { target, constraint } of entries) {
        if (optional && !active) {
          (edges[name] ??= []).push({ packageId: target, ...(constraint ? { constraint } : {}) });
          continue;
        }
        const record = await read(target);
        const reference = record && directTarget(record);
        if (optional && !reference) {
          incomplete.add(target);
          (edges[name] ??= []).push({ packageId: target, ...(constraint ? { constraint } : {}) });
          continue;
        }
        if (!reference || (reference.external && (name === 'provides' || name === 'replacesPackage'))) return;
        const requirement = { ...reference, ...(constraint ? { constraint } : {}) };
        (edges[name] ??= []).push(requirement);
        if (reference.external) {
          if (active || name === 'conflictsWith') environment.add(target);
        } else if (active) {
          if (reference.releaseId) queue(reference.releaseId, reference.packageId);
          else pools.add(reference.packageId);
        }
      }
    }
    return { packageId, releaseId: id, ...(versions.length ? { version: versions[0] } : {}), ...edges };
  }
  while (true) {
    const next = [...todo].find((id) => !examined.has(id));
    if (next !== undefined) {
      examined.add(next);
      const item = await candidate(next);
      if (item) candidates.push(item);
      else invalid.add(next);
      continue;
    }
    const pool = [...pools].find((id) => !expanded.has(id));
    if (pool === undefined) break;
    expanded.add(pool);
    await expand(pool);
  }
  for (const id of invalid) for (const pool of poolFor.get(id) ?? []) incomplete.add(pool);
  for (const candidate of candidates) {
    for (const pool of poolFor.get(candidate.releaseId) ?? []) {
      if (
        pool !== candidate.packageId &&
        !candidate.provides?.some((edge) => edge.packageId === pool) &&
        !candidate.replacesPackage?.some((edge) => edge.packageId === pool)
      )
        incomplete.add(pool);
    }
  }
  const options: SolveRequest = {
    roots,
    candidates,
    incomplete: [...incomplete],
    optional: request.optional,
    pins: request.pins,
    allowReplacements: request.allowReplacements,
    external: request.external,
  };
  const result = solvePackages(options);
  const entries = [...records.values()].flatMap((row) =>
    row
      ? [
          {
            id: row.id,
            type: row.type,
            label: row.label,
            revision: row.revision,
            ...(row.type === releaseType
              ? {
                  packageId: parent(row),
                  version: only(factValues(row, 'rezics:versionLabel')),
                  assets: factValues(row, 'rezics:includesAsset').slice(0, catalogueLimits.assets),
                  packages: factValues(row, 'rezics:includesPackage').slice(0, catalogueLimits.assets),
                  files: factValues(row, 'rezics:hasFile').slice(0, catalogueLimits.files),
                  locations: locationsOf(row).length,
                  contentsPartial: ['rezics:includesAsset', 'rezics:includesPackage', 'rezics:hasFile'].some(
                    (key) =>
                      row.incomplete?.includes(key) ||
                      factValues(row, key).length >=
                        (key === 'rezics:hasFile' ? catalogueLimits.files : catalogueLimits.assets) + 1,
                  ),
                }
              : {}),
          },
        ]
      : [],
  );
  return {
    context,
    release,
    result,
    entries,
    environment: [...environment],
    incomplete: [...incomplete],
    unavailable: unopened.size,
    candidates: candidates.map(({ packageId, releaseId, version }) => ({ packageId, releaseId, version })),
  };
}
export type CataloguePlan = Awaited<ReturnType<typeof readPackagePlan>>;

/** A caller can supply a finite set of already disclosed records for offline planning.
 * The caller decides whether its candidate lists are complete inside this snapshot. */
export function catalogueSnapshot(records: readonly CatalogueRecord[], complete = false): CatalogueSource {
  const byId = new Map(records.map((record) => [record.id, record]));
  if (records.length > 512 || byId.size !== records.length)
    throw new Error('Invalid snapshot size or duplicate record.');
  return {
    async get(id) {
      return byId.get(id);
    },
    async incoming(id, term) {
      const ids = records
        .filter(
          (item) =>
            item.type === (term === 'versionOfAsset' ? 'rezics:AssetVersion' : releaseType) &&
            factValues(item, 'rezics:' + term).includes(id),
        )
        .map((row) => row.id);
      return { ids, partial: !complete };
    },
  };
}
