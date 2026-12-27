import { t } from 'elysia';
import type { Pool } from 'pg';
import type { Static } from 'typebox';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import type { Admission, JobContext } from '../http/request.ts';
import { AuthenticationError, type AccessCheck, type Actor, type Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';

const closed = { additionalProperties: false } as const;
const nativeId = t.String({ minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]*$' });
const id = t.String({ minLength: 64, maxLength: 64, pattern: '^[0-9a-f]+$' });
const amount = t.String({ maxLength: 19, pattern: '^(?:0|[1-9][0-9]*)$' });
const positive = t.String({ maxLength: 19, pattern: '^[1-9][0-9]*$' });
const instant = t.String({ maxLength: 15, pattern: '^[1-9][0-9]*$' });
const operationId = t.String({ minLength: 1, maxLength: 255, pattern: '^[\x20-\x7e]+$' });
const params = t.Object({ auctionId: id }, closed);
const maxPage = 100;
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const pageQuery = t.Object(
  { limit: t.Optional(t.Numeric({ minimum: 1, maximum: maxPage, multipleOf: 1 })), cursor: t.Optional(cursor) },
  closed,
);

const assetFields = {
  assetId: nativeId,
  scale: t.Integer({ minimum: 0, maximum: 18 }),
};
const feeFields = {
  feePolicyVersion: positive,
  feeBps: amount,
  feeAccountId: t.String({ format: 'uuid' }),
};
const options = t.Object({ assets: t.Array(t.Object(assetFields, closed)), ...feeFields }, closed);
const auctionReceipt = t.Object({ auctionId: id }, closed);
const priceFields = { amount: positive, feeAmount: amount, sellerAmount: amount };
const bidFields = { bidId: id, ...priceFields };
const bidReceipt = t.Object({ auctionId: id, ...bidFields }, closed);
const ownBid = t.Object(
  {
    ...bidFields,
    status: t.Union([t.Literal('accepted'), t.Literal('won'), t.Literal('lost'), t.Literal('refunded')]),
  },
  closed,
);
const settlement = t.Object(
  {
    tradeId: id,
    status: t.Union([
      t.Literal('preparing'),
      t.Literal('committing'),
      t.Literal('aborting'),
      t.Literal('completed'),
      t.Literal('aborted'),
    ]),
    ...priceFields,
  },
  closed,
);
const auctionView = t.Object(
  {
    auctionId: id,
    itemId: nativeId,
    itemName: t.String({ minLength: 1, maxLength: 297 }),
    generation: positive,
    closesAt: instant,
    openingAmount: positive,
    ...assetFields,
    ...feeFields,
    isSeller: t.Boolean(),
    canBid: t.Boolean(),
    canCancel: t.Boolean(),
    status: t.Union([
      t.Literal('open'),
      t.Literal('closing'),
      t.Literal('settling'),
      t.Literal('sold'),
      t.Literal('no_sale'),
      t.Literal('cancelled'),
    ]),
    ownBid: t.Union([ownBid, t.Null()]),
    settlement: t.Union([settlement, t.Null()]),
    custodyReleaseStatus: t.Union([t.Literal('pending'), t.Literal('released'), t.Null()]),
  },
  closed,
);
const auctionPage = t.Object(
  { auctions: t.Array(auctionView, { maxItems: maxPage }), next: t.Union([cursor, t.Null()]) },
  closed,
);
const createBody = t.Object(
  {
    operationId,
    itemId: nativeId,
    generation: positive,
    assetId: nativeId,
    openingAmount: positive,
    closesAt: instant,
    feePolicyVersion: positive,
  },
  closed,
);
const bidBody = t.Object({ operationId, assetId: nativeId, amount: positive }, closed);
const cancelBody = t.Object({ operationId }, closed);

export type EconomyAuctionView = Static<typeof auctionView>;
export type EconomyAuctionOptions = Static<typeof options>;
export type EconomyAuctionBidReceipt = Static<typeof bidReceipt>;
export type EconomyAuctionPosition = readonly [closesAt: string, auctionId: string];
type AuctionRequest = Readonly<{ accountId: string; deadline: number }>;
type AuctionLocator = Readonly<{ auctionId: string }>;
type AuctionPageRequest = AuctionRequest & Readonly<{ limit: number; after: EconomyAuctionPosition | null }>;
type AuctionPageResult = Readonly<{ auctions: EconomyAuctionView[]; after: EconomyAuctionPosition | null }>;

/** Each native method rechecks current admission, including an exact command retry. */
export interface EconomyAuctionPort {
  readonly bookId: string;
  readonly itemHomeId: string;
  listOpenAuctions(input: AuctionPageRequest): Promise<AuctionPageResult>;
  listOwnAuctions(input: AuctionPageRequest): Promise<AuctionPageResult>;
  readAuctionOptions(input: AuctionRequest): Promise<EconomyAuctionOptions>;
  readAuction(input: AuctionRequest & AuctionLocator): Promise<EconomyAuctionView>;
  createAuction(input: AuctionRequest & Static<typeof createBody>): Promise<Static<typeof auctionReceipt>>;
  placeBid(input: AuctionRequest & AuctionLocator & Static<typeof bidBody>): Promise<EconomyAuctionBidReceipt>;
  cancelAuction(
    input: AuctionRequest & AuctionLocator & Static<typeof cancelBody>,
  ): Promise<Static<typeof auctionReceipt>>;
}

type AuctionScope = {
  actor: Actor;
  authorize(resource: Resource): Promise<AccessCheck>;
  admission: Admission;
  job: JobContext;
};

const auctionsPath = '/v1/economy/market/auctions';
const minePath = '/v1/economy/market/auctions/mine';

function isAuctionPosition(value: readonly (string | number)[]): value is EconomyAuctionPosition {
  const [closesAt, auctionId] = value;
  return (
    value.length === 2 &&
    typeof closesAt === 'string' &&
    /^[1-9][0-9]{0,14}$/.test(closesAt) &&
    BigInt(closesAt) <= 253402300799999n &&
    typeof auctionId === 'string' &&
    /^[0-9a-f]{64}$/.test(auctionId)
  );
}

function detail(operationId: string, action: 'market:read' | 'market:list' | 'market:buy' | 'market:cancel') {
  return {
    operationId,
    'x-requires-mount': 'economy-auction',
    'x-exposure': 'gate:economy',
    'x-action': action,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
}

function failures() {
  return {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
  };
}

export function economyAuctionRoutes(
  app: ReturnType<typeof createApp>,
  deps: { pool: Pool; cursorKeys: KeyRing; clock: () => Date; auction?: EconomyAuctionPort },
) {
  async function run<Value>(
    ctx: AuctionScope,
    work: (port: EconomyAuctionPort, request: AuctionRequest) => Promise<Value>,
  ) {
    const { actor, authorize, admission, job } = ctx;
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const route = routeOf(actor.accountId);
    if (route === null) throw new ProblemError('forbidden');
    try {
      const check = await authorize({ route, id: actor.accountId });
      return await admission.run('normal', job, async () => {
        if (!(await withBoundedReadConnection(deps.pool, job.deadline, check))) throw new ProblemError('forbidden');
        if (!deps.auction) throw new ProblemError('dependency_unavailable');
        return work(deps.auction, { accountId: actor.accountId, deadline: job.deadline });
      });
    } catch (error) {
      throwAccessUnavailable(error, job.deadline);
      throw error;
    }
  }

  function readPage(
    ctx: AuctionScope,
    path: string,
    query: Static<typeof pageQuery>,
    read: (port: EconomyAuctionPort, input: AuctionPageRequest) => Promise<AuctionPageResult>,
  ) {
    return run(ctx, async (port, request) => {
      const limit = Number(query.limit ?? 20);
      const binding: ListCursorBinding = {
        route: 'GET ' + path,
        viewer: request.accountId.toLowerCase(),
        query: { bookId: port.bookId, itemHomeId: port.itemHomeId, limit },
      };
      const at = deps.clock();
      let after: EconomyAuctionPosition | null = null;
      if (query.cursor !== undefined) {
        const decoded = await decodeListCursor(deps.cursorKeys, binding, query.cursor, at);
        if (!decoded.ok || decoded.epoch !== 1 || !isAuctionPosition(decoded.after))
          throw new ProblemError('invalid_cursor');
        after = decoded.after;
      }
      const page = await read(port, { ...request, limit, after });
      const next =
        page.after === null
          ? null
          : await encodeListCursor(deps.cursorKeys, binding, { epoch: 1, after: page.after }, at);
      return { auctions: page.auctions, next };
    });
  }

  return app
    .get(
      auctionsPath,
      {
        query: pageQuery,
        response: { 200: auctionPage, ...failures(), 400: problemSchema('invalid_request', 'invalid_cursor') },
        detail: detail('market.read_auctions', 'market:read'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return readPage(ctx, auctionsPath, ctx.query, (port, input) => port.listOpenAuctions(input));
      },
    )
    .get(
      minePath,
      {
        query: pageQuery,
        response: { 200: auctionPage, ...failures(), 400: problemSchema('invalid_request', 'invalid_cursor') },
        detail: detail('market.read_my_auctions', 'market:read'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return readPage(ctx, minePath, ctx.query, (port, input) => port.listOwnAuctions(input));
      },
    )
    .get(
      '/v1/economy/market/auctions/options',
      { response: { 200: options, ...failures() }, detail: detail('market.read_auction_options', 'market:read') },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return run(ctx, (port, request) => port.readAuctionOptions(request));
      },
    )
    .post(
      auctionsPath,
      {
        body: createBody,
        response: { 200: auctionReceipt, ...failures() },
        detail: detail('market.list_auction', 'market:list'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return run(ctx, (port, request) => port.createAuction({ ...request, ...ctx.body }));
      },
    )
    .get(
      '/v1/economy/market/auctions/:auctionId',
      { params, response: { 200: auctionView, ...failures() }, detail: detail('market.read_auction', 'market:read') },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return run(ctx, (port, request) => port.readAuction({ ...request, auctionId: ctx.params.auctionId }));
      },
    )
    .post(
      '/v1/economy/market/auctions/:auctionId/bids',
      {
        params,
        body: bidBody,
        response: { 200: bidReceipt, ...failures() },
        detail: detail('market.bid_auction', 'market:buy'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return run(ctx, (port, request) => port.placeBid({ ...request, ...ctx.body, auctionId: ctx.params.auctionId }));
      },
    )
    .post(
      '/v1/economy/market/auctions/:auctionId/cancel',
      {
        params,
        body: cancelBody,
        response: { 200: auctionReceipt, ...failures() },
        detail: detail('market.cancel_auction', 'market:cancel'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return run(ctx, (port, request) =>
          port.cancelAuction({ ...request, ...ctx.body, auctionId: ctx.params.auctionId }),
        );
      },
    );
}
