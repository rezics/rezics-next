import { t } from 'elysia';
import type { Pool } from 'pg';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf, type Admission, type JobContext } from '../http/request.ts';
import { AuthenticationError, type AccessCheck, type Actor, type Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import {
  adjustment,
  buyerHistoryQuery,
  assetShopSchemas,
  subscriptionAction,
  benefitRequest,
  chunkSchema,
  fileRequest,
  historyQuery,
  orderAction,
  receiptSchema,
  submissionQuery,
  type AssetShopPort,
  type ShopRequest,
  type ShopCommand,
} from './asset-shop-contract.ts';

type Scope = {
  actor: Actor;
  authorize(resource: Resource): Promise<AccessCheck>;
  admission: Admission;
  job: JobContext;
  set: { headers: Record<string, unknown> };
};
const failure = () => ({
  400: problemSchema('invalid_request'),
  401: problemSchema('authentication_required', 'invalid_credentials'),
  403: problemSchema('platform_closed', 'account_suspended', 'forbidden'),
  404: problemSchema('not_found'),
  409: problemSchema('conflict'),
  422: problemSchema('idempotency_conflict'),
  503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
});
function detail(operation: string, scope: string, selling = false) {
  return {
    operationId: 'asset_shop.' + operation,
    'x-requires-mount': 'asset-shop',
    'x-exposure': selling ? 'gate:selling' : 'gate:purchases',
    'x-action': 'asset_shop:' + scope,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
}
export { failure as shopFailures, type Scope as ShopScope };
export async function visitShopAccount<T>(pool: Pool, ctx: Scope, work: (request: ShopRequest) => Promise<T>) {
  ctx.set.headers['cache-control'] = 'private, no-store';
  const { actor, authorize, admission, job } = ctx;
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('forbidden');
  try {
    const check = await authorize({ id: actor.accountId, route });
    return await admission.run('normal', job, async () => {
      if (!(await withBoundedReadConnection(pool, job.deadline, check))) throw new ProblemError('forbidden');
      return work({ accountId: actor.accountId, deadline: job.deadline });
    });
  } catch (error) {
    throwAccessUnavailable(error, job.deadline);
    throw error;
  }
}

export function assetShopRoutes(app: ReturnType<typeof createApp>, deps: { pool: Pool; shop?: AssetShopPort }) {
  const {
    cart,
    checkout,
    quoteSchema,
    listing,
    shopPage,
    subscriptionPage,
    submissionCommand,
    submissionView,
    submissionPage,
  } = assetShopSchemas();
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  function visit<T>(ctx: Scope, work: (shop: AssetShopPort, request: ShopRequest) => Promise<T>) {
    return visitShopAccount(deps.pool, ctx, (request) => {
      if (!deps.shop) throw new ProblemError('dependency_unavailable');
      return work(deps.shop, request);
    });
  }
  function commit(ctx: Scope, header: string, command: ShopCommand) {
    const key = idempotencyKeyOf(header);
    return visit(ctx, (shop, request) => shop.commit(request, key, command));
  }
  return app
    .get(
      '/v1/assetShop',
      { query: buyerHistoryQuery, response: { 200: shopPage, ...failure() }, detail: detail('browse', 'read') },
      (ctx) => visit(ctx, (shop, request) => shop.page(request, false, ctx.query.before, ctx.query.orderId)),
    )
    .get(
      '/v1/assetShop/subscriptions',
      {
        query: historyQuery,
        response: { 200: subscriptionPage, ...failure() },
        detail: detail('subscriptions', 'read'),
      },
      (ctx) => visit(ctx, (shop, request) => shop.subscriptions(request, ctx.query.before)),
    )
    .post(
      '/v1/assetShop/subscriptions',
      {
        body: subscriptionAction,
        headers,
        response: { 200: receiptSchema, ...failure() },
        detail: detail('subscribe', 'subscribe'),
      },
      (ctx) => commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], ctx.body),
    )
    .post(
      '/v1/assetShop/benefit',
      { body: benefitRequest, response: { 200: chunkSchema, ...failure() }, detail: detail('benefit', 'download') },
      (ctx) => visit(ctx, (shop, request) => shop.benefit(request, ctx.body)),
    )
    .get(
      '/v1/assetShop/sales',
      { query: historyQuery, response: { 200: shopPage, ...failure() }, detail: detail('sales', 'sales', true) },
      (ctx) => visit(ctx, (shop, request) => shop.page(request, true, ctx.query.before)),
    )
    .post(
      '/v1/assetShop/quote',
      {
        body: cart,
        response: { 200: quoteSchema, ...failure() },
        detail: { ...detail('quote', 'read'), 'x-read-only': true },
      },
      (ctx) => visit(ctx, (shop, request) => shop.quote(request, ctx.body.ids, ctx.body.code)),
    )
    .get(
      '/v1/assetShop/submissions',
      {
        query: submissionQuery,
        response: { 200: submissionPage, ...failure() },
        detail: detail('submissions', 'publish', true),
      },
      (ctx) => visit(ctx, (shop, request) => shop.submissions(request, ctx.query.before)),
    )
    .post(
      '/v1/assetShop/submissions',
      {
        body: submissionCommand,
        response: { 200: submissionView, ...failure() },
        detail: {
          ...detail('publish', 'publish', true),
          'x-body-limit': 360000,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
      },
      (ctx) => visit(ctx, (shop, request) => shop.publish(request, ctx.body)),
    )
    .post(
      '/v1/assetShop/checkout',
      { body: checkout, headers, response: { 200: receiptSchema, ...failure() }, detail: detail('checkout', 'buy') },
      (ctx) => commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], ctx.body),
    )
    .post(
      '/v1/assetShop/orders',
      {
        body: orderAction,
        headers,
        response: { 200: receiptSchema, ...failure() },
        detail: detail('decide', 'decide'),
      },
      (ctx) => commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], ctx.body),
    )
    .post(
      '/v1/assetShop/credit',
      {
        body: adjustment,
        headers,
        response: { 200: receiptSchema, ...failure() },
        detail: detail('credit', 'credit', true),
      },
      (ctx) => commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], ctx.body),
    )
    .post(
      '/v1/assetShop/listing',
      {
        body: listing,
        headers,
        response: { 200: receiptSchema, ...failure() },
        detail: detail('listing', 'manage', true),
      },
      (ctx) => commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], ctx.body),
    )
    .post(
      '/v1/assetShop/file',
      { body: fileRequest, response: { 200: chunkSchema, ...failure() }, detail: detail('file', 'download') },
      (ctx) => visit(ctx, (shop, request) => shop.file(request, ctx.body)),
    );
}
