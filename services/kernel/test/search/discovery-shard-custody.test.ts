import { expect, test } from 'bun:test';
import { readSearchConfig } from '../../src/search/config.ts';
import {
  checkDiscoveryShardCheckpoint,
  observeDiscoveryShardCheckpoint,
} from '../../src/search/discovery-shard-custody.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { encode } from '../../src/search/public-filter-codec.ts';

const target = { prefix: 'native-', generation: 2, uuid: 'physical-candidate', incarnation: 'allocation' };
const consumer = {
  physicalTarget: 'native-discovery-g2',
  incarnation: target.uuid,
  consumerGeneration: '2',
  projectionGeneration: '2',
  meaningDigest: null,
  readDefinition: 'definition',
};
const named = { registration: 'home-registration', consumer: encode(consumer), definition: 'definition' };
const bootstrap = '00000000-0000-0000-0000-000000000001';

function engine(position = 3, primaryTerm = 1, uuid = target.uuid): OpenSearch {
  return {
    async request<T>(method: string, url: string) {
      expect([method, url]).toEqual(['GET', '/native-discovery-g2/_stats/docs']);
      return {
        status: 200,
        body: {
          _shards: { total: 1, successful: 1, failed: 0 },
          indices: {
            [consumer.physicalTarget]: {
              uuid,
              shards: {
                0: [
                  {
                    routing: { primary: true, node: 'native-node', state: 'STARTED', relocating_node: null },
                    seq_no: { max_seq_no: position, local_checkpoint: position, global_checkpoint: position },
                    retention_leases: { primary_term: primaryTerm },
                  },
                ],
              },
            },
          },
        } as T,
      };
    },
    async bulk() {
      throw new Error('Checkpoint verification must not dispatch writes');
    },
  };
}

test('Discovery checkpoint admission is closed by default', () => {
  const env = { OPENSEARCH_URL: 'http://localhost:9200' };
  expect(readSearchConfig(env)?.discoveryShardCheckpoint).toBeUndefined();
  expect(
    readSearchConfig({ ...env, KERNEL_SEARCH_DISCOVERY_SHARD_CHECKPOINT: '0' })?.discoveryShardCheckpoint,
  ).toBeUndefined();
  expect(readSearchConfig({ ...env, KERNEL_SEARCH_DISCOVERY_SHARD_CHECKPOINT: '1' })?.discoveryShardCheckpoint).toBe(
    true,
  );
  expect(() => readSearchConfig({ ...env, KERNEL_SEARCH_DISCOVERY_SHARD_CHECKPOINT: 'yes' })).toThrow();
});

test('Physical effect or primary failover reopens only the original Home repair', async () => {
  const stamp = await observeDiscoveryShardCheckpoint(engine(), target);
  expect(stamp).toMatch(/^[0-9a-f]{64}$/);
  const proof = { bootstrap, engine_checkpoint: stamp!, can_replay: true, retention_current: true };
  expect(checkDiscoveryShardCheckpoint(target, proof, named, stamp)).toEqual({ current: true });
  const repair = { consumer, job: `0:bootstrap:0%3A${bootstrap}` };
  for (const source of [engine(4), engine(3, 2)]) {
    const actual = await observeDiscoveryShardCheckpoint(source, target);
    expect(actual).not.toBe(stamp);
    expect(checkDiscoveryShardCheckpoint(target, proof, named, actual)).toEqual({ current: false, repair });
  }
  expect(checkDiscoveryShardCheckpoint(target, { ...proof, retention_current: false }, named, stamp)).toEqual({
    current: false,
    repair,
  });
  expect(checkDiscoveryShardCheckpoint(target, { ...proof, engine_checkpoint: null }, named, stamp)).toEqual({
    current: false,
    repair,
  });
});

test('Unavailable Engine observation and mismatched retained consumer grant no repair', async () => {
  const proof = { bootstrap, engine_checkpoint: null, can_replay: true, retention_current: true };
  const unavailable = await observeDiscoveryShardCheckpoint(engine(3, 1, 'other-copy'), target);
  expect(unavailable).toBeUndefined();
  expect(checkDiscoveryShardCheckpoint(target, proof, named, unavailable)).toEqual({ current: false });
  const actual = await observeDiscoveryShardCheckpoint(engine(), target);
  expect(checkDiscoveryShardCheckpoint(target, proof, { ...named, definition: 'other-definition' }, actual)).toEqual({
    current: false,
  });
  expect(checkDiscoveryShardCheckpoint(target, { ...proof, can_replay: false }, named, actual)).toEqual({
    current: false,
  });
});
