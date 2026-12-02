import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../shadcn/card.tsx';

const meta = {
  title: 'Layout/Card',
  component: Card,
  tags: ['autodocs'],
  args: { size: 'default' },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof Card>;
export default meta;
type Story = StoryObj<typeof meta>;

export const EventSummary: Story = {
  render: (args) => (
    <Card {...args} className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>
          <h2>Reading group</h2>
        </CardTitle>
        <CardDescription>Discuss a translation with other readers.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-muted-foreground">When</dt>
          <dd>First Saturday of the month</dd>
          <dt className="text-muted-foreground">Where</dt>
          <dd>Community library</dd>
        </dl>
      </CardContent>
    </Card>
  ),
  async play({ canvasElement }) {
    const card = canvasElement.querySelector('[data-slot=card]')!;
    const style = getComputedStyle(card);
    await expect(style.boxShadow).toBe('none');
    for (const width of [
      style.borderTopWidth,
      style.borderRightWidth,
      style.borderBottomWidth,
      style.borderLeftWidth,
    ]) {
      await expect(width).toBe('0px');
    }
  },
};
