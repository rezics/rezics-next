import type { WorkContext } from '../work/registry.ts';
import type { ScopeRuntime } from './service-scope.ts';

import { collectionPublicationScopeRuntimes } from './scope-runtime-registry.ts';

/** Worker modules have separate registration contexts around the same pool. */
export function collectionPublicationScopeRuntime(context: Pick<WorkContext, 'pool'>): ScopeRuntime | undefined {
  return collectionPublicationScopeRuntimes.get(context.pool);
}
