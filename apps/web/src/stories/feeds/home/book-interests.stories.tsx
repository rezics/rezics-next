import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { setLibraryEntriesStoryMode } from '../../../kernel/fake/library-entries-story';
import {
  chapterReaderId,
  prepareEditionChapters,
  prepareReadingShelf,
  prepareSerialShelf,
} from '../../../kernel/fake/library-checkpoint-story';
import { prepareBookTopics } from '../../../kernel/fake/book-topics';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { prepareInterestPicker } from '../../../kernel/fake/interest-picker';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { crossingId, ghostId, courierId, novelZoneId, schemeId } from '../../../kernel/fixtures/zone-catalogue';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { PageStory, type PageStoryContext, pagePaths } from '../../page';

const meta = {
  title: 'Feeds/Home/Book interests',
  id: 'feeds-book-interests',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
const id = '0193ca00-0000-7000-8000-000000000150';
const interests = [
  { property: 'schema:keywords' as const, scheme: schemeId, concept: crossingId, label: 'Doorway between worlds' },
  { property: 'schema:keywords' as const, scheme: schemeId, concept: courierId, label: 'Messenger' },
  { property: 'schema:keywords' as const, scheme: schemeId, concept: ghostId, label: 'Ghost guide' },
];

function member(
  path: string,
  mode: 'start' | 'saved' | 'selected' | 'withdrawn' | 'separate' | 'plain' = 'selected',
  onReady?: (visit: PageStoryContext) => () => void,
) {
  function prepare() {
    const requests = prepareStoryServerRequests();
    const topics = prepareBookTopics(mode === 'plain' ? 'plain' : 'catalogue');
    const picker = prepareInterestPicker();
    const preferences = prepareRoutedReadingFixture(
      discussionReaderId,
      readingFixture('default', {
        sidebar: {
          ...defaultSidebar,
          interests:
            mode === 'start' || mode === 'plain'
              ? []
              : mode === 'separate'
                ? [interests[1]!, { ...interests[0]!, property: 'schema:genre' }]
                : interests,
          ...(mode === 'plain'
            ? {
                searchFeeds: [
                  { id, title: 'Stories at sea', query: 'language=en&q=tide&type=schema%3ABook', pinned: false },
                ],
                feedTuning: [
                  {
                    id: 'home',
                    more: ['tide', 'crossing'],
                    homeOnly: ['postman'],
                    less: [],
                    keep: [],
                    variety: false,
                    learning: 'off' as const,
                  },
                ],
              }
            : {}),
          ...(mode === 'saved' || mode === 'withdrawn'
            ? {
                topicFeeds: [
                  {
                    id,
                    title: 'Travellers between worlds',
                    pinned: true,
                    terms: interests.slice(0, 1),
                    ...(mode === 'withdrawn' ? { zone: { id: novelZoneId, route: '', node: 'departed' } } : {}),
                  },
                ],
                feedTabs: ['home', 'following', id],
                ...(mode === 'withdrawn' ? { bookShelfPins: [id] } : {}),
              }
            : {}),
        },
      }),
    );
    return () => {
      preferences();
      picker();
      topics();
      requests();
    };
  }
  return (
    <PageStory
      visitor="Signed In"
      accountId={discussionReaderId}
      prepareSessionOnEntry
      homeFeedFixture="reading"
      path={path}
      prepareFixture={prepare}
      {...(onReady ? { onReady } : {})}
    />
  );
}

export const PinChoice: StoryObj<typeof meta> = {
  name: 'Pin a second choice from a shared shelf by keyboard',
  render: () => member('/books'),
  play: async ({ canvas, userEvent }) => {
    const label = interests[1]!.label;
    await userEvent.click(await canvas.findByRole('button', { name: label }));
    const save = await canvas.findByRole('button', { name: m.books_discovery_save_pin({ label }) });
    save.focus();
    await userEvent.keyboard('{Enter}');
    const release = await canvas.findByRole('button', { name: m.books_discovery_unpin({ label }) });
    await waitFor(() => expect(release).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const pin = await canvas.findByRole('button', { name: m.books_discovery_pin({ label }) });
    await waitFor(() => expect(pin).toHaveFocus());
    await expect(canvas.getByRole('link', { name: m.feeds_topic_open() })).toBeVisible();
  },
};
export const PinUnavailable: StoryObj<typeof meta> = {
  name: 'Unpin a shelf after its Zone list leaves the page',
  render: () => member('/books', 'withdrawn'),
};
export const Choose: StoryObj<typeof meta> = {
  name: 'Choose from a Zone’s tags',
  render: () => member('/zones/' + novelZoneId, 'start'),
};
export const Zone: StoryObj<typeof meta> = {
  name: 'Themes on the current light novel shelf',
  render: () => member('/zones/' + novelZoneId),
};
export const GuestZone: StoryObj<typeof meta> = {
  name: 'Try native Zone topics before signing in',
  render: () => (
    <PageStory visitor="Signed Out" path={'/zones/' + novelZoneId} prepareFixture={prepareStoryServerRequests} />
  ),
};
export const FirstVisit: StoryObj<typeof meta> = {
  name: 'Discover topics before signing in',
  render: () => guestBooks('catalogue'),
  play: async ({ canvas, userEvent }) => {
    const change = await canvas.findByRole('button', { name: m.books_discovery_shuffle() });
    await userEvent.click(change);
    const reset = await canvas.findByRole('button', { name: m.books_discovery_reset() });
    await userEvent.click(reset);
    await expect(canvas.queryByRole('button', { name: m.books_discovery_reset() })).toBeNull();
  },
};
export const EmptyShelf: StoryObj<typeof meta> = {
  name: 'Find a first book from the empty Book shelf',
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/library?type=schema%3ABook"
      prepareFixture={() => {
        const requests = prepareStoryServerRequests();
        const topics = prepareBookTopics();
        setLibraryEntriesStoryMode('type-empty');
        return () => {
          setLibraryEntriesStoryMode('recorded');
          topics();
          requests();
        };
      }}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    const button = await canvas.findByRole('button', { name: m.books_discovery_find() });
    await userEvent.click(button);
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(await canvas.findByRole('button', { name: m.books_discovery_shuffle() })).toBeVisible();
  },
};
function savedBooks(prepare: () => () => void) {
  return () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path="/books"
      prepareFixture={() => {
        const requests = prepareStoryServerRequests();
        const topics = prepareBookTopics();
        const reading = prepare();
        return () => {
          reading();
          topics();
          requests();
        };
      }}
    />
  );
}

