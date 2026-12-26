import { chooseSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { lazy, Suspense } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { reviewArchiveBook } from '../../../kernel/fixtures/collection-showcase';
import { classicBook, classicSummary } from '../../../kernel/fixtures/classic-books';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PendingPage } from '../../../shell/pending';
import { createBooksPreview, type SampleBookWork } from '../../../zones/previews/books';
import { followZoneHome } from '../zone-navigation';
import { zonePreviewState, ZonePreview } from '../preview';
import { catalogueField, openPreviewCatalogue } from './preview-statistic';

const SampleBookOverview = lazy(() =>
  import('./book-overview').then(({ SampleBookOverview }) => ({ default: SampleBookOverview })),
);

// The editorial preview is a separate destination with its own Storybook providers.
const loadEditorialSettings = () => import('../owner-workspace/editorial-settings');
const EditorialZoneSettings = lazy(() =>
  loadEditorialSettings().then(({ EditorialZoneSettings }) => ({ default: EditorialZoneSettings })),
);

const overview = (work: SampleBookWork) => (
  <Suspense fallback={<PendingPage />}>
    <SampleBookOverview work={work} locale={getLocale()} />
  </Suspense>
);
const preview = createBooksPreview(overview);

const meta = {
  title: 'Zones/Discovery/Books',
  id: 'zones-books',
  component: ZonePreview,
  args: { kind: 'books' },
  render: (args) => <ZonePreview {...args} preview={preview} />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Explore four classics and a fictional collection of interlinked serials. Rankings, chapter excerpts and reader reviews use synthetic data.',
      },
    },
  },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {};
export const Guest: Story = { args: { visitor: 'Signed Out' } };

