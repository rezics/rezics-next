import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useRef } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { bookCharacterFilter } from '@rezics/filter';
import { bookReviewCursor, selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { fantasyBookCondition } from '../../../kernel/fake/search-link';
import { prepareTideArchive } from '../../../kernel/fake/book-catalogue-stress';
import { prepareBookVisit } from '../../support/book-showcase-story';
import { bookEditions, bookSeries, editionSpecs, seriesVolumes } from '../../../kernel/fixtures/book-showcase';
import { reviewBooks, reviewGenres, reviewId, reviewLiterary } from '../../../kernel/fixtures/collection-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { filterApplicationCopy } from '../../../search/filter-application-copy';
import { bookCharacterBandLabel } from '../../../subject/book-character-choices';
import {
  BookListVisit,
  browseBooks,
  lighthouseEditions,
  searchBooks,
  translationCatalogue,
} from '../../book/book-list-visit';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { storyVisitor } from '../../support/visitor';
import { bookShelfVisit } from './book-shelf-visit';
import {
  almanacCatalogue,
  almanacQuery,
  ericWork,
  miraWork,
  orchards,
  siege,
  stargazing,
  warfare,
} from './glass-almanac';
import {
  openStoryFilters,
  openStorySearch,
  searchStoryField,
  searchStoryResults,
  searchPageAction,
  storyRemoval,
} from './search-results-story';

const meta = {
  title: 'Discover/Search/Book Results',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Search for Books, compare namesakes and open a Work or edition. The catalogue uses public-domain classics, a small invented set for length and tag choices, and separate generated lists for pagination.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const bookSearchPath = '/search?type=schema%3ABook';
const searchExamples = { admitted: [...defaultStoryAdmissions, 'search', 'search_advanced'] };

export const CompleteBookList: Story = {
  name: 'Book Results',
  parameters: {
    ...searchExamples,
    docs: {
      description: {
        story:
          'Compare a short premise with a two-line excerpt and a longer description. Open Night Trains to read the rest. Scroll to the classics, or narrow the selection by length and topic. Use the Visitor toolbar to compare a reader’s shelf with a guest visit.',
      },
    },
  },
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} scenario={searchBooks} />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-search-hit]')).toBeVisible(), { timeout: 15000 });
  },
};

export const PersonalShelfReturn: Story = {
  ...CompleteBookList,
  name: 'Save a Book and return to its shelf action',
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { visitor: 'member' },
  play: bookShelfVisit,
};

function lighthouseQuery() {
  const locale = getLocale();
  return locale === 'zh-Hans' ? '灯塔' : locale === 'zh-Hant' ? '燈塔' : 'lighthouse';
}

export const SynopsisMatch: Story = {
  name: 'Find the same phrase in a title and late in a synopsis',
  parameters: searchExamples,
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={bookSearchPath + '&' + new URLSearchParams({ q: lighthouseQuery() })}
      scenario={searchBooks}
    />
  ),
  play: async ({ canvasElement }) => {
    const phrase = lighthouseQuery();
    await waitFor(
      () => {
        const excerpt = canvasElement.querySelector('[data-slot="search-result-description"] mark');
        expect(excerpt?.textContent?.toLowerCase()).toBe(phrase);
        expect(canvasElement.querySelector('[data-content-item-slot="title"] mark')?.textContent?.toLowerCase()).toBe(
          phrase,
        );
        expect(excerpt!.getBoundingClientRect().bottom).toBeLessThanOrEqual(
          excerpt!.closest('p')!.getBoundingClientRect().bottom + 1,
        );
      },
      { timeout: 15000 },
    );
  },
};

export const SameYearTranslations: Story = {
  name: 'Compare translations from the same year',
  parameters: searchExamples,
  render: () => <BookListVisit key={getLocale()} path="/search?type=bf%3AInstance" scenario={translationCatalogue} />,
  play: async ({ canvasElement }) => {
    await waitFor(
      () => {
        const rows = canvasElement.querySelectorAll('[data-search-hit]');
        expect(rows).toHaveLength(2);
        for (const edition of lighthouseEditions) {
          const row = canvasElement.querySelector(`[data-search-hit="${edition.id}"]`)!;
          const title = row.querySelector('[data-slot="list-row-link"]')!;
          expect(title.getAttribute('href')).toContain(edition.id);
          for (const property of ['schema:translator', 'schema:publisher', 'wdt:P437']) {
            const clue = row.querySelector(`[data-property="${property}"] a`)!;
            expect(clue).toBeVisible();
            expect(title.getAttribute('aria-label')).toContain(clue.textContent);
          }
        }
      },
      { timeout: 15000 },
    );
  },
};

