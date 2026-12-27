import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { LibraryNavigation } from '../../../library/workspace/library-nav';
import type { LibraryPinsRead } from '../../../library/workspace/pins-read';
import { m } from '../../../paraglide/messages.js';
import { libraryShortcuts, privateCollectionHref } from '../navigation';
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
    next: null,
    pins: Array.from({ length: count }, (_, index) => {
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
  const shortcuts = within(surface);
  const links = [...surface.querySelectorAll('[data-library-pin] a')];
  await expect(links.filter((link) => !link.closest('details'))).toHaveLength(Math.min(count, 8));
  const more = shortcuts.queryByText(m.library_workspace_more_pins());
  if (count > 8) {
    await userEvent.click(more!);
    await expect(shortcuts.getByRole('link', { name: `Reading list ${count}` })).toHaveAttribute(
      'href',
      privateCollectionHref(`story-pin-${count}`),
    );
  } else await expect(more).toBeNull();
  await expect(shortcuts.queryAllByRole('link', { name: /Reading list/ })).toHaveLength(count);
  await expect(shortcuts.getByRole('link', { name: m.library_nav_all_collections() })).toBeVisible();
  await expect(shortcuts.getByRole('link', { name: m.library_nav_tracked_entries() })).toHaveAttribute(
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
  name: 'Open the ninth pin',
  render: () => <Shortcuts count={9} />,
  play: async ({ canvasElement }) => {
    await checkShortcuts(canvasElement, 9);
  },
};
