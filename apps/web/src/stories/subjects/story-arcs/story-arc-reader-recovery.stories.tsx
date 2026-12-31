import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages';
import { MangaShowcase } from '../manga/manga-showcase';
import type { ArcInterruption } from '../../../kernel/fake/a-narrative-showcase';

function RecoveryStory({ outcome = 'invalid' }: { outcome?: ArcInterruption | 'member' }) {
  return outcome === 'member' ? <MangaShowcase entry="arc" /> : <MangaShowcase entry="arc" interruption={outcome} />;
}
const meta = {
  title: 'Subjects/Story Arcs/Story Arc Recovery',
  id: 'pages-catalogue-story-arc-recovery',
  component: RecoveryStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Retry a page or inspect a member’s appearances and return to that work.',
      },
    },
  },
} satisfies Meta<typeof RecoveryStory>;
export default meta;
type Story = StoryObj<typeof meta>;
const more: NonNullable<Story['play']> = async ({ canvasElement, args }) => {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
  const reader = within(await canvas.findByRole('region', { name: m.arc_reader_works() }));
  const interrupted = args.outcome === 'unavailable';
  await expect(
    reader.findByRole('button', { name: interrupted ? m.subject_section_retry() : m.arc_reader_discover() }),
  ).resolves.toBeVisible();
  await expect(reader.getAllByRole('button').filter((button) => button.closest('[role="alert"]'))).toHaveLength(1);
  await expect(!!reader.queryByRole('link', { name: /Volume 02/ })).toBe(interrupted);
};
export const RejectedAddressWithFreshDiscovery: Story = { play: more };
export const WithheldRowsWithCurrentSubjectRecovery: Story = { args: { outcome: 'withheld' }, play: more };
export const PriorAdmittedPageAndExactFailedFrontier: Story = { args: { outcome: 'unavailable' }, play: more };
export const SelectedMemberAndFilteredAppearances: Story = {
  args: { outcome: 'member' },
  play: async ({ canvasElement }) => {
    const reader = within(await within(canvasElement).findByRole('region', { name: m.arc_reader_works() }));
    const volume = await reader.findByRole('link', { name: /Volume 03/ });
    const row = within(volume.closest('li')!);
    const characters = row.getByRole('button', { name: m.arc_reader_characters() });
    await userEvent.click(characters);
    await expect(row.findByRole('link', { name: 'Kiri' })).resolves.toBeVisible();
    await expect(row.getAllByRole('button', { name: m.arc_reader_inspect() })[0]).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await userEvent.click(row.getByRole('button', { name: m.arc_reader_back() }));
    await expect(characters).toHaveFocus();
  },
};
