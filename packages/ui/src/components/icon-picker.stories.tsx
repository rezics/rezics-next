import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookOpen, Heart } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { defineIconCatalogue, IconPicker, type IconSelection } from './icon-picker';

const catalogue = defineIconCatalogue([
  { id: 'lucide:book-open', label: 'Open book', keywords: ['reading'], glyph: <BookOpen /> },
  { id: 'lucide:heart', label: 'Heart', keywords: ['favorite'], glyph: <Heart /> },
]);
type IconId = (typeof catalogue)['options'][number]['id'];

function IconChoicePreview() {
  const [choice, setChoice] = useState<IconSelection<IconId>>();
  return (
    <div className="max-w-xs space-y-3">
      <IconPicker
        catalogue={catalogue}
        labels={{ search: 'Search icons', empty: 'No matching icons' }}
        onSelect={setChoice}
      />
      <div role="status" aria-label="Chosen icon">
        {choice?.id}
      </div>
    </div>
  );
}

const meta = {
  title: 'Forms/Icon Picker',
  component: IconChoicePreview,
} satisfies Meta<typeof IconChoicePreview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PickLocalIcon: Story = {
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const search = canvas.getByRole('combobox', { name: 'Search icons' });
    await userEvent.type(search, 'favorite');
    await expect(canvas.getByRole('option', { name: 'Heart' })).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(canvas.getByRole('status', { name: 'Chosen icon' })).toHaveTextContent('lucide:heart');
    await userEvent.clear(search);
    await userEvent.type(search, '<svg>');
    await expect(canvas.getByText('No matching icons')).toBeVisible();
  },
};
