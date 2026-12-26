import type { Pool, PoolClient } from 'pg';
import { currentCommand, noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import type { Envelope } from '../events/log.ts';
import { RELATION_PUBLICATION_PROGRESS } from './events.ts';
import claimPage from './links-claim-ordinary-page.sql';
import completeDelivery from './links-complete-ordinary-delivery.sql';
import lockOrdered from './links-lock-ordinary-ordered.sql';
import receiverReady from './links-ordinary-receiver-ready.sql';
import readDeliveries from './links-read-ordinary-delivery.sql';
import { RelationPublicationSourceUnavailableError, type SparseRelationDispatch } from './relation-publication.ts';

type Delivery = { envelopeId: string; pages: Set<string> };
export type OrdinaryLinkPages = {
  origin: ReturnType<typeof deliveryOrigin>;
  pages: Set<string>;
  expected: string[];
  remaining: number;
  requireDirect?: boolean;
  sparse?: SparseRelationDispatch;
};

function deliveryOrigin(envelope: Envelope) {
  return {
    partition: envelope.partition,
    epoch: envelope.epoch,
    position: String(envelope.position),
    envelope_id: envelope.events[0]!.id,
  };
}

export async function readOrdinaryLinkDeliveries(client: Pick<PoolClient, 'query'>, first: Envelope, last: Envelope) {
  const rows = await readDeliveries.run(client, {
    partition: first.partition,
    epoch: first.epoch,
    first: String(first.position),
    last: String(last.position),
  });
  const deliveries = new Map<string, Delivery>();
  for (const row of rows) {
    if (!row.envelope_id) throw new RelationPublicationSourceUnavailableError();
    const existing = deliveries.get(row.origin_position!);
    if (existing) existing.pages.add(row.page_key);
    else deliveries.set(row.origin_position!, { envelopeId: row.envelope_id!, pages: new Set([row.page_key]) });
  }
  return deliveries;
}

export function ordinaryLinkPages(envelope: Envelope, delivery?: Delivery, sparse?: SparseRelationDispatch) {
  const origin = deliveryOrigin(envelope);
  if (delivery && delivery.envelopeId !== origin.envelope_id)
    throw new Error('The ordinary Link delivery does not match its native envelope');
  return {
    origin,
    pages: delivery?.pages ?? new Set<string>(),
    expected: [] as string[],
    remaining: sparse ? 4 : Infinity,
    ...(sparse && { sparse }),
  };
}

export function wantsOrdinaryLinkPage(delivery: OrdinaryLinkPages, page: string) {
  delivery.expected.push(page);
  return !delivery.pages.has(page) && delivery.remaining-- > 0;
}

export async function ordinaryReceiverReady(tx: CommandTransaction, receiver: number, subjects: string[]) {
  const reader =
    subjects.length === 1
      ? preparedStatementClient(tx, receiverReady['~standard'].query.text, 'semantic_link_one_receiver_v1')
      : tx;
  return (await receiverReady.run(reader, { receiver, subjects }))?.ready;
}

export function ordinaryLinkPageClaim<T>(delivery: OrdinaryLinkPages, page: string, subjects: string[], replay: T) {
  return {
    replay,
    async acquire(tx: CommandTransaction, transactionId: string) {
      const { origin, sparse } = delivery;
      if (sparse) {
        if (!(await sparse.authorize(tx))) throw new RelationPublicationSourceUnavailableError();
      } else {
        const lock = preparedStatementClient(tx, lockOrdered['~standard'].query.text, 'semantic_link_ordered_v1');
        if (!(await lockOrdered.run(lock, origin))) return false;
      }
      const receiver = currentCommand(tx).partition;
      if (!(await ordinaryReceiverReady(tx, receiver, subjects))) {
        if (sparse || delivery.requireDirect) throw new RelationPublicationSourceUnavailableError();
        // Ordered replay still owns redirect forwarding and its receiving effects.
        return true;
      }
      const writer = preparedStatementClient(tx, claimPage['~standard'].query.text, 'semantic_link_page_claim_v1');
      if (await claimPage.run(writer, { ...origin, page_key: page, receiver, transaction_id: transactionId }))
        return true;
      const receipts = await readDeliveries.run(tx, {
        partition: origin.partition,
        epoch: origin.epoch,
        first: origin.position,
        last: origin.position,
      });
      if (receipts.some(({ envelope_id, page_key }) => envelope_id === origin.envelope_id && page_key === page))
        return false;
      throw new RelationPublicationSourceUnavailableError();
    },
  };
}

/** Certify the scan only after all pages have a native receiver's transaction proof. */
export async function completeOrdinaryLinkDelivery(pool: Pool, delivery: OrdinaryLinkPages) {
  const { sparse, origin, expected } = delivery;
  if (!sparse || !expected.every((page) => delivery.pages.has(page))) return;
  await runCommand(pool, { maintenance: true, partition: origin.partition }, async (tx, { transactionId }) => {
    if (!(await lockOrdered.run(tx, { partition: origin.partition, epoch: origin.epoch, position: origin.position })))
      return noEffect(undefined);
    if (!(await completeDelivery.run(tx, { ...origin, transaction_id: transactionId, pages: expected })))
      return noEffect(undefined);
    await sparse.complete(tx);
    return {
      value: undefined,
      events: [
        {
          type: RELATION_PUBLICATION_PROGRESS,
          data: { partition: origin.partition, publication_id: origin.envelope_id },
        },
      ],
    };
  });
}
