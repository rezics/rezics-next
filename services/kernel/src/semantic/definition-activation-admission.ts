import type { CommandTransaction } from '../command/command.ts';

/** Global Terms activation and its external Discovery consumers share this transaction lock. */
export async function lockDefinitionActivation(tx: CommandTransaction, mode: 'read' | 'write') {
  await tx.query(
    mode === 'read'
      ? "SELECT pg_advisory_xact_lock_shared(hashtextextended('semantic.definition-activation:0',0))"
      : "SELECT pg_advisory_xact_lock(hashtextextended('semantic.definition-activation:0',0))",
  );
}
