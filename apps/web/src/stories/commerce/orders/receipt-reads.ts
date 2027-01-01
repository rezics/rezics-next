import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { storyAccountId, storyViewerId } from '../../../kernel/fake/identities';
import paid from '../../../kernel/recorded/order-paid.json';
import { preparePurchasedReader } from '../entitlements/purchased-reader';

const { id, offerId, entitlementId } = paid.order;
export const receiptPath = `/v1/orders/${id}`;
export const statusPath = `/orders/${id}/status`;
export const accessPath = `/v1/entitlements/${entitlementId}`;

/** One synthetic receipt. Only a fresh detail read can disclose the existing edition access record. */
export async function simulateReceiptReads(outcome: 'pending' | 'paid', preparing = false) {
  const release = await preparePurchasedReader();
  const releaseRequests = prepareStoryServerRequests();
  const previous = window.fetch;
  const requests: string[] = [];
  const status = Promise.withResolvers<void>();
  const access = Promise.withResolvers<void>();
  let confirmed = false;
  const fixture = (async (input, init) => {
    const { origin, pathname } = new URL(input instanceof Request ? input.url : String(input), location.href);
    const poll = origin === location.origin && pathname === statusPath;
    const record = origin === storyKernelOrigin && (pathname === receiptPath || pathname === accessPath);
    if (!poll && !record) return previous(input, init);
    const request = new Request(input, init);
    requests.push(`${request.method} ${pathname}`);
    if (request.method !== 'GET' || storyAccountId() !== storyViewerId) return new Response(null, { status: 404 });
    if (poll) {
      if (request.headers.get('X-Receipt-Buyer') !== storyViewerId) return new Response(null, { status: 404 });
      await status.promise;
      confirmed = outcome === 'paid';
      // The status response has no grant, reader address or receipt amounts.
      return Response.json({ id, offerId, settlement: outcome, ...(confirmed && { entitlementId }) });
    }
    if (!request.headers.has('authorization')) return new Response(null, { status: 404 });
    if (pathname === accessPath) {
      if (!confirmed) return new Response(null, { status: 404 });
      await access.promise;
      if (preparing) {
        preparing = false;
        return new Response(null, { status: 202 });
      }
      return previous(input, init);
    }
    const response = await previous(input, init);
    if (!response.ok) return response;
    const { order } = (await response.json()) as { order: typeof paid.order };
    return Response.json({
      order: {
        ...order,
        checkoutUrl: null,
        checkoutExpiresAt: null,
        ...(!confirmed && { settlement: 'pending', entitlementId: null, amountTaxMinor: null, recordedCharge: null }),
      },
    });
  }) as typeof window.fetch;
  window.fetch = fixture;
  return {
    requests,
    answerStatus: status.resolve,
    answerAccess: access.resolve,
    release() {
      status.resolve();
      access.resolve();
      if (window.fetch === fixture) window.fetch = previous;
      releaseRequests();
      release();
    },
  };
}

/** Compress the receipt's two-second intervals for this play only. The page owns the stop condition. */
export async function withShortPolls(check: () => Promise<void>) {
  const schedule = window.setTimeout;
  const shortened = new Proxy(schedule, {
    apply(target, self, args) {
      if (args[1] === 2_000) args[1] = 0;
      return Reflect.apply(target, self, args);
    },
  });
  window.setTimeout = shortened;
  try {
    await check();
  } finally {
    if (window.setTimeout === shortened) window.setTimeout = schedule;
  }
}
