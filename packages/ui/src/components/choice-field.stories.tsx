import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { ChoiceField } from '@rezics/ui/choice-field';
import { dismissed, settled, withSurface } from '../stories/support';

const meta = {
  title: 'Forms/Choice Field',
  component: ChoiceField,
  decorators: [withSurface],
  args: {
    name: 'edition',
    label: 'Edition',
    required: true,
    items: [
      { value: '', label: 'Choose an edition' },
      { value: 'first', label: 'First edition' },
      { value: 'annotated', lang: 'ja', label: '星図と旅人の物語　増補改訂版（挿絵と著者による詳細な解説付き）' },
      { value: 'proof', label: 'Proof copy', disabled: true },
    ],
  },
  render: (args) => (
    <form aria-label="Reading preferences" className="max-w-xs">
      <ChoiceField {...args} />
    </form>
  ),
} satisfies Meta<typeof ChoiceField>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Translated: Story = { args: { defaultValue: 'annotated' } };

export const RequiredChoice: Story = {
  tags: ['!dev', 'interaction'],
  async play({ canvas }) {
    const form = canvas.getByRole<HTMLFormElement>('form');
    const field = canvas.getByRole('combobox', { name: 'Edition' });
    await expect(new FormData(form).getAll('edition')).toEqual(['']);
    await expect(form.checkValidity()).toBe(false);
    await userEvent.click(field);
    const list = await settled(await screen.findByRole('listbox'));
    await userEvent.click(within(list).getByRole('option', { name: 'First edition' }));
    await dismissed(list);
    await expect(form.checkValidity()).toBe(true);
    await expect(new FormData(form).getAll('edition')).toEqual(['first']);
    await expect(field).toHaveFocus();
    form.reset();
    await waitFor(() => expect(field).toHaveTextContent('Choose an edition'));
    await expect(new FormData(form).getAll('edition')).toEqual(['']);
    await expect(form.checkValidity()).toBe(false);
  },
};
