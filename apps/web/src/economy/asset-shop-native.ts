import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { ShopCommand, ShopRequest, ShopResult } from './asset-shop';

function send(
  shop: KernelClient['assetShop'],
  command: ShopCommand,
  fetch: { cache: 'no-store'; redirect: 'manual'; signal?: AbortSignal },
) {
  const options = { headers: { 'idempotency-key': JSON.stringify(command.key) }, fetch };
  switch (command.kind) {
    case 'subscribe':
    case 'renew':
    case 'claim':
    case 'cancel': {
      const { key: _, ...input } = command;
      return shop.subscriptions.post(input, options);
    }
    case 'checkout':
      return shop.checkout.post(
        { ids: command.ids, quote: command.quote, acceptTerms: true, ...(command.code ? { code: command.code } : {}) },
        options,
      );
    case 'listing':
      return shop.listing.post(
        {
          id: command.id,
          stamp: command.stamp,
          price: command.price,
          active: command.active,
          ...(command.sale === undefined ? {} : { sale: command.sale }),
        },
        options,
      );
    case 'credit':
      return shop.credit.post(
        { kind: command.kind, orderId: command.orderId, revision: command.revision, units: command.units },
        options,
      );
    case 'refund':
    case 'settle':
      return shop.orders.post({ kind: command.kind, orderId: command.orderId, revision: command.revision }, options);
  }
}

export async function requestShop(
  client: KernelClient,
  request: ShopRequest,
  signal?: AbortSignal,
): Promise<ShopResult> {
  const shop = client.assetShop;
  const fetch = { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) } as const;
  const fallback = 'key' in request ? 'uncertain' : 'unavailable';
  function failure(status: number): ShopResult {
    if (status === 401 || status === 403) return { kind: 'denied' };
    if (status === 409 || status === 422) return { kind: 'conflict' };
    if (status === 400 || status === 404) return { kind: 'rejected' };
    return { kind: fallback };
  }
  try {
    if (request.kind === 'subscriptions') {
      const result = await shop.subscriptions.get({ query: request.before ? { before: request.before } : {}, fetch });
      return !result.error && result.data ? { kind: 'subscriptions', page: result.data } : failure(result.status);
    }
    if (request.kind === 'benefit') {
      const { kind: _, ...input } = request;
      const result = await shop.benefit.post(input, { fetch });
      return !result.error && result.data ? { kind: 'file', chunk: result.data } : failure(result.status);
    }
    if (request.kind === 'submissions') {
      const result = await shop.submissions.get({ query: request.before ? { before: request.before } : {}, fetch });
      return !result.error && result.data ? { kind: 'submissions', page: result.data } : failure(result.status);
    }
    if (request.kind === 'publish') {
      const result = await shop.submissions.post(request.command, { fetch });
      return !result.error && result.data ? { kind: 'submission', submission: result.data } : failure(result.status);
    }
    if (request.kind === 'page') {
      const route = request.seller ? shop.sales : shop;
      const result = await route.get({ query: request.before ? { before: request.before } : {}, fetch });
      return !result.error && result.data ? { kind: 'page', page: result.data } : failure(result.status);
    }
    if (request.kind === 'quote') {
      const result = await shop.quote.post(
        { ids: request.ids, ...(request.code ? { code: request.code } : {}) },
        { fetch },
      );
      return !result.error && result.data ? { kind: 'quote', quote: result.data } : failure(result.status);
    }
    if (request.kind === 'file') {
      const { orderId, sha256, offset } = request;
      const result = await shop.file.post({ orderId, sha256, offset }, { fetch });
      return !result.error && result.data ? { kind: 'file', chunk: result.data } : failure(result.status);
    }
    const result = await send(shop, request, fetch);
    return !result.error && result.data ? { kind: 'accepted', orders: result.data.orders } : failure(result.status);
  } catch (error) {
    return { kind: isPlatformClosedError(error) ? 'denied' : fallback };
  }
}
