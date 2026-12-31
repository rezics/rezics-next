import { visitedPageName } from '../../support/visited-page-name';
import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { directoryZoneFixtureIdentity, directoryZoneFixtureIds } from '../../../kernel/fake/directory-zone-identity';
import { littlePrinceRealm } from '../../../kernel/fake/little-prince-readers';
import {
  interfaceRealmHome,
  interfaceCursors,
  interfaceInventory,
  interfaceRealmAddress,
} from '../../../kernel/fake/realm-home-interface';
import { websiteSignInHref, websiteSignUpHref } from '../../../session/return-target';
import { realmsPreview } from '../../../zones/previews/directories';
import { EditorialZoneSettings } from '../owner-workspace/editorial-settings';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { prepareDirectoryZoneBindings } from '../directory/directory-bindings';
import { discoveryHomePlay, ZonePreview } from '../preview';
import { openPreviewCatalogue } from './preview-statistic';

const path = `/zones/${directoryZoneFixtureIds.realms}`;
const popularCursor = 'zone-realm-directory-next';
const { realm, presentation } = interfaceRealmHome(false);
const entries = [realm, littlePrinceRealm].map(({ realmId, address, title, summary }) => ({
  realmId,
  address,
  name: title,
  description: summary,
  visibility: 'public',
  joinPolicy: 'open',
  avatar: null,
}));
const quietLinkName = `${realm.title} r/${realm.address}`;
const activeLinkName = `${littlePrinceRealm.title} r/${littlePrinceRealm.address}`;
let current: PageStoryContext | undefined;

function capture(context: PageStoryContext) {
  current = context;
  return () => {
    if (current === context) current = undefined;
  };
}

function prepareDirectory() {
  const releaseBindings = prepareDirectoryZoneBindings();
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== storyKernelOrigin || url.pathname !== '/v1/realms/discovery') return previous(input, init);
    if (request.method !== 'GET' || request.headers.has('authorization') || url.searchParams.get('limit') !== '20')
      return Response.json({ code: 'invalid_request' }, { status: 400 });
    const sort = url.searchParams.get('sort');
    if (sort === 'popular') {
      const cursor = url.searchParams.get('cursor');
      if (cursor === null) return Response.json({ realms: [], next: popularCursor });
      if (cursor === popularCursor) return Response.json({ realms: entries, next: null });
      return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    }
    const realms = sort === 'trending' ? [] : entries;
    return Response.json({ realms, next: null });
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    releaseBindings();
  };
}

