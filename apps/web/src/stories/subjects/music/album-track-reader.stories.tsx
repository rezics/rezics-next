import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { AlbumContentsStory } from './album-contents';

const meta = {
  title: 'Subjects/Music/Album Contents',
  id: 'pages-catalogue-album-contents-details',
  component: AlbumContentsStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Follow the track order of an album and open the credits for an individual track.',
      },
    },
  },
} satisfies Meta<typeof AlbumContentsStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AdmittedMemberships: Story = { name: 'Tell repeated recordings apart across discs' };
export const MissingConfiguration: Story = {
  name: 'Album contents not configured',
  args: { scenario: 'unconfigured' },
};
export const UnavailableContinuation: Story = {
  name: 'Keep track details open when the next page fails',
  args: { scenario: 'continuation-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const membership = (await canvas.findAllByRole('button', { name: new RegExp(m.album_tracks_inspect()) }))[0]!;
    await userEvent.click(membership);
    const next = await canvas.findByRole('button', { name: visitedPageName('next') });
    await userEvent.click(next);
    await canvas.findByText(m.album_tracks_next_unavailable());
    await expect(canvas.getAllByRole('link', { name: m.album_tracks_open() }).length).toBe(1);
    await expect(canvasElement.querySelector('[data-slot="album-track-inspection"]')).not.toBeNull();
  },
};
export const Withheld: Story = { args: { scenario: 'withheld' } };
