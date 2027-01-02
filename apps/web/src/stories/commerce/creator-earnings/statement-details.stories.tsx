import { visitedPageName } from '../../support/visited-page-name';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { CreatorStatementPage } from '../../../checkout/creator-statement-page';
import {
  creatorLineFixture,
  creatorRefundFixture,
  creatorStatementFixture,
  historicalCreatorStatementFixture,
  paidCreatorStatementFixture,
  selectCreatorStatementStory,
  type CreatorStatementStory,
} from '../../../kernel/fake/creator-statements';
import { m } from '../../../paraglide/messages.js';
import { getLocale, isLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory, pageReady } from '../../page';

const meta = {
  title: 'Commerce/Creator Earnings/Statement Details',
  id: 'pages-commerce-creator-statement',
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Shared item frames retain full ledger definition lists and independent source disclosures. Route stories use the existing illustrative transport; Narrow long text supplies the same page with long retained references. Use the breakdown for adjustments and the independent source controls for each recorded transaction.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function render(state: CreatorStatementStory, id = creatorStatementFixture.id, search = '') {
  selectCreatorStatementStory(state);
  return (
    <PageStory
      visitor="Signed In"
      accountId={creatorStatementFixture.creatorAccountId}
      credentialMode="session"
      path={`/creator/statements/${id}${search}`}
    />
  );
}

const laterLineSearch = '?cursor=story-lines-next&from=story-statements-next';

// Use the preview's language throughout a play, even when another preview changes the locale cookie.
function statementLanguage(canvas: HTMLElement) {
  const lang = canvas.ownerDocument.documentElement.lang;
  return { locale: isLocale(lang) ? lang : getLocale() };
}

async function inspectLine(
  view: ReturnType<typeof within>,
  transaction: string,
  options: ReturnType<typeof statementLanguage>,
) {
  const name =
    transaction === 'txn_creatorRefund' ? m.statements_refund({}, options) : m.statements_charge({}, options);
  const row = (await view.findByRole('heading', { name })).closest('li')!;
  const label = m.statements_line_source_details({}, options);
  await expect(view.queryByText(transaction, { exact: true })).toBeNull();
  const dialog = await openResourceDetails(row, label);
  await expect(dialog.getByText(transaction, { exact: true })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(row.querySelector('[data-slot="resource-details"] button')).toHaveFocus());
}

export const Creator: Story = {
  render: () => render('creator'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const options = statementLanguage(context.canvasElement);
    const breakdown = await view.findByText(m.rw_creator_breakdown({}, options), { selector: 'summary' });
    const details = breakdown.closest('details')!;
    const refunds = within(details).getByText(m.statements_refunds({}, options), { selector: 'dt' });
    const accounting = within(view.getByRole('region', { name: m.statements_summary({}, options) }));
    const usd = new Intl.NumberFormat(options.locale, { style: 'currency', currency: 'USD' });
    await expect(accounting.getByText(usd.format(-3.15), { normalizer: (value) => value })).toBeVisible();
    await expect(accounting.getByText(usd.format(-3.5), { normalizer: (value) => value })).toBeVisible();
    await expect(accounting.getByText(m.statements_amount_note({}, options))).toBeVisible();
    const units = accounting.getByText(m.rwstatement_units({}, options), { selector: 'summary' });
    const recorded = within(units.closest('details')!);
    const refundRecord = recorded.getByText(m.statements_refunds({}, options), { selector: 'dt' });
    await expect(refunds).not.toBeVisible();
    breakdown.focus();
    await expect(breakdown).toHaveFocus();
    // Synthetic keyboard events do not trigger the browser's native summary action.
    await userEvent.click(breakdown);
    await expect(details).toHaveAttribute('open');
    await waitFor(() => expect(refunds).toBeVisible());
    await expect(refunds.nextElementSibling?.textContent).toBe(usd.format(-12));
    await expect(refundRecord).not.toBeVisible();
    await userEvent.click(units);
    await waitFor(() => expect(refundRecord).toBeVisible());
    await expect(refundRecord.nextElementSibling?.textContent).toBe(
      m.money_formatted_recorded_minor(
        {
          display: usd.format(-12),
          amount: '-1200',
          currency: 'USD',
          exponent: '2',
        },
        options,
      ),
    );
    await userEvent.click(units);
    await expect(refundRecord).not.toBeVisible();
    await expect(refunds).toBeVisible();
    await expect(view.getByRole('link', { name: m.statements_lines({}, options) })).toHaveAttribute(
      'href',
      '#statement-lines',
    );
    await expect(view.getByRole('link', { name: m.statements_payment_heading({}, options) })).toHaveAttribute(
      'href',
      '#statement-payment',
    );
    await inspectLine(view, 'txn_creatorCharge', options);
    await expect(view.getByText(usd.format(-3.15), { normalizer: (value) => value })).toBeVisible();
    const provenance = await openResourceDetails(context.canvasElement, m.statements_provenance({}, options));
    await expect(provenance.getByText(creatorStatementFixture.weightedNetMinor, { exact: true })).toBeVisible();
  },
};
export const NegativeAdjustment: Story = {
  render: () => render('creator'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const options = statementLanguage(context.canvasElement);
    await userEvent.click(await view.findByRole('link', { name: visitedPageName('next', options) }));
    await inspectLine(view, 'txn_creatorRefund', options);
    await expect(view.getByRole('heading', { name: m.statements_refund({}, options) })).toBeVisible();
    const amount = new Intl.NumberFormat(options.locale, { style: 'currency', currency: 'USD' }).format(-11);
    await expect(view.getByText(amount, { normalizer: (value) => value })).toBeVisible();
    await expect(view.getAllByRole('link', { name: visitedPageName(1, options) })).toHaveLength(1);
    await userEvent.click(view.getByRole('link', { name: visitedPageName('previous', options) }));
    await inspectLine(view, 'txn_creatorCharge', options);
  },
};

export const BoundedJourney: Story = {
  name: 'Review Lines and Protect a Payment Draft',
  tags: ['interaction'],
  render: () => {
    selectCreatorStatementStory('creator');
    return (
      <PageStory
        visitor="Signed In"
        accountId={creatorStatementFixture.creatorAccountId}
        credentialMode="session"
        path="/creator/statements"
      />
    );
  },
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const options = statementLanguage(context.canvasElement);
    const body = within(context.canvasElement.ownerDocument.body);
    const confirmDeparture = async () => {
      await userEvent.click(await view.findByRole('link', { name: visitedPageName('next', options) }));
      const dialog = await body.findByRole('alertdialog', {
        name: m.payment_reference_draft_navigation_title({}, options),
      });
      await waitFor(() => expect(dialog).toBeVisible());
      return within(dialog);
    };
    await userEvent.click(await view.findByRole('link', { name: visitedPageName('next', options) }));
    await expect(await view.findByText(m.statements_paid({}, options))).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: visitedPageName('previous', options) }));
    await expect(await view.findAllByText(m.statements_open({}, options))).toHaveLength(2);
    const statementHref = `/${options.locale}/creator/statements/${creatorStatementFixture.id}`;
    const usdStatement = await view.findByRole('link', { name: /USD/ });
    await expect(usdStatement).toHaveAttribute('href', statementHref);
    await expect(within(usdStatement.closest('li')!).getByText(m.statements_open({}, options))).toBeVisible();
    await userEvent.click(usdStatement);
    await expect(await view.findByRole('heading', { name: m.statements_detail_heading({}, options) })).toBeVisible();

    const reference = await view.findByLabelText(m.payment_attestation_reference({}, options));
    await userEvent.type(reference, 'bank-reference-for-this-month');
    for (const name of [m.statements_payment_heading({}, options), m.statements_lines({}, options)]) {
      await userEvent.click(view.getByRole('link', { name }));
      await waitFor(() => expect(view.getByRole('heading', { name, level: 2 })).toHaveFocus());
      await expect(reference).toHaveValue('bank-reference-for-this-month');
      await expect(body.queryByRole('alertdialog')).toBeNull();
    }
    const first = await confirmDeparture();
    await userEvent.click(first.getByRole('button', { name: m.payment_reference_draft_navigation_stay({}, options) }));
    await waitFor(() => expect(reference).toHaveFocus());
    await expect(reference).toHaveValue('bank-reference-for-this-month');
    const second = await confirmDeparture();
    await userEvent.click(
      second.getByRole('button', { name: m.payment_reference_draft_navigation_discard({}, options) }),
    );
    await inspectLine(view, 'txn_creatorRefund', options);
    await expect(view.getByLabelText(m.payment_attestation_reference({}, options))).toHaveValue('');
    const previous = view.getByRole('link', { name: visitedPageName('previous', options) });
    await expect(previous).toBeVisible();
    await userEvent.click(previous);
    await inspectLine(view, 'txn_creatorCharge', options);
    await userEvent.click(view.getByRole('link', { name: visitedPageName('next', options) }));
    await inspectLine(view, 'txn_creatorRefund', options);
    await userEvent.click(view.getByRole('link', { name: m.statements_back({}, options) }));
    await expect(await view.findByRole('heading', { name: m.statements_heading({}, options) })).toBeVisible();
    const returned = await view.findByRole('link', { name: /USD/ });
    await expect(returned).toHaveAttribute('href', statementHref);
    await expect(within(returned.closest('li')!).getByText(m.statements_open({}, options))).toBeVisible();
  },
};

