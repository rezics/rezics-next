import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  configuredStaticEmptyFake as emptyZone,
  configuredStaticZoneGuideFake as siteGuide,
  configuredStaticZoneHomeFake as siteHome,
  configuredStaticZonePrivateFake as privateZone,
} from '../../../kernel/fixtures/static-zones';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { subject } from '../../../kernel/recorded/subject.json';
import { PageStory, pageReady, PatternStory } from '../../page';
import { AppShell } from '../../../shell/shell';
import { ZoneComposedPage } from '../../../zones/zone-shell';
import { receiveZonePage } from '../../../zones/receive';
import { followZoneHome, followZoneMenu } from '../zone-navigation';
import { zoneReadVisit } from './zone-read-visit';

const unavailableZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e05';
const sourceClosedZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1e';

const meta = {
  title: 'Zones/Reader/Configured Static Site',
  id: 'pages-community-zones-configured-static-site',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Fictional examples of configured routed documents with no planned source reads. Source-dependent examples are gated preview/deferred demonstrations, not an official launch roster.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

type StoryTextPage = { document: unknown };

function localizedText(page: StoryTextPage, id: string): string {
  const document = page.document as { content?: { props?: Record<string, unknown> }[] };
  const value = document.content?.find((node) => node.props?.id === id)?.props?.text;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const selected = (value as Record<string, unknown>)[getLocale()];
    if (typeof selected === 'string') return selected;
  }
  return '';
}

function localizedZonePath(id: string, route = ''): string {
  return `/${getLocale()}/zones/${id}${route ? `/${route}` : ''}`;
}

function openByKeyboard(href: string) {
  return async (link: HTMLElement) => {
    expect(link).toHaveAttribute('href', href);
    expect(link).toHaveAccessibleName();
    link.focus();
    await userEvent.keyboard('{Enter}');
  };
}

async function staticJourneyReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  const homeTitle = siteHome.zone.labels[getLocale()];
  const homeCopy = localizedText(siteHome, 'tideglass-intro');
  const guideTitle = localizedText(siteGuide, 'tideglass-guide-title');
  const guideCopy = localizedText(siteGuide, 'tideglass-guide-copy');

  await view.findByRole('heading', { level: 1, name: homeTitle });
  await view.findByText(homeCopy);
  await view.findByRole('navigation', { name: m.zone_navigation() });

  const guideHref = localizedZonePath(siteHome.zone.id, 'guide');
  expect(canvasElement.querySelector('[data-zone-shell] [data-slot="breadcrumb-list"]')).toBeNull();
  const toolbar = within(canvasElement.querySelector<HTMLElement>('[data-zone-masthead] [data-zone-toolbar]')!);
  await expect(await toolbar.findByRole('button', { name: m.report_more() })).toBeVisible();
  await followZoneMenu(canvasElement, 'Guide', openByKeyboard(guideHref));
  await view.findByRole('heading', { level: 1, name: guideTitle });
  await view.findByText(guideCopy);
  await view.findByRole('navigation', { name: m.zone_navigation() });

  const homeHref = localizedZonePath(siteHome.zone.id);
  await followZoneHome(canvasElement, openByKeyboard(homeHref));
  await view.findByRole('heading', { level: 1, name: homeTitle });
  await view.findByText(homeCopy);
}

async function emptyDocumentReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  expect(canvasElement.querySelector('[data-zone-page]')).not.toBeNull();
  await expect(await view.findByText(m.rw_zones_empty_page())).toBeVisible();
  expect(view.queryByRole('heading', { name: m.not_found_heading() })).toBeNull();
  expect(view.queryByRole('heading', { name: m.error_heading() })).toBeNull();
}

async function unavailableReadReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: m.zone_unavailable_heading() });
  expect(view.queryByRole('heading', { name: m.error_heading() })).toBeNull();
  expect(view.queryByRole('heading', { name: m.zone_preparing_heading() })).toBeNull();
  expect(view.queryByRole('navigation', { name: m.zone_navigation() })).toBeNull();
}

async function privateMissingReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: m.not_found_heading() });
  expect(view.queryByRole('navigation', { name: m.zone_navigation() })).toBeNull();
  expect(view.queryByRole('heading', { name: siteHome.zone.labels.en })).toBeNull();
}

async function sourceClosedReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: m.error_heading() });
  expect(view.queryByRole('heading', { name: m.zone_preparing_heading() })).toBeNull();
  expect(view.queryByRole('navigation', { name: m.zone_navigation() })).toBeNull();
}

export const HomeGuideReturn: Story = {
  name: 'Configured home → guide → home',
  play: staticJourneyReady,
  render: () => <PageStory visitor="Signed In" path={`/zones/${siteHome.zone.id}`} />,
};

