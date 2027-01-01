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
    case 'support': {
      const { key: _, ...input } = command;
      return shop.orders.post(input, options);
    }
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
  // Shop is mounted under wallet:read. Use one exact balance to learn the asset scale,
  // including assets outside the current wallet page. Do not forward any balance here.
  async function currency(assetId: string) {
    const result = await client.economy.wallets({ assetId }).get({ fetch });
    if ([401, 403].includes(result.status)) return { kind: 'denied' } as const;
    if (result.error || !result.data || result.data.asset.id !== assetId) return null;
    return { assetId, scale: result.data.asset.scale };
  }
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
      if (result.error || !result.data) return failure(result.status);
      const terms = await currency(result.data.assetId);
      if (terms && 'kind' in terms) return terms;
      return terms ? { kind: 'subscriptions', page: { ...result.data, ...terms } } : { kind: 'unavailable' };
    }
    if (request.kind === 'benefit') {
      const { kind: _, ...input } = request;
      const result = await shop.benefit.post(input, { fetch });
      return !result.error && result.data ? { kind: 'file', chunk: result.data } : failure(result.status);
    }
    if (request.kind === 'submissions') {
      const result = await shop.submissions.get({ query: request.before ? { before: request.before } : {}, fetch });
      if (result.error || !result.data) return failure(result.status);
      const first = result.data.submissions[0];
      const terms = first ? await currency(first.assetId) : null;
      if (terms && 'kind' in terms) return terms;
      return { kind: 'submissions', page: { ...result.data, currency: terms } };
    }
    if (request.kind === 'publish') {
      const result = await shop.submissions.post(request.command, { fetch });
      return !result.error && result.data ? { kind: 'submission', submission: result.data } : failure(result.status);
    }
    if (request.kind === 'page') {
      if (request.orderId && (request.seller || request.before)) return { kind: 'rejected' };
      const query = request.before ? { before: request.before } : {};
      const result = request.seller
        ? await shop.sales.get({ query, fetch })
        : await shop.get({
            query: request.orderId ? { orderId: request.orderId } : query,
            fetch,
          });
      if (result.error || !result.data) return failure(result.status);
      const terms = await currency(result.data.assetId);
      if (terms && 'kind' in terms) return terms;
      return terms ? { kind: 'page', page: { ...result.data, ...terms } } : { kind: 'unavailable' };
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
