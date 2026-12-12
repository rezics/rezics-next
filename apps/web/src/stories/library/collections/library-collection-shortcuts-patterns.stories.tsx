import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { LibraryNavigation } from '../../../library/library-nav';
import type { LibraryPinsRead } from '../../../library/pins-read';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { libraryShortcuts, phoneLibrary } from '../navigation';
import { PatternStory } from '../../page';

const meta = {
  title: 'Library/Collections/Collection Destinations',
  id: 'patterns-library-collection-destinations',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Shortcuts({ count }: { count: number }) {
  const pins: LibraryPinsRead = {
    state: 'loaded',
    revision: 1,
    next: count > 8 ? 'next-page' : null,
    pins: Array.from({ length: Math.min(count, 8) }, (_, index) => {
      const id = `story-pin-${index + 1}`;
      return {
        collectionId: id,
        target: { id, title: `Reading list ${index + 1}`, membershipKind: 'curated' as const },
      };
    }),
  };
  return (
    <PatternStory>
      <LibraryNavigation current="tracked" pins={pins} collections={[]} />
    </PatternStory>
  );
}

async function checkShortcuts(canvasElement: HTMLElement, count: number) {
  const surface = await libraryShortcuts(canvasElement, m.library_nav_tracked_entries());
  const viewport = canvasElement.ownerDocument.documentElement;
  await expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.clientWidth);
  const links = within(surface).queryAllByRole('link', { name: /Reading list/ });
  await expect(links).toHaveLength(Math.min(count, 8));
  if (count) await expect(links[0]).toHaveAttribute('href', `/${getLocale()}/collections/story-pin-1`);
  await expect(surface.querySelectorAll('[data-library-pin-shortcuts] a')).toHaveLength(
    Math.min(count, phoneLibrary() ? 3 : 8),
  );
  await expect(within(surface).getByRole('link', { name: m.library_nav_all_collections() })).toBeVisible();
  await expect(within(surface).getByRole('link', { name: m.library_nav_tracked_entries() })).toHaveAttribute(
    'aria-current',
    'page',
  );
}

export const None: Story = {
  render: () => <Shortcuts count={0} />,
  play: async ({ canvasElement }) => checkShortcuts(canvasElement, 0),
};

export const Some: Story = {
  render: () => <Shortcuts count={3} />,
  play: async ({ canvasElement }) => {
    await checkShortcuts(canvasElement, 3);
  },
};

export const Many: Story = {
  render: () => <Shortcuts count={9} />,
  play: async ({ canvasElement }) => {
    await checkShortcuts(canvasElement, 9);
  },
};
