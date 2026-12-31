import { installActivityReturnFixture } from '../../account/profile/activity-return-fixture';
import { useCallback, useRef } from 'react';
import { pickText } from '@rezics/composition';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import definitions from '../../../kernel/recorded/definitions-release.json';
import emptySearch from '../../../kernel/recorded/search-empty.json';
import typedSearch from '../../../kernel/recorded/search-typed.json';
import { expectSelectValue } from '../../support/select-option';
import {
  mixedResultKindNavigation,
  openStoryFilters,
  openStoryOrder,
  searchStoryField,
  searchStoryResults,
  searchPageAction,
} from './search-results-story';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { sessionQuery } from '../../../session/query';
import { filterApplicationCopy } from '../../../search/filter-application-copy';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import {
  PageStory,
  type PageStoryContext,
  pagePaths,
  pageReady,
  searchEmptyReady,
  searchRatingReady,
  searchReady,
  searchTypedReady,
} from '../../page';

const meta = {
  title: 'Discover/Search/Results',
  id: 'pages-discovery-search',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function openFacetControls(context: { canvasElement: HTMLElement }, source: 'on-demand' | 'selected') {
  const results = within(await openStoryFilters(context.canvasElement));
  const locale = getLocale();
  const name = pickText(definitions.release.properties['schema:genre'].labels, locale).text;
  const genre = within(await results.findByRole('group', { name }));
  if (source === 'on-demand') {
    await userEvent.click(await genre.findByRole('button', { name: m.refinement_load_values() }));
  }
  const fable = typedSearch.subjects[0]!.facts['schema:genre'][0]!;
  return genre.findByRole('checkbox', { name: pickText(fable.labels, locale).text });
}

export const SignedOut: Story = {
  name: 'Signed out',
  play: async (context) => {
    await searchReady(context);
    const results = within(await searchStoryResults(context.canvasElement));
    const about = results.getByRole('button', { name: m.search_context_about() });
    await expect(about).toHaveAttribute('aria-expanded', 'false');
    await expect(results.queryByRole('navigation', { name: m.search_window_navigation() })).toBeNull();
    await context.userEvent.click(about);
    const details = await within(about.ownerDocument.body).findByRole('dialog', { name: m.search_context_about() });
    await expect(await within(details).findByRole('button', { name: m.search_context_refresh() })).toBeVisible();
    await expect(within(details).getByRole('button', { name: m.rwsearchshare_url() })).toBeVisible();
    await expect(within(details).getByRole('status')).toHaveTextContent(m.search_context_unavailable());
    await context.userEvent.keyboard('{Escape}');
    await waitFor(() => expect(about).toHaveFocus());
  },
  render: () => <PageStory visitor="Signed Out" path={pagePaths.search} />,
};

export const SignedIn: Story = {
  name: 'Member',
  play: searchReady,
  render: () => <PageStory visitor="Signed In" path={pagePaths.search} />,
};

export const Typed: Story = {
  name: 'Typed query',
  play: searchTypedReady,
  render: () => <PageStory visitor="Signed Out" path={pagePaths['search-typed']} />,
};

const visits = new WeakMap<HTMLDivElement, PageStoryContext>();

function SearchVisit({ visitor, path }: { visitor: 'Signed In' | 'Signed Out'; path: string }) {
  const host = useRef<HTMLDivElement>(null);
  const onReady = useCallback((visit: PageStoryContext) => {
    const element = host.current;
    if (!element) return;
    visits.set(element, visit);
    return () => {
      visits.delete(element);
    };
  }, []);
  return (
    <div ref={host} data-search-visit>
      <PageStory visitor={visitor} path={path} onReady={onReady} />
    </div>
  );
}

function searchVisit(canvasElement: HTMLElement) {
  const host = canvasElement.querySelector<HTMLDivElement>('[data-search-visit]');
  const visit = host && visits.get(host);
  if (!visit) throw new Error('The Search visit has not mounted.');
  return visit;
}

async function openBookAndReturn(context: { canvasElement: HTMLElement }, activation: 'keyboard' | 'pointer') {
  await searchTypedReady(context);
  const { canvasElement } = context;
  const { router } = searchVisit(canvasElement);
  const origin = router.state.location.publicHref;
  const name = pickText(typedSearch.subjects[0]!.labels, getLocale()).text;
  const results = within(await searchStoryResults(canvasElement));
  const title = results.getByRole('link', { name });
  const href = title.getAttribute('href')!;
  if (activation === 'keyboard') {
    title.focus();
    await userEvent.keyboard('{Enter}');
  } else await userEvent.click(title);
  await expect(await within(canvasElement).findByRole('heading', { level: 1, name })).toBeVisible();
  await expect(decodeURI(router.state.location.publicHref)).toBe(decodeURI(href));
  router.history.back();
  await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
  await searchTypedReady(context);
  await expect(searchStoryField(canvasElement)).toHaveValue(typedSearch.query);
  const view = within(await searchStoryResults(canvasElement));
  const returned = within(view.getByRole('region', { name: m.search_results() }));
  await waitFor(() => expect(returned.getByRole('link', { name })).toHaveFocus());
}

export const MemberBookReturn: Story = {
  render: () => <SearchVisit visitor="Signed In" path={pagePaths['search-typed']} />,
  play: (context) => openBookAndReturn(context, 'keyboard'),
};

export const SameTitle: Story = {
  name: 'Distinguish a work from its edition',
  render: () => <SearchVisit visitor="Signed In" path="/search?q=lighthouse" />,
  play: async ({ canvasElement }) => {
    const {
      traversalSubjects: { namesake, original, creator },
    } = await import('../../../kernel/fake/edition-work');
    await pageReady({ canvasElement });
    const { router } = searchVisit(canvasElement);
    const origin = router.state.location.publicHref;
    const canvas = within(canvasElement);
    const edition = (name: string) => name.startsWith(namesake.label) && name.includes('2018');
    for (const [destination, name] of [
      [namesake, edition],
      [original, m.library_entry_reading_open_work_named({ title: original.label })],
      [creator, creator.label],
    ] as const) {
      const result = await canvas.findByRole('link', { name });
      await expect(result).toHaveAttribute('href', expect.stringContaining('/subjects/' + destination.id + '/'));
      result.focus();
      await userEvent.keyboard('{Enter}');
      await expect(await canvas.findByRole('heading', { level: 1, name: destination.label })).toBeVisible();
      await expect(router.state.location.publicHref).toContain('/subjects/' + destination.id + '/');
      router.history.back();
      await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
      await waitFor(() => expect(canvas.getByRole('link', { name })).toHaveFocus());
    }
  },
};

export const SameTitleShelves: Story = {
  name: 'Return to shelf options for the work and its edition',
  render: () => <SearchVisit visitor="Signed In" path="/search?q=lighthouse" />,
  play: async ({ canvasElement }) => {
    const {
      traversalSubjects: { namesake, original },
    } = await import('../../../kernel/fake/edition-work');
    await pageReady({ canvasElement });
    const { router } = searchVisit(canvasElement);
    const origin = router.state.location.publicHref;
    const canvas = within(canvasElement);
    for (const [destination, target, status] of [
      [original, m.discovery_work_context_kind_work(), m.feed_action_in_library()],
      [namesake, m.content_edition_heading(), m.search_shelf_options()],
    ] as const) {
      const name = (text: string) => text.includes(target) && text.includes(status) && text.includes(destination.label);
      const link = await canvas.findByRole('link', { name });
      await expect(link).toHaveTextContent(target);
      await expect(link).toHaveTextContent(status);
      link.focus();
      await userEvent.keyboard('{Enter}');
      await expect(await canvas.findByRole('heading', { level: 1, name: destination.label })).toBeVisible();
      await expect(router.state.location.pathname).toContain('/subjects/' + destination.id + '/');
      await expect(router.state.location.search.slot).toBe('collections');
      router.history.back();
      await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
      // The personal controls can push the focused Edition below the phone bar after the public rows return.
      await canvas.findByRole('link', { name: (text) => text.includes(m.feed_action_in_library()) });
      await waitFor(async () => {
        const returned = canvas.getByRole('link', { name });
        await expect(returned).toHaveFocus();
        const { left, top, width, height } = returned.getBoundingClientRect();
        const center = returned.ownerDocument.elementFromPoint(left + width / 2, top + height / 2);
        await expect(center?.closest('a')).toBe(returned);
      });
    }
  },
};

export const EmptyQuery: Story = {
  name: 'Empty query',
  play: async (context) => {
    await pageReady(context);
    await searchStoryResults(context.canvasElement);
    await expect(searchStoryField(context.canvasElement)).toHaveValue('');
  },
  render: () => <PageStory visitor="Signed Out" path={pagePaths['search-empty-query']} />,
};

async function emptyResults(context: { canvasElement: HTMLElement }) {
  await searchEmptyReady(context);
  const view = within(await searchStoryResults(context.canvasElement));
  await expect(searchStoryField(context.canvasElement)).toHaveValue(emptySearch.query);
  const results = within(view.getByRole('region', { name: m.search_results() }));
  await expect(within(results.getByRole('status')).getByRole('heading', { name: m.search_no_results() })).toBeVisible();
  await expect(view.queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
  return { results };
}

export const NoResults: Story = {
  name: 'No results',
  play: async (context) => {
    const { results } = await emptyResults(context);
    await expect(results.queryByRole('link', { name: m.search_empty_book_family() })).toBeNull();
  },
  render: () => <PageStory visitor="Signed Out" path={pagePaths['search-no-results']} />,
};

const emptyBookParams = new URLSearchParams({ type: typedSearch.filterType, q: emptySearch.query });

export const MemberNoResults: Story = {
  name: 'Member, broaden an empty Book search',
  render: () => <SearchVisit visitor="Signed In" path={`/search?${emptyBookParams}`} />,
  play: async (context) => {
    const { results } = await emptyResults(context);
    const { router, queryClient } = searchVisit(context.canvasElement);
    await waitFor(() => expect(queryClient.getQueryData(sessionQuery.queryKey)?.state).toBe('signed-in'));
    const origin = router.state.location.publicHref;
    await expect(origin).toBe(`/${getLocale()}/search?${emptyBookParams}`);
    const family = { name: m.search_empty_book_family() };
    const broaden = results.getByRole('link', family);
    const href = broaden.getAttribute('href')!;
    const broader = new URLSearchParams();
    for (const type of BOOK_CATALOGUE_TYPES) broader.append('f.type', type);
    broader.set('q', emptySearch.query);
    await expect(href).toBe(`/${getLocale()}/search?${broader}`);

    broaden.focus();
    await context.userEvent.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.publicHref).toBe(href));
    const expanded = await emptyResults(context);
    await expect(within(context.canvasElement).queryByRole('dialog', { name: m.search_label() })).toBeNull();
    await expect(expanded.results.queryByRole('link', family)).toBeNull();

    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
    const restored = await emptyResults(context);
    await expect(restored.results.getByRole('link', family)).toHaveAttribute('href', href);
    await expect(searchStoryField(context.canvasElement)).toHaveAttribute('aria-expanded', 'false');
  },
};