export const GuideSectionReturn: Story = {
  name: 'Jump to a guide section and return from Zone home',
  globals: { locale: 'zh-Hant' },
  render: () => <PageStory visitor="Signed In" path={`/zones/${siteGuide.zone.id}/guide`} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const label = m.rwzonespot_on_this_page();
    const name = localizedText(siteGuide, 'crossings');
    const index = within(await view.findByRole('navigation', { name: label }));
    const toggle = index.getByText(label);
    await userEvent.click(toggle);
    const jump = await index.findByRole('link', { name });
    await openByKeyboard('#zone-heading-crossings')(jump);
    const heading = () => view.getByRole('heading', { level: 2, name });
    await expect(heading()).toHaveFocus();
    expect(toggle.closest('details')).not.toHaveAttribute('open');

    await followZoneHome(canvasElement, openByKeyboard(localizedZonePath(siteHome.zone.id)));
    await view.findByRole('heading', { level: 1, name: siteHome.zone.labels[getLocale()] });
    expect(view.queryByRole('navigation', { name: label })).toBeNull();
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(heading()).toHaveFocus());
  },
};

export const GuideWithPanels: Story = {
  name: 'Guide with navigation and contents',
  render: () => {
    const page = receiveZonePage({
      ...siteGuide,
      document: { ...siteGuide.document, root: { props: { panels: { left: 'pages', right: 'pinned' } } } },
    });
    if (!page) throw new Error('Expected an admitted guide with page navigation');
    return (
      <PatternStory path={'/zones/' + page.zone.id + '/guide'}>
        <AppShell>
          <ZoneComposedPage
            page={page}
            visit={{ locale: getLocale(), zoneId: page.zone.id, target: { kind: 'route', route: 'guide' } }}
          />
        </AppShell>
      </PatternStory>
    );
  },
};

export const GuidePanelJump: Story = {
  ...GuideWithPanels,
  name: 'Jump from page contents on a wide or narrow screen',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const label = m.rwzonespot_on_this_page();
    const name = localizedText(siteGuide, 'crossings');
    const open = body.queryByRole('button', { name: label });
    if (open) await userEvent.click(open);
    const contents = within(await body.findByRole('navigation', { name: label }));
    await userEvent.click(contents.getByRole('link', { name }));
    await waitFor(() => expect(body.getByRole('heading', { level: 2, name })).toHaveFocus());
  },
};

export const ConfiguredHeaderMode: Story = {
  name: 'A visitor opens a shared guide',
  render: () => <PageStory visitor="Signed Out" path={`/zones/${siteGuide.zone.id}/guide`} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('navigation', { name: m.zone_navigation() });
    const header = canvasElement.querySelector('[data-shell-header]');
    await expect(header).toHaveAttribute('data-zone-header-mode', 'auto-hide');
    await expect(canvasElement.ownerDocument.head.querySelector('link[rel="icon"]')).toHaveAttribute(
      'href',
      '/favicon.svg',
    );
  },
};

const club = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e65';
const clubName = 'West Hill School Garden Club';
const pages = [
  {
    route: '',
    title: clubName,
    text: 'Grow a garden with us. We meet after school on Fridays from 3 to 4. Drop in any week, even if you’ve never planted a seed.',
  },
  {
    route: 'directions',
    title: 'Finding our garden',
    text: 'Take the library stairs down to the courtyard or use the ramp beside the music room. Look for the blue gate opposite the bike racks.',
  },
  {
    route: 'first-visit',
    title: 'Your first Friday',
    text: 'Sign in at the potting shed and choose a partner. Gloves and tools are on the shelf inside the door.',
  },
  {
    route: 'seed-swap',
    title: 'What to bring to the seed swap',
    text: 'Label each packet with the plant name and harvest year. We’ll have extra packets to share.',
  },
];

function gardenVisit(chapters = pages.slice(0, 2), withdraw = false) {
  return zoneReadVisit(club, (target, index) => {
    if (!('route' in target)) return;
    const route = target.route === 'meet' ? 'directions' : target.route;
    const chapter = chapters.find((page) => page.route === route);
    if (!chapter || (withdraw && index > 0)) return Response.json({ code: 'not_found' }, { status: 404 });
    return Response.json({
      ...siteHome,
      zone: {
        ...siteHome.zone,
        id: club,
        labels: { en: clubName },
        primaryLanguage: 'en',
        navigation: chapters.map(({ route }) => ({ route })),
      },
      template: { scope: 'route', key: route },
      ...(route !== target.route ? { alias: target.route } : {}),
      document: {
        root: { props: {} },
        content: [
          { type: 'Heading', props: { id: 'headline', level: 1, text: { en: chapter.title } } },
          { type: 'Text', props: { id: 'intro', text: { en: chapter.text } } },
        ],
      },
    });
  });
}

