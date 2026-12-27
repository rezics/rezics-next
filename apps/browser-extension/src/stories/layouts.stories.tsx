import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { Layouts } from '../../../browser/src/workspace/Layouts';
import { key, type Workspace } from '../../../browser/src/workspace/store';
import css from '../../../browser/src/workspace/style.css?inline';
import { useRecord } from './record';

const guide = 'f8ab281e-eaa9-4899-82fa-7d0b4cb79c9e';
const schedule = 'd125c385-3908-44a6-aec9-19728484bdb6';
const archive = '59ff19df-6182-4ba3-9627-c5daca9f3387';
const log = 'ca92a165-124f-4023-9429-8d3eebdf964e';
const observations = '63cb4eca-4e84-4e8d-9d9f-8739b1296de4';
const coast: Workspace = {
  id: 'coast',
  name: 'Coastal survey',
  items: [
    { id: guide, kind: 'site', name: 'Harbor atlas', url: 'https://charts.example.invalid/harbor' },
    { id: schedule, kind: 'file', name: 'Recording schedule.txt' },
    {
      id: archive,
      kind: 'sftp',
      name: 'Archive',
      host: 'field-recordings.northern-archive.example.invalid',
      port: 2222,
      username: 'mira',
    },
    {
      id: '77483182-d1ff-4527-9ebd-bdeff1317562',
      kind: 'directory',
      name: 'Field recordings · northern coastline, September',
    },
    {
      id: '641bc482-4c7b-4daa-883d-f49b25ab8e08',
      kind: 'site',
      name: 'Tide tables',
      url: 'https://charts.example.invalid/tides?day=7',
    },
  ],
  notes: [
    {
      id: log,
      name: 'Dawn sound map',
      updated: 1788307200000,
      body: 'Compare wind in the two channels.',
      references: [archive, guide],
    },
    {
      id: observations,
      name: 'Observations · North Bay',
      updated: 1788317200000,
      body: 'Listen for sandpipers.',
      references: [guide],
    },
  ],
  layouts: [
    { id: 'listen', name: 'Listening review', itemIds: [archive, log, schedule], split: true },
    { id: 'record', name: 'Recording session', itemIds: [guide, schedule, archive], split: true },
    { id: 'upload', name: 'Upload recordings', itemIds: [schedule, archive], split: false },
  ],
};

const component = 'chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde/';
const live = [
  { id: 1, index: 1, title: 'Weather forecast', url: 'https://weather.example.invalid/local' },
  { id: 2, index: 2, title: 'Boat schedule', url: 'https://ferry.example.invalid/schedule?trip=2' },
  { id: 3, index: 3, title: 'Coastal survey · North Bay', url: 'https://survey.example.invalid/north' },
  {
    id: 4,
    index: 4,
    title: 'Observations · North Bay',
    url: component + 'index.html#note=' + observations,
  },
].map(
  (tab) => ({ ...tab, windowId: 1, groupId: -1, splitViewId: -1, pinned: false, incognito: false }) as chrome.tabs.Tab,
);

// The preview records requests inside this frame. It never navigates, reads a file or contacts a server.
function LayoutPreview({
  unsupported,
  removed,
  removeWhileOpening,
}: {
  unsupported?: boolean;
  removed?: boolean;
  removeWhileOpening?: 'file' | 'note';
}) {
  const record = useRecord();
  const [space, setSpace] = useState<Workspace>();
  const [tabs, setTabs] = useState(live);
  useEffect(() => {
    const original = Object.getOwnPropertyDescriptor(window, 'chrome');
    let current = structuredClone(coast);
    if (removed) current.items = current.items.filter((item) => item.id !== schedule);
    let list = structuredClone(live);
    let next = list.length + 1;
    let nextSplit = 0;
    const get = (id: number) => list.find((tab) => tab.id === id)!;
    const pair = (ids: number[]) => {
      const group = ++nextSplit;
      list = list.map((tab) => (ids.includes(tab.id!) ? { ...tab, splitViewId: group } : tab));
      setTabs(list);
      return group;
    };
    const host = {
      storage: {
        local: {
          get: async () => ({ [key]: { current: current.id, spaces: [structuredClone(current)] } }),
          set: async (values: Record<string, { spaces: Workspace[] }>) => {
            current = structuredClone(values[key]!.spaces[0]!);
            setSpace(current);
          },
        },
      },
      runtime: { getURL: (route: string) => component + route },
      tabs: {
        getCurrent: async () => ({ id: 0, windowId: 1, incognito: false }),
        query: async () => structuredClone(list),
        get: async (id: number) => get(id),
        createSplit: unsupported ? undefined : async (ids: number[]) => pair(ids),
        move: async (id: number, { index }: { index: number }) => {
          const tab = get(id);
          list = list.filter((t) => t !== tab);
          list.splice(index - 1, 0, tab);
          list = list.map((t, i) => ({ ...t, index: i + 1 }));
          setTabs(list);
        },
        create: async ({ url, splitWithTabId, index }: chrome.tabs.CreateProperties) => {
          const item =
            current.notes?.find((note) => url === component + 'index.html#note=' + note.id) ??
            current.items.find((i) => (i.kind === 'site' ? i.url === url : url?.endsWith('#item=' + i.id)));
          const id = next++;
          const place = index ?? (splitWithTabId == null ? list.length + 1 : get(splitWithTabId).index + 1);
          list = [...list];
          list.splice(place - 1, 0, { ...live[0]!, id, index: place, title: item?.name, url });
          list = list.map((t, i) => ({ ...t, index: i + 1 }));
          if (removeWhileOpening === 'note' && item?.id === archive) {
            current = { ...current, notes: current.notes?.filter((note) => note.id !== log) };
            setSpace(current);
          }
          if (removeWhileOpening === 'file' && item?.id === guide) {
            current = { ...current, items: current.items.filter((saved) => saved.id !== schedule) };
            setSpace(current);
          }
          if (splitWithTabId != null) pair([splitWithTabId, id]);
          else setTabs(list);
          return get(id);
        },
        update: async (id: number) => {
          const active = get(id);
          const members = list.filter(
            (t) => t.id === id || (t.splitViewId !== -1 && t.splitViewId === active.splitViewId),
          );
          record((members.length > 1 ? 'Split view · ' : 'Active tab · ') + members.map((t) => t.title).join(' + '));
        },
      },
    };
    Object.assign(window, { chrome: host });
    setSpace(current);
    setTabs(list);
    return () => {
      if (original) Object.defineProperty(window, 'chrome', original);
      else Reflect.deleteProperty(window, 'chrome');
    };
  }, [record, unsupported, removed, removeWhileOpening]);
  return (
    <div className="min-h-dvh bg-background text-sm text-foreground">
      <main className="work" onClickCapture={() => record('')}>
        <style>{css}</style>
        {space && <Layouts space={space} tabs={tabs} />}
      </main>
    </div>
  );
}

