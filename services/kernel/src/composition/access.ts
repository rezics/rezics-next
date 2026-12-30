import type { Pool } from 'pg';
import { createAccessApplication } from '../access/application/index.ts';
import { acknowledgeErasure } from '../access/erasure.ts';
import { bindAccessApplication, tryAccessApplication } from '../access/adapters/bind.ts';
import { createNativeAccessPorts } from '../access/adapters/native.ts';
import type { AccessApplication } from '../access/contract/index.ts';
import { IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION } from '../library/identity-original-work.ts';
import { resolveCollectionKindRawInput } from '../library/collection-kind-input.ts';
import { cappedDeadlineFor } from '../request/deadline.ts';
import { collectionKindPreparationNativeWork, observeAccountErasureSearch } from '../search/access-capabilities.ts';
import { resolveIdentityAdapterRuntime } from '../semantic/identity-adapter-runtime.ts';
import { createAccountDiscoverySemantic } from '../semantic/adapters/account-discovery.ts';
import { createAgentIdentityMaintenance } from '../semantic/adapters/agent-identity-maintenance.ts';

const SEARCH_ERASURE_OBSERVATION_BUDGET_MS = 60_000;
let composed: AccessApplication | undefined;

/** Ordinary createKernel/server/worker composition binds the native Access adapters. */
export function composeAccessApplication(): AccessApplication {
  if (composed && tryAccessApplication() === composed) return composed;
  resolveIdentityAdapterRuntime();
  composed = bindAccessApplication(
    createAccessApplication(
      createNativeAccessPorts(acknowledgeErasure, {
        resolveCollectionKindRawNative: resolveCollectionKindRawInput,
        historyOriginalLibraryDeclaration: () => IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION,
        collectionKindPreparationNativeWork(input) {
          return collectionKindPreparationNativeWork(
            input as Parameters<typeof collectionKindPreparationNativeWork>[0],
          );
        },
        async observeAccountErasureSearch(pool, input) {
          const deadline = cappedDeadlineFor(SEARCH_ERASURE_OBSERVATION_BUDGET_MS);
          const observation = await observeAccountErasureSearch(pool as Pool, input, deadline);
          return { observed: !('gap' in observation) };
        },
      }),
    ),
    { maintenance: createAgentIdentityMaintenance(), discovery: createAccountDiscoverySemantic() },
  );
  return composed;
}

/** Direct HTTP and worker hosts can inherit an explicit application from their composition root. */
export function composedAccessApplication(): AccessApplication {
  return tryAccessApplication() ?? composeAccessApplication();
}