const meta = {
  title: 'Zones/Discovery/Realms',
  id: 'zones-realm-directory',
  parameters: {
    layout: 'fullscreen',
    reportPreview: true,
    docs: {
      description: {
        component:
          'Discover communities by interest, then compare public activity and open a Realm from the live catalogue layout.',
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
  const title = pickZoneName(directoryZoneFixtureIdentity('realms'), getLocale()).text;
  await expect(await canvas.findByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(canvasElement.querySelector('[data-zone-shell]')).toBeVisible();
  return { canvas, title };
}

export const Home: Story = {
  render: () => <ZonePreview kind="realms" />,
};

export const Guest: Story = {
  render: () => <ZonePreview kind="realms" visitor="Signed Out" />,
};

export const Catalogue: Story = {
  render: () => <ZonePreview kind="realms" path="directory" />,
};

export const EditorialBrowse: Story = {
  ...Home,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await discoveryHomePlay('Realms', 'Meet the makers', 'Find your people')({ canvasElement });
    await openPreviewCatalogue(canvasElement, realmsPreview, 'directory', m.following_kind_realm());
  },
};

export const AllRealms: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/realms/directory?view=all"
      prepareFixture={prepareDirectory}
      onReady={capture}
    />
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
    const { canvas } = await directory(context);
    const main = within(canvas.getByRole('main'));
    await expect(main.getByText(m.realm_directory_intro())).toBeVisible();
    await expect(await main.findByRole('link', { name: m.realm_directory_all() })).toHaveAttribute(
      'href',
      `/${getLocale()}${path}?view=all`,
    );
    for (const entry of entries) {
      const link = await canvas.findByRole('link', { name: `${entry.name} r/${entry.address}` });
      await expect(link).toHaveAttribute('href', `/${getLocale()}/realms/${entry.realmId}`);
      const row = link.closest('li')!;
      await expect(row).toHaveAttribute('data-discovery-card', 'row');
      await expect(within(row).getByRole('button', { name: `${m.report_more()}: ${entry.name}` })).toBeVisible();
    }
  },
};

function trendingDirectory() {
  return (
    <PageStory
      visitor="Signed Out"
      path="/realms/directory?sort=trending#directory"
      prepareFixture={prepareDirectory}
      onReady={capture}
    />
  );
}

async function trending(context: { canvasElement: HTMLElement }) {
  const { canvas, title } = await directory(context);
  const sort = within(canvas.getByRole('group', { name: title }));
  await expect(sort.getByRole('button', { name: m.realm_discovery_trending() })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(await canvas.findByText(m.realm_discovery_empty())).toBeVisible();
  await waitFor(() =>
    expect(current?.router.state.location.publicHref).toBe(`/${getLocale()}${path}?sort=trending#directory`),
  );
  return { canvas, sort };
}

export const TrendingEmpty: Story = {
  name: 'Trending · empty',
  render: trendingDirectory,
  play: async (context) => {
    await trending(context);
  },
};

export const SortAndEnter: Story = {
  tags: ['!dev', 'interaction'],
  render: trendingDirectory,
  play: async (context) => {
    const { canvas, sort } = await trending(context);
    await userEvent.click(sort.getByRole('button', { name: m.realm_directory_all() }));
    await expect(await canvas.findByRole('link', { name: activeLinkName })).toBeVisible();
    await waitFor(() => expect(current?.router.state.location.publicHref).toBe(`/${getLocale()}${path}?view=all`));
    const popular = { name: m.realm_discovery_popular() };
    await userEvent.click(canvas.getByRole('button', popular));
    await expect(await canvas.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('next') }));
    const link = await canvas.findByRole('link', { name: activeLinkName });
    const href = `/${getLocale()}/realms/${littlePrinceRealm.realmId}`;
    await expect(link).toHaveAttribute('href', href);
    if (!current) throw new Error('The configured Realm directory router did not mount.');
    const { router } = current;
    const origin = `/${getLocale()}${path}?sort=popular`;
    await expect(router.state.location.publicHref).toBe(origin);
    for (let step = 0; step < 48 && link.ownerDocument.activeElement !== link; step++) await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: littlePrinceRealm.title })).toBeVisible();
    await expect(router.state.location.publicHref).toBe(
      `/${getLocale()}/realms/by-address/${littlePrinceRealm.address}`,
    );

    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
    const restored = await canvas.findByRole('link', { name: activeLinkName });
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(restored).toHaveAttribute('href', href);
    await expect(canvas.getByRole('button', popular)).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('link', { name: quietLinkName })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
    const main = within(canvas.getByRole('main'));
    await userEvent.click(main.getByRole('link', { name: m.rw_shell_discover() }));
    await userEvent.click(await main.findByRole('link', { name: m.realm_directory_all() }));
    await waitFor(() => expect(router.state.location.publicHref).toBe(`/${getLocale()}${path}?view=all`));
    await expect(await main.findByRole('link', { name: quietLinkName })).toBeVisible();
  },
};

export const EditorialSettings: Story = {
  name: 'Editorial Settings',
  render: () => <EditorialZoneSettings zone={realmsPreview} />,
};

