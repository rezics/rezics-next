import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { ActionDisclosure } from '@rezics/ui/action-disclosure';
import { ExpandableContent } from '@rezics/ui/expandable-content';
import { Input } from '@rezics/ui/shadcn/input';
import { DisclosureSection, NativeDisclosure, NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Layout/Inline disclosure',
  component: NativeTextDisclosure,
  decorators: [withSurface],
} satisfies Meta<typeof NativeTextDisclosure>;
export default meta;
type Story = StoryObj<typeof meta>;

const excerpt = 'The library reopened late that summer…';
const fullText =
  'The library reopened late that summer, just before the first letters arrived. ' +
  'They came from readers along the coast who had kept the books dry through a season of storms. ' +
  'Mira logged each return beside a note about the person who brought it home. ' +
  'By the time the school reopened, the ledger held as many stories as the shelves.';

export const Sections: StoryObj = {
  render: () => (
    <article className="mx-auto max-w-xl space-y-5 text-sm leading-6">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">The Last Ferry</h1>
        <p className="text-muted-foreground">Documentary · 2026 · 54 min</p>
      </header>
      <p>On the last crossing before winter, the crew gathers stories from the islanders who travel with them.</p>
      <div className="divide-y border-y">
        <DisclosureSection label="Cast and crew" hint="3 people">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            <dt className="text-muted-foreground">Director</dt>
            <dd>Mei Lin</dd>
            <dt className="text-muted-foreground">Camera</dt>
            <dd>Noah Harris</dd>
            <dt className="text-muted-foreground">Sound</dt>
            <dd>Lila Chen</dd>
          </dl>
        </DisclosureSection>
        <DisclosureSection label="Languages and accessibility" hint="English, Mandarin">
          <p>The original audio is in Mandarin. English subtitles and Mandarin captions are included.</p>
        </DisclosureSection>
      </div>
      <NativeDisclosure label="Restoration notes">
        <p>Scanned from the 16 mm negatives. The sound mix preserves the original mono recording.</p>
      </NativeDisclosure>
    </article>
  ),
};

export const EditCredit: StoryObj = {
  render: () => (
    <ActionDisclosure label="Edit credit">
      <label className="grid max-w-sm gap-2 text-sm font-medium">
        Director
        <Input defaultValue="Mei Lin" />
      </label>
    </ActionDisclosure>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Edit credit' });
    await expect(canvas.queryByLabelText('Director')).toBeNull();
    await userEvent.click(trigger);
    const field = await canvas.findByLabelText('Director');
    await userEvent.type(field, ' Chen');
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    await expect(field).toBeVisible();
    await expect(field).toHaveValue('Mei Lin Chen');
  },
};

export const ReadingPreview: Story = {
  args: {
    moreLabel: 'Read more',
    lessLabel: 'Show less',
    preview: <p>{excerpt}</p>,
    children: <p>{fullText}</p>,
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const summary = canvas.getByText('Read more').closest('summary')!;
    const details = summary.parentElement!;
    const preview = canvas.getByText(excerpt);
    const full = canvas.getByText(fullText);

    await expect(preview).toBeVisible();
    await expect(full).not.toBeVisible();
    await userEvent.click(preview);
    await expect(details).not.toHaveAttribute('open');

    await userEvent.tab();
    await expect(summary).toHaveFocus();
    await expect(summary).toHaveAccessibleName('Read more');
    await userEvent.click(summary);
    await expect(details).toHaveAttribute('open');
    await expect(preview).not.toBeVisible();
    await expect(full).toBeVisible();
    await expect(summary).toHaveAccessibleName('Show less');
    await expect(summary).toHaveFocus();

    await userEvent.click(summary);
    await expect(details).not.toHaveAttribute('open');
    await expect(summary).toHaveFocus();
    await expect(preview).toBeVisible();
    await expect(full).not.toBeVisible();
  },
};

export const ExpandableExcerpt: StoryObj<typeof ExpandableContent> = {
  args: {
    text: fullText,
    moreLabel: 'Show more',
    lessLabel: 'Show less',
    className: 'mx-auto max-w-md',
  },
  render: (args) => <ExpandableContent {...args} />,
  async play({ canvas, userEvent }) {
    const trigger = await canvas.findByRole('button', { name: /Show more$/ });
    await userEvent.click(canvas.getByText(/^The library reopened/));
    const passage = canvas.getByText(fullText);
    await userEvent.click(passage);
    await expect(passage).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show less' }));
    await expect(trigger).toHaveFocus();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
};

export const ShortExcerpt: StoryObj<typeof ExpandableContent> = {
  args: {
    text: 'The library reopened late that summer.',
    moreLabel: 'Show more',
    lessLabel: 'Show less',
    className: 'mx-auto max-w-md',
  },
  render: (args) => <ExpandableContent {...args} />,
  async play({ canvas }) {
    await expect(canvas.getByText('The library reopened late that summer.')).toBeVisible();
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

export const NestedPanel: Story = {
  args: {
    moreLabel: 'Show more',
    lessLabel: 'Show less',
    preview: <p>{excerpt}</p>,
    children: <p>{fullText}</p>,
  },
  render: (args) => (
    <DisclosureSection label="Letter from the library" open>
      <NativeTextDisclosure {...args} />
    </DisclosureSection>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const outer = canvas.getByText('Letter from the library').closest('summary')!;
    const inner = canvas.getByText('Show more').closest('summary')!;
    await expect(outer.parentElement).toHaveAttribute('open');
    await expect(inner).toHaveAccessibleName('Show more');
    await userEvent.click(inner);
    await expect(inner).toHaveAccessibleName('Show less');
    await expect(outer).toHaveAccessibleName('Letter from the library');
    await expect(outer.parentElement).toHaveAttribute('open');
  },
};
