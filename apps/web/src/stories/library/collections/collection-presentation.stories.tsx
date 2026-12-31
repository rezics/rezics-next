import { memberPageLabel } from '../../../library/collections/directory/collection-page-trail';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { useCallback } from 'react';
import {
  collectionWindowFinal,
  collectionWindowGap,
  collectionWindowKey,
  collectionWindowPath,
  type CollectionWindowDataset,
} from '../../../kernel/fake/collection-presentation-windows';
import {
  fixtureCursor,
  fixtureWindowTitle,
  watchFixtureWindow,
  type FixtureWindowRead,
} from '../../../kernel/fake/collection-search-window';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

type StoryArgs = {
  dataset: CollectionWindowDataset;
  layout: 'list' | 'grid';
  onMembersRead: (read: FixtureWindowRead) => void;
};

function CollectionWindow({ dataset, layout, onMembersRead, offset = 0 }: StoryArgs & { offset?: number }) {
  const key = collectionWindowKey(dataset);
  const prepareFixture = useCallback(() => watchFixtureWindow(key, onMembersRead), [key, onMembersRead]);
  return (
    <PageStory
      visitor="Signed Out"
      path={collectionWindowPath(dataset, layout, offset)}
      prepareFixture={prepareFixture}
    />
  );
}

const meta = {
  title: 'Library/Collections/Collection Presentation',
  id: 'pages-library-collection-presentation',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Routed Collection reading with a recorded four-Book sample or fictional publications. Controls select a dataset and a starting layout. Actions reports each member request and its returned window. Use the same story IDs at 390 and 1280 pixels.',
      },
    },
  },
  args: {
    dataset: 'sample',
    layout: 'list',
    onMembersRead: fn<StoryArgs['onMembersRead']>(),
  },
  argTypes: {
    dataset: {
      description: 'The member source used by the route.',
      options: ['sample', 'mixed', 'hundreds', 'thousands', 'sparse'],
      control: 'select',
    },
    layout: { description: 'Layout at entry.', options: ['list', 'grid'], control: 'inline-radio' },
    onMembersRead: { control: false },
  },
  render: (args) => <CollectionWindow {...args} />,
} satisfies Meta<StoryArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

const firstWindow: NonNullable<Story['play']> = async ({ args, canvasElement }) => {
  const small = args.dataset === 'sample' || args.dataset === 'mixed';
  await expectWindow(args, canvasElement, 0, small ? 4 : 100, small ? null : 100, args.layout);
};

export const Ordered: Story = { play: firstWindow };
export const Grid: Story = { args: { layout: 'grid' }, play: firstWindow };
export const Mixed: Story = { args: { dataset: 'mixed' }, play: firstWindow };
export const Dynamic: Story = {
  parameters: { controls: { exclude: ['dataset', 'layout', 'onMembersRead'] } },
  render: () => <PageStory visitor="Signed In" path="/collections/dynamic-state" />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('link', { name: 'The Long Way to a Small, Quiet Library' });
  },
};

export const RegionalArchive: Story = {
  args: { dataset: 'thousands' },
  play: firstWindow,
};
export const EmptyContinuingWindow: Story = {
  args: { dataset: 'sparse' },
  parameters: { controls: { exclude: ['dataset'] } },
  render: (args) => <CollectionWindow {...args} offset={collectionWindowGap} />,
  play: async ({ args, canvasElement }) => {
    await expectWindow(args, canvasElement, collectionWindowGap, 0, 2 * collectionWindowGap, args.layout);
    await expect(
      within(canvasElement).getByRole('link', {
        name: (name) => name.startsWith(memberPageLabel(m.library_next_page())),
      }),
    ).toBeVisible();
  },
};
export const PartialFinalWindow: Story = {
  args: { dataset: 'thousands' },
  parameters: { controls: { exclude: ['dataset'] } },
  render: (args) => <CollectionWindow {...args} offset={collectionWindowFinal} />,
  play: async ({ args, canvasElement }) => {
    await expectWindow(args, canvasElement, collectionWindowFinal, 7, null, args.layout);
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: fixtureWindowTitle(2506) })).toBeVisible();
    await expect(
      canvas.queryByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) }),
    ).toBeNull();
  },
};

function collectionRows(canvas: HTMLElement) {
  return canvas.querySelectorAll<HTMLElement>('[data-collection-members] [data-collection-member-id]');
}

