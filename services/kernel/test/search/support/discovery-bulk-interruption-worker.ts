import { installNativeHistoryPreload } from '../../../src/composition/preload.ts';
import { createPool } from '../../../src/database/pool.ts';
import { withScheduledRelay } from '../../../src/events/scheduled-checkpoints.ts';
import { subjectListingSource } from '../../../src/library/listing-counts.ts';
import { createDiscoveryProjection, nativeDiscoveryRegistry } from '../../../src/search/account-discovery.ts';
import { discoveryGenerations } from '../../../src/search/generations.ts';
import { createDiscoveryIndexer } from '../../../src/search/indexer.ts';
import { createOpenSearch, type OpenSearch } from '../../../src/search/opensearch.ts';
import { subjectSource } from '../../../src/semantic/search-source.ts';

const [mode, prefix, consumer, ...partitions] = process.argv.slice(2);
const { DATABASE_URL, OPENSEARCH_URL } = process.env;
if (!DATABASE_URL || !OPENSEARCH_URL || !mode || !prefix || !consumer || partitions.length !== 2)
  throw new Error('Missing isolated Discovery fixture inputs');

installNativeHistoryPreload();
const pool = createPool(DATABASE_URL);
try {
  const homes = partitions.map(Number);
  const routeKey = new Uint8Array(32).fill(83);
  const source = subjectSource(pool, routeKey);
  const registry = await nativeDiscoveryRegistry(pool, routeKey, source);
  const [target] = await discoveryGenerations(pool, prefix);
  if (!target) throw new Error('Missing Discovery generation');
  const native = createOpenSearch(OPENSEARCH_URL);
  const search: OpenSearch =
    mode === 'recover'
      ? native
      : {
          ...native,
          async bulkRaw<T>(...args: Parameters<NonNullable<OpenSearch['bulkRaw']>>): Promise<T> {
            const response = await native.bulkRaw!<{ errors: boolean; items: unknown[] }>(...args);
            if (response.errors || response.items.length !== homes.length)
              throw new Error('Expected successful native apply for both grouped originals');
            process.send?.({ applied: response.items.length });
            // Hold the successful reply outside the indexer until the parent kills this process.
            await Bun.sleep(60_000);
            throw new Error('Test never interrupted the held native reply');
          },
        };
  const projection = createDiscoveryProjection({ pool, search, registry, target, listing: subjectListingSource(pool) });
  const relayProjection =
    mode === 'recover'
      ? projection
      : {
          ...projection,
          createBookBirthAdmission() {
            // Control only which real home preparations reach the ready turn together.
            const admit = projection.createBookBirthAdmission();
            const group = new Map(homes.map((home) => [home, admit(home)]));
            const ready = Promise.withResolvers<void>();
            let prepared = 0;
            return (home: number) => {
              const member = group.get(home);
              if (!member) throw new Error('Unexpected Discovery home');
              return {
                ...member,
                async dispatch(write: Parameters<typeof member.dispatch>[0]) {
                  if (++prepared === homes.length) ready.resolve();
                  await ready.promise;
                  return member.dispatch(write);
                },
              };
            };
          },
        };
  const relay = createDiscoveryIndexer(pool, relayProjection, consumer);
  const outcomes = await withScheduledRelay(pool, () => Promise.all(homes.map((home) => relay.run(home))));
  if (outcomes.some(({ status }) => status !== 'read')) throw new Error('Discovery replay did not read both homes');
} finally {
  await pool.end();
}
