import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyCover } from '../../../../scripts/storybook/media.ts';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { ArrowLeftIcon, CheckIcon, EyeIcon, LayoutGridIcon, ListIcon, StarIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { useSelection } from '../hooks/use-selection.tsx';
import { Button } from '../shadcn/button.tsx';
import { Checkbox } from '../shadcn/checkbox.tsx';
import { Textarea } from '../shadcn/textarea.tsx';
import { settled, withSurface } from '../stories/support.tsx';
import { Cover } from './cover.tsx';
import { ViewPair } from './view-menu.tsx';
import { SelectionBar } from './selection-bar.tsx';
import { SortMenu } from './sort-selector.tsx';
import { ActionBar, ListToolbar, ToolbarButton } from './toolbar.tsx';

const books = [
  { title: 'A Room of One’s Own', author: 'Virginia Woolf', type: 'Essays', added: 3, art: 'portrait' },
  { title: 'Kokoro', author: 'Natsume Sōseki', type: 'Novels', added: 5, art: 'island' },
  { title: 'The Garden Party', author: 'Katherine Mansfield', type: 'Stories', added: 1, art: 'garden' },
  { title: 'The Blue Flower', author: 'Penelope Fitzgerald', type: 'Novels', added: 6, art: 'dragon' },
  { title: 'Norwegian Wood', author: 'Haruki Murakami', type: 'Novels', added: 2, art: 'snow' },
  { title: 'The Common Reader', author: 'Virginia Woolf', type: 'Essays', added: 4, art: 'lamp' },
];
const fields = [
  { value: 'added', label: 'Date added' },
  { value: 'title', label: 'Title' },
  { value: 'author', label: 'Author' },
] as const;
type Field = (typeof fields)[number]['value'];

function ReadingList({ mode }: { mode: unknown }) {
  const [field, setField] = useState<Field>('added');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [group, setGroup] = useState<'none' | 'type'>('none');
  const [grid, setGrid] = useState(false);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [starred, setStarred] = useState([1, 5]);
  const filter = useRef<HTMLButtonElement>(null);

  // This fixture owns the complete collection. Paged callers request the order from their producer.
  const shown = books
    .filter((book) => !onlyStarred || starred.includes(book.added))
    .sort((a, b) => {
      const difference = field === 'added' ? a.added - b.added : a[field].localeCompare(b[field], 'en');
      return difference * (direction === 'asc' ? 1 : -1) || a.added - b.added;
    });
  const groups = Object.groupBy(shown, (book) => (group === 'type' ? book.type : ''));
  const selection = useSelection({ ids: shown.map((book) => book.added) });
  const selected = [...selection.selected];
  const remove = selected.every((id) => starred.includes(id));
  return (
    <section className="mx-auto max-w-4xl p-3 pb-36 sm:p-8 sm:pb-24">
      <ListToolbar
        label="Reading list controls"
        className="border-b pb-2"
        scopeClassName="@max-[35rem]/toolbar:w-full"
        scope={
          <>
            <h2 className="text-lg font-semibold">Reading list</h2>
            <span className="text-sm text-muted-foreground">{shown.length}</span>
          </>
        }
        filters={
          <ToolbarButton
            ref={filter}
            label="Starred"
            compact
            icon={<StarIcon fill={onlyStarred ? 'currentColor' : 'none'} />}
            aria-pressed={onlyStarred}
            className="aria-pressed:bg-muted"
            onClick={() => {
              selection.exit();
              setOnlyStarred(!onlyStarred);
            }}
          />
        }
        sort={
          <SortMenu<Field, 'none' | 'type'>
            label="Sort by"
            value={field}
            options={fields}
            onValueChange={(next) => {
              setField(next);
              setDirection(next === 'added' ? 'desc' : 'asc');
            }}
            direction={{
              label: 'Direction',
              value: direction,
              ascending: field === 'added' ? 'Oldest first' : 'A to Z',
              descending: field === 'added' ? 'Newest first' : 'Z to A',
              onValueChange: setDirection,
            }}
            group={{
              label: 'Group by',
              value: group,
              options: [
                { value: 'none', label: 'None' },
                { value: 'type', label: 'Type' },
              ],
              onValueChange: setGroup,
            }}
          />
        }
        view={
          <ViewPair<'list' | 'grid'>
            label="View"
            value={grid ? 'grid' : 'list'}
            options={[
              { value: 'list', label: 'List', icon: <ListIcon /> },
              { value: 'grid', label: 'Grid', icon: <LayoutGridIcon /> },
            ]}
            onValueChange={(value) => setGrid(value === 'grid')}
          />
        }
      />
      {!shown.length && (
        <p role="status" className="py-6">
          No starred books. Turn off Starred to see all books.
        </p>
      )}
      {Object.entries(groups).map(([type, items]) => (
        <div key={type}>
          {type && <h3 className="mt-5 font-semibold">{type}</h3>}
          <ul className={grid ? 'grid grid-cols-2 gap-4 pt-4 sm:grid-cols-4' : 'divide-y'}>
            {items?.map((book) => (
              <li key={book.added} className={grid ? 'relative' : 'flex items-center gap-3 py-3'}>
                <div className={grid ? 'mb-2' : 'w-16 shrink-0'}>
                  <Cover
                    subject={{ id: book.title, title: book.title, types: ['schema:Book'] }}
                    {...storyCover(book.art, mode)}
                    size="fill"
                    decorative
                  />
                </div>
                <div className="min-w-0 grow">
                  <div className="flex items-center gap-1.5 font-medium wrap-anywhere">
                    {book.title}
                    {starred.includes(book.added) && (
                      <StarIcon aria-label="Starred" className="size-4 shrink-0 fill-current" />
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">{book.author}</p>
                  <p className="text-xs text-muted-foreground">
                    Added <time dateTime={`2026-04-0${book.added}`}>Apr {book.added}</time>
                  </p>
                </div>
                <label
                  className={
                    grid
                      ? 'absolute end-0 top-0 flex size-11 items-center justify-center'
                      : 'flex size-11 shrink-0 items-center justify-center'
                  }
                >
                  <Checkbox
                    className="bg-background"
                    aria-label={`Select ${book.title}`}
                    checked={selection.isSelected(book.added)}
                    onCheckedChange={() => selection.toggle(book.added)}
                  />
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {selected.length > 0 && (
        <SelectionBar
          ariaLabel="Selected books"
          count={selected.length}
          label={(count) => `${count} selected`}
          primaryAction={
            <Button
              className="ui-control"
              onClick={() => {
                setStarred(
                  remove ? starred.filter((id) => !selection.isSelected(id)) : [...new Set([...starred, ...selected])],
                );
                selection.exit();
                filter.current?.focus();
              }}
            >
              {remove ? 'Unstar' : 'Star'}
            </Button>
          }
          actions={
            <Button variant="outline" className="ui-control" onClick={selection.selectAll}>
              Select all shown
            </Button>
          }
          cancelLabel="Cancel"
          moreLabel="More"
          onCancel={() => {
            selection.exit();
            filter.current?.focus();
          }}
        />
      )}
    </section>
  );
}

function Chapter() {
  const [text, setText] = useState('On the first night of frost, I found two new tickets in the pocket of my coat.');
  const [saved, setSaved] = useState(text);
  const [reading, setReading] = useState(false);
  return (
    <section className="mx-auto max-w-3xl p-3 sm:p-8">
      <ActionBar
        label="Chapter actions"
        className="border-b pb-3"
        context={
          <div className="flex items-center gap-x-2 @max-[23rem]/toolbar:flex-col @max-[23rem]/toolbar:items-start">
            <h2 className="font-semibold">The Last Ferry</h2>
            <span className="text-sm text-muted-foreground" role="status">
              {saved === text ? 'Saved' : 'Unsaved'}
            </span>
          </div>
        }
        primary={
          <Button
            className="ui-control-sm"
            size="sm"
            focusableWhenDisabled
            disabled={text === saved}
            onClick={() => setSaved(text)}
          >
            <CheckIcon aria-hidden />
            Save
          </Button>
        }
      >
        <ToolbarButton
          compact
          icon={reading ? <ArrowLeftIcon /> : <EyeIcon />}
          label={reading ? 'Edit' : 'Preview'}
          onClick={() => setReading(!reading)}
        />
      </ActionBar>
      <h3 className="mt-8 mb-4 font-work-title text-3xl">A ticket for two</h3>
      {reading ? (
        <p className="whitespace-pre-wrap font-work-title text-lg wrap-anywhere">{text}</p>
      ) : (
        <Textarea
          aria-label="Chapter text"
          className="min-h-44"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}
    </section>
  );
}

const meta = {
  title: 'Actions/Toolbars',
  component: ListToolbar,
  subcomponents: { ActionBar, ToolbarButton, SortMenu },
  decorators: [withSurface],
  parameters: { layout: 'fullscreen', padded: false, controls: { disable: true } },
} satisfies Meta<typeof ListToolbar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const OrganizeBooks: Story = {
  args: { label: 'Reading list controls' },
  render: (_, { globals }) => <ReadingList mode={globals.media} />,
};

export const SortAndGroup: Story = {
  ...OrganizeBooks,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const sheet = matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    const role = sheet ? 'radio' : 'menuitemradio';
    const openSort = async () => {
      await userEvent.click(canvas.getByRole('button', { name: /^Sort by/ }));
      return settled(await screen.findByRole(sheet ? 'dialog' : 'menu', { name: /^Sort by/ }));
    };
    const change = async (name: string) => {
      const option = await screen.findByRole(role, { name });
      await userEvent.click(option);
      await waitFor(() => expect(option).not.toBeInTheDocument());
    };
    const panel = await openSort();
    if (sheet) {
      const current = within(panel).getByRole('radio', { name: 'Date added' });
      current.focus();
      await userEvent.keyboard('{ArrowDown}{ArrowDown}');
      await expect(within(panel).getByRole('radio', { name: 'Author' })).toHaveFocus();
      await expect(current).toBeChecked();
      await userEvent.keyboard('{ArrowUp}{Enter}');
      await waitFor(() => expect(panel).not.toBeInTheDocument());
      const sorted = canvas.getByRole('button', { name: 'Sort by Title A to Z' });
      await expect(sorted).toHaveFocus();
      const checked = await openSort();
      await userEvent.click(within(checked).getByText('Title'));
      await waitFor(() => expect(checked).not.toBeInTheDocument());
      await expect(sorted).toHaveFocus();
    } else {
      await change('Title');
    }
    await openSort();
    await change('Z to A');
    await openSort();
    await userEvent.click(screen.getByRole(sheet ? 'button' : 'menuitem', { name: 'Group by' }));
    await change('Type');
    await expect(await canvas.findByRole('heading', { name: 'Novels' })).toBeVisible();
    await expect(canvas.getAllByRole('checkbox')[0]).toHaveAccessibleName('Select The Garden Party');
    const menu = await openSort();
    await expect(within(menu).getByRole(role, { name: 'Title' })).toBeChecked();
    await expect(within(menu).getByRole(role, { name: 'Z to A' })).toBeChecked();
  },
};

export const ChapterActions: Story = {
  args: { label: 'Chapter actions' },
  render: () => <Chapter />,
};
