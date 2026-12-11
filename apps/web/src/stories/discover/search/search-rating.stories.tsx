import { chooseSelectValue, expectSelectValue } from '../../select-option';
import { mixedResultKindNavigation, searchStoryPath, searchStoryResults } from './search-results-story';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { searchOverlayAt } from '../../../search/search-overlay-address';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import {
  PageStory,
  pagePaths,
  pageReady,
  searchEmptyReady,
  searchRatingReady,
  searchReady,
  searchTypedReady,
} from '../../page';

const meta = {
  title: 'Discover/Search/Header Results',
  id: 'pages-discovery-search',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function SearchStoryPage({ visitor, path }: { visitor: 'Signed In' | 'Signed Out'; path: string }) {
  return <PageStory visitor={visitor} path={searchStoryPath(path)} />;
}

async function openFilters(canvasElement: HTMLElement) {
  const header = within(canvasElement.querySelector<HTMLElement>('[data-shell-header]')!);
  await userEvent.click(await header.findByRole('button', { name: new RegExp(`^${m.search_filters()}`) }));
  return within(await searchStoryResults(canvasElement));
}

async function openFacetControls(context: { canvasElement: HTMLElement }) {
  const results = await openFilters(context.canvasElement);
  return results.findByRole('checkbox', {
    name: getLocale() === 'zh-Hans' ? '寓言' : 'Fable',
  });
}

export const SignedOut: Story = {
  name: 'Signed out',
  play: searchReady,
  render: () => <SearchStoryPage visitor="Signed Out" path={pagePaths.search} />,
};

export const SignedIn: Story = {
  name: 'Member',
  play: searchReady,
  render: () => <SearchStoryPage visitor="Signed In" path={pagePaths.search} />,
};

export const Typed: Story = {
  name: 'Typed query',
  play: searchTypedReady,
  render: () => <SearchStoryPage visitor="Signed Out" path={pagePaths['search-typed']} />,
};

export const EmptyQuery: Story = {
  name: 'Empty query',
  play: async (context) => {
    await pageReady(context);
    await searchStoryResults(context.canvasElement);
    const header = within(context.canvasElement.querySelector<HTMLElement>('[data-shell-header]')!);
    await expect(header.getByRole('combobox', { name: m.search_label() })).toHaveValue('');
  },
  render: () => <SearchStoryPage visitor="Signed Out" path={pagePaths['search-empty-query']} />,
};

export const NoResults: Story = {
  name: 'No results',
  play: searchEmptyReady,
  render: () => <SearchStoryPage visitor="Signed Out" path={pagePaths['search-no-results']} />,
};

export const Facets: Story = {
  name: 'Results with facets',
  play: async (context) => {
    await searchTypedReady(context);
    await expect(await openFacetControls(context)).not.toBeChecked();
  },
  render: () => <SearchStoryPage visitor="Signed Out" path={pagePaths['search-facets']} />,
};

export const ActiveFacet: Story = {
  name: 'Fable facet selected',
  play: async (context) => {
    await searchTypedReady(context);
    await expect(await openFacetControls(context)).toBeChecked();
  },
  render: () => <SearchStoryPage visitor="Signed Out" path={pagePaths['search-facet-active']} />,
};

export const TopRated: Story = {
  name: 'Sorted by rating',
  play: searchRatingReady,
  render: () => <SearchStoryPage visitor="Signed Out" path={pagePaths['search-rating']} />,
};

export const MixedCards: Story = {
  render: () => <SearchStoryPage visitor="Signed Out" path="/search?q=Mira" />,
  play: async (context) => {
    await pageReady(context);
    const results = await searchStoryResults(context.canvasElement);
    await within(results).findByRole('heading', { name: 'Mira Reading Room', level: 2 });
    await expect(results.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(4);
    await mixedResultKindNavigation(context);
    const canvas = within(context.canvasElement);
    const input = canvas.getByRole('combobox', { name: m.search_label() });
    await userEvent.clear(input);
    await userEvent.type(input, 'Mira unavailable{Enter}');
    await expect(await canvas.findByText(m.search_reader_results_unavailable())).toBeVisible();
    await expect(await canvas.findByRole('button', { name: m.search_facet_retry() })).toBeVisible();
  },
};
export const MixedUnavailable: Story = {
  render: () => <SearchStoryPage visitor="Signed Out" path="/search?q=Mira%20unavailable" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.search_reader_results_unavailable())).toBeVisible();
    await expect(await canvas.findByRole('button', { name: m.search_facet_retry() })).toBeVisible();
  },
};
export const MixedPreparing: Story = {
  render: () => <SearchStoryPage visitor="Signed Out" path="/search?q=Mira%20preparing" />,
  play: async (context) => {
    await pageReady(context);
    await expect(await within(context.canvasElement).findByText(m.discovery_not_ready())).toBeVisible();
  },
};

