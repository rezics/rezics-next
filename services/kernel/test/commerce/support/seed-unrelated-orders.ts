import type { Pool } from 'pg';
import { createCommerceWork } from '../../../src/commerce/enqueue.ts';
import { derivedId, routeOf } from '../../../src/route/route.ts';

/** Seed native order history outside capture. Only the worker can complete a checkout job. */
export async function seedUnrelatedOrders(
  pool: Pool,
  offerId: string,
  accounts: readonly { id: string; route: number }[],
  from: number,
  total: number,
  instant: string,
) {
  const work = createCommerceWork(pool);
  for (let start = from; start < total; start += 500) {
    const rows = Array.from({ length: Math.min(500, total - start) }, (_, offset) => {
      const index = start + offset;
      const account = accounts[index % accounts.length]!;
      const id = derivedId(accounts[0]!.id, `unrelated-order:${index}`, account.route);
      return {
        id,
        route: account.route,
        buyer: account.id,
        session: `cs_test_fixture${id.replaceAll('-', '')}`,
        transaction: derivedId(id, 'settlement', account.route),
        event: derivedId(id, 'event', account.route),
      };
    });
    // Same-buyer-partition orders exercise account filtering. Completed history grows only in
    // dedicated seed partitions: touching the buyer's checkpoint could skip measured events.
    // Failed unpaid orders have neither entitlements nor balance transactions.
    const result = await pool.query<{ count: number }>(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
           id uuid, route int, buyer uuid, session text, transaction uuid, event uuid)
       ), inserted AS (
         INSERT INTO commerce.purchase_order
           (route, order_id, buyer_account_id, offer_id, offer_revision, target_subject_id,
            creator_account_id, title, currency, unit_amount_minor, tax_code, royalty_basis_points,
            settlement, checkout_session_id, checkout_url, checkout_expires_at, observed_at,
            created_at, updated_at, revision, transaction_id)
         SELECT i.route, i.id, i.buyer, o.offer_id, o.revision, o.target_subject_id,
           o.creator_account_id, o.title, o.currency, o.unit_amount_minor, o.tax_code, o.royalty_basis_points,
           'failed', i.session, 'https://checkout.stripe.com/c/pay/' || i.session, $5::timestamptz,
           $6::timestamptz, $4::timestamptz, $6::timestamptz, 3, i.transaction
         FROM input i CROSS JOIN commerce.offer o WHERE o.route = $3 AND o.offer_id = $2
         RETURNING *
       ), projected AS (
         SELECT o.*, i.event
         FROM inserted o JOIN input i ON i.id = o.order_id
       ), counts AS (
         SELECT route >> 4 AS partition_no, count(*) AS total FROM projected
         WHERE route <> $7 GROUP BY route >> 4
       ), heads AS (
         UPDATE core.partition p SET position = p.position + c.total FROM counts c
         WHERE p.partition_no = c.partition_no
         RETURNING p.partition_no, p.epoch, p.position - c.total AS start_position, p.position
       ), history AS (
         SELECT o.*, h.partition_no, h.epoch,
           h.start_position + row_number() OVER (PARTITION BY h.partition_no ORDER BY o.order_id) AS position
         FROM projected o JOIN heads h ON h.partition_no = o.route >> 4
       ), events AS (
         INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data, recorded_at)
         SELECT partition_no, position, 0, 1, epoch, event, 'com.rezics.commerce.order.updated.v1',
           order_id::text, jsonb_build_object('orderId', order_id, 'revision', revision), observed_at FROM history
       ), receipts AS (
         INSERT INTO core.receipt (partition_no, principal_kind, principal_id, command_kind,
           idempotency_key, request_digest, epoch, position, transaction_id, response, created_at)
         -- Grow the shared index without asserting a checkout command or completion.
         SELECT partition_no, 'account', buyer_account_id, 'commerce.paymentPathGrowth',
           'seed:' || order_id, decode(repeat('00', 32), 'hex'), epoch, position, transaction_id,
           '{}'::jsonb, observed_at
         FROM history
       ), checkpoints AS (
         INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position)
         SELECT partition_no, consumer, epoch, position FROM heads CROSS JOIN (VALUES ('effects'), ('semantic_links')) c(consumer)
         ON CONFLICT (partition_no, consumer) DO UPDATE SET epoch = EXCLUDED.epoch, position = EXCLUDED.position, updated_at = now()
       ) SELECT count(*)::int AS count FROM inserted`,
      [
        JSON.stringify(rows),
        offerId,
        routeOf(offerId),
        new Date(Date.parse(instant) - 7_200_000).toISOString(),
        new Date(Date.parse(instant) - 3_600_000).toISOString(),
        instant,
        accounts[0]!.route,
      ],
    );
    if (result.rows[0]?.count !== rows.length) throw new Error('Unrelated orders require the real fixture offer');
    // Grow the actual webhook handoff relation as well. A repair for an absent
    // order takes the production no-anchor path on final drain, without Stripe I/O.
    for (let offset = 0; offset < rows.length; offset += 64) {
      await Promise.all(
        rows
          .slice(offset, offset + 64)
          .map(({ id, route }) => work.enqueueKnownOrderRepair(derivedId(id, 'missing-order', route), 'unrelated')),
      );
    }
  }
}
