import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import type { Pool } from 'pg';
import type { createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  isEconomyBookId,
  WALLET_BALANCE_PAGE_LIMIT,
  type EconomyInventoryPort,
  type EconomyResult,
} from './contract.ts';
import { economyValue, requireEconomyAccount, walletBalanceSchema, type EconomyScope } from './routes.ts';

type Dependencies = {
  pool: Pool;
  cursorKeys: KeyRing;
  clock: () => Date;
  inventory: EconomyInventoryPort | undefined;
};
type PageRequest = Parameters<EconomyInventoryPort['listItems']>[0];
const closed = { additionalProperties: false } as const;
const itemsPath = '/v1/economy/inventory/items';
const balancesPath = '/v1/economy/inventory/balances';
const cursor = t.String({ minLength: 1, maxLength: 4096 });
function inventoryQuery() {
  return memoizedValue(inventoryQuery, () =>
    t.Object(
      {
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: WALLET_BALANCE_PAGE_LIMIT, multipleOf: 1 })),
        cursor: t.Optional(cursor),
      },
      closed,
    ),
  );
}
const next = t.Union([cursor, t.Null()]);
const item = t.Object(
  {
    transfers: t.Optional(
      t.Array(
        t.Object(
          {
            generation: t.String({ maxLength: 19, pattern: '^[1-9][0-9]*$' }),
            received: t.Boolean(),
            decidedAt: t.String({ maxLength: 19, pattern: '^[0-9]+$' }),
          },
          closed,
        ),
        { maxItems: 8 },
      ),
    ),
    itemId: t.String({ minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]*$' }),
    definitionId: t.String({ minLength: 1, maxLength: 297 }),
    generation: t.String({ maxLength: 19, pattern: '^[1-9][0-9]*$' }),
    marketable: t.Boolean(),
    reserved: t.Boolean(),
    listingId: t.Union([t.String({ pattern: '^[0-9a-f]{64}$' }), t.Null()]),
    release: t.Union([
      t.Object(
        {
          packageId: t.String({ minLength: 1, maxLength: 160 }),
          releaseId: t.String({ minLength: 1, maxLength: 128 }),
        },
        closed,
      ),
      t.Null(),
    ]),
  },
  closed,
);

function detail(operationId: string) {
  return {
    operationId,
    'x-exposure': 'gate:economy',
    'x-action': 'inventory:read',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    security: [{ bearerAuth: [] }],
  };
}

function failures() {
  return {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
  };
}

async function page<Page extends { next: string | null }>(
  deps: Dependencies,
  ctx: EconomyScope & { query: { limit?: number; cursor?: string } },
  path: typeof itemsPath | typeof balancesPath,
  read: (port: EconomyInventoryPort, request: PageRequest) => Promise<EconomyResult<Page>>,
) {
  const accountId = (await requireEconomyAccount(deps.pool, ctx)).toLowerCase();
  const { inventory, cursorKeys } = deps;
  if (!inventory) throw new ProblemError('dependency_unavailable');
  const limit = ctx.query.limit ?? 20;
  const binding: ListCursorBinding = {
    route: `GET ${path}`,
    viewer: accountId,
    query: {
      bookId: inventory.bookId,
      ...(path === itemsPath ? { itemHomeId: inventory.itemHomeId ?? null } : {}),
      limit,
    },
  };
  const at = deps.clock();
  let after: string | undefined;
  if (ctx.query.cursor !== undefined) {
    const decoded = await decodeListCursor(cursorKeys, binding, ctx.query.cursor, at);
    if (
      !decoded.ok ||
      decoded.epoch !== 1 ||
      decoded.after.length !== 1 ||
      typeof decoded.after[0] !== 'string' ||
      !isEconomyBookId(decoded.after[0])
    )
      throw new ProblemError('invalid_cursor');
    after = decoded.after[0];
  }
  const request = { accountId, limit, deadline: ctx.job.deadline, ...(after === undefined ? {} : { after }) };
  const result = economyValue(await ctx.admission.run('normal', ctx.job, () => read(inventory, request)));
  return {
    ...result,
    next:
      result.next === null ? null : await encodeListCursor(cursorKeys, binding, { epoch: 1, after: [result.next] }, at),
  };
}

export function inventoryItemRoutes(app: ReturnType<typeof createApp>, deps: Dependencies) {
  const query = t.Object({ ...inventoryQuery().properties, itemId: t.Optional(item.properties.itemId) }, closed);
  return app.get(
    itemsPath,
    {
      query,
      response: {
        200: t.Object({ items: t.Array(item, { maxItems: WALLET_BALANCE_PAGE_LIMIT }), next }, closed),
        ...failures(),
      },
      detail: { ...detail('inventory.items'), 'x-requires-mount': 'inventory-items' },
    },
    async (ctx) => {
      ctx.set.headers['cache-control'] = 'private, no-store';
      const { itemId, cursor } = ctx.query;
      if (itemId && cursor) throw new ProblemError('invalid_request');
      return page(deps, ctx, itemsPath, (port, request) => port.listItems(itemId ? { ...request, itemId } : request));
    },
  );
}

export function inventoryBalanceRoutes(app: ReturnType<typeof createApp>, deps: Dependencies) {
  const query = inventoryQuery();
  return app.get(
    balancesPath,
    {
      query,
      response: {
        200: t.Object(
          { balances: t.Array(walletBalanceSchema, { maxItems: WALLET_BALANCE_PAGE_LIMIT }), next },
          closed,
        ),
        ...failures(),
      },
      detail: detail('inventory.balances'),
    },
    async (ctx) => {
      ctx.set.headers['cache-control'] = 'private, no-store';
      return page(deps, ctx, balancesPath, (port, request) => port.listBalances(request));
    },
  );
}
