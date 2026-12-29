import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { env } from 'cloudflare:workers';
import { pickZoneName } from '@rezics/composition';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { directoryZoneFixtureIdentity, directoryZoneFixtureIds } from '../../../kernel/fake/directory-zone-identity';
import { interfaceRealmHome } from '../../../kernel/fake/realm-home-interface';
import {
  prepareRoutedReadingFixture,
  readingFixture,
  readingPageFixture,
} from '../../../kernel/fake/settings-preferences-reading';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { linkKey } from '../../../shell/sidebar-model';
import type { ZonePageResponse, ZonePublic } from '../../../zones/appearance';
import { zoneImageSrc } from '../../../zones/zone-identity';
import { BOOK_CANDIDATE_ZONE_IDS, readBookCandidatePage } from '../../../kernel/fake/zone-candidates/book';
import { PageStory } from '../../page';
import { assetZoneId } from '../../../kernel/fixtures/asset-examples';
import { prepareDirectoryZoneBindings } from '../directory/directory-bindings';

const gamesIntroduction =
  'On Friday we play a game twice, once with a map and once with only the landmarks we remember. This week we start at the old harbour.';
const catalogue: ZonePublic = {
  id: '0193ca00-0000-7000-8000-000000000010',
  revision: '2',
  labels: { en: 'Games and Worlds', 'zh-Hant': '遊戲與世界' },
  primaryLanguage: 'en',
  visibility: 'public',
  appearance: {},
  navigation: [{ route: '' }],
  avatar: { id: '0193c100-0005-7000-8000-000000000009', format: 'webp', width: 320, height: 320 },
};
const zones = directoryZoneFixtureIdentity('zones');
const realms = directoryZoneFixtureIdentity('realms');
const featured = [zones, catalogue, realms];
const { realm } = interfaceRealmHome(false);
const sidebarAccount = '0193ca00-0000-7000-8000-000000000011';
const channels = [
  {
    targetId: '0193ca00-0000-7000-8000-000000000012',
    target: { id: '0193ca00-0000-7000-8000-000000000013', kind: 'actor', displayName: 'Mina Chen' },
  },
  {
    targetId: '0193ca00-0000-7000-8000-000000000014',
    target: { id: '0193ca00-0000-7000-8000-000000000015', kind: 'organization', displayName: 'Night Train Press' },
  },
];

function prepareSidebarFixture() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseDirectoryBindings = prepareDirectoryZoneBindings();
  const releaseZoneListing = prepareZoneDirectoryStory();
  const worker = env as { GUEST_SIDEBAR_ZONE_IDS?: string };
  const previousIds = worker.GUEST_SIDEBAR_ZONE_IDS;
  worker.GUEST_SIDEBAR_ZONE_IDS = featured.map(({ id }) => id).join(',');
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin === storyKernelOrigin) {
      const request = new Request(input, init);
      if (request.method === 'GET' && url.pathname === `/v1/zones/${catalogue.id}`) {
        if (request.headers.has('authorization')) return Response.json({}, { status: 403 });
        return Response.json({ zone: catalogue });
      }
      if (request.method === 'POST' && url.pathname === `/v1/zones/${catalogue.id}:readPage`) {
        const input = (await request.json()) as { target?: { route?: string } };
        if (input.target?.route !== '') return Response.json({ code: 'not_found' }, { status: 404 });
        const page: ZonePageResponse = {
          zone: catalogue,
          profile: 'catalogue-sidebar-fixture',
          template: { scope: 'route', key: '' },
          document: {
            root: { props: {} },
            content: [{ type: 'Text', props: { id: 'intro', text: { en: gamesIntroduction } } }],
          },
          reads: {},
        };
        return Response.json(page);
      }
      if (request.method === 'GET' && url.pathname === `/v1/follows/${catalogue.id}`) {
        return Response.json({ code: 'not_found' }, { status: 404 });
      }
      if (request.method === 'GET' && url.pathname === '/v1/follows') {
        if (!request.headers.has('authorization')) return Response.json({}, { status: 401 });
        if (url.searchParams.get('targetType') === 'subject') {
          const kind = url.searchParams.get('accountKind');
          return Response.json({
            next: null,
            follows: channels
              .filter(({ target }) => target.kind === kind)
              .map((channel) => ({
                ...channel,
                targetType: 'subject',
                state: 'following',
                reason: 'explicit',
              })),
          });
        }
        return Response.json({
          next: null,
          follows:
            url.searchParams.get('targetType') === 'zone'
              ? [
                  {
                    targetId: realms.id,
                    targetType: 'zone',
                    state: 'following',
                    reason: 'explicit',
                    target: { id: realms.id, type: 'zone', label: pickZoneName(realms, getLocale()).text },
                    destination: { kind: 'zone', zoneId: realms.id },
                  },
                ]
              : [],
        });
      }
      if (request.method === 'GET' && url.pathname === '/v1/realms/discovery') {
        if (request.headers.has('authorization')) return Response.json({ code: 'invalid_request' }, { status: 400 });
        return Response.json({
          realms: [
            {
              realmId: realm.realmId,
              address: realm.address,
              name: realm.title,
              description: realm.summary,
              visibility: 'public',
              joinPolicy: 'open',
              avatar: null,
            },
          ],
          next: null,
        });
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (previousIds === undefined) delete worker.GUEST_SIDEBAR_ZONE_IDS;
    else worker.GUEST_SIDEBAR_ZONE_IDS = previousIds;
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    releaseRequests();
    releaseZoneListing();
    releaseDirectoryBindings();
  };
}

