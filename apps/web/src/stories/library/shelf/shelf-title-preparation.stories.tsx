import { useRef, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ShelfOrderPreparation } from '../../../library/shelf/shelf-order-preparation';

const meta = {
  title: 'Library/Entries/Title Preparation',
  id: 'patterns-library-title-preparation',
  component: ShelfOrderPreparation,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof ShelfOrderPreparation>;
export default meta;
type Story = StoryObj<typeof meta>;

const preparation = {
  order: 'title',
  isCurrent: () => true,
  prepare: async () => ({ installation: 'pending', prepared: 100 }),
  refresh: async () => {},
} satisfies React.ComponentProps<typeof ShelfOrderPreparation>;

export const Preparing: Story = {
  args: preparation,
  render: function Preparation(args) {
    const [ready, setReady] = useState(false);
    const keys = useRef(new Set<string>());
    return ready ? (
      <p role="status">A Garden for the Rain</p>
    ) : (
      <ShelfOrderPreparation
        {...args}
        prepare={async (key) => {
          keys.current.add(key);
          return keys.current.size < 3
            ? { installation: 'pending', prepared: 0 }
            : { installation: 'installed', prepared: 42 };
        }}
        refresh={async () => setReady(true)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_title_prepare_start() }));
    await expect(await canvas.findByText('A Garden for the Rain')).toBeVisible();
  },
};

export const Score: Story = {
  args: { ...preparation, order: 'personalScore' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_score_prepare_start() }));
    await expect(await canvas.findByRole('button', { name: m.library_title_prepare_next() })).toBeVisible();
    await expect(canvas.getByText(m.library_shelf_prepare_progress({ step: 8, prepared: 100 }))).toBeVisible();
  },
};
