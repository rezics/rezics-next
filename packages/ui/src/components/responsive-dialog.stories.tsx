import { useRef, useState, type ComponentProps } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '../shadcn/button';
import { Field, FieldLabel } from '../shadcn/field';
import { Input } from '../shadcn/input';
import { RadioGroup, RadioGroupItem } from '../shadcn/radio-group';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '../shadcn/textarea';
import { dismissed, settled } from '../stories/support';
import { ResponsiveDialog } from './responsive-dialog';

const kindItems = [{ value: 'print', label: 'Print' }];
const statusItems = [{ value: 'owned', label: 'Owned' }];

type FilterReviewArgs = ComponentProps<typeof ResponsiveDialog> & {
  title: string;
  description: string;
  onApply: (minimum: number, scope: string) => void;
};

function FilterReview({
  open: initiallyOpen,
  onOpenChange,
  onOpenChangeComplete,
  onApply,
  ...labels
}: FilterReviewArgs) {
  const [open, setOpen] = useState(initiallyOpen);
  const [minimum, setMinimum] = useState('100');
  const launcher = useRef<HTMLButtonElement>(null);
  const changeOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
  };

  return (
    <main className="min-h-dvh p-6">
      <Button ref={launcher} onClick={() => changeOpen(true)}>
        Open filter review
      </Button>
      <ResponsiveDialog
        {...labels}
        open={open}
        onOpenChange={changeOpen}
        onOpenChangeComplete={onOpenChangeComplete}
        finalFocus={() => launcher.current ?? false}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onApply(Number(minimum), String(new FormData(event.currentTarget).get('scope')));
            changeOpen(false);
          }}
          className="grid gap-4"
        >
          <Field>
            <FieldLabel htmlFor="filter-minimum">Minimum word count</FieldLabel>
            <Input
              id="filter-minimum"
              name="range.from.schema:wordCount"
              type="number"
              min={0}
              required
              value={minimum}
              onChange={(event) => setMinimum(event.currentTarget.value)}
            />
          </Field>
          <RadioGroup aria-label="Language" name="scope" required>
            <label className="flex min-h-11 items-center gap-2">
              <RadioGroupItem value="all" />
              All languages
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <RadioGroupItem value="current" />
              Current language
            </label>
          </RadioGroup>
          <Button type="submit">Apply filters</Button>
        </form>
      </ResponsiveDialog>
    </main>
  );
}

const meta = {
  title: 'Overlays/Responsive Dialog',
  component: ResponsiveDialog,
  render: (args) => <FilterReview key={String(args.open)} {...args} />,
  args: {
    open: true,
    title: 'Collection filters',
    description: 'Edit the current choices, then apply or cancel to return to the Collection.',
    closeLabel: 'Cancel',
    children: null,
    finalFocus: () => false,
    onOpenChange: fn<FilterReviewArgs['onOpenChange']>().mockName('onOpenChange'),
    onOpenChangeComplete: fn<NonNullable<FilterReviewArgs['onOpenChangeComplete']>>().mockName('onOpenChangeComplete'),
    onApply: fn<FilterReviewArgs['onApply']>().mockName('onApply'),
  },
  argTypes: {
    open: { control: 'boolean', description: 'Starting open state in this example.' },
    title: { control: 'text', description: 'Visible title and accessible dialog name.' },
    description: { control: 'text', description: 'Explains the task inside the dialog.' },
    closeLabel: { control: 'text', description: 'Accessible name for the close affordance.' },
    onOpenChange: { control: false, description: 'Receives close and open requests.' },
    onOpenChangeComplete: {
      control: false,
      description: 'Receives the state after the current shell finishes its transition.',
    },
    onApply: { control: false, description: 'The example host receives the submitted minimum word count.' },
  },
  parameters: {
    layout: 'fullscreen',
    controls: { include: ['open', 'title', 'description', 'closeLabel'] },
    docs: { story: { inline: false, iframeHeight: 420 } },
  },
} satisfies Meta<FilterReviewArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Draft: Story = {};

