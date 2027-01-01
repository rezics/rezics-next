import { useState } from 'react';
import { assetZoneId } from '../../../kernel/fixtures/asset-examples';
import { BOOK_CANDIDATE_ZONE_IDS } from '../../../kernel/fake/zone-candidates/book';
import { RoutedSettings } from '../settings/routed-settings';
import type { RoutedZoneFixture } from '../settings/routed-fixture';
import type { ZoneConfigureInput } from '../../../zones/appearance';
import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { fixtureZoneId, zonesFixture, type Scenario } from '../owner-workspace/zone-management-fixtures';
import { starterChoices } from '../../../features/zones/manage/starters';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { chooseSelectOptionByName } from '../../support/select-option';
import { ZoneOwnerStory } from '../owner-workspace/owner-visit';

function bookStarterLabel() {
  return pickText(starterChoices.find((choice) => choice.id === 'book')!.labels, getLocale()).text;
}

function CreateStory({
  scenario = 'empty',
  onNavigate,
}: {
  scenario?: Scenario | 'loading' | 'signed-out';
  onNavigate?: (href: string) => void;
}) {
  return <ZoneOwnerStory path="/my/zones/new" scenario={scenario} onNavigate={onNavigate} />;
}

const meta = {
  title: 'Zones/Creation/Create',
  id: 'pages-zones-create',
  component: CreateStory,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
    docs: {
      description: {
        component: 'Choose a starter and open the new private site in its editor. This visit uses local example data.',
      },
    },
  },
} satisfies Meta<typeof CreateStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ChooseStarter: Story = {
  render: () => <StartSite id={fixtureZoneId} />,
};

