import type { Pool, PoolClient } from 'pg';
import { lockNativeEconomyAdmission } from '../access/gates/economy-admission.ts';
import { GLOBAL_CONTEXT } from '../access/gates/catalogue.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { AssetSaleLedgerError, type AssetSaleLedger, type AssetSaleOrder } from '../economy/asset-sale-contract.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import orderHelp from './asset-order-help.sql';
import orderReceipt from './asset-order-receipt.sql';
import { ProblemError } from '../http/problem-error.ts';
import { newId, routeOf } from '../route/route.ts';
import type {
  Approval,
  AssetLicenseReader,
  AssetShopPort,
  ShopPage,
  DeliverySource,
  ShopReceipt,
  ShopRequest,
  ShopCommand,
  ShopOffer,
} from './asset-shop-contract.ts';
import { benefitKey, fingerprint, listedItems, priceCart, type Listing } from './asset-shop-model.ts';
import type { Stock } from './asset-shop-stock.ts';
import { shopChunkBytes } from './asset-shop-contract.ts';
import { listSubmissions, updateSubmission } from './asset-submissions.ts';
import { validWindow, type AppliedPromotion, type Promotion } from '../economy/promotion-contract.ts';
import type { PriceContext } from '../economy/promotions.ts';
import { assetSubscriptions } from './asset-subscriptions.ts';

type Capture = {
  offer: Omit<ShopOffer, 'active' | 'owned' | 'stamp' | 'sale'>;
  promotion: AppliedPromotion | null;
  assetId: string;
  binding: string;
  key: string;
  stamp: string;
  quote: string;
  feeBps: number;
  creators: Approval['creators'];
};
type Ledger = AssetSaleLedger<PoolClient>;
type PromotionReservation = Pick<PriceContext, 'counts' | 'now'> & {
  consume(campaignId: string, checkoutId: string, discount: string): Promise<void>;
};
type PromotionContext = (
  tx: PoolClient,
  bookId: string,
  buyerId: string,
  rules: readonly Promotion[],
  reserve: boolean,
) => Promise<PromotionReservation>;
type Order = {
  order_id: string;
  buyer_id: string;
  seller_id: string;
  offer_id: string;
  gross: string;
  refunded: string;
  revision: number;
  capture: Capture;
  support: ShopPage['orders'][number]['support'] | null;
  created_at: Date;
  charge_tx: string;
  adjustments: { units: string; transactionId: string }[];
  settlement: Awaited<ReturnType<Ledger['settle']>> | null;
};
const conflict = (detail: string): never => {
  throw new ProblemError('conflict', { detail });
};
const absent = (): never => {
  throw new ProblemError('not_found');
};
function economicOrder(row: Order): AssetSaleOrder {
  return {
    orderId: row.order_id,
    buyerId: row.buyer_id,
    grossUnits: row.gross,
    refundedUnits: row.refunded,
    feeBps: row.capture.feeBps,
    creators: row.capture.creators,
  };
}

export async function lockShopAccount(
  tx: PoolClient,
  node: string,
  accountId: string,
  seller: boolean,
  otherHost?: string,
) {
  const access = await lockNativeEconomyAdmission(tx, {
    accountId,
    node,
    ...(otherHost ? { recipientId: otherHost } : {}),
  });
  if (access === 'unavailable') throw new ProblemError('dependency_unavailable');
  if (access === 'recipient_denied') throw new ProblemError('not_found');
  if (access !== 'allowed') throw new ProblemError('platform_closed');
  await gate(tx, accountId, seller);
  if (otherHost) await gate(tx, otherHost, true);
}

async function gate(tx: PoolClient, account: string, seller: boolean) {
  const result = await tx.query(
    `WITH locked AS MATERIALIZED (
    SELECT valid FROM access.resource_grant WHERE route=0 AND resource_id=$1
    AND subject_kind='identity' AND subject_id=$2 AND subject_role='' AND action=$3
    AND valid @> statement_timestamp() FOR SHARE
  ) SELECT 1 FROM locked WHERE valid @> clock_timestamp()`,
    [GLOBAL_CONTEXT.id, account, seller ? 'gate:selling' : 'gate:purchases'],
  );
  if (!result.rowCount) throw new ProblemError('platform_closed');
}

