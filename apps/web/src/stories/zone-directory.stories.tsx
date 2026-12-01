import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  holdZoneDirectoryStoryRead,
  prepareLargeZoneDirectoryStory,
  prepareZoneDirectoryStory,
  sparseZoneDirectoryPath,
} from '../kernel/fake/zone-directory';
import { editions, staticEditionSections } from '../kernel/fake/zone-static-editions';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from './page';

const meta = {
  title: 'Zones/Directory/Direct Route',
  id: 'pages-community-zones-directory',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The direct Zone directory when a configured site is absent, with fixture introductions and public sections.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/zones" prepareFixture={prepareZoneDirectoryStory} />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const LargeDirectory: Story = {
  name: 'Directory with 240 Zones',
  render: () => <PageStory visitor="Signed Out" path="/zones" prepareFixture={prepareLargeZoneDirectoryStory} />,
};

export const LargeDirectoryPagination: Story = {
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed Out" path="/zones" prepareFixture={prepareLargeZoneDirectoryStory} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const currentRows = async () =>
      within(await canvas.findByRole('list', { name: m.zone_directory_heading() }))
        .getAllByRole('article')
        .map((row) => within(row).getByRole('heading').textContent);
    const first = await currentRows();
    await expect(first).toHaveLength(12);
    await userEvent.click(canvas.getByRole('link', { name: m.zone_directory_next_page() }));
    await waitFor(async () => {
      const next = await currentRows();
      await expect(next).toHaveLength(12);
      await expect(next.some((label) => first.includes(label))).toBe(false);
    });
  },
};

export const Directory: Story = {
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const heading = m.zone_directory_heading();
    await expect(await canvas.findByRole('heading', { name: heading, level: 1 })).toBeVisible();
    const list = await canvas.findByRole('list', { name: heading });
    expect(within(list).getAllByRole('article')).toHaveLength(4);
    const locale = getLocale();
    const book = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, locale);
    const bookCard = within(list).getByRole('article', { name: book.text });
    const intro = pickZoneName({ labels: editions.book.deck, primaryLanguage: 'en' }, locale);
    expect(within(bookCard).getByText(intro.text)).toBeVisible();
    const guide = pickZoneName({ labels: editions.book.guide, primaryLanguage: 'en' }, locale);
    expect(within(bookCard).getByRole('link', { name: guide.text })).toHaveAttribute(
      'href',
      `/${locale}/zones/${editions.book.id}/guide`,
    );
    for (const edition of [editions.book, editions.game]) {
      const name = pickZoneName({ labels: edition.name, primaryLanguage: 'en' }, locale);
      const card = within(list).getByRole('article', { name: name.text });
      const sections = within(card).getByRole('list', { name: m.zone_directory_sections() });
      expect(within(sections).getAllByRole('link')).toHaveLength(2);
      for (const { route, title } of staticEditionSections(edition)) {
        const label = pickZoneName({ labels: title, primaryLanguage: 'en' }, locale);
        expect(within(sections).getByRole('link', { name: label.text })).toHaveAttribute(
          'href',
          `/${locale}/zones/${edition.id}/${route}`,
        );
      }
    }
  },
};

export const WithoutIntroductionOrSections: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path={sparseZoneDirectoryPath} prepareFixture={prepareZoneDirectoryStory} />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const locale = getLocale();
    const visualNovel = pickZoneName({ labels: editions.visualNovel.name, primaryLanguage: 'en' }, locale);
    const noIntro = await canvas.findByRole('article', { name: visualNovel.text });
    expect(noIntro.querySelector('[data-slot="card-description"]')).toBeNull();
    expect(within(noIntro).queryByRole('list', { name: m.zone_directory_sections() })).toBeNull();
    expect(within(noIntro).getByRole('link', { name: `${m.zone_directory_open()} ${visualNovel.text}` })).toBeVisible();
  },
};

export const ContinueAndOpen: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const next = await canvas.findByRole('link', { name: m.zone_directory_next_page() });
    await userEvent.click(next);
    const anime = pickZoneName({ labels: editions.anime.name, primaryLanguage: 'en' }, getLocale());
    await expect(await canvas.findByRole('article', { name: anime.text })).toBeVisible();
    const first = await canvas.findByRole('link', { name: m.zone_directory_first_page() });
    await userEvent.click(first);
    await expect(await canvas.findByRole('link', { name: m.zone_directory_next_page() })).toBeVisible();
    const book = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, getLocale());
    const card = await canvas.findByRole('article', { name: book.text });
    const link = within(card).getByRole('link', { name: `${m.zone_directory_open()} ${book.text}` });
    expect(within(card).getByRole('heading', { name: book.text })).toHaveAttribute('lang', book.lang);
    await userEvent.click(link);
    await expect(await canvas.findByRole('heading', { name: book.text, level: 1 })).toBeVisible();
  },
};

let returnPage: PageStoryContext | undefined;

function captureReturnPage(context: PageStoryContext) {
  returnPage = context;
  return () => {
    if (returnPage === context) returnPage = undefined;
  };
}

export const HistoryReturnAfterWithdrawal: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      path="/zones"
      prepareFixture={prepareZoneDirectoryStory}
      onReady={captureReturnPage}
    />
  ),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const heading = m.zone_directory_heading();
    const locale = getLocale();
    const withdrawn = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, locale).text;

    const initialList = await canvas.findByRole('list', { name: heading });
    const entryLink = `${m.zone_directory_open()} ${withdrawn}`;
    await userEvent.click(within(initialList).getByRole('link', { name: entryLink }));
    await expect(await canvas.findByRole('heading', { name: withdrawn, level: 1 })).toBeVisible();
    if (!returnPage) throw new Error('The routed Zone directory story did not mount its router.');
    const { router } = returnPage;

    const read = holdZoneDirectoryStoryRead(editions.book.id);
    try {
      const preload = await Promise.race([
        router.preloadRoute({ to: '/zones', search: {} }).then(() => 'settled'),
        read.requested.then(() => 'requested'),
      ]);
      expect(preload).toBe('settled');
      router.history.back();
      // Waiting for the pending branch makes this assertion fail if the router commits a cached success.
      const [, pending] = await Promise.all([
        read.requested,
        canvas.findByRole('region', { name: m.route_loading_page(), busy: true }),
      ]);
      await expect(pending).toBeVisible();
      expect(canvas.queryByRole('list', { name: heading })).toBeNull();
      expect(canvas.queryByRole('link', { name: entryLink })).toBeNull();

      read.release();
      const currentList = await canvas.findByRole('list', { name: heading });
      expect(within(currentList).getAllByRole('article')).toHaveLength(3);
      expect(within(currentList).queryByRole('link', { name: entryLink })).toBeNull();
    } finally {
      read.dispose();
    }
  },
};
