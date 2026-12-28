import type { CommandTransaction } from '../command/command.ts';
import { readPartition } from '../partition/partition.ts';
import bootstrapSelectBootstrapTopology from './identity-epoch-bootstrap-select-bootstrap-topology.sql';

/** Topology is closed by the native scheduler, including empty homes. No caller readiness setter. */
export async function readIdentityEpochCutover(tx: CommandTransaction) {
  const owner = await readPartition(tx, 0);
  const row = (await tx.query(bootstrapSelectBootstrapTopology.sql)).rows[0];
  const installation = (await tx.query('SELECT valid FROM semantic.read_identity_epoch_installation()')).rows[0] as
    | { valid: boolean }
    | undefined;
  const cut = (await tx.query('SELECT 1 FROM semantic.identity_epoch_installation_cut WHERE partition_no=0 LIMIT 1'))
    .rowCount;
  const interrupted = (cut ?? 0) > 0 && installation?.valid !== true;
  return {
    state:
      owner?.writeState === 'active' && row?.remaining === 0 && !interrupted
        ? ('ready' as const)
        : ('blocked' as const),
  };
}
