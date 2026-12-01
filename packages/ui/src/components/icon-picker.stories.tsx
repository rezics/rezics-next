import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookOpen, Compass, Heart, MapPin, Moon, Pencil, Star, Sun } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { defineIconCatalogue, IconPicker, type IconSelection } from './icon-picker';
import { iconPickerPagination } from './icon-picker-messages';
import { uiCopyLocale } from '../i18n/copy';
import { withSurface } from '../stories/support';

const catalogue = defineIconCatalogue([
  { id: 'lucide:book-open', label: 'Open book', keywords: ['reading'], glyph: <BookOpen /> },
  { id: 'lucide:heart', label: 'Heart', keywords: ['favorite'], glyph: <Heart /> },
]);
const motifs = [
  { label: 'Compass', glyph: <Compass /> },
  { label: 'Map pin', glyph: <MapPin /> },
  { label: 'Moon', glyph: <Moon /> },
  { label: 'Pencil', glyph: <Pencil /> },
  { label: 'Star', glyph: <Star /> },
  { label: 'Sun', glyph: <Sun /> },
];
const catalogueSize = 260;
const largeCatalogue = defineIconCatalogue([
  ...catalogue.options,
  ...Array.from({ length: catalogueSize - catalogue.options.length }, (_, index) => {
    const number = index + 1;
    const motif = motifs[index % motifs.length]!;
    return {
      id: `fixture:${number}`,
      label: number === 258 ? 'Orbital illustration for a field journal' : `${motif.label} emblem ${number}`,
      keywords: number === 258 ? ['cobalt-orbit'] : [],
      glyph: motif.glyph,
    };
  }),
]);

function IconChoicePreview({ large = false }: { large?: boolean }) {
  const [choice, setChoice] = useState<IconSelection<string>>();
  return (
    <div className="max-w-xs space-y-3">
      <IconPicker
        catalogue={large ? largeCatalogue : catalogue}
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
  decorators: [withSurface],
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

export const LargeCatalogue: Story = {
  name: `${catalogueSize} icons`,
  args: { large: true },
  async play({ canvasElement, globals }) {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('option')).toHaveLength(24);
    await expect(
      canvas.getByRole('button', { name: iconPickerPagination[uiCopyLocale(globals.locale)][1] }),
    ).toBeEnabled();
  },
};

export const LargeCatalogueSearch: Story = {
  ...LargeCatalogue,
  name: 'Large icon catalogue navigation and search',
  tags: ['!dev'],
  async play({ canvasElement, globals }) {
    const canvas = within(canvasElement);
    const search = canvas.getByRole('combobox', { name: 'Search icons' });
    await userEvent.click(canvas.getByRole('button', { name: iconPickerPagination[uiCopyLocale(globals.locale)][1] }));
    await expect(search).toHaveFocus();
    await expect(canvas.getAllByRole('option')).toHaveLength(24);
    await expect(canvas.queryByRole('option', { name: 'Open book' })).toBeNull();
    await userEvent.type(search, 'cobalt-orbit');
    const result = await canvas.findByRole('option', { name: 'Orbital illustration for a field journal' });
    await expect(result).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(canvas.getByRole('status', { name: 'Chosen icon' })).toHaveTextContent('fixture:258');
  },
};