const directPath = '/realms/directory';
const cursor = 'realm-directory-story-next';
const directoryPageSize = 20;
const icon = {
  ...presentation.avatar.value!,
  credit: {
    rightsHolder: 'Reading Circle',
    via: { name: 'Icon archive', url: 'https://example.org/icon' },
    license: 'CC-BY-4.0',
    obligations: ['cc:Attribution'],
  },
};
const banner = {
  ...presentation.banner.value!,
  credit: {
    rightsHolder: 'Harbour Studio',
    via: { name: 'Banner archive', url: 'https://example.org/banner' },
    license: 'CC0-1.0',
    obligations: [],
  },
};
const quietRealm = {
  realmId: realm.realmId,
  address: realm.address,
  name: realm.title,
  description: realm.summary,
  visibility: 'public',
  joinPolicy: 'open',
  avatar: icon,
};
const activeRealm = {
  realmId: littlePrinceRealm.realmId,
  address: littlePrinceRealm.address,
  name: littlePrinceRealm.title,
  description: littlePrinceRealm.summary,
  visibility: 'public',
  joinPolicy: 'open',
  avatar: null,
};

/** Preview-only responses. The destination uses the existing Realm home fixture. */
function prepareDirectDirectory(
  respond: (query: URLSearchParams) => Response,
  readDestination?: (pathname: string, request: Request) => Response | undefined,
) {
  return () => {
    const previous = globalThis.fetch;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== storyKernelOrigin) return previous(input, init);
      if (url.pathname !== '/v1/realms/discovery')
        return readDestination?.(url.pathname, request) ?? previous(input, init);
      if (
        request.method !== 'GET' ||
        request.headers.has('authorization') ||
        url.searchParams.get('limit') !== String(directoryPageSize)
      )
        return Response.json({ code: 'invalid_request' }, { status: 400 });
      return respond(url.searchParams);
    }) as typeof fetch;
    globalThis.fetch = fetcher;
    return () => {
      if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    };
  };
}

const samples = [
  ['Reading across languages', 'Read short fiction in translation and compare the changes between editions.'],
  ['Harbour walking club', 'Walk the old harbour together and help map its public paths.'],
  ['大聲讀詩與討論翻譯的地方', '每月選一首詩，交換朗讀錄音與翻譯筆記。'],
  [
    'A community for writers revisiting the long coastal routes and the stories people tell along the way',
    'Bring a first draft or an annotated map of a journey that stayed with you.',
  ],
  ['Les lecteurs du soir', 'Un rendez-vous après le travail pour partager nos dernières lectures.'],
  ['東海岸沿線の街と暮らしを歩いて記録する読書会', '読んだ本の感想や旅の記録を持ち寄りましょう。'],
  ['Night trains', 'Share sleeper routes and station sketches from recent trips.'],
  ['Paper theatres', 'Build small sets for our monthly puppet shows.'],
  ['Second Playthrough', 'Compare alternate endings and the choices that unlocked them.'],
  ['Cartas desde el puerto', 'Historias de los barrios junto al mar.'],
  ['Field recordings', 'Trade tips on recording birdsong in busy cities.'],
  ['Sunday serials', 'Follow a new chapter together each weekend.'],
  ['After the credits', ''],
  ['City orchards', 'Find public fruit trees and arrange a harvest day.'],
  ['Le cercle du polar', 'Un roman policier et une enquête collective chaque mois.'],
  ['Museum sketchbooks', 'Meet in a different gallery every Saturday.'],
  ['Letterpress workshop', ''],
  ['Quiet games', 'Short games to play together on a lunch break.'],
  ['冬の星空', '街から見える星座を探しましょう。'],
  ['Evening editions', 'Compare local newspaper archives and identify people in old photos.'],
  ['Tidal atlas', 'Collect tide charts, ferry timetables and memories from island crossings.'],
] as const;
const directoryId = (index: number) => `01a1a801-0000-7000-8000-${String(index).padStart(12, '0')}`;
const longDirectory = samples.map(([name, description], index) => ({
  realmId: directoryId(index + 1),
  address: null,
  name,
  description,
  visibility: 'public',
  joinPolicy: 'open',
  avatar: null,
}));
const lastPage = 'realm-directory-archive/+page=2';
const prepareLarge = prepareDirectDirectory(
  (query) => {
    const cursor = query.get('cursor');
    if (cursor && cursor !== lastPage) return Response.json({ code: 'invalid_cursor' }, { status: 400 });
    const start = cursor ? directoryPageSize : 0;
    const rows = query.get('sort') === 'all' ? longDirectory : longDirectory.toReversed();
    return Response.json({ realms: rows.slice(start, start + directoryPageSize), next: cursor ? null : lastPage });
  },
  (pathname) => {
    const base = interfaceRealmHome(false);
    const [, id, home] = /^\/v1\/realms\/([^/]+)(\/home)?$/.exec(pathname) ?? [];
    const found = longDirectory.find(({ realmId }) => realmId === id);
    if (!found) return;
    const { realmId, name, description } = found;
    const realm = { ...base.realm, realmId, address: null, title: name, summary: description };
    return Response.json(
      home
        ? {
            ...base,
            realm,

            presentation: { ...base.presentation, realmId, name, description },
            boards: { items: [], next: null },
            publications: { items: [], next: null },
          }
        : { realm },
    );
  },
);

