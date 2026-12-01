import type { CommandTransaction } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { readNativePartitionCoverage, readPartitions } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readContextDefaultsSnapshot } from './context.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { activeRelease, layeredRelease } from './definition-release-read.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { relationSlotId } from './item.ts';
import type {
  RelationGraphEdge,
  RelationGraphIdentity,
  RelationGraphInput,
  RelationGraphScope,
} from './relation-graph-constraint-contract.ts';
import compactCount from './selected-follows-compact-count.sql';
import readRegisteredContexts from './selected-follows-registered-contexts.sql';
import readSlotKeys from './selected-follows-slot-keys.sql';
import { effectiveSlotFacts } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';

const FOLLOWS = 'wdt:P155';
const MAX_SLOTS = 16;
const MAX_COMPACT_ROWS = 64;
const MAX_CONTEXTS = 8;
export const SELECTED_FOLLOWS_GRAPH_BUDGET = Object.freeze({
  maxEdges: MAX_SLOTS * MAX_COMPACT_ROWS,
  maxMappings: MAX_SLOTS * 4,
  maxVertices: MAX_SLOTS * 2,
  maxSteps: MAX_SLOTS * MAX_COMPACT_ROWS * 2 + MAX_SLOTS * 4,
});

type FollowSlot = Readonly<{ subject: string; target: string }>;

type SelectedFollowsEdge = RelationGraphEdge & {
  statement: string;
  statementRelease: string;
  revision: number;
};

type FollowsObservation =
  | {
      status: 'observed';
      scope: RelationGraphScope;
      edges: SelectedFollowsEdge[];
      coverage: RelationGraphInput['coverage'] & { extent: 'partial'; owners: 'partial' };
    }
  | {
      status: 'indeterminate';
      reason:
        | 'invalid-slot'
        | 'budget-exhausted'
        | 'owner-unavailable'
        | 'context-unavailable'
        | 'release-unavailable'
        | 'selection-mismatch'
        | 'identity-unavailable';
    };

type FollowsGraphObservation =
  | Extract<FollowsObservation, { status: 'indeterminate' }>
  | {
      status: 'observed';
      scope: RelationGraphScope;
      edges: SelectedFollowsEdge[];
      topology: string;
      identity: RelationGraphIdentity[];
      coverage: RelationGraphInput['coverage'] & { extent: 'complete'; owners: 'complete' };
    };

async function readNativeFollowsSlots(tx: CommandTransaction) {
  const { rows } = await tx.query<{
    route: number;
    subject: string;
    slot: string;
    target: string | null;
  }>(readSlotKeys.sql, [MAX_SLOTS + 1]);
  return rows;
}

/** Global selection can affect a Context registered on any Follows slot. */
export async function readSelectedFollowsAdoptionContexts(
  tx: CommandTransaction,
  context: string,
): Promise<readonly string[] | null> {
  const keys = await readNativeFollowsSlots(tx);
  if (keys.length > MAX_SLOTS) return null;
  if (context !== GLOBAL_CONTEXT) return [context];
  const rows = await readRegisteredContexts.run(tx, {
    slots: jsonParameter(keys.map(({ route, subject, slot }) => ({ route, holder: subject, id: slot }))),
    fetch_contexts: MAX_CONTEXTS + 1,
  });
  if (rows.length > MAX_CONTEXTS) return null;
  const contexts = [context];
  for (const { context_id } of rows) {
    if (context_id === null || routeOf(context_id) === null) return null;
    contexts.push(context_id);
  }
  return contexts;
}

/**
 * Read addressed original Follows slots on the caller's native snapshot. An omitted
 * slot or owner remains unknown. Keep original endpoints even when either redirects.
 */