export const CoastalArchives: Story = {
  ...CompleteBookList,
  name: 'Find a coastal novel with two required tags',
  parameters: {
    ...searchExamples,
    docs: {
      description: {
        story:
          'Life by the sea, Archives and Letters match A Garden for the Rain. Collapse the rail or use a phone to remove one selection. Clear filters to find the other titles without losing the Book scope.',
      },
    },
  },
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={
        bookSearchPath +
        '&' +
        new URLSearchParams({
          'f.schema:genre': reviewGenres[2].id,
          condition: JSON.stringify({
            and: [reviewId(7602), reviewId(7603)].map((id) => ({
              statement: { property: 'schema:keywords', in: [id] },
            })),
          }),
        })
      }
      scenario={browseBooks}
    />
  ),
  play: async ({ canvasElement, globals }) => {
    await waitFor(
      () => {
        const tags = canvasElement.querySelectorAll('[data-book-tag][data-matched]');
        expect(Array.from(tags, (tag) => tag.getAttribute('data-book-tag')).sort()).toEqual([
          reviewId(7602),
          reviewId(7603),
        ]);
        expect(tags[0]).toBeVisible();
        const row = tags[0]!.closest('[data-search-hit]')!;
        const shelf = row.querySelector<HTMLAnchorElement>('[data-slot="feed-library-action"]');
        if (storyVisitor(globals) === 'Signed In') {
          expect(shelf).toBeVisible();
          expect(shelf?.pathname).toContain(reviewBooks[1]!.id);
          expect(new URLSearchParams(shelf!.search).get('slot')).toBe('collections');
          expect(shelf?.querySelector('svg')).toBeVisible();
        } else expect(shelf).toBeNull();
      },
      { timeout: 15000 },
    );
  },
};

export const CharacterBands: Story = {
  name: 'Read a short novel or a long one',
  parameters: {
    docs: {
      description: {
        story:
          'Start with two separate character ranges. Remove 100K–200K to keep two longer books. Clear the character filter to include works with no count. The four classics have no recorded count in this example.',
      },
    },
  },
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={
        '/search?' +
        new URLSearchParams({
          condition: JSON.stringify({
            and: [{ type: { in: ['schema:Book'] } }, bookCharacterFilter(['100k-200k', '500k-1m'])],
          }),
        })
      }
      scenario={browseBooks}
    />
  ),
};
export const PublicationWindow: Story = {
  name: 'Compare books published from 2014 to 2018',
  parameters: searchExamples,
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={
        '/search?' +
        new URLSearchParams({
          type: 'schema:Book',
          filter: JSON.stringify({ statement: { property: 'schema:datePublished', range: { gte: 2014, lte: 2018 } } }),
        })
      }
      scenario={browseBooks}
    />
  ),
};
export const RemovePublicationWindow: Story = {
  ...PublicationWindow,
  name: 'Return from a linked publication range to the ordinary Book list',
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement, userEvent }) => {
    const remove = await within(canvasElement).findByRole('link', { name: /2014–2018/ });
    const atlas = () =>
      within(canvasElement).getByRole('link', { name: 'The Atlas of Quiet Harbours' }).closest('[data-search-hit]');
    await waitFor(() => expect(atlas()).toHaveTextContent('2014'));
    await userEvent.click(remove);
    await within(canvasElement).findByRole('link', { name: 'War and Peace' });
    await waitFor(() => expect(atlas()).not.toHaveTextContent('2014'));
  },
};
export const EmptyLengthReturn: Story = {
  ...CompleteBookList,
  name: 'Remove the length while keeping the visible genre',
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = within(await openStoryFilters(canvasElement, 'common'));
    const genre = reviewGenres[0].label;
    await userEvent.click(
      await dialog.findByRole('button', { name: bookCharacterBandLabel('100k-200k', getLocale()) }),
    );
    await userEvent.click(await dialog.findByRole('button', { name: genre }));
    await userEvent.click(dialog.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
    const clear = await page.findByRole('link', { name: m.search_book_remove_characters() });
    const retained = () =>
      expect(
        canvasElement.querySelector('[data-filter-panel="side"] [aria-current], [data-search-constraints]'),
      ).toHaveTextContent(genre);
    await waitFor(retained);
    await userEvent.click(clear);
    await waitFor(() => {
      expect(canvasElement.querySelectorAll('[data-search-hit]')).toHaveLength(3);
      retained();
    });
  },
};
export const MemberCriteria: Story = {
  parameters: searchExamples,
  name: 'Review a book search with a selected genre',
  render: () => (
    <BookListVisit
      key={getLocale()}
      scenario="large"
      path={`${bookSearchPath}&f.schema%3Agenre=${reviewGenres[0].id}`}
    />
  ),
};
export const SharedBookSearch: Story = {
  name: 'Reopen a book search link',
  render: () => (
    <BookListVisit
      key={getLocale()}
      scenario="large"
      path={`/search?${new URLSearchParams({ condition: JSON.stringify(fantasyBookCondition), language: getLocale() })}`}
    />
  ),
};

