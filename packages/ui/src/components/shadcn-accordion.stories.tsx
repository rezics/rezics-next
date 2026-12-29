import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@rezics/ui/shadcn/accordion';
import { withSurface } from '../stories/support.tsx';

const meta = {
  title: 'Layout/Accordion',
  component: Accordion,
  tags: ['autodocs'],
  decorators: [withSurface],
} satisfies Meta<typeof Accordion>;
export default meta;
type Story = StoryObj<typeof meta>;

const Rules = ({ items = rules, ...props }: { items?: typeof rules } & React.ComponentProps<typeof Accordion>) => (
  <Accordion className="max-w-md" {...props}>
    {items.map((rule) => (
      <AccordionItem key={rule.value} value={rule.value} disabled={rule.disabled}>
        <AccordionTrigger>{rule.title}</AccordionTrigger>
        <AccordionContent>{rule.body}</AccordionContent>
      </AccordionItem>
    ))}
  </Accordion>
);

const rules = [
  { value: 'spoilers', title: 'Mark spoilers', body: 'Hide plot turns behind a spoiler tag.', disabled: false },
  {
    value: 'ratings',
    title: 'Rate what you read',
    body: 'Ratings count once an edition is marked read.',
    disabled: false,
  },
  { value: 'appeals', title: 'Appeals', body: 'A different moderator reviews your appeal.', disabled: false },
];

export const Default: Story = {
  render: () => <Rules defaultValue={['spoilers', 'ratings']} />,
};

export const IndependentKeyboardToggles: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <Rules />,
  async play({ canvas, canvasElement, userEvent }) {
    const trigger = canvas.getByRole('button', { name: 'Mark spoilers' });
    const ratings = canvas.getByRole('button', { name: 'Rate what you read' });
    const accordion = canvasElement.querySelector('[data-slot=accordion]')!;
    const items = accordion.querySelectorAll('[data-slot=accordion-item]');
    await expect(getComputedStyle(accordion).borderBottomWidth).toBe('0px');
    await expect(getComputedStyle(items[0]!).borderBottomWidth).toBe('1px');
    await expect(getComputedStyle(items[items.length - 1]!).borderBottomWidth).toBe('0px');

    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.tab();
    await expect(trigger).toHaveFocus();
    await waitFor(() => {
      const { outlineOffset, outlineStyle, outlineWidth } = getComputedStyle(trigger);
      expect(outlineOffset).toBe('-2px');
      expect(outlineStyle).toBe('solid');
      expect(outlineWidth).toBe('2px');
    });
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    await expect(ratings).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(ratings).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(await canvas.findByText('Hide plot turns behind a spoiler tag.')).toBeVisible();

    await userEvent.tab({ shift: true });
    await userEvent.keyboard('{Enter}');
    await expect(trigger).toHaveFocus();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(ratings).toHaveAttribute('aria-expanded', 'true');
    await expect(await canvas.findByText('Ratings count once an edition is marked read.')).toBeVisible();
  },
};

export const Disabled: Story = {
  render: () => <Rules items={rules.map((rule) => ({ ...rule, disabled: rule.value === 'ratings' }))} />,
};

export const LongAndCjkText: Story = {
  render: () => (
    <Rules
      defaultValue={['long', 'cjk']}
      items={[
        {
          value: 'long',
          title: 'Which edition should I cite when discussing a translated passage?',
          body: 'Name the translator and edition you read. Include the chapter and page number so others can find the passage.',
          disabled: false,
        },
        {
          value: 'cjk',
          title: '標記劇透：請在內文中隱藏情節轉折並註明章節與卷數',
          body: '請使用劇透標籤隱藏情節轉折，並標明出處的章節或卷數。日本語の説明も同じように折り返されます。',
          disabled: false,
        },
      ]}
    />
  ),
};
