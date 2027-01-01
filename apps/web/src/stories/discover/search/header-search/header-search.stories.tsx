import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import recording from '../../../../kernel/recorded/search.json';
import { problem } from '../../../../media/kernel';
import { searchFacetStoryPaths } from '../../../../kernel/fake/search-facets';
import { getLocale } from '../../../../paraglide/runtime.js';
import { m } from '../../../../paraglide/messages.js';
import { HeaderSearch, type HeaderSearchProps } from '../../../../search/header-search/header-search';
import { HeaderSearchFilterProvider } from '../../../../search/header-search/filter-region';
import type { HeaderSuggestionLoader } from '../../../../search/header-search/suggestions';
import { rememberRecent, type RecentHistory } from '../../../../search/recent-history';
import type { SearchRealmDiscoveryLoader } from '../../../../search/realm-discovery-section';
import { trendingResponse, type TrendingPage } from '../../../../search/trending';
import { openStorySearch } from '../search-results-story';
import typedSearch from '../../../../kernel/recorded/search-typed.json';
import { pickText } from '@rezics/composition';
import { SearchPreferences } from '../../../../settings/search-preferences';
import { PageStory, PatternStory, pageReady, pagePaths, searchTypedReady, type PageStoryContext } from '../../../page';
import { discoveryRealm } from '../../../realms/directory/discovery/fixtures';
import { labelOperations } from '../../../../kernel/fake/library-labels';

// Illustrative component recordings, not evidence of native qualification or availability.
const trending: TrendingPage = {
  trendingSearches: [
    { query: '"Dune"', display: 'Dune' },
    { query: '"Earthsea"', display: 'Earthsea' },
  ],
  next: null,
};
const realms: SearchRealmDiscoveryLoader = async () => ({ kind: 'ready', realms: [discoveryRealm], next: null });
const unavailableRealms: SearchRealmDiscoveryLoader = async () => ({ kind: 'unavailable' });
const closedRealms: SearchRealmDiscoveryLoader = async () => ({ kind: 'closed' });

const suggestions = {
  as_of: recording.as_of,
  subjects: recording.subjects.map(({ id, type, labels, summary }) => ({
    id,
    type,
    labels,
    summary: summary ?? null,
  })),
  types: { 'schema:Book': { en: 'Book', 'zh-Hans': '图书' } },
};
const ready: HeaderSuggestionLoader = async () => suggestions;
const empty: HeaderSuggestionLoader = async () => ({ ...suggestions, subjects: [] });
const failed: HeaderSuggestionLoader = async () => {
  throw new globalThis.Error('Suggestion boundary unavailable');
};
const pending: HeaderSuggestionLoader = (_query, _locale, signal) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
const scope = { kind: 'Collection', id: 'reading', name: 'Reading list' } as const;

function Example(props: Partial<HeaderSearchProps>) {
  const [entries, setEntries] = useState(() =>
    rememberRecent(rememberRecent([], 'Kokoro', undefined, 1), 'The Little Prince', undefined, 2),
  );
  const history: RecentHistory = {
    entries,
    persistence: 'local',
    sync: 'local-only',
    remember: (query, scope) => setEntries((current) => rememberRecent(current, query, scope)),
    remove: (id) => setEntries((current) => current.filter((entry) => entry.id !== id)),
    clear: () => setEntries([]),
  };
  return (
    <PatternStory path={searchFacetStoryPaths.active}>
      <HeaderSearchFilterProvider>
        <div className="min-h-96 p-4">
          <div className="relative mx-auto w-full max-w-xl">
            <HeaderSearch
              locale={getLocale()}
              history={history}
              loadRealmDiscovery={realms}
              loadSuggestions={ready}
              onNavigate={() => undefined}
              {...props}
            />
          </div>
        </div>
      </HeaderSearchFilterProvider>
    </PatternStory>
  );
}

