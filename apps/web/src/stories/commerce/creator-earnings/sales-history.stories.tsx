import { visitedPageName } from '../../support/visited-page-name';
import { CreatorCommerceAccess } from '../../../checkout/creator-commerce-navigation';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, userEvent, waitFor } from 'storybook/test';
import { CreatorSalesPage } from '../../../checkout/creator-sales-page';
import { creatorSaleFixture, creatorSalesStoryPage, type CreatorSalesStory } from '../../../kernel/fake/creator-sales';
import { getLocale } from '../../../paraglide/runtime.js';
import { productName } from '../../../shell/product-navigation';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory, pageReady } from '../../page';

const meta = {
  title: 'Commerce/Creator Earnings/Sales History',
  id: 'pages-commerce-creator-sales',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Named Sales outcomes are constructed presentation examples in the shared app shell. They do not admit native producer data, change actor identity or rewrite the current reader. ActualRoute mounts the served path; positive available-route provenance remains unmeasured until Commerce supplies an admitted producer-owned response.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function render(state: CreatorSalesStory) {
  return (
    <CreatorCommerceAccess.Provider
      value={{ offers: state === 'history', sales: true, statements: state === 'history' }}
    >
      <PatternStory visitor="Signed In" path="/creator/sales">
        <AppShell>
          <CreatorSalesPage
            page={creatorSalesStoryPage(state)}
            locale={getLocale()}
            {...(state === 'second-page' || state === 'later-empty' ? { cursor: 'story-signed-current' } : {})}
          />
        </AppShell>
      </PatternStory>
    </CreatorCommerceAccess.Provider>
  );
}

async function salesMain(canvasElement: HTMLElement) {
  return within(await within(canvasElement).findByRole('main'));
}

async function checkWorkspace(canvasElement: HTMLElement, selling: boolean) {
  const canvas = within(canvasElement);
  const phone = canvas.queryByRole('button', { name: m.shell_open_navigation() });
  const expand = canvas.queryByRole('button', { name: m.shell_expand_navigation() });
  if (phone || expand) await userEvent.click((phone ?? expand)!);
  const document = canvasElement.ownerDocument;
  const body = within(document.body);
  const region = await body.findByRole('region', { name: m.creator_sales_navigation() });
  const links = within(region);
  await expect(links.getByRole('link', { name: productName('studio', getLocale()) })).toHaveAttribute(
    'href',
    `/${getLocale()}/studio`,
  );
  await expect(links.getByRole('link', { name: m.creator_sales_heading() })).toHaveAttribute('aria-current', 'page');
  for (const name of [m.creator_offers_heading(), m.statements_heading()]) {
    if (selling) await expect(links.getByRole('link', { name })).toBeVisible();
    else await expect(links.queryByRole('link', { name })).toBeNull();
  }
  if (phone) {
    const drawer = await body.findByRole('dialog', { name: m.shell_navigation() });
    await expect(drawer).toContainElement(region);
    // Opening the portal and moving focus into it are separate steps.
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(drawer).not.toBeInTheDocument();
      expect(phone).toHaveFocus();
    });
  }
}