function browseResponse(query: URLSearchParams) {
  if (query.get('sort') === 'all' && !query.has('cursor'))
    return Response.json({ realms: [quietRealm, activeRealm], next: null });
  if (query.get('sort') === 'trending') return Response.json({ realms: [], next: null });
  if (query.get('sort') === 'popular') {
    if (!query.has('cursor')) return Response.json({ realms: [], next: cursor });
    if (query.get('cursor') === cursor) return Response.json({ realms: [activeRealm], next: null });
  }
  return Response.json({ code: 'invalid_cursor' }, { status: 400 });
}

const prepareBrowse = prepareDirectDirectory(browseResponse);

function prepareQuietRealm() {
  return prepareDirectDirectory(browseResponse, (pathname) => {
    if (pathname !== `/v1/realms/${quietRealm.realmId}/home`) return;
    const home = interfaceRealmHome(false);
    return Response.json({
      ...home,
      realm: {
        ...home.realm,
        realmId: quietRealm.realmId,
        title: quietRealm.name,
        summary: quietRealm.description,
      },
      presentation: {
        ...home.presentation,
        realmId: quietRealm.realmId,
        name: quietRealm.name,
        description: quietRealm.description,
        avatar: { state: 'available', value: icon },
        banner: { state: 'available', value: banner },
      },
      discussions: { state: 'current', complete: true, pinRevision: '0', threads: [] },
    });
  });
}

const prepareQuietRealmHome = prepareQuietRealm();
const browseRead = fn(browseResponse);
const prepareBrowseReturn = prepareDirectDirectory(browseRead);
let browsePage: PageStoryContext | undefined;

function captureBrowsePage(context: PageStoryContext) {
  browsePage = context;
  return () => {
    if (browsePage === context) browsePage = undefined;
  };
}

export const DirectHome: Story = {
  parameters: { __id: 'community-realms-realm-directory--home' },
  name: 'Direct home',
  render: () => <PageStory visitor="Signed In" path={directPath} prepareFixture={prepareBrowse} />,
};

