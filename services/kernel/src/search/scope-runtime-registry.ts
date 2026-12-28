import type { WorkContext } from '../work/registry.ts';
import type { ScopeRuntime } from './service-scope.ts';

export const collectionPublicationScopeRuntimes = new WeakMap<WorkContext['pool'], ScopeRuntime>();