export const ContinueReading: StoryObj<typeof meta> = {
  name: 'Return to a saved chapter from Books',
  parameters: { admitted: ['personal_library', 'reading_progress', 'collections'] },
  render: savedBooks(() => prepareReadingShelf(false, 'short')),
};
export const ReadingNow: StoryObj<typeof meta> = {
  ...ContinueReading,
  name: 'Reading now · a new chapter, a revised text and a withheld save',
  render: savedBooks(() => prepareSerialShelf('appended')),
};
export const ReadingEditions: StoryObj<typeof meta> = {
  ...ContinueReading,
  name: 'Reading now · one title in two editions',
  render: savedBooks(prepareEditionChapters),
};
export const OlderSaves: StoryObj<typeof meta> = {
  ...ContinueReading,
  name: 'Reading now · earlier saves and a break in the catalogue',
  render: savedBooks(() => prepareReadingShelf()),
};
export const ReadingInterrupted: StoryObj<typeof meta> = {
  ...ContinueReading,
  name: 'Reading now · interrupted update with a saved passage',
  render: savedBooks(() => prepareSerialShelf('interrupted')),
};
export const ReturnToDiscovery: StoryObj<typeof meta> = {
  ...ContinueReading,
  name: 'Keep the selected Books topics after reading a saved chapter',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    const chapter = { name: /The Meridian Register, Volume 01.*Chapter 2/ };
    const reset = { name: m.books_discovery_reset() };
    await userEvent.click(await canvas.findByRole('button', { name: m.books_discovery_shuffle() }));
    await canvas.findByRole('button', reset);
    await userEvent.click(await canvas.findByRole('link', chapter));
    await userEvent.click(await canvas.findByRole('link', { name: m.books_discovery_return() }));
    await expect(await canvas.findByRole('button', reset)).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('link', chapter)).toHaveFocus());
  },
};
export const Interests: StoryObj<typeof meta> = {
  name: 'Choose a book interest from Feeds',
  render: () => member('/feeds', 'start'),
};
export const InterestSuggestions: StoryObj<typeof meta> = {
  name: 'Review another concept with an unsaved interest',
  render: () => member('/feeds', 'start'),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: m.feeds_topic_add() }));
    const editor = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const search = () => editor.findByRole('combobox', { name: m.condition_concept_interest_search() });
    const input = await search();
    await userEvent.type(input, 'Mess');
    await editor.findByRole('option');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(editor.queryByRole('option')).toBeNull());
    await expect(input).toHaveValue('Mess');
    await userEvent.keyboard('{End}e');
    await editor.findByRole('option');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    const add = await editor.findByRole('button', { name: m.condition_concept_interest_tag() });
    await expect(editor.getByText('0 / 16')).toBeVisible();
    await userEvent.click(add);
    const next = await search();
    await expect(next).toHaveFocus();
    await userEvent.type(next, 'Door');
    await editor.findByRole('option');
    await expect(editor.getByText('1 / 16')).toBeVisible();
    await expect(editor.getByRole('button', { name: m.library_copy_save() })).toBeEnabled();
  },
};
export const NewReader: StoryObj<typeof meta> = {
  name: 'Choose interests after trying the public shelves',
  render: () => member('/books', 'start'),
};
export const Books: StoryObj<typeof meta> = {
  name: 'Explore across the catalogue',
  render: () => member('/books'),
};
export const Separate: StoryObj<typeof meta> = {
  name: 'A tag and a genre with no shared works',
  render: () => member('/books', 'separate'),
};
export const Home: StoryObj<typeof meta> = {
  name: 'Switch from For You into a topic',
  render: () => member(pagePaths.home, 'saved'),
};
export const Saved: StoryObj<typeof meta> = {
  name: 'Reopen a topic on Home',
  render: () => member('/feeds/' + id, 'saved'),
};
export const Withdrawn: StoryObj<typeof meta> = {
  name: 'A Zone removed the original list',
  render: () => member('/feeds/' + id, 'withdrawn'),
};

