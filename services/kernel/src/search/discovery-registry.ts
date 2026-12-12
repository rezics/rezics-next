import { RELEASE_LIMITS } from '@rezics/definitions';
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import { routeOf } from '../route/route.ts';
import type {
  DiscoveryCondition,
  DiscoveryFilterApplicability,
  DiscoveryDomain,
  DiscoveryKey,
  DiscoveryOwnerAdapter,
  DiscoveryOwnerAdapterSlots,
  DiscoveryOwnerKind,
  DiscoveryOwnerKey,
  DiscoveryOwnerRegistry,
  DiscoveryOwnerRegistration,
  DiscoveryOmittedKind,
  DiscoveryRegistration,
  DiscoveryRegistry,
  DiscoveryKindMetadata,
  DiscoveryRegistryOptions,
  DiscoveryTruth,
  KindCountEvidence,
} from './discovery.ts';

const SUBJECT_DOMAINS: readonly DiscoveryDomain[] = Object.freeze([
  'text',
  'kind',
  'type',
  'statement',
  'owner',
  'collection',
  'zone',
  'realm',
]);
const ACCOUNT_DOMAINS: readonly DiscoveryDomain[] = Object.freeze(['text', 'kind']);
const OWNER_DOMAINS = Object.freeze(['text', 'kind'] as const);
const COLLECTION_OWNER_DOMAINS = Object.freeze(['text', 'kind', 'collectionDirectory'] as const);
const UNAVAILABLE_OWNER_ADAPTERS: DiscoveryOwnerAdapterSlots = Object.freeze({
  collection: Object.freeze({ readiness: 'unavailable' }),
  review: Object.freeze({ readiness: 'unavailable' }),
  realm: Object.freeze({ readiness: 'unavailable' }),
  template: Object.freeze({ readiness: 'unavailable' }),
});

// Native registrations share a domain array for every kind in each owner class.
const nativeDomainGroups = new WeakMap<DiscoveryRegistry, readonly (readonly DiscoveryDomain[])[]>();
type KindDirectoryEntry = Readonly<{ kind: string; metadata: Readonly<Omit<DiscoveryKindMetadata, 'count'>> }>;
const nativeKindDirectories = new WeakMap<DiscoveryRegistry, readonly KindDirectoryEntry[]>();
const nativeDirectoryDigests = new WeakMap<DiscoveryRegistry, { omissions: string; digest: string }>();

function metadata(id: string, labels: Record<string, string>, icon: string) {
  if (
    !id ||
    typeof icon !== 'string' ||
    !icon ||
    typeof labels !== 'object' ||
    labels === null ||
    Array.isArray(labels) ||
    Object.keys(labels).length === 0 ||
    Object.values(labels).some((label) => typeof label !== 'string' || !label)
  )
    throw new TypeError('Discovery kinds require localized labels and an icon');
  return Object.freeze({ id, labels: Object.freeze({ ...labels }), icon });
}