const longTransaction =
  'txn_creatorCharge_retained_provider_reference_with_a_long_unbroken_source_identifier_20260930233000';
const longPaymentReference =
  'External bank reference for the September royalty statement / retained-reference-202609-USD-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export const LongText: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path={`/creator/statements/${paidCreatorStatementFixture.id}`}>
      <AppShell>
        <CreatorStatementPage
          id={paidCreatorStatementFixture.id}
          locale={getLocale()}
          cursor="story-lines-current+/="
          from="story-statements-from+/="
          page={{
            kind: 'ready',
            statement: {
              ...creatorStatementFixture,
              id: paidCreatorStatementFixture.id,
              period: paidCreatorStatementFixture.period,
              state: 'paid',
              paidAt: paidCreatorStatementFixture.paidAt,
              paidReference: longPaymentReference,
            },
            lines: {
              kind: 'ready',
              lines: [
                {
                  ...creatorLineFixture,
                  statementId: paidCreatorStatementFixture.id,
                  period: paidCreatorStatementFixture.period,
                  recordedAt: '2026-09-30T23:31:00Z',
                  balanceTransactionId: longTransaction,
                },
                {
                  ...creatorRefundFixture,
                  statementId: paidCreatorStatementFixture.id,
                  period: paidCreatorStatementFixture.period,
                  created: '2026-09-30T23:32:00Z',
                  recordedAt: '2026-09-30T23:33:00Z',
                },
              ],
              next: 'story-lines-next+/=',
            },
          }}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(view.getByText(longPaymentReference, { exact: true })).toBeVisible();
    await expect(view.getByRole('heading', { name: m.statements_charge() })).toBeVisible();
    await expect(view.getByRole('heading', { name: m.statements_refund() })).toBeVisible();
    const options = statementLanguage(context.canvasElement);
    await inspectLine(view, longTransaction, options);
    const main = within(context.canvasElement).getByRole('main');
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
    await inspectLine(view, 'txn_creatorRefund', options);
    await expect(view.getByRole('link', { name: visitedPageName('first') })).toBeVisible();
    await expect(view.getByRole('link', { name: visitedPageName('next') })).toBeVisible();
  },
};
export const ExternalPayment: Story = {
  name: 'Recorded External Payment',
  render: () => render('creator', paidCreatorStatementFixture.id),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(await view.findByText(paidCreatorStatementFixture.paidReference!)).toBeVisible();
    await expect(view.getByText(m.statements_payment_meaning())).toBeVisible();
  },
};
export const UnknownHistoricalMoney: Story = {
  render: () => render('unknown-unit', historicalCreatorStatementFixture.id),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(
      (await view.findAllByText(m.money_raw_minor_unknown_unit({ amount: '675', currency: 'USD' })))[0],
    ).toBeVisible();
    await expect(view.getByText(historicalCreatorStatementFixture.paidReference!)).toBeVisible();
  },
};

