import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import type { IdentityIntent } from './contract/identity-values.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { activeRelease } from './definition-release-read.ts';
import type { IdentityAdmissionSource } from './identity-adapters/identity-epoch-binding.ts';
import { identityEpochRemainderTerminal } from './identity-adapters/identity-epoch-contract.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { identityEpochChangeTerminal } from './identity-core/index.ts';
import { checkRelationIdentityQuotient } from './relation-graph-constraint.ts';
import type { RelationGraphEdge } from './relation-graph-constraint-contract.ts';
import lockTopology from './selected-follows-lock-topology.sql';
import {
  discoverSelectedFollowsInSnapshot,
  readSelectedFollowsMutationContexts,
  SELECTED_FOLLOWS_GRAPH_BUDGET,
} from './selected-follows-observation.ts';

/** An introduced cycle must lie in a component touched by a changed endpoint. */
function affectedEdges(
  edges: readonly RelationGraphEdge[],
  previous: ReadonlyMap<string, string>,
  proposed: ReadonlyMap<string, string>,
): RelationGraphEdge[] {
  const adjacent = new Map<string, string[]>();
  const affected = new Set<string>();
  for (const { subject, target } of edges) {
    const from = proposed.get(subject)!;
    const to = proposed.get(target)!;
    if (!adjacent.has(from)) adjacent.set(from, []);
    if (!adjacent.has(to)) adjacent.set(to, []);
    adjacent.get(from)!.push(to);
    adjacent.get(to)!.push(from);
    if (previous.get(subject) !== from || previous.get(target) !== to) {
      affected.add(from);
      affected.add(to);
    }
  }
  for (const vertex of affected) for (const neighbor of adjacent.get(vertex)!) affected.add(neighbor);
  return edges.filter(({ subject }) => affected.has(proposed.get(subject)!));
}

/**
 * Check the actual proposed transform against current native selections before
 * the binding claim or an identity home reservation can commit.
 */
export async function assertSelectedFollowsIdentityAdmission(
  tx: CommandTransaction,
  intent: IdentityIntent,
  sources: readonly IdentityAdmissionSource[],
): Promise<void> {
  const unavailable = () => new CommandUnavailableError('contention', currentCommand(tx).partition);
  const topology = await lockTopology.run(tx, {});
  if (!topology?.generation || (await activeRelease(tx))?.digest !== intent.release) throw unavailable();

  const remainder = identityEpochRemainderTerminal(intent, sources);
  const before = new Map(sources.map(({ input_original, terminal }) => [input_original, terminal]));
  if (remainder && intent.kind !== 'merge') before.set(remainder, intent.original);
  const { mappings, evidence } = await readReleasedIdentityMappingsInSnapshot(tx, [...before.keys()]);
  if (
    mappings.length !== before.size ||
    mappings.some((mapping) => mapping.state !== 'mapped' || before.get(mapping.original) !== mapping.terminal) ||
    sources.some(
      (source) =>
        !evidence.currentRows.some(
          (row) =>
            row.requested_original === source.input_original &&
            row.partition_no === source.partition_no &&
            row.generation === source.generation &&
            row.owner_epoch === source.owner_epoch,
        ),
    )
  )
    throw unavailable();
  const affected = new Set(before.values());
  const contexts = await readSelectedFollowsMutationContexts(tx, GLOBAL_CONTEXT);
  if (!contexts) throw unavailable();

  for (const context of contexts) {
    const graph = await discoverSelectedFollowsInSnapshot(tx, context);
    if (graph.status !== 'observed' || graph.topology !== topology.generation) throw unavailable();
    const previous = new Map(graph.identity.map(({ original, canonical }) => [original, canonical]));
    const proposed = new Map(previous);
    for (const [original, canonical] of previous) {
      if (affected.has(canonical))
        proposed.set(original, identityEpochChangeTerminal(intent, remainder, original, canonical));
    }
    const edges = affectedEdges(graph.edges, previous, proposed);
    if (edges.length === 0) continue;
    // A newly chosen survivor or remainder need not have a selected edge.
    for (const canonical of proposed.values()) {
      if (!proposed.has(canonical)) proposed.set(canonical, canonical);
    }
    const result = checkRelationIdentityQuotient({
      ...graph,
      edges,
      identity: [...proposed].map(([original, canonical]) => ({ original, canonical })),
      budget: {
        ...SELECTED_FOLLOWS_GRAPH_BUDGET,
        maxMappings: SELECTED_FOLLOWS_GRAPH_BUDGET.maxMappings + before.size,
      },
    });
    if (result.status === 'cycle') throw new EditorialConflictError();
    if (result.status !== 'clear') throw unavailable();
  }
}
