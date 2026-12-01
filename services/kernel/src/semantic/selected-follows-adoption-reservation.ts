import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import type { CandidateAdoptionOptions } from './candidate-contract.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { checkRelationIdentityQuotient } from './relation-graph-constraint.ts';
import lockTopology from './selected-follows-lock-topology.sql';
import {
  discoverSelectedFollowsInSnapshot,
  readSelectedFollowsAdoptionContexts,
  SELECTED_FOLLOWS_GRAPH_BUDGET,
} from './selected-follows-observation.ts';

type AdoptionChange = Pick<CandidateAdoptionOptions, 'context' | 'property' | 'mode' | 'selection' | 'release'>;
type StagedAdoptionReservation = { afterPredicates?: (change: AdoptionChange) => Promise<void> };

const stagedPools = new WeakMap<Pool, StagedAdoptionReservation>();

/** The mounted reservation witness owns this isolated pool. */
export function installStagedFollowsAdoptionReservation(pool: Pool, staged: StagedAdoptionReservation = {}): void {
  stagedPools.set(pool, staged);
}

/**
 * Reserve topology and the native slot/Context predicates inside the authorized
 * SERIALIZABLE write. The final check sees this transaction's own selection.
 */
export async function reserveSelectedFollowsAdoption(tx: CommandTransaction, change: AdoptionChange) {
  if (
    change.property !== 'wdt:P155' ||
    change.release.release.properties[change.property]?.relation?.acyclic !== true ||
    change.mode === 'suppress' ||
    (change.mode === 'replace' && change.selection.length === 0)
  )
    return;
  const staged = stagedPools.get(currentCommandResources(tx).pool);
  if (!staged) return;

  const unavailable = () => new CommandUnavailableError('contention', currentCommand(tx).partition);
  const topology = await lockTopology.run(tx, {});
  if (!topology?.generation) throw unavailable();
  const contexts = await readSelectedFollowsAdoptionContexts(tx, change.context);
  if (!contexts) throw unavailable();
  await staged.afterPredicates?.(change);

  return async () => {
    for (const context of contexts) {
      const graph = await discoverSelectedFollowsInSnapshot(tx, context);
      if (
        graph.status !== 'observed' ||
        graph.topology !== topology.generation ||
        (context === change.context && graph.scope.release !== change.release.digest)
      )
        throw unavailable();
      const result = checkRelationIdentityQuotient({ ...graph, budget: SELECTED_FOLLOWS_GRAPH_BUDGET });
      if (result.status === 'cycle') throw new EditorialConflictError();
      if (result.status !== 'clear') throw unavailable();
    }
  };
}
