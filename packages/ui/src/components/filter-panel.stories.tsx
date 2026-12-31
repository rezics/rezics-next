import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import {
  FilterButton,
  FilterChip,
  FilterGroup,
  FilterLayout,
  FilterLink,
  FilterOption,
  FilterPanel,
  FilterRail,
  FilterSummary,
  FilterTrigger,
  useFilterRail,
  type FilterPlacement,
} from './filter-panel';
import { ResponsiveDialog } from './responsive-dialog';
import { ListToolbar } from './toolbar';
import { Button } from '../shadcn/button';

function Example({ placement }: { placement: FilterPlacement }) {
  const [selected, setSelected] = useState<string[]>(['Essays', 'English']);
  const toggle = (value: string) =>
    setSelected((previous) =>
      previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value],
    );
  return (
    <div className={placement === 'side' ? 'max-w-60' : placement === 'stack' ? 'max-w-sm' : 'max-w-4xl'}>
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

function ResultsExample() {
  const control = useFilterRail();
  const [selected, setSelected] = useState(['Essays', 'Travel', 'History', 'Poetry']);
  const [draft, setDraft] = useState<string[]>();
  const edit = () => (control.desktop ? control.show() : setDraft(selected));
  const clear = selected.length > 0 && (
    <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
      Clear
    </Button>
  );
  function choices(values: string[], change: (next: string[]) => void) {
    return (
      <FilterGroup label="Genre">
        <FilterOption unrestricted selected={!values.length} onClick={() => change([])}>
          Any
        </FilterOption>
        {['Essays', 'Travel', 'History', 'Poetry', 'Fiction', 'Memoirs'].map((name) => {
          const selected = values.includes(name);
          return (
            <FilterOption
              key={name}
              selected={selected}
              onClick={() => change(selected ? values.filter((value) => value !== name) : [...values, name])}
            >
              {name}
            </FilterOption>
          );
        })}
      </FilterGroup>
    );
  }
  return (
    <FilterLayout
      rail={
        control.expanded && (
          <FilterRail control={control} title="Filters" collapseLabel="Collapse filters" clear={clear}>
            <FilterPanel placement="side">{choices(selected, setSelected)}</FilterPanel>
          </FilterRail>
        )
      }
    >
      <ListToolbar
        label="Book results"
        className="min-h-12"
        scope={<h2 className="font-semibold">Books</h2>}
        filters={
          !control.expanded && (
            <FilterTrigger
              label="Filters"
              count={selected.length ? String(selected.length) : undefined}
              control={control}
              aria-haspopup={control.desktop ? undefined : 'dialog'}
              aria-expanded={!!draft}
              onClick={edit}
            />
          )
        }
      />
      {!control.expanded && (
        <FilterSummary
          label="Selected genres"
          clear={clear}
          onMore={edit}
          moreLabel={(count) => 'Show ' + count + ' more genres'}
        >
          {selected.map((name) => (
            <FilterChip
              key={name}
              aria-label={'Remove ' + name}
              onClick={() => setSelected(selected.filter((value) => value !== name))}
            >
              {name}
            </FilterChip>
          ))}
        </FilterSummary>
      )}
      <ResponsiveDialog
        title="Filters"
        description={null}
        open={!!draft}
        closeLabel="Close"
        onOpenChange={(open) => {
          if (!open) setDraft(undefined);
        }}
        finalFocus={() => control.triggerRef.current ?? control.collapseRef.current ?? false}
      >
        <FilterPanel placement="stack">{choices(draft ?? selected, setDraft)}</FilterPanel>
        <div className="mt-3 flex items-center justify-between border-t pt-2">
          <Button variant="ghost" onClick={() => setDraft([])}>
            Clear
          </Button>
          <Button
            onClick={() => {
              if (draft) setSelected(draft);
              setDraft(undefined);
            }}
          >
            Apply
          </Button>
        </div>
      </ResponsiveDialog>
    </FilterLayout>
  );
}

const meta = {
  title: 'Forms/Filter Panel',
  component: FilterPanel,
  subcomponents: {
    FilterButton,
    FilterGroup,
    FilterLink,
    FilterOption,
    FilterChip,
    FilterSummary,
    FilterTrigger,
    FilterRail,
    FilterLayout,
  },
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Open a filter panel with FilterButton or use FilterTrigger for a collapsible rail. Keep the accessible label stable and pass the localized count only when filters apply. Use FilterLink for destinations and FilterOption for a local draft. Mark Any as unrestricted. FilterSummary measures only choices without a visible editor. FilterChip removes one value at a time.',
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

export const ResultsRail: Story = { render: () => <ResultsExample /> };
