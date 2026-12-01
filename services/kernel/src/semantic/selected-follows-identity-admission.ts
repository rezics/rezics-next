import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { AccountAgentVerificationError } from './agents.ts';
import { EditorialConflictError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { activeRelease } from './definition-release-read.ts';
import type { IdentityAdmissionSource } from './identity-adapters/identity-epoch-binding.ts';
import {
  identityEpochRemainderTerminal,
  type IdentityAdmissionInput,
} from './identity-adapters/identity-epoch-contract.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { identityEpochChangeTerminal } from './identity-core/index.ts';
import { checkRelationIdentityQuotient } from './relation-graph-constraint.ts';
import type { RelationGraphEdge } from './relation-graph-constraint-contract.ts';
import { stagedFollowsIdentityAdmissionEnabled } from './selected-follows-adoption-reservation.ts';
import { assertSelectedFollowsHoldFree } from './selected-follows-identity-hold.ts';
import lockTopology from './selected-follows-lock-topology.sql';
import {
  discoverSelectedFollowsInSnapshot,
  readSelectedFollowsMutationScope,
  SELECTED_FOLLOWS_GRAPH_BUDGET,
} from './selected-follows-observation.ts';

/** Collect one exact weak component over its current canonical endpoints. */
function connectedVertices(
  edges: readonly RelationGraphEdge[],
  identity: ReadonlyMap<string, string>,
  seeds: Iterable<string>,
): Set<string> {
  const adjacent = new Map<string, Set<string>>();
  for (const { subject, target } of edges) {
    const from = identity.get(subject)!;
    const to = identity.get(target)!;
    if (!adjacent.has(from)) adjacent.set(from, new Set());
    if (!adjacent.has(to)) adjacent.set(to, new Set());
    adjacent.get(from)!.add(to);
    adjacent.get(to)!.add(from);
  }
  const vertices = new Set(seeds);
  for (const vertex of vertices) for (const neighbor of adjacent.get(vertex) ?? []) vertices.add(neighbor);
  return vertices;
}

/** An introduced cycle must lie in a component touched by a changed endpoint. */
function affectedEdges(
  edges: readonly RelationGraphEdge[],
  previous: ReadonlyMap<string, string>,
  proposed: ReadonlyMap<string, string>,
): RelationGraphEdge[] {
  const affected = new Set<string>();
  for (const { subject, target } of edges) {
    const from = proposed.get(subject)!;
    const to = proposed.get(target)!;
    if (previous.get(subject) !== from || previous.get(target) !== to) {
      affected.add(from);
      affected.add(to);
    }
  }
  const component = connectedVertices(edges, proposed, affected);
  return edges.filter(({ subject }) => component.has(proposed.get(subject)!));
}

/**
 * Check the actual proposed transform against current native selections before
 * the binding claim or an identity home reservation can commit.
 */
export async function reserveSelectedFollowsIdentity(
  tx: CommandTransaction,
  pool: Pool | undefined,
  input: IdentityAdmissionInput,
  sources: readonly IdentityAdmissionSource[],
  claim: 'new' | 'bound',
): Promise<readonly string[] | null> {
  // Mechanical verification reversal has its own required privacy completion.
  if (input.receipt.kind === 'account-agent.unverify' || !stagedFollowsIdentityAdmissionEnabled(pool)) return null;
  const { intent } = input;
  const verification = input.receipt.kind === 'account-agent.verify';
  const unavailable = () => new CommandUnavailableError('contention', currentCommand(tx).partition);
  const topology = await lockTopology.run(tx, {});
  if (!topology?.generation) throw unavailable();
  const release = await activeRelease(tx);
  if (!release || (!verification && release.digest !== intent.release)) throw unavailable();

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
  const destinations = new Set(
    [...before].map(([original, terminal]) => identityEpochChangeTerminal(intent, remainder, original, terminal)),
  );
  // Retain the inputs even when every incident slot is still absent.
  const hold = new Set([...before.keys(), ...affected, ...destinations]);
  const scope = await readSelectedFollowsMutationScope(tx, GLOBAL_CONTEXT);
  if (!scope) throw unavailable();

  let cycle = false;
  for (const context of scope.contexts) {
    const graph = await discoverSelectedFollowsInSnapshot(tx, context);
    if (graph.status !== 'observed' || graph.topology !== topology.generation) throw unavailable();
    const previous = new Map(graph.identity.map(({ original, canonical }) => [original, canonical]));
    const proposed = new Map(previous);
    for (const [original, canonical] of previous) {
      if (affected.has(canonical))
        proposed.set(original, identityEpochChangeTerminal(intent, remainder, original, canonical));
    }
    const currentComponent = connectedVertices(graph.edges, previous, affected);
    const proposedComponent = connectedVertices(graph.edges, proposed, destinations);
    for (const vertex of currentComponent) hold.add(vertex);
    for (const vertex of proposedComponent) hold.add(vertex);
    // An exact Account reversal can split an original back out of either component.
    for (const [original, canonical] of previous) {
      if (currentComponent.has(canonical) || proposedComponent.has(proposed.get(original)!)) hold.add(original);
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
    if (result.status === 'indeterminate') throw unavailable();
    if (result.status === 'cycle') {
      if (!verification) throw new EditorialConflictError();
      const alreadyClosed = result.witness.every(({ original }, index, witness) => {
        const next = witness[(index + 1) % witness.length]!;
        return previous.get(original.target) === previous.get(next.original.subject);
      });
      if (alreadyClosed) throw unavailable();
      cycle = true;
    }
  }
  if (hold.size > 40) throw unavailable();
  const vertices = [...hold].sort();
  await assertSelectedFollowsHoldFree(tx, vertices);
  // Refuse a proven new cycle before the first binding. A released binding remains retryable.
  if (cycle && claim === 'bound') throw unavailable();
  if (cycle) throw new AccountAgentVerificationError('Verification would create a selected Follows cycle');
  return vertices;
}
