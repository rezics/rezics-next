import { partitionOf, routeOf } from '../route/route.ts';
import { discoveryDocumentId } from './discovery-documents.ts';
import type { DiscoveryKey, DiscoveryRegistry } from './discovery.ts';
import { SearchUnavailableError } from './opensearch.ts';

export const SEMANTIC_PROJECTION_CHUNK = 256;
const RECORD_BYTES = 20;
type Home = { blocks: Buffer[]; used: number };
export type CreditDependents = DiscoveryKey[] | CreditDependentRun;

/**
 * One in-flight reverse walk. Only the completed result escapes the reader.
 * Native identity is a keyword made of ASCII kind and UUID. A strict increase
 * proves uniqueness in this walk only. Separate walks still need the normal union.
 */
export class CreditDependentRun {
  private readonly registry: DiscoveryRegistry;
  private readonly homes = new Map<number, Home>();
  private readonly kinds: string[] = [];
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

    // The escaped kind precedes the UUID. All entries of each kind are contiguous.
    if (this.kinds.at(-1) !== key.kind) this.kinds.push(key.kind);
    const partition = partitionOf(key.route);
    let home = this.homes.get(partition);
    if (!home) this.homes.set(partition, (home = { blocks: [], used: 0 }));
    let block = home.blocks.at(-1);
    if (!block || home.used === block.length) {
      const bytes = block ? Math.min(block.length * 2, RECORD_BYTES * SEMANTIC_PROJECTION_CHUNK) : RECORD_BYTES;
      block = Buffer.alloc(bytes);
      home.blocks.push(block);
      home.used = 0;
    }
    block.writeUInt32LE(this.kinds.length - 1, home.used);
    if (block.write(key.id.replaceAll('-', ''), home.used + 4, 16, 'hex') !== 16)
      throw new RangeError('Invalid credited-name dependent UUID');
    home.used += RECORD_BYTES;
    this.count++;
  }

  private *keys(home: Home): Generator<DiscoveryKey> {
    for (const block of home.blocks) {
      const end = block === home.blocks.at(-1) ? home.used : block.length;
      for (let offset = 0; offset < end; offset += RECORD_BYTES) {
        const kind = this.kinds[block.readUInt32LE(offset)]!;
        const hex = block.toString('hex', offset + 4, offset + RECORD_BYTES);
        const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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
    if (prefix) yield* prefix.values();
    const home = this.homes.get(partition);
    if (!home) return;
    for (const key of this.keys(home)) {
      if (!prefix?.size || !prefix.has(discoveryDocumentId(this.registry, key))) yield key;
    }
  }
}
