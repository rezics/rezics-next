import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { isSessionUnavailableError } from '../session/unavailable';
import { recordedMoneyUnit, recordedTaxBehavior } from './money-schema';
import { freshPrivateRequest } from './private-read';
import { UUID } from './price';

export const CREATOR_SALES_PAGE_SIZE = 20;
export type CreatorSalesQuery = { cursor?: string };
export type CreatorSalesSearch = CreatorSalesQuery | { kind: 'invalid-address'; cursor?: string };
export type CreatorSalesPage = NonNullable<Awaited<ReturnType<KernelClient['commerceSales']['get']>>['data']>;
export type CreatorSale = CreatorSalesPage['sales'][number];
export type CreatorSalesData =
  | ({ kind: 'ready' } & CreatorSalesPage)
  | { kind: 'denied' | 'unavailable' | 'error' | 'stale' | 'loading' };
export type CreatorSalesCurrentRead = {
  sessionSubject: string | null;
  requested: { cursor: string | null };
  selling: boolean;
  page: CreatorSalesData;
};

const id = v.pipe(v.string(), v.regex(UUID));
const cursorSchema = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const pageSchema = v.object({
  sales: v.pipe(
    v.array(
      v.object({
        orderId: id,
        offerId: id,
        title: v.pipe(v.string(), v.minLength(1), v.maxLength(1024)),
        targetSubjectId: id,
        currency: v.pipe(v.string(), v.regex(/^[a-z]{3}$/i)),
        unitAmountMinor: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
        moneyUnit: v.unknown(),
        taxBehavior: v.unknown(),
        settlement: v.picklist(['paid', 'pending', 'failed', 'unknown']),
        createdAt: v.pipe(
          v.string(),
          v.check((value) => Number.isFinite(Date.parse(value))),
        ),
      }),
    ),
    v.maxLength(CREATOR_SALES_PAGE_SIZE),
  ),
  next: v.nullable(cursorSchema),
  projectionState: v.picklist(['ready', 'preparing']),
});

export function creatorSalesSearch(value: Record<string, unknown>): CreatorSalesSearch {
  if (value.cursor === undefined || value.cursor === '') return {};
  const cursor = v.safeParse(cursorSchema, value.cursor);
  if (!cursor.success)
    return { kind: 'invalid-address', ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}) };
  // Extra search parameters never select an account or become native filters.
  return { cursor: cursor.output };
}

export function creatorSalesAddressLoad<T>(
  address: CreatorSalesSearch,
  read: (query: CreatorSalesQuery) => T,
): T | null {
  return 'kind' in address ? null : read(address);
}

function input(value: unknown): CreatorSalesQuery {
  const parsed = v.safeParse(v.object({ cursor: v.optional(v.unknown()) }), value);
  if (!parsed.success) throw notFound();
  const search = creatorSalesSearch(parsed.output);
  if ('kind' in search) throw notFound();
  return search;
}

export function parseCreatorSalesPage(value: unknown): CreatorSalesPage | null {
  const parsed = v.safeParse(pageSchema, value);
  if (!parsed.success) return null;
  const page = parsed.output;
  if (new Set(page.sales.map((sale) => sale.orderId)).size !== page.sales.length) return null;
  return {
    sales: page.sales.map((sale) => ({
      ...sale,
      moneyUnit: recordedMoneyUnit(sale),
      taxBehavior: recordedTaxBehavior(sale),
    })),
    next: page.next,
    projectionState: page.projectionState,
  };
}

function creatorSalesFailure(status: number): CreatorSalesData | null {
  if ([401, 403, 404].includes(status)) return { kind: 'denied' };
  if (status === 409) return { kind: 'stale' };
  if (status === 400) return { kind: 'error' };
  return null;
}

/** Viewer/address evidence and both reads belong to this one fresh session preparation. */
export const readCreatorSalesCurrent = createServerFn({ method: 'GET' })
  .validator(input)
  .handler(async ({ data }): Promise<CreatorSalesCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    const result: CreatorSalesCurrentRead = {
      sessionSubject: null,
      requested: { cursor: data.cursor ?? null },
      selling: false,
      page: { kind: 'denied' },
    };
    try {
      const request = freshPrivateRequest(getRequest());
      if (await prepareSession(request, env as Partial<SessionEnv>)) return result;
      const authorization = viewerCredential(request);
      const subject = request.headers.has('authorization') ? null : sessionSubject(request);
      if (!authorization || !subject) return result;
      result.sessionSubject = subject;
      const client = kernelClient();
      const exposure = await client.platform.exposure.get({
        headers: { authorization },
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
      const failure = creatorSalesFailure(exposure.status);
      if (failure) return { ...result, page: failure };
      if (exposure.error || !exposure.data) return { ...result, page: { kind: 'unavailable' } };
      if (!exposure.data.admitted.includes('commerce_sale.list')) return result;
      result.selling = true;
      const sales = await client.commerceSales.get({
        query: { limit: CREATOR_SALES_PAGE_SIZE, ...data },
        headers: { authorization },
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
      const refused = creatorSalesFailure(sales.status);
      if (refused) return { ...result, page: refused };
      const page = sales.status === 200 && !sales.error ? parseCreatorSalesPage(sales.data) : null;
      result.page = page ? { kind: 'ready', ...page } : { kind: 'unavailable' };
      return result;
    } catch (error) {
      if (isSessionUnavailableError(error)) throw error;
      return { ...result, page: { kind: isPlatformClosedError(error) ? 'denied' : 'unavailable' } };
    }
  });
