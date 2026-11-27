import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { getLocale } from '../paraglide/runtime.js';
import { exploreZonePreviewPath } from '../kernel/fake/zone-explore';
import { PageStory, pageReady } from './page';

const meta = {
  title: 'Community/Zones/Explore',
  id: 'pages-community-zones-explore',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={exploreZonePreviewPath} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    const home = '/' + getLocale() + exploreZonePreviewPath;
    const zoneContent = () => {
      const surface = canvasElement.querySelector<HTMLElement>('[data-zone-page]');
      if (!surface) throw new Error('Missing Zone document');
      return within(surface);
    };
    const follow = async (path: string) => {
      const link = (await view.findAllByRole('link')).find((item) => item.getAttribute('href') === path);
      if (!link) throw new Error('Missing Explore route ' + path);
      await userEvent.click(link);
    };
    expect(canvasElement.querySelector('[data-zone-page] form')).toBeNull();
    await expect(await zoneContent().findByRole('link', { name: /Realm/ })).toBeVisible();
    const communitySection = canvasElement.querySelector<HTMLElement>('[aria-labelledby="section-communities"]');
    if (!communitySection) throw new Error('Missing community section');
    const more = (await within(communitySection).findAllByRole('link')).find(
      (item) => item.getAttribute('href') === home + '/communities',
    );
    if (!more) throw new Error('Missing the configured community continuation');
    await userEvent.click(more);
    await expect(await zoneContent().findByRole('link', { name: /Realm/ })).toHaveAttribute(
      'href',
      '/' + getLocale() + '/realms',
    );
    await follow(home);
    expect(canvasElement.querySelector('[data-zone-page] form')).toBeNull();
    await expect(await zoneContent().findByRole('link', { name: /Realm/ })).toBeVisible();
  },
};