export const Index: Story = {
  name: 'Catalogue',
  ...zonePreviewState('works', 'All Books'),
};
export const Archive: Story = {
  name: 'Long catalogue',
  args: { path: 'works' },
  render: (args) => (
    <ZonePreview
      {...args}
      preview={createBooksPreview(
        overview,
        Array.from({ length: 180 }, (_, index) => reviewArchiveBook(index)),
      )}
    />
  ),
};
export const HomeReadingDiscovery: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const featured = within(await canvas.findByRole('region', { name: 'Featured' }));
    await userEvent.click(featured.getByRole('button', { name: 'Show Dream of the Red Chamber' }));
    const title = await featured.findByRole('heading', { name: 'Dream of the Red Chamber' });
    const slide = title.closest('a')!;
    const cover = slide.querySelector('[data-slot="cover"]')!;
    await expect(cover).toHaveAttribute('data-ratio', '5:7');
    await expect(cover.getBoundingClientRect().right).toBeLessThan(title.getBoundingClientRect().left);
    await expect(canvasElement.querySelector('[data-zone-masthead] [data-zone-header-mark] svg')).toBeVisible();

    await userEvent.click(featured.getByRole('button', { name: 'Next slide' }));
    await expect(await featured.findByRole('heading', { name: 'War and Peace' })).toBeVisible();

    const shelf = canvas.getByRole('region', { name: 'Trending' });
    const columns = Number(getComputedStyle(shelf).getPropertyValue('--discovery-grid-columns'));
    await expect(shelf.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(columns * 2);
    await expect(getComputedStyle(shelf).overflowY).toBe('visible');

    const topicLinks = within(await canvas.findByRole('navigation', { name: 'Browse by topic' }));
    const firstTopic = topicLinks.getByRole('link', { name: /^Family relationships/ });
    const start = firstTopic.getBoundingClientRect().left;
    await userEvent.click(topicLinks.getByRole('button', { name: 'Next topics' }));
    await waitFor(() => expect(firstTopic.getBoundingClientRect().left).toBeLessThan(start));
    const reading = canvas.getByRole('region', { name: 'A chapter at a time' });
    expect(reading.querySelector('[data-slot="cover"]')).toHaveAttribute('data-ratio', '5:7');
    expect(within(reading).getByRole('heading', { name: 'Ulysses', level: 3 })).toBeVisible();
    const selection = canvas.getByRole('region', { name: 'Families and their cities' });
    const covers = Array.from(selection.querySelectorAll('[data-slot="cover"]'));
    expect(covers).toHaveLength(6);
    for (const cover of covers) {
      await expect(cover).toHaveAttribute('data-ratio', '5:7');
      await expect(cover.getBoundingClientRect().height).toBeLessThanOrEqual(168);
    }
    const longTitle = within(selection).getByRole('link', { name: /^Letters from Beyond the Last Tide/ });
    const caption = longTitle.querySelector('span')!;
    await expect(getComputedStyle(caption).webkitLineClamp).toBe('2');
    await expect(caption.scrollHeight).toBeGreaterThan(caption.clientHeight);
    expect(within(selection).getByRole('heading', { name: 'Dream of the Red Chamber', level: 3 })).toBeVisible();
    expect(canvas.queryByRole('heading', { name: 'REZICS Desktop' })).not.toBeInTheDocument();

    await userEvent.click(topicLinks.getByRole('link', { name: /^City life/ }));
    await canvas.findByRole('heading', { name: 'City life', level: 1 });
    const results = within(canvas.getByRole('list', { name: 'Book results' }));
    expect(results.getAllByRole('listitem')).toHaveLength(12);
    expect(results.getByRole('heading', { name: 'Les Misérables', level: 2 })).toBeVisible();
    await userEvent.click(results.getByRole('link', { name: 'Les Misérables' }));
    await canvas.findByRole('heading', {
      name: classicSummary(classicBook('les-miserables').id, getLocale()).label.value,
      level: 1,
    });
    await userEvent.click(canvas.getByRole('link', { name: 'Back to City life' }));
    const returned = within(await canvas.findByRole('list', { name: 'Book results' }));
    await waitFor(() => expect(returned.getByRole('link', { name: 'Les Misérables' }).closest('li')).toHaveFocus());
    await userEvent.click(canvas.getByRole('link', { name: 'Back to home' }));
    const city = within(await canvas.findByRole('navigation', { name: 'Browse by topic' })).getByRole('link', {
      name: /^City life/,
    });
    await waitFor(() => expect(city).toHaveFocus());

    const guide = await canvas.findByRole('region', { name: 'Explore the classics' });
    await userEvent.click(within(guide).getByRole('link', { name: 'Explore the classics' }));
    await canvas.findByRole('heading', { name: 'Explore the classics', level: 1 });
    expect(canvas.getByRole('heading', { name: 'Dream of the Red Chamber', level: 2 })).toBeVisible();
    expect(canvas.getByText('Follow the Rostovs and Bolkonskys through the Napoleonic wars.')).toBeVisible();
  },
};
export const IndexBookReturn: Story = {
  name: 'Catalogue Book Return',
  tags: ['!dev', 'interaction'],
  args: { path: 'works', search: 'q=chamber' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = (name: string) =>
      waitFor(() => expect(canvas.getByRole('heading', { name, level: 1 })).toBeVisible());
    const follow = async (link: HTMLElement) => {
      link.focus();
      await userEvent.keyboard('{Enter}');
    };
    const title = 'Dream of the Red Chamber';
    const zonePath = `/${getLocale()}/zones/preview/books`;
    await heading('All Books');
    const results = within(canvas.getByRole('list', { name: 'Book results' }));
    expect(canvas.queryByRole('navigation', { name: 'Result pages' })).not.toBeInTheDocument();
    const book = results.getByRole('link', { name: title });
    expect(results.getByRole('listitem').querySelector('[data-slot="cover"]')).toHaveAttribute('data-ratio', '5:7');
    expect(book).toHaveAttribute('href', `${zonePath}/works/book/dream-of-the-red-chamber?q=chamber`);
    await follow(book);
    await heading(classicSummary(classicBook('dream-of-the-red-chamber').id, getLocale()).label.value);

    const back = canvas.getByRole('link', { name: 'Back to Books catalogue' });
    expect(back).toHaveAttribute('href', `${zonePath}/works?q=chamber#entry-work-dream-of-the-red-chamber`);
    await follow(back);
    await heading('All Books');
    await waitFor(() => expect(catalogueField(canvasElement)).toHaveValue('chamber'));
    const returnedBook = canvas.getByRole('link', { name: title });
    const entry = returnedBook.closest('li');
    expect(entry).toHaveAttribute('id', 'entry-work-dream-of-the-red-chamber');
    await waitFor(() => expect(entry).toHaveFocus());

    await followZoneHome(canvasElement, follow);
    await heading('Books');
  },
};
export const CataloguePageReturn: Story = {
  tags: ['!dev', 'interaction'],
  args: { visitor: 'Signed Out' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const total = await openPreviewCatalogue(canvasElement, preview, 'works', m.rw_home_books());
    const pageLinks = () => within(canvas.getAllByRole('navigation', { name: 'Result pages' })[0]!);
    const results = () => within(canvas.getByRole('list', { name: 'Book results' }));
    const titles = () =>
      results()
        .getAllByRole('link')
        .map((link) => link.textContent!);
    const workIds = () =>
      results()
        .getAllByRole('listitem')
        .map((row) => row.id);

    const first = titles();
    const ids = workIds();
    await expect(first).toHaveLength(12);
    await expect(first).toContain('The Atlas of Quiet Harbours');
    const sparse = results().getByRole('link', { name: 'A Map Still Unfolding' }).closest('li')!;
    await expect(sparse.querySelector('[data-slot="cover"]')).toHaveAttribute('data-state', 'placeholder');

    await userEvent.click(pageLinks().getByRole('link', { name: 'Next page' }));
    await waitFor(() =>
      expect(pageLinks().getByRole('link', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page'),
    );
    const second = titles();
    ids.push(...workIds());
    await expect(second).toHaveLength(12);

    await userEvent.click(pageLinks().getByRole('link', { name: 'Page 3' }));
    await waitFor(() =>
      expect(pageLinks().getByRole('link', { name: 'Page 3' })).toHaveAttribute('aria-current', 'page'),
    );
    await expect(pageLinks().queryByRole('link', { name: 'Next page' })).not.toBeInTheDocument();
    const last = titles();
    await expect(last).toHaveLength(total - first.length - second.length);
    await expect(new Set([...ids, ...workIds()]).size).toBe(total);
    const title = 'The Salt Road: Guests of the House';
    await expect(last.at(-1)).toBe(title);
    await userEvent.click(results().getByRole('link', { name: title }));
    await canvas.findByRole('heading', { name: title, level: 1 });
    await userEvent.click(canvas.getByRole('link', { name: 'Back to Books catalogue' }));
    await waitFor(() => {
      expect(titles()).toEqual(last);
      expect(results().getByRole('link', { name: title }).closest('li')).toHaveFocus();
    });
  },
};

export const HomeTabCarousel: Story = {
  name: 'Home discovery and serial fiction',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const discovery = within(await canvas.findByRole('tablist', { name: 'Discover' }));
    const completed = within(canvas.getByRole('tablist', { name: 'Completed books' }));
    const ferry = 'The Night Ferry of the Amber Coast';
    const discoveryLeaders = {
      Trending: 'The Atlas of Quiet Harbours',
      Popular: ferry,
      New: 'A Map Still Unfolding',
      Updated: ferry,
    };
    const completedLeaders = {
      'Recently Completed': 'The Broken Signal of the Amber Coast',
      'Top-Rated Completed': 'A Garden for the Rain',
      'Popular Completed': 'Night Trains to the Inland Sea',
    };
    for (const [tabs, leaders] of [
      [discovery, discoveryLeaders],
      [completed, completedLeaders],
    ] as const) {
      expect(tabs.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(Object.keys(leaders));
      for (const [label, leader] of Object.entries(leaders)) {
        await userEvent.click(tabs.getByRole('tab', { name: label }));
        const panel = within(await canvas.findByRole('tabpanel', { name: label }));
        const grid = panel.getByRole('region', { name: label });
        const books = within(grid).getAllByRole('listitem');
        const columns = Number(getComputedStyle(grid).getPropertyValue('--discovery-grid-columns'));
        expect(books).toHaveLength(columns * 2);
        expect(new Set(books.map((book) => Math.round(book.getBoundingClientRect().top))).size).toBe(2);
        expect(grid.scrollHeight).toBeLessThanOrEqual(grid.clientHeight + 1);
        expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth + 1);
        expect(panel.queryByRole('button', { name: 'Next books' })).not.toBeInTheDocument();
        expect(within(books[0]!).getByRole('link')).toHaveAccessibleName(leader);
        if (tabs === completed) expect(within(grid).queryByRole('link', { name: ferry })).not.toBeInTheDocument();
      }
    }
    expect(discovery.getByRole('tab', { name: 'Updated' })).toHaveAttribute('aria-selected', 'true');
    const updates = within(canvas.getByRole('region', { name: 'Updated' }));
    const bonus = updates.getByRole('link', { name: 'Night Trains to the Inland Sea' }).closest('li')!;
    expect(bonus).toHaveTextContent('Ch. 8 · Dec 9');
    await userEvent.click(updates.getByRole('link', { name: ferry }));
    await canvas.findByRole('heading', { name: ferry, level: 1 });
    await userEvent.click(canvas.getByRole('link', { name: 'Back to Books home' }));

    const activity = within(await canvas.findByRole('tablist', { name: 'Serial fiction' }));
    const serials = within(canvas.getByRole('tabpanel', { name: 'New Serials' }));
    const serialPath = serials.getByRole<HTMLAnchorElement>('link', { name: ferry }).pathname;
    expect(serials.getAllByRole('listitem')).toHaveLength(6);
    await userEvent.click(activity.getByRole('tab', { name: 'Latest Chapters' }));
    const chapters = within(await canvas.findByRole('tabpanel', { name: 'Latest Chapters' }));
    expect(chapters.getAllByRole('link', { name: ferry })).toHaveLength(2);
    await userEvent.click(chapters.getByRole('button', { name: 'Ch. 3 · The last crossing' }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    expect(dialog.getByRole('heading', { name: 'The last crossing' })).toBeVisible();
    expect(dialog.getByText(`${ferry} · Chapter 3`)).toBeVisible();
    expect(dialog.getByText(/^The ferryman left the chain slack/)).toBeVisible();
    expect(dialog.getByRole<HTMLAnchorElement>('link', { name: 'Book details' }).pathname).toBe(serialPath);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvasElement.ownerDocument.querySelector('[role="dialog"]')).not.toBeInTheDocument());
    expect(canvas.getByRole('region', { name: 'Reader reviews' })).toBeVisible();
  },
};
export const SerialUpdates: Story = {
  ...zonePreviewState('works/updates', 'Explore the contents', '', '120 chapters in the Cheng–Jia edition'),
};
export const ShortReads: Story = { ...zonePreviewState('works/short', 'A chapter at a time') };
export const ReadingGuide: Story = {
  ...zonePreviewState(
    'guides/read-classics',
    'Explore the classics',
    '',
    'Follow the Jia household through its family relationships.',
  ),
};

export const Settings: Story = {
  render: () => (
    <Suspense fallback={<PendingPage />}>
      <EditorialZoneSettings zone={preview} />
    </Suspense>
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Edit the sample’s existing home, navigation and curated pages. Save stores changes for this Storybook visit. Preview uses the same reader and fixture as the editorial home.',
      },
    },
  },
};

