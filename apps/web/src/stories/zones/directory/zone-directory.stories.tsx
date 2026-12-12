import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  holdZoneDirectoryStoryRead,
  prepareLargeZoneDirectoryStory,
  prepareZoneDirectoryStory,
  sparseZoneDirectoryPath,
} from '../../../kernel/fake/zone-directory';
import { editions, largeDirectoryEditions, staticEditionSections } from '../../../kernel/fake/zone-static-editions';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';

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

export const LongName: Story = {
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: () => <PageStory visitor="Signed Out" path="/zones" prepareFixture={prepareLargeZoneDirectoryStory} />,
  play: async ({ canvasElement }) => {
    const edition = largeDirectoryEditions.find(
      (entry) => entry.name.en === 'Second Playthrough — An Archive of Branching Stories and Alternate Endings',
    );
    if (!edition) throw new Error('Missing the long Zone name in the directory fixture.');
    const name = edition.name.en;
    const article = await within(canvasElement).findByRole('article', { name });
    const card = within(article);
    const title = card.getByRole('heading', { name });
    const open = card.getByRole('link', { name: `${m.zone_directory_open()} ${name}` });
    const sections = card.getByRole('list', { name: m.zone_directory_sections() });
    await expect(title).toBeVisible();
    await expect(open).toBeVisible();
    await expect(sections).toBeVisible();
    expect(open).toHaveAttribute('href', `/en/zones/${edition.id}`);
    open.focus();
    await expect(open).toHaveFocus();
    expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
    expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth + 1);
    expect(title.scrollHeight).toBeLessThanOrEqual(title.clientHeight + 1);
    const heading = title.getBoundingClientRect();
    const action = open.getBoundingClientRect();
    expect(heading.bottom <= action.top || heading.right <= action.left).toBe(true);

    await userEvent.tab();
    await expect(card.getByRole('button', { name: m.report_more() })).toHaveFocus();
    await userEvent.tab();
    const guide = within(sections).getByRole('link', { name: edition.guide.en });
    await expect(guide).toHaveFocus();
    expect(guide).toHaveAttribute('href', `/en/zones/${edition.id}/guide`);
  },
};

export const LargeDirectory: Story = {
  name: 'Long names and multiple pages',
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
    await userEvent.click(canvas.getByRole('link', { name: m.zone_directory_next_page() }));
    await waitFor(async () => expect(await currentRows()).toHaveLength(1));
    expect(canvas.queryByRole('link', { name: m.zone_directory_next_page() })).toBeNull();
    await userEvent.click(canvas.getByRole('link', { name: m.zone_directory_first_page() }));
    await waitFor(async () => expect(await currentRows()).toEqual(first));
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

function returnDirectory() {
  return (
    <PageStory
      visitor="Signed Out"
      path="/zones"
      prepareFixture={prepareZoneDirectoryStory}
      onReady={captureReturnPage}
    />
  );
}

export const KeyboardReturn: Story = {
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: returnDirectory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = m.zone_directory_heading();
    const language = () => canvas.getByRole('combobox', { name: m.rw_zones_language() });
    const rows = async () =>
      within(await canvas.findByRole('list', { name: heading }))
        .getAllByRole('article')
        .map((row) => within(row).getByRole('heading').textContent);
    const title = editions.anime.name.en;
    const open = () => canvas.findByRole('link', { name: `${m.zone_directory_open()} ${title}` });

    await canvas.findByRole('list', { name: heading });
    await userEvent.click(language());
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: 'English' }));
    await waitFor(() => expect(language()).toHaveTextContent('English'));
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: m.zone_directory_next_page() }).getAttribute('href')).toContain(
        'primaryLanguage=en',
      ),
    );
    const next = canvas.getByRole('link', { name: m.zone_directory_next_page() });
    const windowHref = next.getAttribute('href');
    expect(windowHref).toContain('cursor=en-static-zone-sample-page-2');
    await userEvent.click(next);
    (await open()).focus();
    const original = await rows();
    expect(original).toHaveLength(4);
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: title, level: 1 });

    canvasElement.ownerDocument.defaultView!.history.back();
    const returned = await open();
    await waitFor(() => expect(returned).toHaveFocus());
    expect(returnPage?.router.state.location.publicHref).toBe(windowHref);
    expect(language()).toHaveTextContent('English');
    expect(await rows()).toEqual(original);
  },
};

export const EmptyLanguage: Story = {
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: returnDirectory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageReady({ canvasElement });
    await userEvent.click(await canvas.findByRole('combobox', { name: m.rw_zones_language() }));
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: 'Japanese' }));
    await expect(await canvas.findByText(m.zone_directory_empty_language())).toBeVisible();
    expect(canvas.queryByRole('article')).toBeNull();
    expect(returnPage?.router.state.location.publicHref).toBe('/en/zones?primaryLanguage=ja');
    const reset = canvas.getByRole('link', { name: m.rw_zones_all() });
    expect(reset).toHaveAttribute('href', '/en/zones');
    await userEvent.click(reset);
    await expect(await canvas.findByRole('article', { name: editions.book.name.en })).toBeVisible();
  },
};

export const SectionKeyboardReturn: Story = {
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: returnDirectory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const book = editions.book;
    const card = await canvas.findByRole('article', { name: book.name.en });
    const guide = within(card).getByRole('link', { name: book.guide.en });
    guide.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { name: book.guide.en, level: 1 })).toBeVisible();
    if (!returnPage) throw new Error('The directory router did not mount.');
    expect(returnPage.router.state.location.publicHref).toBe(`/en/zones/${book.id}/guide`);
    returnPage.router.history.back();
    const open = await canvas.findByRole('link', { name: `${m.zone_directory_open()} ${book.name.en}` });
    await waitFor(() => expect(open).toHaveFocus());
  },
};

export const HistoryReturnAfterWithdrawal: Story = {
  tags: ['!dev', 'interaction'],
  render: returnDirectory,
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
      await expect(canvas.queryByRole('progressbar', { name: m.route_loading_page() })).toBeNull();
      expect(canvas.queryByRole('list', { name: heading })).toBeNull();
      expect(canvas.queryByRole('link', { name: entryLink })).toBeNull();

      read.release();
      const currentList = await canvas.findByRole('list', { name: heading });
      expect(within(currentList).getAllByRole('article')).toHaveLength(3);
      expect(within(currentList).queryByRole('link', { name: entryLink })).toBeNull();
      await waitFor(() => expect(canvas.getByRole('heading', { name: heading, level: 1 })).toHaveFocus());
    } finally {
      read.dispose();
    }
  },
};

export const HistoryReturnRespectsFocus: Story = {
  tags: ['!dev', 'interaction'],
  render: returnDirectory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, getLocale()).text;
    const name = `${m.zone_directory_open()} ${title}`;
    await userEvent.click(await canvas.findByRole('link', { name }));
    await canvas.findByRole('heading', { name: title, level: 1 });

    const read = holdZoneDirectoryStoryRead();
    try {
      canvasElement.ownerDocument.defaultView!.history.back();
      await Promise.all([read.requested, canvas.findByRole('region', { name: m.route_loading_page(), busy: true })]);
      const skip = canvas.getByRole('link', { name: m.shell_skip_to_content() });
      skip.focus();
      await expect(skip).toHaveFocus();

      read.release();
      await canvas.findByRole('link', { name });
      await waitFor(() => expect(returnPage?.router.state.status).toBe('idle'));
      await expect(skip).toHaveFocus();
    } finally {
      read.dispose();
    }
  },
};
