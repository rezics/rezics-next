import { openStoryFilters, searchPageAction, searchStoryField, searchStoryResults } from './search-results-story';
import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { AppShell } from '../../../shell/shell';
import {
  collectionReviewCard,
  collectionReviewIds,
  prepareCollectionVisit,
  selectBookListReview,
  type CollectionSearchOutcome,
} from '../../../kernel/fake/a-collection-review';
import { prepareSearchHistory, searchHistoryAccount } from '../../../kernel/fake/search-history';
import { bookReviewMembers, reviewBooks, reviewCreators, reviewId } from '../../../kernel/fixtures/collection-showcase';
import { sessionQuery } from '../../../session/query';
import { discoveryExample } from '../../../kernel/fake/search-discovery';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { SearchPage } from '../../../search/search';
import { filterApplicationCopy } from '../../../search/filter-application-copy';
import { searchUnavailablePage } from '../../../search/search-recovery';
import { discoverySearchHref, searchLoaderDeps } from '../../../search/search-params';
import type { RealmRatingReadiness } from '../../../search/rating-population';
import { PageStory, pageReady, PatternStory, type PageStoryContext } from '../../page';

const realmId = '5a522c45-d94f-4d36-8b2a-3af80d988cff';
const collectionId = '438cb7b1-e7a2-4a40-831e-a90b1b143264';
const ratingPopulationId = '00000000-0000-4000-8000-000000000123';
const collectionFilter = JSON.stringify({ collection: { id: collectionId } });
const realmFilter = JSON.stringify({ realm: { id: realmId } });

const meta = {
  title: 'Discover/Search/Scoped Session',
  id: 'pages-discovery-search-scoped-session',
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component:
          'The Collection examples use constructed responses on the Web route. Search for Nao Mizuno in “Stories for a slower afternoon”, retry and return from the second book. Production Discovery lacks Collection membership and does not accept this Global rating order. Web cannot order Collection members by Realm rating. Open the original Collection to browse its entries without search filters.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

// Only these two Works by Nao Mizuno are in the collection. The illustrated edition is outside it.
const collection = collectionReviewCard('books', bookReviewMembers());
const query = reviewCreators[0].label;
const membership = JSON.stringify({ collection: { id: collection.id } });
const address = '/search?' + new URLSearchParams({ q: query, sort: 'rating', filter: membership });
const atlas = reviewBooks[0]!;
const islands = reviewBooks[4]!;
const prepareHistory = prepareSearchHistory({ collection });

function selectCollection(outcome: CollectionSearchOutcome) {
  selectBookListReview({ collection: 'books', accountId: searchHistoryAccount, query, outcome });
}

function collectionFixture(outcome: CollectionSearchOutcome) {
  return () => {
    const release = prepareHistory();
    selectCollection(outcome);
    return () => {
      selectBookListReview(undefined, false);
      release();
    };
  };
}

const complete = collectionFixture('ready');
const interrupted = collectionFixture('interrupted');
const denied = collectionFixture('denied');
let visit: PageStoryContext | undefined;
function enter(context: PageStoryContext) {
  visit = context;
  return () => {
    if (visit === context) visit = undefined;
  };
}

function collectionPage(prepareFixture: typeof complete) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={searchHistoryAccount}
      credentialMode="session"
      path={address}
      prepareFixture={prepareFixture}
      onReady={enter}
    />
  );
}

