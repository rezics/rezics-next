/** Native adapters for the command executor, independent of all background consumers. */
export {
  declareCommandHistory,
  declareEventHistory,
  bindCommandHistoryEvidence,
  commandHistoryIdentityAccounts,
  commandHistoryKind,
  validateCommandHistory,
  validateCommandHistoryScope,
  recordCommandHistory,
  releaseCommandHistory,
} from './record.ts';
export { commandRecordSources, finalizeCommandRecordSources } from './record-source.ts';
export { hasCommandRecordSourceSet } from './record-source-set.ts';
export { guardHistoryAccounts } from './gates.ts';
export { commandAgentIdentitySource, beginAgentIdentitySerialization } from './agent-identity-source.ts';
export { releaseAgentIdentityInventory } from './agent-identity-inventory.ts';