const meta = {
  title: 'Discover/Search/Header Search',
  id: 'patterns-header-search',
  component: HeaderSearch,
  args: { locale: 'en' },
  parameters: {
    layout: 'fullscreen',
  },
  render: () => <Example />,
  beforeEach: ({ parameters }) => {
    const original = globalThis.fetch;
    let checks = 0;
    globalThis.fetch = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      if (url.pathname !== '/api/search/trending') return original(input, init);
      if (parameters.trendingWarm && checks++ === 0)
        return Response.json({ code: 'semantic_not_ready' }, { status: 503, headers: { 'retry-after': '1' } });
      return trendingResponse(new Request(url, init), {}, async () => {
        if (parameters.trendingFailure) throw problem(503, parameters.trendingFailure, 'Unavailable');
        return trending;
      });
    }) as typeof fetch;
    return () => {
      globalThis.fetch = original;
    };
  },
} satisfies Meta<typeof HeaderSearch>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Keeps scoped names, field purpose and shortcut help aligned in the real presenter. */
export const ScopedAccessibleNaming: Story = {
  render: () => <Example scope={scope} keyboardShortcut />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const owner = await waitFor(() => {
      const node = context.canvasElement.querySelector<HTMLElement>('[data-header-search]');
      if (!node?.querySelector('.header-search-trigger') || !node.querySelector('input[role="combobox"]'))
        throw new globalThis.Error('The scoped search naming surface is missing.');
      return node;
    });
    const trigger = owner.querySelector<HTMLButtonElement>('.header-search-trigger')!;
    const input = owner.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const help = owner.querySelector<HTMLElement>('[id$="-keyboard-help"]');
    if (!help) throw new globalThis.Error('The scoped search naming surface is missing.');

    const visibleName = trigger.innerText.replace(/\s+/gu, ' ').trim();
    await expect(trigger).toHaveAccessibleName(visibleName);
    await expect(visibleName).toBe(m.header_search_in_scope({ scope: scope.name }));
    await expect(trigger).toHaveAccessibleDescription(m.header_search_keyboard_help());
    await expect(input).toHaveAttribute('aria-label', m.search_label());
    await expect(input).toHaveAttribute('placeholder', m.header_search_in_scope({ scope: scope.name }));

    await userEvent.click(trigger);
    const expandedInput = await canvas.findByRole('combobox', { name: m.search_label() });
    await expect(expandedInput).toHaveAccessibleName(m.search_label());
    await expect(expandedInput).toHaveAttribute('placeholder', m.header_search_in_scope({ scope: scope.name }));
    if (!input.getAttribute('aria-describedby')?.split(/\s+/u).includes(help.id)) {
      throw new globalThis.Error('The scoped search field lost its keyboard help description.');
    }

    const draft = 'Notes from the illustrated atlas of railway stations and harbour towns';
    await userEvent.type(expandedInput, draft);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toBeVisible());
    const queryName = trigger.innerText.replace(/\s+/gu, ' ').trim();
    await expect(queryName).toBe(`${scope.name} · ${draft}`);
    await expect(trigger).toHaveAccessibleName(queryName);
    await expect(trigger).toHaveFocus();
    await expect(trigger).toHaveAccessibleDescription(m.header_search_keyboard_help());
    await expect(canvas.getByRole('button', { name: queryName })).toBeVisible();
  },
};

async function expand(
  { canvasElement }: { canvasElement: HTMLElement },
  triggerName: string = m.header_search_global(),
) {
  const canvas = within(canvasElement);
  if (window.matchMedia('(max-width: 1023px)').matches)
    await userEvent.click(await canvas.findByRole('button', { name: triggerName }));
  else await userEvent.click(await canvas.findByRole('combobox', { name: m.search_label() }));
  const input = await canvas.findByRole('combobox', { name: m.search_label() });
  await expect(input).toHaveAccessibleName(m.search_label());
  await expect(input).toHaveAttribute('aria-expanded', 'true');
  await expect(canvasElement.querySelectorAll('input[role="combobox"]')).toHaveLength(1);
  return { canvas, input };
}

async function populated(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const recentHeading = await canvas.findByRole('heading', { name: m.header_search_recent() });
  await expect(recentHeading).toBeVisible();
  await expect(canvas.getByRole('button', { name: 'The Little Prince' })).toBeVisible();
  await expect(await canvas.findByRole('button', { name: 'Dune' })).toBeVisible();
  const trendingHeading = canvas.getByRole('heading', { name: m.header_search_trending_searches() });
  const communitiesHeading = await canvas.findByRole('heading', { name: m.realm_discovery_trending() });
  for (const heading of [trendingHeading, communitiesHeading]) {
    await expect(heading).toBeVisible();
    await expect(
      Math.abs(heading.getBoundingClientRect().left - recentHeading.getBoundingClientRect().left),
    ).toBeLessThan(1);
  }
  await expect(await canvas.findByRole('link', { name: discoveryRealm.name })).toBeVisible();
  await expect(canvas.getByText(discoveryRealm.description)).toBeVisible();
  const input = canvas.getByRole('combobox', { name: m.search_label() });
  const composer = input.closest('[data-search-composer]');
  if (!composer) throw new globalThis.Error('The input must share the composer surface.');
  await expect(input).toHaveFocus();
  const details = composer.querySelector('[data-search-details]')!;
  await expect(getComputedStyle(details).boxShadow).toBe('none');
  const history = canvas.getByRole('link', { name: m.header_search_recent() });
  history.focus();
  await expect(history).toHaveFocus();
  await expect(getComputedStyle(details).boxShadow).toBe('none');
  await userEvent.click(input);
  await userEvent.keyboard('{Tab}{Shift>}{Tab}{/Shift}');
  await expect(input).toHaveFocus();
  const style = getComputedStyle(input);
  await expect(style.borderTopWidth).toBe('0px');
  await expect(style.outlineStyle).toBe('none');
  await expect(style.transitionProperty).toBe('none');
  await expect(Number.parseFloat(style.paddingLeft)).toBeGreaterThan(0);
}