const clubVisit = gardenVisit();
const chapterVisit = gardenVisit(pages);
const closedClub = gardenVisit(undefined, true);
const singlePage = gardenVisit(pages.slice(1, 2));

export const ClubDirections: Story = {
  name: 'A guest opens the club’s original directions link',
  render: () => <PageStory visitor="Signed Out" path={`/zones/${club}/meet`} prepareFixture={clubVisit.prepare} />,
};

export const ClubHome: Story = {
  name: 'Club home with one next page',
  render: () => <PageStory visitor="Signed Out" path={`/zones/${club}`} prepareFixture={clubVisit.prepare} />,
};

export const ClubChapters: Story = {
  name: 'A guest joins the expanded guide partway through',
  render: () => (
    <PageStory visitor="Signed Out" path={`/zones/${club}/first-visit`} prepareFixture={chapterVisit.prepare} />
  ),
};

export const ClubWithoutHome: Story = {
  name: 'Directions stay public while Home is withheld',
  render: () => <PageStory visitor="Signed Out" path={`/zones/${club}/meet`} prepareFixture={singlePage.prepare} />,
  async play({ canvasElement, canvas }) {
    await canvas.findByRole('heading', { name: 'Finding our garden' });
    await expect(canvas.getByRole('button', { name: m.report_copy() })).toBeVisible();
    expect(canvasElement.querySelector('[data-zone-toolbar]')).toBeNull();
    expect(canvasElement.querySelector(`a[href="${localizedZonePath(club)}"]`)).toBeNull();
    expect(singlePage.reads).toEqual([{ target: { route: 'meet' }, signedIn: false, status: 200 }]);
  },
};

export const CopyClubDirections: Story = {
  ...ClubDirections,
  name: 'Recover a blocked copy and reopen the current page from Home',
  tags: ['!dev', 'interaction'],
  async play({ canvasElement, canvas }) {
    const primary = localizedZonePath(club, 'directions');
    const title = `Finding our garden · ${clubName}`;
    const more = () => canvas.getByRole('button', { name: `${m.report_more()}: ${title}` });
    await waitFor(() => expect(more()).toBeEnabled());
    const screen = within(canvasElement.ownerDocument.body);
    const sheet = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      await userEvent.click(more());
      // The public footer has its own Copy link button behind the phone sheet.
      const menu = sheet ? within(await screen.findByRole('dialog', { name: m.report_more() })) : screen;
      await userEvent.click(await menu.findByRole(sheet ? 'button' : 'menuitem', { name: m.report_copy() }));
      const field = await canvas.findByRole('textbox', { name: m.report_copy_recovery_link_label() });
      expect(field).toHaveValue(new URL(primary, location.origin).href);
      expect(field.getBoundingClientRect().right).toBeLessThanOrEqual(canvasElement.clientWidth);
      field.focus();
      await userEvent.keyboard('{Escape}');
      // The responsive trigger can remount as the phone sheet closes.
      await waitFor(() => {
        expect(field).not.toBeInTheDocument();
        expect(more()).toHaveFocus();
      });
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
    expect(clubVisit.reads).toEqual([{ target: { route: 'meet' }, signedIn: false, status: 200 }]);
    await openByKeyboard(localizedZonePath(club))(canvas.getByRole('link', { name: `${m.zone_home()} ${clubName}` }));
    await canvas.findByRole('heading', { name: clubName });
    await followZoneMenu(canvasElement, 'Directions', openByKeyboard(primary));
    await canvas.findByRole('heading', { name: 'Finding our garden' });
    expect(clubVisit.reads.map(({ target }) => target)).toEqual([
      { route: 'meet' },
      { route: '' },
      { route: 'directions' },
    ]);
    expect(clubVisit.globalReads).toEqual([]);
  },
};

// The reader can leave an unavailable or withdrawn site through the public directory.
function withDirectory(prepare: () => () => void) {
  return () => {
    const releaseDirectory = prepareZoneDirectoryStory();
    const releaseReader = prepare();
    return () => {
      releaseReader();
      releaseDirectory();
    };
  };
}

const prepareClosedClub = withDirectory(closedClub.prepare);

