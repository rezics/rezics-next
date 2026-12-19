import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { directoryZoneFixtureIdentity, directoryZoneFixtureIds } from '../../../kernel/fake/directory-zone-identity';
import {
  holdZoneDirectoryStoryRead,
  prepareLargeZoneDirectoryStory,
  prepareZoneDirectoryStory,
  sparseZoneDirectoryPath,
} from '../../../kernel/fake/zone-directory';
import { editions, largeDirectoryEditions, staticEditionSections } from '../../../kernel/fake/zone-static-editions';
import { zonesPreview } from '../../../zones/previews/directories';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { prepareDirectoryZoneBindings } from '../directory/directory-bindings';
import { EditorialZoneSettings } from '../owner-workspace/editorial-settings';
import { discoveryHomePlay, ZonePreview } from '../preview';
import { installRoutedZoneFixture } from '../settings/routed-fixture';
import { enableFixtureWriting } from '../settings/routed-settings';
import { openPreviewCatalogue } from './preview-statistic';

const path = `/zones/${directoryZoneFixtureIds.zones}`;
const nextCursor = 'static-zone-sample-page-2';
let current: PageStoryContext | undefined;
let withheldReadAnonymous = false;

function capture(context: PageStoryContext) {
  current = context;
  return () => {
    if (current === context) current = undefined;
  };
}

function prepareDirectory() {
  const releaseBindings = prepareDirectoryZoneBindings();
  const releaseListing = prepareZoneDirectoryStory();
  return () => {
    releaseListing();
    releaseBindings();
  };
}

function prepareWithheldDirectory() {
  const release = prepareDirectory();
  const previous = globalThis.fetch;
  withheldReadAnonymous = false;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.url !== `${storyKernelOrigin}/v1${path}` || request.method !== 'GET') return previous(input, init);
    withheldReadAnonymous = init?.credentials === 'omit' && !request.headers.has('authorization');
    return Response.json({ zone: { ...directoryZoneFixtureIdentity('zones'), visibility: 'unlisted' } });
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    release();
  };
}

const meta = {
  title: 'Zones/Discovery/Zones',
  id: 'zones-zone-directory',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Find a Zone by topic, open the full catalogue or browse public entries and their disclosed sections.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={path} prepareFixture={prepareDirectory} onReady={capture} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function directory({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const canvas = within(canvasElement);
  const zone = directoryZoneFixtureIdentity('zones');
  const locale = getLocale();
  const heading = pickZoneName(zone, locale).text;
  await expect(await canvas.findByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(canvasElement.querySelector('[data-zone-shell] [data-slot="zone-directory"]')).toBeVisible();
  return { canvas, locale };
}

export const Home: Story = {
  render: () => <ZonePreview kind="zones" />,
};

export const Guest: Story = {
  render: () => <ZonePreview kind="zones" visitor="Signed Out" />,
};

export const Catalogue: Story = {
  render: () => <ZonePreview kind="zones" path="directory" />,
};

export const EditorialBrowse: Story = {
  ...Home,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await discoveryHomePlay('Zones', 'The reading room', 'Find your next Zone')({ canvasElement });
    await openPreviewCatalogue(canvasElement, zonesPreview, 'directory', m.following_kind_zone());
  },
};

export const AllZones: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/zones?view=all" prepareFixture={prepareDirectory} onReady={capture} />
  ),
  play: async (context) => {
    const { canvas } = await directory(context);
    const main = within(canvas.getByRole('main'));
    await expect(await main.findByRole('link', { name: m.rw_shell_discover() })).toHaveAttribute(
      'href',
      `/${getLocale()}${path}`,
    );
    await expect(current?.router.state.location.publicHref).toBe(`/${getLocale()}${path}?view=all`);
    expect(context.canvasElement.querySelector('[data-slot="discovery-spotlight"]')).toBeNull();
  },
};

export const PublicHome: Story = {
  play: async (context) => {
    const { canvas, locale } = await directory(context);
    const main = within(canvas.getByRole('main'));
    await expect(main.getByText(m.zone_directory_intro())).toBeVisible();
    await expect(await main.findByRole('link', { name: m.rw_zones_all() })).toHaveAttribute(
      'href',
      `/${getLocale()}${path}?view=all`,
    );
    const book = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, locale).text;
    const tile = await canvas.findByRole('article', { name: book });
    await expect(tile).toBeVisible();
    await expect(tile).toHaveAttribute('data-discovery-card', 'tile');
    await expect(within(tile).getByRole('link', { name: `${m.zone_directory_open()} ${book}` })).toBeVisible();
    await expect(within(tile).getByRole('button', { name: m.report_more() })).toBeVisible();
  },
};

