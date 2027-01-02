import {
  openStoryFilters,
  openStoryRatingPopulation,
  openStorySearch,
  searchPageAction,
  searchStoryField,
  searchStoryResults,
} from './search-results-story';
import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { AppShell } from '../../../shell/shell';
import {
  collectionReviewCard,
  collectionReviewIds,
  prepareCollectionVisit,
  preparedBook,
  selectBookListReview,
  type CollectionSearchOutcome,
  type PrivateCollectionReads,
} from '../../../kernel/fake/a-collection-review';
import {
  interfaceRealmId,
  interfaceRealmTitle,
  prepareRealmParticipationFixture,
} from '../../../kernel/fake/realm-home-interface';
import { prepareSearchHistory, searchHistoryAccount } from '../../../kernel/fake/search-history';
import { bookReviewMembers, reviewBooks, reviewCreators, reviewId } from '../../../kernel/fixtures/collection-showcase';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { sessionQueryKey, signedOutSession } from '../../../session/browser-state';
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
    admitted: ['search', 'search_advanced', 'personal_library', 'collections'],
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component:
          'The actual Search route reads simulated catalogue pages. Search the entire Collection for Nao Mizuno. Change the rating population, compare the returned order with Global card values and return to the selected book. A separate 420-book example uses prepared, 100-result pages. Only the short protocol examples inject a continuation.',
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

function selectCollection(
  outcome: CollectionSearchOutcome,
  privateReads?: PrivateCollectionReads,
  releaseResponse?: Promise<void>,
) {
  selectBookListReview({
    collection: 'books',
    accountId: searchHistoryAccount,
    query: outcome === 'long' ? 'The' : query,
    outcome,
    privateReads,
    releaseResponse,
  });
}

function collectionFixture(outcome: CollectionSearchOutcome, privateReads?: PrivateCollectionReads) {
  return () => {
    const requests = prepareStoryServerRequests();
    const close = prepareCollectionVisit('books', getLocale());
    const leave = prepareRealmParticipationFixture(true);
    const release = prepareHistory();
    if (privateReads) privateReads.length = 0;
    selectCollection(outcome, privateReads);
    return () => {
      selectBookListReview(undefined, false);
      release();
      leave();
      close();
      requests();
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

function collectionPage(prepareFixture: typeof complete, path = address) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={searchHistoryAccount}
      credentialMode="session"
      path={path}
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
      expect(row).toHaveTextContent('Global');
    }
    expect(page.queryByRole('link', searchPageAction(m.search_more()))).toBeNull();
    return links[1]!;
  });
}

export const CollectionMembershipWithGlobalRating: Story = {
  name: 'Collection results with Global ratings',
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
  name: 'Retry a Collection search',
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
      expect(canvasElement.querySelector('button[data-search-order]')).toHaveTextContent(m.search_sort_rating());
    };

    await step('Retry the same collection and Global order', async () => {
      const retry = await interruptedSearch(canvasElement);
      await waitFor(retained);
      await userEvent.click(retry);
      await collectionRows(canvasElement);
      await waitFor(retained);
      const order = await openStoryRatingPopulation(canvasElement);
      await expect(await within(order).findByRole('group', { name: m.search_population_label() })).toHaveTextContent(
        m.search_population_global(),
      );
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(canvasElement.querySelector('button[data-search-order]')).toHaveFocus());
    });

    await step('Open Islands Written in Blue and return to its ranked row', async () => {
      const hit = await collectionRows(canvasElement);
      const href = hit.getAttribute('href');
      hit.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(href);
        expect(canvas.getByRole('heading', { level: 1, name: islands.labels.en! })).toBeVisible();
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
  name: 'Collection access denied',
  render: () => collectionPage(denied),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText(m.discovery_denied())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
    await expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
  },
};

const realmOrder = {
  q: 'Nao Mizuno',
  kinds: 'account',
  filter: membership,
  sort: 'rating',
  ratingPopulation: interfaceRealmId,
  cursor: 'next-window',
};
let orderVisit: PageStoryContext | undefined;