export const History: Story = {
  name: 'Inspect a Recorded Sale',
  tags: ['interaction'],
  render: () => render('history'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await expect(view.getByRole('heading', { level: 1, name: m.creator_sales_heading() })).toBeVisible();
    await checkWorkspace(canvasElement, true);
    const rows = within(await view.findByRole('list', { name: m.creator_review_rows() }));
    await expect(rows.getAllByRole('listitem')).toHaveLength(4);
    const sale = within(rows.getAllByRole('listitem')[0]!);
    await expect(sale.getByText(m.creator_sales_paid(), { exact: true })).toBeVisible();
    const search = () => within(canvasElement).getByRole('searchbox', { name: m.creator_review_search() });
    await userEvent.type(search(), creatorSaleFixture.orderId + '{Enter}');
    await expect(view.getByText(m.creator_review_count({ visible: 1, received: 4 }), { exact: false })).toBeVisible();
    await userEvent.clear(search());
    await userEvent.type(search(), 'quiet places{Enter}');
    await expect(view.getByText(m.creator_review_count({ visible: 2, received: 4 }), { exact: false })).toBeVisible();
    const compare = view.getAllByRole('checkbox');
    await userEvent.click(compare[0]!);
    await userEvent.click(compare[1]!);
    const openComparison = view.getByRole('button', { name: m.creator_review_compare() });
    await userEvent.click(openComparison);
    await expect(view.getByText(m.creator_review_comparison_currencies())).toBeVisible();
    const details = view.getAllByText(m.creator_review_historical_detail(), { selector: 'summary' });
    await expect(details).toHaveLength(2);
    await userEvent.click(details[0]!);
    await expect(details[0]!.closest('details')).toHaveTextContent(creatorSaleFixture.createdAt);
    await expect(details[1]!.closest('details')).not.toHaveAttribute('open');
    await userEvent.keyboard('{Escape}');
    await expect(openComparison).toHaveFocus();
    await userEvent.clear(search());
    await userEvent.type(search(), 'quiet places missing{Enter}');
    await expect(view.getByText(m.creator_review_no_matches())).toBeVisible();
    await expect(view.getByText(m.creator_review_hidden_selection({ count: 2 }))).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.creator_review_reset() }));
    await waitFor(() => expect(search()).toHaveValue(''));
    await userEvent.click(view.getByRole('button', { name: m.creator_review_clear_selection() }));
    await expect(view.getByRole('region', { name: m.creator_review_heading() })).toHaveFocus();
    await expect(view.getByRole('link', { name: visitedPageName('next') })).toHaveAttribute(
      'href',
      expect.stringContaining('cursor=story-signed%2Bnext%2F%3D'),
    );
    await expect(canvasElement.querySelector('a[href*="/orders/"]')).toBeNull();
    const opener = view.getAllByRole('button', { name: m.creator_sale_inspect() })[0]!;
    await userEvent.click(opener);
    await expect(view.getByRole('heading', { name: m.creator_sale_inspection() })).toHaveFocus();
    const destinations = within(view.getByRole('navigation', { name: m.creator_sale_destinations() }));
    const offer = destinations.getByRole('link', { name: m.creator_sale_open_offer() });
    await expect(offer).toBeVisible();
    await expect(offer).toHaveAttribute('href', `/${getLocale()}/offers/${creatorSaleFixture.offerId}`);
    await expect(destinations.getByRole('link', { name: m.statements_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/creator/statements`,
    );
    const work = destinations.getByRole('link', { name: m.creator_sale_open_work() });
    await expect(work).toBeVisible();
    await expect(work).toHaveAttribute(
      'href',
      expect.stringContaining(`/${getLocale()}/subjects/${creatorSaleFixture.targetSubjectId}/`),
    );
    offer.focus();
    await userEvent.tab();
    await expect(work).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(opener).toHaveFocus();
  },
};
export const SecondPage: Story = {
  render: () => render('second-page'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await expect(view.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
      'href',
      `/${getLocale()}/creator/sales`,
    );
    await expect(view.queryByRole('link', { name: visitedPageName('next') })).toBeNull();
    await expect(view.queryByRole('checkbox')).toBeNull();
    await expect(canvasElement.querySelector('a[href*="/orders/"]')).toBeNull();
  },
};
export const Empty: Story = {
  name: 'No Sales',
  render: () => render('empty'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await expect(view.getByRole('heading', { name: m.creator_sales_empty() })).toBeVisible();
    await expect(view.queryByRole('navigation', { name: m.creator_sales_pagination() })).toBeNull();
    await expect(view.queryByText(m.creator_sales_preparing())).toBeNull();
  },
};
export const LaterEmpty: Story = {
  name: 'No Sales on This Page',
  render: () => render('later-empty'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await expect(view.getByText(m.creator_sales_page_empty())).toBeVisible();
    await expect(view.queryByText(m.creator_sales_empty())).toBeNull();
    await expect(view.queryByText(m.creator_sales_preparing())).toBeNull();
    await expect(view.getByRole('link', { name: visitedPageName('first') })).toHaveAttribute(
      'href',
      `/${getLocale()}/creator/sales`,
    );
    await expect(view.getByRole('link', { name: visitedPageName('next') })).toHaveAttribute(
      'href',
      expect.stringContaining('cursor=story-signed%2Bnext%2F%3D'),
    );
  },
};
export const Denied: Story = {
  render: () => render('denied'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await expect(view.getByRole('heading', { level: 1, name: m.creator_sales_heading() })).toBeVisible();
    await expect(view.getByText(m.creator_sales_denied())).toBeVisible();
    await expect(canvasElement.querySelector('[data-shell-context-navigation]')).toBeNull();
    await expect(view.getByRole('link', { name: m.statements_retry() })).toBeVisible();
  },
};
export const Unavailable: Story = { render: () => render('unavailable') };
export const Error: Story = { render: () => render('error') };
export const Stale: Story = { render: () => render('stale') };
export const Loading: Story = { render: () => render('loading') };
export const Preparing: Story = {
  render: () => render('preparing'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await expect(view.getByText(m.creator_sales_preparing())).toBeVisible();
    await expect(view.queryByText(m.creator_sales_empty())).toBeNull();
  },
};
export const Incomplete: Story = {
  render: () => render('incomplete'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await expect(view.getByText(m.creator_sales_preparing())).toBeVisible();
    await expect(view.getAllByRole('heading', { level: 2, name: creatorSaleFixture.title })).toHaveLength(2);
    await expect(view.queryByText(m.creator_sales_empty())).toBeNull();
    await expect(view.getByRole('link', { name: visitedPageName('next') })).toHaveAttribute(
      'href',
      expect.stringContaining('cursor=story-signed%2Bnext%2F%3D'),
    );
  },
};
export const UnknownUnit: Story = {
  render: () => render('unknown-unit'),
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await checkWorkspace(canvasElement, false);
    await expect(view.getByText(m.money_raw_minor_unknown_unit({ amount: '1299', currency: 'USD' }))).toBeVisible();
    await expect(view.getByText(m.commerce_tax_unknown())).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.creator_sale_inspect() }));
    await expect(view.getAllByText(m.creator_sale_unit_unknown())[0]).toBeVisible();
    await expect(view.queryByRole('link', { name: m.statements_heading() })).toBeNull();
    await expect(canvasElement.querySelector('a[href*="/orders/"]')).toBeNull();
  },
};
export const LongTitle: Story = {
  render: () => render('long-title'),
  play: async ({ canvasElement }) => {
    const page = creatorSalesStoryPage('long-title');
    if (page.kind !== 'ready') throw new globalThis.Error('Expected illustrative sales');
    const view = await salesMain(canvasElement);
    await expect(view.getByRole('heading', { level: 1, name: m.creator_sales_heading() })).toBeVisible();
    const title = page.sales[0]!.title;
    const heading = view.getByRole('heading', { level: 2, name: title.trim() });
    await expect(heading).toBeVisible();
    await expect(heading.textContent).toBe(title);
    await userEvent.click(view.getAllByRole('button', { name: m.creator_sale_inspect() })[0]!);
    const captured = view.getByText(title, { selector: 'p', normalizer: (value) => value });
    await expect(captured).toBeVisible();
    await expect(captured.scrollWidth).toBeLessThanOrEqual(captured.clientWidth + 1);
    await userEvent.tab();
    const close = view.getByRole('button', { name: m.creator_sale_close() });
    await expect(close).toHaveFocus();
    await userEvent.click(view.getByText(m.creator_review_historical_detail(), { selector: 'summary' }));
    await expect(view.getByText(page.sales[0]!.createdAt)).toBeVisible();
    await userEvent.click(close);
    await expect(view.getAllByRole('button', { name: m.creator_sale_inspect() })[0]).toHaveFocus();
    await expect(canvasElement.querySelector('a[href*="/orders/"]')).toBeNull();
  },
};
export const OtherCreatorSameRoute: Story = { render: () => render('other-creator') };
export const OtherCreatorDenied: Story = {
  name: 'Archived Duplicate of Permission Denied',
  tags: ['!dev', '!test'],
  render: () => render('denied'),
};
function ReplacementReading() {
  const [page, replace] = useState(() => creatorSalesStoryPage('history'));
  return (
    <PatternStory visitor="Signed In" path="/creator/sales">
      <AppShell>
        <CreatorSalesPage page={page} locale={getLocale()} refresh={() => replace(creatorSalesStoryPage('history'))} />
      </AppShell>
    </PatternStory>
  );
}

export const Currentness: Story = {
  name: 'Refresh Clears Sale Inspection',
  tags: ['interaction'],
  render: () => <ReplacementReading />,
  play: async ({ canvasElement }) => {
    const view = await salesMain(canvasElement);
    await userEvent.click(view.getAllByRole('button', { name: m.creator_sale_inspect() })[0]!);
    await expect(view.getByRole('link', { name: m.creator_sale_open_offer() })).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.statements_refresh() }));
    await expect(view.queryByRole('heading', { name: m.creator_sale_inspection() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.creator_sale_open_offer() })).toBeNull();
  },
};
export const ActualRoute: Story = {
  name: 'Sales History Unavailable',
  render: () => <PageStory visitor="Signed In" path="/creator/sales" />,
  play: async (context) => {
    await pageReady(context);
    await expect(await within(context.canvasElement).findByText(m.creator_sales_unavailable())).toBeVisible();
  },
};
