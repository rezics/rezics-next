import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookIcon, FolderIcon, PinIcon } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { expect } from 'storybook/test';
import { Button } from '../../shadcn/button.tsx';
import { withSurface } from '../../stories/support.tsx';
import { LibraryRailGroup, LibraryRailItem } from './index.tsx';

const books = [
  { title: 'Kokoro', detail: '1 · Reading group', color: 'bg-amber-100 text-amber-900' },
  { title: 'I Am a Cat', detail: '2', color: 'bg-teal-100 text-teal-900' },
  { title: 'Kokoro', detail: '3 · Translation notes', color: 'bg-rose-100 text-rose-900' },
];

type Props = ComponentProps<typeof LibraryRailGroup> & { source: 'ready' | 'loading' | 'empty' | 'unavailable' };

function CollectionRail({ source, ...props }: Props) {
  const [expanded, expand] = useState(source !== 'ready');
  const [current, select] = useState('Shelf');
  const [pinned, pin] = useState(false);
  const [state, update] = useState(source);
  const title = String(props.label);
  return (
    <div className="grid max-w-2xl gap-5 sm:grid-cols-[17rem_1fr]">
      <nav aria-label="Library" className="min-w-0 space-y-1 rounded-lg border bg-muted/30 p-2">
        <LibraryRailItem
          label="Shelf"
          current={current === 'Shelf'}
          icon={<BookIcon />}
          render={(content) => (
            <button type="button" onClick={() => select('Shelf')}>
              {content}
            </button>
          )}
        />
        <LibraryRailGroup
          {...props}
          expanded={expanded}
          onExpandedChange={expand}
          disclosureLabel={(expanded ? 'Collapse ' : 'Expand ') + title}
          icon={<FolderIcon />}
          current={current === title}
          count={state === 'ready' ? books.length : state === 'empty' ? 0 : undefined}
          render={(content) => (
            <a
              href="#collection"
              aria-current={current === title ? 'page' : undefined}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                select(title);
              }}
            >
              {content}
            </a>
          )}
          actions={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Pin collection"
              aria-pressed={pinned}
              className="ui-touch-target"
              onClick={() => pin(!pinned)}
            >
              <PinIcon className={pinned ? 'fill-current' : undefined} />
            </Button>
          }
        >
          {state === 'loading' ? (
            <p className="p-2 text-sm" role="status">
              Loading titles…
            </p>
          ) : state === 'empty' ? (
            <p className="p-2 text-sm">No entries yet.</p>
          ) : state === 'unavailable' ? (
            <div className="p-2 text-sm">
              <p role="status">Couldn’t load these titles.</p>
              <Button type="button" variant="outline" className="ui-control-sm mt-2" onClick={() => update('ready')}>
                Retry
              </Button>
            </div>
          ) : (
            books.map(({ title, detail, color }) => {
              const name = title + ' · ' + detail;
              return (
                <LibraryRailItem
                  key={detail}
                  label={title}
                  detail={detail}
                  current={current === name}
                  thumbnail={
                    <span className={'grid size-full place-items-center ' + color}>
                      <BookIcon aria-hidden="true" className="size-3.5" />
                    </span>
                  }
                  render={(content) => (
                    <button
                      type="button"
                      aria-current={current === name ? 'page' : undefined}
                      onClick={() => {
                        select(name);
                        expand(false);
                      }}
                    >
                      {content}
                    </button>
                  )}
                />
              );
            })
          )}
        </LibraryRailGroup>
      </nav>
      <section id="collection" className="min-w-0">
        <h2 className="text-lg font-semibold wrap-anywhere">{current}</h2>
      </section>
    </div>
  );
}

const meta = {
  title: 'Data Display/Shelves/Library Rail',
  component: LibraryRailGroup,
  decorators: [withSurface],
  tags: ['autodocs'],
  parameters: { controls: { include: ['label', 'source'] } },
  args: { label: 'Japanese fiction', source: 'ready' },
  render: (args) => <CollectionRail key={args.source} {...args} />,
} satisfies Meta<Props>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BrowseCollection: Story = {
  async play({ canvas, userEvent }) {
    const folder = canvas.getByRole('link', { name: /Japanese fiction/ });
    const toggle = canvas.getByRole('button', { name: 'Expand Japanese fiction' });
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('button', { name: /Translation notes/ })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(toggle).toHaveFocus();
    await expect(canvas.getByRole('heading')).toHaveTextContent('Shelf');
    await userEvent.tab();
    await expect(folder).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(folder).toHaveAttribute('aria-current', 'page');
    const pin = canvas.getByRole('button', { name: 'Pin collection' });
    await userEvent.click(pin);
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('heading')).toHaveTextContent('Japanese fiction');
    await userEvent.click(toggle);
    await userEvent.click(await canvas.findByRole('button', { name: /Translation notes/ }));
    await expect(canvas.getByRole('heading')).toHaveTextContent('Kokoro · 3 · Translation notes');
  },
};

export const Loading: Story = { args: { source: 'loading' } };
export const Empty: Story = { args: { source: 'empty' } };
export const Unavailable: Story = { args: { source: 'unavailable' } };
export const Retry: Story = {
  args: { source: 'unavailable' },
  async play({ canvas, userEvent }) {
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(canvas.getByRole('button', { name: /Translation notes/ })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /Japanese fiction/ })).toHaveTextContent('3');
    await expect(canvas.getByRole('heading')).toHaveTextContent('Shelf');
  },
};