function realmOrderPage() {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={searchHistoryAccount}
      path={`/search?${new URLSearchParams(realmOrder)}`}
      prepareFixture={complete}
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
  name: 'Open the original Collection when a result kind is unsupported',
  render: realmOrderPage,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const open = () => canvas.findByRole('link', { name: m.search_population_collection_open() });
    const link = await open();
    const { router } = orderVisit!;
    const origin = router.state.location.publicHref;
    await expect(link).toHaveAttribute('href', `/${getLocale()}/collections/${collectionReviewIds.books}`);
    await expect(canvas.queryByRole('link', { name: m.search_population_retry() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
    await expect(canvas.queryByRole('link', searchPageAction(m.search_more()))).toBeNull();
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
    const order = canvasElement.querySelector('button[data-search-order]')!;
    await expect(order).toBeDisabled();
    await expect(order).toHaveAccessibleDescription(m.search_collection_apply_blocked());
    await expect(canvasElement.ownerDocument.querySelector('[data-search-order-form]')).toBeNull();
    const filters = await openStoryFilters(canvasElement);
    await expect(
      within(filters).getByRole('button', { name: filterApplicationCopy(getLocale()).apply }),
    ).toBeDisabled();
    filters.requestSubmit();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(original).toBeVisible());
    await expect(router.state.location.publicHref).toBe(origin.publicHref);
    await expect(router.state.location.state.__TSR_key).toBe(origin.state.__TSR_key);
    await expect(original).toHaveAttribute('href', `/${getLocale()}/collections/${collectionReviewIds.books}`);
  },
};

const rankedQuery = {
  q: query,
  type: 'schema:Book',
  filter: membership,
  'r.schema:wordCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '115599.9999999999999999' }),
  sort: 'rating',
  ratingPopulation: interfaceRealmId,
};
const rankedPath = '/search?' + new URLSearchParams(rankedQuery);
const standaloneRanking = collectionFixture('standalone');

async function firstSubject(canvasElement: HTMLElement, id: string) {
  const region = await searchStoryResults(canvasElement);
  return waitFor(() => {
    const row = region.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]');
    expect(row).toBeVisible();
    expect(row!.closest('[inert]')).toBeNull();
    expect(row!.href).toContain('/subjects/' + id + '/');
    expect(row!.closest('[data-slot="list-row"]')).toHaveTextContent('Global');
    return row!;
  });
}

// The two-book examples inject a short response only to exercise protocol handling.
const injectedContinuation = collectionFixture('windowed');
const longCollection = collectionFixture('long');
export const CollectionFullPage: Story = {
  name: 'Read all 42 matches in the Collection window',
  render: () => collectionPage(longCollection, '/search?' + new URLSearchParams({ filter: membership, q: 'The' })),
  play: async ({ canvasElement, canvas, userEvent }) => {
    const region = await searchStoryResults(canvasElement);
    const links = await waitFor(() => {
      const rows = [...region.querySelectorAll<HTMLAnchorElement>('a[data-slot="list-row-link"]')];
      expect(new Set(rows.map((link) => link.href)).size).toBe(42);
      expect(rows).toHaveLength(42);
      return rows;
    });
    const { router } = visit!;
    const origin = router.state.location.publicHref;
    for (const index of [20, 41]) {
      const target = links[index]!.getAttribute('href');
      const current = await searchStoryResults(canvasElement);
      const link = current.querySelector<HTMLAnchorElement>(`a[href="${target}"]`)!;
      link.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(target);
        expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('The ');
      });
      router.history.back();
      const restored = await searchStoryResults(canvasElement);
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(origin);
        expect(restored.querySelector(`a[href="${target}"]`)).toHaveFocus();
      });
    }
  },
};

export const CollectionRealmRating: Story = {
  name: 'Search this Collection by a Realm’s standard rating',
  render: () => collectionPage(complete, rankedPath),
  play: async ({ canvas, canvasElement }) => {
    await firstSubject(canvasElement, islands.id);
    const results = await searchStoryResults(canvasElement);
    const rows = [...results.querySelectorAll<HTMLAnchorElement>('a[data-slot="list-row-link"]')];
    expect(rows).toHaveLength(2);
    expect(rows[1]!.href).toContain('/subjects/' + atlas.id + '/');
    expect(canvas.queryByRole('link', searchPageAction(m.search_more()))).toBeNull();
    await waitFor(() =>
      expect(canvas.getByRole('group', { name: m.search_population_label() })).toHaveTextContent(interfaceRealmTitle),
    );
  },
};

