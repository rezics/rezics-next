import type { Meta, StoryObj } from '@storybook/react-vite';
import { File, Star } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../shadcn/button.tsx';
import { withSurface } from '../stories/support.tsx';
import { ListPageCheckbox, SelectableListRow, useListSelection } from './selectable-list.tsx';

const meta = {
  title: 'Data Display/Selectable List',
  component: SelectableListRow,
  decorators: [withSurface],
} satisfies Meta<typeof SelectableListRow>;

export default meta;
const names = ['Opening notes.txt', 'Scene 1.wav', 'Storyboard.pdf', 'Credits.txt'];

function Selection() {
  const selection = useListSelection(names);
  const [starred, star] = useState<string>();
  const [opened, open] = useState<string>();
  return (
    <section className="mx-auto max-w-xl text-sm">
      <div className="flex min-h-11 items-center border-b">
        <span className="flex w-10 justify-center">
          <ListPageCheckbox label="Select this page" count={names.length} selection={selection} />
        </span>
        <span role="status" className="grow">
          {selection.active ? selection.selected.size + ' selected' : (opened ?? 'Production files')}
        </span>
        {selection.active && (
          <Button variant="ghost" onClick={selection.exit}>
            Clear selection
          </Button>
        )}
      </div>
      <ul>
        {names.map((name) => (
          <SelectableListRow
            key={name}
            id={name}
            selection={selection}
            label={'Select ' + name}
            open={() => open(name)}
            buttonClassName="flex min-h-12 items-center gap-2"
            actions={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={'Star ' + name}
                aria-pressed={starred === name}
                onClick={() => star(starred === name ? undefined : name)}
              >
                <Star aria-hidden fill={starred === name ? 'currentColor' : 'none'} />
              </Button>
            }
          >
            <File className="size-4" aria-hidden />
            {name}
          </SelectableListRow>
        ))}
      </ul>
    </section>
  );
}

export const PageSelection: StoryObj = { render: () => <Selection /> };
