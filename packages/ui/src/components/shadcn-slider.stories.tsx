import type { Meta, StoryObj } from '@storybook/react-vite';
import { Slider as SliderPrimitive } from '@base-ui/react/slider';
import { useId, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Slider } from '@rezics/ui/shadcn/slider';
import { developmentSites } from '../../../../scripts/development-sites';
import { useLocale } from './locale';
import { AvatarZoom } from '../stories/avatar-zoom';
import zoomSource from '../stories/avatar-zoom.tsx?raw';
import { Volume } from '../stories/volume-slider';
import volumeSource from '../stories/volume-slider.tsx?raw';

const meta = {
  title: 'Forms/Slider',
  component: Slider,
  tags: ['autodocs'],
  decorators: [
    (Story, { viewMode }) => (
      <div className={`@container grid place-items-center p-6 font-sans ${viewMode === 'story' ? 'min-h-svh' : ''}`}>
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { include: ['disabled'] },
    docs: {
      description: {
        component:
          'Give `value` or `defaultValue` one entry per thumb. Connect the visible label with `aria-labelledby` and update the readout from `onValueChange`. Match its units with `locale` and `format` on the slider. Use `thumbProps` for custom value text and Base UI parts for distinct thumb names. For a vote with an unrated state and a Clear action, use [RatingInput](./?path=/story/forms-rating--rate-with-one-control).',
      },
    },
  },
} satisfies Meta<typeof Slider>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Zoom an avatar crop',
  args: { disabled: false, step: 10 },
  argTypes: {
    step: {
      control: 'select',
      options: [1, 5, 10, 25],
      description: 'Zoom increment in percentage points. Changing the increment restarts the preview at 150%.',
    },
  },
  render: (args) => <AvatarZoom key={args.step} disabled={args.disabled} step={args.step} />,
  parameters: {
    controls: { include: ['disabled', 'step'] },
    docs: {
      codePanel: true,
      source: { code: zoomSource },
      description: {
        story: `Drag or use the arrow keys to zoom from 100% to 300%. Choose a PNG or JPEG in [Profile](${developmentSites.storybook}/?path=/story/pages-account-settings--profile-workspace) to try the same ten-point steps alongside position controls.`,
      },
    },
  },
};

export const Disabled: Story = {
  name: 'Disabled zoom',
  parameters: { docs: { source: { code: zoomSource } } },
  args: { disabled: true },
  render: AvatarZoom,
};

const seconds = { style: 'unit', unit: 'second', unitDisplay: 'narrow' } as const;

export const Range: Story = {
  name: 'Select a clip interval',
  render: function Clip({ disabled }) {
    const id = useId();
    const { locale } = useLocale();
    const [range, setRange] = useState<readonly number[]>([20, 70]);
    const number = new Intl.NumberFormat(locale, seconds);
    return (
      <div className="grid w-full max-w-sm gap-3">
        <div className="flex justify-between gap-2 text-sm font-medium">
          <span id={id}>Clip selection</span>
          <output aria-hidden="true" className="tabular-nums">
            {range.map(number.format).join(' – ')}
          </output>
        </div>
        <Slider
          aria-labelledby={id}
          disabled={disabled}
          locale={locale}
          format={seconds}
          value={range}
          onValueChange={(next) => {
            if (typeof next !== 'number') setRange(next);
          }}
        />
      </div>
    );
  },
};

export const Vertical: Story = {
  name: 'Vertical volume',
  args: { orientation: 'vertical' },
  render: Volume,
  parameters: { docs: { codePanel: true, source: { code: volumeSource } } },
  async play({ canvasElement, args }) {
    if (args.disabled) return;
    const thumb = within(canvasElement).getByRole('slider', { name: 'Volume' });
    await expect(thumb).toHaveAttribute('aria-orientation', 'vertical');
    thumb.focus();
    await userEvent.keyboard('{ArrowUp}');
    await expect(thumb).toHaveValue('41');
    await userEvent.keyboard('{ArrowDown}');
  },
};

export const NamedSingle: Story = {
  name: 'Announce muted at zero',
  render: Volume,
  parameters: { docs: { codePanel: true, source: { code: volumeSource } } },
  async play({ canvasElement, args }) {
    if (args.disabled) return;
    const canvas = within(canvasElement);
    const input = canvas.getByRole('slider', { name: 'Volume' });
    await expect(input).toHaveAttribute('type', 'range');
    await expect(canvas.getByRole('group')).not.toHaveAttribute('aria-valuetext');
    input.focus();
    await userEvent.keyboard('{End}');
    await expect(input).toHaveValue('100');
    await userEvent.keyboard('{Home}');
    await expect(input).toHaveValue('0');
    await expect(input).toHaveAttribute('aria-valuetext', 'Muted');
    await expect(canvas.getByText('Muted')).toBeVisible();
  },
};

export const NamedRange: Story = {
  name: 'Name both ends with Base UI',
  args: { defaultValue: [20, 70] },
  render: (args, { globals }) => (
    <SliderPrimitive.Root
      {...args}
      locale={String(globals.locale)}
      className="grid w-full max-w-sm gap-3"
      thumbAlignment="edge"
      format={seconds}
    >
      <div className="flex justify-between gap-2 text-sm font-medium">
        <SliderPrimitive.Label>Clip selection</SliderPrimitive.Label>
        <SliderPrimitive.Value aria-hidden="true" className="tabular-nums">
          {(formatted) => formatted.join(' – ')}
        </SliderPrimitive.Value>
      </div>
      <SliderPrimitive.Control className="ui-touch-target relative flex w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track className="h-3 w-full overflow-hidden rounded-4xl bg-muted">
          <SliderPrimitive.Indicator className="h-full bg-primary" />
        </SliderPrimitive.Track>
        {['Clip start', 'Clip end'].map((label, index) => (
          <SliderPrimitive.Thumb
            key={label}
            index={index}
            aria-label={label}
            getAriaValueText={(formatted) => formatted}
            className="size-4 shrink-0 rounded-full border border-primary bg-white shadow-sm ring-ring/50 focus-visible:ring-4 focus-visible:outline-hidden"
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  ),
  async play({ canvasElement, args }) {
    if (args.disabled) return;
    const canvas = within(canvasElement);
    const minimum = canvas.getByRole('slider', { name: 'Clip start' });
    const maximum = canvas.getByRole('slider', { name: 'Clip end' });
    maximum.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(maximum).toHaveValue('69');
    await expect(minimum).toHaveValue('20');
    await userEvent.keyboard('{ArrowRight}');
  },
};
