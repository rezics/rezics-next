import { useRef, useState } from 'react';
import { Columns2, PanelsTopLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Dialog, field } from './common';
import { describeLink, isLocal, isServer, siteLabel } from './library';
import {
  canSplit,
  compatible,
  layoutLimit,
  layoutItems,
  type LayoutItem,
  openTargets,
  PartialOpen,
  removeLayout,
  saveLayout,
  supportsSplit,
  type Target,
} from './pairing';
import type { Layout, Workspace } from './store';

type WindowProps = { space: Workspace; tabs: chrome.tabs.Tab[] };
type Close = { close: () => void };
const filterThreshold = 6;

// A failed batch can already have opened a site. Require a fresh review before repeating it.
function useOpenTargets() {
  const [partial, setPartial] = useState(false);
  async function open(...args: Parameters<typeof openTargets>) {
    try {
      await openTargets(...args);
    } catch (error) {
      if (error instanceof PartialOpen) setPartial(true);
      throw error;
    }
  }
  return { open, partial };
}

function detail(item: LayoutItem) {
  if (item.kind === 'note') return 'Research note';
  return item.kind === 'site' ? item.url : describeLink(item);
}

function ItemLabel({ item, pair }: { item: LayoutItem; pair?: boolean }) {
  return (
    <span className="min-w-0">
      <bdi className="block font-medium wrap-anywhere">{item.name}</bdi>
      <small className="block wrap-anywhere" dir="ltr">
        {detail(item)}
        {pair && item.kind === 'note' && ' · Saved version'}
      </small>
    </span>
  );
}

function OpenNotice({ items }: { items: LayoutItem[] }) {
  if (!items.length) return null;
  return (
    <p>
      {items.some((i) => i.kind === 'note') && 'Note references stay closed. '}
      {items.some((i) => i.kind === 'site') && 'Sites open with your existing sign-ins. '}
      {items.some((i) => i.kind !== 'note' && isLocal(i)) &&
        'Open local files or folders in their tabs to check read access. '}
      {items.some((i) => i.kind !== 'note' && isServer(i)) && 'Servers wait for you to connect.'}
    </p>
  );
}

function tabDetail(tab: chrome.tabs.Tab) {
  const source = tab.url?.startsWith('http')
    ? siteLabel(tab.url)
    : tab.url?.includes('#note=')
      ? 'Research note'
      : 'Workspace link';
  return 'Tab ' + (tab.index + 1) + ' · ' + source;
}

function Choices<T extends Target>({
  targets,
  selected,
  select,
  pair = false,
}: {
  targets: T[];
  selected: T[];
  select: (items: T[]) => void;
  pair?: boolean;
}) {
  const [query, search] = useState('');
  const term = query.trim().toLowerCase();
  const ready = pair && selected.length === 2;
  const visible = ready
    ? selected
    : targets.filter((item) => {
        if (!term) return true;
        const label = 'kind' in item ? item.name + ' ' + detail(item) : item.title + ' ' + tabDetail(item);
        return label.toLowerCase().includes(term);
      });
  return (
    <>
      {!ready && targets.length > filterThreshold && (
        <Input
          type="search"
          value={query}
          onChange={(event) => search(event.target.value)}
          aria-label="Filter choices"
          placeholder={pair ? 'Find a tab, link or note' : 'Find a saved link or note'}
        />
      )}
      {!visible.length && term && <p role="status">No matches. Try a different name or address.</p>}
      <div className="source-links">
        {visible.map((item) => {
          const index = selected.findIndex((target) => target.id === item.id);
          const disabled =
            index < 0 &&
            (selected.length >= layoutLimit || (pair && selected.some((target) => !compatible(target, item))));
          return (
            <Label key={item.id} className="grid min-w-0 gap-2 leading-snug has-aria-disabled:opacity-50">
              <Checkbox
                checked={index >= 0}
                disabled={disabled}
                onCheckedChange={(on) => {
                  if (pair) search('');
                  select(on ? [...selected, item] : selected.filter((target) => target.id !== item.id));
                }}
              />
              <span className="flex min-w-0 items-center justify-between gap-2">
                {'kind' in item ? (
                  <ItemLabel item={item} pair={pair} />
                ) : (
                  <span className="grid min-w-0 gap-0.5">
                    <bdi className="truncate">{item.title || 'Untitled tab'}</bdi>
                    <small className="wrap-anywhere">{tabDetail(item)}</small>
                  </span>
                )}
                {index >= 0 && (
                  <span className="status shrink-0 whitespace-nowrap">
                    {pair ? (index ? 'Right' : 'Left') : index + 1}
                  </span>
                )}
              </span>
            </Label>
          );
        })}
      </div>
    </>
  );
}