/** Closed dispatch: released catalogue types and the Accounts source, with no arbitrary owner registration. */
export function createDiscoveryRegistry(options: DiscoveryRegistryOptions): DiscoveryRegistry & DiscoveryOwnerRegistry {
  const types = Object.entries(options.release.types);
  if (types.length > RELEASE_LIMITS.types) throw new RangeError('Discovery catalogue exceeds the release limit');
  const byKind = new Map<string, DiscoveryRegistration>();
  const ownerByKind = new Map<DiscoveryOwnerKind, DiscoveryOwnerRegistration>();
  for (const [kind, type] of types) {
    if (kind === 'account' || kind === 'collection' || kind === 'review' || kind === 'realm' || kind === 'template')
      throw new TypeError(`The ${kind} kind is reserved for its discovery owner`);
    byKind.set(
      kind,
      Object.freeze({
        owner: 'semantic',
        kind,
        summary: 'subject',
        domains: SUBJECT_DOMAINS,
        metadata: metadata(kind, type.labels, options.semantic.icons[kind]!),
        source: options.semantic.source,
        hydrate: options.semantic.hydrate,
        ...(options.semantic.hydrateCurrent && { hydrateCurrent: options.semantic.hydrateCurrent }),
      }),
    );
  }

  function ownerAdapter<K extends DiscoveryOwnerKind, O extends 'commerce' | 'content'>(
    kind: K,
    owner: O,
    slot: DiscoveryOwnerAdapterSlots[K],
  ): DiscoveryOwnerAdapterSlots[K] {
    if (!slot || typeof slot !== 'object') throw new TypeError(`Invalid ${kind} discovery adapter slot`);
    if (slot.readiness === 'unavailable') {
      if (Object.keys(slot).some((key) => key !== 'readiness'))
        throw new TypeError(`Unavailable ${kind} discovery adapter has a payload`);
      return Object.freeze({ readiness: 'unavailable' }) as DiscoveryOwnerAdapterSlots[K];
    }
    if (slot.readiness !== 'ready' || Object.keys(slot).some((key) => !['readiness', 'adapter'].includes(key)))
      throw new TypeError(`Invalid ${kind} discovery adapter readiness`);
    const adapter = slot.adapter as DiscoveryOwnerAdapter<K, O>;
    if (
      !adapter ||
      adapter.owner !== owner ||
      adapter.kind !== kind ||
      typeof adapter.readCurrent !== 'function' ||
      !adapter.metadata ||
      typeof adapter.metadata !== 'object' ||
      adapter.metadata.id !== kind
    )
      throw new TypeError(`Invalid ${kind} discovery owner adapter`);
    if (Object.keys(adapter).some((key) => !['owner', 'kind', 'metadata', 'readCurrent'].includes(key)))
      throw new TypeError(`Unsupported ${kind} discovery adapter field`);
    if (Object.keys(adapter.metadata).some((key) => !['id', 'labels', 'icon'].includes(key)))
      throw new TypeError(`Unsupported ${kind} discovery metadata field`);
    const normalized: DiscoveryOwnerAdapter<K, O> = Object.freeze({
      owner,
      kind,
      metadata: metadata(kind, adapter.metadata.labels, adapter.metadata.icon),
      readCurrent: adapter.readCurrent,
    });
    ownerByKind.set(
      kind,
      Object.freeze({
        ...normalized,
        domains: kind === 'collection' ? COLLECTION_OWNER_DOMAINS : OWNER_DOMAINS,
      }) as DiscoveryOwnerRegistration,
    );
    return Object.freeze({ readiness: 'ready', adapter: normalized }) as unknown as DiscoveryOwnerAdapterSlots[K];
  }
  const supplied = options.ownerAdapters ?? UNAVAILABLE_OWNER_ADAPTERS;
  const ownerAdapters: DiscoveryOwnerAdapterSlots = Object.freeze({
    collection: ownerAdapter('collection', 'commerce', supplied.collection),
    review: ownerAdapter('review', 'content', supplied.review),
    realm: ownerAdapter('realm', 'content', supplied.realm),
    template: ownerAdapter('template', 'content', supplied.template),
  });

  byKind.set(
    'account',
    Object.freeze({
      owner: 'accounts',
      kind: 'account',
      summary: 'account',
      domains: ACCOUNT_DOMAINS,
      metadata: metadata('account', options.accounts.labels, options.accounts.icon),
      source: options.accounts.source,
      hydrate: options.accounts.hydrate,
    }),
  );
  const get = (kind: string): DiscoveryRegistration => {
    const entry = byKind.get(kind);
    if (!entry) throw new RangeError('Unregistered discovery kind');
    return entry;
  };
  const registry: DiscoveryRegistry & DiscoveryOwnerRegistry = Object.freeze({
    entries: Object.freeze([...byKind.values()]),
    omittedKinds: Object.freeze(
      (options.omittedKinds ?? []).map((kind) =>
        Object.freeze({
          ...kind,
          labels: Object.freeze({ ...kind.labels }),
        }),
      ),
    ),
    get,
    ownerAdapters,
    getOwnerAdapter(kind: DiscoveryOwnerKind) {
      const entry = ownerByKind.get(kind);
      if (!entry) throw new RangeError('Unregistered discovery kind');
      return entry;
    },
    domains(kind: string) {
      const entry = byKind.get(kind) ?? ownerByKind.get(kind as DiscoveryOwnerKind);
      if (!entry) throw new RangeError('Unregistered discovery kind');
      return entry.domains;
    },
    key(value: DiscoveryKey): DiscoveryKey {
      const entry = get(value.kind);
      const route = routeOf(value.id);
      if (entry.owner !== value.owner) throw new TypeError('Discovery owner does not own this kind');
      if (route === null || route !== value.route)
        throw new RangeError('Discovery key has an invalid or foreign route');
      // Copy only the canonical identity; do not retain caller-added profile/authority fields.
      return entry.owner === 'accounts'
        ? { owner: 'accounts', kind: 'account', route, id: value.id }
        : { owner: 'semantic', kind: entry.kind, route, id: value.id };
    },
    ownerKey(value: DiscoveryOwnerKey): DiscoveryOwnerKey {
      const entry = ownerByKind.get(value.kind);
      if (!entry) throw new RangeError('Unregistered discovery kind');
      const route = routeOf(value.id);
      if (entry.owner !== value.owner) throw new TypeError('Discovery owner does not own this kind');
      if (route === null || route !== value.route)
        throw new RangeError('Discovery key has an invalid or foreign route');
      return entry.kind === 'collection'
        ? { owner: 'commerce', kind: 'collection', route, id: value.id }
        : { owner: 'content', kind: entry.kind, route, id: value.id };
    },
  });
  nativeDomainGroups.set(registry, [
    ACCOUNT_DOMAINS,
    ...(types.length ? [SUBJECT_DOMAINS] : []),
    ...Array.from(ownerByKind.values(), (entry) => entry.domains),
  ]);
  return registry;
}

