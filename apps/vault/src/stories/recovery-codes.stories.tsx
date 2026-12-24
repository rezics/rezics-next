import type { Meta } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { items } from '../messages';
import { VaultPreview, openItem, type Story } from './preview';

export default { title: 'Items/Recovery codes', component: VaultPreview } satisfies Meta<typeof VaultPreview>;

export const SpentRecoveryCode: Story = { name: 'Mail codes after one use', play: openItem(/^Mail recovery codes/) };

export const AllCodesUsed: Story = {
  name: 'All mail codes used',
  play: async (context) => {
    await SpentRecoveryCode.play!(context);
    const { canvas, userEvent } = context;
    const mark = { name: items.spend };
    await userEvent.click((await canvas.findAllByRole('button', mark))[0]!);
    await userEvent.click(await canvas.findByRole('button', mark));
    await expect(await canvas.findByText(items.exhausted)).toBeVisible();
    await expect(canvas.queryByRole('button', mark)).toBeNull();
  },
};