export const Facets: Story = {
  name: 'Results with facets',
  play: async (context) => {
    await searchTypedReady(context);
    await expect(await openFacetControls(context, 'on-demand')).not.toBeChecked();
  },
  render: () => <PageStory visitor="Signed Out" path={pagePaths['search-facets']} />,
};

export const ActiveFacet: Story = {
  name: 'Fable facet selected',
  play: async (context) => {
    await openBookAndReturn(context, 'pointer');
    await expect(await openFacetControls(context, 'selected')).toBeChecked();
  },
  render: () => <SearchVisit visitor="Signed Out" path={pagePaths['search-facet-active']} />,
};

export const TopRated: Story = {
  name: 'Sorted by rating',
  play: searchRatingReady,
  render: () => <PageStory visitor="Signed Out" path={pagePaths['search-rating']} />,
};

export const MixedCards: Story = {
  render: () => <PageStory visitor="Signed Out" path="/search?q=Mira" prepareFixture={installActivityReturnFixture} />,
  play: async (context) => {
    await pageReady(context);
    const results = await searchStoryResults(context.canvasElement);
    await within(results).findByRole('heading', { name: 'Mira Reading Room', level: 2 });
    await expect(results.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(4);
    await mixedResultKindNavigation(context);
    const restored = await searchStoryResults(context.canvasElement);
    await expect(await within(restored).findByRole('link', { name: 'Mira’s Atlas' })).toBeVisible();
  },
};
export const MixedUnavailable: Story = {
  render: () => <PageStory visitor="Signed Out" path="/search?q=Mira%20unavailable" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.search_reader_results_unavailable())).toBeVisible();
    await expect(await canvas.findByRole('button', { name: m.search_facet_retry() })).toBeVisible();
  },
};
export const MixedPreparing: Story = {
  render: () => <PageStory visitor="Signed Out" path="/search?q=Mira%20preparing" />,
  play: async (context) => {
    await pageReady(context);
    await expect(await within(context.canvasElement).findByText(m.search_reader_results_not_ready())).toBeVisible();
  },
};