/** The executable kind directory includes only owner adapters with a delivered current reader. */
export function discoveryKindDirectory(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
): readonly KindDirectoryEntry[] {
  const existing = nativeKindDirectories.get(registry);
  if (existing) return existing;
  const values = registry.entries.map((entry) => ({ kind: entry.kind, metadata: entry.metadata }));
  const adapters = registry.ownerAdapters;
  if (adapters) {
    for (const kind of ['collection', 'review', 'realm', 'template'] as const) {
      const slot = adapters[kind];
      if (slot?.readiness === 'ready') values.push({ kind, metadata: slot.adapter.metadata });
    }
  }
  const seen = new Set<string>();
  for (const value of values) {
    if (!value.kind || seen.has(value.kind)) throw new TypeError('Discovery kind directory contains a duplicate');
    seen.add(value.kind);
  }
  const directory = Object.freeze(
    values.sort((left, right) => (left.kind < right.kind ? -1 : left.kind > right.kind ? 1 : 0)),
  );
  // A native registry owns frozen metadata and adapter readiness for this exact assembly.
  if (nativeDomainGroups.has(registry)) {
    for (const entry of directory) Object.freeze(entry);
    nativeKindDirectories.set(registry, directory);
  }
  return directory;
}

/** A cursor binds the exact registered directory and the freshly observed omissions. */
export function discoveryRegistryDigest(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  directory: readonly KindDirectoryEntry[],
  omitted: readonly DiscoveryOmittedKind[],
): string {
  const omissions = nativeKindDirectories.get(registry) === directory ? canonicalize(omitted) : undefined;
  if (omissions !== undefined) {
    const cached = nativeDirectoryDigests.get(registry);
    if (cached?.omissions === omissions) return cached.digest;
  }
  const digest = createHash('sha256')
    .update(
      canonicalize({
        directory: directory.map(({ kind, metadata }) => ({
          kind,
          domains: registry.domains?.(kind) ??
            registry.entries.find((entry) => entry.kind === kind)?.domains ?? ['text', 'kind'],
          metadata,
        })),
        omitted,
      })!,
    )
    .digest('hex');
  if (omissions !== undefined) nativeDirectoryDigests.set(registry, { omissions, digest });
  return digest;
}

