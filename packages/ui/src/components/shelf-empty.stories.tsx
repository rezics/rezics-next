import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ComponentProps } from 'react';
import { fn } from 'storybook/test';
import { Button } from '../shadcn/button.tsx';
import { ShelfEmpty } from './shelf-empty.tsx';
import { withSurface } from '../stories/support.tsx';
import { useState } from 'react';

const meta = {
  title: 'Data Display/Shelves/Empty State',
  id: 'feedback-shelf-empty',
  component: ShelfEmpty,
  decorators: [withSurface],
  tags: ['autodocs'],
  parameters: { controls: { include: ['title', 'description'] } },
  args: {
    kind: 'library',
    title: 'Start your library',
    description: 'Add something to begin.',
    actions: (
      <>
        <Button size="lg" className="ui-control-lg" onClick={fn()}>Browse</Button>
        <Button className="ui-control" variant="outline" onClick={fn()}>
          Import
        </Button>
      </>
    ),
  },
} satisfies Meta<typeof ShelfEmpty>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Library: Story = { name: 'New shelf' };
export const Tab: Story = {
  name: 'Empty status',
  args: {
    kind: 'tab',
    title: 'Nothing here yet',
    description: 'Find something to read next.',
    actions: <Button size="lg" className="ui-control-lg" onClick={fn()}>Browse</Button>,
  },
};
export const NoMatch: Story = {
  name: 'No matching items',
  args: {
    kind: 'no-match',
    title: 'No matches',
    description: 'Try changing your filters.',
    actions: null,
  },
  render: (args) => <FilteredShelf {...args} />,
};

function FilteredShelf(args: ComponentProps<typeof ShelfEmpty>) {
  const [isFiltered, setFiltered] = useState(true);
  if (!isFiltered) {
    return (
      <div className="space-y-3">
        <p role="status">1 matching item</p>
        <a href="#reading-notes" id="reading-notes" className="underline">
          The Architecture of the Night
        </a>
        <div>
          <Button className="ui-control" variant="outline" onClick={() => setFiltered(true)}>
            Restore filter
          </Button>
        </div>
      </div>
    );
  }
  return <ShelfEmpty {...args} actions={<Button className="ui-control" onClick={() => setFiltered(false)}>Clear filters</Button>} />;
}