const waitForSample: NonNullable<StoryObj<typeof meta>['play']> = async ({ canvas }) => {
  await canvas.findByRole('button', { name: m.books_discovery_more({ label: m.feeds_topic_catalogue() }) });
};

export const WithoutFacets: StoryObj<typeof meta> = {
  name: 'Try a direction using titles and synopses only',
  play: waitForSample,
  render: () => member('/books', 'plain'),
};

export const RevertPreviewEdit: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: WithoutFacets.render!,
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByRole('textbox', { name: m.books_discovery_ask() });
    const pinned = { label: 'crossing' };
    const unpin = { name: m.books_discovery_unpin(pinned) };
    await userEvent.type(input, pinned.label + '{Enter}');
    await userEvent.click(await canvas.findByRole('button', { name: m.books_discovery_save_pin(pinned) }));
    await canvas.findByRole('button', unpin);

    // Only the second group of English matches contains War and Peace.
    const label = 'the';
    await userEvent.clear(input);
    await userEvent.type(input, label + '{Enter}');
    await userEvent.click(await canvas.findByRole('button', { name: m.books_discovery_more({ label }) }));
    const preview = within(canvas.getByRole('region', { name: label }));
    const last = await preview.findByRole('link', { name: 'War and Peace' });
    await userEvent.clear(input);
    await userEvent.type(input, 'tide');
    canvas.getByRole('button', { name: m.books_discovery_revert({ phrases: label }) }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue(label);
    await expect(last).toBeVisible();

    const reset = () => canvas.getByRole('button', { name: m.books_discovery_reset() });
    await userEvent.type(input, ' sea');
    reset().focus();
    await userEvent.keyboard('{Enter}');
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue('');
    await expect(canvas.queryByRole('region', { name: label })).toBeNull();
    await expect(canvas.getByRole('button', unpin)).toBeVisible();

    // Without an applied phrase both the old and new input sources are empty.
    await userEvent.click(
      await canvas.findByRole('button', { name: m.books_discovery_more({ label: m.feeds_topic_catalogue() }) }),
    );
    await userEvent.type(input, 'voyage');
    await userEvent.click(reset());
    await expect(input).toHaveValue('');
  },
};

