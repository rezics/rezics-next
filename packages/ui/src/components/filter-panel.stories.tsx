import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { FilterChip, FilterGroup, FilterLink, FilterOption, FilterPanel, type FilterPlacement } from './filter-panel';

function Example({ placement }: { placement: FilterPlacement }) {
  const [selected, setSelected] = useState<string[]>(['Essays', 'English']);
  const toggle = (value: string) =>
    setSelected((previous) =>
      previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value],
    );
  return (
    <div className={placement === 'side' ? 'max-w-60' : placement === 'stack' ? 'max-w-sm' : 'max-w-4xl'}>
      <div className="mb-3 flex flex-wrap gap-1.5 empty:hidden">
        {selected.map((value) => (
          <FilterChip key={value} aria-label={'Remove ' + value} onClick={() => toggle(value)}>
            {value}
          </FilterChip>
        ))}
      </div>
      <FilterPanel placement={placement}>
        {[
          { label: 'Genre', values: ['Essays', 'Travel', 'History', 'Poetry', 'Fiction'] },
          { label: 'Language', values: ['English', 'Português', '한국어', '简体中文'] },
          { label: 'Publisher', values: ['Tide Archive Press', 'Lantern Quay Press'], list: true },
        ].map(({ label, values, list }) => (
          <FilterGroup key={label} label={label} layout={list && placement !== 'top' ? 'list' : 'auto'}>
            <FilterOption
              unrestricted
              selected={!values.some((value) => selected.includes(value))}
              onClick={() => setSelected((previous) => previous.filter((item) => !values.includes(item)))}
            >
              Any
            </FilterOption>
            {values.map((value) => (
              <FilterOption key={value} selected={selected.includes(value)} onClick={() => toggle(value)}>
                {value}
              </FilterOption>
            ))}
          </FilterGroup>
        ))}
      </FilterPanel>
    </div>
  );
}

const meta = {
  title: 'Forms/Filter Panel',
  component: FilterPanel,
  subcomponents: { FilterGroup, FilterLink, FilterOption, FilterChip },
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Place each group once. Use FilterLink for changes with a destination and FilterOption for a local draft. Mark Any as unrestricted. FilterChip removes one value at a time.',
      },
    },
  },
  args: { placement: 'top' },
  render: ({ placement }) => <Example placement={placement} />,
} satisfies Meta<typeof FilterPanel>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AboveResults: Story = {};
export const CatalogueSidebar: Story = { args: { placement: 'side' } };
export const SheetContent: Story = { args: { placement: 'stack' } };