export const Rest: Story = {
  play: async (context) => {
    const desktop = window.matchMedia('(min-width: 1024px)').matches;
    const entry = desktop
      ? await within(context.canvasElement).findByRole('combobox', { name: m.search_label() })
      : null;
    const bounds = entry?.getBoundingClientRect().toJSON();
    const frame = entry?.closest('[data-search-composer]');
    const slot = entry?.closest('[data-header-search]');
    if (entry && frame && slot) {
      const box = frame.getBoundingClientRect();
      const track = slot.getBoundingClientRect();
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      await expect(box.height).toBe(coarse ? 44 : 36);
      await expect(track.height).toBe(coarse ? 44 : 40);
      await expect(box.top + box.height / 2).toBeCloseTo(track.top + track.height / 2);
    }
    const { canvas, input } = await expand(context);
    if (entry) {
      await expect(input).toBe(entry);
      await expect(input.getBoundingClientRect().toJSON()).toEqual(bounds);
    }
    await userEvent.keyboard('{Escape}');
    await expect(context.canvasElement.querySelector('input[role="combobox"]')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    const returnTarget = window.matchMedia('(max-width: 1023px)').matches
      ? canvas.getByRole('button', { name: m.header_search_global() })
      : input;
    await waitFor(() => expect(returnTarget).toHaveFocus());
    await waitFor(() => expect(context.canvasElement.querySelector('[data-search-details]')).toBeNull());
    if (desktop) {
      await expect(input.getBoundingClientRect().toJSON()).toEqual(bounds);
      await expand(context);
      const form = input.closest('form')!;
      const details = form.querySelector('[data-search-details]')!;
      await expect(getComputedStyle(frame!).boxShadow).not.toBe('none');
      await expect(getComputedStyle(form).boxShadow).toBe('none');
      await expect(getComputedStyle(details).boxShadow).toBe('none');
      await userEvent.click(context.canvasElement);
      await expect(input).toHaveAttribute('aria-expanded', 'false');
      await expect(input.getBoundingClientRect().toJSON()).toEqual(bounds);
      await waitFor(() => expect(form.querySelector('[data-search-details]')).toBeNull());
    }
  },
};
export const ScopeChip: Story = {
  render: () => <Example scope={scope} />,
  play: async (context) => {
    const { canvas, input } = await expand(context, m.header_search_in_scope({ scope: scope.name }));
    await expect(input).toHaveAttribute('placeholder', m.header_search_in_scope({ scope: scope.name }));
    await expect(input).toHaveAccessibleName(m.search_label());
    await expect(
      canvas.getByRole('button', { name: m.header_search_remove_scope({ scope: scope.name }) }),
    ).toBeVisible();
    if (!window.matchMedia('(max-width: 1023px)').matches) await userEvent.keyboard('{Escape}');
  },
};
export const Expanded: Story = {
  play: async (context) => {
    const { canvas } = await expand(context);
    await expect(canvas.getByRole('button', { name: m.search_submit() })).toBeDisabled();
    await populated(context.canvasElement);
  },
};
export const Typing: Story = {
  render: () => <Example loadSuggestions={pending} />,
  play: async (context) => {
    const { input } = await expand(context);
    await userEvent.type(input, 'The');
    await expect(input).toHaveValue('The');
    await expect(input).toHaveAccessibleName(m.search_label());
  },
};
export const ScopeRemoved: Story = {
  render: () => <Example scope={scope} />,
  play: async (context) => {
    const { canvas, input } = await expand(context, m.header_search_in_scope({ scope: scope.name }));
    await userEvent.keyboard('{Backspace}');
    await expect(
      canvas.queryByRole('button', { name: m.header_search_remove_scope({ scope: scope.name }) }),
    ).toBeNull();
    await expect(input).toHaveAttribute('placeholder', m.header_search_global());
    await expect(input).toHaveAccessibleName(m.search_label());
  },
};
export const FiltersOpen: Story = {
  render: () => <PageStory path={searchFacetStoryPaths.active} />,
  play: async (context) => {
    await searchTypedReady(context);
    const { header, input } = await openStorySearch(context.canvasElement);
    const form = input.closest('form')!;
    const query = input.value;
    const genreId = new FormData(form).get('f.schema:genre');
    await expect(genreId).toBeTruthy();
    await userEvent.click(await header.findByRole('button', { name: m.header_search_clear() }));
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue('');
    await userEvent.keyboard('{Backspace}{Delete}');
    await expect(new FormData(form).get('type')).toBe('schema:Book');
    await expect(new FormData(form).get('f.schema:genre')).toBe(genreId);
    await userEvent.type(input, query);
    await userEvent.click(await header.findByRole('button', { name: new RegExp(`^${m.search_filters()}`) }));
    const canvas = within(context.canvasElement);
    const editor = within(await canvas.findByRole('dialog', { name: m.search_label() }));
    const genre = typedSearch.subjects[0]!.facts['schema:genre'][0]!;
    const name = pickText(genre.labels, getLocale()).text;
    const fable = await editor.findByRole('button', { name, pressed: true });
    await userEvent.click(fable);
    await expect(fable).toHaveAttribute('aria-pressed', 'false');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog', { name: m.search_label() })).toBeNull());
    await openStorySearch(context.canvasElement);
    const restored = within(await canvas.findByRole('dialog', { name: m.search_label() }));
    await expect(await restored.findByRole('button', { name, pressed: false })).toBeVisible();
  },
};
export const Suggestions: Story = {
  play: async (context) => {
    const { canvas, input } = await expand(context);
    await userEvent.type(input, 'The');
    await waitFor(() => expect(canvas.getAllByRole('option')).toHaveLength(suggestions.subjects.length));
    await userEvent.keyboard('{ArrowDown}');
    await expect(input).toHaveAttribute('aria-activedescendant');
  },
};
export const OperatorsInSettings: Story = {
  args: { onNavigate: fn() },
  render: (args) => (
    <div>
      <Example onNavigate={(href, scope) => args.onNavigate?.(href, scope)} />
      <div className="mx-auto max-w-xl p-4">
        <SearchPreferences />
      </div>
    </div>
  ),
  play: async (context) => {
    const { canvas, input } = await expand(context);
    const preference = canvas.getByRole('switch', { name: m.search_text_operators() });
    await expect(preference).toBeChecked();
    await expect(canvas.queryByRole('checkbox', { name: m.search_text_operators() })).toBeNull();
    await userEvent.type(input, '(Prince');
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.search_text_unclosed_group());
    await expect(context.args.onNavigate).not.toHaveBeenCalled();
    await userEvent.type(input, ')');
    await userEvent.keyboard('{Enter}');
    await expect(context.args.onNavigate).toHaveBeenLastCalledWith(
      `/${getLocale()}/search?syntax=advanced&q=%28Prince%29`,
      undefined,
    );
    await userEvent.click(preference);
    try {
      await expect(preference).not.toBeChecked();
      const reopened = await expand(context, '(Prince)');
      await expect(reopened.input).toBe(input);
      await userEvent.clear(input);
      await userEvent.type(input, '(Prince');
      await userEvent.keyboard('{Enter}');
      await expect(context.args.onNavigate).toHaveBeenLastCalledWith(`/${getLocale()}/search?q=%28Prince`, undefined);
    } finally {
      await userEvent.click(preference);
    }
  },
};
export const NoResults: Story = {
  render: () => <Example loadSuggestions={empty} />,
  play: async (context) => {
    const { canvas, input } = await expand(context);
    await userEvent.type(input, 'Unknown');
    await canvas.findByText(m.search_no_suggestions());
  },
};
export const Loading: Story = {
  render: () => <Example loadSuggestions={pending} />,
  play: async (context) => {
    const { canvas, input } = await expand(context);
    await userEvent.type(input, 'Prince');
    await canvas.findByText(m.header_search_loading());
  },
};
export const Error: Story = {
  render: () => <Example loadSuggestions={failed} />,
  play: async (context) => {
    const { canvas, input } = await expand(context);
    await userEvent.type(input, 'Prince');
    await canvas.findByText(m.search_suggestions_failed());
  },
};
export const TrendingPreparing: Story = {
  parameters: { trendingFailure: 'semantic_not_ready' },
  play: async (context) => {
    const { canvas } = await expand(context);
    await expect(await canvas.findByText(m.discovery_not_ready())).toBeVisible();
    await expect(await canvas.findByRole('heading', { name: discoveryRealm.name })).toBeVisible();
  },
};
export const TrendingPreparingThenReady: Story = {
  parameters: { trendingWarm: true },
  play: async (context) => {
    const { canvas } = await expand(context);
    await expect(await canvas.findByRole('button', { name: m.search_collection_check_stop() })).toBeVisible();
    await expect(await canvas.findByRole('button', { name: 'Earthsea' }, { timeout: 5000 })).toBeVisible();
  },
};
export const TrendingUnavailable: Story = {
  parameters: { trendingFailure: 'dependency_unavailable' },
  play: async (context) => {
    const { canvas } = await expand(context);
    await expect(await canvas.findByText(m.trending_unavailable())).toBeVisible();
    await expect(await canvas.findByRole('heading', { name: discoveryRealm.name })).toBeVisible();
  },
};
export const CommunitiesUnavailable: Story = {
  render: () => <Example loadRealmDiscovery={unavailableRealms} />,
  play: async (context) => {
    const { canvas } = await expand(context);
    await expect(await canvas.findByText(m.realm_discovery_unavailable())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_discovery_retry() }));
    await expect(await canvas.findByText(m.realm_discovery_unavailable())).toBeVisible();
    await expect(await canvas.findByRole('button', { name: 'Dune' })).toBeVisible();
  },
};
export const CommunitiesClosed: Story = {
  render: () => <Example loadRealmDiscovery={closedRealms} />,
  play: async (context) => {
    const { canvas } = await expand(context);
    await expect(await canvas.findByText(m.realm_discovery_closed())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_discovery_retry() })).toBeNull();
  },
};
export const Sheet: Story = {
  render: () => <Example presentation="sheet" />,
  play: async (context) => {
    const { canvas, input } = await expand(context);
    await expect(canvas.getByRole('dialog', { name: m.search_label() })).toBeVisible();
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect(canvas.getByRole('button', { name: m.header_search_close() })).toHaveFocus();
    await userEvent.keyboard('{Tab}');
    await expect(input).toHaveFocus();
    await populated(context.canvasElement);
  },
};

