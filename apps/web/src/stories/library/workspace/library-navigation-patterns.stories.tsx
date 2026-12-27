import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { LibraryNavigation } from '../../../library/workspace/library-nav';
import { PersonalLibraryPage } from '../../../library/shelf/entries-page';
import { shelfExamples } from '../continue/example';
import type { LibraryPinsRead } from '../../../library/workspace/pins-read';
import { libraryShortcuts, openLibraryMenu, privateCollectionHref } from '../navigation';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import collectionRecording from '../../../kernel/recorded/library-collection.json';

const meta = {
  title: 'Library/Shelf/Navigation',
  id: 'patterns-library-navigation',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const destinations = [
  { id: 'story-everything', membershipKind: 'dynamic' as const, builtinKind: 'everything', title: null },
  { id: 'story-reading', membershipKind: 'dynamic' as const, builtinKind: 'state', title: 'Reading now' },
  { id: 'story-liked', membershipKind: 'dynamic' as const, builtinKind: 'liked', title: null },
];
const prefix = 'Collected journeys through the illustrated archive — annotated international reading edition — ';
const unbrokenTitle = 'UnbrokenCollectionTitle'.repeat(16);
const selectedCollection = {
  ...collectionRecording.collection,
  title: `${prefix}Volume nine: ${collectionRecording.collection.title}`,
};
const pins: Extract<LibraryPinsRead, { state: 'loaded' }> = {
  state: 'loaded',
  revision: 4,
  next: null,
  pins: [
    ...Array.from({ length: 8 }, (_, index) => ({
      collectionId: `story-pinned-${index + 1}`,
      target:
        index === 5
          ? null
          : {
              id: `story-pinned-${index + 1}`,
              title: index === 2 ? unbrokenTitle : `${prefix}Volume ${index + 1}`,
              membershipKind: 'curated' as const,
            },
    })),
    { collectionId: selectedCollection.id, target: selectedCollection },
  ],
};

export const SelectorOpen: Story = {
  name: 'Pinned and other Collections',
  render: () => (
    <PatternStory visitor="Signed In" path="/library">
      <AppShell>
        <PersonalLibraryPage
          locale={getLocale()}
          page={{ signedIn: true, entries: [], next: null }}
          display={{ layout: 'grid', size: 'm' }}
          continueState={{ state: 'loaded', entries: shelfExamples, next: null }}
          acceptedNavigation={{ pins, collections: destinations.map((row) => ({ ...row, curator: null })) }}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const shortcuts = await libraryShortcuts(canvasElement, m.library_nav_tracked_entries());
    const menu = within(shortcuts);
    const reading = menu.getByRole('link', { name: 'Reading now' });
    await expect(reading).toHaveAttribute('href', privateCollectionHref('story-reading'));
    await expect(reading.closest('[data-library-pin-shortcuts]')).toBeNull();
    const pinList = within(shortcuts.querySelector<HTMLElement>('[data-library-pin-shortcuts]')!);
    await userEvent.click(pinList.getByText(m.library_workspace_more_pins()));
    for (const pin of pins.pins) {
      if (!pin.target) continue;
      const title = pin.target.title!;
      const link = pinList.getByRole('link', { name: (name) => name.startsWith(title) });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', privateCollectionHref(pin.collectionId));
      await expect(link).toHaveTextContent(title);
    }
    for (const label of [m.library_dynamic_everything(), m.library_dynamic_liked(), m.library_nav_all_collections()]) {
      const link = menu.getByRole('link', { name: label });
      await expect(link).toBeVisible();
    }
    const unavailable = shortcuts.querySelector('[data-library-destination="story-pinned-6"]')!;
    await expect(unavailable).toHaveTextContent(m.library_pin_unavailable());
    await expect(unavailable.querySelector('a, button, [tabindex]')).toBeNull();
    const selected = menu.getByRole('link', { name: m.library_nav_tracked_entries(), current: 'page' });
    selected.scrollIntoView({ block: 'nearest' });
    await expect(selected).toBeVisible();
    const hrefs = [...shortcuts.querySelectorAll<HTMLAnchorElement>('[data-library-destination] a')].map(
      (link) => link.href,
    );
    await expect(new Set(hrefs).size).toBe(hrefs.length);
  },
};

export const SelectedCollectionSelector: Story = {
  name: 'Current ninth pin, complete title and keyboard focus',
  render: () => (
    <PatternStory>
      <LibraryNavigation current={{ collectionId: selectedCollection.id }} pins={pins} collections={destinations} />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const selector = await within(canvasElement).findByRole('button', {
      name: `${selectedCollection.title} ${m.library_nav_selector()}`,
    });
    await expect(selector).toBeVisible();
    await expect(selector).toHaveTextContent(selectedCollection.title);
    const surface = await openLibraryMenu(canvasElement, selectedCollection.title);
    const destination = within(surface).getByRole('link', {
      name: (name) => name.startsWith(selectedCollection.title),
      current: 'page',
    });
    destination.scrollIntoView({ block: 'nearest' });
    await waitFor(() => expect(destination).toBeVisible());
    await expect(destination).toHaveAttribute(
      'href',
      `/${getLocale()}/collections/${encodeURIComponent(selectedCollection.id)}`,
    );
    await expect(destination.closest('details')).toHaveAttribute('open');
    destination.focus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(selector).toHaveFocus());
    await expect(selector).toHaveAccessibleName(`${selectedCollection.title} ${m.library_nav_selector()}`);
    await waitFor(() => expect(surface).not.toBeInTheDocument());
  },
};