let searchVisit: PageStoryContext | undefined;
export const PinLiteralSearch: StoryObj<typeof meta> = {
  name: 'Pin, unpin and return from a literal Book search by keyboard',
  render: () =>
    member('/books', 'plain', (visit) => {
      searchVisit = visit;
      return () => {
        if (searchVisit === visit) searchVisit = undefined;
      };
    }),
  play: async ({ canvas, userEvent }) => {
    const label = 'crossing';
    const input = await canvas.findByRole('textbox', { name: m.books_discovery_ask() });
    await userEvent.type(input, label + '{Enter}');
    const save = await canvas.findByRole('button', { name: m.books_discovery_save_pin({ label }) });
    save.focus();
    await userEvent.keyboard('{Enter}');
    const release = await canvas.findByRole('button', { name: m.books_discovery_unpin({ label }) });
    await waitFor(() => expect(release).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const pin = await canvas.findByRole('button', { name: m.books_discovery_pin({ label }) });
    await waitFor(() => expect(pin).toHaveFocus());
    await expect(canvas.getByRole('link', { name: m.feeds_topic_open() })).toBeVisible();
    const all = canvas.getByRole('link', { name: m.subject_view_all({ label }) });
    await expect(new URL(all.getAttribute('href')!, location.href).searchParams.get('q')).toBe(label);
    canvas.getByRole('link', { name: m.feeds_topic_open() }).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('button', { name: m.feeds_edit() });
    searchVisit!.router.history.back();
    const returned = await canvas.findByRole('link', { name: m.feeds_topic_open() });
    await waitFor(() => expect(returned).toHaveFocus());
  },
};
function guestBooks(
  mode: Parameters<typeof prepareBookTopics>[0],
  options?: Parameters<typeof prepareBookTopics>[1],
  onReady?: (context: PageStoryContext) => void,
) {
  return (
    <PageStory
      visitor="Signed Out"
      path="/books"
      {...(onReady && { onReady })}
      prepareFixture={() => {
        const requests = prepareStoryServerRequests();
        const topics = prepareBookTopics(mode, options);
        return () => {
          topics();
          requests();
        };
      }}
    />
  );
}
export const LateTopics: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  name: 'Keep the current book in place as topics arrive',
  render: () => guestBooks('catalogue'),
  play: async ({ canvasElement, mount }) => {
    const facets = Promise.withResolvers<void>();
    try {
      await mount(guestBooks('catalogue', { facets: facets.promise }));
      const sample = await within(canvasElement).findByRole('region', { name: m.feeds_topic_catalogue() });
      const discovery = within(sample.parentElement!);
      const titles = within(sample).getAllByRole('heading', { level: 3 });
      const link = within(titles[4]!).getByRole('link');
      await canvasElement.ownerDocument.fonts.ready;
      link.focus();
      const before = link.getBoundingClientRect();
      facets.resolve();
      await discovery.findByRole('button', { name: m.books_discovery_shuffle() });
      await waitFor(() => expect(discovery.getAllByRole('region').length).toBeGreaterThan(1));
      await waitFor(() => expect(discovery.queryByText(m.candidate_loading())).toBeNull());
      await expect(link).toHaveFocus();
      await expect(link.getBoundingClientRect().top).toBeCloseTo(before.top, 0);
      await expect(link.getBoundingClientRect().left).toBeCloseTo(before.left, 0);
    } finally {
      facets.resolve();
    }
  },
};
export const PartialCatalogue: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  name: 'Find a book while topics are preparing',
  render: () => guestBooks('partial'),
  play: async ({ canvasElement, mount, userEvent }) => {
    const books = Promise.withResolvers<void>();
    const page = within(canvasElement);
    try {
      await mount(guestBooks('partial', { books: books.promise }));
      await page.findByText(m.books_discovery_topics_preparing(), { exact: false });
      books.resolve();
      const sample = await page.findByRole('region', { name: m.feeds_topic_catalogue() });
      const retry = await page.findByRole('button', { name: m.search_facet_retry() });
      const title = within(within(sample).getAllByRole('heading', { level: 3 })[0]!).getByRole('link');
      const top = () => title.getBoundingClientRect().top + canvasElement.ownerDocument.defaultView!.scrollY;
      await canvasElement.ownerDocument.fonts.ready;
      const before = top();
      await expect(sample.getBoundingClientRect().bottom).toBeLessThanOrEqual(retry.getBoundingClientRect().top);
      await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
      retry.focus();
      await userEvent.keyboard('{Enter}');
      const shuffle = await page.findByRole('button', { name: m.books_discovery_shuffle() });
      await waitFor(() => expect(shuffle).toHaveFocus());
      await expect(title).toBeInTheDocument();
      await expect(top()).toBeCloseTo(before, 0);
    } finally {
      books.resolve();
    }
  },
};
export const SampleChoices: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  name: 'Open a topic from the displayed books while lists prepare',
  render: () => guestBooks('recover', { sample: true }),
  play: async ({ canvasElement, mount, userEvent }) => {
    const ready = Promise.withResolvers<PageStoryContext>();
    const genre = Promise.withResolvers<void>();
    const reads: string[] = [];
    try {
      await mount(guestBooks('recover', { sample: true, genre: genre.promise, reads }, ready.resolve));
      const { router } = await ready.promise;
      const page = within(canvasElement);
      const group = () => page.findByRole('group', { name: m.books_discovery_sample_topics() });
      const links = within(await group()).getAllByRole('link');
      await expect(links).toHaveLength(2);
      const [tag, other] = links;
      const property = (link: HTMLElement, name: string) =>
        new URL(link.getAttribute('href')!, canvasElement.baseURI).searchParams.get('f.schema:' + name);
      await expect(property(tag!, 'keywords')).toBe(crossingId);
      await expect(property(other!, 'genre')).toBe(crossingId);
      await expect(reads).toEqual(['facets']);
      tag!.focus();
      await userEvent.keyboard('{Enter}');
      await page.findByText(m.search_reader_results_not_ready());
      router.history.back();
      const returned = within(await group()).getAllByRole('link');
      await waitFor(() => expect(returned[0]).toHaveFocus());
      const retry = await page.findByRole('button', { name: m.search_facet_retry() });
      await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
      retry.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(reads).toContain('schema:genre'));
      returned[1]!.focus();
      genre.resolve();
      await page.findByText(m.books_discovery_tags_preparing(), { exact: false });
      const sample = await page.findByRole('region', { name: m.feeds_topic_catalogue() });
      const discovery = within(sample.parentElement!);
      await waitFor(() => expect(discovery.getAllByRole('region')).toHaveLength(2));
      await expect(returned[1]).toHaveFocus();
      await userEvent.tab();
      await waitFor(() => expect(returned[1]).not.toBeInTheDocument());
      await expect(returned[0]).toBeInTheDocument();
      const shelf = within(discovery.getAllByRole('region')[1]!);
      const open = within(shelf.getByRole('heading', { level: 2 })).getByRole('link');
      await expect(property(open, 'genre')).toBe(crossingId);
      await expect(open).toHaveFocus();
    } finally {
      genre.resolve();
    }
  },
};
export const RecoverOneList: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  name: 'Browse genres while tags are preparing',
  render: () => guestBooks('recover'),
  play: async ({ canvasElement, mount, userEvent }) => {
    const reads: string[] = [];
    await mount(guestBooks('recover', { reads }));
    const page = within(canvasElement);
    const sample = await page.findByRole('region', { name: m.feeds_topic_catalogue() });
    const discovery = within(sample.parentElement!);
    const retry = async () => {
      const button = await discovery.findByRole('button', { name: m.search_facet_retry() });
      await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
      button.focus();
      await userEvent.keyboard('{Enter}');
    };
    await discovery.findByText(m.books_discovery_topics_preparing(), { exact: false });
    await expect(reads).toEqual(['facets']);
    await retry();
    await discovery.findByText(m.books_discovery_tags_preparing(), { exact: false });
    await waitFor(() => expect(discovery.getAllByRole('region')).toHaveLength(2));
    const genre = discovery.getAllByRole('region')[1]!;
    const link = within(within(genre).getByRole('heading', { level: 2 })).getByRole('link');
    await waitFor(() => expect(link).toHaveFocus());
    const href = link.getAttribute('href')!;
    await expect(new URL(href, canvasElement.baseURI).searchParams.get('f.schema:genre')).toBe(crossingId);
    await expect(reads.slice(1).sort()).toEqual(['schema:genre', 'schema:keywords']);
    await retry();
    const shuffle = await discovery.findByRole('button', { name: m.books_discovery_shuffle() });
    await waitFor(() => expect(shuffle).toHaveFocus());
    await expect(reads.slice(3)).toEqual(['schema:keywords']);
    await expect(sample).toBeInTheDocument();
    await expect(link).toHaveAttribute('href', href);
  },
};
export const OneReadyTopic: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  name: 'Read a topic while the remaining books prepare',
  render: () => guestBooks('usable'),
  play: async ({ canvasElement, mount, userEvent }) => {
    const firstTopic = Promise.withResolvers<void>();
    const otherTopics = Promise.withResolvers<void>();
    try {
      await mount(guestBooks('usable', { firstTopic: firstTopic.promise, otherTopics: otherTopics.promise }));
      const page = within(canvasElement);
      await page.findByText(m.feeds_topic_catalogue());
      const shuffle = await page.findByRole('button', { name: m.books_discovery_shuffle() });
      shuffle.focus();
      await userEvent.keyboard('{Enter}');
      await page.findByRole('button', { name: m.feeds_topic_catalogue() });
      firstTopic.resolve();
      const discovery = within(shuffle.closest<HTMLElement>('[data-slot="book-interests"]')!);
      const shelf = await discovery.findByRole('region');
      const titles = within(shelf).getAllByRole('heading', { level: 3 });
      await expect(titles).toHaveLength(2);
      const link = within(titles[0]!).getByRole('link');
      const top = () => link.getBoundingClientRect().top + canvasElement.ownerDocument.defaultView!.scrollY;
      await canvasElement.ownerDocument.fonts.ready;
      const before = top();
      await expect(shuffle).toHaveFocus();
      await expect(link.getBoundingClientRect().bottom).toBeLessThan(shuffle.getBoundingClientRect().top);
      otherTopics.resolve();
      const retries = () => discovery.queryAllByRole('button', { name: m.search_facet_retry() });
      await waitFor(() => expect(retries()).toHaveLength(2));
      await expect(top()).toBeCloseTo(before, 0);
      const retry = retries()[0]!;
      await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
      retry.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(discovery.getAllByRole('region')).toHaveLength(2));
      const recovered = within(discovery.getAllByRole('region')[1]!);
      const heading = recovered.getByRole('heading', { level: 2 });
      await waitFor(() => expect(within(heading).getByRole('link')).toHaveFocus());
      await expect(link).toBeInTheDocument();
      await expect(top()).toBeCloseTo(before, 0);
    } finally {
      firstTopic.resolve();
      otherTopics.resolve();
    }
  },
};
export const PreparingShuffle: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  name: 'Try new topics while the sample is readable',
  render: () => guestBooks('shuffle'),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const sample = await canvas.findByRole('region', { name: m.feeds_topic_catalogue() });
    const discovery = within(sample.parentElement!);
    const title = within(within(sample).getAllByRole('heading', { level: 3 })[0]!).getByRole('link');
    const top = () => title.getBoundingClientRect().top + canvasElement.ownerDocument.defaultView!.scrollY;
    const retries = () => discovery.queryAllByRole('button', { name: m.search_facet_retry() });
    await waitFor(() => expect(retries()).toHaveLength(2));
    const original = retries();
    const shuffle = discovery.getByRole('button', { name: m.books_discovery_shuffle() });
    await canvasElement.ownerDocument.fonts.ready;
    const before = top();
    shuffle.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(retries().filter((button) => !original.includes(button))).toHaveLength(2));
    await expect(shuffle).toHaveFocus();
    await expect(title).toBeInTheDocument();
    await expect(top()).toBeCloseTo(before, 0);
    const [first, second] = retries();
    await waitFor(() => expect(second).not.toHaveAttribute('aria-disabled', 'true'), { timeout: 5000 });
    const description = canvasElement.ownerDocument.getElementById(
      second!.getAttribute('aria-describedby')!,
    )!.textContent;
    second!.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(discovery.getAllByRole('region')).toHaveLength(2));
    const recovered = discovery.getAllByRole('region')[1]!;
    await expect(description).toContain(recovered.getAttribute('aria-label'));
    const heading = within(recovered).getByRole('heading', { level: 2 });
    await waitFor(() => expect(within(heading).getByRole('link')).toHaveFocus());
    await expect(first).toBeInTheDocument();
    discovery.getByRole('button', { name: m.books_discovery_reset() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(shuffle).toHaveFocus());
    await expect(title).toBeInTheDocument();
    await expect(top()).toBeCloseTo(before, 0);
  },
};
export const GuestWithoutFacets: StoryObj<typeof meta> = {
  name: 'Browse public Books without tags or ratings',
  play: waitForSample,
  render: () => guestBooks('plain'),
};
export const ColdCatalogue: StoryObj<typeof meta> = {
  name: 'Wait for a cold catalogue and its topic list',
  render: () => guestBooks('cold'),
  play: async ({ canvas }) => {
    const retry = await canvas.findByRole('button', { name: m.search_facet_retry() });
    await expect(retry).toBeDisabled();
    await expect(canvas.getByText(m.feeds_topic_preparing(), { exact: false })).toBeVisible();
  },
};
export const LimitedSearch: StoryObj<typeof meta> = {
  name: 'Keep two shelves when the other search needs to wait',
  render: () => guestBooks('limited'),
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByRole('textbox', { name: m.books_discovery_ask() });
    await userEvent.type(input, 'tide, crossing{Enter}');
    const retry = await canvas.findByRole('button', { name: m.search_facet_retry() });
    await expect(retry).toBeDisabled();
    const other = await canvas.findByRole('link', { name: m.subject_view_all({ label: 'tide' }) });
    const restored = { name: m.subject_view_all({ label: 'crossing' }) };
    await waitFor(() => expect(retry).toBeEnabled(), { timeout: 6500 });
    await expect(canvas.queryByRole('link', restored)).toBeNull();
    retry.focus();
    await userEvent.keyboard('{Enter}');
    const returned = await canvas.findByRole('link', restored);
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(other).toBeVisible();
  },
};
