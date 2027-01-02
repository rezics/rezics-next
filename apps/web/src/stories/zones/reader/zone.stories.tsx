import { slug } from '@rezics/definitions/slug';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  staticZoneGuideFake as staticGuide,
  staticZoneHomeFake as staticHome,
  staticZoneOwnerFake as staticOwnerHome,
} from '../../../kernel/fixtures/static-zones';
import {
  BOOK_CANDIDATE_SUBJECT_IDS,
  BOOK_CANDIDATE_ZONE_IDS,
  readBookCandidatePage,
} from '../../../kernel/fake/zone-candidates/book';
import { videoGameSubjectResponse, videoGameWorks } from '../../../kernel/fake/zone-candidates/game';
import { selectListPage, type CompositionDocument } from '@rezics/composition';
import type { ZonePageRequest } from '../../../zones/appearance';
import { parseZoneVisit } from '../../../zones/visit';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import staticSubject from '../../../kernel/recorded/subject.json';
import nextSubject from '../../../kernel/recorded/zone-subject-page.json';
import { PageStory, pageReady } from '../../page';
import { followZoneHome, followZoneMenu } from '../zone-navigation';

const zone = staticHome.zone.id;
const privateZone = staticOwnerHome.zone.id;
const subject = staticSubject.subject.id;
const hiddenZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02';
const unavailableZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e05';

const preparingZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e04';
const revokedZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e08';

const meta = {
  title: 'Zones/Reader/Routed Pages',
  id: 'pages-community-zone',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Source-backed examples are gated preview/deferred demonstrations. Recorded success here does not establish public native source readiness.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const sourcePreviewDocs = {
  docs: {
    description: {
      story: 'Gated preview/deferred: this recorded source success is not a released public native capability.',
    },
  },
};

type RecordedTextPage = { document: { content: { props: Record<string, unknown> }[] } };

function recordedText(page: RecordedTextPage, id: string, field: 'text' | 'title' = 'text'): string {
  const node = page.document.content.find((item) => item.props.id === id);
  const value = node?.props[field];
  if (typeof value === 'string') return value;
  const locale = getLocale();
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    for (const [language, text] of Object.entries(value)) {
      if (language === locale && typeof text === 'string') return text;
    }
  }
  throw new Error(`Missing ${field} for ${id} in ${locale}.`);
}

function mountedBooks(canvasElement: HTMLElement) {
  const view = within(within(canvasElement).getByRole('main'));
  const name = recordedText(staticHome, 'books', 'title');
  const region = view.getByRole('region', { name });
  const books = within(region);
  const list = books.getByRole('list', { name });
  const member = within(list).getByRole('link');
  return {
    region,
    member,
    get more() {
      return books.getByRole('link', { name: m.library_next_page() });
    },
  };
}

function booksWindowHref() {
  return `/${getLocale()}/zones/${zone}?${new URLSearchParams({ cursor: staticHome.reads.r0.body.next })}`;
}

function nextWindowMemberHref() {
  return `/${getLocale()}/zones/${zone}/subjects/${nextSubject.subject}?${new URLSearchParams({ via: booksWindowHref() })}`;
}

async function staticHomeReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: staticHome.zone.labels[getLocale()], level: 1 });
  await view.findByText(recordedText(staticHome, 'zone-copy'));
  const navigation = await view.findByRole('navigation', { name: m.zone_navigation() });
  const destinations = within(navigation);
  const guide = destinations.queryByRole('link', { name: 'Guide' });
  if (guide) expect(guide).toHaveAttribute('href', `/${getLocale()}/zones/${zone}/guide`);
  else await expect(await destinations.findByRole('button', { name: m.zone_navigation() })).toBeVisible();
  const globalSubject = await view.findByRole('link', {
    name: staticSubject.subject.labels[getLocale()] + ' · REZICS',
  });
  expect(globalSubject).toHaveAttribute(
    'href',
    `/${getLocale()}/subjects/${subject}/${slug(staticSubject.subject.labels.en)}`,
  );
  expect(globalSubject).not.toHaveAttribute('target', '_blank');

  // A routed Zone already displays the native list. Only its cursor advances the window.
  const { region, member, more } = await waitFor(() => mountedBooks(canvasElement));
  expect(region).toHaveAttribute('data-slot', 'type-list');
  expect(member).toHaveAccessibleName(staticSubject.subject.labels[getLocale()]);
  expect(within(region).queryByRole('link', { name: m.home_see_all() })).toBeNull();
  expect(member).toHaveAttribute('href', `/${getLocale()}/zones/${zone}/subjects/${subject}`);
  expect(member).not.toHaveAttribute('target');
  expect(more).toHaveAttribute('href', booksWindowHref());
}