async function collectionRows(canvasElement: HTMLElement) {
  const page = within(await searchStoryResults(canvasElement));
  const results = await page.findByRole('region', { name: m.search_results() });
  return waitFor(() => {
    const links = [...results.querySelectorAll<HTMLAnchorElement>('a[data-slot="list-row-link"]')];
    expect(links).toHaveLength(2);
    for (const [index, work] of [atlas, islands].entries()) {
      const link = links[index]!;
      expect(link.href).toContain('/subjects/' + work.id + '/');
      expect(link).toBeVisible();
      const row = link.closest('[data-slot="list-row"]');
      expect(row).toHaveTextContent(query);
      expect(row).toHaveTextContent(m.search_population_global());
    }
    expect(page.queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
    return links[1]!;
  });
}

export const CollectionMembershipWithGlobalRating: Story = {
  name: 'Constructed Collection results with Global ratings',
  render: () => collectionPage(complete),
  play: async ({ canvasElement }) => {
    await collectionRows(canvasElement);
  },
};

async function interruptedSearch(canvasElement: HTMLElement) {
  const page = within(await searchStoryResults(canvasElement));
  await expect(await page.findByText(m.search_reader_results_unavailable())).toBeVisible();
  const retry = page.getByRole('button', { name: m.search_facet_retry() });
  await expect(retry).toBeEnabled();
  await expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
  // Reader admission may replace an in-flight request. End the outage only after the member sees it.
  selectCollection('ready');
  return retry;
}

export const CollectionSearchInterrupted: Story = {
  name: 'Retry a constructed Collection search',
  render: () => collectionPage(interrupted),
  play: async ({ canvasElement }) => {
    await interruptedSearch(canvasElement);
  },
};

export const CollectionRetryAndReturn: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  render: () => collectionPage(interrupted),
  play: async ({ canvas, canvasElement, userEvent, step }) => {
    await pageReady({ canvasElement });
    const { router, queryClient } = visit!;
    const origin = router.state.location.publicHref;
    const retained = () => {
      expect(queryClient.getQueryData(sessionQuery.queryKey)).toMatchObject({
        state: 'signed-in',
        subject: searchHistoryAccount,
      });
      const current = router.state.location.publicHref;
      expect(current).toBe(origin);
      const params = new URL(current, location.origin).searchParams;
      expect(params.get('filter')).toBe(membership);
      expect(params.get('q')).toBe(query);
      expect(params.get('sort')).toBe('rating');
      expect(params.has('ratingPopulation')).toBe(false);
      expect(searchStoryField(canvasElement)).toHaveValue(query);
      expect(canvasElement.querySelector('[data-header-search]')).toHaveTextContent(collection.title);
      expect(canvasElement.querySelector('[data-search-order] summary')).toHaveTextContent(m.search_sort_rating());
    };

    await step('Retry the same collection and Global order', async () => {
      const retry = await interruptedSearch(canvasElement);
      await waitFor(retained);
      await userEvent.click(retry);
      await collectionRows(canvasElement);
      await waitFor(retained);
      const order = canvasElement.querySelector<HTMLElement>('[data-search-order] summary')!;
      await userEvent.click(order);
      await expect(await canvas.findByRole('combobox', { name: m.search_population_label() })).toHaveTextContent(
        m.search_population_global(),
      );
      await userEvent.click(order);
    });

    await step('Open Islands Written in Blue and return to its ranked row', async () => {
      const hit = await collectionRows(canvasElement);
      const href = hit.getAttribute('href');
      hit.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(href);
        expect(canvas.getByRole('heading', { level: 1, name: islands.labels.en })).toBeVisible();
        expect(canvasElement).toHaveTextContent(query);
      });
      router.history.back();
      const restored = await collectionRows(canvasElement);
      await waitFor(() => {
        retained();
        expect(restored).toHaveAttribute('href', href);
        expect(restored).toHaveFocus();
      });
    });
  },
};

export const CollectionAccessDenied: Story = {
  name: 'Constructed Collection refusal',
  render: () => collectionPage(denied),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText(m.discovery_denied())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
    await expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
  },
};

const realmOrder = {
  q: 'Nao Mizuno',
  type: 'schema:Book',
  filter: JSON.stringify({ collection: { id: collectionReviewIds.books } }),
  sort: 'rating',
  ratingPopulation: reviewId(751),
  cursor: 'next-window',
};
let orderVisit: PageStoryContext | undefined;