export const FactualUnknownKind: Story = {
  render: () => <PageStory visitor="Signed Out" path="/search?q=Mira%20facts" />,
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
  render: () => <PageStory visitor="Signed Out" path="/search?q=Mira%20restart&cursor=old%2B%2F%3D" />,
  play: async (context) => {
    await pageReady(context);
    const main = await searchStoryResults(context.canvasElement);
    const restart = await within(main).findByRole('link', { name: m.discovery_restart_action() });
    await expect(restart).toHaveAttribute('href', expect.stringContaining('q=Mira+restart'));
    await expect(restart).not.toHaveAttribute('href', expect.stringContaining('cursor='));
  },
};
export const ContinuedResults: Story = {
  render: () => <PageStory visitor="Signed Out" path="/search?q=Mira%20continued&cursor=opaque-hits-page%2B%2F%3D" />,
  play: async (context) => {
    await pageReady(context);
    const main = await searchStoryResults(context.canvasElement);
    await within(main).findByText('Mira Reading Room');
    await expect(main.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(3);
    await expect(within(main).queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
  },
};

async function lastTypePage(canvasElement: HTMLElement) {
  const form = await openStoryFilters(canvasElement);
  const region = await within(form).findByRole('region', { name: m.search_result_kinds() });
  const directory = within(region);
  await userEvent.click(directory.getByText(m.search_choose_kinds()));
  await userEvent.click(directory.getByRole('button', { name: m.discovery_more_kinds() }));
  const atlas = await directory.findByRole('checkbox', { name: /Atlas/ });
  await expect(atlas).toBeEnabled();
  await expect(directory.getByText(m.result_kind_window_end())).toBeVisible();
  const restart = directory.getByRole('button', { name: m.result_kind_window_restart() });
  return { form, directory, atlas, restart };
}

export const MoreKindMetadata: Story = {
  render: () => <PageStory visitor="Signed Out" path="/search?q=Mira%20facts" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText('An atlas of nearby stars.');
    const navigation = await canvas.findByRole('navigation', { name: m.search_result_kinds() });
    const types = within(navigation);
    const direct = within(navigation.querySelector('ul')!);
    await expect(direct.getAllByRole('link')).toHaveLength(4);
    const other = types.getByText(m.rw_search_other_types());
    await userEvent.click(other);
    const event = await within(navigation.ownerDocument.body).findByRole('link', { name: 'Event' });
    const address = new URL(event.getAttribute('href')!, 'https://rezics.invalid').searchParams;
    await expect(address.get('q')).toBe('Mira facts');
    await expect(address.getAll('kinds')).toEqual(['schema:Event']);
    await expect(address.has('cursor')).toBe(false);
    await expect(navigation.scrollWidth).toBeLessThanOrEqual(navigation.clientWidth + 1);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(other).toHaveFocus());

    // The directory continuation stays with the staged multi-selection in Filters.
    await lastTypePage(context.canvasElement);
    await expect(context.canvasElement.querySelectorAll('[data-slot="discovery-results"] > li')).toHaveLength(5);
  },
};