async function configuredPageReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: recordedText(staticGuide, 'guide-title') });
  await view.findByText(recordedText(staticGuide, 'guide-copy'));
  await view.findByRole('navigation', { name: m.zone_navigation() });
}

async function configuredAppearanceReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await configuredPageReady({ canvasElement });
  const view = within(canvasElement);
  const page = await view.findByRole('heading', { name: recordedText(staticGuide, 'guide-title') });
  const surface = page.closest('[data-zone-page]');
  expect(surface).toHaveAttribute('data-density', 'comfortable');
  expect(surface).toHaveAttribute('data-radius', 'md');
  expect(surface).toHaveAttribute('data-surface', 'cards');
}

async function privateOwnerReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: staticOwnerHome.zone.labels[getLocale()] });
  await view.findByText(recordedText(staticOwnerHome, 'private-copy'));
  await view.findByRole('navigation', { name: m.zone_navigation() });
  expect(view.queryByRole('searchbox')).toBeNull();
  expect(view.queryByRole('button', { name: /scope|mount|prepare|edit/i })).toBeNull();
}

async function unknownZoneReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: m.not_found_heading() });
  expect(view.queryByRole('navigation', { name: m.zone_navigation() })).toBeNull();
  expect(view.queryByText(staticHome.zone.labels.en)).toBeNull();
}

async function unavailableReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: m.zone_unavailable_heading() });
  expect(view.queryByRole('heading', { name: m.error_heading() })).toBeNull();
  expect(view.queryByRole('heading', { name: m.zone_preparing_heading() })).toBeNull();
  expect(view.queryByRole('navigation', { name: m.zone_navigation() })).toBeNull();
}

export const Home: Story = {
  parameters: { ...sourcePreviewDocs, __id: 'pages-zones-home-with-mounted-collections' },
  name: 'Home',
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed In" path={`/zones/${zone}`} />,
};

export const Guest: Story = {
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};

export const PrivateOwner: Story = {
  name: 'Private page for its owner',
  play: privateOwnerReady,
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={`/zones/${privateZone}`} />,
};

export const Subject: Story = {
  parameters: { ...sourcePreviewDocs, __id: 'pages-zones-subject-page-in-a-zone' },
  name: 'Configured guide',
  play: configuredPageReady,
  render: () => <PageStory visitor="Signed In" path={`/zones/${zone}/guide`} />,
};

export const AlternateAppearance: Story = {
  parameters: { ...sourcePreviewDocs, __id: 'pages-zones-alternate-appearance-preset' },
  name: 'Alternate guide appearance',
  play: configuredAppearanceReady,
  render: () => <PageStory visitor="Signed In" path={`/zones/${zone}/guide`} />,
};

export const Preparing: Story = {
  parameters: { __id: 'pages-zones-preparing-page-continues-in-the-browser' },
  name: 'Unknown configured route',
  play: unknownZoneReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}/not-configured`} />,
};

export const PausedPreparation: Story = {
  name: 'Stop checking while the service prepares this page',
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.search_collection_check_stop() }));
    await view.findByRole('button', { name: m.search_collection_check_start() });
    expect(view.queryByRole('navigation', { name: m.zone_navigation() })).toBeNull();
  },
  render: () => <PageStory visitor="Signed Out" path={`/zones/${revokedZone}`} />,
};

export const Unavailable: Story = {
  parameters: { __id: 'pages-zones-preparing-page-waits-for-the-kernel' },
  name: 'Unavailable read',
  play: unavailableReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${unavailableZone}`} />,
};

