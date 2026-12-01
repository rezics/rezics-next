import type { CommandTransaction } from '../command/command.ts';
import { readPartitions } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readContextDefaultsSnapshot } from './context.ts';
import { activeRelease, layeredRelease } from './definition-release-read.ts';
import { relationSlotId } from './item.ts';
import type {
  RelationGraphEdge,
  RelationGraphInput,
  RelationGraphScope,
} from './relation-graph-constraint-contract.ts';
import compactCount from './selected-follows-compact-count.sql';
import { effectiveSlotFacts } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';

const FOLLOWS = 'wdt:P155';
const MAX_SLOTS = 16;
const MAX_COMPACT_ROWS = 64;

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
        | 'selection-mismatch';
    };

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
