import { historyCursor } from '../../../kernel/fake/commerce-history';
import { showIssues } from '../../../kernel/fake/checkout';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { OrdersPage } from '../../../checkout/orders-page';
import type { BuyerOrder, BuyerOrderPage } from '../../../checkout/orders';
import { compareSimilarPurchases, prepareSimilarPurchases } from '../entitlements/purchased-reader';
import { setEntitlementStoryMode } from '../../../kernel/fake/entitlements';
import { receiptStoryMoney, setReceiptMoneyStory, showOrderAttempts } from '../../../kernel/fake/checkout';
import paid from '../../../kernel/recorded/order-paid.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PendingPage } from '../../../shell/pending';
import { ErrorPage } from '../../../shell/route-state';
import { PageStory, orderPaidReady } from '../../page';

const meta = {
  title: 'Commerce/Orders/Order History',
  id: 'pages-commerce-orders',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Open a paid receipt from Your Orders, then check the purchase it unlocked. Similar Purchases compares three orders for the same title. The other cases isolate how the history page presents empty windows, unknown facts and independent recovery links.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function pageLink(position: number | string) {
  return [
    ...(typeof position === 'number'
      ? [
          position === 1 ? m.search_window_previous() : m.search_window_next(),
          m.library_window_number({ page: position }),
        ]
      : [position]),
    m.orders_pagination(),
  ].join(' · ');
}

const order: BuyerOrder = {
  ...paid.order,
  ...receiptStoryMoney,
  settlement: 'paid',
  offerRevision: 1,
  contentEdition: null,
  contentPost: null,
};
const next = 'story-signed/+?=next&recorded';
function OrdersStory({
  page,
  continuation = false,
  previous,
}: {
  page: BuyerOrderPage;
  continuation?: boolean;
  previous?: string;
}) {
  return (
    <main className="min-h-screen min-w-0 bg-background p-4 sm:p-8">
      <OrdersPage
        page={page}
        locale={getLocale()}
        history={continuation ? { ordersCursor: 'story-signed-current' } : {}}
        navigation={previous ? { trail: { page: null, prior: [previous] }, move: () => {} } : undefined}
      />
    </main>
  );
}

export const History: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Paid Order with a Next Page',
  render: () => <OrdersStory page={{ orders: [order], next }} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: m.orders_heading() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: new RegExp(order.title) })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders/${order.id}`,
    );
    await expect(canvas.getByText(m.orders_status_paid(), { exact: true })).toBeVisible();
    await expect(canvas.getByRole('link', { name: pageLink(2) })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders?cursor=${encodeURIComponent(next)}`,
    );
    await expect(canvas.queryByRole('link', { name: pageLink(m.library_collections_first_page()) })).toBeNull();
  },
};
function prepareOrderHistory() {
  setReceiptMoneyStory(true);
  setEntitlementStoryMode('mapped');
  const end = showOrderAttempts();
  return () => {
    end();
    setEntitlementStoryMode('active');
    setReceiptMoneyStory(false);
  };
}

export const YourOrders: Story = {
  name: 'Find a paid order among failed and pending payments',
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path="/orders" prepareFixture={prepareOrderHistory} />
  ),
};