const meta = {
  title: 'Zones/Navigation/Sidebar',
  id: 'zones-sidebar',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function openSidebar(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await within(await canvas.findByRole('main')).findByRole('heading', {
    level: 1,
    name: pickZoneName(zones, getLocale()).text,
  });
  const view = canvasElement.ownerDocument.defaultView;
  if (view?.matchMedia('(max-width: 767px)').matches) {
    await userEvent.click(await canvas.findByRole('button', { name: m.shell_open_navigation() }));
  } else {
    const expand = canvas.queryByRole('button', { name: m.shell_expand_navigation() });
    if (expand) await userEvent.click(expand);
  }
  return within(canvasElement.ownerDocument.body).findByRole('navigation', {
    name: m.shell_navigation(),
  });
}

const zonePath = `/zones/${directoryZoneFixtureIds.zones}`;

let checkpointReads = 0;

function prepareSiteEntries(reading: boolean) {
  checkpointReads = 0;
  const release = prepareSidebarFixture();
  const worker = env as { BOOKS_ZONE_ID?: string; GUEST_SIDEBAR_ZONE_IDS?: string };
  const prior = worker.BOOKS_ZONE_ID;
  const readingId = BOOK_CANDIDATE_ZONE_IDS.admitted;
  worker.BOOKS_ZONE_ID = reading ? readingId : catalogue.id;
  worker.GUEST_SIDEBAR_ZONE_IDS = [catalogue.id, readingId].join(',');
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.pathname === '/v1/libraryHostedReading/checkpoints') checkpointReads++;
    if (method === 'GET' && url.href === `${storyKernelOrigin}/v1/zones/${readingId}`) {
      const home = readBookCandidatePage(readingId, { route: '' });
      if (home.kind === 'page') return Response.json({ zone: home.response.zone });
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    if (prior === undefined) delete worker.BOOKS_ZONE_ID;
    else worker.BOOKS_ZONE_ID = prior;
    release();
  };
}

function prepareAssets(id?: string) {
  const releaseRequests = prepareStoryServerRequests();
  const releaseDirectory = prepareZoneDirectoryStory();
  const worker = env as { ASSETS_ZONE_ID?: string };
  const previous = worker.ASSETS_ZONE_ID;
  if (id === undefined) delete worker.ASSETS_ZONE_ID;
  else worker.ASSETS_ZONE_ID = id;
  return () => {
    if (previous === undefined) delete worker.ASSETS_ZONE_ID;
    else worker.ASSETS_ZONE_ID = previous;
    releaseDirectory();
    releaseRequests();
  };
}

export const Assets: Story = {
  name: 'Open the configured Assets Zone',
  render: () => <PageStory visitor="Signed Out" path="/assets" prepareFixture={() => prepareAssets(assetZoneId)} />,
};

export const AssetSearch: Story = {
  name: 'Find creative assets without a configured site',
  render: () => <PageStory visitor="Signed Out" path="/assets" prepareFixture={() => prepareAssets()} />,
};

