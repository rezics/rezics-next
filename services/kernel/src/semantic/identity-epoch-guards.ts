import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { IdentityEpochStoreError } from './contract/identity-errors.ts';

export const identityEpochUnavailable = () =>
  new IdentityEpochStoreError(
    'identity_epoch_unavailable',
    'Identity source, native group generation or bootstrap closure is not current',
  );

export const identityGenerationCapacitySql = `SELECT slot FROM semantic.identity_epoch_mapping_generation
    WHERE partition_no=$1 AND job_id IS DISTINCT FROM $2::uuid ORDER BY slot LIMIT 1`;

export async function assertIdentityGenerationCapacity(
  tx: CommandTransaction,
  home: number,
  jobId: string | null = null,
): Promise<void> {
  if ((await tx.query(identityGenerationCapacitySql, [home, jobId])).rowCount)
    throw new IdentityEpochStoreError(
      'identity_epoch_unavailable',
      'Prior native generation awaits minimizer and empty-range custody',
    );
}

export const terminalClosureUnavailable = () =>
  new IdentityEpochStoreError('identity_epoch_unavailable', 'Terminal directory custody unavailable');

/** Additive publication interlock. Rating and fixed participant checks retain
 * their own independent authority; this supplies no rating-effect permission.
 */
export async function assertIdentityTerminalGroupsOpen(
  tx: CommandTransaction,
  terminals: readonly string[],
): Promise<void> {
  const { partition } = currentCommand(tx);
  if (terminals.length > 100) throw new RangeError('Closure control page exceeds 100');
  if (
    (
      await tx.query(
        `SELECT 1 FROM semantic.identity_epoch_group WHERE partition_no=$1 AND terminal=ANY($2::uuid[])
    AND closure_state<>'open' LIMIT 1 FOR UPDATE`,
        [partition, terminals],
      )
    ).rowCount
  )
    throw terminalClosureUnavailable();
}