function stateReady(label: () => string) {
  return async (context: { canvasElement: HTMLElement }) => {
    await pageReady(context);
    await expect(await within(context.canvasElement).findByText(label(), { exact: true })).toBeVisible();
  };
}
export const Empty: Story = { render: () => render('empty'), play: stateReady(m.statements_lines_empty) };
export const Denied: Story = { render: () => render('denied'), play: stateReady(m.statements_denied) };
export const Unavailable: Story = { render: () => render('unavailable'), play: stateReady(m.statements_unavailable) };
export const Error: Story = { render: () => render('error'), play: stateReady(m.statements_error) };
export const LinesUnavailable: Story = {
  render: () => render('lines-unavailable'),
  play: stateReady(m.statements_unavailable),
};
export const Stale: Story = { render: () => render('stale'), play: stateReady(m.statements_stale) };
export const LaterStaleLines: Story = {
  render: () => render('later-stale-lines', paidCreatorStatementFixture.id, laterLineSearch),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(await view.findByText(paidCreatorStatementFixture.paidReference!)).toBeVisible();
    await expect(view.getByText(m.statements_stale())).toBeVisible();
    await expect(
      view.getByText(new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD' }).format(6.75)),
    ).toBeVisible();
    const provenance = await openResourceDetails(context.canvasElement, m.statements_provenance());
    await expect(provenance.getByText(paidCreatorStatementFixture.id, { exact: true })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(view.getByRole('link', { name: visitedPageName('first') }));
    await inspectLine(view, 'txn_septemberCharge', statementLanguage(context.canvasElement));
    await expect(view.getByText(paidCreatorStatementFixture.paidReference!)).toBeVisible();
    await expect(view.queryByText(m.statements_stale())).not.toBeInTheDocument();
  },
};
export const LaterEmptyLines: Story = {
  render: () => render('later-empty-lines', paidCreatorStatementFixture.id, laterLineSearch),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await expect(await view.findByText(paidCreatorStatementFixture.paidReference!)).toBeVisible();
    const heading = view.getByRole('heading', { name: m.statement_line_page_reader_page_empty() });
    await expect(heading).toBeVisible();
    await expect(heading.closest('[role="status"]')).toHaveTextContent(m.statements_lines_empty());
    await expect(
      view.queryByRole('heading', { name: m.statement_line_page_reader_first_empty() }),
    ).not.toBeInTheDocument();
    await expect(
      view.getByText(new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD' }).format(6.75)),
    ).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: visitedPageName('first') }));
    await inspectLine(view, 'txn_septemberCharge', statementLanguage(context.canvasElement));
    await expect(view.getByText(paidCreatorStatementFixture.paidReference!)).toBeVisible();
  },
};