export const UnavailableAssets: Story = {
  name: 'Unavailable Assets shortcut',
  render: () => <PageStory visitor="Signed Out" path="/assets" prepareFixture={() => prepareAssets('')} />,
};

export const AuthoredHome: Story = {
  render: () => <PageStory visitor="Signed In" path="/books" prepareFixture={() => prepareSiteEntries(false)} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await expect(await main.findByText(gamesIntroduction)).toBeVisible();
    await expect(main.queryByRole('link', { name: m.feeds_updates() })).toBeNull();
    expect(checkpointReads).toBe(0);
  },
};

export const ReadingHome: Story = {
  render: () => <PageStory visitor="Signed Out" path="/books" prepareFixture={() => prepareSiteEntries(true)} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const updates = await main.findByRole('link', { name: m.feeds_updates() });
    await expect(updates).toHaveAttribute('href', `/${getLocale()}/feeds/books`);
    await expect(main.queryByRole('link', { name: m.books_discovery_catalogue() })).toBeNull();
  },
};

export const GuestSelection: Story = {
  name: 'Guest Zone selection',
  render: () => <PageStory visitor="Signed Out" path={zonePath} prepareFixture={prepareSidebarFixture} />,
  play: async ({ canvasElement }) => {
    const locale = getLocale();
    const sidebar = await openSidebar(canvasElement);
    await waitFor(() => {
      const links = sidebar.querySelectorAll<HTMLAnchorElement>('[data-shell-navigation-group="zones"] a');
      expect([...links].map((link) => link.getAttribute('href'))).toEqual([
        `/${locale}/zones/${zones.id}`,
        `/${locale}/zones/${realms.id}`,
        `/${locale}/books`,
        `/${locale}/zones/${catalogue.id}`,
      ]);
    });
    for (const zone of featured) {
      const label = pickZoneName(zone, locale);
      const link = within(sidebar).getByRole('link', { name: label.text });
      await expect(link.querySelector('[data-slot="avatar"]')).toBeInTheDocument();
      await expect(link.querySelector('[lang]')).toHaveAttribute('lang', label.lang);
      if (zone.avatar) {
        const avatar = zoneImageSrc(zone.avatar);
        await waitFor(() => expect(link.querySelector('img')).toHaveAttribute('src', avatar));
      }
    }
    expect(sidebar.querySelector('[data-shell-navigation-group="realms"]')).toBeNull();
    expect(sidebar.querySelector('a[href*="/library/following"]')).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: m.rw_zones_all() })).toBeNull();
  },
};

export const FollowedDirectory: Story = {
  name: 'Followed directory Zone and Channels',
  render: () => (
    <PageStory visitor="Signed In" accountId={sidebarAccount} path={zonePath} prepareFixture={prepareSidebarFixture} />
  ),
  play: async ({ canvasElement }) => {
    const locale = getLocale();
    const sidebar = await openSidebar(canvasElement);
    const rail = within(sidebar);
    const match = await within(
      await waitFor(() => {
        const group = sidebar.querySelector<HTMLElement>('[data-shell-navigation-group="zones"]');
        if (!group) throw new Error('Waiting for Zone sources');
        return group;
      }),
    ).findByRole('link', { name: pickZoneName(realms, locale).text });
    await expect(match).toHaveAttribute('href', `/${locale}/zones/${realms.id}`);
    const links = sidebar.querySelectorAll('[data-shell-navigation-group="zones"] a');
    await expect(links[0]).toBe(match);
    await expect(links[1]).toHaveAttribute('href', `/${locale}/library/following?kind=zone`);
    await expect(rail.queryByRole('link', { name: m.rw_home_books() })).toBeNull();
    await expect(rail.getByRole('link', { name: m.realm_directory_all() })).toHaveAttribute(
      'href',
      `/${locale}/library/following?kind=realm`,
    );
    await expect(rail.getByRole('link', { name: m.feeds_channels() })).toHaveAttribute(
      'href',
      `/${locale}/feeds/channels`,
    );
    const toggle = rail.getByRole('button', { name: m.feeds_channels() });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    for (const { target, targetId } of channels) {
      const link = await rail.findByRole('link', { name: target.displayName });
      expect(link.getAttribute('href')).toContain(`/${locale}/subjects/${targetId}/`);
    }
    await userEvent.click(toggle);
    for (const { target } of channels) expect(rail.queryByRole('link', { name: target.displayName })).toBeNull();
  },
};

