import { PageStory } from '../../page';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { setLibraryFollowingStoryMode } from '../../../kernel/fake/library-following-story';

const meta = {
  title: 'Library/Following/Following Kind Navigation',
  id: 'pages-library-following-kind-navigation',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function directory(kind: string, empty = false) {
  setLibraryFollowingStoryMode(empty ? 'none' : 'kind-windows');
  return <PageStory visitor="Signed In" path={'/library/following?kind=' + kind} />;
}

export const EmptyRealm: Story = {
  render: () => directory('realm', true),
};

export const Unavailable: Story = {
  name: 'Invalid saved kind',
  render: () => directory('invalid'),
};

async function crossSparsePage({ canvasElement }: { canvasElement: HTMLElement }, kind: string) {
  const canvas = within(canvasElement);
  const next = await canvas.findByRole('link', { name: (name) => name.startsWith(m.search_window_next()) });
  next.focus();
  await userEvent.keyboard('{Enter}');
  const previous = await canvas.findByRole('link', { name: (name) => name.startsWith(m.search_window_previous()) });
  await expect(previous).toBeVisible();
  await expect(canvas.getByText(m.library_following_page_empty())).toBeVisible();
  await expect(canvas.queryByRole('link', { name: m.library_collections_first_page() })).toBeNull();
  await expect(canvas.getByText(m.following_navigation_more({ kind }))).toBeVisible();
  await expect(canvas.getByRole('link', { name: (name) => name.startsWith(m.search_window_next()) })).toBeVisible();
  const kinds = canvas.getByRole('navigation', { name: m.following_kind_label() });
  const picker = within(kinds).queryByRole('button', { expanded: false });
  if (picker) {
    await userEvent.click(picker);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.following_kind_label(),
    });
    await expect(dialog.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    await userEvent.keyboard('{Escape}');
  } else await expect(kinds.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
}

export const PreviousAvailable: Story = {
  render: () => directory('subject'),
  play: (context) => crossSparsePage(context, m.following_kind_subject()),
};

export const SparseZoneContinuation: Story = {
  render: () => directory('zone'),
  play: (context) => crossSparsePage(context, m.following_kind_zone()),
};
