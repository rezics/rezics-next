import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen, userEvent, within } from 'storybook/test';
import { Popover, PopoverContent, PopoverTrigger } from '../shadcn/popover';
import { Button } from '../shadcn/button.tsx';
import { withSurface } from '../stories/support.tsx';
import { ListRow, ListRowControl, ListRowLink } from './list-row.tsx';

const meta = { title: 'Data Display/List Row', component: ListRow, decorators: [withSurface] } satisfies Meta<
  typeof ListRow
>;
export default meta;
type Story = StoryObj<typeof meta>;

const title = 'The Atlas of Borrowed Days, Volume Two · The Winter Crossing';
const chapters = ['The lighthouse', 'A torn map', 'The last ferry'];

export const SelectionAndControls: Story = {
  args: { children: null },
  render: () => <Example />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: title }));
    await expect(canvas.getByRole('link', { name: title })).toHaveAttribute('aria-current', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Next chapter' }));
    await expect(canvas.getByText('Chapter 2 of 3')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Chapter list' }));
    await expect(await screen.findByRole('list', { name: 'Chapters' })).toBeVisible();
    await expect(screen.getByText('A torn map')).toHaveAttribute('aria-current', 'step');
    await expect(canvas.getByRole('link', { name: title })).toHaveAttribute('aria-current', 'true');
  },
};

function Example() {
  const [selected, setSelected] = useState(false);
  const [count, setCount] = useState(0);
  return (
    <>
      {' '}
      <ul>
        <ListRow forceOverlay={selected} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-4">
          <ListRowLink
            href="#primary"
            aria-current={selected ? 'true' : undefined}
            onClick={(event) => {
              event.preventDefault();
              setSelected((value) => !value);
            }}
          >
            {title}
          </ListRowLink>
          <div className="min-w-0 flex-[1_1_17rem]">
            <h2 aria-hidden="true" className="max-w-md font-semibold">
              {title}
            </h2>
            <p aria-live="polite" className="text-sm text-muted-foreground">
              Chapter {count + 1} of {chapters.length}
            </p>
          </div>
          <ListRowControl className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <Button
              variant="outline"
              type="button"
              disabled={count === chapters.length - 1}

              onClick={() => setCount((value) => value + 1)}
            >
              Next chapter
            </Button>
            <Popover>
              <PopoverTrigger render={<Button variant="link" className="ui-control-sm" />}>Chapter list</PopoverTrigger>
              <PopoverContent aria-label="Chapter list" align="end">
                <ol aria-label="Chapters" className="list-inside list-decimal space-y-2 text-sm text-muted-foreground">
                  {chapters.map((chapter, index) => (
                    <li
                      key={chapter}
                      aria-current={count === index ? 'step' : undefined}
                      className="aria-[current=step]:font-semibold aria-[current=step]:text-foreground"
                    >
                      {chapter}
                    </li>
                  ))}
                </ol>
              </PopoverContent>
            </Popover>
          </ListRowControl>
        </ListRow>
      </ul>
    </>
  );
}
