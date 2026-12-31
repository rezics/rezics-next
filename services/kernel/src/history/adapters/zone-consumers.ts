import { memoizedValue } from '../../memoized.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { ZONE_EVENTS } from '../../zones/events.ts';
import { observeZoneHistoryConsumerClosure } from './receiving.ts';
import {
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryFamilySource,
  type HistoryReceivingContext,
  HistoryRegistry,
  ZONE_HISTORY_EVENT_TYPES,
  ZONE_HISTORY_RECEIPT_KINDS,
  type ZoneHistoryEventType,
  classifyEvent,
} from '../contract/index.ts';

function eventTypes() {
  return memoizedValue(eventTypes, () => [...ZONE_HISTORY_EVENT_TYPES].sort());
}
function actualEventTypes() {
  return memoizedValue(actualEventTypes, () => Object.keys(ZONE_EVENTS).sort());
}

/** The current rebuilt producer cut: Zone receipt codecs and closed ID/revision events.
 * No Zone durable-work producer is registered until its actual native owner exists. */
export function ZONE_HISTORY_FAMILY_SOURCES(): readonly HistoryFamilySource[] {
  return memoizedValue(ZONE_HISTORY_FAMILY_SOURCES, () =>
    Object.freeze([
      ...ZONE_HISTORY_RECEIPT_KINDS.map((producer) => ({
        artifactType: 'command-receipt/v1' as const,
        producer,
        version: 1,
      })),
      ...ZONE_HISTORY_EVENT_TYPES.map((producer) => ({
        artifactType: 'outbox-event/v1' as const,
        producer,
        version: 1,
      })),
    ]),
  );
}

export type ZoneHistoryConsumerDependencies = Readonly<{ history: HistoryRegistry; writerCoverage?: boolean }>;

async function readiness(
  tx: CommandTransaction,
  artifact: HistoryArtifact,
  barrier: HistoryBarrier,
  receiving: HistoryReceivingContext | undefined,
) {
  const binding = receiving?.discriminant?.kind === 'zone-cleanup' ? receiving.discriminant.binding : undefined;
  const closure = await observeZoneHistoryConsumerClosure(tx, artifact, barrier, binding);
  return closure.state === 'closed' ? { ready: true as const } : { ready: false as const, gap: closure.gap };
}

/** Register every delivered Zone History producer and its exact native consumer disposition.
 * Only the installed Work writer can account for durable copies. Standalone registration
 * keeps the SDK gap open, including when there are no current Zone jobs. */
export function registerZoneHistoryConsumers({ history, writerCoverage }: ZoneHistoryConsumerDependencies): void {
  if (JSON.stringify(eventTypes()) !== JSON.stringify(actualEventTypes()))
    throw new TypeError('Zone event producer inventory changed without History adoption');
  for (const type of ZONE_HISTORY_EVENT_TYPES) {
    if (classifyEvent(type).kind !== 'non-personal') throw new TypeError('Zone base event classification changed');
  }
  history.registerCoverage(
    'zones',
    writerCoverage
      ? ['command-receipt/v1', 'outbox-event/v1', 'durable-work/v1']
      : ['command-receipt/v1', 'outbox-event/v1'],
  );
  history.registerFamilySources('zones', 1, ZONE_HISTORY_FAMILY_SOURCES());

  for (const kind of ZONE_HISTORY_RECEIPT_KINDS) {
    history.registerOwner({
      name: kind,
      artifactType: 'command-receipt/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      readiness,
    });
  }
  for (const eventType of ZONE_HISTORY_EVENT_TYPES) {
    history.registerOwner({
      name: eventType,
      artifactType: 'outbox-event/v1',
      version: 1,
      selectedReceiver: 'account-copy/v1',
      readiness,
    });
  }
}

export type ZoneHistoryProducerInventory = Readonly<{
  receipts: typeof ZONE_HISTORY_RECEIPT_KINDS;
  events: readonly ZoneHistoryEventType[];
  durableWork: readonly [];
}>;

export function ZONE_HISTORY_PRODUCER_INVENTORY(): ZoneHistoryProducerInventory {
  return memoizedValue(ZONE_HISTORY_PRODUCER_INVENTORY, () =>
    Object.freeze({
      receipts: ZONE_HISTORY_RECEIPT_KINDS,
      events: ZONE_HISTORY_EVENT_TYPES,
      durableWork: Object.freeze([] as const),
    }),
  );
}