// Mira facts supplies fixed hits. The cursor identifies the active Web visit.
export const SelectedAcrossTypePages: Story = {
  name: 'Types selected across pages',
  render: () => (
    <SearchVisit visitor="Signed Out" path="/search?q=Mira%20facts&language=en&cursor=opaque-hits-page%2B%2F%3D" />
  ),
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const { router } = searchVisit(canvasElement);
    const { publicHref, state } = router.state.location;
    const address = new URL(publicHref, 'https://rezics.invalid').searchParams;
    await expect(address.get('cursor')).toBe('opaque-hits-page+/=');
    await expect(address.get('q')).toBe('Mira facts');
    await expect(address.get('language')).toBe('en');
    const result = await within(canvasElement).findByText('An atlas of nearby stars.');
    const { form, directory, atlas, restart } = await lastTypePage(canvasElement);
    const summary = directory.getByText(m.search_choose_kinds());
    await userEvent.click(summary);
    await expect(restart).not.toBeVisible();
    await expect(directory.getByText(m.result_kind_window_end())).not.toBeVisible();
    await userEvent.click(summary);
    await userEvent.click(form.querySelector<HTMLInputElement>('input[value="schema:Book"]')!);
    await userEvent.click(atlas);
    const choices = () => new FormData(form).getAll('kinds').sort();
    await expect(choices()).toEqual(['catalogue:Atlas', 'schema:Book']);
    if (window.matchMedia('(min-width: 1024px)').matches) {
      result.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    restart.focus();
    const top = result.getBoundingClientRect().top;
    await userEvent.keyboard('{Enter}');
    await expect(directory.getByRole('button', { name: m.discovery_more_kinds() })).toHaveFocus();
    await expect(directory.getByText('Atlas')).toBeVisible();
    await expect(directory.getByText(m.search_result_kinds_selected({ count: '2' }))).toBeVisible();
    await expect(directory.getByText(m.search_result_kinds_outside({ count: '1' }))).toBeVisible();
    await expect(atlas).not.toBeInTheDocument();
    await expect(choices()).toEqual(['catalogue:Atlas', 'schema:Book']);
    await expect(router.state.location.publicHref).toBe(publicHref);
    await expect(router.state.location.state.__TSR_key).toBe(state.__TSR_key);
    await expect(result).toBeInTheDocument();
    await expect(Math.abs(result.getBoundingClientRect().top - top)).toBeLessThan(1);
  },
};