export const CollectionFromReading: Story = {
  name: 'Search the Collection, choose a Realm and follow an injected continuation',
  tags: ['!dev', '!autodocs', 'interaction'],
  render: () => collectionPage(injectedContinuation, '/collections/' + collection.id),
  play: async ({ canvas, canvasElement, userEvent, step }) => {
    await step('Start in the whole Collection in name order, then use words', async () => {
      await userEvent.click(await canvas.findByRole('link', { name: m.search_collection_all() }));
      await firstSubject(canvasElement, reviewBooks[1]!.id);
      const { input } = await openStorySearch(canvasElement);
      await userEvent.type(input, query);
      await userEvent.keyboard('{Enter}');
      await firstSubject(canvasElement, atlas.id);
      await expect(searchStoryField(canvasElement)).toHaveValue(query);
    });
    await step('Choose the Realm for Top rated and apply both choices', async () => {
      const form = await openStoryRatingPopulation(canvasElement);
      const apply = within(form).getByRole('button', { name: m.search_sort_submit_button() });
      await expect(new FormData(form).get('sort')).toBe('rating');
      await userEvent.click(await within(form).findByRole('button', { name: m.realm_picker_choose() }));
      await expect(apply).toBeDisabled();
      const directory = within(canvasElement.ownerDocument.body);
      await chooseSelectValue(await directory.findByRole('combobox', { name: m.realms_heading() }), interfaceRealmId);
      await userEvent.click(await directory.findByRole('button', { name: m.home_realm_select() }));
      await waitFor(() => expect(apply).toBeEnabled());
      await userEvent.click(apply);
      await firstSubject(canvasElement, islands.id);
    });
    await step('Follow the injected continuation, then return', async () => {
      const { router } = visit!;
      const origin = router.state.location.publicHref;
      const params = new URL(origin, location.origin).searchParams;
      expect(params.get('q')).toBe(query);
      expect(params.get('filter')).toBe(membership);
      expect(params.get('ratingPopulation')).toBe(interfaceRealmId);
      await userEvent.click(await canvas.findByRole('link', searchPageAction(m.search_more())));
      const second = () =>
        canvasElement.querySelector<HTMLAnchorElement>(
          `[data-search-hit] a[data-slot="list-row-link"][href*="/subjects/${atlas.id}/"]`,
        );
      await waitFor(() => expect(second()).toHaveFocus());
      await firstSubject(canvasElement, islands.id);
      expect(router.state.location.publicHref).toBe(origin);
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(router.state.location.publicHref).toContain('/subjects/' + atlas.id + '/'));
      router.history.back();
      await waitFor(() => expect(second()).toHaveFocus());
      expect(router.state.location.publicHref).toBe(origin);
    });
  },
};

export const CollectionChanged: Story = {
  name: 'Restart the same filtered search after an injected continuation expires',
  render: () => collectionPage(injectedContinuation, rankedPath),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await firstSubject(canvasElement, islands.id);
    selectCollection('restart');
    await userEvent.click(await canvas.findByRole('link', searchPageAction(m.search_more())));
    const restart = await canvas.findByText(m.discovery_restart_action());
    expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
    selectCollection('ready');
    await userEvent.click(restart);
    await firstSubject(canvasElement, islands.id);
    const params = new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
    expect(params.has('cursor')).toBe(false);
    for (const [key, value] of Object.entries(rankedQuery)) expect(params.get(key)).toBe(value);
  },
};