export const InspectReceiptAndReturn: Story = {
  ...YourOrders,
  name: 'Open a Receipt and Return',
  tags: ['!dev', 'interaction'],
  async play(context) {
    const canvas = within(context.canvasElement);
    const rows = await within(await canvas.findByRole('main')).findAllByRole('listitem');
    const paidRow = rows.find((row) => row.dataset.orderId === paid.order.id);
    await expect(paidRow).toBeDefined();
    const link = within(paidRow!).getByRole('link');
    await expect(link.getAttribute('aria-label')).toContain(m.orders_status_paid());
    await expect(link.getAttribute('aria-label')).toContain(order.title);
    link.focus();
    await userEvent.keyboard('{Enter}');
    await orderPaidReady(context);
    const main = within(canvas.getByRole('main'));
    await expect(main.getByText(order.title, { exact: true })).toBeVisible();
    await expect(main.getByRole('link', { name: m.entitlements_detail_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements/${paid.order.entitlementId}`,
    );
    await userEvent.click(main.getByRole('link', { name: m.nav_orders() }));
    await expect(await canvas.findByRole('heading', { name: m.orders_heading(), level: 1 })).toBeVisible();
    const returned = await canvas.findByRole('link', { name: new RegExp(order.title) });
    await expect(returned).toHaveFocus();
    for (const status of [m.orders_status_failed(), m.orders_status_paid(), m.orders_status_pending()]) {
      await expect(canvas.getByText(status, { exact: true })).toBeVisible();
    }
  },
};

export const FirstPageEmpty: Story = {
  render: () => <OrdersStory page={{ orders: [], next: null }} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.orders_empty())).toBeVisible();
    await expect(canvas.queryByRole('navigation', { name: m.orders_pagination() })).toBeNull();
  },
};
export const LaterPageEmpty: Story = {
  render: () => <OrdersStory page={{ orders: [], next: null }} continuation previous="supplied-previous/+?=" />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.orders_page_empty())).toBeVisible();
    await expect(canvas.queryByText(m.orders_empty())).toBeNull();
    await expect(canvas.getByRole('link', { name: pageLink(m.library_collections_first_page()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders`,
    );
    await expect(canvas.getByRole('link', { name: pageLink(m.prq_previous()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders?cursor=${encodeURIComponent('supplied-previous/+?=')}`,
    );
    await expect(canvas.queryByRole('link', { name: pageLink(m.prq_next()) })).toBeNull();
  },
};
export const LaterPageEmptyWithNext: Story = {
  name: 'No Orders on This Page with More Results',
  render: () => <OrdersStory page={{ orders: [], next }} continuation />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.orders_page_empty())).toBeVisible();
    await expect(canvas.getByRole('link', { name: pageLink(m.library_collections_first_page()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders`,
    );
    await expect(canvas.getByRole('link', { name: pageLink(m.prq_next()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders?cursor=${encodeURIComponent(next)}`,
    );
  },
};
export const LongTitlesWithContinuation: Story = {
  name: 'Open an older order page from a saved link',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      prepareFixture={showIssues}
      path={`/orders?cursor=${encodeURIComponent(historyCursor('orders', 8))}`}
    />
  ),
};
export const UnknownSettlementAndMoney: Story = {
  render: () => (
    <OrdersStory
      page={{
        orders: [
          {
            ...order,
            settlement: 'unknown',
            entitlementId: null,
            moneyUnit: null,
            taxBehavior: null,
          },
        ],
        next: null,
      }}
    />
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.rw_buyer_payment_unknown(), { exact: true })).toBeVisible();
    await expect(
      canvas.getByText(
        m.money_raw_minor_unknown_unit({
          amount: String(order.unitAmountMinor),
          currency: order.currency.toUpperCase(),
        }),
      ),
    ).toBeVisible();
    await expect(canvas.getByText(m.orders_entitlement_pending())).toBeVisible();
  },
};
export const Unavailable: Story = {
  render: () => (
    <main className="p-4 sm:p-8">
      <ErrorPage />
    </main>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.error_message())).toBeVisible();
    await expect(canvas.queryByText(m.orders_empty())).toBeNull();
  },
};
export const UnknownViewer: Story = {
  render: () => (
    <main>
      <PendingPage />
    </main>
  ),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    await expect(within(canvasElement).queryByText(m.orders_empty())).toBeNull();
  },
};

export const SimilarPurchases: Story = {
  beforeEach: prepareSimilarPurchases,
  play: compareSimilarPurchases,
  render: () => <PageStory visitor="Signed In" credentialMode="session" path="/orders" />,
};

export const OlderIssues: Story = {
  name: 'Find a purchase in a monthly series',
  render: () => <PageStory visitor="Signed In" credentialMode="session" prepareFixture={showIssues} path="/orders" />,
};

export const ReturnToRetainedOrder: Story = {
  ...OlderIssues,
  name: 'Return to a receipt after page two leaves history',
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const pages = () => within(canvas.getByRole('navigation', { name: m.orders_pagination() }));
    const current = (page: number) => pages().getByRole('status', { name: m.library_window_number({ page }) });
    const receipt = () => canvasElement.querySelector('[data-order-row]')?.getAttribute('data-order-id');
    await canvas.findByRole('navigation', { name: m.orders_pagination() });
    let earlier: string | undefined | null;
    for (let page = 2; page <= 11; page++) {
      await userEvent.click(pages().getByRole('link', { name: pageLink(page) }));
      await waitFor(() => expect(current(page)).toBeVisible());
      if (page === 6) earlier = receipt();
    }
    await userEvent.click(pages().getByRole('button'));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const input = dialog.getByRole('textbox');
    await userEvent.type(input, '2{Enter}');
    await expect(dialog.getByRole('alert')).toBeVisible();
    await userEvent.clear(input);
    await userEvent.type(input, '6{Enter}');
    await waitFor(() => expect(current(6)).toBeVisible());
    await expect(earlier).toBeTruthy();
    await expect(receipt()).toBe(earlier);
    await expect(canvas.getByRole('heading', { level: 1, name: m.orders_heading() })).toHaveFocus();
  },
};