export const RestartTypeChoices: Story = {
  tags: ['!dev'],
  render: SelectedAcrossTypePages.render,
  play: async (context) => {
    await SelectedAcrossTypePages.play!(context);
    const { canvasElement } = context;
    const { router } = searchVisit(canvasElement);
    const origin = router.state.location.publicHref;
    const directory = within(canvasElement.ownerDocument.body).getByRole('region', { name: m.search_result_kinds() });
    const form = directory.closest('form')!;
    await userEvent.click(directory.querySelector<HTMLInputElement>('input[name="kinds"][value="schema:Book"]')!);
    await expect(new FormData(form).getAll('kinds')).toEqual(['catalogue:Atlas']);
    await expect(within(form).getByText(m.search_result_kinds_selected({ count: '1' }))).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(form).not.toBeInTheDocument());

    const reopened = await openStoryFilters(canvasElement);
    const filters = within(reopened);
    await expect(filters.getByText('Atlas')).toBeVisible();
    await expect(filters.getByText(m.search_result_kinds_outside({ count: '1' }))).toBeVisible();
    await userEvent.click(filters.getByRole('button', { name: m.search_result_kinds_use_all() }));
    await expect(filters.getByText(m.search_all_kinds())).toBeVisible();
    await expect(new FormData(reopened).getAll('kinds')).toEqual([]);
    await expect(new FormData(reopened).getAll('language')).toEqual(['en']);
    await expect(router.state.location.publicHref).toBe(origin);

    await userEvent.click(filters.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
    await waitFor(() => {
      const applied = new URL(router.state.location.publicHref, 'https://rezics.invalid').searchParams;
      expect(applied.get('q')).toBe('Mira facts');
      expect(applied.getAll('language')).toEqual(['en']);
      expect(applied.has('kinds')).toBe(false);
      expect(applied.has('cursor')).toBe(false);
    });
  },
};