export const PlatformClosed: Story = {
  name: 'Platform Closed',
  parameters: {
    docs: {
      description: {
        story: 'The source requires platform access. The reader sees the platform_closed response (403).',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={`/zones/${BOOK_CANDIDATE_ZONE_IDS.platformClosed}`} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    await within(main).findByText(/platform_closed/i);
    await expect(main).not.toHaveTextContent(/The Archive of Quiet Stars|The Mapmaker’s Winter/);
  },
};

export const SemanticNotReady: Story = {
  name: 'Source Unavailable',
  parameters: {
    docs: {
      description: {
        story: 'The source returns semantic_not_ready (503) with a one-second retry delay.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={`/zones/${BOOK_CANDIDATE_ZONE_IDS.semanticNotReady}`} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    await within(main).findByText(/semantic_not_ready/i);
    await within(main).findByText(/not ready yet/i);
    await expect(main).not.toHaveTextContent(/The Archive of Quiet Stars|The Mapmaker’s Winter/);
  },
};

export const UnknownZone: Story = {
  name: 'Private or missing Zone',
  play: unknownZoneReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${hiddenZone}`} />,
};

async function subjectReturnReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  const siteName = staticHome.zone.labels[getLocale()] ?? m.zone_home();
  const back = await view.findByRole('link', { name: m.zone_subject_return({ name: siteName }) });
  expect(back).toHaveAttribute('href', `/${getLocale()}/zones/${zone}`);
  await view.findByRole('navigation', { name: m.zone_navigation() });
}

async function preparedToUsefulReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await pageReady({ canvasElement });
  const view = within(canvasElement);
  await view.findByRole('heading', { name: 'Field Notes' });
  expect(view.queryByRole('heading', { name: m.zone_preparing_heading() })).toBeNull();
}

async function keyboardNavigationReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await staticHomeReady({ canvasElement });
  await followZoneMenu(canvasElement, 'Guide', async (guide) => {
    expect(guide).toHaveAttribute('href', `/${getLocale()}/zones/${zone}/guide`);
    guide.focus();
    await userEvent.keyboard('{Enter}');
  });
  await configuredPageReady({ canvasElement });
}

export const PreparedToUseful: Story = {
  parameters: { ...sourcePreviewDocs, __id: 'pages-zones-prepared-to-useful-completion' },
  name: 'Preview/deferred: prepared page reaches a useful route',
  play: preparedToUsefulReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${preparingZone}`} />,
};

export const SubjectReturn: Story = {
  parameters: { ...sourcePreviewDocs, __id: 'pages-zones-subject-return-to-route' },
  name: 'Preview/deferred: direct subject returns to the Zone route',
  play: subjectReturnReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}/subjects/${subject}`} />,
};

export const KeyboardNavigation: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: keyboard Zone navigation',
  play: keyboardNavigationReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};

async function typeListFullReady({ canvasElement }: { canvasElement: HTMLElement }) {
  await staticHomeReady({ canvasElement });
  const { member, more } = mountedBooks(canvasElement);
  member.focus();
  await userEvent.tab();
  await expect(more).toHaveFocus();
  await userEvent.keyboard('{Enter}');

  const home = `/${getLocale()}/zones/${zone}`;
  const memberHref = `${home}/subjects/${subject}`;
  await waitFor(() => expect(mountedBooks(canvasElement).member).toHaveAttribute('href', nextWindowMemberHref()));
  expect(within(canvasElement).queryByRole('link', { name: m.home_see_all() })).toBeNull();
  await followZoneHome(canvasElement, async (link) => {
    expect(link).toHaveAttribute('href', home);
    link.focus();
    await userEvent.keyboard('{Enter}');
  });
  await waitFor(() => expect(mountedBooks(canvasElement).member).toHaveAttribute('href', memberHref));
}

export const TypeListFull: Story = {
  parameters: { ...sourcePreviewDocs, __id: 'pages-zones-type-list-full-page-on-route' },
  name: 'Preview/deferred: Continue the native list and return to Zone home',
  play: typeListFullReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};

const tutorial = BOOK_CANDIDATE_ZONE_IDS.admitted;
const tutorialZone = { ...staticHome.zone, id: tutorial, navigation: [{ route: '' }] };
const tutorialDocument: CompositionDocument = {
  root: { props: {} },
  content: [
    { type: 'Heading', props: { id: 'intro', level: 2, text: 'Finding your way' } },
    {
      type: 'Text',
      props: {
        id: 'exercise',
        text: 'Choose a story and a game. Sketch one route through each from memory, then compare the landmarks you drew.',
      },
    },
    {
      type: 'TypeList',
      props: { id: 'novels', title: 'Stories', types: ['schema:Book'], sort: 'name', paged: true, limit: 3 },
    },
    {
      type: 'TypeList',
      props: { id: 'games', title: 'Games', types: ['schema:VideoGame'], sort: 'name', paged: true, limit: 3 },
    },
    {
      type: 'Section',
      props: {
        id: 'notes',
        title: 'Compare your maps',
        children: [
          {
            type: 'Text',
            props: {
              id: 'question',
              text: 'Where did you turn back? Mark the first place you needed a sign or a clue.',
            },
          },
        ],
      },
    },
  ],
};

function prepareTutorial() {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin || url.pathname !== '/v1/zones/' + tutorial + ':readPage')
      return previous(input, init);
    const { target, selection } = (await new Request(input, init).json()) as ZonePageRequest;
    if ('subject' in target) {
      const game = videoGameSubjectResponse(target.subject);
      const book = readBookCandidatePage(tutorial, target);
      const result = game ?? (book.kind === 'page' ? book.response : undefined);
      return result ? Response.json({ ...result, zone: tutorialZone }) : Response.json({}, { status: 404 });
    }
    const books = [
      { id: BOOK_CANDIDATE_SUBJECT_IDS.orchard, labels: { en: 'Salt Beneath the Orchard' } },
      { id: BOOK_CANDIDATE_SUBJECT_IDS.winter, labels: { en: 'The Mapmaker’s Winter' } },
      { id: BOOK_CANDIDATE_SUBJECT_IDS.archive, labels: { en: 'The Archive of Quiet Stars' } },
    ];
    return Response.json({
      ...staticHome,
      zone: tutorialZone,
      document: selectListPage(tutorialDocument, selection),
      classifications: [
        {
          node: 'novels',
          property: 'schema:keywords',
          label: 'Maps',
          scheme: '0193c100-0004-7000-8000-000000000011',
          concept: '0193c100-0004-7000-8000-000000000012',
        },
      ],
      reads: {
        r0: {
          status: 200,
          body: {
            subjects: books
              .slice(0, selection?.filters?.length ? 2 : 3)
              .map((row) => ({ ...row, type: 'schema:Book', summary: null })),
            next: null,
          },
        },
        r1: {
          status: 200,
          body: {
            subjects: videoGameWorks.map(({ id, label }) => ({
              id,
              type: 'schema:VideoGame',
              labels: { en: label },
              summary: null,
            })),
            next: null,
          },
        },
      },
    });
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    release();
  };
}

export const MixedTutorial: Story = {
  parameters: sourcePreviewDocs,
  render: () => <PageStory visitor="Signed Out" path={'/zones/' + tutorial} prepareFixture={prepareTutorial} />,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await main.findByRole('link', { name: 'Maps' }));
    await waitFor(() => {
      const game = main.getByRole('link', { name: 'Paper Comet' });
      const via = new URL((game as HTMLAnchorElement).href).searchParams.get('via');
      expect(parseZoneVisit(via ?? '')?.selection?.filters?.[0]?.node).toBe('novels');
      expect(parseZoneVisit(via ?? '')?.focus).toBe('games.' + videoGameWorks[0]!.id);
    });
    const index = main.getByRole('navigation', { name: m.rwzonespot_on_this_page() });
    await userEvent.click(within(index).getByText(m.rwzonespot_on_this_page()));
    expect(
      within(index)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Finding your way', 'Stories', 'Games', 'Compare your maps']);
  },
};

export const SourceWindowReturn: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: return through a guide and a list window to the original heading',
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
  play: async ({ canvasElement }) => {
    await staticHomeReady({ canvasElement });
    const canvas = within(canvasElement);
    const history = canvasElement.ownerDocument.defaultView!.history;
    const { more } = mountedBooks(canvasElement);
    const memberHref = `/${getLocale()}/zones/${zone}/subjects/${subject}`;
    const nextMember = nextWindowMemberHref();
    more.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(mountedBooks(canvasElement).member).toHaveAttribute('href', nextMember));
    await followZoneMenu(canvasElement, 'Guide', async (link) => {
      expect(link).toHaveAttribute('href', `/${getLocale()}/zones/${zone}/guide`);
      link.focus();
      await userEvent.keyboard('{Enter}');
    });
    await configuredPageReady({ canvasElement });

    history.back();
    await waitFor(() => expect(mountedBooks(canvasElement).member).toHaveAttribute('href', nextMember));
    history.back();
    await waitFor(() => {
      const initial = mountedBooks(canvasElement);
      expect(initial.member).toHaveAttribute('href', memberHref);
      expect(within(initial.region).getByRole('heading', { level: 2 })).toHaveFocus();
    });
    expect(canvas.queryByRole('navigation', { name: m.rwzonespot_on_this_page() })).toBeNull();
  },
};