export const SettingsReadingJourney: Story = {
  ...Settings,
  loaders: [
    async () => {
      await loadEditorialSettings();
      return {};
    },
  ],
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Preview saved Zone' }));
    const home = await canvas.findByRole('heading', { level: 1, name: 'Books' });
    await expect(home).toBeInTheDocument();
    await expect(canvas.getByRole('region', { name: 'Explore the classics' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Back to settings' }));

    await userEvent.click(await canvas.findByRole('tab', { name: 'Pages' }));
    await chooseSelectValue(
      canvas.getByRole('combobox', { name: 'Page to configure or preview' }),
      'guides/read-classics',
    );
    const title = canvas.getByRole('textbox', { name: 'Page title' });
    await expect(title).toHaveValue('Explore the classics');
    await userEvent.clear(title);
    await userEvent.type(title, 'Reading the classics together');
    await expect(canvas.getByRole('button', { name: 'Preview saved Zone' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Save changes' }));
    await userEvent.click(canvas.getByRole('tab', { name: 'Home' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Preview saved Zone' }));

    const guide = await canvas.findByRole('region', { name: 'Reading the classics together' });
    await userEvent.click(within(guide).getByRole('link', { name: 'Reading the classics together' }));
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Reading the classics together' })).toBeVisible();
    await expect(canvas.getByText('Follow the Rostovs and Bolkonskys through the Napoleonic wars.')).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: 'Back to home' }));
    await expect(await canvas.findByRole('region', { name: 'Reading the classics together' })).toBeVisible();
  },
};