/** One complete order changes the route. Back restores the executed continuation. */
export const SortNavigation: Story = {
  render: () => (
    <SearchVisit visitor="Signed Out" path="/search?q=Mira%20continued&language=en&cursor=old-sort-hits%2B%2F%3D" />
  ),
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const { router } = searchVisit(canvasElement);
    const origin = router.state.location.publicHref;
    const trigger = () => canvasElement.querySelector<HTMLButtonElement>('button[data-search-order]')!;
    const rows = () => canvasElement.querySelectorAll('[data-slot="discovery-results"] > li');
    await waitFor(() => expect(rows()).toHaveLength(3));
    const menu = await openStoryOrder(canvasElement);
    const rating = menu.querySelector<HTMLAnchorElement>('a[href*="sort=rating"]')!;
    await expect(rating).toHaveTextContent(m.search_sort_rating());
    const address = new URL(rating.href);
    await expect(address.searchParams.get('q')).toBe('Mira continued');
    await expect(address.searchParams.get('language')).toBe('en');
    await expect(address.searchParams.has('cursor')).toBe(false);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger()).toHaveFocus());
    await expect(router.state.location.publicHref).toBe(origin);
    const links = await openStoryOrder(canvasElement);
    links.querySelector<HTMLAnchorElement>('a[href*="sort=rating"]')!.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(router.state.location.search.sort).toBe('rating');
      expect(trigger()).toHaveTextContent(m.search_sort_rating());
      expect(rows()).toHaveLength(1);
    });
    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(origin);
      expect(trigger()).toHaveTextContent(m.search_sort_relevance());
      expect(rows()).toHaveLength(3);
    });
    const restored = await openStoryOrder(canvasElement);
    await expect(restored.querySelector('a[aria-current="page"]')).toHaveTextContent(m.search_sort_relevance());
  },
};

export const ResultFilters: Story = {
  render: () => <PageStory visitor="Signed Out" path={pagePaths['search-facet-active']} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(await searchStoryResults(context.canvasElement));
    await expect(await canvas.findByRole('heading', { level: 1 })).toHaveTextContent(typedSearch.query);
    await expect(await canvas.findByRole('region', { name: m.search_results() })).toBeVisible();
    const body = within(await openStoryFilters(context.canvasElement));
    const type = await body.findByRole('combobox', { name: m.search_subject_type() });
    await expectSelectValue(type, 'schema:Book');
    const book = pickText(definitions.release.types['schema:Book'].labels, getLocale()).text;
    await expect(type.textContent?.toLocaleLowerCase(getLocale())).toContain(book.toLocaleLowerCase(getLocale()));
    await userEvent.click(body.getByText(m.search_choose_kinds(), { exact: true }));
    const kinds = body.getByRole('region', { name: m.search_result_kinds() });
    const choice = within(kinds).getByRole('checkbox');
    const choiceName = choice.getAttribute('aria-label')!;
    await userEvent.click(choice);
    await waitFor(() => expect(body.getByRole('checkbox', { name: choiceName })).toBeChecked());
    await expectSelectValue(body.getByRole('combobox', { name: m.search_subject_type() }), 'schema:Book');
  },
};
