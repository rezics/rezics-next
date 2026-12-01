import { expect } from 'bun:test';
import { documentText } from '@rezics/document';
import type { Page } from 'playwright';
import { nativeTest } from './lifecycle.ts';
import { startNativePurchasesFixture } from './native-purchases-fixture.ts';
import { bundledWebFixtureTimeoutMs } from './stack.ts';

async function visit(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

async function readPrivateRecord<T>(response: Response): Promise<T> {
  expect(response.status, response.url).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return (await response.json()) as T;
}

async function waitForBuyerRecord<T>(label: string, read: () => Promise<T | undefined>): Promise<T> {
  const deadline = Date.now() + 30_000;
  do {
    const ready = await read();
    if (ready !== undefined) return ready;
    await Bun.sleep(50);
  } while (Date.now() < deadline);
  throw new Error(`The native worker did not settle ${label}`);
}

nativeTest(
  'a buyer opens the exact paid Edition from the receipt and loses access after refund while its creator retains access',
  bundledWebFixtureTimeoutMs + 180_000,
  async () => {
    const fixture = await startNativePurchasesFixture();
    try {
      const { stack, auth, stripe, edition, offer } = fixture;
      const creator = await stack.authPersona('alice');
      const buyer = await stack.authPersona('bob');
      expect(buyer.accountId).not.toBe(creator.accountId);
      const editionPath = `/en/editions/${edition.contentEditionId}`;
      const editionUrl = new URL(editionPath, stack.web).href;
      const revisionPath = `/v1/contentEditions/${edition.contentEditionId}/revision`;
      const text = documentText(edition.body);
      expect(text).not.toBe('');
      const buyerSignIn = await auth.signIn('bob');
      expect((await buyerSignIn.response()).status()).toBe(200);
      const page = buyerSignIn.continueOnPage();
      page.setDefaultTimeout(25_000);
      const details = 'Edition details';
      const openReader = 'Open edition reader';
      async function expectConcealed(reader: Page) {
        expect(await reader.getByText(text, { exact: true }).count()).toBe(0);
        expect(await reader.getByText(details, { exact: true }).count()).toBe(0);
        expect(await reader.getByText(edition.revisionId, { exact: true }).count()).toBe(0);
        expect(await reader.getByText(edition.sha256, { exact: true }).count()).toBe(0);
      }

      expect((await stack.kernel(revisionPath, {}, 'bob')).status).toBe(404);
      await visit(page, editionUrl);
      await expectConcealed(page);

      // The existing provider fixture records Checkout and emits the signed delivery.
      await page.route('https://checkout.stripe.com/**', (route) => route.abort());
      await visit(page, new URL(`/en/offers/${offer.id}`, stack.web).href);
      await page.getByRole('heading', { name: offer.subjectTitle }).waitFor();
      const checkout = new URL('/checkout', stack.web);
      const createdResponse = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.origin === checkout.origin && url.pathname === checkout.pathname && response.request().method() === 'POST'
        );
      });
      await page.getByRole('button', { name: /buy/i }).click();
      const created = await createdResponse;
      expect(created.status()).toBe(200);
      const { checkoutUrl } = (await created.json()) as { checkoutUrl: string };
      const providerUrl = new URL(checkoutUrl);
      expect(providerUrl.origin).toBe('https://checkout.stripe.com');
      const sessionId = providerUrl.pathname.split('/').at(-1);
      const session = sessionId ? stripe.sessions.get(sessionId) : undefined;
      const orderId = session?.client_reference_id;
      if (!sessionId || !orderId) throw new Error('Checkout did not return a native provider Session and order');
      expect(await fixture.orderFor(orderId, 'bob')).toMatchObject({
        id: orderId,
        offerId: offer.id,
        sessionId,
        settlement: 'pending',
      });
      const orderPath = `/v1/orders/${orderId}`;
      const orderUrl = new URL(`/en/orders/${orderId}`, stack.web).href;
      const readOrder = async () =>
        (
          await readPrivateRecord<{
            order: { id: string; settlement: string; entitlementId: string | null; contentEdition: unknown };
          }>(await stack.kernel(orderPath, {}, 'bob'))
        ).order;

      await stripe.pay(sessionId);
      expect((await fixture.deliver(await stripe.event('checkout.session.completed', sessionId))).status).toBe(200);
      const paid = await waitForBuyerRecord('the Checkout order', async () => {
        const order = await readOrder();
        return order.settlement === 'paid' && order.entitlementId ? order : undefined;
      });
      expect(paid).toMatchObject({
        id: orderId,
        contentEdition: {
          benefit: {
            kind: 'content-edition',
            action: 'edition:read',
            resource: { id: edition.contentEditionId },
            version: { revisionId: edition.revisionId, sha256: edition.sha256 },
          },
        },
      });

      await visit(page, orderUrl);
      await page.getByRole('link', { name: openReader }).click();
      await page.waitForURL((url) => url.pathname === editionPath);
      await page.getByText(text, { exact: true }).waitFor();
      await page.getByText(details, { exact: true }).click();
      await page.getByText(edition.revisionId, { exact: true }).waitFor();
      await page.getByText(edition.sha256, { exact: true }).waitFor();

      const outsider = await auth.signIn('outsider');
      expect((await outsider.response()).status()).toBe(200);
      const anonymous = await auth.context('anonymous');
      const outsiderPage = outsider.continueOnPage();
      const anonymousPage = await anonymous.newPage();
      expect((await stack.kernel(revisionPath, {}, 'outsider')).status).toBe(404);
      expect((await stack.kernel(revisionPath)).status).toBe(401);
      for (const other of [outsiderPage, anonymousPage]) {
        other.setDefaultTimeout(25_000);
        await visit(other, editionUrl);
        await expectConcealed(other);
      }

      const refund = stripe.refundRemaining(sessionId, 'remaining');
      expect((await fixture.deliver(await stripe.event('refund.created', refund.id))).status).toBe(200);
      const entitlementPath = `/v1/entitlements/${paid.entitlementId}`;
      const revoked = await waitForBuyerRecord('the refund entitlement', async () => {
        const { entitlement } = await readPrivateRecord<{
          entitlement: { orderId: string; active: boolean; revokeReason: string | null };
        }>(await stack.kernel(entitlementPath, {}, 'bob'));
        return entitlement.active === false ? entitlement : undefined;
      });
      expect(revoked).toMatchObject({ orderId, active: false, revokeReason: 'refund' });
      expect(await readOrder()).toMatchObject({
        id: orderId,
        settlement: 'paid',
        entitlementId: paid.entitlementId,
        contentEdition: paid.contentEdition,
      });
      expect((await stack.kernel(revisionPath, {}, 'bob')).status).toBe(404);
      expect(await readPrivateRecord(await stack.kernel(revisionPath, {}, 'alice'))).toMatchObject({
        editionId: edition.contentEditionId,
        revisionId: edition.revisionId,
        sha256: edition.sha256,
        body: edition.body,
      });

      await visit(page, orderUrl);
      await page.getByRole('heading', { name: 'Receipt' }).waitFor();
      await page.getByText('Revoked', { exact: true }).waitFor();
      expect(await page.getByRole('link', { name: openReader }).count()).toBe(0);
      await visit(page, editionUrl);
      await expectConcealed(page);

      const creatorSignIn = await auth.signIn('alice');
      expect((await creatorSignIn.response()).status()).toBe(200);
      const creatorPage = creatorSignIn.continueOnPage();
      creatorPage.setDefaultTimeout(25_000);
      await visit(creatorPage, editionUrl);
      await creatorPage.getByText(text, { exact: true }).waitFor();
    } finally {
      await fixture.close();
    }
  },
);
