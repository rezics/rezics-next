import { catalogueLimits } from './catalogue.ts';
import { solverLimits, type PackageLock, type SolveEdge } from './solver.ts';

// Project inputs may come from offline tools. Only project facts survive capture. Never copy a whole
// receipt, service URL, account, ledger transaction, download link or executable installer instruction.
export function record(value: unknown) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected a project record.');
  return value as Record<string, unknown>;
}

export function list(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length > limit) throw new Error('Invalid or oversized project collection.');
  return value;
}

export function text(value: unknown, max = 256) {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    !value.trim() ||
    /[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u.test(value)
  )
    throw new Error('Invalid project text.');
  return value;
}

// The native terms field may contain paragraphs. Preserve them verbatim for changes and review.
function terms(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048 || !value.trim()) throw new Error('Invalid terms.');
  text(value.replace(/[\r\n\t]/gu, ' '), 2048);
  return value;
}

function choice<const T extends string>(value: unknown, choices: T[]): T {
  if (!choices.includes(value as T)) throw new Error('Unexpected project record type.');
  return value as T;
}

export function positive(value: unknown, limit = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > limit)
    throw new Error('Invalid project count or revision.');
  return value;
}

function bool(value: unknown) {
  if (typeof value !== 'boolean') throw new Error('Expected an explicit project flag.');
  return value;
}

function strings(value: unknown, limit: number, size = 256) {
  return [...new Set(list(value, limit).map((row) => text(row, size)))].sort();
}

function unique(values: string[]) {
  if (new Set(values).size !== values.length) throw new Error('Ambiguous project selection.');
}

export function pin(value: unknown) {
  const data = record(value);
  const sha256 = text(data.sha256);
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Invalid project file digest.');
  return { sha256, size: positive(data.size) };
}

