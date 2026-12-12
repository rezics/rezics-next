import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactNode } from 'react';
import { OrderPage } from '../../../checkout/order-page';
import type { CurrentEntitlement, OrderPageData } from '../../../checkout/order';
import { subjectCover } from '../../../checkout/subject-cover';
import paidRecording from '../../../kernel/recorded/order-paid.json';
import pendingRecording from '../../../kernel/recorded/order-pending.json';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { ReconciliationSender } from '../../../checkout/order-reconcile';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import {
  prepareMappedOffer,
  receiptStoryMoney,
  setMappedCheckoutStory,
  setReceiptMoneyStory,
} from '../../../kernel/fake/checkout';
import { setEntitlementStoryMode } from '../../../kernel/fake/entitlements';
import { AppShell } from '../../../shell/shell';
import {
  PageStory,
  PatternStory,
  pagePaths,
  pageReady,
  orderCanceledReady,
  orderFailedReady,
  orderPaidReady,
  orderPendingReady,
} from '../../page';

const meta = {
  title: 'Commerce/Orders/Order Receipt',
  id: 'pages-commerce-order',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function orderMain(canvasElement: HTMLElement) {
  await pageReady({ canvasElement });
  return within(within(canvasElement).getByRole('main'));
}
async function receiptDetails(canvasElement: HTMLElement, id: string, taxCode?: string) {
  const canvas = await orderMain(canvasElement);
  // Admission can replace the initial receipt. Activate each mounted summary at most once.
  let activated: HTMLElement | undefined;
  await waitFor(async () => {
    const summary = canvas.getByText(m.order_technical_details(), { selector: 'summary' });
    const details = summary.closest('details')!;
    const reference = within(details).getByText(id);
    if (activated !== summary) {
      await expect(details).not.toHaveAttribute('open');
      await expect(reference).not.toBeVisible();
      summary.focus();
      await expect(summary).toHaveFocus();
      // Synthetic key events cannot invoke a browser's native summary activation.
      activated = summary;
      await userEvent.click(summary);
    }
    await expect(details).toBeInTheDocument();
    await expect(details).toHaveAttribute('open');
    await expect(reference).toBeVisible();
    if (taxCode) await expect(within(details).getByText(taxCode)).toBeVisible();
  });
}

export const Paid: Story = {
  name: 'Paid Receipt',
  tags: ['interaction'],
  async play(context) {
    await orderPaidReady(context);
    const main = await orderMain(context.canvasElement);
    await expect(await main.findByRole('link', { name: m.nav_orders() })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders`,
    );
    await expect(main.getByRole('link', { name: m.entitlements_detail_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements/${paidRecording.order.entitlementId}`,
    );
    main.getByRole('link', { name: m.order_back() }).focus();
    await userEvent.tab();
    await expect(main.getByText(m.order_technical_details(), { selector: 'summary' })).toHaveFocus();
    await receiptDetails(context.canvasElement, paidRecording.order.id);
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-paid']} />,
};
export const Pending: Story = {
  name: 'Payment Still Processing',
  tags: ['interaction'],
  async play(context) {
    await orderPendingReady(context);
    await expect(within(context.canvasElement).queryByText(m.order_paid_total())).toBeNull();
    await receiptDetails(context.canvasElement, pendingRecording.order.id);
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-pending']} />,
};
export const Failed: Story = {
  name: 'Payment Failed',
  play: orderFailedReady,
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-failed']} />,
};
export const FailedAfterReturn: Story = {
  name: 'Checkout Return with Payment Failed',
  beforeEach: prepareMappedOffer,
  play: orderFailedReady,
  render: () => <PageStory visitor="Signed In" path={`${pagePaths['order-failed']}?checkout=success`} />,
};
export const Canceled: Story = {
  name: 'Checkout Canceled',
  play: orderCanceledReady,
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-canceled']} />,
};

// Contract-shaped component examples in the shared AppShell frame; these remain pattern evidence
// and do not establish current native authority or actual-route recordings.
function currentOrder(entitlement: CurrentEntitlement): OrderPageData {
  const order = paidRecording.order;
  return {
    ...order,
    settlement: 'paid',
    entitlement,
    money: receiptStoryMoney,
    subject: subjectCover(getLocale(), order.targetSubjectId, order.title, order.subject),
  };
}
function OrderPattern({ id, children }: { id: string; children: ReactNode }) {
  return (
    <PatternStory visitor="Signed In" path={`/orders/${id}`}>
      <AppShell>{children}</AppShell>
    </PatternStory>
  );
}
function CurrentReceipt({ entitlement }: { entitlement: CurrentEntitlement }) {
  const order = currentOrder(entitlement);
  return (
    <OrderPattern id={order.id}>
      <OrderPage order={{ ...order, ...(entitlement.kind === 'none' ? { entitlementId: null } : {}) }} />
    </OrderPattern>
  );
}
function currentReceiptReady(label: () => string) {
  return async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = await orderMain(canvasElement);
    await canvas.findByRole('heading', { name: m.order_paid(), level: 1 });
    await canvas.findByText(label());
    await canvas.findByText(m.order_paid_total());
    await receiptDetails(canvasElement, paidRecording.order.id, receiptStoryMoney.taxCode!);
  };
}
export const Active: Story = {
  name: 'Buyer, current active access (component)',
  render: () => <CurrentReceipt entitlement={{ kind: 'current', active: true }} />,
  play: currentReceiptReady(() => m.order_entitlement_active()),
};
export const Refunded: Story = {
  name: 'Buyer, paid receipt with revoked access (component)',
  render: () => <CurrentReceipt entitlement={{ kind: 'current', active: false }} />,
  play: currentReceiptReady(() => m.order_entitlement_revoked()),
};
export const AccessUnavailable: Story = {
  name: 'Buyer, current access unavailable (component)',
  render: () => <CurrentReceipt entitlement={{ kind: 'unavailable' }} />,
  play: currentReceiptReady(() => m.order_entitlement_unavailable()),
};
export const NoEntitlement: Story = {
  name: 'Buyer, no entitlement (component)',
  render: () => <CurrentReceipt entitlement={{ kind: 'none' }} />,
  play: currentReceiptReady(() => m.orders_entitlement_none()),
};
export const AccessRefresh: Story = {
  name: 'Buyer, payment confirmed and current access needs refresh (component)',
  render: () => <CurrentReceipt entitlement={{ kind: 'refresh' }} />,
  play: currentReceiptReady(() => m.order_entitlement_refresh()),
};

export const RecordedCharge: Story = {
  name: 'Buyer, recorded charge (constructed amounts)',
  beforeEach() {
    setReceiptMoneyStory(true);
    return () => setReceiptMoneyStory(false);
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-paid']} />,
  async play(context) {
    await orderPaidReady(context);
    await within(context.canvasElement).findByText(m.order_recorded_tax());
    await receiptDetails(context.canvasElement, paidRecording.order.id, receiptStoryMoney.taxCode!);
  },
};

export const LongReceiptUnavailableAccess: Story = {
  name: 'Buyer, long receipt and unavailable access (component)',
  render: () => {
    const order = currentOrder({ kind: 'unavailable' });
    const title =
      'A reader’s annotated edition with translations, illustrations and extensive historical notes — '.repeat(3);
    return (
      <OrderPattern id={order.id}>
        <OrderPage
          order={{
            ...order,
            subject: { ...order.subject, subject: { ...order.subject.subject, title } },
          }}
        />
      </OrderPattern>
    );
  },
  async play(context) {
    const canvas = await orderMain(context.canvasElement);
    await canvas.findByRole('heading', { name: m.order_paid(), level: 1 });
    await canvas.findByText(m.order_entitlement_unavailable());
    const summary = () => canvas.getByText(m.literary_reader_read_more()).closest('summary')!;
    const observeTitle = (open: boolean, activate = false) =>
      waitFor(async () => {
        // The receipt can replace its read episode as viewer authority settles.
        const control = summary();
        if (activate && control.parentElement?.hasAttribute('open') !== open) await userEvent.click(control);
        const trigger = summary();
        const details = trigger.parentElement!;
        const preview = details.previousElementSibling!;
        const full = details.querySelector('p')!;
        await expect(trigger).toHaveAccessibleName(
          open ? m.literary_reader_show_less() : m.literary_reader_read_more(),
        );
        if (open) {
          await expect(preview).not.toBeVisible();
          await expect(full).toBeVisible();
        } else {
          await expect(preview).toBeVisible();
          await expect(full).not.toBeVisible();
        }
      });

    await observeTitle(false);
    await observeTitle(true, true);
    await observeTitle(false, true);
  },
};

export const UnknownSettlement: Story = {
  name: 'Buyer, unknown payment and unavailable access (component)',
  render: () => {
    const order = pendingRecording.order;
    return (
      <OrderPattern id={order.id}>
        <OrderPage
          order={{
            ...order,
            settlement: 'unknown',
            entitlement: { kind: 'unavailable' },
            money: receiptStoryMoney,
            canUseBenefit: false,
            subject: subjectCover(getLocale(), order.targetSubjectId, order.title, order.subject),
          }}
        />
      </OrderPattern>
    );
  },
  async play({ canvasElement }) {
    const canvas = await orderMain(canvasElement);
    await canvas.findByRole('heading', { name: m.rw_buyer_payment_unknown(), level: 1 });
    await canvas.findByText(m.order_confirming());
    await canvas.findByText(m.order_entitlement_unavailable());
    await expect(canvas.queryByText(m.order_paid_total())).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
    await receiptDetails(canvasElement, pendingRecording.order.id, receiptStoryMoney.taxCode!);
  },
};

export const RecordedMoneyUnavailable: Story = {
  name: 'Buyer, paid with unrecorded amounts (component)',
  render: () => {
    const order = currentOrder({ kind: 'unavailable' });
    delete order.money;
    return (
      <OrderPattern id={order.id}>
        <OrderPage order={order} />
      </OrderPattern>
    );
  },
  async play({ canvasElement }) {
    const canvas = await orderMain(canvasElement);
    await canvas.findByRole('heading', { name: m.order_paid(), level: 1 });
    await canvas.findByText(m.order_paid_total_unavailable());
    await canvas.findByText(m.order_tax_unavailable());
    await canvas.findByText(m.order_entitlement_unavailable());
    await receiptDetails(canvasElement, paidRecording.order.id);
  },
};

export const MappedCurrentUse: Story = {
  name: 'Buyer, current fixed edition use (constructed responses)',
  beforeEach() {
    setMappedCheckoutStory(true);
    setEntitlementStoryMode('mapped');
    return () => {
      setMappedCheckoutStory(false);
      setEntitlementStoryMode('active');
    };
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-paid']} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: m.benefit_open_reader() });
    await canvas.findByText(m.order_entitlement_active());
  },
};

export const MappedRefundedPage: Story = {
  name: 'Buyer, paid receipt with refunded access (constructed responses)',
  beforeEach() {
    setMappedCheckoutStory(true);
    setEntitlementStoryMode('mapped-refunded');
    return () => {
      setMappedCheckoutStory(false);
      setEntitlementStoryMode('active');
    };
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-paid']} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.order_paid(), level: 1 });
    await canvas.findByText(m.order_entitlement_revoked());
    await userEvent.click(await canvas.findByRole('link', { name: m.entitlements_detail_heading() }));
    await canvas.findByText(m.entitlements_refund_consequence());
    await expect(canvas.getByRole('link', { name: m.order_receipt() })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders/${paidRecording.order.id}`,
    );
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};

function ReconciliationPreview({ send }: { send: ReconciliationSender }) {
  const order = pendingRecording.order;
  return (
    <OrderPattern id={order.id}>
      <OrderPage
        order={{
          ...order,
          settlement: 'pending',
          canReconcile: true,
          entitlement: { kind: 'none' },
          subject: subjectCover(getLocale(), order.targetSubjectId, order.title, order.subject),
        }}
        reconcile={send}
      />
    </OrderPattern>
  );
}

// These operation-shaped component examples preserve the recorded pending order;
// their queued response establishes neither payment nor benefit authority.
// Refunded, long-receipt, unknown settlement/money, current-access and reconciliation
// actual-route cases wait on Commerce producer-owned matching responses.
export const ReconciliationQueued: Story = {
  name: 'Queue a Payment Status Check',
  tags: ['interaction'],
  render: () => (
    <ReconciliationPreview send={async ({ orderId }) => ({ kind: 'queued', orderId, reconciliation: 'queued' })} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = await orderMain(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.order_reconcile_action() }));
    await canvas.findByText(m.order_reconcile_queued());
    expect(canvas.queryByText(m.order_paid())).toBeNull();
  },
};
export const ReconciliationUnavailable: Story = {
  name: 'Payment Status Check Unavailable',
  tags: ['interaction'],
  render: () => <ReconciliationPreview send={async () => ({ kind: 'unavailable' })} />,
  play: async ({ canvasElement }) => {
    const canvas = await orderMain(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.order_reconcile_action() }));
    await canvas.findByText(m.order_reconcile_unavailable());
  },
};
export const ReconciliationDenied: Story = {
  name: 'Permission Changed During a Status Check',
  tags: ['interaction'],
  render: () => <ReconciliationPreview send={async () => ({ kind: 'denied' })} />,
  play: async ({ canvasElement }) => {
    const canvas = await orderMain(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.order_reconcile_action() }));
    await canvas.findByText(m.order_reconcile_denied());
  },
};
export const ReconciliationRetry: Story = {
  name: 'Retry a Lost Status Check Response',
  tags: ['interaction'],
  render: () => {
    let first = true;
    return (
      <ReconciliationPreview
        send={async ({ orderId }) => {
          if (first) {
            first = false;
            throw new Error('Response lost');
          }
          return { kind: 'queued', orderId, reconciliation: 'queued' };
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = await orderMain(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.order_reconcile_action() }));
    await canvas.findByText(m.order_reconcile_error());
    await userEvent.click(await canvas.findByRole('button', { name: m.order_reconcile_retry() }));
    await canvas.findByText(m.order_reconcile_queued());
  },
};

export const MappedFixedEdition: Story = {
  name: 'Buyer, paid fixed edition and access record',
  beforeEach() {
    setMappedCheckoutStory(true);
    return () => setMappedCheckoutStory(false);
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths['order-paid']} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.benefit_heading() });
    const link = await canvas.findByRole('link', { name: m.entitlements_detail_heading() });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/entitlements/${paidRecording.order.entitlementId}`);
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};
