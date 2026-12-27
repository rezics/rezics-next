import { env } from '../../../../.storybook/cloudflare-workers';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests, requestForStory, storyAccountId } from '../../../../.storybook/react-start';
import { startCheckout } from '../../../checkout/start';
import { receiptStoryMoney } from '../../../kernel/fake/checkout';
import { storyViewerId } from '../../../kernel/fake/identities';
import { purchaseSubject } from '../../../kernel/fake/purchase-subject';
import { subjectOfferFixture } from '../../../kernel/fake/subject-offers';
import pending from '../../../kernel/recorded/order-pending.json';
import { sessionSubject } from '../../../session/request';

const { id: offerId, revision, ...terms } = subjectOfferFixture;
const { id, createdAt, subject } = pending.order;
const status = {
  id,
  offerId,
  createdAt,
  settlement: 'unknown',
  checkoutUrl: null,
  checkoutExpiresAt: null,
  entitlementId: null,
};
// The historical receipt examples have different amounts. Capture this offer and no charge.
const receipt = purchaseSubject({
  ...terms,
  ...status,
  subject,
  taxCode: receiptStoryMoney.taxCode,
  amountTaxMinor: null,
  recordedCharge: null,
  recordedPresentment: null,
});
// Create and read use different DTOs but both capture the browsable Subject's identity.
const { moneyUnit, taxBehavior, contentEdition, contentPost } = receipt;
const order = { ...status, moneyUnit, taxBehavior, contentEdition, contentPost };

export function simulateLostReply() {
  const release = prepareStoryServerRequests();
  const previous = window.fetch;
  const attempts: { buyer: string; key: string | null; body: unknown }[] = [];
  const handoffs: { buyer: string | undefined; destination: unknown }[] = [];
  const reads: string[] = [];
  let repriced = false;
  let accepted: string | undefined;
  let hold: Promise<void> | undefined;

  const recorded = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const { origin, pathname } = url;
    if (origin === location.origin && pathname === '/checkout') {
      const headers = new Headers(init?.headers);
      headers.set('origin', origin);
      const request = requestForStory(input, { ...init, headers });
      if (request.method !== 'POST') return new Response(null, { status: 405 });
      const response = await startCheckout(request, env);
      if (!response.ok) return response;
      handoffs.push({ buyer: sessionSubject(request), destination: await response.clone().json() });
      // Lose only the first successful Web reply, after the simulated order exists.
      if (handoffs.length === 1) throw new TypeError('Checkout response lost');
      await hold;
      return response;
    }
    const buyer = storyAccountId();
    if (origin === location.origin && pathname === `/orders/${id}/status`)
      return accepted && buyer === storyViewerId
        ? Response.json({ id, offerId, settlement: order.settlement })
        : new Response(null, { status: 404 });
    if (origin !== storyKernelOrigin) return previous(input, init);
    if (pathname === '/v1/orders' || pathname === `/v1/orders/${id}`) {
      const request = new Request(input, init);
      const authorized = request.headers.has('authorization') && buyer === storyViewerId;
      if (pathname === '/v1/orders' && request.method === 'POST') {
        const key = request.headers.get('idempotency-key');
        const body = (await request.json()) as { offerId: string; expectedOfferRevision: number };
        attempts.push({ buyer, key, body });
        if (!authorized) return new Response(null, { status: 404 });
        const identity = JSON.stringify([buyer, key, body]);
        if (
          !key ||
          body.offerId !== offerId ||
          body.expectedOfferRevision !== revision ||
          (accepted && identity !== accepted)
        )
          return new Response(null, { status: 422 });
        accepted ??= identity;
        return Response.json({ order }, { status: 201, headers: { location: `/v1/orders/${id}` } });
      }
      if (pathname === `/v1/orders/${id}` && request.method === 'GET') {
        reads.push(pathname);
        if (!authorized || !accepted) return new Response(null, { status: 404 });
        return Response.json({ order: receipt });
      }
      return new Response(null, { status: 404 });
    }
    if (accepted && pathname === `/v1/offers/${offerId}`) {
      const response = await previous(input, init);
      const { offer } = (await response.json()) as { offer: typeof subjectOfferFixture };
      repriced = true;
      return Response.json({
        offer: { ...offer, revision: revision + 1, unitAmountMinor: terms.unitAmountMinor + 500 },
      });
    }
    return previous(input, init);
  }) as typeof window.fetch;
  window.fetch = recorded;
  return {
    attempts,
    handoffs,
    reads,
    repriced: () => repriced,
    holdRetry(until: Promise<void>) {
      hold = until;
    },
    release() {
      if (window.fetch === recorded) window.fetch = previous;
      release();
    },
  };
}