function continuedCatalogue() {
  return (
    <PageStory
      visitor="Signed Out"
      path={`/zones?cursor=${nextCursor}#directory`}
      prepareFixture={prepareDirectory}
      onReady={capture}
    />
  );
}

async function laterPage(context: { canvasElement: HTMLElement }) {
  const { canvas, locale } = await directory(context);
  const anime = pickZoneName({ labels: editions.anime.name, primaryLanguage: 'en' }, locale).text;
  await expect(await canvas.findByRole('article', { name: anime })).toBeVisible();
  await expect(current?.router.state.location.publicHref).toBe(
    `/${locale}${path}?directoryCursor=${nextCursor}#directory`,
  );
  const first = await canvas.findByRole('link', { name: m.zone_directory_first_page() });
  await expect(first).toHaveAttribute('href', `/${locale}${path}?view=all`);
  return { canvas, locale, anime, first };
}

export const ContinuedCatalogue: Story = {
  name: 'Catalogue · next page',
  render: continuedCatalogue,
  play: async (context) => {
    await laterPage(context);
  },
};

export const CatalogueJourney: Story = {
  tags: ['!dev', 'interaction'],
  render: continuedCatalogue,
  play: async (context) => {
    const { canvas, locale, anime, first } = await laterPage(context);
    await userEvent.click(first);
    const next = await canvas.findByRole('link', { name: m.zone_directory_next_page() });
    await expect(next).toHaveAttribute('href', `/${locale}${path}?directoryCursor=${nextCursor}`);
    await userEvent.click(next);
    await expect(await canvas.findByRole('article', { name: anime })).toBeVisible();
    await userEvent.click(await canvas.findByRole('link', { name: m.zone_directory_first_page() }));
    await expect(await canvas.findByRole('link', { name: m.zone_directory_next_page() })).toBeVisible();
    const main = within(canvas.getByRole('main'));
    await userEvent.click(main.getByRole('link', { name: m.rw_shell_discover() }));
    const featured = within(await main.findByRole('region', { name: m.rw_shell_discover() }));
    await userEvent.click(await featured.findByRole('button', { name: m.board_directory_next() }));
    await expect(await featured.findByText(m.bd_feature_position({ position: '2', total: '2' }))).toBeVisible();
    await userEvent.click(main.getByRole('link', { name: m.rw_zones_all() }));
    await waitFor(() => expect(current?.router.state.location.publicHref).toBe(`/${locale}${path}?view=all`));
    await expect(main.queryByRole('region', { name: m.rw_shell_discover() })).toBeNull();
  },
};

export const CatalogueKeyboardReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: continuedCatalogue,
  play: async (context) => {
    const { canvas, anime } = await laterPage(context);
    const href = current?.router.state.location.publicHref;
    const name = `${m.zone_directory_open()} ${anime}`;
    const open = () => canvas.findByRole('link', { name });
    (await open()).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: anime, level: 1 });

    context.canvasElement.ownerDocument.defaultView!.history.back();
    const returned = await open();
    await waitFor(() => expect(returned).toHaveFocus());
    expect(current?.router.state.location.publicHref).toBe(href);
  },
};

