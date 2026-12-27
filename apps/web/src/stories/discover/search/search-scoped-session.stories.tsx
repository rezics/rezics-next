import { searchPageAction } from './search-results-story';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { AppShell } from '../../../shell/shell';
import { discoveryExample } from '../../../kernel/fake/search-discovery';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { collectionReviewIds, prepareCollectionVisit } from '../../../kernel/fake/a-collection-review';
import { reviewId } from '../../../kernel/fixtures/collection-showcase';
import { SearchPage } from '../../../search/search';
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
          'Scoped results and native rating outcomes use constructed data. Web cannot order Collection members by Realm rating. Open the original Collection to browse its entries without search filters.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const CollectionMembershipWithGlobalRating: Story = {
  name: 'Signed-in Collection results and native Global rating',
  render: () => (
    <PageStory visitor="Signed In" path={`/search?q=Mira&sort=rating&filter=${encodeURIComponent(collectionFilter)}`} />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    await expect(await within(canvasElement).findByRole('heading', { name: 'Mira Reading Room' })).toBeVisible();
    const more = within(canvasElement).queryByRole('link', searchPageAction(m.search_window_next()));
    if (more)
      await expect(new URL(more.getAttribute('href')!, 'https://example.test').searchParams.get('filter')).toBe(
        collectionFilter,
      );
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

export const RealmRatingUnavailable: Story = {
  name: 'Open the original Collection when Realm ordering is unsupported',
  render: () => (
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
  ),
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
