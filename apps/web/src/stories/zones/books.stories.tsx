import type { Meta, StoryObj } from '@storybook/react-vite';
import { lazy, Suspense } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { getLocale } from '../../paraglide/runtime.js';
import { PendingPage } from '../../shell/pending';
import { createBooksPreview } from '../../zones/previews/books';
import { followZoneHome } from '../zone-navigation';
import { zonePreviewState, ZonePreview } from './preview';

const SampleBookOverview = lazy(() =>
  import('./book-overview').then(({ SampleBookOverview }) => ({ default: SampleBookOverview })),
);

// The editorial preview is a separate destination with its own Storybook providers.
const loadEditorialSettings = () => import('./editorial-settings');
const EditorialZoneSettings = lazy(() =>
  loadEditorialSettings().then(({ EditorialZoneSettings }) => ({ default: EditorialZoneSettings })),
);

const preview = createBooksPreview((work) => (
  <Suspense fallback={<PendingPage />}>
    <SampleBookOverview work={work} locale={getLocale()} />
  </Suspense>
));

const meta = {
  title: 'Zones/Books',
  id: 'zones-books',
  component: ZonePreview,
  args: { kind: 'books' },
  render: (args) => <ZonePreview {...args} preview={preview} />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Browse a populated Books Zone, page through its catalogue and open the shared Book overview for a selected work.',
      },
    },
  },
} satisfies Meta<typeof ZonePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Index: Story = {
  name: 'Catalogue',
  ...zonePreviewState('works', 'All Books'),
  parameters: { __id: 'pages-books-catalogue--anonymous-browse' },
};
export const Home: Story = {};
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
    await canvas.findByRole('heading', { name: 'Les Misérables', level: 1 });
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
    await heading(title);

    const back = canvas.getByRole('link', { name: 'Back to Books catalogue' });
    expect(back).toHaveAttribute('href', `${zonePath}/works?q=chamber#entry-work-dream-of-the-red-chamber`);
    await follow(back);
    await heading('All Books');
    expect(canvas.getByRole('searchbox', { name: 'Search' })).toHaveValue('chamber');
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
  args: { path: 'works' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('508 results');
    const pageLinks = () => within(canvas.getByRole('navigation', { name: 'Result pages' }));
    const results = () => within(canvas.getByRole('list', { name: 'Book results' }));
    const titles = () =>
      results()
        .getAllByRole('link')
        .map((link) => link.textContent!);

    const first = titles();
    await expect(first).toHaveLength(12);
    await expect(first).toContain('The Atlas of Quiet Harbours');
    await expect(first).toContain('A Map Still Unfolding');

    await userEvent.click(pageLinks().getByRole('button', { name: 'Next page' }));
    await waitFor(() =>
      expect(pageLinks().getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page'),
    );
    await expect(titles()).toHaveLength(12);
    await expect(titles().filter((title) => first.includes(title))).toHaveLength(0);

    await userEvent.click(pageLinks().getByRole('button', { name: 'Page 43' }));
    await waitFor(() =>
      expect(pageLinks().getByRole('button', { name: 'Page 43' })).toHaveAttribute('aria-current', 'page'),
    );
    await expect(pageLinks().queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
    const last = titles();
    await expect(last).toHaveLength(4);
    const title = last[0]!;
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
    const discoveryLabels = ['Trending', 'Popular', 'New', 'Updated'];
    const completedLabels = ['Recently Completed', 'Top-Rated Completed', 'Popular Completed'];
    expect(discovery.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(discoveryLabels);
    expect(completed.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(completedLabels);

    for (const [tabs, labels] of [
      [discovery, discoveryLabels],
      [completed, completedLabels],
    ] as const) {
      const firstBooks = new Set<string>();
      for (const label of labels) {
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
        firstBooks.add(within(books[0]!).getByRole('link').textContent!);
      }
      expect(firstBooks.size).toBeGreaterThan(1);
    }
    expect(discovery.getByRole('tab', { name: 'Updated' })).toHaveAttribute('aria-selected', 'true');
    const updates = within(canvas.getByRole('region', { name: 'Updated' }));
    const title = updates.getAllByRole('link')[0]!.textContent!;
    await userEvent.click(updates.getByRole('link', { name: title }));
    await canvas.findByRole('heading', { name: title, level: 1 });
    await userEvent.click(canvas.getByRole('link', { name: 'Back to Books home' }));

    const activity = within(await canvas.findByRole('tablist', { name: 'Serial fiction' }));
    await userEvent.click(activity.getByRole('tab', { name: 'Latest Chapters' }));
    const chapters = within(await canvas.findByRole('tabpanel', { name: 'Latest Chapters' }));
    await userEvent.click(chapters.getAllByRole('button', { name: /^Ch\./ })[0]!);
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    expect(dialog.getByRole('heading')).toBeVisible();
    expect(dialog.getByRole('link', { name: 'Book details' })).toBeVisible();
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
    await userEvent.selectOptions(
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
