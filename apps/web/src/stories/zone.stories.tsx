import { slug } from '@rezics/definitions/slug';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  staticZoneGuideFake as staticGuide,
  staticZoneHomeFake as staticHome,
  staticZoneOwnerFake as staticOwnerHome,
} from '../zones/static-fakes';
import staticSubject from '../kernel/recorded/subject.json';
import { PageStory, pageReady } from './page';
import { followZoneHome, followZoneMenu } from './zone-navigation';

const zone = staticHome.zone.id;
const privateZone = staticOwnerHome.zone.id;
const subject = staticSubject.subject.id;
const hiddenZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02';
const unavailableZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e05';

const withinBudgetZone = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03';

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
  const member = within(list).getByRole('link', {
    name: `${staticSubject.subject.labels[getLocale()]} — ${m.catalogue_context_new_tab()}`,
  });
  const more = books.getByRole('link', { name: m.library_more() });
  return { region, member, more };
}

function booksWindowHref() {
  return `/${getLocale()}/zones/${zone}?${new URLSearchParams({ cursor: staticHome.reads.r0.body.next })}`;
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
  const globalSubject = await view.findByRole('link', { name: staticSubject.subject.labels[getLocale()] });
  expect(globalSubject).toHaveAttribute(
    'href',
    `/${getLocale()}/subjects/${subject}/${slug(staticSubject.subject.labels.en)}`,
  );
  expect(globalSubject).not.toHaveAttribute('target', '_blank');

  // A routed Zone already displays the native list. Only its cursor advances the window.
  const { region, member, more } = await waitFor(() => mountedBooks(canvasElement));
  expect(region).toHaveAttribute('data-slot', 'type-list');
  expect(within(region).queryByRole('link', { name: m.home_see_all() })).toBeNull();
  expect(member).toHaveAttribute('href', `/${getLocale()}/zones/${zone}/subjects/${subject}`);
  expect(member).toHaveAttribute('target', '_blank');
  expect(member).toHaveAttribute('rel', 'noopener noreferrer');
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
  name: 'Preview/deferred: source-backed TypeList home',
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
  name: 'Preview/deferred: configured page fixture',
  play: configuredPageReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}/guide`} />,
};

export const AlternateAppearance: Story = {
  parameters: { ...sourcePreviewDocs, __id: 'pages-zones-alternate-appearance-preset' },
  name: 'Preview/deferred: configured page appearance',
  play: configuredAppearanceReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}/guide`} />,
};

export const Preparing: Story = {
  parameters: { __id: 'pages-zones-preparing-page-continues-in-the-browser' },
  name: 'Unknown configured route',
  play: unknownZoneReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}/not-configured`} />,
};

export const Unavailable: Story = {
  parameters: { __id: 'pages-zones-preparing-page-waits-for-the-kernel' },
  name: 'Unavailable read',
  play: unavailableReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${unavailableZone}`} />,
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
  render: () => <PageStory visitor="Signed Out" path={`/zones/${withinBudgetZone}`} />,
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
  const via = new URLSearchParams({ via: booksWindowHref() });
  await waitFor(() => expect(mountedBooks(canvasElement).member).toHaveAttribute('href', `${memberHref}?${via}`));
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

export const SourceWindowReturn: Story = {
  parameters: sourcePreviewDocs,
  globals: { locale: 'zh-Hant' },
  name: 'Preview/deferred: return through a guide and a list window to the original heading',
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
  play: async ({ canvasElement }) => {
    await staticHomeReady({ canvasElement });
    const canvas = within(canvasElement);
    const history = canvasElement.ownerDocument.defaultView!.history;
    const { more } = mountedBooks(canvasElement);
    const memberHref = `/${getLocale()}/zones/${zone}/subjects/${subject}`;
    const nextMember = `${memberHref}?${new URLSearchParams({ via: booksWindowHref() })}`;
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

export const HomeLocales: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: source-backed home in every launch locale',
  play: staticHomeReady,
  globals: { locale: 'zh-Hant' },
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};

export const HomeDe: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: source-backed home in German',
  globals: { locale: 'de' },
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};
export const HomeJa: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: source-backed home in Japanese',
  globals: { locale: 'ja' },
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};
export const HomeKo: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: source-backed home in Korean',
  globals: { locale: 'ko' },
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};
export const HomeFr: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: source-backed home in French',
  globals: { locale: 'fr' },
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};
export const HomeEs: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: source-backed home in Spanish',
  globals: { locale: 'es' },
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};
export const HomeZhHans: Story = {
  parameters: sourcePreviewDocs,
  name: 'Preview/deferred: source-backed home in Simplified Chinese',
  globals: { locale: 'zh-Hans' },
  play: staticHomeReady,
  render: () => <PageStory visitor="Signed Out" path={`/zones/${zone}`} />,
};