const refused = collectionFixture('unsupported');
export const CollectionPlanRefused: Story = {
  name: 'Return to the original Collection when the selected plan is unsupported',
  render: () => collectionPage(refused, rankedPath),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: m.search_population_collection_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/collections/${collection.id}`,
    );
    expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
  },
};

const privateReads: PrivateCollectionReads = [];
const privateCollection = collectionFixture('ready', privateReads);

export const PrivateCollectionSessionEnded: Story = {
  name: 'Retire the complete private Collection when the session ends',
  render: () => collectionPage(privateCollection, rankedPath),
  play: async ({ canvas, canvasElement, step }) => {
    await step('Read both matches and the private search tools on the first page', async () => {
      await firstSubject(canvasElement, islands.id);
      const rows = canvasElement.querySelectorAll<HTMLAnchorElement>(
        '[data-search-results] a[data-slot="list-row-link"]',
      );
      expect(rows).toHaveLength(2);
      expect(rows[1]!.href).toContain('/subjects/' + atlas.id + '/');
      expect(canvas.queryByRole('link', searchPageAction(m.search_more()))).toBeNull();
      await waitFor(() => {
        expect(canvasElement.querySelector('[data-header-search]')).toHaveTextContent(collection.title);
        expect(canvas.getByRole('group', { name: m.search_population_label() })).toHaveTextContent(interfaceRealmTitle);
      });
      expect(canvas.getByRole('button', { name: m.feeds_search_save() })).toBeVisible();
      expect(canvas.getByText(m.search_analysis())).toBeInTheDocument();
    });
    await step('Recheck this exact private search as the signed-out reader', async () => {
      const { router, queryClient } = visit!;
      const address = router.state.location.publicHref;
      setStoryRequestContext({ visitor: 'Signed Out', url: address });
      queryClient.setQueryData(sessionQueryKey, signedOutSession);
      await expect(await canvas.findByText(m.discovery_denied())).toBeVisible();
      expect(router.state.location.publicHref).toBe(address);
      const params = new URL(address, location.origin).searchParams;
      for (const [key, value] of Object.entries(rankedQuery)) expect(params.get(key)).toBe(value);
      const first = privateReads[0]!;
      expect(first.authenticated).toBe(true);
      expect(first.input).toMatchObject({
        limit: 100,
        text: query,
        sort: 'rating',
        population: { realm: interfaceRealmId },
        filter: {
          and: [
            { collection: { id: collection.id } },
            { type: { in: [rankedQuery.type] } },
            { statement: { property: 'schema:wordCount', range: JSON.parse(rankedQuery['r.schema:wordCount']) } },
          ],
        },
      });
      expect(first.input.cursor).toBeUndefined();
      expect(privateReads.at(-1)?.authenticated).toBe(false);
      for (const { input } of privateReads) expect(input).toEqual(first.input);
      expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
      expect(canvasElement).not.toHaveTextContent(interfaceRealmTitle);
      expect(canvasElement).not.toHaveTextContent(collection.title);
      expect(searchStoryField(canvasElement)).toHaveValue(query);
      expect(canvas.getByRole('button', { name: m.search_edit_criteria() })).toBeEnabled();
      const signIn = canvasElement.querySelector<HTMLAnchorElement>('[data-shell-sign-in]')!;
      expect(signIn).toBeVisible();
      expect(new URL(signIn.href).searchParams.get('return_to')).toBe(address);
      expect(canvas.queryByText(m.feeds_search_save())).toBeNull();
      expect(canvas.queryByText(m.search_analysis())).toBeNull();
      expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
    });
  },
};

export const CollectionCredentialRevoked: Story = {
  name: 'Retain sign-in return on credential loss during an injected continuation',
  render: () => collectionPage(injectedContinuation, rankedPath),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await firstSubject(canvasElement, islands.id);
    selectCollection('revoked');
    const next = await canvas.findByRole('link', searchPageAction(m.search_more()));
    const href = next.getAttribute('href');
    await userEvent.click(next);
    await expect(await canvas.findByText(m.search_recovery_session())).toBeVisible();
    const challenge = canvasElement.querySelector<HTMLElement>('[data-search-recovery="session"]')!;
    const link = within(challenge).getByRole('link', { name: m.account_sign_in() });
    expect(new URL(link.getAttribute('href')!, location.origin).searchParams.get('return_to')).toBe(href);
    expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
    expect(canvas.queryByText(interfaceRealmTitle, { exact: false })).toBeNull();
    expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
  },
};

const saved = {
  id: '0193ca00-0000-7000-8000-000000000107',
  title: 'Club reading',
  pinned: true,
  query: new URLSearchParams(rankedQuery).toString(),
};
function savedFixture(feed: typeof saved, prepare: typeof complete) {
  return () => {
    const preferences = prepareRoutedReadingFixture(
      searchHistoryAccount,
      readingFixture('default', {
        sidebar: { ...defaultSidebar, feedTabs: ['home', 'following', feed.id], searchFeeds: [feed] },
      }),
    );
    const leave = prepare();
    return () => {
      leave();
      preferences();
    };
  };
}

const prepareSaved = savedFixture(saved, complete);

export const SavedCollectionOrder: Story = {
  name: 'Resume the saved Collection search in its Realm order',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/feeds/${saved.id}`}
      accountId={searchHistoryAccount}
      prepareSessionOnEntry
      prepareFixture={prepareSaved}
      onReady={enter}
    />
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const edit = await canvas.findByRole('button', { name: m.search_edit_criteria() });
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-search-feed] a[data-slot="list-row-link"]')?.getAttribute('href'),
      ).toContain('/subjects/' + islands.id + '/'),
    );
    await userEvent.click(edit);
    await firstSubject(canvasElement, islands.id);
    const params = new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
    for (const [key, value] of Object.entries(rankedQuery)) expect(params.get(key)).toBe(value);
  },
};

const preparedQuery = {
  type: rankedQuery.type,
  filter: membership,
  'r.schema:wordCount': rankedQuery['r.schema:wordCount'],
};
const preparedPath = '/search?' + new URLSearchParams(preparedQuery);
const activeReads: PrivateCollectionReads = [];
const building = collectionFixture('preparing', activeReads);
const stopChecking = () => ({ name: m.search_collection_check_stop() });

// Cross the simulated server's one-second Retry-After to detect an unexpected request.
async function noBackgroundRead() {
  const before = activeReads.length;
  await new Promise((resolve) => setTimeout(resolve, 1150));
  expect(activeReads).toHaveLength(before);
}

function preparedRows(root: HTMLElement, first: number) {
  return waitFor(
    () => {
      const batch = [...root.querySelectorAll<HTMLElement>('[data-search-batch]')].find(
        (element) =>
          !element.closest('[inert]') &&
          element
            .querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]')
            ?.href.includes('/subjects/' + preparedBook(first).id + '/'),
      );
      const links = [...(batch?.querySelectorAll<HTMLAnchorElement>('a[data-slot="list-row-link"]') ?? [])];
      expect(links).toHaveLength(Math.min(100, 420 - first));
      expect(links[0]?.href).toContain('/subjects/' + preparedBook(first).id + '/');
      return links;
    },
    { timeout: 8000 },
  );
}

