import { nativeDiscoveryRegistry } from '../../../src/search/account-discovery.ts';
import { allocateDiscovery, discoveryGenerations } from '../../../src/search/generations.ts';
import { createDiscoveryIndex, discoveryIndexName, discoveryIndexUuid } from '../../../src/search/indices.ts';
import { createSubjectFixture } from '../coverage-fixture.ts';

/** Allocate the actual physical target before installing the transport interruption under test. */
export async function createDiscoveryFixture(
  prefix: string,
  state: 'populating' | 'active',
  open = createSubjectFixture,
) {
  const index = discoveryIndexName(prefix, 1);
  const f = await open();
  let allocated = false;
  async function close() {
    try {
      if (allocated) await f.search.request('DELETE', `/${index}`);
    } finally {
      await f.close();
    }
  }
  try {
    const registry = await nativeDiscoveryRegistry(f.pool, f.routeKey, f.source);
    await allocateDiscovery(f.pool, prefix, registry);
    const [target] = await discoveryGenerations(f.pool, prefix);
    if (!target) throw new Error('Missing discovery generation');
    await createDiscoveryIndex(f.search, prefix, 1, target.incarnation);
    allocated = true;
    if (state === 'active') {
      await f.search.request('PUT', `/${index}/_settings`, {
        index: { auto_expand_replicas: false, number_of_replicas: 0 },
      });
    }
    target.uuid = await discoveryIndexUuid(f.search, index);
    await f.pool.query('UPDATE search.discovery_generation SET index_uuid=$2,state=$3 WHERE prefix=$1', [
      prefix,
      target.uuid,
      state,
    ]);
    return { ...f, prefix, index, registry, target, close };
  } catch (error) {
    await close();
    throw error;
  }
}
