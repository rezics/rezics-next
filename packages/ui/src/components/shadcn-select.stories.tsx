import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Field, FieldDescription, FieldLabel } from '../shadcn/field.tsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../shadcn/select.tsx';
import { settled, withSurface } from '../stories/support.tsx';
import { useLocale } from './locale.tsx';

const shelfCopy = {
  en: {
    field: 'Shelf',
    description: 'Where the Work appears on your profile.',
    empty: 'Choose a shelf',
    want: 'Want to read',
    reading: 'Currently reading',
    read: 'Read',
    retired: 'Unavailable shelf',
  },
  ja: {
    field: '読書棚',
    description: 'プロフィールで作品を表示する読書棚です。',
    empty: '読書棚を選択',
    want: '読みたい',
    reading: '読書中',
    read: '読了',
    retired: '利用できない読書棚',
  },
} as const;

function copyForLocale(locale: unknown) {
  return String(locale).split('-')[0] === 'ja' ? shelfCopy.ja : shelfCopy.en;
}

type ShelfValue = 'want' | 'reading' | 'read';
type ShelfSelectArgs = {
  defaultValue: ShelfValue | null;
  required: boolean;
  disabled: boolean;
  onValueChange: (value: string | null) => void;
};

function ShelfSelect({ defaultValue, required, disabled, onValueChange }: ShelfSelectArgs) {
  const id = useId();
  const [value, setValue] = useState<string | null>(defaultValue);
  const { locale } = useLocale();
  const copy = copyForLocale(locale);
  const shelves = [
    { value: null, label: copy.empty },
    { value: 'want', label: copy.want },
    { value: 'reading', label: copy.reading },
    { value: 'read', label: copy.read },
    { value: 'retired', label: copy.retired, disabled: true },
  ];

  return (
    <form aria-label={copy.field} className="max-w-xs">
      <Field>
        <FieldLabel id={`${id}-label`} htmlFor={id}>
          {copy.field}
        </FieldLabel>
        <Select<string, false>
          items={shelves}
          name="shelf"
          required={required}
          disabled={disabled}
          value={value}
          onValueChange={(next) => {
            setValue(next);
            onValueChange(next);
          }}
        >
          <SelectTrigger id={id} aria-labelledby={`${id}-label`} aria-describedby={`${id}-help`} className="w-full">
            <SelectValue placeholder={copy.empty} />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {shelves.map(({ value: option, label, ...itemProps }) => (
                <SelectItem key={option ?? ''} value={option} {...itemProps}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription id={`${id}-help`}>{copy.description}</FieldDescription>
      </Field>
    </form>
  );
}

const meta = {
  title: 'Forms/Select',
  component: Select,
  subcomponents: { SelectContent },
  decorators: [withSurface],
  render: (args) => <ShelfSelect key={args.defaultValue} {...args} />,
  args: {
    defaultValue: null,
    required: false,
    disabled: false,
    onValueChange: fn<ShelfSelectArgs['onValueChange']>().mockName('onValueChange'),
  },
  argTypes: {
    defaultValue: {
      options: [null, 'want', 'reading', 'read'],
      control: {
        type: 'select',
        labels: { null: 'No shelf yet', want: 'Want to read', reading: 'Currently reading', read: 'Read' },
      },
      description: 'Starting value in the controlled example. Changing it starts a fresh selection.',
      table: { defaultValue: { summary: 'null' }, type: { summary: 'string | null' } },
    },
    required: { control: 'boolean', description: 'Require a value before submitting the form.' },
    disabled: { control: 'boolean', description: 'Disable the trigger and omit the field from submission.' },
    onValueChange: { control: false, description: 'Receives the selected shelf value, or null when cleared.' },
  },
  parameters: {
    controls: { include: ['defaultValue', 'required', 'disabled'] },
    docs: { story: { inline: false, iframeHeight: 420 } },
  },
} satisfies Meta<ShelfSelectArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Selected: Story = {
  args: { defaultValue: 'read' },
  async play({ canvas, globals }) {
    const copy = copyForLocale(globals.locale);
    await expect(canvas.getByRole('combobox', { name: copy.field })).toHaveTextContent(copy.read);
    const form = canvas.getByRole<HTMLFormElement>('form', { name: copy.field });
    await expect(new FormData(form).getAll('shelf')).toEqual(['read']);
  },
};

export const Keyboard: Story = {
  tags: ['!dev', 'interaction'],
  async play({ canvas, args, globals }) {
    const copy = copyForLocale(globals.locale);
    const trigger = canvas.getByRole('combobox', { name: copy.field });
    await userEvent.tab();
    await expect(trigger).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const listbox = await settled(await screen.findByRole('listbox'));
    const empty = within(listbox).getByRole('option', { name: copy.empty });
    const want = within(listbox).getByRole('option', { name: copy.want });
    await waitFor(() => expect(empty).toHaveFocus());
    await userEvent.keyboard('{Home}{ArrowDown}');
    await waitFor(() => expect(want).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await expect(trigger).toHaveTextContent(copy.want);
    await expect(trigger).toHaveFocus();
    const form = canvas.getByRole<HTMLFormElement>('form', { name: copy.field });
    await expect(new FormData(form).getAll('shelf')).toEqual(['want']);
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
    await expect(args.onValueChange).toHaveBeenCalledWith('want');

    await userEvent.keyboard('{Enter}');
    await settled(await screen.findByRole('listbox'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await expect(trigger).toHaveFocus();
    await expect(trigger).toHaveTextContent(copy.want);
    await expect(args.onValueChange).toHaveBeenCalledTimes(1);
  },
};

export const SelectionAndClear: Story = {
  ...Default,
  tags: ['!dev', 'interaction'],
  async play({ canvas, args, globals }) {
    const copy = copyForLocale(globals.locale);
    const trigger = canvas.getByRole('combobox', { name: copy.field });
    await expect(trigger).toHaveTextContent(copy.empty);
    await expect(trigger).toHaveAccessibleDescription(copy.description);
    const form = canvas.getByRole<HTMLFormElement>('form', { name: copy.field });
    await expect(new FormData(form).getAll('shelf')).toEqual(['']);
    await userEvent.click(trigger);
    const listbox = await settled(await screen.findByRole('listbox'));
    await expect(within(listbox).getByRole('option', { name: copy.retired })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(within(listbox).getByRole('option', { name: copy.reading }));
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await expect(trigger).toHaveTextContent(copy.reading);
    await expect(new FormData(form).getAll('shelf')).toEqual(['reading']);
    await userEvent.click(trigger);
    await userEvent.click(
      within(await settled(await screen.findByRole('listbox'))).getByRole('option', { name: copy.empty }),
    );
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    await expect(trigger).toHaveTextContent(copy.empty);
    await expect(new FormData(form).getAll('shelf')).toEqual(['']);
    await expect(args.onValueChange).toHaveBeenCalledTimes(2);
    await expect(args.onValueChange).toHaveBeenNthCalledWith(1, 'reading');
    await expect(args.onValueChange).toHaveBeenNthCalledWith(2, null);
  },
};

export const OptionsAccessible: Story = {
  ...Default,
  tags: ['!dev', 'interaction'],
  async play({ canvas, globals }) {
    const copy = copyForLocale(globals.locale);
    const trigger = canvas.getByRole('combobox', { name: copy.field });
    await userEvent.click(trigger);
    const listbox = await settled(await screen.findByRole('listbox'));
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(listbox).toBeVisible();
    await expect(within(listbox).getByRole('option', { name: 'Unavailable shelf' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  },
};
