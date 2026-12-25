import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { DirectionProvider, useDirection } from '@rezics/ui/shadcn/direction';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { LocaleProvider } from '@rezics/ui/locale';
import { Volume } from '../stories/volume-slider';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Layout/Direction',
  component: DirectionProvider,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof DirectionProvider>;
export default meta;
type Story = StoryObj<typeof meta>;

const Current = () => <p data-testid="direction">Direction: {useDirection()}</p>;

export const Ltr: Story = {
  args: { direction: 'ltr' },
  render: (args) => (
    <DirectionProvider {...args}>
      <div dir="ltr" className="grid max-w-sm gap-2">
        <Current />
        <Label htmlFor="direction-ltr">Shelf name</Label>
        <Input id="direction-ltr" defaultValue="Hard science fiction" />
        <Button>Save</Button>
      </div>
    </DirectionProvider>
  ),
  async play({ canvasElement }) {
    await expect(within(canvasElement).getByTestId('direction')).toHaveTextContent('Direction: ltr');
  },
};

export const Rtl: Story = {
  args: { direction: 'rtl' },
  render: (args) => (
    <DirectionProvider {...args}>
      <div dir="rtl" lang="ar" className="grid max-w-sm gap-2">
        <Current />
        <Label htmlFor="direction-rtl">اسم الرف</Label>
        <Input id="direction-rtl" defaultValue="الخيال العلمي الصلب" />
        <Button>حفظ</Button>
      </div>
    </DirectionProvider>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('direction')).toHaveTextContent('Direction: rtl');
    await expect(canvas.getByRole('textbox', { name: 'اسم الرف' })).toHaveValue('الخيال العلمي الصلب');
  },
};

export const KeyboardFollowsDirection: Story = {
  render: () => (
    <div className="grid max-w-sm gap-6">
      <DirectionProvider direction="ltr">
        <div dir="ltr" lang="en">
          <LocaleProvider locale="en">
            <Volume />
          </LocaleProvider>
        </div>
      </DirectionProvider>
      <DirectionProvider direction="rtl">
        <div dir="rtl" lang="ar">
          <LocaleProvider locale="ar">
            <Volume label="مستوى الصوت" muted="مكتوم" />
          </LocaleProvider>
        </div>
      </DirectionProvider>
    </div>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    // ArrowRight raises the value in left-to-right layouts and lowers it in right-to-left ones.
    const ltr = canvas.getByRole('slider', { name: 'Volume' });
    ltr.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(ltr).toHaveValue('41');
    const rtl = canvas.getByRole('slider', { name: 'مستوى الصوت' });
    rtl.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(rtl).toHaveValue('39');
  },
};