const shortcuts = [linkKey('Evening reading', '/books')!, linkKey('Weekend projects', '/zones')!];

function preparePersonalSidebar(firstStar = false) {
  const releaseSidebar = prepareSidebarFixture();
  const releasePreferences = prepareRoutedReadingFixture(
    sidebarAccount,
    readingFixture('default', {
      sidebar: {
        sections: firstStar
          ? [{ id: 'custom:weekend', title: 'Weekend', visible: true, collapsed: false, limit: 6, items: shortcuts }]
          : [{ id: 'subjects', visible: true, collapsed: false, limit: 6, items: [] }],
        favorites: firstStar ? [] : [`zone:${catalogue.id}`],
        hidden: firstStar ? [`zone:${realms.id}`] : [],
        directories: {},
        feeds: [{ id: 'books', title: 'Book releases', sources: ['books'], events: ['releases'], pinned: true }],
      },
    }),
  );
  return () => {
    releasePreferences();
    releaseSidebar();
  };
}

const prepareFirstStar = () => preparePersonalSidebar(true);

export const FirstStar: Story = {
  name: 'Find the first star from Customize sidebar',
  render: () => (
    <PageStory visitor="Signed In" accountId={sidebarAccount} path={zonePath} prepareFixture={prepareFirstStar} />
  ),
  play: async ({ canvasElement }) => {
    const rail = within(await openSidebar(canvasElement));
    await userEvent.click(await rail.findByRole('button', { name: m.sidebar_customize() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.sidebar_customize() });
    await expect(within(dialog).getByRole('checkbox', { name: m.sidebar_starred() })).toHaveAccessibleDescription(
      m.sidebar_star_help(),
    );
  },
};

export const OrderStars: Story = {
  name: 'Order stars without showing a hidden section',
  render: FirstStar.render,
  play: async ({ canvasElement }) => {
    const sidebar = await openSidebar(canvasElement);
    const rail = within(sidebar);
    for (const name of ['Evening reading', 'Weekend projects']) {
      const star = await rail.findByRole('button', { name: m.sidebar_star() + ' · ' + name });
      star.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(star).toHaveAttribute('aria-pressed', 'true'));
      await expect(star).toHaveFocus();
    }
    await expect(sidebar.querySelector('[data-shell-navigation-group="favorites"]')).toBeNull();
    await userEvent.click(rail.getByRole('button', { name: m.sidebar_customize() }));
    const panel = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.sidebar_customize() });
    const stars = within(within(panel).getByRole('group', { name: m.sidebar_starred() }));
    await userEvent.click(stars.getByRole('button', { name: m.sidebar_star_manage() }));
    const shortcutsDialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.sidebar_star_manage() }),
    );
    const second = shortcutsDialog.getByRole('group', { name: 'Weekend projects' });
    within(second)
      .getByRole('button', { name: m.editor_preferences_move_up() + ' · Weekend projects' })
      .focus();
    await userEvent.keyboard('{Enter}');
    await expect(shortcutsDialog.getAllByRole('group')[0]).toBe(second);
    await expect(second).toHaveFocus();
    await expect(readingPageFixture()!.current().sidebar).toMatchObject({
      favorites: shortcuts,
      hidden: [`zone:${realms.id}`],
    });
  },
};