async function expectWindow(
  args: StoryArgs,
  canvasElement: HTMLElement,
  start: number,
  count: number,
  next: number | null,
  layout: StoryArgs['layout'],
) {
  const key = collectionWindowKey(args.dataset);
  await waitFor(() => {
    expect(args.onMembersRead).toHaveBeenLastCalledWith({
      method: 'GET',
      path: `/v1/collections/${key}/members`,
      cursor: start ? fixtureCursor(key, start) : null,
      limit: 100,
      returned: count,
      next: next === null ? null : fixtureCursor(key, next),
    });
    expect(collectionRows(canvasElement)).toHaveLength(count);
    if (count) {
      expect(canvasElement.querySelector('[data-collection-members]')).toHaveAttribute(
        'data-collection-layout',
        layout,
      );
      const title = args.dataset === 'sample' ? 'Snow Country' : fixtureWindowTitle(start);
      expect(within(collectionRows(canvasElement)[0]!).getByRole('link', { name: title })).toBeVisible();
    } else {
      expect(within(canvasElement).getByText(m.library_dynamic_page_reader_empty())).toBeVisible();
    }
  });
  const root = canvasElement.ownerDocument.documentElement;
  expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
}

export const WindowNavigation: Story = {
  tags: ['!dev'],
  args: { dataset: 'sparse' },
  play: async ({ args, canvasElement, step }) => {
    const canvas = within(canvasElement);
    async function nextWindow() {
      const more = await canvas.findByRole('link', {
        name: (name) => name.startsWith(memberPageLabel(m.library_next_page())),
      });
      more.focus();
      await expect(more).toHaveFocus();
      await userEvent.keyboard('{Enter}');
    }

    async function chooseLayout(label: string) {
      const views = () => within(canvas.getByRole('group', { name: m.library_layout() }));
      await userEvent.click(views().getByRole('button', { name: label }));
      await waitFor(() => expect(views().getByRole('button', { name: label, pressed: true })).toHaveFocus());
    }

    await step('Read 100 rows and distinguish two occurrences of one publication', async () => {
      await expectWindow(args, canvasElement, 0, 100, 100, 'list');
      const [first, second] = collectionRows(canvasElement);
      const title = fixtureWindowTitle(0);
      const firstLink = within(first!).getByRole('link', { name: title });
      const secondLink = within(second!).getByRole('link', { name: title });
      const firstHref = new URL(firstLink.getAttribute('href')!, 'https://rezics.invalid');
      const secondHref = new URL(secondLink.getAttribute('href')!, 'https://rezics.invalid');
      expect(firstHref.pathname).toBe(secondHref.pathname);
      expect(firstHref.searchParams.get('via')).not.toBe(secondHref.searchParams.get('via'));
      expect(first!.getAttribute('data-collection-member-id')).not.toBe(
        second!.getAttribute('data-collection-member-id'),
      );

      await expect(
        within(first!).getByText(
          'Survey copy. The folded river chart is filed with the notes from the winter crossing.',
        ),
      ).toBeVisible();
      await expect(
        within(second!).getByText('The second occurrence records a different observation of the same publication.'),
      ).toBeVisible();
    });

    await step('Follow the cursor through an empty window and replace the visible rows', async () => {
      await nextWindow();
      await expectWindow(args, canvasElement, 100, 0, 200, 'list');
      await nextWindow();
      await expectWindow(args, canvasElement, 200, 100, 300, 'list');
      await expect(canvas.queryByRole('link', { name: fixtureWindowTitle(0) })).toBeNull();
    });

    await step('Switch grid and list at the same cursor, then read the seven final rows', async () => {
      await chooseLayout(m.library_layout_grid());
      await expectWindow(args, canvasElement, 200, 100, 300, 'grid');
      await chooseLayout(m.library_layout_list());
      await expectWindow(args, canvasElement, 200, 100, 300, 'list');
      await nextWindow();
      await expectWindow(args, canvasElement, 300, 7, null, 'list');
      const last = canvas.getByRole('link', { name: fixtureWindowTitle(306) });
      last.focus();
      await expect(last).toHaveFocus();
      await expect(
        canvas.queryByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) }),
      ).toBeNull();
    });
    await step('Revisit the sparse page directly and jump back to the final seven', async () => {
      await userEvent.click(
        canvas.getByRole('link', { name: memberPageLabel(m.subject_connections_page_status({ page: 2 })) }),
      );
      await expectWindow(args, canvasElement, 100, 0, 200, 'list');
      await userEvent.click(
        await canvas.findByRole('link', { name: memberPageLabel(m.subject_connections_page_status({ page: 4 })) }),
      );
      await expectWindow(args, canvasElement, 300, 7, null, 'list');
    });
  },
};