export const Empty: Story = {
  name: 'Find an edition after a Book miss',
  render: () => <BookResultsReturn path="/search?q=Illustrated+English&type=schema%3ABook" />,
  play: async ({ canvasElement, userEvent }) => {
    const results = within(await searchStoryResults(canvasElement));
    const empty = await results.findByRole('heading', { name: m.search_no_results() });
    await expect(empty.closest('[role="status"]')).toBeVisible();
    await expect(results.queryByRole('link', searchPageAction(m.search_more()))).toBeNull();
    const { router } = bookVisit(canvasElement);
    const origin = router.state.location.publicHref;
    const family = { name: m.search_empty_book_family() };
    await userEvent.click(results.getByRole('link', family));
    const edition = reviewLiterary.find((entry) => entry.type === 'bf:Instance')!;
    const editionLink = () =>
      canvasElement.querySelector<HTMLAnchorElement>(
        `[data-search-results] a[data-slot="list-row-link"][href*="/subjects/${edition.id}/"]`,
      );
    await waitFor(() => expect(editionLink()).toBeVisible());
    const expanded = router.state.location.publicHref;
    await userEvent.click(editionLink()!);
    await expect(
      await within(canvasElement).findByRole('heading', { level: 1, name: edition.labels.en }),
    ).toBeVisible();
    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(expanded);
      expect(editionLink()).toHaveFocus();
    });
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
    await expect(await within(canvasElement).findByRole('link', family)).toBeVisible();
  },
};
export const IsbnEdition: Story = {
  globals: { visitor: 'guest' },
  name: 'Look up an ISBN after a title miss',
  render: () => <BookResultsReturn path="/search?q=4-9910000-2-5&type=schema%3ABook" />,
  play: async ({ canvasElement, userEvent }) => {
    const results = within(await searchStoryResults(canvasElement));
    const lookup = await results.findByRole('link', { name: m.books_catalogue_isbn() });
    await expect(lookup).toHaveAttribute('href', `/${getLocale()}/books?isbn=${editionSpecs[2][4]}`);
    await userEvent.click(lookup);
    const edition = bookEditions[2]!;
    const match = await within(canvasElement).findByRole('link', { name: edition.labels.en });
    await expect(match).toBeVisible();
    await expect(match.getAttribute('href')).toContain(`/subjects/${edition.id}/`);
    await expect(within(canvasElement).getByRole('searchbox')).toHaveValue(editionSpecs[2][4]);
    const add = canvasElement.querySelector<HTMLAnchorElement>('[data-isbn-action="copy"]')!;
    await waitFor(() => expect(new URL(add.href).pathname).toBe('/auth/sign-in'));
    const signIn = new URL(add.href);
    await expect(signIn.searchParams.get('return_to')).toBe(`/${getLocale()}/library/copies?subjectId=${edition.id}`);

    // A direct link stops at the match. Only a fresh submission opens a unique Edition.
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.header_search_clear() }));
    await waitFor(() => expect(canvas.getByRole('searchbox')).toHaveFocus());
    await userEvent.paste('ISBN-10: 4-9910000-2-5');
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: edition.labels.en })).toBeVisible();
    // The Books return target belongs to the browser entry, which is restored on popstate.
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(canvas.getByRole('link', { name: edition.labels.en })).toHaveFocus());
  },
};
export const Sparse: Story = {
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} scenario="sparse" />,
};
export const LargeBookList: Story = {
  name: 'Book list with 240 results',
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} scenario="large" />,
};
export const UnavailableRecovery: Story = {
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={`${bookSearchPath}&cursor=${encodeURIComponent(bookReviewCursor)}`}
      scenario="unavailable"
    />
  ),
};

const bookResultsEntry = `/search?${new URLSearchParams({ q: 'Weather Ledger', type: 'schema:Book' })}`;
const resultVisits = new WeakMap<HTMLDivElement, PageStoryContext>();

function prepareBookResults() {
  selectBookListReview('large');
  return () => selectBookListReview(undefined, false);
}

function bookVisit(canvasElement: HTMLElement) {
  const host = canvasElement.querySelector<HTMLDivElement>('[data-book-results-return-story]');
  const current = host && resultVisits.get(host);
  if (!current) throw new Error('The Book results router has not mounted');
  return current;
}

function prepareSeriesSearch() {
  const closeBooks = prepareBookVisit('rich', false);
  const closeSeries = prepareTideArchive();
  return () => {
    closeSeries();
    closeBooks();
  };
}

export const SeriesSearch: Story = {
  name: 'Find The Tide Archive among similarly named series',
  render: () => (
    <BookResultsReturn path="/search?q=Tide&type=schema%3ABookSeries&language=en" prepare={prepareSeriesSearch} />
  ),
};

export const SeriesSearchReturn: Story = {
  ...SeriesSearch,
  name: 'Return from volume two to the filtered Series result',
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  async play({ canvas, canvasElement, userEvent }) {
    const { router } = await waitFor(() => bookVisit(canvasElement));
    const open = async (name: string, id: string) => {
      const link = await canvas.findByRole('link', { name }, { timeout: 15_000 });
      const { publicHref, state } = router.state.location;
      const href = link.getAttribute('href');
      await expect(href).toContain(`/subjects/${id}/`);
      link.scrollIntoView({ block: 'center', behavior: 'instant' });
      link.focus({ preventScroll: true });
      const top = link.getBoundingClientRect().top;
      await userEvent.keyboard('{Enter}');
      await canvas.findByRole('heading', { level: 1, name }, { timeout: 15_000 });
      await expect(router.state.location.publicHref).toBe(href);
      return () =>
        waitFor(
          () => {
            const restored = canvas.getByRole('link', { name });
            expect(router.state.location.publicHref).toBe(publicHref);
            expect(router.state.location.state.__TSR_key).toBe(state.__TSR_key);
            expect(restored).toHaveAttribute('href', href);
            expect(restored).toHaveFocus();
            expect(Math.abs(restored.getBoundingClientRect().top - top)).toBeLessThan(2);
          },
          { timeout: 15_000 },
        );
    };

    await canvas.findByRole('link', { name: 'The Tide Archive Mysteries' }, { timeout: 15_000 });
    const result = await open(bookSeries.label, bookSeries.id);
    const second = seriesVolumes[1]!;
    const volume = await open(second.labels.en!, second.id);
    await userEvent.click(await canvas.findByRole('link', { name: m.literary_series_return() }));
    await volume();
    router.history.back();
    await result();
    await expect(searchStoryField(canvasElement)).toHaveValue('Tide');
  },
};