export const GuestCreation: Story = {
  parameters: { __id: 'community-realms-realm-directory--guest-creation' },
  name: 'Create a Realm · sign in and return to setup',
  render: () => (
    <PageStory visitor="Signed Out" path={directPath} prepareFixture={prepareBrowse} prepareSessionOnEntry />
  ),
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const view = within(main);
    const trigger = await view.findByRole('button', { name: m.realm_setup_create_realm() });
    await expect(view.queryByRole('link', { name: m.realms_heading() })).toBeNull();
    await expect(await view.findByRole('link', { name: quietLinkName })).toBeVisible();
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = within(
      await within(main.ownerDocument.body).findByRole('dialog', { name: m.account_action_dialog_title() }),
    );
    const target = `/${getLocale()}/realms/new`;
    await expect(dialog.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      websiteSignInHref(target),
    );
    await expect(dialog.getByRole('link', { name: m.account_action_create_account() })).toHaveAttribute(
      'href',
      websiteSignUpHref(target),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};

export const SignedInDirectory: Story = {
  parameters: { __id: 'community-realms-realm-directory--signed-in-directory' },
  name: 'Choose a membership or create a Realm',
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={directPath} prepareFixture={prepareBrowse} />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const view = within(canvas.getByRole('main'));
    await expect(await view.findByRole('link', { name: quietLinkName })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realms_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms`,
    );
    const create = view.getByRole('link', { name: m.realm_setup_create_realm() });
    await expect(create).toHaveAttribute('href', `/${getLocale()}/realms/new`);
    await userEvent.click(create);
    await expect(await canvas.findByRole('textbox', { name: m.realm_setup_title() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.realm_setup_create_realm() })).toBeDisabled();
  },
};

// This visit pairs the first membership window with the same native Realm as its public directory row.
const prepareMemberDirectory = prepareDirectDirectory(browseResponse, (pathname, request) => {
  if (pathname !== '/v1/me/realms' || request.method !== 'GET' || new URL(request.url).searchParams.has('cursor'))
    return;
  return Response.json(interfaceInventory(interfaceCursors.member));
});

export const DirectoryMembership: Story = {
  parameters: { __id: 'community-realms-realm-directory--directory-membership' },
  name: 'Your Realms · first membership and return',
  globals: { locale: 'zh-Hant' },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={directPath}
      prepareFixture={prepareMemberDirectory}
      onReady={captureBrowsePage}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const directory = within(canvas.getByRole('main'));
    const label = m.realms_heading({}, { locale: 'zh-Hant' });
    await expect(await directory.findByRole('link', { name: quietLinkName })).toBeVisible();
    const memberships = directory.getByRole('link', { name: label });
    await expect(memberships).toHaveAttribute('href', '/zh-Hant/realms');
    await userEvent.click(memberships);
    await expect(await canvas.findByRole('heading', { level: 1, name: label })).toBeVisible();
    const view = within(canvas.getByRole('main'));
    const row = within(await view.findByRole('article', { name: quietRealm.name }));
    const open = row.getByRole('link', { name: quietRealm.name });
    await expect(open).toHaveAttribute('href', `/zh-Hant/realms/${quietRealm.realmId}`);
    await expect(view.queryByRole('link', { name: m.prq_previous() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.realms_first_page() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.realms_more() })).toBeNull();
    if (!browsePage) throw new Error('The Realm directory router did not mount.');
    const { router } = browsePage;
    await userEvent.click(open);
    await expect(await canvas.findByRole('heading', { level: 1, name: quietRealm.name })).toBeVisible();
    router.history.back();
    const restored = within(await canvas.findByRole('article', { name: quietRealm.name }));
    await waitFor(() => expect(restored.getByRole('link', { name: quietRealm.name })).toHaveFocus());
    await expect(router.state.location.publicHref).toBe('/zh-Hant/realms');
    await userEvent.click(within(canvas.getByRole('main')).getByRole('link', { name: m.realm_directory_heading() }));
    await expect(await canvas.findByRole('heading', { level: 1, name: m.realm_directory_heading() })).toBeVisible();
    await expect(await within(canvas.getByRole('main')).findByRole('link', { name: quietLinkName })).toBeVisible();
  },
};

async function enterQuietRealm(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const canvas = within(context.canvasElement);
  const directory = within(canvas.getByRole('main'));
  const link = await directory.findByRole('link', { name: quietLinkName });
  await expect(context.canvasElement).not.toHaveTextContent(icon.credit.rightsHolder);
  await userEvent.click(link);
  const feed = within(await canvas.findByRole('region', { name: m.realm_board_recent() }));
  await expect(feed.getByText(m.realm_board_recent_empty())).toBeVisible();
  return { canvas, feed };
}

export const QuietRealmAbout: Story = {
  parameters: { __id: 'community-realms-realm-directory--quiet-realm-about' },
  name: 'Quiet Realm · find the image sources',
  render: () => <PageStory visitor="Signed Out" path={directPath} prepareFixture={prepareQuietRealmHome} />,
  play: async (context) => {
    const { canvas } = await enterQuietRealm(context);
    await expect(context.canvasElement).not.toHaveTextContent(icon.credit.rightsHolder);
    await expect(context.canvasElement).not.toHaveTextContent(banner.credit.rightsHolder);
    const about = canvas.getByRole('link', { name: m.realm_view_about() });
    about.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('region', { name: m.realm_view_about() })).toBeVisible();
    for (const { credit } of [icon, banner]) {
      await expect(canvas.getByRole('link', { name: credit.via.name })).toHaveAttribute('href', credit.via.url);
      await expect(canvas.getByText(credit.rightsHolder)).toBeVisible();
    }
  },
};

export const QuietRealmCategories: Story = {
  parameters: { __id: 'community-realms-realm-directory--quiet-realm-categories' },
  name: 'Quiet Realm · browse categories',
  render: () => <PageStory visitor="Signed Out" path={directPath} prepareFixture={prepareQuietRealmHome} />,
  play: async (context) => {
    const { canvas, feed } = await enterQuietRealm(context);
    const link = feed.getByRole('link', { name: m.realm_view_categories() });
    await expect(link).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/by-address/${interfaceRealmAddress}?view=categories`,
    );
    for (let step = 0; step < 48 && link.ownerDocument.activeElement !== link; step++) await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const categories = within(await canvas.findByRole('navigation', { name: m.realm_view_categories() }));
    await expect(categories.getByRole('link', { name: m.rwcatbrowse_works() })).toBeVisible();
    await expect(categories.getByRole('link', { name: m.rwcatbrowse_concepts() })).toBeVisible();
    await userEvent.click(categories.getByRole('link', { name: m.character_person_characters() }));
    await expect(await canvas.findByRole('region', { name: m.character_person_characters() })).toBeVisible();
  },
};

