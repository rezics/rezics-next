import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory, pageReady } from '../page';
import { prepareDirectories } from './browse-directories';

const meta = {
  title: 'Discover/Browse by Type',
  parameters: { layout: 'fullscreen' },
  render: () => <PageStory visitor="Signed In" path="/discover" prepareFixture={prepareDirectories} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await view.findByRole('heading', { name: m.discover_by_type() });
    await expect(view.getByRole('link', { name: m.rw_home_books() })).toHaveAttribute('href', `/${getLocale()}/books`);
    await expect(view.getByRole('link', { name: m.discover_games() })).toHaveAttribute(
      'href',
      `/${getLocale()}/search?type=schema%3AVideoGame`,
    );
    for (const [discover, name, path] of [
      [m.discover_zones(), m.discover_zone_directory(), '/zones'],
      [m.discover_realms(), m.discover_realm_directory(), '/realms/directory'],
    ] as const) {
      await expect(view.getByRole('link', { name: discover })).toHaveAttribute('href', '/' + getLocale() + path);
      await expect(view.getByRole('link', { name })).toHaveAttribute('href', '/' + getLocale() + path + '?view=all');
    }
    await expect(view.getByRole('link', { name: m.discover_video_creators() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/${getLocale()}/search?type=schema%3APerson&`),
    );
  },
};

export const Guest: Story = {
  render: () => <PageStory visitor="Signed Out" path="/discover" prepareFixture={prepareDirectories} />,
};