function BookResultsReturn({
  path = bookResultsEntry,
  prepare = prepareBookResults,
}: {
  path?: string;
  prepare?: typeof prepareBookResults;
}) {
  const host = useRef<HTMLDivElement>(null);
  const onReady = useCallback((visit: PageStoryContext) => {
    const element = host.current;
    if (!element) return;
    resultVisits.set(element, visit);
    return () => {
      resultVisits.delete(element);
    };
  }, []);
  return (
    <div ref={host} data-book-results-return-story>
      <PageStory path={path} prepareFixture={prepare} onReady={onReady} />
    </div>
  );
}

function prepareAlmanacs() {
  selectBookListReview({ catalogue: almanacCatalogue });
  return () => selectBookListReview(undefined, false);
}

function almanacTag({ id, scheme }: typeof stargazing) {
  return { statement: { property: 'schema:keywords', in: [id], concept: { scheme: scheme.id } } };
}

const extraThemes = [
  'Shipwrecks',
  'Storms',
  'Floods',
  'Ice',
  'Forests',
  'Islands',
  'Mountains',
  'Harvest',
  'Tides',
].map((label, index) => ({ id: reviewId(2260 + index), label, scheme: warfare.scheme }));

function prepareManyThemes() {
  selectBookListReview({
    catalogue: almanacCatalogue.map((item) => (item.id === orchards.id ? { ...item, keywords: extraThemes } : item)),
  });
  return () => selectBookListReview(undefined, false);
}

function almanacPath(excludeWarfare: boolean, extra: typeof extraThemes = []) {
  const required = almanacTag(stargazing);
  const minimum = (gte: string) => JSON.stringify({ type: 'quantity', unit: '1', gte });
  return (
    bookSearchPath +
    '&' +
    new URLSearchParams({
      q: almanacQuery,
      'r.rezics:characterCount': minimum('1000000'),
      'r.rezics:chapterCount': minimum('100'),
      condition: JSON.stringify(
        excludeWarfare
          ? { and: [required, { not: almanacTag(warfare) }, ...extra.map((tag) => ({ not: almanacTag(tag) }))] }
          : required,
      ),
    })
  );
}

async function almanacResults(canvasElement: HTMLElement) {
  const region = await searchStoryResults(canvasElement);
  await waitFor(() => expect(region.querySelector('[data-search-results]')).toHaveTextContent(miraWork.creator.label), {
    timeout: 10_000,
  });
  return within(region).findByRole('button', { name: m.search_context_about() });
}

export const GlassAlmanac: Story = {
  name: 'Find The Glass Almanac by length and tags',
  parameters: {
    ...searchExamples,
    docs: {
      description: {
        story:
          'Two authors use the same title. Choose Advanced filters in Search options. Set minimums of 1,000,000 characters and 100 chapters. Require Stargazing and exclude Warfare. Remove only Warfare to compare the surviving books.',
      },
    },
  },
  render: () => (
    <BookResultsReturn
      path={bookSearchPath + '&' + new URLSearchParams({ q: almanacQuery })}
      prepare={prepareAlmanacs}
    />
  ),
  play: async ({ canvasElement }) => {
    await almanacResults(canvasElement);
  },
};

export const LengthAndTags: Story = {
  parameters: searchExamples,
  name: 'Add an exclusion to a book search',
  render: () => <BookResultsReturn path={almanacPath(false)} prepare={prepareAlmanacs} />,
  play: async ({ canvasElement }) => {
    await almanacResults(canvasElement);
    await openStoryFilters(canvasElement, 'common');
    await within(canvasElement.ownerDocument.body).findByRole('button', { name: m.search_book_add_tag() });
  },
};

export const MatchingAlmanac: Story = {
  parameters: searchExamples,
  name: 'Remove just Warfare from the filtered matches',
  render: () => <BookResultsReturn path={almanacPath(true)} prepare={prepareAlmanacs} />,
  play: async ({ canvasElement }) => {
    await almanacResults(canvasElement);
  },
};

export const AdvancedRanges: Story = {
  ...MatchingAlmanac,
  name: 'Edit exact character and chapter limits',
  play: async ({ canvasElement, userEvent }) => {
    await almanacResults(canvasElement);
    const dialog = within(await openStoryFilters(canvasElement, 'common'));
    await expect(
      dialog.queryByRole('textbox', { name: m.search_book_characters() + ' · ' + m.search_book_min() }),
    ).toBeNull();
    await userEvent.click(await dialog.findByRole('button', { name: m.search_advanced_filters() }));
    await expect(
      await dialog.findByRole('textbox', { name: m.search_book_characters() + ' · ' + m.search_book_min() }),
    ).toHaveValue('1000000');
  },
};

