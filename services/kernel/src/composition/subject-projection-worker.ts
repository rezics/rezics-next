import type { MessagePort } from 'node:worker_threads';
import type { Pool } from 'pg';
import type { KeyRing } from '../tokens/seal.ts';
import { createKernelCreditSearchSource, createKernelRuntimeDefaults } from './runtime-defaults.ts';
import { composeSearchNativePorts } from './search-native.ts';
import { composeLibraryDomain } from './library.ts';
import { subjectListingSource } from '../library/listing-counts.ts';
import { createRatedSubjectSource } from '../search/rated-source.ts';
import { createOpenSearch } from '../search/opensearch.ts';
import { nativeSubjectProjection, runnerSearch, startPlacedSubjectRelays } from '../search/subject-projection.ts';
import { receiveSubjectCommands } from '../search/subject-placement.ts';

// The native source, guard, visibility receipt, verification and consumer
// checkpoint stay together. Generation authority stays in the supervisor.
export function createSubjectWorker(
  port: MessagePort,
  pool: Pool,
  config: { url: string; prefix: string },
  routeKey: Uint8Array,
  receiptKeys: KeyRing,
  failed: () => void,
) {
  composeLibraryDomain({ pool });
  const native = composeSearchNativePorts();
  createKernelRuntimeDefaults({ searchNativePorts: native, receiptKeys });
  const source = createRatedSubjectSource(
    pool,
    routeKey,
    createKernelCreditSearchSource(pool, routeKey),
    native,
  ).source;
  const listing = subjectListingSource(pool);
  const lifetime = new AbortController();
  const search = runnerSearch(createOpenSearch(config.url), lifetime.signal);
  const receiver = receiveSubjectCommands(
    port,
    (generations, wake) => {
      const projections = generations.map((generation) =>
        nativeSubjectProjection(
          { pool, source, listing, prefix: config.prefix },
          search,
          generation,
          wake && (() => wake(generation)),
          false,
        ),
      );
      return (paused) => startPlacedSubjectRelays(pool, projections, paused);
    },
    failed,
  );
  return {
    ...receiver,
    async finish() {
      try {
        await receiver.finish();
      } finally {
        lifetime.abort();
      }
    },
  };
}
