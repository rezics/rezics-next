import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import type { CandidateAdoptionOptions, CandidateDecisionOptions } from './candidate-contract.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { checkRelationIdentityQuotient } from './relation-graph-constraint.ts';
import lockTopology from './selected-follows-lock-topology.sql';
import {
  discoverSelectedFollowsInSnapshot,
  readSelectedFollowsMutationContexts,
  SELECTED_FOLLOWS_GRAPH_BUDGET,
} from './selected-follows-observation.ts';
import { currentAcceptance } from './slots.ts';

type AdoptionChange = Pick<CandidateAdoptionOptions, 'context' | 'property' | 'mode' | 'selection' | 'release'>;
type DecisionChange = Pick<CandidateDecisionOptions, 'context' | 'subject' | 'candidate' | 'decision' | 'expectedHead'>;
type StagedFollowsReservation = { afterPredicates?: (candidates: readonly string[]) => Promise<void> };

const stagedPools = new WeakMap<Pool, StagedFollowsReservation>();

/** The mounted reservation witness owns this isolated pool. */
export function installStagedFollowsReservation(pool: Pool, staged: StagedFollowsReservation = {}): void {
  stagedPools.set(pool, staged);
}

export async function reserveSelectedFollowsAdoption(tx: CommandTransaction, change: AdoptionChange) {
  if (
    change.property !== 'wdt:P155' ||
    change.release.release.properties[change.property]?.relation?.acyclic !== true ||
    change.mode === 'suppress' ||
    (change.mode === 'replace' && change.selection.length === 0)
  )
    return;
  const staged = stagedPools.get(currentCommandResources(tx).pool);
  if (staged)
    return reserveSelectedFollowsMutation(tx, staged, {
      context: change.context,
      candidates: change.selection.map(({ candidate }) => candidate),
      release: change.release.digest,
    });
}

/** Reaccepting a rejected candidate can restore its inherited Global selection. */
export async function reserveSelectedFollowsDecision(tx: CommandTransaction, property: string, change: DecisionChange) {
  if (property !== 'wdt:P155' || change.context === GLOBAL_CONTEXT || change.decision !== 'accept') return;
  const staged = stagedPools.get(currentCommandResources(tx).pool);
  if (!staged) return;
  const previous = await currentAcceptance(tx, change.subject, change.candidate, change.context);
  if (previous?.verdict !== 'reject' || previous.head !== change.expectedHead) return;
  return reserveSelectedFollowsMutation(tx, staged, { context: change.context, candidates: [change.candidate] });
}

/**
 * Reserve topology and the native slot/Context predicates inside the authorized
 * SERIALIZABLE write. The final check sees this transaction's own selection.
 */
async function reserveSelectedFollowsMutation(
  tx: CommandTransaction,
  staged: StagedFollowsReservation,
  scope: { context: string; candidates: readonly string[]; release?: string },
) {
  const unavailable = () => new CommandUnavailableError('contention', currentCommand(tx).partition);
  const topology = await lockTopology.run(tx, {});
  if (!topology?.generation) throw unavailable();
  const contexts = await readSelectedFollowsMutationContexts(tx, scope.context);
  if (!contexts) throw unavailable();
  await staged.afterPredicates?.(scope.candidates);

  return async () => {
    for (const context of contexts) {
      const graph = await discoverSelectedFollowsInSnapshot(tx, context);
      if (
        graph.status !== 'observed' ||
        graph.topology !== topology.generation ||
        (context === scope.context && scope.release !== undefined && graph.scope.release !== scope.release)
      )
        throw unavailable();
      const result = checkRelationIdentityQuotient({ ...graph, budget: SELECTED_FOLLOWS_GRAPH_BUDGET });
      if (result.status === 'cycle') throw new EditorialConflictError();
      if (result.status !== 'clear') throw unavailable();
    }
  };
}