const meta = {
  title: 'Workspace/Layouts',
  component: LayoutPreview,
  parameters: {
    docs: {
      description: {
        component:
          'Split two tabs from the survey window, pair an open tab with a saved link, or review a group of research notes, sites, files and servers. A simulated browser records the outcome here.',
      },
    },
  },
} satisfies Meta<typeof LayoutPreview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CoastalSurvey: Story = {};
export const ReviewDestinations: Story = {
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Recording session/ }));
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Open layout' });
  },
};
export const SeparateTabs: Story = { args: { unsupported: true }, play: ReviewDestinations.play };
export const ReplacedFile: Story = {
  args: { removed: true },
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Recording session/ }));
    const body = within(canvasElement.ownerDocument.body);
    const review = within(await body.findByRole('dialog', { name: 'Open layout' }));
    await expect(review.getByText('2 · Item unavailable')).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: 'Edit layout' }));
    const editor = within(await body.findByRole('dialog', { name: 'Edit layout' }));
    await expect(editor.getByRole('list', { name: 'Opening order' })).toHaveTextContent(/Harbor atlas.*Archive/);
    await expect(editor.getByRole('combobox', { name: 'Next selection' })).toHaveTextContent('Add to end');
    await expect(editor.queryByText('Tide tables')).toBeNull();
  },
};

export const ReplaceSplitPartner: Story = {
  tags: ['!dev', 'interaction'],
  args: ReplacedFile.args,
  play: async (context) => {
    await ReplacedFile.play!(context);
    const { canvas, canvasElement, userEvent } = context;
    const body = within(canvasElement.ownerDocument.body);
    const editor = within(body.getByRole('dialog'));
    editor.getByRole('checkbox', { name: /side by side/ }).focus();
    await userEvent.tab();
    await expect(editor.getByRole('combobox', { name: 'Next selection' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await body.findByRole('option', { name: 'Replace saved tab 2' }));
    await expect(editor.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await userEvent.click(editor.getByRole('checkbox', { name: /Dawn sound map/ }));
    const order = /Harbor atlas.*Dawn sound map.*Archive/;
    await expect(editor.getByRole('list', { name: 'Opening order' })).toHaveTextContent(order);
    await userEvent.click(editor.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: /^Recording session/ }));
    const review = within(await body.findByRole('dialog', { name: 'Open layout' }));
    await expect(review.getByRole('list', { name: 'Opening order' })).toHaveTextContent(order);
    await userEvent.click(review.getByRole('button', { name: 'Open 3 tabs' }));
    await expect(await canvas.findByText(/Split view · Harbor atlas \+ Dawn sound map/)).toBeVisible();
  },
};

export const ChangedWhileOpening: Story = {
  args: { removeWhileOpening: 'file' },
  play: async (context) => {
    await ReviewDestinations.play!(context);
    const review = within(await within(context.canvasElement.ownerDocument.body).findByRole('dialog'));
    const open = review.getByRole('button', { name: 'Open 3 tabs' });
    await context.userEvent.click(open);
    await expect(await review.findByRole('alert')).toHaveTextContent('Opened 1 of 3');
    await expect(open).toBeDisabled();
  },
};

export const ListeningReview: Story = {
  play: async ({ canvas, userEvent, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Listening review/ }));
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Open layout' });
  },
};

export const NoteRemovedWhileOpening: Story = {
  args: { removeWhileOpening: 'note' },
  play: async (context) => {
    await ListeningReview.play!(context);
    const review = within(await within(context.canvasElement.ownerDocument.body).findByRole('dialog'));
    await context.userEvent.click(review.getByRole('button', { name: 'Open 3 tabs' }));
    await expect(await review.findByRole('alert')).toHaveTextContent(/Opened 1 of 3.*research note/);
  },
};
