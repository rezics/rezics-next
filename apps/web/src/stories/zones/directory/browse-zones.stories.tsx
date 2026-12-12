import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { directoryZoneFixtureIdentity, directoryZoneFixtureIds } from '../../../kernel/fake/directory-zone-identity';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { editions } from '../../../kernel/fake/zone-static-editions';
import { zonesPreview } from '../../../zones/previews/directories';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { prepareDirectoryZoneBindings } from './directory-bindings';
import { EditorialZoneSettings } from '../owner-workspace/editorial-settings';
import { discoveryHomePlay, ZonePreview } from '../preview';
import { installRoutedZoneFixture } from '../settings/routed-fixture';
import { enableFixtureWriting } from '../settings/routed-settings';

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
  title: 'Zones/Directory/Browse Zones',
  id: 'zones-zone-directory',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'The public Zone directory rendered as a configured Zone home with fixture entries.' },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={prepareDirectory} />,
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

export const PublicHome: Story = {
  name: 'Home',
  play: async (context) => {
    const { canvas, locale } = await directory(context);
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
  await expect(first).toHaveAttribute('href', `/${locale}${path}`);
  return { canvas, locale, anime, first };
}

export const Catalogue: Story = {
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

export const Home: Story = {
  name: 'Editorial Preview',
  tags: ['!dev'],
  render: () => <ZonePreview kind="zones" />,
  play: discoveryHomePlay('Zones', 'The reading room', 'Find your next Zone'),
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
          'Edit the configured directory identity and follow Open reader link to the same directory records as Home. Storybook supplies the owner and directory API responses for this visit.',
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
