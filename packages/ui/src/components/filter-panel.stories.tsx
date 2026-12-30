import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { FilterGroup, FilterLink, FilterOption, FilterPanel, type FilterPlacement } from './filter-panel';

function Example({ placement }: { placement: FilterPlacement }) {
  const [selected, setSelected] = useState<string[]>(['Essays', 'English']);
  return (
    <div className={placement === 'side' ? 'max-w-60' : placement === 'stack' ? 'max-w-sm' : 'max-w-4xl'}>
      <FilterPanel placement={placement}>
        {[
          { label: 'Genre', values: ['Essays', 'Travel', 'History', 'Poetry', 'Fiction'] },
          { label: 'Language', values: ['English', 'Português', '한국어', '简体中文'] },
        ].map(({ label, values }) => (
          <FilterGroup key={label} label={label}>
            <FilterOption
              selected={!values.some((value) => selected.includes(value))}
              onClick={() => setSelected((previous) => previous.filter((item) => !values.includes(item)))}
            >
              Any
            </FilterOption>
            {values.map((value) => (
              <FilterOption
                key={value}
                selected={selected.includes(value)}
                onClick={() =>
                  setSelected((previous) =>
                    previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value],
                  )
                }
              >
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
  subcomponents: { FilterGroup, FilterLink, FilterOption },
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The owner supplies the choices and their current state. Use links for changes with a destination and buttons for local drafts. Placement changes how the same groups wrap.',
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
