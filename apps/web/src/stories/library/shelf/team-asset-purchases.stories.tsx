import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { TeamPurchasePicker } from '../../../library/team-asset-choices';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';

const purchase = {
  orderId: '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb',
  title: 'Northern railway textures',
  kind: 'asset',
  version: '2.1',
  seats: 6,
  createdAt: '2026-12-10T10:00:00Z',
};
const next = { ...purchase, orderId: '0192f3a0-6c1e-7b2a-9d4e-00000000cccc', seats: 12 };
const previous = { ...purchase, orderId: '0192f3a0-6c1e-7b2a-9d4e-00000000dddd', version: '2.0' };
function Purchases() {
  const [chosen, choose] = useState<string | null>(null);
  return (
    <PatternStory visitor="Signed In" path="/library?assets=1">
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        <h1 className="font-semibold">{m.library_team_link()}</h1>
        <TeamPurchasePicker
          locale={getLocale()}
          onChange={choose}
          read={async ({ before, orderId }) => {
            if (orderId)
              return { orders: [purchase, next, previous].filter((order) => order.orderId === orderId), next: null };
            if (before) return { orders: [previous], next: null };
            return { orders: [purchase, next], next: next.orderId };
          }}
        />
        <Button disabled={!chosen}>{m.library_team_link()}</Button>
      </main>
    </PatternStory>
  );
}
const meta = {
  title: 'Library/Shelf/Team asset purchases',
  id: 'patterns-library-team-asset-purchases',
  component: Purchases,
} satisfies Meta<typeof Purchases>;
export default meta;
export const ChooseLicense: StoryObj<typeof meta> = {};
export const CheckSelection: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const confirm = canvas.getByRole('button', { name: m.library_team_link() });
    await expect(confirm).toBeDisabled();
    await userEvent.click(await canvas.findByRole('button', { name: /Northern railway textures.*12$/ }));
    await expect(confirm).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.collection_workbench_clear_selection() }));
    await expect(confirm).toBeDisabled();
    await userEvent.click(
      await canvas.findByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }),
    );
    await expect(await canvas.findByRole('button', { name: /Northern railway textures.*2.0/ })).toBeVisible();
    await userEvent.click(
      await canvas.findByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 1 })) }),
    );
    await expect(await canvas.findByRole('button', { name: /Northern railway textures.*12$/ })).toBeVisible();
    await expect(confirm).toBeDisabled();
  },
};
