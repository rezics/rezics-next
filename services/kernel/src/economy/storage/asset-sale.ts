import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { lockNativeEconomyAdmission } from '../../access/gates/economy-admission.ts';
import { routeOf, uuidBytes } from '../../route/contract.ts';
import { isEconomyBookId, type EconomyFailure, type WalletTransferReceipt } from '../contract.ts';
import { createEconomyLedger } from '../ledger.ts';

type Query = Pick<PoolClient, 'query'>;
export type AssetSaleLedgerConfig = Readonly<{
  mode: 'test';
  node: string;
  bookId: string;
  assetId: string;
  escrowAccountId: string;
  feeAccountId: string;
}>;

export type AssetSaleOrder = Readonly<{
  orderId: string;
  buyerId: string;
  grossUnits: string;
  refundedUnits: string;
  feeBps: number;
  creators: readonly Readonly<{ accountId: string; shareBps: number }>[];
}>;

export class AssetSaleLedgerError extends Error {
  constructor(readonly kind: 'denied' | EconomyFailure) {
    super(kind);
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const serviceId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const basis = 10_000n;

function units(value: string) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(value) || BigInt(value) > 9_223_372_036_854_775_807n)
    throw new AssetSaleLedgerError('invalid_amount');
  return BigInt(value);
}

function remaining(order: AssetSaleOrder) {
  const { orderId, buyerId, grossUnits, refundedUnits, feeBps, creators } = order;
  if (
    !uuid.test(orderId) ||
    routeOf(buyerId) === null ||
    !Number.isInteger(feeBps) ||
    feeBps < 0 ||
    feeBps > 10_000 ||
    creators.length < 1 ||
    creators.length > 8 ||
    creators.some(
      ({ accountId, shareBps }) =>
        routeOf(accountId) === null || !Number.isInteger(shareBps) || shareBps < 1 || shareBps > 10_000,
    ) ||
    new Set([buyerId, ...creators.map(({ accountId }) => accountId)]).size !== creators.length + 1 ||
    creators.reduce((sum, creator) => sum + creator.shareBps, 0) !== 10_000
  )
    throw new AssetSaleLedgerError('invalid_operation');
  const gross = units(grossUnits);
  const refunded = units(refundedUnits);
  if (gross === 0n || refunded > gross) throw new AssetSaleLedgerError('invalid_amount');
  return gross - refunded;
}

/** Preserve offer order in the receipt. Largest fractional shares receive the remaining units first. */
export function calculateAssetSettlement(order: AssetSaleOrder) {
  const net = remaining(order);
  const fee = (net * BigInt(order.feeBps)) / basis;
  const proceeds = net - fee;
  const shares = order.creators.map(({ accountId, shareBps }) => {
    const numerator = proceeds * BigInt(shareBps);
    return { accountId, amount: numerator / basis, remainder: numerator % basis };
  });
  const extra = proceeds - shares.reduce((sum, share) => sum + share.amount, 0n);
  const ranked = [...shares].sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    return a.accountId < b.accountId ? -1 : 1;
  });
  for (const share of ranked.slice(0, Number(extra))) share.amount += 1n;
  return {
    feeUnits: fee.toString(),
    creators: shares.map(({ accountId, amount }) => ({ accountId, units: amount.toString() })),
  };
}

// UUIDv5 isolates each order in a ledger wallet outside the routed v7/v8 account space.
function escrowId(namespace: string, orderId: string) {
  const bytes = createHash('sha1').update(uuidBytes(namespace)).update(`asset-sale/${orderId}`).digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The order owner locks and validates the immutable order, and rolls back the transaction on any exception. */
export function createAssetSaleLedger(config: AssetSaleLedgerConfig) {
  const { mode, node, bookId, assetId, escrowAccountId, feeAccountId } = config;
  if (
    (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') ||
    mode !== 'test' ||
    !bookId.startsWith('test:') ||
    !isEconomyBookId(bookId) ||
    !isEconomyBookId(assetId) ||
    node.trim() === '' ||
    node.length > 255 ||
    !serviceId.test(escrowAccountId) ||
    !serviceId.test(feeAccountId) ||
    escrowAccountId === feeAccountId
  )
    throw new TypeError('Invalid Economy asset sale test bindings');

  async function admit(tx: Query, accountIds: string[]) {
    for (const accountId of accountIds) {
      const result = await lockNativeEconomyAdmission(tx, { node, accountId });
      if (result !== 'allowed') throw new AssetSaleLedgerError(result === 'unavailable' ? 'unavailable' : 'denied');
    }
  }

  function transferAt(tx: Query, orderId: string) {
    const ledger = createEconomyLedger({ transaction: (run) => run(tx), read: (run) => run(tx) }, bookId);
    return async (accountId: string, recipientId: string, amount: string, effect: string) => {
      const operationId = `asset-sale/${orderId}/${effect}`;
      const result = await ledger.transfer({ accountId, recipientId, assetId, amount, operationId });
      if (result.kind !== 'ok') throw new AssetSaleLedgerError(result.kind);
      return result.value;
    };
  }

  return {
    async charge(tx: Query, order: AssetSaleOrder) {
      remaining(order);
      if (order.refundedUnits !== '0') throw new AssetSaleLedgerError('invalid_operation');
      await admit(tx, [order.buyerId, ...order.creators.map(({ accountId }) => accountId)].sort());
      const escrow = escrowId(escrowAccountId, order.orderId);
      return transferAt(tx, order.orderId)(order.buyerId, escrow, order.grossUnits, 'charge');
    },

    async refund(tx: Query, order: AssetSaleOrder, refund: Readonly<{ refundId: string; units: string }>) {
      if (!uuid.test(refund.refundId)) throw new AssetSaleLedgerError('invalid_operation');
      const amount = units(refund.units);
      if (amount === 0n || amount > remaining(order)) throw new AssetSaleLedgerError('invalid_amount');
      await admit(tx, [order.buyerId]);
      const escrow = escrowId(escrowAccountId, order.orderId);
      return transferAt(tx, order.orderId)(escrow, order.buyerId, refund.units, `refund/${refund.refundId}`);
    },

    async settle(tx: Query, order: AssetSaleOrder) {
      const { feeUnits, creators } = calculateAssetSettlement(order);
      if (order.refundedUnits === order.grossUnits) throw new AssetSaleLedgerError('invalid_operation');
      const recipients = [...creators].sort((a, b) => (a.accountId < b.accountId ? -1 : 1));
      await admit(tx, recipients.map(({ accountId }) => accountId));
      const escrow = escrowId(escrowAccountId, order.orderId);
      const transfer = transferAt(tx, order.orderId);
      const receipts = new Map<string, WalletTransferReceipt>();
      for (const { accountId, units: amount } of recipients) {
        if (amount !== '0') receipts.set(accountId, await transfer(escrow, accountId, amount, `creator/${accountId}`));
      }
      const feeReceipt = feeUnits === '0' ? null : await transfer(escrow, feeAccountId, feeUnits, 'fee');
      return {
        feeUnits,
        feeReceipt,
        creators: creators.map((share) => ({ ...share, receipt: receipts.get(share.accountId) ?? null })),
      };
    },
  };
}