export const FactualUnknownKind: Story = {
  render: () => <SearchStoryPage visitor="Signed Out" path="/search?q=Mira%20facts" />,
  play: async (context) => {
    await pageReady(context);
    const main = await searchStoryResults(context.canvasElement);
    await within(main).findByText('An atlas of nearby stars.');
    await expect(within(main).getByText('Maps of Mira')).toBeVisible();
    await expect(main.querySelector('[data-slot="public-rating-figure"]')).toHaveTextContent(
      m.rating_public_mean({ mean: '8', maximum: '10' }),
    );
  },
};
export const RestartRequired: Story = {
  render: () => <SearchStoryPage visitor="Signed Out" path="/search?q=Mira%20restart&cursor=old%2B%2F%3D" />,
  play: async (context) => {
    await pageReady(context);
    const main = await searchStoryResults(context.canvasElement);
    const restart = await within(main).findByRole('link', { name: m.discovery_restart_action() });
    await expect(restart).toHaveAttribute('href', expect.stringContaining('q=Mira+restart'));
    await expect(restart).not.toHaveAttribute('href', expect.stringContaining('cursor='));
  },
};
export const ContinuedResults: Story = {
  render: () => (
    <SearchStoryPage visitor="Signed Out" path="/search?q=Mira%20continued&cursor=opaque-hits-page%2B%2F%3D" />
  ),
  play: async (context) => {
    await pageReady(context);
    const main = await searchStoryResults(context.canvasElement);
    await within(main).findByText('Mira Reading Room');
    await expect(main.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(3);
    await expect(within(main).queryByRole('link', { name: m.search_more() })).toBeNull();
  },
};

export const MoreKindMetadata: Story = {
  render: () => <SearchStoryPage visitor="Signed Out" path="/search?q=Mira%20facts" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText('An atlas of nearby stars.');
    const navigation = await canvas.findByRole('navigation', { name: m.search_result_kinds() });
    const types = within(navigation);
    const direct = within(navigation.querySelector('ul')!);
    await expect(direct.getAllByRole('link')).toHaveLength(4);
    const other = types.getByText(m.rw_search_other_types());
    await expect(other.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(other);
    await expect(other.closest('details')).toHaveAttribute('open');
    const event = types.getByRole('link', { name: 'Event' });
    const address = new URLSearchParams(searchOverlayAt(event.getAttribute('href')!)?.search);
    await expect(address.get('q')).toBe('Mira facts');
    await expect(address.getAll('kinds')).toEqual(['schema:Event']);
    await expect(address.has('cursor')).toBe(false);
    await expect(navigation.scrollWidth).toBeLessThanOrEqual(navigation.clientWidth + 1);
    await userEvent.click(other);

    // The directory continuation stays with the staged multi-selection in Filters.
    const page = await openFilters(context.canvasElement);
    const directory = within(await page.findByRole('region', { name: m.search_result_kinds() }));
    await userEvent.click(directory.getByText(m.search_choose_kinds()));
    await userEvent.click(directory.getByRole('button', { name: m.discovery_more_kinds() }));
    await expect(await page.findByRole('checkbox', { name: /Atlas/ })).toBeEnabled();
    await expect(context.canvasElement.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(5);
  },
};

/** Editing the proposed order leaves the current hit window available until apply. */
export const SortNavigation: Story = {
  render: () => (
    <SearchStoryPage visitor="Signed Out" path="/search?q=Mira%20continued&cursor=old-sort-hits%2B%2F%3D" />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText('Mira Reading Room');
    const order = canvas.getByLabelText(m.search_sort_label());
    const form = order.closest('form')!;
    const rows = () => context.canvasElement.querySelectorAll('[data-slot="discovery-results"] > li');
    await expect(rows()).toHaveLength(3);
    await chooseSelectValue(order, 'rating');
    await expectSelectValue(order, 'rating');
    await expect(rows()).toHaveLength(3);
    const submitted = new FormData(form);
    await expect(submitted.get('q')).toBe('Mira continued');
    await expect(submitted.get('sort')).toBe('rating');
    await expect(submitted.has('cursor')).toBe(false);
    await expect(form.method).toBe('get');
    await expect(within(form).getByRole('button', { name: m.search_sort_submit_button() })).toBeEnabled();
    await chooseSelectValue(order, '');
    await expectSelectValue(order, '');
    await expect(new FormData(form).get('sort')).toBe('');
  },
};

export const ResultFilters: Story = {
  render: () => <PageStory visitor="Signed Out" path={searchStoryPath(pagePaths['search-facet-active'])} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(await searchStoryResults(context.canvasElement));
    const header = within(context.canvasElement.querySelector<HTMLElement>('[data-shell-header]')!);
    const trigger = await header.findByRole('button', { name: new RegExp(`^${m.search_filters()} \\(`) });
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
    const heading = await canvas.findByRole('heading', { level: 2, name: m.search_heading() });
    const results = await canvas.findByText(m.search_results(), { exact: true });
    await expect(Math.abs(results.getBoundingClientRect().left - heading.getBoundingClientRect().left)).toBeLessThan(8);
    await userEvent.click(trigger);
    const body = canvas;
    const type = await body.findByRole('combobox', { name: m.search_subject_type() });
    await expectSelectValue(type, 'schema:Book');
    await expect(body.getByText(m.search_all_kinds(), { exact: true })).toBeVisible();
    await userEvent.click(body.getByText(m.search_choose_kinds(), { exact: true }));
    const kinds = body.getByRole('region', { name: m.search_result_kinds() });
    const choice = within(kinds).getByRole('checkbox');
    const choiceName = choice.getAttribute('aria-label')!;
    await userEvent.click(choice);
    await waitFor(() => expect(body.getByRole('checkbox', { name: choiceName })).toBeChecked());
    await expectSelectValue(body.getByRole('combobox', { name: m.search_subject_type() }), 'schema:Book');
  },
};