export async function readSelectedFollowsInSnapshot(
  tx: CommandTransaction,
  context: string,
  slots: readonly FollowSlot[],
): Promise<FollowsObservation> {
  const contextRoute = routeOf(context);
  if (contextRoute === null) return { status: 'indeterminate', reason: 'invalid-slot' };
  if (slots.length > MAX_SLOTS) return { status: 'indeterminate', reason: 'budget-exhausted' };
  const homes = new Set([0, partitionOf(contextRoute)]);
  const addressed = new Map<string, FollowSlot & { route: number }>();
  for (const { subject, target } of slots) {
    const route = routeOf(subject);
    const targetRoute = routeOf(target);
    if (route === null || targetRoute === null) return { status: 'indeterminate', reason: 'invalid-slot' };
    homes.add(partitionOf(route));
    homes.add(partitionOf(targetRoute));
    addressed.set(relationSlotId(subject, FOLLOWS, target), { subject, target, route });
  }

  const owners = await readPartitions(tx, [...homes]);
  if (
    owners.length !== homes.size ||
    new Set(owners.map((owner) => owner.node)).size !== 1 ||
    owners.some((owner) => owner.writeState === 'moved')
  )
    return { status: 'indeterminate', reason: 'owner-unavailable' };
  const defaults = await readContextDefaultsSnapshot(tx, context);
  if (!defaults) return { status: 'indeterminate', reason: 'context-unavailable' };
  const base = await activeRelease(tx);
  if (!base) return { status: 'indeterminate', reason: 'release-unavailable' };
  const { digest, release } = await layeredRelease(tx, base, context);
  const definition = release.properties[FOLLOWS];
  if (
    definition?.datatype !== 'wikibase-item' ||
    definition.relation?.acyclic !== true ||
    definition.relation.inverse !== 'wdt:P156' ||
    definition.relation.slotKey !== undefined ||
    definition.disclosure === 'sourceOrConsent'
  )
    return { status: 'indeterminate', reason: 'release-unavailable' };

  const edges: SelectedFollowsEdge[] = [];
  for (const [slot, { subject, target, route }] of addressed) {
    const size = await compactCount.run(tx, { route, holder: subject, slot, fetch_rows: MAX_COMPACT_ROWS + 1 });
    if (!size || size.compact_rows == null || size.compact_rows > MAX_COMPACT_ROWS)
      return { status: 'indeterminate', reason: 'budget-exhausted' };
    // Follows has no private-consent audience. Use the same native moderation and
    // retraction selection for all calls, independently of the enclosing reader.
    const { facts } = await withPublicStatementReader(() =>
      effectiveSlotFacts(tx, subject, FOLLOWS, context, defaults, slot),
    );
    for (const fact of facts) {
      const body = fact.body as { rank: string; value: { type: string; content?: unknown } };
      if (body.rank === 'deprecated') continue;
      if (
        (body.rank !== 'normal' && body.rank !== 'preferred') ||
        body.value?.type !== 'value' ||
        body.value.content !== target ||
        !fact.statement_id ||
        !fact.fact_release ||
        fact.fact_revision == null
      )
        return { status: 'indeterminate', reason: 'selection-mismatch' };
      edges.push({
        subject,
        target,
        property: FOLLOWS,
        statement: fact.statement_id,
        statementRelease: fact.fact_release,
        revision: fact.fact_revision,
      });
    }
  }

  return {
    status: 'observed',
    scope: { context, release: digest, property: FOLLOWS, definition, orientation: 'forward' },
    edges,
    coverage: { selection: 'effective', extent: 'partial', owners: 'partial', observation: 'coherent' },
  };
}

/**
 * Observe one exact Context and current release on a native repeatable-read or
 * serializable transaction. Completeness covers this snapshot and populations
 * of at most sixteen native slot keys.
 */
export async function discoverSelectedFollowsInSnapshot(
  tx: CommandTransaction,
  context: string,
): Promise<FollowsGraphObservation> {
  const topology = await readNativePartitionCoverage(tx);
  if (!topology) return { status: 'indeterminate', reason: 'owner-unavailable' };
  const rows = await readNativeFollowsSlots(tx);
  if (rows.length > MAX_SLOTS) return { status: 'indeterminate', reason: 'budget-exhausted' };

  const slots: FollowSlot[] = [];
  for (const { route, subject, slot, target } of rows) {
    if (
      routeOf(subject) !== route ||
      target === null ||
      routeOf(target) === null ||
      relationSlotId(subject, FOLLOWS, target) !== slot
    )
      return { status: 'indeterminate', reason: 'selection-mismatch' };
    slots.push({ subject, target });
  }
  const observed = await readSelectedFollowsInSnapshot(tx, context, slots);
  if (observed.status === 'indeterminate') return observed;

  const originals = [...new Set(observed.edges.flatMap(({ subject, target }) => [subject, target]))];
  const { mappings } = await readReleasedIdentityMappingsInSnapshot(tx, originals);
  const identity = new Map<string, string>();
  for (const item of mappings) {
    if (item.state !== 'mapped') return { status: 'indeterminate', reason: 'identity-unavailable' };
    identity.set(item.original, item.terminal);
  }
  const terminals = [...new Set(identity.values())];
  const unmappedTerminals = terminals.filter((terminal) => !identity.has(terminal));
  if (unmappedTerminals.length) {
    const current = await readReleasedIdentityMappingsInSnapshot(tx, unmappedTerminals);
    for (const item of current.mappings) {
      if (item.state !== 'mapped') return { status: 'indeterminate', reason: 'identity-unavailable' };
      identity.set(item.original, item.terminal);
    }
  }
  if (
    originals.some((original) => !identity.has(original)) ||
    terminals.some((terminal) => identity.get(terminal) !== terminal)
  )
    return { status: 'indeterminate', reason: 'identity-unavailable' };

  return {
    ...observed,
    topology,
    identity: [...identity].map(([original, canonical]) => ({ original, canonical })),
    coverage: { selection: 'effective', extent: 'complete', owners: 'complete', observation: 'coherent' },
  };
}