function byId(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function reference(value: unknown) {
  const row = record(value);
  return { packageId: text(row.packageId), releaseId: text(row.releaseId) };
}

function packageLock(value: unknown): PackageLock {
  const lock = record(value);
  const releases = list(lock.releases, solverLimits.selected).map(reference);
  if (lock.version !== 1 || !releases.length) throw new Error('A resolved package lock is required.');
  unique(releases.map((row) => row.packageId));
  unique(releases.map((row) => row.releaseId));
  return { version: 1, releases };
}

function edges(value: unknown, lock: PackageLock): SolveEdge[] | null {
  if (value === null) return null;
  const pins = new Map(lock.releases.map((row) => [row.packageId, row.releaseId]));
  function selected(item: unknown) {
    if (item === null) return null;
    const ref = reference(item);
    if (pins.get(ref.packageId) !== ref.releaseId) throw new Error('Dependency references an unlocked release.');
    return ref;
  }
  const result = list(value, solverLimits.relations + solverLimits.roots).map((entry) => {
    const edge = record(entry),
      required = record(edge.requirement);
    const from = selected(edge.from),
      to = selected(edge.to);
    const via = choice(edge.via, ['direct', 'provides', 'replacesPackage', 'external']);
    const kind = choice(edge.kind, ['root', 'requires', 'recommends', 'suggests']);
    const external = required.external === undefined ? false : bool(required.external);
    if ((via === 'external') !== external || external !== (to === null) || (kind === 'root') !== (from === null))
      throw new Error('Inconsistent dependency evidence.');
    return {
      from,
      to,
      via,
      kind,
      requirement: {
        packageId: text(required.packageId),
        ...(required.releaseId === undefined ? {} : { releaseId: text(required.releaseId) }),
        ...(required.constraint === undefined
          ? {}
          : { constraint: text(required.constraint, solverLimits.expression) }),
        ...(external ? { external } : {}),
      },
    };
  });
  if (!result.some((row) => row.kind === 'root')) throw new Error('Missing project root.');
  return result;
}

function subject(value: unknown) {
  const node = record(value),
    rights = record(node.rights);
  const type = choice(node.type, [
    'rezics:PackageRelease',
    'rezics:Package',
    'rezics:CreativeAsset',
    'rezics:AssetVersion',
    'schema:MediaObject',
  ]);
  const artifacts = list(node.artifacts, catalogueLimits.locations)
    .map(pin)
    .sort((a, b) => byId(a.sha256, b.sha256));
  unique(artifacts.map((item) => item.sha256));
  // The manifest can contain incomplete alternate encodings even on a complete record.
  const unpinned =
    node.locations === undefined
      ? bool(node.unpinned)
      : list(node.locations, catalogueLimits.locations).some((entry) => record(entry).status !== 'complete');
  const raw = strings(rights.licenses, 64, 2048);
  const licenses = raw.filter((link) => {
    if (!URL.canParse(link)) return false;
    const url = new URL(link);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  });
  return {
    id: text(node.id),
    type,
    label: text(node.label, 1024),
    revision: positive(node.revision),
    partial: bool(node.partial) || licenses.length !== raw.length,
    unpinned,
    rights: { licenses, names: strings(rights.names, 64, 512) },
    artifacts,
  };
}

export function catalogueSelection(value: unknown) {
  const input = record(value);
  const manifest = input.manifest === undefined ? input : record(input.manifest);
  if (manifest.version !== 1) throw new Error('Select a version 1 distribution manifest.');
  const context = text(manifest.context),
    release = text(manifest.release);
  const lock = packageLock(manifest.lock);
  let evidence: unknown = manifest.edges ?? null;
  if (input.manifest !== undefined) {
    const result = record(input.result);
    if (
      result.status !== 'resolved' ||
      context !== input.context ||
      release !== input.release ||
      JSON.stringify(packageLock(result.lock)) !== JSON.stringify(lock)
    )
      throw new Error('The plan and manifest must describe the same selection.');
    evidence = result.edges;
  }
  const nodes = list(manifest.nodes, catalogueLimits.records)
    .map(subject)
    .sort((a, b) => byId(a.id, b.id));
  unique(nodes.map((node) => node.id));
  const subjects = new Map(nodes.map((node) => [node.id, node.type]));
  if (lock.releases.some((ref) => subjects.get(ref.releaseId) !== 'rezics:PackageRelease'))
    throw new Error('Missing selected package release.');
  const links = list(manifest.links, catalogueLimits.records ** 2 * 3)
    .map((item) => {
      const link = record(item);
      const from = text(link.from),
        to = text(link.to);
      if (!subjects.has(from)) throw new Error('Missing parent for project content.');
      return {
        from,
        to,
        property: choice(link.property, ['rezics:includesAsset', 'rezics:includesPackage', 'rezics:hasFile']),
      };
    })
    .sort((a, b) => byId(a.from, b.from) || byId(a.property, b.property) || byId(a.to, b.to));
  return {
    version: 1 as const,
    context,
    release,
    lock,
    edges: edges(evidence, lock),
    partial: bool(manifest.partial),
    omissions: strings(manifest.omissions, catalogueLimits.records),
    nodes,
    links,
  };
}

function order(value: unknown) {
  const row = record(value),
    offer = record(row.offer),
    grant = record(offer.license);
  const status = choice(row.status, ['held', 'settled', 'refunded']);
  const downloadable = bool(row.downloadable);
  if (row.ownShare !== null || (downloadable && status === 'refunded')) throw new Error('Select buyer orders.');
  const files = list(offer.files, 8)
    .map((file) => ({ name: text(record(file).name, 128), ...pin(file) }))
    .sort((a, b) => byId(a.name, b.name));
  if (!files.length) throw new Error('Missing purchased files.');
  unique(files.map((file) => file.name.toLowerCase()));
  unique(files.map((file) => file.sha256));
  return {
    orderId: text(row.orderId),
    revision: positive(row.revision),
    status,
    downloadable,
    ownShare: null,
    offer: {
      id: text(offer.id, 64),
      title: text(offer.title, 144),
      version: text(offer.version, 144),
      kind: choice(offer.kind, ['asset', 'package', 'bundle', 'file']),
      productId: text(offer.productId),
      targetId: text(offer.targetId),
      requires: strings(offer.requires, 8, 64),
      files,
      license: {
        name: text(grant.name, 144),
        terms: terms(grant.terms),
        seats: positive(grant.seats, 10000),
        commercial: bool(grant.commercial),
        modify: bool(grant.modify),
        training: bool(grant.training),
        redistribute: bool(grant.redistribute),
        attribution: bool(grant.attribution),
      },
    },
  };
}

// The current and a historical refunded purchase can legitimately name the same offer.
// Capture current prerequisites by exact offer. Audit their availability independently.
export function orderSelection(pages: unknown, ids?: readonly string[]) {
  let assetId: string | undefined;
  const results = list(pages, 16).flatMap((value) => {
    const page = record(value);
    const source = page.receipt === undefined ? page : record(page.receipt);
    if (source.assetId !== undefined) {
      assetId ??= text(source.assetId);
      if (assetId !== source.assetId) throw new Error('Choose buyer pages from one test book.');
    }
    return list(source.orders, 12).map(order);
  });
  return selectOrders(results, ids);
}

export function readOrders(value: unknown) {
  return selectOrders(list(value, 192).map(order));
}

function selectOrders(rows: ReturnType<typeof order>[], ids?: readonly string[]) {
  const sorted = rows.sort((a, b) => byId(a.orderId, b.orderId));
  unique(sorted.map((row) => row.orderId));
  const current = sorted.filter((row) => row.status !== 'refunded');
  unique(current.map((row) => row.offer.id));
  if (ids === undefined) return sorted;
  if (!ids.length) throw new Error('Choose at least one order.');
  const pending = new Set(strings(ids, 192));
  const all = new Map(sorted.map((row) => [row.orderId, row]));
  const byOffer = new Map(current.map((row) => [row.offer.id, row]));
  for (const id of pending) {
    const item = all.get(id);
    if (!item) throw new Error('Selected order missing from the supplied pages.');
    for (const need of item.offer.requires) {
      const dependency = byOffer.get(need);
      if (dependency) pending.add(dependency.orderId);
    }
  }
  return sorted.filter((row) => pending.has(row.orderId));
}