function registeredDomains(registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>, kind: string) {
  return registry.domains ? registry.domains(kind) : registry.get(kind).domains;
}

/** Derive Search refinement coverage from the registered source domains for this result population. */
export function discoveryFilterApplicability(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  selectedKinds?: readonly string[] | null,
): DiscoveryFilterApplicability {
  if (selectedKinds === null) return { type: 'unknown', statement: 'unknown' };
  const groups = selectedKinds === undefined ? nativeDomainGroups.get(registry) : undefined;
  let kinds: readonly string[] = [];
  try {
    if (!groups) {
      kinds = selectedKinds ?? discoveryKindDirectory(registry).map(({ kind }) => kind);
      for (const kind of kinds) registeredDomains(registry, kind);
    }
  } catch {
    return { type: 'unknown', statement: 'unknown' };
  }
  const coverage = (domain: 'type' | 'statement') => {
    const size = groups?.length ?? kinds.length;
    const matching = groups
      ? groups.filter((domains) => domains.includes(domain)).length
      : kinds.filter((kind) => registeredDomains(registry, kind).includes(domain)).length;
    return matching === 0 ? 'none' : matching === size ? 'all' : 'partial';
  };
  return { type: coverage('type'), statement: coverage('statement') };
}

/** Domain admission is independent of membership, resource authorization and native source availability. */
export function discoveryDomain(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  kind: string,
  domain: DiscoveryDomain,
): 'applicable' | 'not_applicable' {
  if (!SUBJECT_DOMAINS.includes(domain)) throw new TypeError('Unsupported discovery condition domain');
  return registeredDomains(registry, kind).includes(domain) ? 'applicable' : 'not_applicable';
}

/**
 * Evaluate an expanded/admitted planner tree. Leaf evidence is current native evidence, never an eligibility
 * callback. Callers must authorize ALL referenced resources before this operation; OR cannot grant access.
 * Unknown domains reject even in a branch whose truth would otherwise short circuit.
 */
export function evaluateDiscoveryCondition(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  kind: string,
  condition: DiscoveryCondition,
  evidence: (leaf: Extract<DiscoveryCondition, { domain: DiscoveryDomain }>) => DiscoveryTruth,
): DiscoveryTruth {
  registeredDomains(registry, kind);
  function evaluate(node: DiscoveryCondition): DiscoveryTruth {
    if ('not' in node) {
      const value = evaluate(node.not);
      return typeof value === 'boolean' ? !value : value;
    }
    if ('and' in node || 'or' in node) {
      const conjunction = 'and' in node;
      const values = (conjunction ? node.and : node.or).map(evaluate);
      if (values.includes(!conjunction)) return !conjunction;
      if (values.includes('not_proven')) return 'not_proven';
      if (values.includes('not_applicable')) return 'not_applicable';
      return conjunction;
    }
    if (discoveryDomain(registry, kind, node.domain) === 'not_applicable') return 'not_applicable';
    const value = evidence(node);
    if (value !== true && value !== false && value !== 'not_applicable' && value !== 'not_proven')
      throw new TypeError('Invalid discovery condition evidence');
    return value;
  }
  return evaluate(condition);
}

/** Counts must come from a certified query population, never the source's generation census or row length. */
export function validateKindCountEvidence(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  count: KindCountEvidence,
): KindCountEvidence {
  registeredDomains(registry, count.kind);
  if ('unavailable' in count) {
    if (count.unavailable !== true || Object.keys(count).some((key) => key !== 'kind' && key !== 'unavailable'))
      throw new TypeError('Invalid unavailable kind count');
    return { kind: count.kind, unavailable: true };
  }
  if (
    typeof count.exact !== 'boolean' ||
    !Number.isSafeInteger(count.value) ||
    count.value < 0 ||
    (!count.exact && count.value === 0) ||
    Object.keys(count).some((key) => !['kind', 'value', 'exact'].includes(key))
  )
    throw new TypeError('Invalid kind count evidence');
  return { kind: count.kind, value: count.value, exact: count.exact };
}