export const TenExclusions: Story = {
  ...MatchingAlmanac,
  play: async ({ canvasElement }) => {
    await almanacResults(canvasElement);
    await openStorySearch(canvasElement);
  },
  name: 'Review ten excluded themes without crowding the search field',
  render: () => <BookResultsReturn path={almanacPath(true, extraThemes)} prepare={prepareManyThemes} />,
};

export const GlassAlmanacReturn: Story = {
  parameters: searchExamples,
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  render: () => <BookResultsReturn path="/books?view=catalogue" prepare={prepareAlmanacs} />,
  play: async ({ canvas, canvasElement, userEvent, step }) => {
    const page = within(canvasElement.ownerDocument.body);
    const { router } = await waitFor(() => bookVisit(canvasElement));
    const rows = (...works: { id: string }[]) =>
      waitFor(() => {
        const links = [
          ...canvasElement.querySelectorAll<HTMLAnchorElement>('[data-search-results] a[data-slot="list-row-link"]'),
        ];
        expect(links).toHaveLength(works.length);
        works.forEach(({ id }, i) => expect(links[i]!.href).toContain('/subjects/' + id + '/'));
        return links;
      });

    await step('Search Books and distinguish the two authors', async () => {
      const input = await canvas.findByRole('searchbox', { name: m.book_curate_search() });
      await userEvent.type(input, almanacQuery);
      await userEvent.keyboard('{Enter}');
      await searchStoryResults(canvasElement);
      const [mira, eric] = await rows(miraWork, ericWork, orchards, siege);
      await expect(mira!.closest('[data-slot="list-row"]')).toHaveTextContent(miraWork.creator.label);
      await expect(eric!.closest('[data-slot="list-row"]')).toHaveTextContent(ericWork.creator.label);
    });

    const addTag = async (tag: string, action: string) => {
      await userEvent.click(await page.findByRole('button', { name: m.search_book_add_tag() }));
      await userEvent.type(await page.findByRole('textbox', { name: m.search_book_find_tag() }), tag);
      await userEvent.click(await page.findByRole('button', { name: tag }));
      const choice = await page.findByRole('button', { name: action });
      await waitFor(() => expect(choice).toBeEnabled());
      await userEvent.click(choice);
    };
    const required = almanacTag(stargazing);
    const excluded = m.search_book_tag_excluded({ tag: warfare.label + ' · ' + warfare.scheme.label });
    const checkSearch = (withExclusion: boolean) => {
      const params = new URL(router.state.location.publicHref, location.origin).searchParams;
      expect(params.get('q')).toBe(almanacQuery);
      expect(params.get('type')).toBe('schema:Book');
      expect(JSON.parse(params.get('condition')!)).toEqual(
        withExclusion ? { and: [required, { not: almanacTag(warfare) }] } : required,
      );
      for (const [property, gte] of [
        ['characterCount', '1000000'],
        ['chapterCount', '100'],
      ] as const)
        expect(JSON.parse(params.get('r.rezics:' + property)!)).toEqual({ type: 'quantity', unit: '1', gte });
      const panel = canvasElement.querySelector<HTMLElement>('[data-search-page]')!;
      const active = within(panel);
      expect(active.getByRole('link', { name: (name) => name.includes(stargazing.label) })).toBeVisible();
      expect(canvas.queryByRole('button', { name: m.rw_catalogue_change() })).toBeNull();
      const length = panel.querySelector('[data-filter-panel="top"] [aria-current]');
      if (length) expect(length).toHaveTextContent(bookCharacterBandLabel('1m-plus', getLocale()));
      else expect(panel).toHaveTextContent(m.search_book_characters() + ' ≥ 1,000,000');
      expect(panel).toHaveTextContent(m.search_book_chapters() + ' ≥ 100');
      const removal = active.queryByRole('link', { name: (name) => name.includes(excluded) });
      if (withExclusion) expect(removal ?? panel.querySelector('[data-filter-more]:not([inert])')).toBeVisible();
      else expect(removal).toBeNull();
      expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(almanacQuery);
      expect(searchStoryField(canvasElement)).toHaveValue(almanacQuery);
    };

    await step('Require both minimums and Stargazing, then exclude Warfare', async () => {
      await openStoryFilters(canvasElement);
      const minimum = (label: string) => page.findByRole('textbox', { name: label + ' · ' + m.search_book_min() });
      await userEvent.type(await minimum(m.search_book_characters()), '1000000');
      await userEvent.type(await minimum(m.search_book_chapters()), '100');
      await addTag(stargazing.label, m.search_book_require());
      await addTag(warfare.label, m.search_book_exclude());
      await userEvent.click(page.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
      await rows(miraWork);
      await waitFor(() => checkSearch(true));
    });

    await step('Remove only Warfare and return from Mira Vale’s Work', async () => {
      const removal = await storyRemoval(canvasElement, (name) => name.includes(excluded));
      await userEvent.click(removal);
      if (removal.tagName === 'BUTTON')
        await userEvent.click(page.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
      const [link] = await rows(miraWork, siege);
      await waitFor(() => checkSearch(false));
      const results = router.state.location.publicHref;
      await userEvent.click(link!);
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(link!.getAttribute('href'));
        expect(canvas.getByRole('heading', { level: 1, name: miraWork.labels.en })).toBeVisible();
        expect(canvasElement).toHaveTextContent(miraWork.creator.label);
      });
      router.history.back();
      const [restored] = await rows(miraWork, siege);
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(results);
        checkSearch(false);
        expect(restored).toHaveFocus();
      });
    });
  },
};

