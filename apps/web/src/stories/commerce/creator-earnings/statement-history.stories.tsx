import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  creatorStatementFixture,
  paidCreatorStatementFixture,
  selectCreatorStatementStory,
  type CreatorStatementStory,
} from '../../../kernel/fake/creator-statements';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Commerce/Creator Earnings/Statement History',
  id: 'pages-commerce-creator-statements',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Constructed presentation responses for the actual creator statements route. They do not establish native authorization, payout, settlement or visual acceptance. Signed-in visitor, locale and theme remain the shared globals.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function render(state: CreatorStatementStory) {
  selectCreatorStatementStory(state);
  return (
    <PageStory
      visitor="Signed In"
      accountId={creatorStatementFixture.creatorAccountId}
      credentialMode="session"
      path="/creator/statements"
    />
  );
}

export const Creator: Story = {
  name: 'Compare Statements Across Pages',
  tags: ['interaction'],
  render: () => render('creator'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(await view.findByRole('heading', { name: m.statements_heading() })).toBeVisible();
    await expect(
      await view.findByText(new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD' }).format(-3.15)),
    ).toBeVisible();
    await expect(
      view.getByText(new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'EUR' }).format(6.75)),
    ).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: visitedPageName('next') }));
    await expect(await view.findByText(m.statements_paid())).toBeVisible();
  },
};
export const InspectAndBack: Story = {
  name: 'Open a Statement and Return',
  tags: ['interaction'],
  render: () => render('creator'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await userEvent.click(await view.findByRole('link', { name: visitedPageName('next') }));
    const month = new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
      new Date('2026-09-01T00:00:00Z'),
    );
    const name = `${month} · USD`;
    const laterStatement = await view.findByRole('link', { name });
    await expect(view.getByRole('heading', { name, level: 2 })).toBeVisible();
    await expect(laterStatement).toHaveAttribute(
      'href',
      `/${getLocale()}/creator/statements/${paidCreatorStatementFixture.id}?from=story-statements-next`,
    );
    const row = within(laterStatement.closest('li')!);
    const toggle = row.getByText(m.rwstatement_units(), { selector: 'summary' });
    const display = new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD' }).format(6.75);
    const record = row.getByText(
      m.money_formatted_recorded_minor({ display, amount: '675', currency: 'USD', exponent: '2' }),
      { normalizer: (value) => value },
    );
    await expect(row.getByText(display, { normalizer: (value) => value })).toBeVisible();
    await expect(record).not.toBeVisible();
    await userEvent.click(toggle);
    await waitFor(() => expect(record).toBeVisible());
    await expect(laterStatement).toBeVisible();
    laterStatement.focus();
    await expect(laterStatement).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('heading', { name: m.statements_detail_heading() })).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: m.statements_back() }));
    await expect(await view.findByRole('heading', { name: m.statements_heading() })).toBeVisible();
    await waitFor(() => expect(view.getByRole('link', { name })).toHaveFocus());
    await expect(view.getByText(m.statements_paid())).toBeVisible();
  },
};
export const LaterEmpty: Story = {
  name: 'Empty Later Page with a Next Page',
  tags: ['interaction'],
  render: () => render('later-empty'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(await view.findByRole('heading', { name: m.statements_heading() })).toBeVisible();
    await expect(
      await view.findByText(new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD' }).format(-3.15)),
    ).toBeVisible();
    await expect(view.queryByText(m.statements_page_empty(), { exact: true })).toBeNull();
    await expect(view.queryByRole('link', { name: visitedPageName('first') })).toBeNull();
    await userEvent.click(view.getByRole('link', { name: visitedPageName('next') }));
    await expect(await view.findByText(m.statements_page_empty(), { exact: true })).toBeVisible();
    await expect(view.queryByText(m.statements_empty(), { exact: true })).toBeNull();
    const previous = view.getByRole('link', { name: visitedPageName(1) });
    await expect(previous).toHaveAttribute('href', `/${getLocale()}/creator/statements`);
    await expect(view.getByRole('status', { name: m.library_window_number({ page: 2 }) })).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: visitedPageName(3) }));
    await expect(await view.findByRole('status', { name: m.library_window_number({ page: 3 }) })).toBeVisible();
    await expect(view.queryByRole('link', { name: visitedPageName('next') })).toBeNull();
    await userEvent.click(view.getByRole('link', { name: visitedPageName(1) }));
    await expect(
      await view.findByText(new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD' }).format(-3.15)),
    ).toBeVisible();
    await expect(view.queryByText(m.statements_page_empty(), { exact: true })).toBeNull();
    await expect(view.getByRole('link', { name: visitedPageName('next') })).toBeVisible();
  },
};
export const UnknownHistoricalMoney: Story = {
  render: () => render('unknown-unit'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(
      await view.findByText(m.money_raw_minor_unknown_unit({ amount: '675', currency: 'USD' })),
    ).toBeVisible();
    await expect(view.queryByText(m.rwstatement_units(), { selector: 'summary' })).toBeNull();
    await expect(view.getByText(m.statements_paid())).toBeVisible();
  },
};
function stateReady(label: () => string) {
  return async (context: { canvasElement: HTMLElement }) => {
    await pageReady(context);
    await expect(await within(context.canvasElement).findByText(label(), { exact: true })).toBeVisible();
  };
}
export const Empty: Story = { render: () => render('empty'), play: stateReady(m.statements_empty) };
export const Denied: Story = { render: () => render('denied'), play: stateReady(m.statements_denied) };
export const Unavailable: Story = { render: () => render('unavailable'), play: stateReady(m.statements_unavailable) };
export const Error: Story = { render: () => render('error'), play: stateReady(m.statements_error) };
export const Stale: Story = { render: () => render('stale'), play: stateReady(m.statements_stale) };
