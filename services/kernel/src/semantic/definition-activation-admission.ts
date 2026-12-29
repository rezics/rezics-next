import type { CommandTransaction } from '../command/command.ts';

// Global Terms activation and Discovery must address the same transaction lock.
export const sharedDefinitionActivationLock =
  "SELECT pg_advisory_xact_lock_shared(hashtextextended('semantic.definition-activation:0',0))";

export async function lockExclusiveDefinitionActivation(tx: CommandTransaction) {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended('semantic.definition-activation:0',0))");
}