export const PreparingCollection: Story = {
  name: 'Results arrive as the Collection is prepared',
  render: () => collectionPage(building, preparedPath),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole('button', stopChecking())).toBeEnabled();
    expect(canvasElement.querySelector('[data-search-results] a')).toBeNull();
    expect(canvas.queryByText(m.feeds_search_save())).toBeNull();
    selectCollection('prepared', activeReads);
    await preparedRows(canvasElement, 0);
  },
};

export const PreparedCollectionReturn: Story = {
  name: 'Return to the second namesake in 420 books after preparation',
  tags: ['!dev', '!autodocs', 'interaction'],
  render: PreparingCollection.render!,
  play: async ({ canvas, canvasElement, userEvent, step }) => {
    await canvas.findByRole('button', stopChecking());
    const { router } = visit!;
    const origin = router.state.location;
    const first = activeReads.at(-1)!;
    await step('Pause while hidden and resume one request per advice', async () => {
      const before = activeReads.length;
      const previous = Object.getOwnPropertyDescriptor(document, 'visibilityState');
      try {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
        await noBackgroundRead();
        expect(activeReads).toHaveLength(before);
      } finally {
        if (previous) Object.defineProperty(document, 'visibilityState', previous);
        else Reflect.deleteProperty(document, 'visibilityState');
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('online'));
      }
      await waitFor(() => expect(activeReads).toHaveLength(before + 1), { timeout: 4000 });
      selectCollection('prepared', activeReads);
      const rows = await preparedRows(canvasElement, 0);
      expect(activeReads).toHaveLength(before + 2);
      expect(activeReads.at(-1)!.at - activeReads.at(-2)!.at).toBeGreaterThanOrEqual(1000);
      for (const read of activeReads) expect(read.input).toEqual(first.input);
      expect(first.input.limit).toBe(100);
      expect(first.input.cursor).toBeUndefined();
      expect(rows[99]!.href).toContain('/subjects/' + preparedBook(99).id + '/');
      expect(router.state.location.publicHref).toBe(origin.publicHref);
      expect(router.state.location.state.__TSR_key).toBe(origin.state.__TSR_key);
    });
    await step('Choose the second author, then recheck the same window on Back', async () => {
      await userEvent.click(canvas.getAllByRole('link', searchPageAction(m.search_more()))[0]!);
      const rows = await preparedRows(canvasElement, 100);
      const destination = rows[0]!;
      const current = router.state.location.publicHref;
      expect(current).toBe(origin.publicHref);
      const cursor = destination.closest<HTMLElement>('[data-search-batch]')!.dataset.searchBatch;
      expect(cursor).toBeTruthy();
      expect(activeReads.at(-1)!.input).toEqual({ ...first.input, cursor });
      expect(preparedBook(99).labels.en).toBe(preparedBook(100).labels.en);
      expect(destination.closest('[data-slot="list-row"]')).toHaveTextContent(preparedBook(100).creator!.label);
      destination.focus();
      await userEvent.keyboard('{Enter}');
      await expect(await canvas.findByRole('heading', { name: preparedBook(100).labels.en!, level: 1 })).toBeVisible();
      selectCollection('preparing', activeReads);
      router.history.back();
      await canvas.findByRole('button', stopChecking());
      selectCollection('prepared', activeReads);
      const restored = await preparedRows(canvasElement, 100);
      await waitFor(() => expect(restored[0]).toHaveFocus());
      expect(router.state.location.publicHref).toBe(current);
      const restoredReads = activeReads.slice(-2).map(({ input }) => input);
      expect(restoredReads).toContainEqual({ ...first.input, cursor });
    });
  },
};

// Retain only a count for the story. The synthetic server checks continuity without printing the visit.
let sharedReads = 0;
const prepareSharedVisit = () => startSharedVisit(false);
const prepareTagVisit = () => startSharedVisit(true);
function startSharedVisit(pageTags: boolean) {
  const requests = prepareStoryServerRequests();
  const close = prepareCollectionVisit('books', getLocale());
  sharedReads = 0;
  let first: string | undefined;
  selectBookListReview({
    collection: 'books',
    accountId: searchHistoryAccount,
    query: pageTags ? 'Harbour Journal' : '',
    outcome: 'prepared',
    pageTags,
    sharedVisit(visit) {
      if (pageTags) return 'ready';
      first ??= visit;
      if (visit !== first) return 'changed';
      sharedReads++;
      if (sharedReads === 9) return 'interrupted';
      // Eight committed steps, an unmarked outage, then 120 more steps before the first complete page.
      return sharedReads <= 129 ? 'progress' : 'ready';
    },
  });
  return () => {
    selectBookListReview(undefined, false);
    close();
    requests();
  };
}