export const PersonalSections: Story = {
  name: 'Reset sections, keep a pinned feed and add a direct shortcut',
  render: () => (
    <PageStory visitor="Signed In" accountId={sidebarAccount} path={zonePath} prepareFixture={preparePersonalSidebar} />
  ),
  play: async ({ canvasElement }) => {
    const sidebar = await openSidebar(canvasElement);
    const rail = within(sidebar);
    const customize = async () => {
      await userEvent.click(await rail.findByRole('button', { name: m.sidebar_customize() }));
      return within(
        await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.sidebar_customize() }),
      );
    };
    const panel = await customize();
    const stars = within(panel.getByRole('group', { name: m.sidebar_starred() }));
    await userEvent.click(stars.getByRole('button', { name: m.sidebar_star_manage() }));
    const manage = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.sidebar_star_manage(),
    });
    await userEvent.click(
      within(within(manage).getByRole('group', { name: m.library_subject_unavailable() })).getByRole('button', {
        name: m.sidebar_unstar() + ' · ' + m.library_subject_unavailable(),
      }),
    );
    await userEvent.keyboard('{Escape}');
    await userEvent.click(await panel.findByRole('button', { name: m.editor_preferences_reset() }));
    await userEvent.click(panel.getByRole('checkbox', { name: m.following_kind_subject() }));
    await userEvent.type(panel.getByRole('textbox', { name: m.sidebar_section_name() }), 'Weekend');
    await userEvent.click(panel.getByRole('button', { name: m.sidebar_new() }));
    const editor = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.sidebar_options() + ' · Weekend' }),
    );
    await userEvent.type(editor.getByRole('textbox', { name: m.sidebar_link_name() }), 'Browse this weekend');
    await userEvent.click(editor.getByRole('button', { name: m.sidebar_add_link() }));
    await userEvent.keyboard('{Escape}');
    await userEvent.click(await panel.findByRole('button', { name: m.library_subject_save() }));
    await expect(await rail.findByRole('link', { name: 'Browse this weekend' })).toHaveAttribute(
      'href',
      `/${getLocale()}${zonePath}`,
    );
    await expect(rail.getByRole('link', { name: m.sidebar_all_subjects() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/following?kind=subject`,
    );
    await expect(rail.getByRole('link', { name: 'Book releases' })).toHaveAttribute(
      'href',
      `/${getLocale()}/feeds/books`,
    );

    // A layout edit must not overwrite a feed changed on another device.
    const draft = await customize();
    await userEvent.click(draft.getByRole('button', { name: m.editor_preferences_reset() }));
    const preferences = readingPageFixture()!;
    const saved = preferences.current().sidebar!;
    preferences.concurrent({
      sidebar: {
        ...saved,
        feeds: saved.feeds!.map((feed) => (feed.id === 'books' ? { ...feed, title: 'Reading club' } : feed)),
      },
    });
    await userEvent.click(draft.getByRole('button', { name: m.library_subject_save() }));
    await expect(await draft.findByRole('alert')).toHaveTextContent(m.sidebar_conflict());
    await userEvent.click(draft.getByRole('button', { name: m.action_cancel() }));
    await expect(await rail.findByRole('link', { name: 'Reading club' })).toHaveAttribute(
      'href',
      `/${getLocale()}/feeds/books`,
    );
    expect(rail.getByRole('link', { name: 'Browse this weekend' })).toBeVisible();
  },
};

export const PinInSidebarDraft: Story = {
  name: 'Pin feeds without losing the sidebar draft',
  tags: ['!dev', 'interaction'],
  render: PersonalSections.render,
  play: async ({ canvasElement }) => {
    const sidebar = within(await openSidebar(canvasElement));
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(await sidebar.findByRole('button', { name: m.sidebar_customize() }));
    const panel = within(await screen.findByRole('dialog', { name: m.sidebar_customize() }));
    await userEvent.click(panel.getByRole('button', { name: m.editor_preferences_reset() }));
    const pin = () => panel.getByRole('button', { name: m.feeds_pin() });
    const view = canvasElement.ownerDocument.defaultView!;
    const sheet = view.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const openMenu = async (name: string) => {
      await userEvent.click(pin());
      const item = await screen.findByRole(sheet ? 'button' : 'menuitem', { name });
      await waitFor(() => expect(view.getComputedStyle(item).pointerEvents).not.toBe('none'));
      return item;
    };
    const first = await openMenu(m.feeds_authors());
    if (sheet) view.history.back();
    else await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(first).not.toBeInTheDocument());
    await waitFor(() => expect(pin()).toHaveFocus());
    for (const name of [m.feeds_authors(), m.feeds_game_updates(), m.feeds_studios()]) {
      const item = await openMenu(name);
      await userEvent.click(item);
      await waitFor(() => expect(item).not.toBeInTheDocument());
      const feed = await panel.findByRole('checkbox', { name });
      await expect(feed).toBeChecked();
      await waitFor(() => expect(name === m.feeds_studios() ? feed : pin()).toHaveFocus());
    }
    await expect(panel.queryByRole('button', { name: m.feeds_pin() })).toBeNull();
    await userEvent.click(panel.getByRole('button', { name: m.action_cancel() }));
    await expect(await sidebar.findByRole('link', { name: 'Book releases' })).toBeVisible();
    await expect(sidebar.queryByRole('link', { name: m.feeds_authors() })).toBeNull();
  },
};