export const UnavailableCurrentDestination: Story = {
  render: () => (
    <PatternStory>
      <LibraryNavigation current={{ collectionId: 'story-pinned-6' }} pins={pins} collections={destinations} />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const selector = await within(canvasElement).findByRole('button', {
      name: `${m.library_pin_unavailable()} ${m.library_nav_selector()}`,
    });
    await userEvent.click(selector);
    const surface = await within(document.body).findByRole('dialog', { name: m.library_nav_selector() });
    await waitFor(() => expect(surface).toBeVisible());
    const row = surface.querySelector<HTMLElement>('[data-library-destination="story-pinned-6"]')!;
    row.scrollIntoView({ block: 'nearest' });
    await expect(row).toHaveTextContent(m.library_pin_unavailable());
    await expect(within(row).getByText('story-pinned-6', { exact: true })).toBeVisible();
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toHaveAttribute('aria-disabled', 'true');
    await expect(row.querySelector('a, button, [tabindex]')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(selector).toHaveFocus());
  },
};

export const DestinationReadStates: Story = {
  name: 'Empty, preparing and unavailable destination reads',
  render: () => (
    <PatternStory>
      <section aria-label="Empty pins">
        <LibraryNavigation
          current="tracked"
          pins={{ state: 'loaded', revision: 0, next: null, pins: [] }}
          collections={[]}
        />
      </section>
      <section aria-label="Preparing destinations">
        <LibraryNavigation
          current="tracked"
          pins={{ state: 'preparing' }}
          collections={[]}
          collectionsState="preparing"
        />
      </section>
      <section aria-label="Unavailable destinations">
        <LibraryNavigation
          current="tracked"
          pins={{ state: 'unavailable' }}
          collections={[]}
          collectionsState="denied"
        />
      </section>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(await canvas.findByRole('region', { name: 'Empty pins' })).queryByRole('status')).toBeNull();
    await expect(
      within(canvas.getByRole('region', { name: 'Preparing destinations' })).getByRole('status'),
    ).toHaveTextContent(m.library_navigation_loading());
    const unavailable = within(canvas.getByRole('region', { name: 'Unavailable destinations' }));
    await expect(unavailable.getByRole('status')).toHaveTextContent(m.library_pin_read_failed());
    const region = canvas.getByRole('region', { name: 'Unavailable destinations' });
    const links = within(await libraryShortcuts(region, m.library_nav_tracked_entries()));
    await expect(links.getByRole('link', { name: m.library_nav_all_collections() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/collections`,
    );
  },
};