export const SheetKeyboardSubmission: Story = {
  args: { onNavigate: fn() },
  render: (args) => (
    <Example presentation="sheet" fields={[['type', 'schema:Book']]} onNavigate={(href) => args.onNavigate?.(href)} />
  ),
  play: async (context) => {
    const { canvas, input } = await expand(context);
    const dialog = canvas.getByRole('dialog', { name: m.search_label() });
    const form = within(dialog).getByRole('search', { name: m.search_label() });
    await expect(dialog.tagName).toBe('DIV');
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(form.tagName).toBe('FORM');
    await expect(form).not.toHaveAttribute('aria-modal');
    await expect(form).toHaveAttribute('method', 'get');
    await expect(form).toHaveAttribute('action', `/${getLocale()}/search`);
    await expect(within(form).getByRole('combobox', { name: m.search_label() })).toBe(input);

    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    const returnTarget = window.matchMedia('(max-width: 1023px)').matches
      ? canvas.getByRole('button', { name: m.header_search_global() })
      : input;
    await waitFor(() => expect(returnTarget).toHaveFocus());

    const reopened = await expand(context);
    await expect(reopened.input).toBe(input);
    await userEvent.type(input, 'Prince');
    await userEvent.keyboard('{Enter}');
    await expect(context.args.onNavigate).toHaveBeenCalledTimes(1);
    await expect(context.args.onNavigate).toHaveBeenCalledWith(
      `/${getLocale()}/search?type=schema%3ABook&syntax=advanced&q=Prince`,
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(input).toHaveAttribute('aria-expanded', 'false');
  },
};

let mounted: PageStoryContext | undefined;
function rememberVisit(visit: PageStoryContext) {
  mounted = visit;
  return () => {
    if (mounted === visit) mounted = undefined;
  };
}

export const ListBoundary: Story = {
  parameters: { admitted: labelOperations },
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`${pagePaths['library-labels']}?q=Winter`}
      labelsFixture="catalogue"
      onReady={rememberVisit}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const field = await canvas.findByRole('searchbox', { name: m.library_labels_prefix() });
    await expect(field).toHaveValue('Winter');
    await userEvent.click(field);
    await userEvent.clear(field);
    await userEvent.type(field, 'private title');
    const header = within(field.closest<HTMLElement>('[data-header-search]')!);
    await userEvent.click(
      header.getByRole('button', {
        name: m.header_search_remove_scope({ scope: m.library_labels_address_prefix_label() }),
      }),
    );
    const global = await header.findByRole('combobox', { name: m.search_label() });
    await expect(global).toBe(field);
    await expect(global).toHaveFocus();
    await expect(global).toHaveValue('');
    await expect(global.closest('form')?.querySelector('input[type=hidden][name=filter]')).toBeNull();
    await userEvent.type(global, 'The');
    await userEvent.click(header.getByRole('button', { name: m.work_franchise_kind_book() }));
    await userEvent.click(
      header.getByRole('button', {
        name: m.header_search_in_scope({ scope: m.library_labels_address_prefix_label() }),
      }),
    );
    await expect(field).toHaveFocus();
    await expect(field).toHaveValue('private title');
    await userEvent.click(header.getByRole('button', { name: m.header_search_global() }));
    await expect(global).toHaveValue('The');
    await expect(new FormData(global.closest('form')!).get('type')).toBe('schema:Book');
    await userEvent.keyboard('{Escape}');
    await expect(field).toHaveValue('Winter');
    await userEvent.clear(field);
    for (const flags of [{ isComposing: true }, { repeat: true }]) {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, ...flags }));
      await expect(field).toHaveAttribute('type', 'search');
    }
    await userEvent.keyboard('{Backspace}');
    await expect(global).toHaveValue('');
    await userEvent.keyboard('catalogue{Escape}');
    await expect(header.getByRole('searchbox', { name: m.library_labels_prefix() })).toHaveValue('Winter');
    await expect(field).toHaveFocus();
    await userEvent.clear(field);
    await userEvent.type(field, 'private correction');
    await expect(header.queryByRole('combobox')).toBeNull();
    await expect(mounted!.router.state.location.search).toMatchObject({ q: 'Winter' });
    await userEvent.clear(field);
    await userEvent.keyboard('{Delete}');
    await expect(field).toHaveValue('');
    await expect(field).toHaveFocus();
    await userEvent.type(field, 'The{Enter}');
    await waitFor(() => expect(mounted?.router.state.location.pathname).toMatch(/\/search$/u));
    await expect(mounted!.router.state.location.search).toMatchObject({ q: 'The' });
    mounted!.router.history.back();
    await waitFor(() =>
      expect(canvas.getByRole('searchbox', { name: m.library_labels_prefix() })).toHaveValue('Winter'),
    );
  },
};

