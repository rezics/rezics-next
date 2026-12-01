import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import type { CandidateAdoptionOptions, CandidateDecisionOptions } from './candidate-contract.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { activeRelease } from './definition-release-read.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import type { FactRow, Statement } from './item.ts';
import { checkRelationIdentityQuotient } from './relation-graph-constraint.ts';
import { assertSelectedFollowsHoldFree } from './selected-follows-identity-hold.ts';
import lockTopology from './selected-follows-lock-topology.sql';
import {
  discoverSelectedFollowsInSnapshot,
  readSelectedFollowsMutationScope,
  SELECTED_FOLLOWS_GRAPH_BUDGET,
} from './selected-follows-observation.ts';
import { currentAcceptance } from './slots.ts';

type AdoptionChange = Pick<
  CandidateAdoptionOptions,
  'subject' | 'context' | 'property' | 'mode' | 'selection' | 'release'
>;
type DecisionChange = Pick<CandidateDecisionOptions, 'context' | 'subject' | 'candidate' | 'decision' | 'expectedHead'>;
type ChangedSlot = { subject: string; id: string };
type StagedFollowsReservation = {
  afterPredicates?: (candidates: readonly string[]) => Promise<void>;
  identityAdmission?: true;
};

const stagedPools = new WeakMap<Pool, StagedFollowsReservation>();
const unavailable = (tx: CommandTransaction) => new CommandUnavailableError('contention', currentCommand(tx).partition);

/** The mounted reservation witness owns this isolated pool. */
export function installStagedFollowsReservation(pool: Pool, staged: StagedFollowsReservation = {}): void {
  stagedPools.set(pool, staged);
}

export function stagedFollowsReservationEnabled(pool: Pool): boolean {
  return stagedPools.has(pool);
}

export function stagedFollowsIdentityAdmissionEnabled(pool: Pool | undefined): boolean {
  return pool !== undefined && stagedPools.get(pool)?.identityAdmission === true;
}

export async function reserveSelectedFollowsAdoption(tx: CommandTransaction, change: AdoptionChange, slot: string) {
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
      slot: { subject: change.subject, id: slot },
    });
}

/** Reaccepting a rejected candidate can restore its inherited Global selection. */
export async function reserveSelectedFollowsDecision(
  tx: CommandTransaction,
  property: string,
  change: DecisionChange,
  slot: string,
) {
  if (property !== 'wdt:P155' || change.context === GLOBAL_CONTEXT || change.decision !== 'accept') return;
  const staged = stagedPools.get(currentCommandResources(tx).pool);
  if (!staged) return;
  const previous = await currentAcceptance(tx, change.subject, change.candidate, change.context);
  if (previous?.verdict !== 'reject' || previous.head !== change.expectedHead) return;
  return reserveSelectedFollowsMutation(tx, staged, {
    context: change.context,
    candidates: [change.candidate],
    slot: { subject: change.subject, id: slot },
  });
}

/** Removing either candidate withholding mechanism can restore a selected edge. */
export async function reserveSelectedFollowsCandidateRestore(
  tx: CommandTransaction,
  property: string,
  slot: ChangedSlot,
  candidate: string,
  onCycle: () => Error,
) {
  if (property !== 'wdt:P155') return;
  const staged = stagedPools.get(currentCommandResources(tx).pool);
  if (staged)
    return reserveSelectedFollowsMutation(tx, staged, {
      context: GLOBAL_CONTEXT,
      candidates: [candidate],
      slot,
      restoredCandidate: candidate,
      onCycle,
    });
}

/** Revision-one compact assertions select resolved relations without an adoption head. */
export async function reserveSelectedFollowsCreation(
  tx: CommandTransaction,
  release: AdoptionChange['release'],
  facts: readonly FactRow[],
  imported: boolean,
) {
  const staged = stagedPools.get(currentCommandResources(tx).pool);
  if (!staged || release.release.properties['wdt:P155']?.relation?.acyclic !== true) return;
  const candidates: string[] = [];
  const targets = new Set<string>();
  for (const fact of facts) {
    if (fact.kind !== 'statement' || fact.operation !== 'assert' || fact.property !== 'wdt:P155' || !fact.statement_id)
      continue;
    const { rank, value } = fact.body as Pick<Statement, 'rank' | 'value'>;
    if (
      (rank === 'normal' || rank === 'preferred') &&
      value.type === 'value' &&
      typeof value.content === 'string' &&
      routeOf(value.content) !== null
    ) {
      candidates.push(fact.statement_id);
      targets.add(value.content);
    }
  }
  if (!candidates.length) return;

  // Bulk creation pins the installed base release, while authored creation pins
  // the current Global layer. The resulting graph always uses the current layer.
  if (imported && (await activeRelease(tx))?.digest !== release.digest) throw unavailable(tx);
  return reserveSelectedFollowsMutation(tx, staged, {
    context: GLOBAL_CONTEXT,
    candidates,
    targets: [...targets],
    // A fresh original has no selected incoming edge. A cycle at birth means
    // current graph admission is unavailable under the existing create contract.
    onCycle: () => unavailable(tx),
    ...(imported ? {} : { release: release.digest }),
  });
}

/**
 * Reserve topology and the native slot/Context predicates inside the authorized
 * SERIALIZABLE write. The final check sees this transaction's own selection.
 */
async function reserveSelectedFollowsMutation(
  tx: CommandTransaction,
  staged: StagedFollowsReservation,
  scope: {
    context: string;
    candidates: readonly string[];
    slot?: ChangedSlot;
    targets?: readonly string[];
    release?: string;
    restoredCandidate?: string;
    onCycle?: () => Error;
  },
) {
  const topology = await lockTopology.run(tx, {});
  if (!topology?.generation) throw unavailable(tx);
  const inventory = await readSelectedFollowsMutationScope(tx, scope.context);
  if (!inventory) throw unavailable(tx);
  const originals = new Set(scope.targets ?? []);
  const changed = scope.slot;
  const slot =
    changed && inventory.slots.find(({ subject, slot }) => subject === changed.subject && slot === changed.id);
  if (slot) {
    if (slot.target === null || routeOf(slot.target) === null) throw unavailable(tx);
    originals.add(slot.subject);
    originals.add(slot.target);
  }
  if (originals.size) {
    if (originals.size > SELECTED_FOLLOWS_GRAPH_BUDGET.maxVertices) throw unavailable(tx);
    const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, [...originals]);
    if (mappings.length !== originals.size) throw unavailable(tx);
    for (const mapping of mappings) {
      if (mapping.state !== 'mapped') throw unavailable(tx);
      originals.add(mapping.terminal);
    }
    await assertSelectedFollowsHoldFree(tx, [...originals]);
  }
  await staged.afterPredicates?.(scope.candidates);

  return async () => {
    for (const context of inventory.contexts) {
      const graph = await discoverSelectedFollowsInSnapshot(tx, context);
      if (
        graph.status !== 'observed' ||
        graph.topology !== topology.generation ||
        (context === scope.context && scope.release !== undefined && graph.scope.release !== scope.release)
      )
        throw unavailable(tx);
      if (
        scope.restoredCandidate !== undefined &&
        !graph.edges.some((edge) => edge.statement === scope.restoredCandidate)
      )
        continue;
      const result = checkRelationIdentityQuotient({ ...graph, budget: SELECTED_FOLLOWS_GRAPH_BUDGET });
      if (result.status === 'cycle') throw scope.onCycle?.() ?? new EditorialConflictError();
      if (result.status !== 'clear') throw unavailable(tx);
    }
  };
}
