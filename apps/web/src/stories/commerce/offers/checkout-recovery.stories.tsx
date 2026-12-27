import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { setStoryRequestContext, storySessionCsrfToken } from '../../../../.storybook/react-start';
import { UUID } from '../../../checkout/price';
import { storyViewerId } from '../../../kernel/fake/identities';
import { subjectOfferFixture } from '../../../kernel/fake/subject-offers';
import accounts from '../../../kernel/recorded/accounts.json';
import pending from '../../../kernel/recorded/order-pending.json';
import { m } from '../../../paraglide/messages.js';
import { sessionQuery } from '../../../session/query';
import { offerPageReady, pagePaths, PageStory, type PageStoryContext } from '../../page';
import { simulateLostReply } from './checkout-reply';

const meta = {
  title: 'Commerce/Offers/Checkout Recovery',
  id: 'pages-commerce-checkout-recovery',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function lostReply(stop: 'decision' | 'receipt' | 'account'): Story {
  let checkout: ReturnType<typeof simulateLostReply>;
  let visit: PageStoryContext;
  return {
    beforeEach() {
      checkout = simulateLostReply();
      return checkout.release;
    },
    render: () => (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        path={pagePaths.offer}
        onReady={(context) => {
          visit = context;
        }}
      />
    ),
    async play(context) {
      const { canvasElement } = context;
      await offerPageReady(context);
      const view = within(canvasElement);
      const key = canvasElement.querySelector('article')?.getAttribute('data-idempotency-key') ?? '';
      await expect(key).toMatch(UUID);
      const body = { offerId: subjectOfferFixture.id, expectedOfferRevision: subjectOfferFixture.revision };
      const request = { buyer: storyViewerId, key, body };
      const handoff = { buyer: storyViewerId, destination: { orderId: pending.order.id } };

      view.getByRole('button', { name: m.offer_buy() }).focus();
      await userEvent.keyboard('{Enter}');
      const note = await view.findByText(m.offer_retry_note());
      await expect(note.closest('[role="status"]')).toHaveFocus();
      await expect(view.queryByRole('button', { name: m.offer_buy() })).toBeNull();
      const retry = view.getByRole('button', { name: m.offer_retry() });
      await expect(retry).toBeEnabled();
      await expect(checkout.attempts).toEqual([request]);
      await expect(checkout.handoffs).toEqual([handoff]);
      await expect(checkout.reads).toEqual([]);
      if (stop === 'decision') return;

      if (stop === 'account') {
        const subject = accounts.accounts[0]!.id;
        setStoryRequestContext({ visitor: 'Signed In', url: visit.router.history.location.href, accountId: subject });
        visit.queryClient.setQueryData(sessionQuery.queryKey, {
          state: 'signed-in',
          subject,
          csrfToken: storySessionCsrfToken(),
        });
        await view.findByRole('button', { name: m.offer_buy() });
        await expect(view.queryByRole('button', { name: m.offer_retry() })).toBeNull();
        await expect(view.queryByText(m.offer_retry_note())).toBeNull();
        await expect(
          canvasElement.querySelector('main a[href*="/orders/"], main a[href*="/entitlements/"]'),
        ).toBeNull();
        await expect(checkout.attempts).toEqual([request]);
        await expect(checkout.reads).toEqual([]);
        return;
      }

      // A newer observed quote cannot change consent for the purchase already submitted.
      await visit.router.invalidate();
      await expect(checkout.repriced()).toBe(true);
      await expect(canvasElement.querySelector('article')).toHaveAttribute('data-idempotency-key', key);
      await expect(
        view.getByText(m.offer_terms_revision({ revision: String(body.expectedOfferRevision) })),
      ).toBeVisible();
      await userEvent.tab();
      await expect(retry).toHaveFocus();
      const reply = Promise.withResolvers<void>();
      checkout.holdRetry(reply.promise);
      try {
        await userEvent.keyboard('{Enter}');
        await view.findByText(m.offer_retrying());
        await expect(retry).toBeDisabled();
        await expect(view.queryByRole('button', { name: m.offer_buy() })).toBeNull();
        await waitFor(() => expect(checkout.handoffs).toEqual([handoff, handoff]));
      } finally {
        reply.resolve();
      }

      await view.findByRole('heading', { level: 1, name: m.rw_buyer_payment_unknown() });
      await expect(view.getByText(subjectOfferFixture.title)).toBeVisible();
      await expect(view.getByText(m.orders_entitlement_none())).toBeVisible();
      await expect(view.queryByText(m.order_paid_total())).toBeNull();
      await expect(view.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
      await expect(checkout.reads).toEqual([`/v1/orders/${pending.order.id}`]);
      await expect(checkout.attempts).toEqual([request, request]);
    },
  };
}

export const LostReply: Story = { ...lostReply('decision'), name: 'Buyer lost the checkout reply' };
export const RetrySamePurchase: Story = { ...lostReply('receipt'), tags: ['!dev', 'interaction'] };
export const ChangedBuyer: Story = { ...lostReply('account'), tags: ['!dev', 'interaction'] };