function realmOrderPage() {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/search?${new URLSearchParams(realmOrder)}`}
      prepareFixture={() => prepareCollectionVisit('books', getLocale())}
      onReady={(context) => {
        orderVisit = context;
        return () => {
          if (orderVisit === context) orderVisit = undefined;
        };
      }}
    />
  );
}

export const RealmRatingUnavailable: Story = {
  name: 'Open the original Collection when Realm ordering is unsupported',
  render: realmOrderPage,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const open = () => canvas.findByRole('link', { name: m.search_population_collection_open() });
    const link = await open();
    const { router } = orderVisit!;
    const origin = router.state.location.publicHref;
    await expect(link).toHaveAttribute('href', `/${getLocale()}/collections/${collectionReviewIds.books}`);
    await expect(canvas.queryByRole('link', { name: m.search_population_retry() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
    await expect(canvas.queryByRole('navigation', { name: m.search_window_navigation() })).toBeNull();
    await expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
    link.focus();
    await userEvent.keyboard('{Enter}');
    // A different author follows the first book in the original Collection.
    await expect(await canvas.findByRole('link', { name: 'A Garden for the Rain' })).toBeVisible();
    router.history.back();
    await expect(await open()).toBeVisible();
    await expect(router.state.location.publicHref).toBe(origin);
    const params = new URL(origin, location.origin).searchParams;
    for (const [key, value] of Object.entries(realmOrder)) await expect(params.get(key)).toBe(value);
  },
};

export const CollectionOrderDraft: Story = {
  name: 'Keep the current search while editing an unsupported Collection order',
  tags: ['!dev', '!autodocs', 'interaction'],
  render: realmOrderPage,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const original = await canvas.findByRole('link', { name: m.search_population_collection_open() });
    const { router } = orderVisit!;
    const origin = router.state.location;
    const form = canvasElement.querySelector<HTMLFormElement>('[data-search-order] form')!;
    const order = within(form).getByLabelText(m.search_sort_label());
    const population = within(form).getByLabelText(m.search_population_label());
    const apply = within(form).getByRole('button', { name: m.search_sort_submit_button() });
    await expect(apply).toBeDisabled();
    await expect(apply).toHaveAccessibleDescription(m.search_collection_apply_blocked());
    await expect(order).toBeEnabled();
    await expect(population).toBeEnabled();
    form.requestSubmit();
    await chooseSelectValue(population, '');
    await expect(new FormData(form).get('ratingPopulation')).toBe('');
    await expect(apply).toBeDisabled();
    await chooseSelectValue(order, '');
    await expect(new FormData(form).get('sort')).toBe('');
    await expect(apply).toBeDisabled();
    await chooseSelectValue(population, realmOrder.ratingPopulation);
    await chooseSelectValue(order, 'rating');
    form.requestSubmit();
    const filters = await openStoryFilters(canvasElement);
    await expect(within(filters).getByRole('button', { name: filterApplicationCopy(getLocale()).apply })).toBeDisabled();
    filters.requestSubmit();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(original).toBeVisible());
    await expect(router.state.location.publicHref).toBe(origin.publicHref);
    await expect(router.state.location.state.__TSR_key).toBe(origin.state.__TSR_key);
    await expect(original).toHaveAttribute('href', `/${getLocale()}/collections/${collectionReviewIds.books}`);
  },
};

export const SignedOutScopedReturn: Story = {
  name: 'Expired session retains the entire scoped return URL',
  render: () => {
    const state = searchLoaderDeps({
      q: 'Mira',
      sort: 'rating',
      filter: realmFilter,
      ratingPopulation: ratingPopulationId,
    });
    return (
      <PatternStory path={discoverySearchHref(getLocale(), state)}>
        <AppShell>
          <SearchPage
            standalone
            query={state.query}
            data={{ ...searchUnavailablePage(state), recovery: { status: 'session' } }}
            locale={getLocale()}
            session='["signed-out"]'
          />
        </AppShell>
      </PatternStory>
    );
  },
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const signIn = await within(main).findByRole('link', { name: /Sign in/ });
    const returnTo = new URL(
      new URL(signIn.getAttribute('href')!, 'https://example.test').searchParams.get('return_to')!,
      'https://example.test',
    );
    await expect(returnTo.searchParams.get('ratingPopulation')).toBe(ratingPopulationId);
    await expect(returnTo.searchParams.get('filter')).toBe(realmFilter);
  },
};

export const MalformedResourceRemainsCorrectable: Story = {
  name: 'Malformed Realm scope remains correctable',
  render: () => (
    <PageStory visitor="Signed In" path={`/search?q=Mira&filter=${encodeURIComponent('{"realm":{"id":"bad"}}')}`} />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const input = within(canvasElement).getByRole('textbox');
    await expect(input).toHaveValue('{"realm":{"id":"bad"}}');
  },
};

export const MalformedPopulationRemainsCorrectable: Story = {
  name: 'Malformed rating population remains correctable',
  render: () => <PageStory visitor="Signed In" path="/search?q=Mira&ratingPopulation=not-a-realm-id" />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const input = within(canvasElement).getByRole('textbox');
    await expect(input).toHaveValue('not-a-realm-id');
  },
};

function ConstructedRatingOutcome({ readiness }: { readiness: RealmRatingReadiness }) {
  const state = searchLoaderDeps({
    q: 'Mira',
    filter: collectionFilter,
    sort: 'rating',
    ratingPopulation: ratingPopulationId,
    cursor: 'opaque-rating-cursor',
  });
  const data = {
    ...searchUnavailablePage(state),
    recovery: { status: 'ready' as const },
    discovery: { status: 'ready' as const, page: discoveryExample },
    ...(state.ratingPopulation ? { ratingPopulation: state.ratingPopulation } : {}),
    ratingReadiness: readiness,
  };
  return (
    <PatternStory path={discoverySearchHref(getLocale(), state)}>
      <AppShell>
        <SearchPage query={state.query} data={data} locale={getLocale()} session='["signed-in","story-reader"]' />
      </AppShell>
    </PatternStory>
  );
}

export const ConstructedPreparingOrder: Story = {
  name: 'Constructed native preparing state',
  render: () => <ConstructedRatingOutcome readiness={{ status: 'preparing' }} />,
};

export const ConstructedRefusedOrder: Story = {
  name: 'Constructed native refused state',
  render: () => <ConstructedRatingOutcome readiness={{ status: 'refused' }} />,
};

export const ConstructedRestartOrder: Story = {
  name: 'Constructed native generation restart',
  render: () => <ConstructedRatingOutcome readiness={{ status: 'generation-change' }} />,
};