export function SplitDialog({ space, tabs, first, close }: WindowProps & Close & { first?: chrome.tabs.Tab }) {
  const [snapshot] = useState(() => {
    const available = tabs.filter(canSplit);
    const preset = available.find((tab) => tab.id === first?.id && tab.url === first?.url);
    return {
      space,
      preset,
      tabs: preset ? [preset, ...available.filter((tab) => tab !== preset)] : available,
      items: [...layoutItems(space).values()],
    };
  });
  const [selected, select] = useState<Target[]>(snapshot.preset ? [snapshot.preset] : []);
  const { open, partial } = useOpenTargets();
  const items = selected.filter((v): v is LayoutItem => 'kind' in v);
  const ready = selected.length === 2;
  const live = selected.find((target) => !('kind' in target));
  const separateGroups =
    live && snapshot.tabs.some((tab) => tab.groupId !== live.groupId || tab.pinned !== live.pinned);
  return (
    <Dialog
      title="Split view"
      label="Open side by side"
      close={close}
      disabled={!ready || partial}
      save={() => open(snapshot.space, selected, true)}
    >
      {!ready && (
        <p>
          {selected.length ? 'Choose the right tab.' : 'Choose a left tab, then a right tab.'} Saved items open in new
          tabs.
        </p>
      )}
      <Choices targets={[...snapshot.tabs, ...snapshot.items]} selected={selected} select={select} pair />
      {snapshot.tabs.length + snapshot.items.length < 2 ? (
        <p>Open another tab or save a link or note in this workspace first.</p>
      ) : (
        separateGroups && !ready && <p>Open tabs need the same group and pin status.</p>
      )}
      {ready && (
        <p>
          {items.length
            ? 'Saved items open in new tabs.'
            : 'The right tab moves next to the left tab. Both keep their contents.'}
        </p>
      )}
      <OpenNotice items={items} />
    </Dialog>
  );
}

function LayoutEditor({ space, layout, close }: { space: Workspace; layout?: Layout } & Close) {
  const [snapshot] = useState(space);
  const name = useRef<HTMLInputElement>(null);
  const available = layoutItems(snapshot);
  const items = [...available.values()];
  const [selected, select] = useState(() => layout?.itemIds.flatMap((id) => available.get(id) ?? []) ?? []);
  const [split, setSplit] = useState(layout?.split ?? supportsSplit());
  const missing = layout?.itemIds.some((id) => !available.has(id));
  return (
    <Dialog
      title={layout ? 'Edit layout' : 'New layout'}
      label={layout ? 'Save changes' : 'Save layout'}
      close={close}
      disabled={selected.length < 2}
      save={async (data) => {
        try {
          await saveLayout(snapshot, field(data, 'name'), selected, split, layout);
        } catch (error) {
          name.current?.select();
          throw error;
        }
      }}
    >
      <Label className="grid min-w-0 gap-2 leading-snug">
        Layout name
        <Input ref={name} name="name" defaultValue={layout?.name} required maxLength={60} />
      </Label>
      {missing && <p role="alert">An item is unavailable. Choose a replacement or save without it.</p>}
      {items.length < 2 ? (
        <p>
          Save at least two items first. Choose notes, files, folders, servers or HTTPS sites without queries or
          fragments.
        </p>
      ) : (
        <>
          <p>
            Choose 2–{layoutLimit} links or notes in opening order.
            {items.length > filterThreshold && ' ' + selected.length + ' selected.'}
          </p>
          <Choices targets={items} selected={selected} select={select} />
          {supportsSplit() && (
            <Label className="min-h-11">
              <Checkbox checked={split} onCheckedChange={setSplit} />
              Open the first two tabs side by side
            </Label>
          )}
        </>
      )}
    </Dialog>
  );
}

