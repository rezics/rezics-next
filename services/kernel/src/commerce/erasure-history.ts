import type { CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import {
  ACCOUNT_ROLE_BITS,
  COMMAND_HISTORY_KINDS,
  type AccountReference,
  type HistoryArtifact,
  type HistoryBarrier,
  type HistoryFamilySource,
  type HistoryRegistry,
  unionHistoryScope,
} from '../history/contract/index.ts';
import { COMMERCE_EVENTS } from './events.ts';
import {
  CHECKOUT_SYNC_WORKFLOW,
  EXPIRY_SYNC_WORKFLOW,
  KNOWN_ORDER_REPAIR_WORKFLOW,
  ORDER_RECONCILE_WORKFLOW,
  STRIPE_EVENT_WORKFLOW,
} from './work-contract.ts';

export const CREATOR_SALE_EVENT_TYPES = [
  'com.rezics.commerce.order.created.v1',
  'com.rezics.commerce.order.updated.v1',
];

// Permanent owner-assigned IDs, shared by API producers and the default worker.
type CommerceHistoryKind =
  | 'commerce.offer.create'
  | 'commerce.offer.delist'
  | 'commerce.offer.revise'
  | 'commerce.order.create';

/** Only ordinary writes use the shared sink's reject-after-seal protocol. Financial
 * reconciliation must remain available after T and needs the producer's late-copy
 * custody port before conversion. This registration declares no family coverage.
 */
export async function declareCommerceCommandHistory(
  tx: CommandTransaction,
  kind: CommerceHistoryKind,
  source: { creatorAccountId: string; buyerAccountId?: string; grantsEntitlement?: boolean },
): Promise<void> {
  function reference(accountId: string, roles: number): AccountReference {
    const accountRoute = routeOf(accountId);
    if (accountRoute === null) throw new TypeError('Invalid Commerce history account');
    return { accountRoute, accountId, roles };
  }
  const accounts = [reference(source.creatorAccountId, ACCOUNT_ROLE_BITS.creator)];
  if (source.buyerAccountId !== undefined) accounts.push(reference(source.buyerAccountId, ACCOUNT_ROLE_BITS.buyer));
  // Access supplies this physical attempt's actor/principal/human/delegate evidence.
  // Native seller/buyer associations also cover copies on another account's home.
  const event = unionHistoryScope('outbox-event/v1', accounts);
  await declareCommandHistory(tx, kind, {
    response: unionHistoryScope('command-receipt/v1', accounts),
    events: source.grantsEntitlement ? [event, event] : [event],
  });
}

// Producer attribution, consumer readiness and authoritative installation cuts
// are separate facts. In particular, a converted event can still have live work.
const offerEvents = [
  'com.rezics.commerce.offer.created.v1',
  'com.rezics.commerce.offer.revised.v1',
  'com.rezics.commerce.offer.delisted.v1',
] as const;

export const COMMERCE_HISTORY_PRODUCER_INVENTORY = {
  converted: {
    receipts: [
      'commerce.offer.create',
      'commerce.offer.delist',
      'commerce.offer.revise',
      'commerce.order.create',
      'commerce.order.reconcile',
    ],
    events: [...offerEvents, 'com.rezics.commerce.order.created.v1', 'com.rezics.commerce.order.repair_requested.v1'],
    durableWork: [],
  },
  incomplete: {
    receipts: [
      'commerce.checkout.create',
      'commerce.checkout.record',
      'commerce.checkout.refresh',
      'commerce.checkout.apply',
      'commerce.royalty.record',
      'commerce.payout.mark_paid',
    ],
    events: [
      'com.rezics.commerce.order.updated.v1',
      'com.rezics.commerce.transactions.recorded.v1',
      'com.rezics.commerce.money.observed.v1',
      // The credit-funded creation path declares the grant, provider settlement also emits it.
      'com.rezics.commerce.entitlement.granted.v1',
      'com.rezics.commerce.entitlement.restored.v1',
      'com.rezics.commerce.entitlement.revoked.v1',
      'com.rezics.commerce.payout_statement.updated.v1',
      'com.rezics.commerce.payout_statement.paid.v1',
    ],
    get durableWork() {
      return [
        STRIPE_EVENT_WORKFLOW,
        CHECKOUT_SYNC_WORKFLOW,
        ORDER_RECONCILE_WORKFLOW,
        EXPIRY_SYNC_WORKFLOW,
        KNOWN_ORDER_REPAIR_WORKFLOW,
        'commerce.creatorSales',
        'commerce.creatorSales.sweep',
        'commerce.subjectOffers.identity',
      ] as const;
    },
  },
  nonPersonalEvents: ['com.rezics.commerce.payment_profile.updated.v1', 'com.rezics.commerce.erasure-progressed.v1'],
  formerDurableWork: ['commerce.eraseAccount'],
} as const;

/** Converted current writers only. Shared History independently establishes
 * which installations can prove the entire current and former inventory. */
export function COMMERCE_HISTORY_FAMILY_SOURCES(): readonly HistoryFamilySource[] {
  const { receipts, events } = COMMERCE_HISTORY_PRODUCER_INVENTORY.converted;
  return [
    ...receipts.map((producer) => ({ artifactType: 'command-receipt/v1' as const, producer, version: 1 })),
    ...events.map((producer) => ({ artifactType: 'outbox-event/v1' as const, producer, version: 1 })),
  ];
}

const unavailable = { ready: false, gap: 'commerce-native-association-unavailable' } as const;

function commerceAssociation(artifact: HistoryArtifact, barrier: HistoryBarrier, source: 'offer' | 'order' | 'repair') {
  const { accounts, locator, partition } = artifact;
  if (
    locator.artifactType === 'durable-work/v1' ||
    locator.partitionNo !== partition ||
    !accounts.some((a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute)
  )
    return false;
  const bits = ACCOUNT_ROLE_BITS;
  const permitted =
    bits.actor | bits.principal | bits.delegate | bits['acting-human'] | bits.operator | bits.buyer | bits.creator;
  if (accounts.some((a) => a.roles === 0 || (a.roles & ~permitted) !== 0 || routeOf(a.accountId) !== a.accountRoute))
    return false;
  const matching = (mask: number) => accounts.filter((a) => (a.roles & mask) !== 0);
  const actors = matching(bits.actor);
  const principals = matching(bits.principal);
  const buyers = matching(bits.buyer);
  const creators = matching(bits.creator);
  if (
    actors.length !== 1 ||
    principals.length !== 1 ||
    matching(bits.operator).length > 1 ||
    buyers.length !== (source === 'offer' ? 0 : 1) ||
    creators.length !== (source === 'repair' ? 0 : 1)
  )
    return false;
  const actor = actors[0]!;
  const delegated = principals[0]!.accountId !== actor.accountId;
  if (matching(bits.delegate).length !== Number(delegated) || Boolean(actor.roles & bits.delegate) !== delegated)
    return false;
  const owner = source === 'offer' ? creators[0]! : buyers[0]!;
  if (partitionOf(owner.accountRoute) !== partition || (source !== 'offer' && owner.accountId !== actor.accountId))
    return false;
  // Commerce idempotency uses the authenticated actor, even on a delegated command.
  return (
    locator.artifactType !== 'command-receipt/v1' ||
    (locator.principalKind === 'account' && locator.principalId === actor.accountId)
  );
}

/** None of these HTTP responses feeds a workflow. The three offer projections
 * finish inside their subscribed effect. The outbox minimizer separately locks
 * the exact event, requires effects dispatch and rejects an open consumer.
 * Order-created and repair events retain their own downstream work obligations. */
export function registerCommerceHistoryConsumers(history: HistoryRegistry) {
  // This consumer cannot waive other Commerce financial/custody obligations.
  for (const name of CREATOR_SALE_EVENT_TYPES)
    history.registerOwner({
      name,
      artifactType: 'outbox-event/v1',
      version: 1,
      async readiness(tx, artifact) {
        if (artifact.locator.artifactType !== 'outbox-event/v1')
          throw new TypeError('Invalid creator sale receipt locator');
        const key = artifact.locator;
        const receipt = (
          await tx.query<{ state: string }>(
            'SELECT state FROM commerce.creator_sale_receipt WHERE partition_no=$1 AND position=$2 AND event_seq=$3',
            [key.partitionNo, key.position.toString(), key.eventSeq],
          )
        ).rows[0];
        const recovery = receipt
          ? undefined
          : (
              await tx.query(
                'SELECT 1 FROM commerce.creator_sale_admission_recovery WHERE partition_no=$1 AND position=$2 AND event_seq=$3',
                [key.partitionNo, key.position.toString(), key.eventSeq],
              )
            ).rows[0];
        return {
          ready: false,
          gap: receipt
            ? 'commerce-creator-sale-projection-custody-pending'
            : recovery
              ? 'commerce-creator-sale-original-role-proof-pending'
              : 'commerce-creator-sale-exact-receipt-unavailable',
        };
      },
    });

  const inventory = COMMERCE_HISTORY_PRODUCER_INVENTORY;
  const events = [...inventory.converted.events, ...inventory.incomplete.events, ...inventory.nonPersonalEvents];
  if (
    events.length !== Object.keys(COMMERCE_EVENTS).length ||
    new Set(events).size !== events.length ||
    events.some((event) => !Object.hasOwn(COMMERCE_EVENTS, event))
  )
    throw new TypeError('Commerce History producer inventory differs from the event catalogue');
  for (const name of inventory.converted.receipts) {
    const source =
      name === 'commerce.order.create' ? 'order' : name === 'commerce.order.reconcile' ? 'repair' : 'offer';
    history.registerOwner({
      name,
      version: 1,
      artifactType: 'command-receipt/v1',
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        return artifact.locator.artifactType === 'command-receipt/v1' &&
          artifact.locator.commandKindId === COMMAND_HISTORY_KINDS[name] &&
          commerceAssociation(artifact, barrier, source)
          ? { ready: true }
          : unavailable;
      },
    });
  }
  for (const name of offerEvents) {
    history.registerOwner({
      name,
      version: 1,
      artifactType: 'outbox-event/v1',
      selectedReceiver: 'account-copy/v1',
      async readiness(_tx, artifact, barrier) {
        return artifact.locator.artifactType === 'outbox-event/v1' && commerceAssociation(artifact, barrier, 'offer')
          ? { ready: true }
          : unavailable;
      },
    });
  }
}