function capture(
  offer: ShopOffer,
  creators: Approval['creators'],
  quote: string,
  assetId: string,
  feeBps: number,
  binding: string,
  promotion: AppliedPromotion | null,
): Capture {
  const { active, owned, stamp, sale, ...promise } = offer;
  return { offer: promise, stamp, quote, assetId, feeBps, binding, creators, key: benefitKey(offer), promotion };
}

export function createAssetShopApplication(
  pool: Pool,
  ledger: Ledger,
  stock: Stock,
  promotionContext: PromotionContext,
): AssetShopPort & AssetLicenseReader<PoolClient> {
  const { bookId, assetId, node, escrowAccountId, feeAccountId, calculateAssetSettlement } = ledger;
  const { inventory, files } = stock;
  const { feeBps, promotions = [] } = inventory;
  if (
    inventory.assetId !== assetId ||
    inventory.feeAccountId !== feeAccountId ||
    inventory.escrowAccountId !== escrowAccountId
  )
    throw new Error('Mismatched asset book.');
  const binding = fingerprint({ bookId, assetId, feeAccountId, escrowAccountId });
  const approved = new Map(inventory.offers.map((row) => [row.id, benefitKey(row)]));
  const subscriptions = assetSubscriptions(ledger, inventory, binding, (tx, buyer) => gate(tx, buyer, true));

  async function transact<T>(
    request: ShopRequest,
    seller: boolean,
    write: boolean,
    work: (tx: PoolClient) => Promise<T>,
  ) {
    if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test')
      throw new ProblemError('platform_closed');
    const { accountId, deadline } = request;
    try {
      return await withBoundedCommandConnection(pool, deadline, async (tx) => {
        await tx.query('BEGIN');
        try {
          // Small, explicitly provisioned books serialize writes before reading any price or order.
          // The lock also covers first publication, multiple sellers, empty carts and command replay.
          if (write)
            await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['test-asset-shop/' + bookId]);
          await lockShopAccount(tx, node, accountId, seller);
          const value = await work(tx);
          await tx.query('COMMIT');
          return value;
        } catch (error) {
          await tx.query('ROLLBACK').catch(() => {});
          throw error;
        }
      });
    } catch (error) {
      if (!(error instanceof AssetSaleLedgerError)) throw error;
      if (error.kind === 'denied') throw new ProblemError('forbidden');
      if (error.kind === 'unavailable') throw new ProblemError('dependency_unavailable');
      throw new ProblemError('conflict', {
        detail: error.kind === 'insufficient_funds' ? 'Insufficient test units.' : 'Settlement unavailable.',
      });
    }
  }

  async function items(tx: PoolClient, buyer?: string, sources?: Map<string, DeliverySource>) {
    const rows = await tx.query<Listing>(
      'SELECT offer_id,definition,revision,active,price::text,sale FROM commerce.test_asset_listing WHERE book_id=$1 AND offer_id=ANY($2::text[])',
      [bookId, [...approved.keys()]],
    );
    const owned = new Map<string, string>();
    if (buyer) {
      const orders = await tx.query<Order>(
        `SELECT * FROM commerce.test_asset_order
        WHERE book_id=$1 AND buyer_id=$2 AND offer_id=ANY($3::text[]) AND refunded<gross`,
        [bookId, buyer, [...approved.keys()]],
      );
      for (const row of orders.rows) {
        const valid = mayDownload(row);
        owned.set(row.offer_id, valid ? row.capture.key : 'unavailable');
        if (valid)
          sources?.set(row.offer_id, {
            kind: 'order',
            orderId: row.order_id,
            status: row.settlement ? 'settled' : 'held',
            transactionId: row.charge_tx,
          });
      }
      await subscriptions.holdings(tx, buyer, owned, sources);
    }
    return listedItems(inventory, rows.rows, owned);
  }
  function orderWindow(tx: PoolClient, account: string, seller: boolean, before?: string) {
    return tx.query<Order>(
      `SELECT * FROM commerce.test_asset_order
      WHERE book_id=$1 AND ${seller ? 'seller_id' : 'buyer_id'}=$2 AND ($3::uuid IS NULL OR order_id<$3)
      ORDER BY order_id DESC LIMIT 13`,
      [bookId, account, before ?? null],
    );
  }
  async function settledOrder(tx: PoolClient, buyerId: string, orderId: string) {
    return (
      await tx.query<Order>(
        `SELECT * FROM commerce.test_asset_order
        WHERE book_id=$1 AND buyer_id=$2 AND order_id=$3 AND settlement IS NOT NULL AND refunded<gross FOR SHARE`,
        [bookId, buyerId, orderId],
      )
    ).rows[0];
  }
  const mayDownload = (row: Order) =>
    row.refunded !== row.gross &&
    row.capture.binding === binding &&
    row.capture.key === approved.get(row.offer_id) &&
    row.capture.key === benefitKey(row.capture.offer);
  function view(row: Order, seller: boolean): ShopPage['orders'][number] {
    const projection = calculateAssetSettlement(economicOrder(row));
    const proceeds = BigInt(row.gross) - BigInt(row.refunded) - BigInt(projection.feeUnits);
    const payout = row.settlement?.creators.find((c) => c.accountId === row.seller_id)?.receipt;
    return {
      orderId: row.order_id,
      revision: row.revision,
      createdAt: row.created_at.toISOString(),
      offer: row.capture.offer,
      paid: row.gross,
      discount: String(BigInt(row.capture.offer.price) - BigInt(row.gross)),
      promotion: row.capture.promotion?.label ?? null,
      status: row.settlement ? 'settled' : row.gross === row.refunded ? 'refunded' : 'held',
      fee: projection.feeUnits,
      proceeds: proceeds.toString(),
      refunded: row.refunded,
      ownShare: seller ? projection.creators.find((c) => c.accountId === row.seller_id)!.units : null,
      transactions: seller
        ? payout
          ? [payout.transactionId]
          : []
        : [row.charge_tx, ...row.adjustments.map((a) => a.transactionId)],
      downloadable: !seller && mayDownload(row),
      ...(!seller && row.support ? { support: row.support } : {}),
    };
  }

  async function price(tx: PoolClient, account: string, ids: string[], code: string | undefined, reserve: boolean) {
    const offers = await items(tx, account);
    const rules = [...promotions, ...(await subscriptions.promotions(tx, account))];
    const context = await promotionContext(tx, bookId, account, rules, reserve);
    const cart = priceCart(offers, ids, account, assetId, bookId, rules, {
      assetId,
      now: context.now,
      counts: context.counts,
      code,
    });
    return { offers, cart, context };
  }
  async function apply(tx: PoolClient, account: string, input: ShopCommand): Promise<ShopReceipt> {
    if (
      'kind' in input &&
      (input.kind === 'subscribe' || input.kind === 'cancel' || input.kind === 'renew' || input.kind === 'claim')
    )
      return subscriptions.apply(tx, account, await items(tx, account), input);
    if ('stamp' in input) {
      const item = (await items(tx)).get(input.id);
      if (!item || item.creators[0]!.accountId !== account) return absent();
      if (item.offer.stamp !== input.stamp) return conflict('Offer changed.');
      const sale = input.sale === undefined ? item.offer.sale : input.sale;
      if (sale && !validWindow(sale)) throw new ProblemError('invalid_request');
      await tx.query(
        `INSERT INTO commerce.test_asset_listing (book_id,offer_id,definition,price,active,revision,sale)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (book_id,offer_id) DO UPDATE SET definition=EXCLUDED.definition,
        price=EXCLUDED.price, active=EXCLUDED.active, revision=EXCLUDED.revision,sale=EXCLUDED.sale`,
        [
          bookId,
          input.id,
          item.definition,
          input.price,
          input.active,
          item.revision + 1,
          sale ? JSON.stringify(sale) : null,
        ],
      );
      return { operation: 'listing', orders: [] };
    }
    if ('quote' in input) {
      const { offers, cart, context } = await price(tx, account, input.ids, input.code, true);
      if (input.acceptTerms !== true || cart.quote !== input.quote || cart.total === '0')
        return conflict('Review the current quote.');
      const orders: string[] = [];
      for (const line of cart.lines) {
        if (line.owned) continue;
        const { offer, creators } = offers.get(line.id)!;
        const seller = creators[0]!.accountId;
        await gate(tx, seller, true);
        const orderId = newId(routeOf(account)!);
        const terms = capture(
          offer,
          creators,
          cart.quote,
          assetId,
          feeBps,
          binding,
          line.discount === '0' ? null : cart.promotion,
        );
        const charge = await ledger.charge(tx, {
          orderId,
          buyerId: account,
          grossUnits: line.units,
          refundedUnits: '0',
          feeBps,
          creators,
        });
        await tx.query(
          `INSERT INTO commerce.test_asset_order
        (book_id,order_id,buyer_id,seller_id,offer_id,capture,gross,charge_tx) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [bookId, orderId, account, seller, offer.id, JSON.stringify(terms), line.units, charge.transactionId],
        );
        orders.push(orderId);
      }
      if (cart.promotion && cart.promotion.id !== 'sale:scheduled')
        await context.consume(cart.promotion.id, orders[0]!, cart.discount);
      return { operation: 'checkout', orders };
    }
    const seller = input.kind === 'credit';
    const row = (
      await tx.query<Order>(
        `SELECT * FROM commerce.test_asset_order WHERE book_id=$1 AND order_id=$2
      AND ${seller ? 'seller_id' : 'buyer_id'}=$3 FOR UPDATE`,
        [bookId, input.orderId, account],
      )
    ).rows[0];
    if (!row) return absent();
    if (row.capture.binding !== binding || row.revision !== input.revision)
      return conflict('Review the current order.');
    if (input.kind === 'support') {
      const result = await tx.query(
        orderHelp.sql,
        nativeQueryValues(orderHelp, {
          book: bookId,
          buyer: account,
          order_id: row.order_id,
          revision: row.revision,
          issue: input.issue,
          diagnostic: input.diagnostic,
          deliverable: mayDownload(row),
        }),
      );
      if (!result.rowCount) return conflict('This order is already awaiting review.');
      return { operation: 'support', orders: [row.order_id] };
    }
    if (row.settlement || row.refunded === row.gross) return conflict('The order changed or is already closed.');
    const order = economicOrder(row);
    if (input.kind === 'settle') {
      if (!mayDownload(row)) return conflict('Delivery unavailable.');
      const receipt = await ledger.settle(tx, order);
      await tx.query(
        `UPDATE commerce.test_asset_order SET settlement=$3,revision=revision+1
        WHERE book_id=$1 AND order_id=$2`,
        [bookId, row.order_id, JSON.stringify(receipt)],
      );
      return { operation: 'settle', orders: [row.order_id] };
    }
    if (row.adjustments.length >= 16 && input.kind === 'credit')
      return conflict('Only the remaining balance can be refunded by the buyer.');
    const units = input.kind === 'credit' ? input.units : String(BigInt(row.gross) - BigInt(row.refunded));
    const { transactionId } = await ledger.refund(tx, order, { refundId: crypto.randomUUID(), units });
    await tx.query(
      `UPDATE commerce.test_asset_order SET refunded=refunded+$3::bigint,revision=revision+1,
      adjustments=adjustments||$4::jsonb WHERE book_id=$1 AND order_id=$2`,
      [bookId, row.order_id, units, JSON.stringify([{ units, transactionId }])],
    );
    return { operation: 'refund', orders: [row.order_id] };
  }

  async function deliver(offer: ShopPage['orders'][number]['offer'], input: { sha256: string; offset: number }) {
    if (input.offset < 0 || input.offset % shopChunkBytes !== 0) return absent();
    const file = offer.files.find((item) => item.sha256 === input.sha256);
    const body = files.get(input.sha256);
    if (!file || !body || body.size !== file.size || input.offset >= file.size) return absent();
    const data = (
      await body.read(input.offset).catch(() => {
        throw new ProblemError('dependency_unavailable');
      })
    ).toString('base64');
    return { sha256: file.sha256, size: file.size, offset: input.offset, data };
  }
  return {
    subscriptions(request, before) {
      return transact(request, false, false, async (tx) =>
        subscriptions.list(tx, request.accountId, await items(tx, request.accountId), before),
      );
    },
    benefit(request, input) {
      return transact(request, false, false, async (tx) =>
        deliver(await subscriptions.file(tx, request.accountId, input), input),
      );
    },
    async licenseChoices(tx, buyerId, selection) {
      // Continue from the scanned page even when none of its orders still authorizes delivery.
      const exact = selection.orderId ? await settledOrder(tx, buyerId, selection.orderId) : undefined;
      const rows = selection.orderId
        ? exact
          ? [exact]
          : []
        : (await orderWindow(tx, buyerId, false, selection.before)).rows;
      if (rows.some((row) => row.capture.assetId !== assetId)) throw new ProblemError('dependency_unavailable');
      return {
        orders: rows
          .slice(0, 12)
          .filter((row) => row.settlement && BigInt(row.refunded) < BigInt(row.gross) && mayDownload(row))
          .map((row) => {
            const { title, kind, version, license } = row.capture.offer;
            return {
              orderId: row.order_id,
              title,
              kind,
              version,
              seats: license.seats,
              createdAt: row.created_at.toISOString(),
            };
          }),
        next: rows.length > 12 ? rows[11]!.order_id : null,
      };
    },
    async settledLicense(tx, buyerId, orderId) {
      const row = await settledOrder(tx, buyerId, orderId);
      return row && mayDownload(row) ? row.capture.offer : null;
    },
    page(request, seller, before, orderId) {
      const account = request.accountId;
      return transact(request, seller, false, async (tx) => {
        if (orderId && (seller || before)) throw new ProblemError('invalid_request');
        const rows = orderId
          ? await tx.query<Order>(
              orderReceipt.sql,
              nativeQueryValues(orderReceipt, { book: bookId, buyer: account, order_id: orderId }),
            )
          : await orderWindow(tx, account, seller, before);
        // Receipt pagination never determines which exact rights can still deliver a file.
        const sources = new Map<string, DeliverySource>();
        const catalogue = await items(tx, seller ? undefined : account, seller ? undefined : sources);
        const offers: ShopPage['offers'] = [];
        for (const { offer, creators } of catalogue.values()) {
          if (seller) {
            if (creators[0]!.accountId === account) offers.push(offer);
            continue;
          }
          const delivery = sources.get(offer.id);
          if (delivery) offers.push({ ...offer, delivery });
          else if (offer.active || offer.owned) offers.push(offer);
        }
        if (rows.rows.some((row) => row.capture.assetId !== assetId)) throw new ProblemError('dependency_unavailable');
        return {
          offers,
          orders: rows.rows.slice(0, 12).map((row) => view(row, seller)),
          assetId,
          feeBps,
          next: rows.rows.length > 12 ? rows.rows[11]!.order_id : null,
        };
      });
    },
    quote(request, ids, code) {
      return transact(request, false, false, async (tx) => (await price(tx, request.accountId, ids, code, false)).cart);
    },
    submissions(request, before) {
      return transact(request, true, false, (tx) => listSubmissions(tx, bookId, inventory, request.accountId, before));
    },
    publish(request, input) {
      return transact(request, true, true, (tx) => updateSubmission(tx, bookId, inventory, request.accountId, input));
    },
    commit(request, key, input) {
      const seller = 'stamp' in input || ('kind' in input && input.kind === 'credit');
      const account = request.accountId;
      return transact(request, seller, true, async (tx) => {
        const intent = fingerprint(input);
        const id = fingerprint(key);
        const old = (
          await tx.query<{ receipt: ShopReceipt; fingerprint: string }>(
            'SELECT fingerprint,receipt FROM commerce.test_asset_command WHERE book_id=$1 AND actor_id=$2 AND command_key=$3',
            [bookId, account, id],
          )
        ).rows[0];
        if (old) {
          if (old.fingerprint !== intent) throw new ProblemError('idempotency_conflict');
          return old.receipt;
        }
        const receipt = await apply(tx, account, input);
        await tx.query(
          'INSERT INTO commerce.test_asset_command (book_id,actor_id,command_key,fingerprint,receipt) VALUES ($1,$2,$3,$4,$5)',
          [bookId, account, id, intent, JSON.stringify(receipt)],
        );
        return receipt;
      });
    },
    file(request, input) {
      return transact(request, false, false, async (tx) => {
        const row = (
          await tx.query<Order>(
            `SELECT * FROM commerce.test_asset_order
        WHERE book_id=$1 AND buyer_id=$2 AND order_id=$3 AND refunded<gross FOR SHARE`,
            [bookId, request.accountId, input.orderId],
          )
        ).rows[0];
        if (!row || !mayDownload(row)) return absent();
        return deliver(row.capture.offer, input);
      });
    },
  };
}