const winter = {
  ...reviewLiterary.find((entry) => entry.type === 'bf:Instance')!,
  labels: { en: 'The Mapmaker’s Winter' },
  year: 2017,
};
const illustrated = {
  ...winter,
  id: reviewId(1845),
  description: 'Illustrated edition',
  genre: reviewGenres[2],
  art: 106,
};
const paperback = { ...winter, id: reviewId(1846), description: 'Paperback' };

// The translated title matches the search independently of the parent work.
const sourceWork = {
  ...reviewBooks[1]!,
  id: reviewId(1867),
  labels: { en: 'Across the Alps', fr: 'Le cartographe sous la neige' },
  cover: null,
  description: 'An expedition crosses the Alps with an unfinished map.',
  year: 2009,
};
const winterPrintings = [
  'First English translation',
  'Library binding',
  'Large print',
  'Revised translation',
  'Annotated school edition',
  'Pocket edition',
  illustrated.description,
  paperback.description,
].map((description, index) => ({
  ...winter,
  id: reviewId(1870 + index),
  cover: null,
  creator: sourceWork.creator!,
  color: index === 7 ? '#5e3741' : winter.color,
  description,
  year: Math.min(2011 + index, 2017),
  language: index === 2 || index === 3 ? 'fr' : 'en',
  translator:
    index === 2 || index === 3
      ? { id: reviewId(1890), label: 'Ana Fossey' }
      : { id: reviewId(1891), label: 'Ellis Rivera' },
  publisher:
    index === 0 || index === 2
      ? { id: reviewId(1892), label: 'Slate Press' }
      : { id: reviewId(1893), label: 'North Wind Books' },
  exampleOfWork: { id: sourceWork.id, labels: sourceWork.labels },
}));

function prepareWinter() {
  selectBookListReview({
    catalogue: [
      {
        ...reviewBooks[0]!,
        id: reviewId(1868),
        cover: null,
        labels: winter.labels,
        description: 'A cartographer searches for a lost village in the snow.',
      },
      {
        ...reviewLiterary[0]!,
        id: reviewId(1869),
        cover: null,
        labels: { en: 'Winter Stories' },
        description: 'Three journeys across the frozen sea.',
      },
      ...winterPrintings,
      sourceWork,
    ],
  });
  return () => selectBookListReview(undefined, false);
}

export const EditionFilters: Story = {
  name: 'Choose a translation of The Mapmaker’s Winter',
  parameters: searchExamples,
  render: () => <BookResultsReturn path="/search?q=Winter&type=bf%3AInstance" prepare={prepareWinter} />,
};

export const EditionFilterReturn: Story = {
  ...EditionFilters,
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement, userEvent, step }) => {
    const page = within(canvasElement.ownerDocument.body);
    const printings = (...indexes: number[]) =>
      waitFor(() => {
        const rows = canvasElement.querySelectorAll<HTMLAnchorElement>('[data-search-hit] [data-slot="list-row-link"]');
        expect(rows).toHaveLength(indexes.length);
        indexes.forEach((index, i) => expect(rows[i]!.href).toContain('/subjects/' + winterPrintings[index]!.id + '/'));
      });
    await step('Combine a displayed language with the publisher of one translation', async () => {
      await printings(0, 1, 2, 3, 4, 5);
      const dialog = within(await openStoryFilters(canvasElement, 'common'));
      await userEvent.click(await dialog.findByRole('button', { name: 'French' }));
      await userEvent.click(dialog.getByRole('button', { name: m.search_advanced_filters() }));
      await userEvent.click(await dialog.findByRole('checkbox', { name: 'Slate Press' }));
      expect(dialog.getByRole('checkbox', { name: 'French' })).toBeChecked();
      await userEvent.click(dialog.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
      await printings(2);
    });
    await step('Remove only the publisher and recover both French editions', async () => {
      const publisher = await storyRemoval(canvasElement, (name) => name.includes('Slate Press'));
      await userEvent.click(publisher);
      if (publisher.tagName === 'BUTTON') {
        await userEvent.click(page.getByRole('button', { name: filterApplicationCopy(getLocale()).apply }));
      }
      await printings(2, 3);
    });
  },
};

export const WinterCatalogue: Story = {
  name: 'Find a printing among works, series and editions',
  parameters: {
    ...searchExamples,
    docs: {
      description: {
        story:
          'Scroll to the two printings from 2017. Open Search options to compare the illustrated edition and paperback by year. Use the type menu to find the translations.',
      },
    },
  },
  render: () => (
    <BookResultsReturn
      path="/search?q=Winter&syntax=advanced&f.type=schema%3ABook&f.type=schema%3ABookSeries&f.type=bf%3AInstance&language=en&language=ja"
      prepare={prepareWinter}
    />
  ),
};