export function RestoreLayout({ space, layout, close }: { space: Workspace; layout: Layout } & Close) {
  const [snapshot] = useState(space);
  const { open, partial } = useOpenTargets();
  const available = layoutItems(snapshot);
  const items = layout.itemIds.flatMap((id) => available.get(id) ?? []);
  if (items.length !== layout.itemIds.length) return <LayoutEditor space={snapshot} layout={layout} close={close} />;
  const split = layout.split && supportsSplit();
  return (
    <Dialog
      title="Open layout"
      label={'Open ' + items.length + ' tabs'}
      close={close}
      disabled={partial}
      save={() => open(snapshot, items, split, layout)}
    >
      <strong>
        <bdi>{layout.name}</bdi>
      </strong>
      <p>
        {split
          ? 'The first two tabs open side by side.'
          : layout.split
            ? 'Split view is unavailable here. Each item opens in a separate tab.'
            : 'Each item opens in a new tab.'}{' '}
        Existing tabs stay open.
      </p>
      <ol className="grid gap-3">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-3">
            <span className="status">{i + 1}</span>
            <ItemLabel item={item} />
          </li>
        ))}
      </ol>
      <OpenNotice items={items} />
    </Dialog>
  );
}

type Action = { kind: 'split' } | { kind: 'edit'; layout?: Layout } | { kind: 'remove' | 'open'; layout: Layout };

export function Layouts({ space, tabs }: WindowProps) {
  const [action, setAction] = useState<Action>();
  const create = useRef<HTMLButtonElement>(null);
  const layouts = space.layouts ?? [];
  function close() {
    setAction(undefined);
    if (action?.kind === 'remove' && !layouts.some((layout) => layout.id === action.layout.id)) create.current?.focus();
  }
  const available = layoutItems(space);
  return (
    <section id="layouts">
      <div className="section-head">
        <h2>Layouts</h2>
        <div className="actions">
          {supportsSplit() && (
            <Button variant="outline" className="ui-control" onClick={() => setAction({ kind: 'split' })}>
              <Columns2 />
              Split tabs
            </Button>
          )}
          <Button ref={create} variant="outline" className="ui-control" onClick={() => setAction({ kind: 'edit' })}>
            <Plus />
            New layout
          </Button>
        </div>
      </div>
      {!layouts.length ? (
        <p className="empty">Save links and notes to open together.</p>
      ) : (
        <ul className="rows">
          {layouts.map((layout) => {
            const split = layout.split && supportsSplit();
            const Icon = split ? Columns2 : PanelsTopLeft;
            const missing = layout.itemIds.some((id) => !available.has(id));
            return (
              <ListRow key={layout.id}>
                <Button variant="ghost" className="row-main" onClick={() => setAction({ kind: 'open', layout })}>
                  <span className="tile">
                    <Icon />
                  </span>
                  <span className="row-label">
                    <bdi>{layout.name}</bdi>
                    <small>
                      {missing
                        ? 'Item unavailable · Edit layout'
                        : layout.itemIds.length + ' tabs' + (split ? ' · Split view' : '')}
                    </small>
                  </span>
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="ui-touch-target"
                  title="Edit layout"
                  aria-label={'Edit layout ' + layout.name}
                  onClick={() => setAction({ kind: 'edit', layout })}
                >
                  <Pencil />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="ui-touch-target"
                  title="Remove layout"
                  aria-label={'Remove layout ' + layout.name}
                  onClick={() => setAction({ kind: 'remove', layout })}
                >
                  <Trash2 />
                </Button>
              </ListRow>
            );
          })}
        </ul>
      )}
      {action?.kind === 'split' && <SplitDialog space={space} tabs={tabs} close={close} />}
      {action?.kind === 'edit' && <LayoutEditor space={space} layout={action.layout} close={close} />}
      {action?.kind === 'open' && <RestoreLayout space={space} layout={action.layout} close={close} />}
      {action?.kind === 'remove' && (
        <Dialog
          title="Remove layout?"
          label="Remove layout"
          danger
          close={close}
          save={() => removeLayout(space, action.layout)}
        >
          <p>
            Remove <bdi>{action.layout.name}</bdi> from this workspace? Your notes, links and tabs stay in place.
          </p>
        </Dialog>
      )}
    </section>
  );
}
