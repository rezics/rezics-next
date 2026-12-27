import {
  openStoryFilters,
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
import { bookReviewMembers, reviewBooks, reviewCreators } from '../../../kernel/fixtures/collection-showcase';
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
          'The actual Search route reads simulated catalogue pages. Search the entire Collection for Nao Mizuno. Change the rating population, compare the returned order with Global card values and return to the selected book. The 100-slot request covers at most 99 placements. Only protocol examples inject a continuation.',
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

function selectCollection(outcome: CollectionSearchOutcome, privateReads?: PrivateCollectionReads) {
  selectBookListReview({
    collection: 'books',
    accountId: searchHistoryAccount,
    query: outcome === 'long' ? 'The' : query,
    outcome,
    privateReads,
  });
}

function collectionFixture(outcome: CollectionSearchOutcome, privateReads?: PrivateCollectionReads) {
  return () => {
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
    expect(page.queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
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
      await expect(await canvas.findByRole('group', { name: m.search_population_label() })).toHaveTextContent(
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
    const apply = within(form).getByRole('button', { name: m.search_sort_submit_button() });
    await expect(apply).toBeDisabled();
    await expect(apply).toHaveAccessibleDescription(m.search_collection_apply_blocked());
    await expect(order).toBeEnabled();
    form.requestSubmit();
    await chooseSelectValue(order, '');
    await expect(new FormData(form).get('sort')).toBe('');
    await expect(new FormData(form).get('ratingPopulation')).toBe(interfaceRealmId);
    await expect(apply).toBeDisabled();
    form.requestSubmit();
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
    expect(row!.href).toContain('/subjects/' + id + '/');
    expect(row!.closest('[data-slot="list-row"]')).toHaveTextContent('Global');
    return row!;
  });
}

// Inject Next for protocol handling only. Complete Collection pages cannot have a second window at this limit.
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
    expect(canvas.queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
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
      const summary = canvasElement.querySelector<HTMLElement>('[data-search-order] summary')!;
      await userEvent.click(summary);
      const form = canvasElement.querySelector<HTMLFormElement>('[data-search-order] form')!;
      const apply = within(form).getByRole('button', { name: m.search_sort_submit_button() });
      await chooseSelectValue(within(form).getByLabelText(m.search_sort_label()), 'rating');
      await userEvent.click(await within(form).findByRole('button', { name: m.realm_picker_choose() }));
      await expect(apply).toBeDisabled();
      await chooseSelectValue(
        await within(form).findByRole('combobox', { name: m.realms_heading() }),
        interfaceRealmId,
      );
      await userEvent.click(await within(form).findByRole('button', { name: m.home_realm_select() }));
      await firstSubject(canvasElement, atlas.id);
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
      await userEvent.click(await canvas.findByRole('link', searchPageAction(m.search_window_next())));
      await firstSubject(canvasElement, atlas.id);
      router.history.back();
      await firstSubject(canvasElement, islands.id);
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
    await userEvent.click(await canvas.findByRole('link', searchPageAction(m.search_window_next())));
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
  name: 'Return to the original Collection when this request is too large',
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
      expect(canvas.queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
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
    const next = await canvas.findByRole('link', searchPageAction(m.search_window_next()));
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
function prepareSaved() {
  const requests = prepareStoryServerRequests();
  const preferences = prepareRoutedReadingFixture(
    searchHistoryAccount,
    readingFixture('default', {
      sidebar: { ...defaultSidebar, feedTabs: ['home', 'following', saved.id], searchFeeds: [saved] },
    }),
  );
  const leave = complete();
  return () => {
    leave();
    preferences();
    requests();
  };
}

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

export const CollectionReaderLoss: Story = {
  name: 'Retire ranked results on denial during an injected continuation',
  render: () => collectionPage(injectedContinuation, rankedPath),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await firstSubject(canvasElement, islands.id);
    selectCollection('denied');
    await userEvent.click(await canvas.findByRole('link', searchPageAction(m.search_window_next())));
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
    await userEvent.click(await editor.findByRole('button', { name: m.feeds_choose_collection() }));
    await userEvent.type(
      await editor.findByRole('textbox', { name: m.board_preview_collection() }),
      '/en/collections/' + collection.id + '{Enter}',
    );
    const apply = editor.getByRole('button', { name: filterApplicationCopy(getLocale()).apply });
    expect(apply).toBeDisabled();
    await userEvent.click(await editor.findByRole('button', { name: m.collection_picker_use() }));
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
    const order = within(canvasElement.querySelector<HTMLElement>('[data-search-order]')!);
    await userEvent.click(await order.findByRole('button', { name: m.home_realm_clear() }));
    await firstSubject(canvasElement, islands.id);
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
