import type { ShopPage, ShopQuote, ShopChunk } from '@rezics/client';
import * as v from 'valibot';
import { retainedCommand } from './commands';

export type { ShopPage, ShopQuote };
export type ShopOrder = ShopPage['orders'][number];
export type ShopFile = ShopOrder['offer']['files'][number];
export type ShopAdmission = Record<'browse' | 'sales' | 'buy' | 'decide' | 'listing' | 'credit' | 'file', boolean>;

const id = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9._-]{0,63}$/));
const ids = v.pipe(
  v.array(id),
  v.minLength(1),
  v.maxLength(8),
  v.check((items) => new Set(items).size === items.length),
);
const orderId = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const revision = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2147483647));
const key = v.pipe(v.string(), v.uuid());
const price = v.pipe(v.string(), v.regex(/^[1-9][0-9]{0,14}$/));
const maxBytes = 32 * 1024 ** 2;
const command = v.variant('kind', [
  v.strictObject({ kind: v.literal('checkout'), key, ids, quote: hash, acceptTerms: v.literal(true) }),
  v.strictObject({ kind: v.literal('listing'), key, id, stamp: hash, price, active: v.boolean() }),
  v.strictObject({ kind: v.literal('credit'), key, orderId, revision, units: price }),
  v.strictObject({ kind: v.literal('refund'), key, orderId, revision }),
  v.strictObject({ kind: v.literal('settle'), key, orderId, revision }),
]);

export const shopRequest = v.union([
  command,
  v.strictObject({ kind: v.literal('page'), seller: v.boolean(), before: v.optional(orderId) }),
  v.strictObject({ kind: v.literal('quote'), ids }),
  v.strictObject({
    kind: v.literal('file'),
    orderId,
    sha256: hash,
    offset: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(maxBytes - 1)),
  }),
]);
export type ShopCommand = v.InferOutput<typeof command>;
export type ShopRequest = v.InferOutput<typeof shopRequest>;
export type ShopResult =
  | { kind: 'page'; page: ShopPage }
  | { kind: 'quote'; quote: ShopQuote }
  | { kind: 'file'; chunk: ShopChunk }
  | { kind: 'accepted'; orders: string[] }
  | { kind: 'denied' | 'unavailable' | 'conflict' | 'uncertain' | 'rejected' };

export function pendingShopCommand(subject: string, storage?: Storage) {
  return retainedCommand<ShopCommand>(
    subject,
    'asset-shop',
    (value) => {
      const parsed = v.safeParse(command, value);
      return parsed.success ? parsed.output : null;
    },
    storage,
  );
}
