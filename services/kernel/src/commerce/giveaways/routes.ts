import { t } from 'elysia';
import type { Pool } from 'pg';
import { admitGroup } from '../../access/gates/admission.ts';
import type { KernelClock } from '../../clock.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../../http/request.ts';
import type { createApp } from '../../http/route-metadata.ts';
import type { Access } from '../../request/access.ts';
import { readSubjectSummaryObservation } from '../../semantic/summaries.ts';
import { chunkSchema } from '../asset-shop-contract.ts';
import { shopFailures, visitShopAccount, type ShopScope } from '../asset-shop-routes.ts';
import {
  choose,
  download,
  ownEntry,
  pageSchema,
  publish,
  query,
  receipt,
  type GiveawayCommand,
  type GiveawayPort,
  type GiveawayRequest,
} from './contract.ts';
export type { GiveawayPort };

const scopes = {
  browse: 'read',
  stock: 'host',
  publish: 'host',
  draw: 'host',
  enter: 'participate',
  withdraw: 'participate',
  claim: 'participate',
  download: 'download',
} as const;
type Operation = keyof typeof scopes;
const group = (operation: Operation) => (scopes[operation] === 'host' ? 'selling' : 'purchases');
const scope = (operation: Operation) => 'book_giveaway:' + scopes[operation];

function detail(operation: Operation) {
  const action = scope(operation);
  return {
    operationId: 'book_giveaways.' + operation,
    'x-requires-mount': 'book-giveaways',
    'x-action': action,
    'x-exposure': 'gate:economy',
    'x-required-exposures': ['gate:economy', 'gate:' + group(operation)],
    ...(operation === 'withdraw' ? {} : { 'x-required-actions': [action, 'subject:read'] }),
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
}

export function giveawayRoutes(
  app: ReturnType<typeof createApp>,
  deps: {
    pool: Pool;
    clock: KernelClock;
    routeKey: Uint8Array;
    access(): Access;
    giveaways: GiveawayPort | undefined;
  },
) {
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const response = { 200: receipt, ...shopFailures() };
  function visit<T>(
    ctx: ShopScope,
    operation: Operation,
    work: (service: GiveawayPort, request: GiveawayRequest) => Promise<T>,
  ) {
    return visitShopAccount(deps.pool, ctx, async (request) => {
      const { actor } = ctx;
      if (actor.kind !== 'account' || (operation !== 'withdraw' && !actor.scopes.includes('subject:read')))
        throw new ProblemError('forbidden');
      await admitGroup({
        pool: deps.pool,
        access: deps.access,
        actor,
        clock: deps.clock,
        deadline: request.deadline,
        group: group(operation),
        clientAction: scope(operation),
      });
      if (!deps.giveaways) throw new ProblemError('dependency_unavailable');
      return work(deps.giveaways, {
        ...request,
        async books(ids) {
          const books = new Map<string, string>();
          if (!ids.length) return books;
          const observed = await readSubjectSummaryObservation(
            {
              pool: deps.pool,
              routeKey: deps.routeKey,
              access: deps.access(),
              actor,
              deadline: request.deadline,
            },
            ids,
            { displayFallback: true },
          );
          for (const id of ids) {
            const row = observed.summaries.get(id);
            if (row?.type === 'schema:Book' && row.id === id && row.label?.value) books.set(id, row.label.value);
          }
          if (!(await observed.current())) throw new ProblemError('dependency_unavailable');
          return books;
        },
      });
    });
  }
  function commit(ctx: ShopScope, header: string, command: GiveawayCommand) {
    return visit(ctx, command.kind, (service, request) => service.commit(request, idempotencyKeyOf(header), command));
  }
  return app
    .get(
      '/v1/bookGiveaways',
      { query, response: { 200: pageSchema, ...shopFailures() }, detail: detail('browse') },
      (ctx) => visit(ctx, 'browse', (service, request) => service.page(request, false, ctx.query.after)),
    )
    .get(
      '/v1/bookGiveaways/stock',
      { query, response: { 200: pageSchema, ...shopFailures() }, detail: detail('stock') },
      (ctx) => visit(ctx, 'stock', (service, request) => service.page(request, true, ctx.query.after)),
    )
    .post('/v1/bookGiveaways/publish', { headers, body: publish, response, detail: detail('publish') }, (ctx) =>
      commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], { ...ctx.body, kind: 'publish' }),
    )
    .post('/v1/bookGiveaways/draw', { headers, body: choose, response, detail: detail('draw') }, (ctx) =>
      commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], { ...ctx.body, kind: 'draw' }),
    )
    .post('/v1/bookGiveaways/enter', { headers, body: choose, response, detail: detail('enter') }, (ctx) =>
      commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], { ...ctx.body, kind: 'enter' }),
    )
    .post('/v1/bookGiveaways/withdraw', { headers, body: ownEntry, response, detail: detail('withdraw') }, (ctx) =>
      commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], { ...ctx.body, kind: 'withdraw' }),
    )
    .post('/v1/bookGiveaways/claim', { headers, body: ownEntry, response, detail: detail('claim') }, (ctx) =>
      commit(ctx, ctx.headers[IDEMPOTENCY_HEADER], { ...ctx.body, kind: 'claim' }),
    )
    .post(
      '/v1/bookGiveaways/download',
      {
        body: download,
        response: { 200: chunkSchema, ...shopFailures() },
        detail: { ...detail('download'), 'x-read-only': true },
      },
      (ctx) => visit(ctx, 'download', (service, request) => service.download(request, ctx.body)),
    );
}
