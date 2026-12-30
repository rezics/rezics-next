import type { HistoryFamilySource } from '../history/contract/index.ts';

/**
 * Imports has no Kernel business commands, domain events or current durable
 * producer. Source submissions land in the actual destination modules. The
 * former generic effect received the entire tombstone as its SDK argument.
 * Only the SDK owner can prove the historical cut or dispose of such a copy.
 */
export const IMPORTS_HISTORY_FAMILY_SOURCES = [
  { artifactType: 'durable-work/v1', producer: 'imports_erasure', version: 1 },
] as const satisfies readonly HistoryFamilySource[];