export const SharedCollectionVisit: Story = {
  name: 'Check a shared Collection without signing in',
  render: () => (
    <PageStory visitor="Signed Out" path={preparedPath} prepareFixture={prepareSharedVisit} onReady={enter} />
  ),
};

const tagQuery = {
  ...preparedQuery,
  q: 'Harbour Journal',
  'r.schema:wordCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '80000', lte: '120000' }),
  'r.rezics:chapterCount': JSON.stringify({ type: 'quantity', unit: '1', gte: '101' }),
};

export const SharedBookTags: Story = {
  name: 'Tags from this page while Collection choices are preparing',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={'/search?' + new URLSearchParams(tagQuery)}
      prepareFixture={prepareTagVisit}
      onReady={enter}
    />
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const next = () => canvas.getAllByRole('link', searchPageAction(m.search_more()))[0]!;
    const search = () => new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
    await preparedRows(canvasElement, 0);
    const first = within(await openStoryFilters(canvasElement));
    await expect(await first.findByText(m.search_collection_page_tags())).toBeVisible();
    expect(first.getAllByRole('checkbox', { name: /Lighthouses/ })).toHaveLength(1);
    expect(first.queryByRole('checkbox', { name: /Ferries/ })).toBeNull();
    expect(first.getByDisplayValue('80000')).toBeEnabled();
    expect(first.getByDisplayValue('101')).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(next());
    await preparedRows(canvasElement, 100);
    const second = within(await openStoryFilters(canvasElement));
    expect(second.queryByRole('checkbox', { name: /Lighthouses/ })).toBeNull();
    await userEvent.click(await second.findByRole('button', { name: /Ferries/ }));
    const retry = second.getByRole('button', { name: m.search_facet_retry() });
    await waitFor(() => expect(retry).toBeEnabled(), { timeout: 4000 });
    await userEvent.click(retry);
    await waitFor(() => expect(retry).toBeEnabled(), { timeout: 4000 });
    expect(search().has('condition')).toBe(false);
    expect(search().has('cursor')).toBe(false);
    await userEvent.click(second.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
    await preparedRows(canvasElement, 0);
    const excluded = { not: { statement: { property: 'schema:keywords', in: [reviewId(7101)] } } };
    expect(JSON.parse(String(search().get('condition')))).toEqual(excluded);
    expect(search().has('cursor')).toBe(false);
    for (const [key, value] of Object.entries(tagQuery)) expect(search().get(key)).toBe(value);
    await userEvent.click(next());
    await preparedRows(canvasElement, 200);
    const filtered = within(await openStoryFilters(canvasElement));
    expect(filtered.getByRole('checkbox', { name: /Islands/ })).toBeDisabled();
    const remove = filtered.getByRole('button', { name: /007101/ });
    expect(remove).not.toHaveAccessibleName(/Ferries/);
    await userEvent.click(remove);
    await userEvent.click(filtered.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
    await preparedRows(canvasElement, 0);
    expect(search().has('condition')).toBe(false);
    expect(search().has('cursor')).toBe(false);
    for (const [key, value] of Object.entries(tagQuery)) expect(search().get(key)).toBe(value);
  },
};

export const SharedCollectionContinuation: Story = {
  name: 'Resume a shared Collection after an interruption and reach the second author',
  tags: ['!dev', '!autodocs', 'interaction'],
  render: SharedCollectionVisit.render!,
  play: async ({ canvas, canvasElement, userEvent, step }) => {
    await canvas.findByRole('button', stopChecking());
    const { router } = visit!;
    const origin = router.state.location;
    await step('Stop on an unmarked 503 even with zero delay', async () => {
      const retry = await canvas.findByRole('button', { name: m.search_facet_retry() }, { timeout: 8000 });
      await waitFor(() => expect(retry).toBeEnabled());
      expect(canvas.queryByRole('button', stopChecking())).toBeNull();
      expect(sharedReads).toBe(9);
      await userEvent.click(retry);
      await expect(await canvas.findByRole('button', stopChecking())).toBeEnabled();
      expect(canvasElement.querySelector('[data-search-results] a')).toBeNull();
    });
    await step('Finish 120 committed steps in the same visit without another click', async () => {
      await waitFor(() => expect(sharedReads).toBe(130), { timeout: 60000, interval: 200 });
      const rows = await preparedRows(canvasElement, 0);
      expect(rows[99]!.href).toContain('/subjects/' + preparedBook(99).id + '/');
      expect(router.state.location.publicHref).toBe(origin.publicHref);
      expect(router.state.location.state.__TSR_key).toBe(origin.state.__TSR_key);
    });
    await step('Use the native cursor and restore the same author on Back', async () => {
      await userEvent.click(canvas.getAllByRole('link', searchPageAction(m.search_more()))[0]!);
      const [second] = await preparedRows(canvasElement, 100);
      expect(second!.closest('[data-slot="list-row"]')).toHaveTextContent(preparedBook(100).creator!.label);
      await userEvent.click(second!);
      await expect(await canvas.findByRole('heading', { name: preparedBook(100).labels.en!, level: 1 })).toBeVisible();
      router.history.back();
      const restored = await preparedRows(canvasElement, 100);
      await waitFor(() => expect(restored[0]).toHaveFocus());
      // The preceding batch is visible above the first book in this window.
      expect(sharedReads).toBe(133);
    });
  },
};

const collectionThirdPage = collectionFixture('prepared', activeReads);
export const PreparedCollectionSessionEnded: Story = {
  name: 'Retire a pending check when the reader changes',
  render: () => collectionPage(collectionThirdPage, preparedPath),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await preparedRows(canvasElement, 0);
    const next = () => canvas.getAllByRole('link', searchPageAction(m.search_more()))[0]!;
    await userEvent.click(next());
    await preparedRows(canvasElement, 100);
    selectCollection('preparing', activeReads);
    await userEvent.click(next());
    await canvas.findByRole('button', stopChecking());
    const { router, queryClient } = visit!;
    const address = router.state.location.publicHref;
    const request = activeReads.at(-1)!.input;
    const before = activeReads.length;
    const late = Promise.withResolvers<void>();
    try {
      selectCollection('prepared', activeReads, late.promise);
      await waitFor(() => expect(activeReads).toHaveLength(before + 1), { timeout: 4000 });
      expect(activeReads.at(-1)).toMatchObject({ authenticated: true, input: request });
      setStoryRequestContext({ visitor: 'Signed Out', url: address });
      queryClient.setQueryData(sessionQueryKey, signedOutSession);
      await expect(await canvas.findByText(m.discovery_denied())).toBeVisible();
      const { cursor: retiredCursor, ...criteria } = request;
      expect(retiredCursor).toBeTruthy();
      expect(activeReads.at(-1)).toMatchObject({ authenticated: false, input: criteria });
      expect(activeReads.at(-1)!.input.cursor).toBeUndefined();
    } finally {
      late.resolve();
    }
    await noBackgroundRead();
    expect(canvas.getByText(m.discovery_denied())).toBeVisible();
    expect(router.state.location.publicHref).toBe(address);
    expect(canvas.queryByText(m.search_collection_check_stop())).toBeNull();
    expect(canvasElement.querySelector('[data-search-results] a')).toBeNull();
  },
};