export const ClubWithdrawn: Story = {
  name: 'The owner withdraws the guide before the next visit',
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory visitor="Signed Out" path={`/zones/${club}/directions`} prepareFixture={prepareClosedClub} />
  ),
  async play({ canvasElement, canvas }) {
    await canvas.findByRole('heading', { name: 'Finding our garden' });
    await followZoneHome(canvasElement);
    await canvas.findByRole('heading', { name: m.not_found_heading() });
    expect(canvasElement.querySelector('[data-zone-masthead]')).toBeNull();
    expect(canvasElement).not.toHaveTextContent(clubName);
    expect(canvasElement).not.toHaveTextContent('Finding our garden');
    const directory = canvas.getByRole('link', { name: m.zone_directory_heading() });
    await openByKeyboard(`/${getLocale()}/zones?view=all`)(directory);
    await expect(await canvas.findByRole('list', { name: m.zone_directory_heading() })).toBeVisible();
  },
};

export const EmptyDocument: Story = {
  name: 'Admitted empty document',
  play: emptyDocumentReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${emptyZone.zone.id}`} />,
};

export const UnavailableRead: Story = {
  name: 'Unavailable routed read',
  play: unavailableReadReady,
  render: () => (
    <PageStory visitor="Signed Out" path={`/zones/${unavailableZone}`} prepareFixture={prepareZoneDirectoryStory} />
  ),
};

export const PrivateOrMissing: Story = {
  name: 'Private Zone appears missing to an anonymous reader',
  play: privateMissingReady,
  render: () => (
    <PageStory visitor="Signed Out" path={`/zones/${privateZone.zone.id}`} prepareFixture={prepareZoneDirectoryStory} />
  ),
};

export const SourceReadClosed: Story = {
  name: 'Gated preview/deferred: source read denied (403 platform_closed)',
  parameters: {
    docs: {
      description: {
        story: 'This denied source state is a gated preview/deferred demonstration, not public native readiness.',
      },
    },
  },
  play: sourceClosedReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${sourceClosedZone}`} />,
};

export const SourceReadUnavailable: Story = {
  name: 'Gated preview/deferred: source read unavailable (503 presentation_not_ready)',
  parameters: {
    docs: {
      description: {
        story: 'Unavailable source response in a gated preview/deferred demonstration.',
      },
    },
  },
  play: unavailableReadReady,
  render: () => (
    <PageStory visitor="Signed Out" path={`/zones/${unavailableZone}`} prepareFixture={prepareZoneDirectoryStory} />
  ),
};

const guide = zoneReadVisit(siteGuide.zone.id, (target, index) => {
  if ('route' in target && target.route === 'guide' && !index)
    return Response.json(
      { code: 'presentation_not_ready', retryable: true },
      { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '1' } },
    );
});

const prepareGuide = withDirectory(guide.prepare);

export const GuideUnavailable: Story = {
  name: 'A temporary interruption on the saved guide',
  render: () => (
    <PageStory visitor="Signed Out" path={`/zones/${siteGuide.zone.id}/guide`} prepareFixture={prepareGuide} />
  ),
  play: unavailableReadReady,
};

export const RetryGuide: Story = {
  ...GuideUnavailable,
  name: 'Retry the guide without going back to the home page',
  tags: ['!dev', 'interaction'],
  async play(context) {
    await unavailableReadReady(context);
    const { canvas } = context;
    const retry = canvas.getByRole('button', { name: m.status_retry() });
    await waitFor(() => expect(retry).toBeEnabled(), { timeout: 3000 });
    await userEvent.click(retry);
    await canvas.findByRole('heading', { level: 1, name: localizedText(siteGuide, 'tideglass-guide-title') });
    await expect(canvas.getByText(localizedText(siteGuide, 'tideglass-guide-copy'))).toBeVisible();
    await expect(guide.reads).toEqual([
      { target: { route: 'guide' }, signedIn: false, status: 503 },
      { target: { route: 'guide' }, signedIn: false, status: 200 },
    ]);
  },
};

function closedSubject(view?: 'details'): Story {
  const visit = zoneReadVisit(sourceClosedZone);
  const path = `/zones/${sourceClosedZone}/subjects/${subject.id}${view ? '/' + view : ''}`;
  return {
    parameters: SourceReadClosed.parameters,
    render: () => <PageStory visitor="Signed Out" path={path} prepareFixture={visit.prepare} />,
    async play(context) {
      await privateMissingReady(context);
      const main = context.canvas.getByRole('main');
      await expect(main).not.toHaveTextContent(subject.labels.en);
      await expect(main.querySelector(`a[href*="/zones/"], a[href*="/subjects/"]`)).toBeNull();
      await expect(visit.reads).toEqual([
        { target: { subject: subject.id, ...(view ? { view } : {}) }, signedIn: false, status: 403 },
      ]);
      await expect(visit.globalReads).toHaveLength(0);
    },
  };
}

export const ClosedSubjectOverview: Story = {
  ...closedSubject(),
  name: 'Direct Subject link after the Zone source closes',
};

export const ClosedSubjectDetails: Story = {
  ...closedSubject('details'),
  name: 'Direct details link after the Zone source closes',
};
