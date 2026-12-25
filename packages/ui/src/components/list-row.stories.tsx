import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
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
    await userEvent.click(canvas.getByRole('link', { name: 'Chapter list' }));
    await expect(canvas.getByRole('list', { name: 'Chapters' })).toBeVisible();
    await expect(canvas.getByText('A torn map')).toHaveAttribute('aria-current', 'step');
    await expect(canvas.getByRole('link', { name: title })).toHaveAttribute('aria-current', 'true');
  },
};

function Example() {
  const [selected, setSelected] = useState(false);
  const [count, setCount] = useState(0);
  const [showChapters, setShowChapters] = useState(false);
  const chapterList = useId();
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
            <a
              href={'#' + chapterList}
              aria-controls={chapterList}
              aria-expanded={showChapters}
              className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
              onClick={(event) => {
                event.preventDefault();
                setShowChapters((open) => !open);
              }}
            >
              Chapter list
            </a>
          </ListRowControl>
        </ListRow>
      </ul>
      <ol
        id={chapterList}
        aria-label="Chapters"
        hidden={!showChapters}
        className="mx-3 mt-3 list-inside list-decimal space-y-2 text-sm text-muted-foreground"
      >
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
    </>
  );
}
