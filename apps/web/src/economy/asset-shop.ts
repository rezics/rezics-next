import {
  SHOP_FILE_BYTES,
  type KernelClient,
  type ShopPage as NativeShopPage,
  type ShopQuote,
  type ShopChunk,
  type ShopSubmission,
  type ShopSubmissionPage,
} from '@rezics/client';
import * as v from 'valibot';
import { isShopSubject } from './address';
import { retainedCommand } from './commands';

export type { ShopQuote };
export type ShopPage = NativeShopPage & { scale: number };
export type ShopOrder = ShopPage['orders'][number];
export type ShopFile = ShopOrder['offer']['files'][number];
export type MembershipPage = NonNullable<
  Awaited<ReturnType<KernelClient['assetShop']['subscriptions']['get']>>['data']
> & { scale: number };
export type ShopAdmission = Record<
  | 'browse'
  | 'sales'
  | 'buy'
  | 'decide'
  | 'listing'
  | 'credit'
  | 'file'
  | 'submissions'
  | 'publish'
  | 'subscriptions'
  | 'subscribe'
  | 'benefit',
  boolean
>;

const id = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9._-]{0,63}$/));
const ids = v.pipe(
  v.array(id),
  v.minLength(1),
  v.maxLength(8),
  v.check((items) => new Set(items).size === items.length),
);
const orderId = v.pipe(
  v.string(),
  v.check((value) => isShopSubject(value)),
);
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const revision = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2147483647));
const key = v.pipe(v.string(), v.uuid());
const price = v.pipe(v.string(), v.regex(/^[1-9][0-9]{0,14}$/));
const submissionId = v.pipe(
  v.string(),
  v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
);
const label = v.pipe(v.string(), v.minLength(1), v.maxLength(144), v.regex(/^[^\x00-\x1f\x7f]+$/));
const positive = (max: number) => v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(max));
export const shopProposal = v.pipe(
  v.strictObject({
    id,
    title: label,
    productId: orderId,
    targetId: orderId,
    version: label,
    kind: v.picklist(['asset', 'file', 'package', 'bundle']),
    price,
    active: v.literal(false),
    requires: v.pipe(v.array(id), v.maxLength(8)),
    creators: v.pipe(
      v.array(v.strictObject({ accountId: orderId, shareBps: positive(10000) })),
      v.minLength(1),
      v.maxLength(8),
    ),
    license: v.strictObject({
      name: label,
      terms: v.pipe(
        v.string(),
        v.maxLength(2048),
        v.check((s) => !!s.trim()),
      ),
      commercial: v.boolean(),
      modify: v.boolean(),
      redistribute: v.boolean(),
      training: v.boolean(),
      attribution: v.boolean(),
      seats: positive(10000),
    }),
    files: v.pipe(
      v.array(
        v.strictObject({
          name: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,126}[a-zA-Z0-9]$/)),
          size: positive(SHOP_FILE_BYTES),
          sha256: hash,
        }),
      ),
      v.minLength(1),
      v.maxLength(8),
    ),
  }),
  v.check(
    (p) =>
      p.creators.reduce((n, c) => n + c.shareBps, 0) === 10000 &&
      new Set(p.creators.map((c) => c.accountId)).size === p.creators.length &&
      new Set(p.files.map((f) => f.sha256)).size === p.files.length &&
      new Set(p.files.map((f) => f.name.toLowerCase())).size === p.files.length &&
      p.files.reduce((n, f) => n + f.size, 0) <= 4 * 1024 ** 3 &&
      new Set([p.id, ...p.requires]).size === p.requires.length + 1,
  ),
);
const publication = v.variant('kind', [
  v.strictObject({
    kind: v.literal('submit'),
    replaces: v.optional(submissionId),
    submissionId,
    proposal: shopProposal,
    expectedAssetId: v.pipe(v.string(), v.regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/)),
    expectedFeeBps: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(10000)),
  }),
  v.strictObject({ kind: v.literal('consent'), submissionId, stamp: hash }),
  v.strictObject({ kind: v.literal('withdraw'), submissionId, stamp: hash }),
  v.strictObject({
    kind: v.literal('upload'),
    submissionId,
    stamp: hash,
    sha256: hash,
    offset: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(SHOP_FILE_BYTES - 1)),
    data: v.pipe(v.string(), v.minLength(4), v.maxLength(350000)),
  }),
]);
export type ShopPublication = v.InferOutput<typeof publication>;
export const shopWebFileLimit = 32 * 1024 ** 2;
export const shopCode = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
const code = v.optional(v.pipe(v.string(), v.regex(shopCode)));
const utcTime = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
  v.check((value) => Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value),
);
const schedule = v.pipe(
  v.strictObject({
    bps: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(9999)),
    startsAt: utcTime,
    endsAt: utcTime,
  }),
  v.check(({ startsAt, endsAt }) => startsAt < endsAt),
);
export type ShopSale = v.InferOutput<typeof schedule>;

export type ShopFilter = {
  query: string;
  kind: ShopPage['offers'][number]['kind'] | '';
  commercial: boolean;
  owned: boolean;
};

