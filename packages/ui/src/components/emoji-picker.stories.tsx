import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { EmojiPicker } from './emoji-picker';

const meta = {
  title: 'Forms/Emoji Picker',
  component: EmojiPicker,
  tags: ['autodocs'],
  args: {
    locale: 'en',
    labels: {
      search: 'Search emoji',
      skinTone: 'Skin tone',
      loading: 'Loading emoji',
      empty: 'No matching emoji',
      unavailable: 'Emoji are unavailable',
    },
    onSelect: fn(),
  },
  parameters: { layout: 'padded' },
  render: (args, { globals }) => (
    <div className="w-full max-w-sm">
      <EmojiPicker {...args} locale={String(globals.locale ?? args.locale)} />
    </div>
  ),
} satisfies Meta<typeof EmojiPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BrowseAndChoose: Story = {
  async play({ args, canvasElement }) {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('searchbox', { name: args.labels.search })).toBeVisible();
    const [choice] = await canvas.findAllByRole('gridcell');
    await expect(choice).toBeVisible();
    await userEvent.click(choice!);
    await expect(args.onSelect).toHaveBeenCalledWith({ kind: 'emoji', emoji: choice!.textContent?.trim() });
  },
};