export const CreationNavigation: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = within(await canvas.findByRole('main'));
    const directoryHref = `/${getLocale()}/my/zones`;
    const createHref = `${directoryHref}/new`;
    await expect(await main.findByRole('heading', { level: 1, name: m.zones_owner_create() })).toBeVisible();
    const starter = main.getByRole('button', { name: bookStarterLabel() });
    const back = main.getByRole('link', { name: m.zones_owner_title() });
    await expect(back).toHaveAttribute('href', directoryHref);
    await expect(back).not.toHaveAttribute('aria-current');

    const shell = within(canvasElement.ownerDocument.body);
    const phone = canvas.queryByRole('navigation', { name: m.shell_phone_tabs() });
    // Role queries also match the article's local header. Only the shell owns these menus.
    const headers = canvasElement.querySelectorAll<HTMLElement>('[data-shell-header]');
    await expect(headers).toHaveLength(1);
    const header = headers.item(0);
    await expect(header).toHaveRole('banner');
    const controls = within(phone ?? header);
    const create = await controls.findByRole('button', { name: m.shell_create() });
    create.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await shell.findByRole('dialog', { name: m.shell_create() });
    const destination = await within(menu).findByRole('link', { name: m.zones_owner_create() });
    await expect(destination).toHaveAttribute('href', createHref);
    await expect(destination).toHaveAttribute('aria-current', 'page');
    for (const link of shell.getAllByRole('link', { current: 'page' })) {
      await expect(link).toHaveAttribute('href', createHref);
    }
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(menu).not.toBeInTheDocument());
    await waitFor(() => expect(create).toHaveFocus());

    const accountName = phone ? m.shell_you() : m.account_menu();
    const account = await controls.findByRole('button', { name: accountName });
    await userEvent.click(account);
    const tools = within(await shell.findByRole('dialog', { name: accountName }));
    await userEvent.click(await tools.findByText(m.shell_account_tools()));
    const directory = await tools.findByRole('link', { name: m.zones_owner_title() });
    await expect(directory).toHaveAttribute('href', directoryHref);
    await expect(directory).not.toHaveAttribute('aria-current');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(account).toHaveFocus());
    await expect(starter).toBeVisible();
    await expect(main.queryByRole('textbox', { name: m.zone_name_primary() })).toBeNull();
    await expect(main.queryByRole('button', { name: m.zones_create_submit() })).toBeNull();
  },
};
export const Loading: Story = { args: { scenario: 'loading' } };
export const SignedOut: Story = {
  args: { scenario: 'signed-out' },
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    const choice = starterChoices.find(({ id }) => id === 'simple')!;
    await userEvent.click(await main.findByRole('button', { name: pickText(choice.labels, getLocale()).text }));
    await expect(await main.findByRole('link', { name: m.zones_create_submit() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/my/zones/new?starter=simple`)}`,
    );
  },
};
export const ResumeStarter: Story = {
  name: 'Continue with the selected starter after sign-in',
  render: () => <ZoneOwnerStory path="/my/zones/new?starter=simple" scenario="empty" />,
};
const createdName = 'Night Train · Reader editions';

async function submit(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: bookStarterLabel() }));
  await userEvent.type(canvas.getByRole('textbox', { name: m.zone_name_primary() }), createdName);
  await userEvent.click(canvas.getByRole('button', { name: m.zones_create_submit() }));
  return canvas;
}
export const Created: Story = {
  args: { onNavigate: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = await submit(canvasElement);
    const editor = `/${getLocale()}/my/zones/${fixtureZoneId}/edit`;
    await expect(await canvas.findByRole('link', { name: m.zones_owner_configure() })).toHaveAttribute('href', editor);
    await expect(args.onNavigate).toHaveBeenCalledTimes(1);
    await expect(args.onNavigate).toHaveBeenCalledWith(editor);
    expect(canvas.getByRole('link', { name: m.zones_owner_open() })).toHaveAttribute(
      'href',
      `/${getLocale()}/zones/${fixtureZoneId}`,
    );
  },
};
export const CreatedReturn: Story = {
  globals: { locale: 'ja' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await canvas.findByText(m.zones_create_saved());
    const back = canvas.getByRole('link', { name: m.zones_owner_title() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/my/zones`);
    await userEvent.click(back);
    const active = within(await canvas.findByRole('list', { name: m.zones_owner_active() }));
    const saved = active.getByRole('link', { name: m.zones_owner_configure_named({ title: createdName }) });
    await expect(saved).toHaveAttribute('href', `/${getLocale()}/my/zones/${fixtureZoneId}/edit`);
    await expect(canvas.queryByRole('button', { name: m.zone_editor_stay() })).toBeNull();
  },
};
export const Validation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const starter = await canvas.findByRole('button', { name: bookStarterLabel() });
    await expect(canvas.queryByRole('button', { name: m.zones_create_submit() })).toBeNull();
    await userEvent.click(starter);
    const name = canvas.getByRole('textbox', { name: m.zone_name_primary() });
    const create = canvas.getByRole('button', { name: m.zones_create_submit() });
    await expect(create).toBeDisabled();
    await userEvent.type(name, '   ');
    await expect(create).toBeDisabled();
    canvas.getByRole('button', { name: m.rwzonestart_review() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.zones_owner_invalid());
    await waitFor(() => expect(name).toHaveFocus());
    await userEvent.clear(name);
    await userEvent.type(name, createdName);
    await expect(create).toBeEnabled();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};
export const Names: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: bookStarterLabel() }));
    const name = canvas.getByRole('textbox', { name: m.zone_name_primary() });
    await expect(name).toHaveValue('');
    await expect(canvas.getByRole('heading', { name: m.rw_curation_starter_pages() })).toBeVisible();
    await expect(canvas.getByText('/editions').closest('li')).toHaveTextContent(m.subject_editions());
    await userEvent.type(name, 'Night Train · Reader editions');
    const starter = canvas.getByRole('combobox', { name: m.zones_create_starter() });
    await chooseSelectOptionByName(starter, m.zones_create_choose());
    await expect(canvas.getByText(m.rwzonestart_resume())).toBeVisible();
    await expect(canvas.queryByRole('textbox', { name: m.zone_name_primary() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.zones_create_submit() })).toBeNull();
    const game = starterChoices.find((choice) => choice.id === 'game')!;
    await userEvent.click(canvas.getByRole('button', { name: pickText(game.labels, getLocale()).text }));
    await expect(canvas.getByText('/add-ons').closest('li')).toHaveTextContent(m.zones_create_addons());
    await expect(canvas.queryByText('/editions')).toBeNull();
    await expect(name).toBeVisible();
    await expect(name).toHaveValue(createdName);
    await expect(canvas.getByRole('button', { name: m.zones_create_submit() })).toBeEnabled();
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.zones_owner_denied());
  },
};
export const ActorDenied: Story = {
  args: { scenario: 'actor' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.zones_owner_actor());
  },
};
export const FeatureClosed: Story = {
  args: { scenario: 'closed' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.zones_owner_closed());
  },
};
export const Conflict: Story = {
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('alert')).toHaveTextContent(m.zones_owner_conflict());
    const review = canvas.getByRole('button', { name: m.zones_create_review() });
    await expect(review).toBeVisible();
    await userEvent.click(review);
    const starter = canvas.getByRole('combobox', { name: m.zones_create_starter() });
    await waitFor(() => expect(starter).toHaveFocus());
    await expect(canvas.getByRole('textbox', { name: m.zone_name_primary() })).toHaveValue(createdName);
    await expect(canvas.getByText('/editions')).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.zones_create_submit() })).toBeEnabled();
  },
};
export const RejectedNames: Story = {
  args: { scenario: 'invalid' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await canvas.findByRole('alert');
    const name = await canvas.findByRole('textbox', { name: m.zone_name_primary() });
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    const create = canvas.getByRole('button', { name: m.zones_create_submit() });
    await expect(create).toBeDisabled();
    await userEvent.type(name, ' · Winter');
    await expect(create).toBeEnabled();
  },
};
export const UncertainRetry: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.zones_owner_retry() }));
    expect(await canvas.findByText(m.zones_create_saved())).toBeVisible();
  },
};
export const Saving: Story = {
  args: { scenario: 'saving' },
  play: async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    expect(await canvas.findByRole('button', { name: m.zones_owner_working() })).toBeDisabled();
  },
};

function StartSite({ id, path = '/my/zones/new' }: { id: string; path?: string }) {
  const locale = getLocale();
  const [native] = useState(() => zonesFixture('empty', id));
  const [fixture, setFixture] = useState<RoutedZoneFixture>();
  if (fixture) return <RoutedSettings fixture={fixture} />;
  return (
    <ZoneOwnerStory
      path={path}
      scenario="empty"
      native={native}
      onNavigate={(href) => {
        const site = native.initial().page.zones[0]!;
        const { labels, primaryLanguage, navigation, revision, visibility } = site;
        if (href !== `/${locale}/my/zones/${site.id}/edit`) throw new Error('Expected the created site’s settings');
        const { configuration, mounts } = native.calls.at(-1)!.body as ZoneConfigureInput;
        const zone = {
          id: site.id,
          labels,
          primaryLanguage,
          navigation,
          ...(site.sidebar ? { sidebar: true } : {}),
          revision,
          visibility,
          appearance: {},
        };
        setFixture({ id, scope: configuration.scope, created: { configuration, mounts, zone } });
      }}
    />
  );
}

export const FirstSite: Story = {
  name: 'Write and share a first page',
  render: () => <StartSite id={fixtureZoneId} path="/my/zones" />,
};

export const SecondGuide: Story = {
  name: 'Start another private two-page guide',
  render: () => <StartSite id="0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e76" path="/my/zones/new?starter=guide" />,
};

const guidePages = [
  { route: '', id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', title: 'Welcome', text: 'Our club meets on Saturdays.' },
  {
    route: 'guide',
    id: '9ba29021-f190-4f7f-8e75-1d03ff47234e',
    title: 'Your first walk',
    text: 'Meet outside the station at ten.',
  },
  {
    route: 'return',
    id: '9ba29021-f190-4f7f-8e75-1d03ff47234f',
    title: 'Getting home',
    text: 'The last bus leaves from the market square at five.',
  },
].map(({ route, id, title, text }) => ({
  route,
  id,
  document: {
    root: { props: {} },
    content: [
      { type: 'Heading', props: { id: 'title', level: 1, text: title } },
      { type: 'Text', props: { id: 'body', text } },
    ],
  },
}));

const guideLabels = { en: 'Saturday walking club' };
const guideFixture: RoutedZoneFixture = {
  id: fixtureZoneId,
  guestUnavailable: 'guide',
  guestPreparing: 'return',
  created: {
    zone: {
      id: fixtureZoneId,
      labels: guideLabels,
      primaryLanguage: 'en',
      revision: '3',
      visibility: 'public',
      navigation: guidePages.map(({ route }) => ({ route })),
      appearance: {},
    },
    configuration: { primaryLanguage: 'en', labels: guideLabels, pages: guidePages, scope: [] },
    mounts: [],
  },
};

export const GuideReview: Story = {
  name: 'Check every page of a walking guide',
  render: () => <RoutedSettings fixture={guideFixture} />,
};

export const GuestCannotOpen: Story = {
  name: 'A guide a guest could not open',
  render: () => <RoutedSettings fixture={guideFixture} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.zone_guide_check_all() }));
    const results = within(await view.findByRole('list', { name: m.zone_guide_check() }));
    await results.findByText(m.zone_guide_closed());
    const stop = await view.findByRole('button', { name: m.zone_guide_stop() });
    await userEvent.click(stop);
    const resume = await view.findByRole('button', { name: m.zone_anchors_more({ count: 1 }) });
    await userEvent.click(resume);
    await waitFor(() => expect(results.getAllByText(m.zone_guide_opened())).toHaveLength(2), { timeout: 6000 });
    await userEvent.click(results.getByRole('button', { name: /\/guide/ }));
    expect(view.queryByRole('button', { name: m.zone_guide_copy_public() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.zone_editor_preview() }));
    await view.findByText(m.zone_editor_guest_missing(), { exact: false });
  },
};

const aliasGuide = structuredClone(guideFixture.created!);
const savedAliases = Array.from({ length: 14 }, (_, index) => 'walk-' + (index + 1));
aliasGuide.configuration.pages[2]!.aliases = [...savedAliases, 'unreferenced'];
for (const offset of [0, 7]) {
  aliasGuide.configuration.pages[0]!.document.content.push({
    type: 'LinkGrid',
    props: {
      id: 'walks-' + offset,
      links: savedAliases.slice(offset, offset + 7).map((path) => ({
        href: '/zones/' + fixtureZoneId + '/' + path,
        label: path,
      })),
    },
  });
}

export const CheckReferencedAliases: Story = {
  name: 'Check all saved links beyond the first sixteen paths',
  tags: ['!dev', 'interaction'],
  render: () => <RoutedSettings fixture={{ id: fixtureZoneId, created: aliasGuide }} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.zone_guide_check_all() }));
    const name = m.zone_anchors_summary({ opened: savedAliases.length, count: savedAliases.length });
    await view.findByRole('button', { name }, { timeout: 10000 });
    expect(view.queryByRole('button', { name: m.zone_anchors_more({ count: 1 }) })).toBeNull();
  },
};

export const AssetCatalogue: Story = {
  name: 'Create a private asset catalogue',
  render: () => <StartSite id={assetZoneId} path="/my/zones/new?starter=asset" />,
  parameters: {
    docs: {
      description: {
        story:
          'Name this site and open the saved configuration. The Assets starter has fictional catalogue data. Use Images and navigation to change the sidebar.',
      },
    },
  },
};

export const ReadingRoom: Story = {
  name: 'Create and configure a reading room',
  render: () => <StartSite id={BOOK_CANDIDATE_ZONE_IDS.admitted} />,
  parameters: {
    docs: {
      description: {
        story:
          'Create a private Zone from Books. The submitted configuration continues into the editor and reader for this visit. Only the Books starter has fictional catalogue data here.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: bookStarterLabel() }));
  },
};