export const ExpiredLanguagePage: Story = {
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${path}?directoryCursor=en-expired&primaryLanguage=en`}
      prepareFixture={prepareDirectory}
      onReady={capture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.rw_zones_expired())).toBeVisible();
    expect(canvas.queryByRole('article')).toBeNull();
    expect(canvas.queryByRole('link', { name: m.zone_directory_next_page() })).toBeNull();
    const first = canvas.getByRole('link', { name: m.zone_directory_first_page() });
    const destination = `/${getLocale()}${path}?primaryLanguage=en`;
    expect(first).toHaveAttribute('href', destination);
    await userEvent.click(first);
    const book = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, getLocale()).text;
    await expect(await canvas.findByRole('article', { name: book })).toBeVisible();
    expect(current?.router.state.location.publicHref).toBe(destination);
  },
};

export const WithheldBinding: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path="/zones" prepareFixture={prepareWithheldDirectory} onReady={capture} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    const next = await canvas.findByRole('link', { name: m.zone_directory_next_page() });
    await expect(withheldReadAnonymous).toBe(true);
    await expect(next).toHaveAttribute('href', `/${locale}/zones?cursor=${nextCursor}`);
    await expect(current?.router.state.location.publicHref).toBe(`/${locale}/zones`);
  },
};

export const EditorialSettings: Story = {
  name: 'Editorial Settings',
  render: () => <EditorialZoneSettings zone={zonesPreview} />,
  parameters: {
    docs: {
      description: {
        story:
          'Edit the sample’s existing home, navigation and curated pages. Save stores changes for this Storybook visit. Preview uses the same reader and fixture as the editorial home.',
      },
    },
  },
};

function prepareDirectorySettings() {
  const releaseDirectory = prepareDirectory();
  const releaseSettings = installRoutedZoneFixture({ id: directoryZoneFixtureIds.zones });
  return () => {
    releaseSettings();
    releaseDirectory();
  };
}

export const Settings: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/my${path}/edit`}
      onReady={enableFixtureWriting}
      prepareFixture={prepareDirectorySettings}
      previewNewTabs
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'Edit the configured directory identity and follow Open reader link to the same public records as Public Home. Storybook supplies the owner and directory API responses for this visit.',
      },
    },
  },
};

export const SettingsDirectoryJourney: Story = {
  ...Settings,
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = await canvas.findByRole('textbox', { name: m.zone_name_primary() });
    await expect(name).toHaveValue('Zones');
    await userEvent.clear(name);
    await userEvent.type(name, 'Explore Zones');
    await userEvent.click(canvas.getByRole('button', { name: m.zone_editor_save() }));
    await expect(await canvas.findByText(m.zone_editor_saved())).toBeVisible();

    await userEvent.click(canvas.getByRole('link', { name: m.zone_editor_open() }));
    await expect(await canvas.findByRole('heading', { name: 'Explore Zones', level: 1 })).toBeVisible();
    const book = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, getLocale()).text;
    await expect(await canvas.findByRole('article', { name: book })).toBeVisible();
  },
};

export const LongName: Story = {
  parameters: { __id: 'pages-community-zones-directory--long-name' },
  tags: ['!dev', 'interaction'],
  globals: { locale: 'en' },
  render: () => (
    <PageStory visitor="Signed Out" path="/zones?view=all" prepareFixture={prepareLargeZoneDirectoryStory} />
  ),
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
  parameters: { __id: 'pages-community-zones-directory--large-directory' },
  name: 'Long names and multiple pages',
  render: () => (
    <PageStory visitor="Signed Out" path="/zones?view=all" prepareFixture={prepareLargeZoneDirectoryStory} />
  ),
};

export const LargeDirectoryPagination: Story = {
  parameters: { __id: 'pages-community-zones-directory--large-directory-pagination' },
  tags: ['!dev'],
  render: () => (
    <PageStory visitor="Signed Out" path="/zones?view=all" prepareFixture={prepareLargeZoneDirectoryStory} />
  ),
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
  parameters: { __id: 'pages-community-zones-directory--directory' },
  name: 'Direct catalogue',
  render: () => <PageStory visitor="Signed In" path="/zones?view=all" prepareFixture={prepareZoneDirectoryStory} />,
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
  parameters: { __id: 'pages-community-zones-directory--without-introduction-or-sections' },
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
  parameters: { __id: 'pages-community-zones-directory--continue-and-open' },
  render: () => <PageStory visitor="Signed Out" path="/zones?view=all" prepareFixture={prepareZoneDirectoryStory} />,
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
      path="/zones?view=all"
      prepareFixture={prepareZoneDirectoryStory}
      onReady={captureReturnPage}
    />
  );
}

export const KeyboardReturn: Story = {
  parameters: { __id: 'pages-community-zones-directory--keyboard-return' },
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
  parameters: { __id: 'pages-community-zones-directory--empty-language' },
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
    expect(reset).toHaveAttribute('href', '/en/zones?view=all');
    await userEvent.click(reset);
    await expect(await canvas.findByRole('article', { name: editions.book.name.en })).toBeVisible();
  },
};

export const SectionKeyboardReturn: Story = {
  parameters: { __id: 'pages-community-zones-directory--section-keyboard-return' },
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
  parameters: { __id: 'pages-community-zones-directory--history-return-after-withdrawal' },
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
        router.preloadRoute({ to: '/zones', search: { view: 'all' } }).then(() => 'settled'),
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
  parameters: { __id: 'pages-community-zones-directory--history-return-respects-focus' },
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