const savedLarge = { ...saved, query: new URLSearchParams(preparedQuery).toString() };
const prepareSavedLarge = savedFixture(savedLarge, building);
export const PreparingSavedCollection: Story = {
  name: 'Stop checking a saved Collection search and distinguish an ordinary outage',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/feeds/${savedLarge.id}`}
      accountId={searchHistoryAccount}
      prepareSessionOnEntry
      prepareFixture={prepareSavedLarge}
      onReady={enter}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', stopChecking()));
    await noBackgroundRead();
    const before = activeReads.length;
    selectCollection('index-wait', activeReads);
    await userEvent.click(canvas.getByRole('button', { name: m.search_collection_check_start() }));
    await expect(await canvas.findByText(m.search_reader_results_not_ready())).toBeVisible();
    expect(activeReads).toHaveLength(before + 1);
    expect(canvas.queryByRole('button', stopChecking())).toBeNull();
    await noBackgroundRead();
    selectCollection('invalid-delay', activeReads);
    await userEvent.click(canvas.getByRole('button', { name: m.search_facet_retry() }));
    await waitFor(() => expect(activeReads).toHaveLength(before + 2));
    await noBackgroundRead();
    expect(canvas.queryByRole('button', stopChecking())).toBeNull();
    expect(canvas.getByRole('button', { name: m.search_edit_criteria() })).toBeEnabled();
  },
};

export const CollectionReaderLoss: Story = {
  name: 'Retire ranked results on denial during an injected continuation',
  render: () => collectionPage(injectedContinuation, rankedPath),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await firstSubject(canvasElement, islands.id);
    selectCollection('denied');
    await userEvent.click(await canvas.findByRole('link', searchPageAction(m.search_more())));
    await expect(await canvas.findByText(m.discovery_denied())).toBeVisible();
    await expect(canvasElement.querySelector('[data-search-results] a[data-slot="list-row-link"]')).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
    const params = new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
    for (const [key, value] of Object.entries(rankedQuery)) expect(params.get(key)).toBe(value);
  },
};

const withoutEditions = { not: { type: { in: ['bf:Instance'] } } };
const addCollection = new URLSearchParams({
  q: query,
  sort: 'rating',
  ratingPopulation: interfaceRealmId,
  condition: JSON.stringify({ and: [withoutEditions] }),
});

export const CollectionFromEditor: Story = {
  name: 'Add a Collection without losing the current rating or exclusion',
  tags: ['!dev', '!autodocs', 'interaction'],
  render: () => collectionPage(standaloneRanking, '/search?' + addCollection),
  play: async ({ canvasElement, userEvent }) => {
    await firstSubject(canvasElement, islands.id);
    const filters = await openStoryFilters(canvasElement);
    const editor = within(filters);
    const open = async (label: string) => {
      const summary = await editor.findByText(label, { selector: 'summary' });
      if (!summary.closest('details')?.open) await userEvent.click(summary);
    };
    await open(m.condition_heading());
    await open(m.condition_add());
    await userEvent.click(
      await editor.findByRole('button', { name: `${m.condition_add()}: ${m.library_following_kind_collection()}` }),
    );
    const apply = editor.getByRole('button', { name: filterApplicationCopy(getLocale()).apply });
    await userEvent.click(await editor.findByRole('button', { name: m.feeds_choose_collection() }));
    const directory = within(canvasElement.ownerDocument.body);
    await userEvent.type(
      await directory.findByRole('textbox', { name: m.board_preview_collection() }),
      '/en/collections/' + collection.id + '{Enter}',
    );
    expect(apply).toBeDisabled();
    await userEvent.click(await directory.findByRole('button', { name: m.collection_picker_use() }));
    expect(new FormData(filters).get('filter')).toBe(membership);
    expect(new FormData(filters).get('condition')).toBe(JSON.stringify(withoutEditions));
    selectCollection('ready');
    await userEvent.click(apply);
    await waitFor(() => {
      const params = new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
      expect(params.get('filter')).toBe(membership);
      expect(params.get('condition')).toBe(JSON.stringify(withoutEditions));
      expect(params.get('ratingPopulation')).toBe(interfaceRealmId);
      expect(params.has('cursor')).toBe(false);
    });
    await firstSubject(canvasElement, islands.id);
    const order = within(await openStoryRatingPopulation(canvasElement));
    await userEvent.click(await order.findByRole('button', { name: m.home_realm_clear() }));
    await userEvent.click(order.getByRole('button', { name: m.search_sort_submit_button() }));
    await firstSubject(canvasElement, atlas.id);
    const global = new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
    expect(global.get('filter')).toBe(membership);
    expect(global.get('condition')).toBe(JSON.stringify(withoutEditions));
    expect(global.get('sort')).toBe('rating');
    expect(global.has('ratingPopulation')).toBe(false);
  },
};

export const RealmTopRated: Story = {
  name: 'Open the Realm’s ranking outside its discussion',
  render: () => collectionPage(standaloneRanking, '/realms/' + interfaceRealmId),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByRole('heading', { name: interfaceRealmTitle, level: 1 })).toBeVisible();
    await userEvent.click(await canvas.findByRole('link', { name: m.search_realm_top_rated() }));
    await firstSubject(canvasElement, islands.id);
    const params = new URL(visit!.router.state.location.publicHref, location.origin).searchParams;
    expect(params.has('filter')).toBe(false);
    expect(params.get('sort')).toBe('rating');
    expect(params.get('ratingPopulation')).toBe(interfaceRealmId);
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

export const EmptyRatingPopulation: Story = {
  name: 'Edit a miss without waiting for unavailable spelling in a Realm rating population',
  render: () => {
    const state = searchLoaderDeps({ q: 'Midra', sort: 'rating', ratingPopulation: ratingPopulationId });
    return (
      <PatternStory path={discoverySearchHref(getLocale(), state)}>
        <AppShell>
          <SearchPage
            standalone
            query={state.query}
            locale={getLocale()}
            session='["signed-in","story-reader"]'
            onRetry={() => {
              throw new Error('No suggestion provider exists for this population');
            }}
            data={{
              ...searchUnavailablePage(state),
              recovery: { status: 'ready' },
              ratingPopulation: ratingPopulationId,
              result: {
                subjects: [],
                next: null,
                as_of: discoveryExample.as_of,
                freshness: { state: 'current' },
                emptyRecovery: { status: 'preparing', alternatives: [], actions: [{ kind: 'edit-query' }] },
              },
            }}
          />
        </AppShell>
      </PatternStory>
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('searchbox', { name: m.search_empty_edit_phrase() })).toHaveValue('Midra');
    await expect(canvas.queryByRole('button', { name: m.search_facet_retry() })).toBeNull();
    await expect(canvas.queryByText(m.search_empty_alternatives_preparing())).toBeNull();
  },
};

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