export const ReopenDraftAndApply: Story = {
  ...Draft,
  tags: ['!dev', 'interaction'],
  async play({ canvas, args }) {
    const dialog = await settled(await screen.findByRole('dialog', { name: args.title }));
    const input = within(dialog).getByRole('spinbutton', { name: 'Minimum word count' });
    await expect(input).toHaveValue(100);
    await userEvent.clear(input);
    await userEvent.type(input, '250');
    await expect(input).toHaveValue(250);
    await expect(within(dialog).getByRole('radio', { name: 'All languages' })).not.toBeChecked();
    await userEvent.tab();
    await expect(within(dialog).getByRole('radio', { name: 'All languages' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(within(dialog).getByRole('radio', { name: 'Current language' })).toBeChecked();
    await userEvent.keyboard('{Escape}');
    await dismissed(dialog);
    const launcher = canvas.getByRole('button', { name: 'Open filter review' });
    await waitFor(() => expect(launcher).toHaveFocus());
    await expect(args.onApply).not.toHaveBeenCalled();

    await userEvent.keyboard('{Enter}');
    const reopened = await settled(await screen.findByRole('dialog', { name: args.title }));
    await expect(within(reopened).getByRole('spinbutton', { name: 'Minimum word count' })).toHaveValue(250);
    await expect(within(reopened).getByRole('radio', { name: 'Current language' })).toBeChecked();
    await userEvent.click(within(reopened).getByRole('button', { name: 'Apply filters' }));
    await dismissed(reopened);
    await waitFor(() => expect(launcher).toHaveFocus());
    await expect(args.onApply).toHaveBeenCalledTimes(1);
    await expect(args.onApply).toHaveBeenCalledWith(250, 'current');
    await expect(args.onOpenChange).toHaveBeenNthCalledWith(1, false);
    await expect(args.onOpenChange).toHaveBeenNthCalledWith(2, true);
    await expect(args.onOpenChange).toHaveBeenNthCalledWith(3, false);
  },
};

function LongCopyEditor() {
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState('Reading room, upper shelf');
  const [note, setNote] = useState(
    'A note with several paragraphs.\n\nKeep this selection while changing the viewport.\n\n'.repeat(8),
  );
  const launcher = useRef<HTMLButtonElement>(null);
  return (
    <main className="min-h-dvh bg-background p-6 text-foreground">
      <Button ref={launcher} onClick={() => setOpen(true)}>
        Edit Copy
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Edit Copy"
        description="Edit the current Copy and return to the inventory when finished."
        closeLabel="Cancel"
        finalFocus={() => launcher.current ?? false}
      >
        <form onSubmit={(event) => event.preventDefault()} className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
          <p className="whitespace-pre-wrap font-medium">
            {'A long edition title with an extended subtitle and a second language title / 長い版のタイトルと副題。'.repeat(
              3,
            )}
          </p>
          <ChoiceField id="copy-kind" label="Kind" items={kindItems} defaultValue="print" />
          <ChoiceField id="copy-status" label="Status" items={statusItems} defaultValue="owned" />
          <fieldset className="min-w-0 space-y-4">
            <legend className="font-medium">Optional Copy details</legend>
            <Field className="min-w-0">
              <FieldLabel htmlFor="copy-location">Location</FieldLabel>
              <Input id="copy-location" value={location} onChange={(event) => setLocation(event.currentTarget.value)} />
            </Field>
            <Field className="min-w-0">
              <FieldLabel htmlFor="copy-source">Source</FieldLabel>
              <Input id="copy-source" defaultValue="" />
            </Field>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <Field className="min-w-0">
                <FieldLabel htmlFor="copy-acquired">Acquired on</FieldLabel>
                <Input id="copy-acquired" type="date" />
              </Field>
              <Field className="min-w-0">
                <FieldLabel htmlFor="copy-disposed">Disposed on</FieldLabel>
                <Input id="copy-disposed" type="date" />
              </Field>
            </div>
            <Field className="min-w-0">
              <FieldLabel htmlFor="copy-note">Note</FieldLabel>
              <Textarea
                id="copy-note"
                rows={12}
                className="min-h-48 min-w-0 resize-y"
                value={note}
                onChange={(event) => setNote(event.currentTarget.value)}
              />
            </Field>
          </fieldset>
          <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t bg-background pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button type="submit">Save changes</Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </ResponsiveDialog>
    </main>
  );
}

export const LongCopyForm: Story = {
  parameters: {
    controls: { disable: true },
    docs: {
      description: {
        story:
          'Presentation fixture for a long Copy draft. Resize while editing or selecting note text; native Copy commands and validation remain in the Web caller.',
      },
    },
  },
  render: () => <LongCopyEditor />,
};

export const LongFormActionsReachable: Story = {
  ...LongCopyForm,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Edit Copy' }));
    const dialog = await settled(await screen.findByRole('dialog', { name: 'Edit Copy' }));
    const note = within(dialog).getByRole('textbox', { name: 'Note' });
    note.scrollIntoView({ block: 'center' });
    await userEvent.click(note);
    await expect(note).toHaveFocus();
    const save = within(dialog).getByRole('button', { name: 'Save changes' });
    await expect(save).toBeVisible();
    const { left, top, width, height } = save.getBoundingClientRect();
    await expect(save.contains(document.elementFromPoint(left + width / 2, top + height / 2))).toBe(true);
  },
};
