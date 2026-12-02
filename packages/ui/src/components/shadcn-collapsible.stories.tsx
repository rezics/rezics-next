import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DisclosureLabels } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Layout/Collapsible',
  component: Collapsible,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof Collapsible>;
export default meta;
type Story = StoryObj<typeof meta>;

const Editions = ({
  heading = '3 editions of Letters to the Breakwater',
  editions = ['Kestrel Press, 1968', 'Estuary Books, 1992', 'Stormglass Press, 2018'],
  ...props
}: { heading?: string; editions?: string[] } & React.ComponentProps<typeof Collapsible>) => (
  <Collapsible className="flex w-80 flex-col gap-2" {...props}>
    <h4 className="text-sm font-medium">{heading}</h4>
    <div className="rounded-xl border px-3 py-2 text-sm">{editions[0]}</div>
    <CollapsibleTrigger render={<Button variant="link" size="sm" className="w-fit" />}>
      <DisclosureLabels moreLabel="Show more" lessLabel="Show less" />
    </CollapsibleTrigger>
    <CollapsibleContent className="flex flex-col gap-2">
      {editions.slice(1).map((edition) => (
        <div key={edition} className="rounded-xl border px-3 py-2 text-sm">
          {edition}
        </div>
      ))}
    </CollapsibleContent>
  </Collapsible>
);

export const Default: Story = {
  render: () => <Editions />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Show more' });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'));
    await expect(trigger).toHaveAccessibleName('Show less');
    await expect(await canvas.findByText('Estuary Books, 1992')).toBeVisible();
    await userEvent.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
  },
};

export const OpenByDefault: Story = {
  render: () => <Editions defaultOpen />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('Stormglass Press, 2018')).toBeVisible();
  },
};

export const KeyboardAndDisabled: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <Editions />
      <Editions disabled heading="No other editions" editions={['Kestrel Press, 1968', 'Not available']} />
    </div>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const [first, second] = canvas.getAllByRole('button', { name: 'Show more' });
    await userEvent.tab();
    await expect(first).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(first).toHaveAttribute('aria-expanded', 'true'));
    await expect(second).toBeDisabled();
  },
};

export const LongAndCjkText: Story = {
  render: () => (
    <Editions
      defaultOpen
      heading="防波堤來信：共 3 個版本，包含繁體中文與日本語（潮止めの手紙）譯本"
      editions={[
        '青潮書房，2021（繁體中文）',
        'Estuary Books, anniversary hardcover edition with an introduction by Mira Vale',
      ]}
    />
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: /^防波堤來信/ })).toBeVisible();
    await expect(canvas.getByText(/^Estuary Books/)).toBeVisible();
  },
};