export function filterShopOffers(offers: ShopPage['offers'], filter: ShopFilter) {
  const text = filter.query.trim().toLowerCase();
  return offers.filter(
    (offer) =>
      (!filter.kind || filter.kind === offer.kind) &&
      (!filter.commercial || offer.license.commercial) &&
      (!filter.owned || offer.owned) &&
      (isShopSubject(text)
        ? text === offer.targetId || text === offer.productId
        : [
            offer.id,
            offer.productId,
            offer.targetId,
            offer.title,
            offer.version,
            offer.license.name,
            ...offer.files.map((file) => file.name),
          ].some((label) => label.toLowerCase().includes(text))),
  );
}

export function scheduledSale(percent: string, start: string, end: string): ShopSale | null {
  if (!/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/.test(percent)) return null;
  const [whole, decimal = ''] = percent.split('.');
  const bps = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  const utc = (text: string) => {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?$/.test(text)) return null;
    const [time = '', fraction = ''] = text.split('.');
    return time + (time.length === 16 ? ':00' : '') + '.' + fraction.padEnd(3, '0') + 'Z';
  };
  const value = v.safeParse(schedule, { bps, startsAt: utc(start), endsAt: utc(end) });
  return value.success ? value.output : null;
}

const command = v.variant('kind', [
  v.strictObject({
    kind: v.literal('subscribe'),
    key,
    planId: id,
    review: hash,
    acceptTerms: v.literal(true),
    allowRenewal: v.boolean(),
  }),
  v.strictObject({ kind: v.literal('renew'), key, subscriptionId: orderId, revision }),
  v.strictObject({ kind: v.literal('cancel'), key, subscriptionId: orderId, revision }),
  v.strictObject({
    kind: v.literal('claim'),
    key,
    subscriptionId: orderId,
    revision,
    offerId: id,
    acceptTerms: v.literal(true),
  }),
  v.strictObject({ kind: v.literal('checkout'), key, ids, code, quote: hash, acceptTerms: v.literal(true) }),
  v.strictObject({
    kind: v.literal('listing'),
    key,
    id,
    stamp: hash,
    price,
    active: v.boolean(),
    sale: v.optional(v.nullable(schedule)),
  }),
  v.strictObject({ kind: v.literal('credit'), key, orderId, revision, units: price }),
  v.strictObject({
    kind: v.literal('support'),
    key,
    orderId,
    revision,
    issue: v.picklist(['file', 'launch', 'refund']),
    diagnostic: v.picklist(['none', 'web', 'cli', 'launcher']),
  }),
  v.strictObject({ kind: v.literal('refund'), key, orderId, revision }),
  v.strictObject({ kind: v.literal('settle'), key, orderId, revision }),
]);

export const shopRequest = v.union([
  command,
  v.strictObject({ kind: v.literal('subscriptions'), before: v.optional(orderId) }),
  v.strictObject({
    kind: v.literal('benefit'),
    subscriptionId: orderId,
    offerId: id,
    sha256: hash,
    offset: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(shopWebFileLimit - 1)),
  }),
  v.strictObject({ kind: v.literal('submissions'), before: v.optional(submissionId) }),
  v.strictObject({ kind: v.literal('publish'), command: publication }),
  v.strictObject({
    kind: v.literal('page'),
    seller: v.boolean(),
    before: v.optional(orderId),
    orderId: v.optional(orderId),
  }),
  v.strictObject({ kind: v.literal('quote'), ids, code }),
  v.strictObject({
    kind: v.literal('file'),
    orderId,
    sha256: hash,
    offset: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(shopWebFileLimit - 1)),
  }),
]);
export type ShopCommand = v.InferOutput<typeof command>;
export type ShopRequest = v.InferOutput<typeof shopRequest>;
export type ShopResult =
  | { kind: 'subscriptions'; page: MembershipPage }
  | { kind: 'submissions'; page: ShopSubmissionPage & { currency: { assetId: string; scale: number } | null } }
  | { kind: 'submission'; submission: ShopSubmission }
  | { kind: 'page'; page: ShopPage }
  | { kind: 'quote'; quote: ShopQuote }
  | { kind: 'file'; chunk: ShopChunk }
  | { kind: 'accepted'; orders: string[] }
  | { kind: 'denied' | 'unavailable' | 'conflict' | 'uncertain' | 'rejected' };

const shopReview = v.strictObject({
  title: v.pipe(v.string(), v.maxLength(2048)),
  assetId: v.pipe(v.string(), v.maxLength(64)),
  scale: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(18)),
  total: v.optional(v.pipe(v.string(), v.regex(/^[0-9]{1,19}$/))),
});
export type ShopAttempt = ShopCommand & { display?: v.InferOutput<typeof shopReview> };
export function pendingShopCommand(subject: string, storage?: Storage) {
  return retainedCommand<ShopAttempt>(
    subject,
    'asset-shop',
    (value) => {
      if (!value || typeof value !== 'object') return null;
      const { display, ...fields } = value as Record<string, unknown>;
      const parsed = v.safeParse(command, fields);
      if (!parsed.success) return null;
      const facts = v.safeParse(shopReview, display);
      return facts.success ? { ...parsed.output, display: facts.output } : parsed.output;
    },
    storage,
  );
}
