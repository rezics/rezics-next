import { sampleImageFile } from '../../../../../../fixtures/storybook/images';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';

const meta = {
  title: 'Catalogue/Files and Evidence/Texture joins',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

// A pond background with an unfinished left edge. The four corners have distinct decoded colours.
export const Pond: StoryObj<typeof meta> = {
  name: 'Cross a transparent edge at 1:1',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=image" />,
  play: async ({ canvas }) => {
    const file = await canvas.findByLabelText(m.asset_tool_file(), {}, { timeout: 15_000 });
    await userEvent.upload(file, await sampleImageFile('pond.png'));
    await canvas.findByText('512 × 512 px', {}, { timeout: 15_000 });
    await chooseSelectOptionByName(canvas.getByRole('combobox', { name: m.asset_media_view() }), m.asset_media_tiles());
    await userEvent.click(canvas.getByRole('button', { name: m.asset_media_joins() }));
    const inspector = canvas.getByRole('group', { name: m.asset_media_inspect() });
    await expect(inspector).toHaveFocus();
    await expect(canvas.getByText('100%')).toBeVisible();
    await userEvent.keyboard('{ArrowLeft}');
    await canvas.findByText('(511, 0) RGBA 255 204 51 255');
    await userEvent.keyboard('{ArrowUp}');
    await canvas.findByText('(511, 511) RGBA 0 0 0 255');
    await userEvent.keyboard('{ArrowRight}');
    await canvas.findByText('(0, 511) RGBA 0 255 255 128');
    await userEvent.keyboard('{ArrowDown}');
    await canvas.findByText('(0, 0) RGBA 0 0 0 0');
    inspector.scrollIntoView({ block: 'center' });
  },
};
