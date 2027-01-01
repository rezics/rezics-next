import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { UUID } from './price';
import {
  loadBuyerEntitlementCurrent,
  loadBuyerEntitlementsCurrent,
  type BuyerEntitlementCurrentRead,
  type BuyerEntitlementsCurrentRead,
} from './entitlement-read';

function entitlementSearch(input: Record<string, unknown>): { cursor?: string } {
  const cursor = input.cursor;
  if (cursor === undefined || cursor === '') return {};
  if (typeof cursor !== 'string' || cursor.length > 4096) throw notFound();
  return { cursor };
}

function validateInput(input: unknown): { locale: string; cursor?: string; id?: string } {
  if (!input || typeof input !== 'object' || !('locale' in input) || !locales.some((l) => l === input.locale))
    throw notFound();
  const cursor = entitlementSearch('cursor' in input ? { cursor: input.cursor } : {});
  if ('id' in input && (typeof input.id !== 'string' || !UUID.test(input.id))) throw notFound();
  return { locale: String(input.locale), ...cursor, ...('id' in input ? { id: String(input.id) } : {}) };
}

function validateDetailInput(input: unknown) {
  const data = validateInput(input);
  if (!data.id) throw notFound();
  const receipt = !!input && typeof input === 'object' && 'receipt' in input && input.receipt === true;
  return { id: data.id, locale: data.locale, ...(receipt && { receipt: true }) };
}

/** Fresh request maps ensure a skipped/refused preparation cannot certify retained associations. */
export const readBuyerEntitlementsCurrent = createServerFn({ method: 'GET' })
  .validator(validateInput)
  .handler(async ({ data }): Promise<BuyerEntitlementsCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadBuyerEntitlementsCurrent(kernelClient(data.locale), getRequest(), env as Partial<SessionEnv>, data);
  });

export const readBuyerEntitlementCurrent = createServerFn({ method: 'GET' })
  .validator(validateDetailInput)
  .handler(async ({ data }): Promise<BuyerEntitlementCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    return loadBuyerEntitlementCurrent(kernelClient(data.locale), request, env as Partial<SessionEnv>, {
      id: data.id,
      locale: data.locale,
      ...(data.receipt && { receiptBuyer: request.headers.get('X-Receipt-Buyer') ?? '' }),
    });
  });
