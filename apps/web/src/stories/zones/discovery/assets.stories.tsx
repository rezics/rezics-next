import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { ZonePreview } from '../preview';

const meta = {
  title: 'Zones/Discovery/Assets',
  id: 'zones-assets',
  component: ZonePreview,
  args: { kind: 'assets' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Find a creative asset by use, file format, compatible tool and licence. This fictional population lives only in the development sample.',
      },
    },
  },
} satisfies Meta<typeof ZonePreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Home: Story = {};
export const Channel: Story = { args: { path: 'catalogue', search: 'channel=blender' } };
export const Props: Story = { args: { path: 'catalogue', search: 'channel=blender&category=props&format=GLB' } };
export const Asset: Story = { args: { path: 'items/harbor-lantern' } };
export const Audio: Story = { args: { path: 'items/brass-chime' } };
export const Particles: Story = { args: { path: 'items/ember-trail' } };
export const Texture: Story = { args: { path: 'items/sea-wall' } };
export const Animation: Story = { args: { path: 'items/moon-moth' } };
export const Saved: Story = { args: { path: 'my-assets' } };
export const Collection: Story = { args: { path: 'sets/night-harbor' } };

export const FilterAndReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () =>
    import.meta.env.DEV ? (
      <PageStory visitor="Signed Out" path="/zones/preview/assets/catalogue?channel=blender&category=props" />
    ) : (
      <ZonePreview kind="assets" path="catalogue" search="channel=blender&category=props" />
    ),
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const canvas = within(canvasElement);
    const lantern = () => canvasElement.querySelector<HTMLAnchorElement>('#entry-list-harbor-lantern');
    const toggle = await canvas.findByRole('button', { name: m.search_filters() });
    const drawer = async () => {
      await userEvent.click(toggle);
      return within(await body.findByRole('dialog', { name: m.search_filters() }));
    };
    const draft = await drawer();
    await userEvent.click(draft.getByRole('checkbox', { name: 'FBX' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(toggle).toHaveFocus());
    const filters = await drawer();
    await expect(filters.getByRole('checkbox', { name: 'FBX' })).not.toBeChecked();
    for (const name of ['FBX', 'GLB']) await userEvent.click(filters.getByRole('checkbox', { name }));
    await userEvent.click(filters.getByRole('button', { name: m.collection_filter_apply() }));
    const chip = (name: string) => canvas.findByRole('link', { name: m.zone_asset_filter_remove({ name }) });
    await chip('GLB');
    await chip('FBX');
    await userEvent.click(lantern()!);
    const versions = within(await canvas.findByRole('navigation', { name: m.zone_asset_versions() }));
    await expect(versions.getByRole('link', { name: /GLB/ })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(await canvas.findByRole('link', { name: m.zone_asset_return() }));
    await waitFor(() => expect(lantern()).toHaveFocus());
    await userEvent.click(await chip('GLB'));
    await waitFor(() => expect(lantern()).toBeNull());
    await expect(await chip('FBX')).toBeVisible();
  },
};
