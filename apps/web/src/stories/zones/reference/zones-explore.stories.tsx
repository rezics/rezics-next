import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { exploreZonePreviewPath } from '../../../kernel/fake/zone-explore';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Zones/Reference/Explore Prototype',
  id: 'pages-community-zones-explore',
  tags: ['!dev'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Historical prototype of the combined Zone and Realm directory.' } },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={exploreZonePreviewPath} />,
};

export const SectionReturn: Story = {
  name: 'Return from a section’s More link without using the index',
  globals: { locale: 'en' },
  render: () => <PageStory visitor="Signed Out" path={exploreZonePreviewPath} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const name = 'Find a community';
    const section = await view.findByRole('region', { name });
    const more = within(section).getByRole('link', { name: `${m.library_more()} ${name}` });
    expect(more).toHaveAttribute('href', `/en${exploreZonePreviewPath}/communities`);
    more.focus();
    await userEvent.keyboard('{Enter}');
    await view.findByRole('heading', { level: 1, name });
    expect(view.queryByRole('navigation', { name: m.rwzonespot_on_this_page() })).toBeNull();
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(view.getByRole('heading', { level: 2, name })).toHaveFocus());
  },
};