export const CatalogueHandoff: Story = {
  render: () => <PageStory path="/realms/by-address/readers-realm?view=catalogue" />,
  play: async (context) => {
    await pageReady(context);
    await within(context.canvasElement).findByRole('link', { name: m.realm_catalogue_browse() });
    const { header, input } = await openStorySearch(context.canvasElement);
    const form = input.closest('form')!;
    const realm = new FormData(form).get('filter');
    await expect(realm).toContain('"realm"');
    await expect(header.queryByRole('button', { name: m.search_filters() })).toBeNull();
    await userEvent.click(header.getByRole('button', { name: m.work_franchise_kind_book() }));
    await expect(input).toHaveFocus();
    await expect(new FormData(form).get('type')).toBe('schema:Book');
    await userEvent.keyboard('{Backspace}');
    await expect(new FormData(form).get('type')).toBe('schema:Book');
    await userEvent.click(header.getByRole('button', { name: m.work_franchise_kind_book(), pressed: true }));
    await expect(new FormData(form).get('type')).toBeNull();
    await expect(new FormData(form).get('filter')).toBe(realm);
    await userEvent.keyboard('{Backspace}');
    await expect(new FormData(form).get('filter')).toBeNull();
    await userEvent.click(
      header.getByRole('button', { name: m.header_search_in_scope({ scope: 'Readers Across Languages' }) }),
    );
    await expect(new FormData(form).get('filter')).toBe(realm);
    await userEvent.click(header.getByRole('button', { name: m.work_franchise_kind_book() }));
    await userEvent.keyboard('The');
    await expect(input).toHaveFocus();
    await expect(new FormData(form).get('q')).toBe('The');
    await expect(new FormData(form).get('type')).toBe('schema:Book');
  },
};
