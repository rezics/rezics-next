import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { AlbumContentsStory } from './album-contents';

const meta = {
  title: 'Subjects/Music/Album Contents Recovery',
  id: 'pages-catalogue-album-contents-recovery',
  tags: ['!dev', 'interaction'],
  component: AlbumContentsStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof AlbumContentsStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PreviousAndStart: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.work_parts_more() }));
    const previous = await canvas.findByRole('button', { name: m.album_tracks_previous() });
    await expect(previous).toBeEnabled();
    await userEvent.click(previous);
    await expect(canvas.getAllByRole('button', { name: new RegExp(m.album_tracks_inspect()) }).length).toBe(3);
    await userEvent.click(canvas.getByRole('button', { name: m.work_parts_restart() }));
    await expect(canvas.getAllByRole('button', { name: new RegExp(m.album_tracks_inspect()) }).length).toBe(3);
  },
};

export const WithheldWindowCanRecoverFromCurrentAlbum: Story = {
  args: { scenario: 'withheld' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.album_tracks_withheld());
    await expect(canvas.queryAllByRole('listitem')).toHaveLength(0);
    await expect(canvas.getByRole('link', { name: m.album_tracks_subject_recovery() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.work_parts_restart() })).toBeEnabled();
  },
};