export const WinterTypeReturn: Story = {
  ...WinterCatalogue,
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement, userEvent }) => {
    const { router } = await waitFor(() => bookVisit(canvasElement));
    const firstVisit = within(await searchStoryResults(canvasElement));
    const more = await firstVisit.findByRole('link', searchPageAction(m.search_more()));
    more.focus();
    await userEvent.keyboard('{Enter}');
    await firstVisit.findByText('Paperback');
    const mixed = router.state.location.publicHref;
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(firstVisit.getByRole('button', { name: m.search_context_about() }));
    const options = within(await body.findByRole('dialog', { name: m.search_context_about() }));
    await userEvent.click(await options.findByText(m.search_analysis()));
    const year = await options.findByText('2017');
    await userEvent.click(year);
    const printing = { name: /The Mapmaker’s Winter.*2017.*Paperback/ };
    const summary = await waitFor(() => {
      const link = within(year.closest('details')!).getByRole('link', printing);
      expect(link).toBeVisible();
      expect(link).toHaveAccessibleName(printing.name);
      return link;
    });
    const href = summary.getAttribute('href');
    expect(href).toContain('/subjects/' + winterPrintings[7]!.id + '/');
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.publicHref).toBe(href));
    await within(canvasElement).findByRole('heading', { level: 1, name: winter.labels.en });
    router.history.back();
    await searchStoryResults(canvasElement);
    const page = within(canvasElement);
    await waitFor(
      () => {
        const restored = canvasElement.querySelector<HTMLAnchorElement>(
          `a[data-slot="list-row-link"][href="${href}"]`,
        )!;
        expect(restored).toHaveAccessibleName(printing.name);
        expect(restored).toHaveFocus();
        const { left, top, width, height } = restored.getBoundingClientRect();
        const center = restored.ownerDocument.elementFromPoint(left + width / 2, top + height / 2);
        expect(center?.closest('a')).toBe(restored);
      },
      { timeout: 10000 },
    );
    expect(router.state.location.publicHref).toBe(mixed);
    await userEvent.click(canvasElement.querySelector<HTMLButtonElement>('[data-search-scope]')!);
    const choices = within(
      await within(canvasElement.ownerDocument.body).findByRole('navigation', { name: m.rw_catalogue_change() }),
    );
    const edition = choices.getByText(m.books_catalogue_edition_hint()).closest('a')!;
    edition.focus();
    await userEvent.keyboard('{Enter}');
    await page.findByText('First English translation');
    const params = new URLSearchParams(router.state.location.searchStr);
    expect(params.getAll('type')).toEqual(['bf:Instance']);
    expect(params.has('f.type')).toBe(false);
    expect(params.has('cursor')).toBe(false);
    expect(params.get('q')).toBe('Winter');
    expect(params.get('syntax')).toBe('advanced');
    expect(params.getAll('language')).toEqual(['en', 'ja']);
    router.history.back();
    await page.findByText('Paperback');
    expect(router.state.location.publicHref).toBe(mixed);
  },
};

function prepareEditions() {
  selectBookListReview({ editions: [illustrated, paperback] });
  return () => selectBookListReview(undefined, false);
}