// A single loaded window of a longer statement. The same order appears at both ends.
const referenceLines = [
  creatorLineFixture,
  ...Array.from({ length: 18 }, (_, index) => ({
    ...creatorLineFixture,
    orderId: `019a2100-0000-7000-8000-0000000001${String(index).padStart(2, '0')}`,
    offerId: creatorRefundFixture.offerId,
    balanceTransactionId: `txn_creatorCharge_${index}`,
    created: '2026-10-02T12:00:00Z',
    recordedAt: '2026-10-02T12:01:00Z',
  })),
  { ...creatorRefundFixture, orderId: creatorLineFixture.orderId, offerId: creatorLineFixture.offerId },
];

export const FindSourceLines: Story = {
  name: 'Find a charge and adjustment for one sale',
  render: () => (
    <PatternStory visitor="Signed In" path={`/creator/statements/${creatorStatementFixture.id}`}>
      <AppShell>
        <CreatorStatementPage
          id={creatorStatementFixture.id}
          locale={getLocale()}
          from="story-statements-from+/="
          page={{
            kind: 'ready',
            statement: creatorStatementFixture,
            lines: { kind: 'ready', lines: referenceLines, next: 'story-lines-next+/=' },
          }}
        />
      </AppShell>
    </PatternStory>
  ),
};
