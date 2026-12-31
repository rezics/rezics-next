import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { CreatorOffersPage, creatorOffersHref } from '../../../checkout/creator-offers-page';
import { formatMinorAmount } from '../../../checkout/money';
import { recordedMoneyUnit } from '../../../checkout/money-schema';
import {
  creatorOffersStoryPage,
  postOfferFixture,
  creatorOfferFixture,
  creatorOffersLaterEmptyContinuationCursor,
  creatorOffersLaterEmptyCursor,
  delistedCreatorOfferFixture,
  setCreatorOffersStory,
  type CreatorOffersStory,
} from '../../../kernel/fake/creator-offers';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';

const meta = {
  title: 'Commerce/Creator Offers/Offer History',
  id: 'pages-commerce-creator-offers',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'History and Long title enter the served route through the existing illustrative kernel transport. Other outcomes use the same page component and shared shell harness. These fixtures establish neither native availability nor visual acceptance.',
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
    m.creator_offers_pagination(),
  ].join(' · ');
}
function render(state: CreatorOffersStory) {
  if (
    state === 'second-page' ||
    state === 'busy' ||
    state === 'same-title' ||
    state === 'history' ||
    state === 'later-empty' ||
    state === 'long-title'
  )
    return (
      <PageStory
        visitor="Signed In"
        accountId={
          state === 'same-title'
            ? postOfferFixture.contentPost?.creatorAccountId
            : creatorOfferFixture.contentEdition?.creatorAccountId
        }
        credentialMode="session"
        path={state === 'second-page' ? '/creator/offers?cursor=story-signed-cursor-placeholder' : '/creator/offers'}
      />
    );
  return (
    <PatternStory visitor="Signed In" path="/creator/offers">
      <AppShell>
        <CreatorOffersPage page={creatorOffersStoryPage(state)} locale={getLocale()} />
      </AppShell>
    </PatternStory>
  );
}
export const SameTitle: Story = {
  name: 'Same title, price and revision across Post, edition and history',
  beforeEach: () => {
    setCreatorOffersStory('same-title');
    return () => setCreatorOffersStory();
  },
  render: () => render('same-title'),
  async play({ canvasElement }) {
    const view = within(canvasElement);
    await expect(await view.findByText(m.benefit_post_heading())).toBeVisible();
    await expect(view.queryByRole('button', { name: (name) => name.startsWith(m.resource_id_copy()) })).toBeNull();
  },
};
export const History: Story = {
  name: 'Active and Delisted Offers',
  tags: ['interaction'],
  render: () => render('history'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('heading', { name: m.creator_offers_heading() })).toBeVisible();
    await expect(await view.findByRole('link', { name: creatorOfferFixture.title })).toHaveAttribute(
      'href',
      `/${getLocale()}/offers/${creatorOfferFixture.id}`,
    );
    const matchingTitles = await view.findAllByRole('heading', { name: creatorOfferFixture.title });
    await expect(matchingTitles).toHaveLength(2);
    const activeRow = matchingTitles[0]!.closest('li')!;
    const delistedRow = matchingTitles[1]!.closest('li')!;
    await expect(within(activeRow).getByText(m.creator_offers_active(), { exact: true })).toBeVisible();
    await expect(within(delistedRow).getByText(m.creator_offers_delisted(), { exact: true })).toBeVisible();
    await expect(within(delistedRow).queryByRole('link')).toBeNull();
    await expect(view.getByRole('link', { name: m.creator_new_offer() })).toHaveAttribute(
      'href',
      `/${getLocale()}/creator/offers/new`,
    );
    const historyActions = within(delistedRow).getByRole('group', { name: creatorOfferFixture.title });
    await expect(within(historyActions).getAllByRole('button')).toHaveLength(1);
    const inspect = within(historyActions).getByRole('button', {
      name: m.creator_inspect_trigger_label({
        title: creatorOfferFixture.title,
        id: delistedCreatorOfferFixture.id,
        revision: delistedCreatorOfferFixture.revision,
      }),
    });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const inspection = document.getElementById(inspect.getAttribute('aria-controls')!)!;
    await expect(inspection.querySelector('h2')).toHaveFocus();
    await expect(inspection).toHaveTextContent(delistedCreatorOfferFixture.id);
    await expect(within(inspection).queryByRole('link')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await expect(inspect).toHaveFocus();
    const actions = within(activeRow).getByRole('group', { name: creatorOfferFixture.title });
    await expect(actions).toHaveAccessibleDescription(
      m.offer_terms_revision({ revision: String(creatorOfferFixture.revision) }),
    );
    const review = within(actions).getByRole('button', {
      name: m.creator_inspect_trigger_label({
        title: creatorOfferFixture.title,
        id: creatorOfferFixture.id,
        revision: creatorOfferFixture.revision,
      }),
    });
    const manage = within(actions).getByRole('button', {
      name: m.creator_offer_controls_manage_offer({ title: creatorOfferFixture.title }),
    });
    review.focus();
    await userEvent.tab();
    await expect(manage).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(manage).toHaveAttribute('aria-expanded', 'true');
    await expect(within(actions).getByRole('textbox', { name: m.creator_amount() })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await expect(manage).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(review);
    const activeInspection = document.getElementById(review.getAttribute('aria-controls')!)!;
    const references = within(activeInspection).getByText(m.creator_inspect_references_heading());
    await userEvent.click(references);
    const resource = creatorOfferFixture.contentEdition!.benefit.resource;
    await expect(within(activeInspection).getByText(`${resource.route}/${resource.id}`)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(review).toHaveFocus();
    await expect(view.getByText(m.creator_offers_unknown())).toBeVisible();
    await expect(view.getByRole('link', { name: pageLink(2) })).toHaveAttribute(
      'href',
      expect.stringContaining('cursor='),
    );
  },
};
export const SecondPage: Story = {
  render: () => render('second-page'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('link', { name: pageLink(m.library_collections_first_page()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/creator/offers`,
    );
    await expect(view.queryByRole('link', { name: pageLink(m.prq_next()) })).toBeNull();
  },
};
export const LaterEmpty: Story = {
  name: 'Empty Later Page with a Next Page',
  tags: ['interaction'],
  beforeEach: () => {
    setCreatorOffersStory('later-empty');
    return () => setCreatorOffersStory();
  },
  render: () => render('later-empty'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const firstPageNext = await view.findByRole('link', { name: pageLink(2) });
    const account =
      view.queryByRole('button', { name: m.shell_you() }) ?? view.getByRole('button', { name: m.account_menu() });
    await expect(account).toBeVisible();
    await expect(firstPageNext).toHaveAttribute('href', creatorOffersHref(getLocale(), creatorOffersLaterEmptyCursor));
    await userEvent.click(firstPageNext);

    await expect(await view.findByText(m.creator_offers_page_empty(), { exact: true })).toBeVisible();
    await expect(view.getByRole('link', { name: pageLink(1) })).toHaveAttribute('href', creatorOffersHref(getLocale()));
    await expect(view.getByRole('link', { name: pageLink(3) })).toHaveAttribute(
      'href',
      creatorOffersHref(getLocale(), creatorOffersLaterEmptyContinuationCursor),
    );
    await userEvent.click(view.getByRole('link', { name: pageLink(1) }));

    await expect(await view.findByRole('link', { name: creatorOfferFixture.title })).toBeVisible();
    await expect(view.getByRole('link', { name: pageLink(2) })).toHaveAttribute(
      'href',
      creatorOffersHref(getLocale(), creatorOffersLaterEmptyCursor),
    );
  },
};
export const Empty: Story = { render: () => render('empty') };
export const Denied: Story = { render: () => render('denied') };
export const Unavailable: Story = { render: () => render('unavailable') };
export const Error: Story = { render: () => render('error') };
export const Stale: Story = {
  name: 'Expired Page Cursor',
  render: () => render('stale'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByRole('link', { name: m.creator_offers_restart() })).toHaveAttribute(
      'href',
      `/${getLocale()}/creator/offers`,
    );
    await expect(view.queryByRole('link', { name: m.creator_offers_next() })).toBeNull();
  },
};
export const Preparing: Story = { render: () => render('preparing') };
export const LongTitle: Story = {
  beforeEach: () => {
    setCreatorOffersStory('long-title');
    return () => setCreatorOffersStory();
  },
  render: () => render('long-title'),
  play: async ({ canvasElement }) => {
    const page = creatorOffersStoryPage('long-title');
    if (page.kind !== 'ready') throw new globalThis.Error('Expected illustrative offers');
    const offer = page.offers[0]!;
    const view = within(canvasElement);
    const link = await view.findByRole('link', { name: offer.title });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/offers/${offer.id}`);
    const row = link.closest('li')!;
    await expect(within(row).getByRole('heading', { name: offer.title })).toBeVisible();
    await expect(row).toHaveTextContent(
      formatMinorAmount(
        getLocale(),
        offer.currency,
        offer.unitAmountMinor,
        recordedMoneyUnit(offer),
        'summary-with-code',
      )!.replace(/\s+/g, ' '),
    );
    await expect(within(row).getByText(m.creator_offers_active(), { exact: true })).toBeVisible();
    const summary = within(row).getByText(m.commerce_full_title(), { exact: true });
    await expect(row.querySelector('details')).not.toHaveAttribute('open');
    await userEvent.click(summary);
    await expect(summary.closest('details')).toHaveAttribute('open');
    await expect(summary.closest('details')!.querySelector('p')).toHaveTextContent(offer.title);
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
  },
};

export const OlderIssues: Story = {
  name: 'Find an earlier issue and inspect its terms',
  beforeEach: () => {
    setCreatorOffersStory('busy');
    return () => setCreatorOffersStory();
  },
  render: () => render('busy'),
};
