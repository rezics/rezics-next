import type { Pool, PoolClient } from 'pg';
import { readNativeAccountStates } from '../access/account-authority.ts';
import { readPartitions } from '../partition/partition.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { withReadTransaction } from '../semantic/read.ts';
import type {
  DiscoveryMetadataProducer,
  DiscoveryOwnerAdapter,
  DiscoveryOwnerMetadataSummary,
} from '../search/discovery-api.ts';
import { templateDiscoveryMetadata } from '../search/template-metadata.ts';
import pageKeys from './template-discovery-page.sql';
import currentTemplates from './template-discovery-read.sql';
import emptyHomes from './template-discovery-empty.sql';

const limit = 100;
const firstId = '00000000-0000-0000-0000-000000000000';

function key(id: string, partition?: number) {
  const route = routeOf(id);
  if (route === null || (partition !== undefined && partitionOf(route) !== partition))
    throw new TypeError('Invalid template discovery key');
  return { owner: 'content' as const, kind: 'template' as const, route, id };
}

type Key = ReturnType<typeof key>;
type Summary = DiscoveryOwnerMetadataSummary<'template'>;

async function positions(client: PoolClient, homes: readonly number[]) {
  if (homes.length > limit || homes.some((home) => !Number.isInteger(home) || home < 0 || home >= PARTITIONS))
    throw new RangeError('Invalid template population homes');
  const stamps = new Map<number, bigint>();
  for (const home of await readPartitions(client, homes)) {
    if (home.writeState !== 'active' || home.movedTo !== null) throw new Error('Template home unavailable');
    stamps.set(home.partitionNo, home.position);
  }
  if (stamps.size !== new Set(homes).size) throw new Error('Missing template home');
  return stamps;
}

/** A public template and its personal owner share a home. Evaluate both on one snapshot. */
async function summaries(client: PoolClient, keys: readonly Key[], stamps: ReadonlyMap<number, bigint>) {
  const result = new Map<string, Summary>();
  if (!keys.length) return result;
  const rows = await currentTemplates.run(client, { routes: keys.map((k) => k.route), ids: keys.map((k) => k.id) });
  const owners = [...new Set(rows.map((row) => row.ownerId))];
  const active = new Set<string>();
  if (owners.length) {
    for (const owner of await readNativeAccountStates(client, owners)) {
      if (owner.state === 'active' && owner.fenced === false) active.add(owner.id);
    }
  }
  for (const row of rows) {
    const stamp = stamps.get(partitionOf(row.route));
    if (
      stamp === undefined ||
      routeOf(row.id) !== row.route ||
      routeOf(row.ownerId) !== row.route ||
      !row.tags.every((tag) => typeof tag === 'string') ||
      (row.templateKind !== 'board' && row.templateKind !== 'document')
    )
      throw new TypeError('Malformed native template identity');
    if (!active.has(row.ownerId)) continue;
    result.set(row.id, {
      id: row.id,
      title: row.title,
      description: row.description,
      tags: [...row.tags],
      language: row.language,
      templateKind: row.templateKind,
      revision: String(row.revision),
      sourcePosition: stamp.toString(),
    });
  }
  return result;
}

async function population(client: PoolClient, partition: number, keys: readonly Key[]) {
  const stamps = await positions(client, [partition]);
  const current = await summaries(client, keys, stamps);
  return {
    keys,
    position: stamps.get(partition)!,
    records: keys.flatMap((key) => {
      const value = current.get(key.id);
      return value
        ? [
            {
              key,
              revision: BigInt(value.revision),
              sourceVersion: null,
              names: [value.title],
              descriptions: [value.description, value.tags.join(' ')],
              nameSort: value.title,
            },
          ]
        : [];
    }),
  };
}

/** Producer positions track public metadata. The reader separately consults platform and engine availability. */
export function createTemplateDiscovery(pool: Pool, enabled: (kind?: string) => boolean) {
  const producer: DiscoveryMetadataProducer = {
    kind: 'template',
    owner: 'content',
    pageCapabilityWitness: 'none',
    async readiness() {
      return 'ready';
    },
    async page(partition, after, continuation, size) {
      if (
        !Number.isInteger(partition) ||
        partition < 0 ||
        partition >= PARTITIONS ||
        continuation !== null ||
        !Number.isInteger(size) ||
        size < 1 ||
        size > limit ||
        (after && key(after.id, partition).route !== after.route)
      )
        throw new RangeError('Invalid template population page');
      return withReadTransaction(pool, async (client) => {
        const rows = await pageKeys.run(client, {
          home: partition,
          after_route: after?.route ?? partition * 16,
          after_id: after?.id ?? firstId,
          size,
        });
        const keys = rows.map((row) => {
          const identity = key(row.id, partition);
          if (identity.route !== row.route) throw new TypeError('Invalid routed template frontier');
          return identity;
        });
        const last = keys.at(-1);
        return {
          ...(await population(client, partition, keys)),
          continuation: null,
          next: last && keys.length === size ? { id: last.id, route: last.route } : null,
        };
      });
    },
    async read(partition, ids) {
      if (ids.length > limit) throw new RangeError('Too many template discovery keys');
      const keys = [...new Set(ids)].map((id) => key(id, partition));
      // Keep requested identities even for withdrawals, so the writer emits deletion actions.
      return withReadTransaction(pool, (client) => population(client, partition, keys));
    },
    async position(partition) {
      return withReadTransaction(pool, async (client) => (await positions(client, [partition])).get(partition)!);
    },
    async readEmptyPositions(homes) {
      return withReadTransaction(pool, (client) => positions(client, homes));
    },
    async readEmptyFirstPages(homes) {
      return withReadTransaction(pool, async (client) => {
        const stamps = await positions(client, homes);
        const rows = await emptyHomes.run(client, { homes: [...homes] });
        const pages = new Map<number, { position: bigint }>();
        for (const { home } of rows) {
          if (home === null || !stamps.has(home)) throw new TypeError('Invalid template home observation');
          pages.set(home, { position: stamps.get(home)! });
        }
        return pages;
      });
    },
  };
  const adapter: DiscoveryOwnerAdapter<'template', 'content'> = {
    kind: 'template',
    owner: 'content',
    metadata: templateDiscoveryMetadata,
    async readCurrent(ids, context) {
      if (ids.length > limit) throw new RangeError('Too many template disclosure keys');
      if (!enabled() || !ids.length) return new Map<string, Summary>();
      const keys = [...new Set(ids)].map((id) => key(id));
      const homes = [...new Set(keys.map((k) => partitionOf(k.route)))];
      const current = await withReadTransaction(
        pool,
        async (client) => summaries(client, keys, await positions(client, homes)),
        context.deadline,
      );
      for (const [id, template] of current) if (!enabled(template.templateKind)) current.delete(id);
      return current;
    },
  };
  return { producer, adapter };
}