export const LargeDirectory: Story = {
  parameters: { __id: 'community-realms-realm-directory--large-directory' },
  name: 'Full page with a final Realm',
  render: () => <PageStory visitor="Signed Out" path={`${directPath}?view=all`} prepareFixture={prepareLarge} />,
  play: async (context) => {
    await pageReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const results = within(await within(main).findByRole('region', { name: m.realm_directory_all() }));
    await expect(await results.findByRole('link', { name: longDirectory[3]!.name })).toBeVisible();
    await expect(results.getAllByRole('listitem')).toHaveLength(directoryPageSize);
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
    const touch = main.ownerDocument.defaultView!.matchMedia('(width < 48rem), (pointer: coarse)').matches;
    await expect(
      results.getByRole('button', { name: visitedPageName('next') }).getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(touch ? 44 : 36);
  },
};

export const FinishDirectory: Story = {
  parameters: { __id: 'community-realms-realm-directory--finish-directory' },
  tags: ['!dev', 'interaction'],
  render: LargeDirectory.render!,
  play: async (context) => {
    await pageReady(context);
    const main = within(await within(context.canvasElement).findByRole('main'));
    const more = await main.findByRole('button', { name: visitedPageName('next') });
    await userEvent.click(more);
    await expect(await main.findByRole('link', { name: longDirectory.at(-1)!.name })).toBeVisible();
    expect(main.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
  },
};

export const SparseDirectory: Story = {
  parameters: { __id: 'community-realms-realm-directory--sparse-directory' },
  name: 'Popular · sparse first page',
  render: () => <PageStory visitor="Signed Out" path={`${directPath}?sort=popular`} prepareFixture={prepareBrowse} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(await within(context.canvasElement).findByRole('main'));
    await expect(await view.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await expect(view.getByRole('button', { name: visitedPageName('next') })).toBeVisible();
  },
};

export const BrowseAndEnter: Story = {
  parameters: { __id: 'community-realms-realm-directory--browse-and-enter' },
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={`${directPath}?view=all`}
      prepareFixture={prepareBrowseReturn}
      onReady={captureBrowsePage}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const view = within(await canvas.findByRole('main'));
    await expect(await view.findByRole('heading', { level: 1, name: m.realm_directory_heading() })).toBeVisible();
    await expect(await view.findByRole('link', { name: quietLinkName })).toBeVisible();
    const sort = within(view.getByRole('group', { name: m.realm_directory_heading() }));
    await expect(sort.getByRole('button', { name: m.realm_directory_all() })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(sort.getByRole('button', { name: m.realm_discovery_trending() }));
    await expect(await view.findByText(m.realm_discovery_empty())).toBeVisible();
    await expect(view.getByText(m.realm_discovery_trending_window())).toBeVisible();
    const help = view.getByRole('button', { name: m.board_feed_order_help() });
    help.focus();
    await userEvent.keyboard('{Enter}');
    const ranking = await within(context.canvasElement.ownerDocument.body).findByText(m.realm_directory_ranked());
    await waitFor(() => expect(ranking).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await expect(view.queryByRole('button', { name: visitedPageName('next') })).toBeNull();

    await userEvent.click(canvas.getByRole('button', { name: m.realm_discovery_popular() }));
    await expect(await view.findByText(m.realm_discovery_page_empty())).toBeVisible();
    await userEvent.click(await view.findByRole('button', { name: visitedPageName('next') }));
    const rankedLink = await view.findByRole('link', { name: activeLinkName });
    await expect(rankedLink).toHaveAttribute('href', `/${getLocale()}/realms/${activeRealm.realmId}`);
    await expect(view.queryByRole('link', { name: quietLinkName })).toBeNull();
    await expect(view.queryByRole('button', { name: visitedPageName('next') })).toBeNull();

    if (!browsePage) throw new Error('The Realm directory router did not mount.');
    const { router } = browsePage;
    const origin = `/${getLocale()}${directPath}?sort=popular`;
    await expect(router.state.location.publicHref).toBe(origin);
    for (let step = 0; step < 48 && rankedLink.ownerDocument.activeElement !== rankedLink; step++)
      await userEvent.tab();
    await expect(rankedLink).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: littlePrinceRealm.title })).toBeVisible();
    await expect(router.state.location.publicHref).toBe(
      `/${getLocale()}/realms/by-address/${littlePrinceRealm.address}`,
    );

    const readsBeforeBack = browseRead.mock.calls.length;
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
    const restored = await canvas.findByRole('link', { name: activeLinkName });
    await waitFor(() => expect(restored).toHaveFocus());
    await expect(restored).toHaveAttribute('href', `/${getLocale()}/realms/${activeRealm.realmId}`);
    await expect(canvas.getByRole('button', { name: m.realm_discovery_popular() })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
    await expect(
      browseRead.mock.calls.slice(readsBeforeBack).map(([query]) => [query.get('sort'), query.get('cursor')]),
    ).toEqual([['popular', cursor]]);

    router.history.forward();
    await canvas.findByRole('heading', { level: 1, name: littlePrinceRealm.title });
    router.history.back();
    const revisited = await canvas.findByRole('link', { name: activeLinkName });
    await waitFor(() => expect(revisited).toHaveFocus());
    await expect(router.state.location.publicHref).toBe(origin);
  },
};

const prepareClosed = prepareDirectDirectory((query) =>
  query.has('cursor')
    ? Response.json({ code: 'platform_closed' }, { status: 403 })
    : Response.json({ realms: [quietRealm], next: cursor }),
);

export const Closed: Story = {
  parameters: { __id: 'community-realms-realm-directory--closed' },
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={directPath}
      prepareFixture={prepareDirectDirectory(() => Response.json({ code: 'platform_closed' }, { status: 403 }))}
    />
  ),
};

export const ContinuationCloses: Story = {
  parameters: { __id: 'community-realms-realm-directory--continuation-closes' },
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={directPath} prepareFixture={prepareClosed} />,
  play: async (context) => {
    await pageReady(context);
    const view = within(await within(context.canvasElement).findByRole('main'));
    await expect(await view.findByRole('link', { name: quietLinkName })).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: visitedPageName('next') }));
    await expect(await view.findByText(m.realm_discovery_closed())).toBeVisible();
    await expect(view.queryByRole('link', { name: quietLinkName })).toBeNull();
    await expect(view.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
  },
};