export const EditionPageReturn: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  globals: { locale: 'en', visitor: 'guest' },
  render: () => <BookResultsReturn path="/books" prepare={prepareEditions} />,
  play: async ({ canvasElement, userEvent }) => {
    await pageReady({ canvasElement });
    const { router } = await waitFor(() => bookVisit(canvasElement));
    const canvas = within(canvasElement);
    const readyLink = (selector: string) =>
      waitFor(() => {
        const link = canvasElement.querySelector<HTMLElement>(selector);
        expect(link).toBeVisible();
        return link!;
      });
    const catalogue = await readyLink('main a[href="/en/books?view=catalogue"]');
    catalogue.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await readyLink('[data-search-scope]'));
    const browse = await waitFor(() => {
      const link = canvasElement.ownerDocument.querySelector<HTMLAnchorElement>('[data-book-type="bf:Instance"] a');
      expect(link).toBeVisible();
      return link!;
    });
    const first = browse.getAttribute('href')!;
    expect(first).toBe('/en/books?view=catalogue&type=bf%3AInstance');
    browse.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.publicHref).toBe(first));
    await pageReady({ canvasElement });
    const results = () => canvas.getByRole('region', { name: m.search_results() });
    const row = (id: string) =>
      results().querySelector<HTMLAnchorElement>(`a[data-slot="list-row-link"][href*="/subjects/${id}/"]`);
    // A short catalogue may already have appended the second batch before the keyboard reaches the edge.
    const next = await waitFor(() => {
      if (row(paperback.id)) return;
      const link = results().querySelector<HTMLAnchorElement>('a[data-window-action="next"]');
      expect(link).toBeInTheDocument();
      return link;
    });
    if (next && !row(paperback.id)) {
      expect(new URL(next.href).searchParams.get('cursor')).toBe(bookReviewCursor);
      next.focus();
      await userEvent.keyboard('{Enter}');
    }
    for (const edition of [illustrated, paperback]) {
      await waitFor(() =>
        expect(row(edition.id)).toHaveAccessibleName(
          new RegExp(winter.labels.en + '.*' + edition.year + '.*' + edition.description),
        ),
      );
    }
    expect(results().querySelector('[data-slot="feed-library-action"]')).toBeNull();
    expect(router.state.location.publicHref).toBe(first);
    // Remove the selected row first while its namesake survives, then exhaust the same window.
    for (const [edition, remaining] of [
      [illustrated, null],
      [paperback, null],
      [illustrated, [paperback]],
      [paperback, []],
    ] as const) {
      const link = row(edition.id)!;
      const detail = link.getAttribute('href');
      const cover = reviewId(edition.art!);
      expect(link.closest('[data-slot="list-row"]')!.querySelector(`img[src*="${cover}"]`)).toBeVisible();
      link.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(detail);
        expect(canvas.getByRole('heading', { level: 1, name: winter.labels.en })).toBeVisible();
        expect(canvasElement).toHaveTextContent(edition.description);
      });
      if (remaining) selectBookListReview({ editions: remaining });
      router.history.back();
      await waitFor(() => {
        expect(router.state.location.publicHref).toBe(first);
        expect(remaining ? results() : row(edition.id)).toHaveFocus();
      });
      if (remaining) {
        expect(results().querySelector(`a[href*="${edition.id}"], img[src*="${cover}"]`)).toBeNull();
        expect(results()).not.toHaveTextContent(edition.description);
        expect(results()).not.toHaveTextContent(illustrated.genre.label);
        if (remaining.length) expect(row(paperback.id)).toBeVisible();
      }
    }
    expect(results()).not.toHaveTextContent(winter.labels.en);
    expect(results()).toHaveTextContent(m.search_recovery_exhausted());
    expect(within(results()).getByRole('link', { name: m.discovery_restart_action() })).toHaveAttribute('href', first);
    expect(canvas.queryByRole('link', searchPageAction(m.search_more()))).toBeNull();
  },
};

async function tabTo(target: () => HTMLElement | null, tab: () => Promise<void>) {
  for (let step = 0; step < 80; step++) {
    const element = target();
    if (element && element.ownerDocument.activeElement === element) return element;
    await tab();
  }
  throw new Error('Tab did not reach the current Search control.');
}

export const BookPageReturn: Story = {
  parameters: { __id: 'discover-search-book-results--overlay-book-return' },
  globals: { locale: 'en' },
  render: () => <BookResultsReturn />,
  play: async ({ canvasElement, userEvent }) => {
    await pageReady({ canvasElement });
    const { router } = await waitFor(() => bookVisit(canvasElement));
    const canvas = within(canvasElement);
    const resultName = { name: m.search_results() };
    const subjectId = '0193c000-0000-7000-8000-000000001150';
    const resultLink = `a[data-slot="list-row-link"][href*="/subjects/${subjectId}/"]`;
    const page = within(await searchStoryResults(canvasElement));
    const first = await page.findByRole('region', resultName);
    await expect(first.querySelector(resultLink)).toBeNull();
    const moreName = searchPageAction(m.search_more());
    const more = await page.findByRole('link', moreName);
    more.focus();
    expect(more).toHaveFocus();
    const tab = () => userEvent.tab();
    const cursor = new URL(more.getAttribute('href')!, 'https://rezics.invalid').searchParams.get('cursor');
    await expect(cursor).toBeTruthy();
    await userEvent.keyboard('{Enter}');

    const bookLink = () =>
      canvas.queryByRole('region', resultName)?.querySelector<HTMLAnchorElement>(resultLink) ?? null;
    await waitFor(() => expect(bookLink()).toBeVisible(), { timeout: 10000 });
    const original = await tabTo(bookLink, tab);
    original.scrollIntoView({ block: 'center', behavior: 'instant' });
    const viewportTop = original.getBoundingClientRect().top;
    const title = original
      .closest('[data-search-hit]')!
      .querySelector('[data-content-item-slot="title"]')!
      .textContent!.trim();
    const detail = original.getAttribute('href');
    const origin = router.state.location.publicHref;
    await expect(new URL(origin, 'https://rezics.invalid').searchParams.has('cursor')).toBe(false);
    const detailReady = () =>
      waitFor(() => {
        expect(router.state.location.publicHref).toBe(detail);
        expect(canvas.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      });
    await userEvent.keyboard('{Enter}');
    await detailReady();

    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(origin);
      expect(bookLink()).toHaveFocus();
      expect(Math.abs(bookLink()!.getBoundingClientRect().top - viewportTop)).toBeLessThan(2);
    });

    router.history.forward();
    await detailReady();
    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(origin);
      expect(bookLink()).toBeVisible();
      expect(Math.abs(bookLink()!.getBoundingClientRect().top - viewportTop)).toBeLessThan(2);
      expect(bookLink()).not.toHaveFocus();
      expect(canvas.queryByRole('dialog', { name: m.search_label() })).toBeNull();
    });
  },
};
