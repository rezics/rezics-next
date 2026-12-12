import { partitionOf, routeOf } from '../route/route.ts';
import { discoveryDocumentId } from './discovery-documents.ts';
import type { DiscoveryKey, DiscoveryRegistry } from './discovery.ts';
import { SearchUnavailableError } from './opensearch.ts';

export const SEMANTIC_PROJECTION_CHUNK = 256;
type KindGroup = { kind: string; ids: string[] };
type Home = KindGroup[];
export type CreditDependents = DiscoveryKey[] | CreditDependentRun;

/**
 * One in-flight reverse walk. Only the completed result escapes the reader.
 * Native identity is a keyword made of ASCII kind and UUID. A strict increase
 * proves uniqueness in this walk only. Separate walks still need the normal union.
 */
export class CreditDependentRun {
  private readonly registry: DiscoveryRegistry;
  private readonly homes = new Map<number, Home>();
  private previous = '';
  private count = 0;

  constructor(registry: DiscoveryRegistry) {
    this.registry = registry;
  }

  get length() {
    return this.count;
  }

  append(key: DiscoveryKey, sort: unknown) {
    const identity = discoveryDocumentId(this.registry, key);
    if (
      key.owner !== 'semantic' ||
      !Array.isArray(sort) ||
      sort.length !== 1 ||
      sort[0] !== identity ||
      identity <= this.previous
    )
      throw new SearchUnavailableError('Invalid credited-name dependent order');
    this.previous = identity;

    // The sort puts every ID of a kind in one contiguous range even after routing.
    // Keep only the canonical strings. No hit, JSON object or page is retained.
    const partition = partitionOf(key.route);
    let home = this.homes.get(partition);
    if (!home) this.homes.set(partition, (home = []));
    const last = home[home.length - 1];
    if (last?.kind === key.kind) last.ids.push(key.id);
    else home.push({ kind: key.kind, ids: [key.id] });
    this.count++;
  }

  private *keys(home: Home, local?: ReadonlyMap<string, ReadonlySet<string>>): Generator<DiscoveryKey> {
    for (const { kind, ids } of home) {
      const excluded = local?.get(kind);
      for (const id of ids) {
        if (excluded?.has(id)) continue;
        const route = routeOf(id);
        if (route === null) throw new RangeError('Invalid credited-name dependent UUID');
        yield { owner: 'semantic', kind, route, id };
      }
    }
  }

  /** Preserve first-seen home order and the ordered subsequence for each home in a multi-walk union. */
  *[Symbol.iterator](): Generator<DiscoveryKey> {
    for (const home of this.homes.values()) yield* this.keys(home);
  }

  /** Match project()'s local-first deduplication and Semantic chunks before the Account batch. */
  *batches(origin: number, local: readonly DiscoveryKey[]): Generator<[number, DiscoveryKey[]]> {
    const prefix = new Map<string, DiscoveryKey>();
    const accounts: DiscoveryKey[] = [];
    for (const key of local) {
      const identity = discoveryDocumentId(this.registry, key);
      if (partitionOf(key.route) !== origin) throw new RangeError('Foreign discovery key');
      if (key.owner === 'semantic') prefix.set(identity, key);
      else accounts.push(key);
    }
    yield* this.semanticBatches(origin, prefix);
    if (accounts.length) yield [origin, accounts];
    for (const partition of this.homes.keys()) {
      if (partition !== origin) yield* this.semanticBatches(partition);
    }
  }

  private *semanticBatches(
    partition: number,
    prefix?: ReadonlyMap<string, DiscoveryKey>,
  ): Generator<[number, DiscoveryKey[]]> {
    let batch: DiscoveryKey[] = [];
    for (const key of this.semanticKeys(partition, prefix)) {
      batch.push(key);
      if (batch.length === SEMANTIC_PROJECTION_CHUNK) {
        yield [partition, batch];
        batch = [];
      }
    }
    if (batch.length) yield [partition, batch];
  }

  private *semanticKeys(partition: number, prefix?: ReadonlyMap<string, DiscoveryKey>) {
    let local: Map<string, Set<string>> | undefined;
    if (prefix?.size) {
      local = new Map();
      for (const key of prefix.values()) {
        let ids = local.get(key.kind);
        if (!ids) local.set(key.kind, (ids = new Set()));
        ids.add(key.id);
        yield key;
      }
    }
    const home = this.homes.get(partition);
    if (home) yield* this.keys(home, local);
  }
}
