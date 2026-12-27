import { useEffect, useRef, useState } from 'react';
import { Bookmark, Columns2, PanelsTopLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ListRow } from '@rezics/ui/list-row';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Dialog, field } from './common';
import { describeLink, isLocal, isServer, siteLabel } from './library';
import { noteDisplay } from './note-library';
import {
  canSplit,
  compatible,
  layoutLimit,
  layoutItems,
  layoutTabs,
  type LayoutItem,
  focusLayoutTab,
  openLayout,
  reviewLayout,
  selectedLayout,
  splitTargets,
  type LayoutReview,
  PartialOpen,
  removeLayout,
  saveLayout,
  saveTabLayout,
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
  const [busy, setBusy] = useState(false);
  async function open(action: () => Promise<unknown>) {
    try {
      setBusy(true);
      await action();
    } catch (error) {
      if (error instanceof PartialOpen) setPartial(true);
      setBusy(false);
      throw error;
    }
  }
  return { open, partial, busy };
}

function itemDisplay(item: LayoutItem) {
  if (item.kind === 'note') {
    const { title, detail } = noteDisplay(item);
    return { title, detail: 'Note · ' + detail };
  }
  return { title: item.name, detail: item.kind === 'site' ? item.url : describeLink(item) };
}

function ItemLabel({ item, pair, pin }: { item: LayoutItem; pair?: boolean; pin?: boolean }) {
  const { title, detail } = itemDisplay(item);
  return (
    <span className="min-w-0">
      <bdi className="block font-medium wrap-anywhere">
        {title}
        {pin && <small> · New pin</small>}
      </bdi>
      <small className="block wrap-anywhere" dir={item.kind === 'note' ? 'auto' : 'ltr'}>
        {detail}
        {pair && item.kind === 'note' && ' · Saved version'}
      </small>
    </span>
  );
}

function OpeningOrder({
  items,
  split,
  remove,
  pins,
}: {
  items: LayoutItem[];
  split: boolean;
  remove?: (item: LayoutItem) => void;
  pins?: Set<string>;
}) {
  const paired = split && items.length >= 2;
  return (
    <ol aria-label="Opening order" className="grid min-w-0 gap-2">
      {items.map((item, i) => {
        const entry = (
          <>
            <span className={paired ? 'flex w-16 shrink-0' : 'shrink-0'}>
              <span className="status whitespace-nowrap">
                {i + 1}
                {paired && i < 2 && (i === 0 ? ' · Left' : ' · Right')}
              </span>
            </span>
            <ItemLabel item={item} pin={pins?.has(item.id)} />
          </>
        );
        return (
          <li key={item.id} className="flex min-w-0 items-center gap-3">
            {remove ? (
              <Label className="min-h-11 w-full min-w-0 cursor-pointer gap-3 leading-snug">
                <Checkbox checked onCheckedChange={() => remove(item)} />
                {entry}
              </Label>
            ) : (
              entry
            )}
          </li>
        );
      })}
    </ol>
  );
}

function OpenNotice({ items }: { items: LayoutItem[] }) {
  if (!items.length) return null;
  return (
    <p>
      {items.some((i) => i.kind === 'note') && 'Note references stay closed. '}
      {items.some((i) => i.kind === 'site') &&
        'Sites open with your existing sign-ins. Check each tab for load errors. '}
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
  toggle,
  pair = false,
}: {
  targets: T[];
  selected: T[];
  toggle: (item: T, checked: boolean) => void;
  pair?: boolean;
}) {
  const [query, search] = useState('');
  const term = query.trim().toLowerCase();
  const ready = pair && selected.length === 2;
  const visible = ready
    ? selected
    : targets.filter((item) => {
        if (!pair && selected.some((target) => target.id === item.id)) return false;
        if (!term) return true;
        const { title, detail } = 'kind' in item ? itemDisplay(item) : { title: item.title, detail: tabDetail(item) };
        return (
          (title + ' ' + detail).toLowerCase().includes(term) ||
          ('kind' in item && item.kind === 'note' && item.body.toLowerCase().includes(term))
        );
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
          const disabled = pair && index < 0 && selected.some((target) => !compatible(target, item));
          return (
            <Label key={item.id} className="grid min-w-0 gap-2 leading-snug has-aria-disabled:opacity-50">
              <Checkbox
                checked={index >= 0}
                disabled={disabled}
                onCheckedChange={(on) => {
                  search('');
                  toggle(item, on);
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
                {pair && index >= 0 && (
                  <span className="status shrink-0 whitespace-nowrap">{index ? 'Right' : 'Left'}</span>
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
      save={() => open(() => splitTargets(snapshot.space, selected))}
    >
      {!ready && (
        <p>
          {selected.length ? 'Choose the right tab.' : 'Choose a left tab, then a right tab.'} Saved items open in new
          tabs.
        </p>
      )}
      <Choices
        targets={[...snapshot.tabs, ...snapshot.items]}
        selected={selected}
        toggle={(item, on) => select(on ? [...selected, item] : selected.filter((target) => target.id !== item.id))}
        pair
      />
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

function LayoutFromTabs({ space, tabs, close, saved }: WindowProps & Close & { saved: (name: string) => void }) {
  const [snapshot] = useState(() => ({ space, choices: layoutTabs(space, tabs), total: tabs.length }));
  const [ids, select] = useState<number[]>([]);
  const [query, search] = useState('');
  const [start, setStart] = useState(0);
  const [review, setReview] = useState(false);
  const [name, rename] = useState('');
  const [saving, setSaving] = useState(false);
  const [split, setSplit] = useState<boolean>();
  const step = useRef<HTMLParagraphElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const { choices, total } = snapshot;
  const term = query.trim().toLowerCase();
  const visible = term
    ? choices.filter(({ item }) => {
        const { title, detail } = itemDisplay(item);
        return (title + ' ' + detail).toLowerCase().includes(term);
      })
    : choices;
  const selected = choices.filter(({ tabId }) => ids.includes(tabId));
  const pair = selected[0]?.splitViewId;
  const paired = supportsSplit() && (split ?? (pair != null && pair >= 0 && pair === selected[1]?.splitViewId));
  const pins = new Set(selected.filter((tab) => tab.pin).map((tab) => tab.item.id));
  const skipped = total - choices.length;
  const page = visible.slice(start, start + layoutLimit);
  const paged = visible.length > layoutLimit;
  useEffect(() => {
    if (review) input.current?.focus();
    else step.current?.focus();
  }, [review]);

  return (
    <Dialog
      title={review ? 'Review layout' : 'Layout from open tabs'}
      formClassName="flex max-h-[calc(85dvh-7rem)] flex-col gap-2 md:max-h-[calc(100dvh-10rem)] md:gap-4 [&>:not(.source-links,ol)]:shrink-0 [&>ol]:min-h-20"
      close={close}
      disabled={!name.trim() || selected.length < 2}
      label="Save layout"
      save={
        review
          ? async () => {
              setSaving(true);
              try {
                await saveTabLayout(snapshot.space, name.trim(), selected, paired);
                saved(name.trim());
              } catch (error) {
                setSaving(false);
                if (/quota/i.test(String(error)))
                  throw new Error('Profile storage is full. Free up space and try again.');
                throw error;
              }
            }
          : undefined
      }
    >
      <p ref={step} tabIndex={-1} className="outline-none">
        {review ? 'Save in ' : 'Choose 2–' + layoutLimit + ' tabs from '}
        <bdi className="font-semibold text-foreground">{snapshot.space.name}</bdi>.
        {review
          ? ' Anyone using this profile can see the saved links.'
          : ' Use public links only. Tabs stay open and keep their order.'}
      </p>
      {review ? (
        <>
          <Label className="grid min-w-0 gap-2 leading-snug">
            Layout name
            <Input
              ref={input}
              autoComplete="off"
              disabled={saving}
              value={name}
              onChange={(event) => rename(event.target.value)}
              required
              maxLength={60}
            />
          </Label>
          <div className="actions justify-between">
            <strong>Opening order · {selected.length}</strong>
            <Button
              type="button"
              size="sm"
              className="ui-control-sm"
              variant="outline"
              disabled={saving}
              onClick={() => setReview(false)}
            >
              Change tabs
            </Button>
          </div>
          <OpeningOrder items={selected.map(({ item }) => item)} split={paired} pins={pins} />
          {supportsSplit() && (
            <Label className="min-h-11">
              <Checkbox checked={paired} disabled={saving} onCheckedChange={setSplit} />
              Open the first two tabs side by side
            </Label>
          )}
          <p>
            {pins.size > 0 && (pins.size === 1 ? 'One site will be pinned. ' : pins.size + ' sites will be pinned. ')}
            {selected.some(({ item }) => item.kind === 'note') && 'Notes reopen as last saved. '}
            Page titles, history and drafts are excluded.
          </p>
        </>
      ) : (
        <>
          {skipped > 0 && (
            <p>
              {skipped} skipped. Only distinct HTTPS addresses and saved notes qualify. Loading and sleeping tabs,
              embedded credentials, queries and fragments are excluded.
            </p>
          )}
          {choices.length < 2 ? (
            <p>Open two different HTTPS pages or saved notes in this window, then try again.</p>
          ) : (
            <>
              {choices.length > filterThreshold && (
                <Input
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={(event) => {
                    search(event.target.value);
                    setStart(0);
                  }}
                  aria-label="Filter tabs"
                  placeholder="Find an address or note"
                />
              )}
              <div className="actions justify-between">
                <strong role="status">
                  {ids.length} of {Math.min(layoutLimit, choices.length)} selected
                </strong>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ui-control-sm"
                  disabled={!ids.length && !visible.length}
                  onClick={() => select(ids.length ? [] : page.map((tab) => tab.tabId))}
                >
                  {ids.length ? 'Clear selection' : paged ? 'Select page' : term ? 'Select matches' : 'Select all'}
                </Button>
              </div>
              {paged && (
                <div className="actions justify-between">
                  <Button
                    type="button"
                    size="sm"
                    className="ui-control-sm aria-disabled:pointer-events-none aria-disabled:text-muted-foreground"
                    variant="outline"
                    focusableWhenDisabled
                    disabled={!start}
                    onClick={() => setStart(start - layoutLimit)}
                  >
                    Previous
                  </Button>
                  <small role="status">
                    {start + 1}–{start + page.length} of {visible.length}
                  </small>
                  <Button
                    type="button"
                    size="sm"
                    className="ui-control-sm aria-disabled:pointer-events-none aria-disabled:text-muted-foreground"
                    variant="outline"
                    focusableWhenDisabled
                    disabled={start + page.length === visible.length}
                    onClick={() => setStart(start + layoutLimit)}
                  >
                    Next
                  </Button>
                </div>
              )}
              <div key={start} className="source-links min-h-20 min-w-0 divide-y px-1">
                {page.map(({ tabId, index, item, pin }) => {
                  const checked = ids.includes(tabId);
                  return (
                    <Label key={tabId} className="grid min-w-0 leading-snug">
                      <Checkbox
                        checked={checked}
                        disabled={!checked && ids.length >= layoutLimit}
                        onCheckedChange={(on) => select(on ? [...ids, tabId] : ids.filter((id) => id !== tabId))}
                      />
                      <span className="flex min-w-0 items-center gap-3">
                        <small className="shrink-0 tabular-nums">Tab {index + 1}</small>
                        <ItemLabel item={item} pin={pin} />
                      </span>
                    </Label>
                  );
                })}
                {!visible.length && <p role="status">No matches. Try another address or note.</p>}
              </div>
              <Button
                type="button"
                className="ui-control justify-self-end"
                disabled={selected.length < 2}
                onClick={() => setReview(true)}
              >
                Review layout
              </Button>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}

// A replacement keeps the original gap so that clearing it can offer that position again.
type LayoutSlot = { item: LayoutItem; missing?: number } | { item?: undefined; missing: number };

function LayoutEditor({ space, layout, close }: { space: Workspace; layout?: Layout } & Close) {
  const [snapshot] = useState(space);
  const name = useRef<HTMLInputElement>(null);
  const available = layoutItems(snapshot);
  const items = [...available.values()];
  const [slots, setSlots] = useState<LayoutSlot[]>(
    () =>
      layout?.itemIds.map((id, i) => {
        const item = available.get(id);
        return item ? { item } : { missing: i + 1 };
      }) ?? [],
  );
  const [replace, setReplace] = useState(0);
  const heading = useRef<HTMLElement>(null);
  const [split, setSplit] = useState(layout?.split ?? supportsSplit());
  const selected = slots.flatMap(({ item }) => item ?? []);
  const gaps = slots.flatMap((slot) => (slot.item ? [] : slot.missing));
  const canAdd = items.length >= 2 && items.length > selected.length && selected.length < layoutLimit;
  function toggle(item: LayoutItem, on: boolean) {
    if (!on) {
      setSlots(
        slots.flatMap((slot) => {
          if (slot.item?.id !== item.id) return slot;
          return slot.missing ? { missing: slot.missing } : [];
        }),
      );
    } else if (replace) {
      setSlots(slots.map((slot) => (slot.missing === replace ? { ...slot, item } : slot)));
      setReplace(0);
    } else {
      setSlots([...slots, { item }]);
    }
    heading.current?.focus();
  }
  return (
    <Dialog
      title={layout ? 'Edit layout' : 'New layout'}
      label={gaps.length && !replace ? 'Skip gaps and save' : layout ? 'Save changes' : 'Save layout'}
      close={close}
      disabled={selected.length < 2 || !!replace}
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
      <div className="grid min-w-0 gap-1">
        <strong ref={heading} tabIndex={-1} aria-live="polite">
          Opening order · {selected.length} selected
        </strong>
        {selected.length > 0 && (
          <OpeningOrder items={selected} split={split && supportsSplit()} remove={(item) => toggle(item, false)} />
        )}
        {items.length >= 2 && supportsSplit() && (
          <Label className="min-h-11">
            <Checkbox checked={split} onCheckedChange={setSplit} />
            Open the first two tabs side by side
          </Label>
        )}
        {split && !supportsSplit() && <p>Split view is unavailable here. Tabs open separately.</p>}
      </div>
      {gaps.length > 0 && (
        <div className="grid min-w-0 gap-2">
          <p role="status">
            {gaps.length === 1
              ? 'Saved tab ' + gaps[0] + ' is unavailable.'
              : 'Saved tabs ' + gaps.join(', ') + ' are unavailable.'}{' '}
            {replace
              ? 'Check an item below to replace tab ' + replace + '.'
              : canAdd
                ? 'Later tabs move up unless you choose a replacement.'
                : 'Later tabs move up to close gaps.'}
          </p>
          {canAdd && (
            <ChoiceField
              label="Next selection"
              className="min-h-11"
              value={String(replace)}
              onValueChange={(value) => setReplace(Number(value))}
              items={[
                { value: '0', label: 'Add to end' },
                ...gaps.map((position) => ({ value: String(position), label: 'Replace saved tab ' + position })),
              ]}
            />
          )}
        </div>
      )}
      {items.length < 2 ? (
        <p>
          Save at least two items first. Choose notes, files, folders, servers or HTTPS sites without queries or
          fragments.
        </p>
      ) : selected.length === layoutLimit ? (
        <p>To add another tab, clear one of the {layoutLimit} selected items.</p>
      ) : (
        canAdd && (
          <div className="grid min-w-0 gap-1">
            {!gaps.length && <p>Choose 2–{layoutLimit} links or notes. New selections go last.</p>}
            {gaps.length > 0 && selected.length < 2 && <p>Choose at least two tabs to save.</p>}
            <Choices targets={items} selected={selected} toggle={toggle} />
          </div>
        )
      )}
    </Dialog>
  );
}

function SwitchTab({ matches, slot }: { matches: LayoutReview['rows'][number]['matches']; slot: number }) {
  const [id, choose] = useState(matches.find((tab) => !tab.pendingUrl)?.id);
  const match = matches.find((tab) => tab.id === id);
  const label = (tab: (typeof matches)[number]) =>
    'Tab ' + (tab.index + 1) + (tab.pendingUrl ? ' · Loading' : tab.discarded ? ' · Sleeping' : '');
  if (!match) return <small>Opening now</small>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {matches.length > 1 && (
        <ChoiceField
          aria-label={'Open tabs for saved item ' + slot}
          className="ui-control-sm w-auto"
          value={String(match.id)}
          onValueChange={(value) => choose(Number(value))}
          items={matches.map((tab) => ({ value: String(tab.id), label: label(tab), disabled: !!tab.pendingUrl }))}
        />
      )}
      <Button type="submit" name="secondary" value={match.id} variant="outline" size="sm" className="ui-control-sm">
        {match.discarded ? 'Wake' : 'Switch to'} tab {match.index + 1}
      </Button>
    </div>
  );
}

export function RestoreLayout({ space, layout, tabs, close }: WindowProps & { layout: Layout } & Close) {
  const [review] = useState(() => reviewLayout(space, layout, tabs));
  const { rows, all, missing, existing, other } = review;
  const { open, partial, busy } = useOpenTargets();
  const [editing, edit] = useState(false);
  const [selected, select] = useState(() => new Set(missing));
  const { items, split } = selectedLayout(review, selected);
  const gaps = rows.length - all.length;
  if (editing) return <LayoutEditor space={review.space} layout={review.layout} close={close} />;
  return (
    <Dialog
      title="Open layout"
      label={items.length ? 'Open ' + items.length + (items.length === 1 ? ' tab' : ' tabs') : 'Open tabs'}
      close={close}
      disabled={partial || !items.length}
      formClassName="gap-2 [&_footer]:pt-2"
      save={() => open(() => openLayout(review, selected))}
      secondary={partial ? undefined : (id) => open(() => focusLayoutTab(review, Number(id)))}
    >
      <div className="grid min-w-0 gap-1">
        <strong>
          <bdi>{review.layout.name}</bdi>
        </strong>
        <p>
          {existing} matching · {other} other {other === 1 ? 'tab' : 'tabs'} in this workspace and window. All stay
          open.
        </p>
      </div>
      <fieldset disabled={partial || busy} className="grid min-w-0 gap-1">
        <legend className="font-semibold">
          {all.length ? 'Open in new tabs · ' + items.length + ' of ' + rows.length : 'Saved items'}
        </legend>
        {!!all.length && (
          <div className="actions">
            {!!missing.length && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ui-control-sm"
                onClick={() => select(new Set(missing))}
              >
                Missing ({missing.length})
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm"
              onClick={() => select(new Set(all))}
            >
              Select all
            </Button>
            <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={() => select(new Set())}>
              Clear
            </Button>
          </div>
        )}
        <ol
          aria-label="Opening order"
          className={
            'min-w-0 divide-y border-y ' +
            (items.length || gaps ? 'max-md:max-h-[clamp(10rem,calc(85dvh-29rem),38dvh)]' : '')
          }
        >
          {rows.map(({ item, matches, repeat }, index) => (
            <li key={index} className="grid min-w-0 gap-1 p-1.5">
              {item ? (
                <>
                  <Label className="grid min-h-11 min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-3 leading-snug">
                    <Checkbox
                      checked={selected.has(item.id)}
                      onCheckedChange={(checked) => {
                        const next = new Set(selected);
                        if (checked) next.add(item.id);
                        else next.delete(item.id);
                        select(next);
                      }}
                    />
                    <span className="grid min-w-0 gap-0.5">
                      <small>
                        {index + 1} ·{' '}
                        {matches.length > 1
                          ? 'Open in ' + matches.length + ' tabs'
                          : matches.length
                            ? 'Already open'
                            : 'Not open'}
                        {repeat && ' · Same address as ' + repeat}
                        {matches.length > 0 &&
                          selected.has(item.id) &&
                          (item.kind === 'note' ? ' · New tab with saved text' : ' · New copy')}
                      </small>
                      <ItemLabel item={item} />
                    </span>
                  </Label>
                  {!!matches.length && (
                    <div className="ms-7">
                      <SwitchTab matches={matches} slot={index + 1} />
                    </div>
                  )}
                </>
              ) : (
                <span className="ms-7 py-2 text-muted-foreground">{index + 1} · Item unavailable</span>
              )}
            </li>
          ))}
        </ol>
        {!!gaps && (
          <div className="actions">
            <p>{gaps} unavailable · Skipped this time</p>
            <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={() => edit(true)}>
              Edit layout
            </Button>
          </div>
        )}
      </fieldset>
      <div aria-live="polite" className="grid min-w-0 gap-1">
        {items.length ? (
          <p>
            Item {review.layout.itemIds.indexOf(items[0]!.id) + 1} becomes active.{' '}
            {split
              ? 'Items 1 and 2 open side by side.'
              : review.layout.split &&
                (supportsSplit() && rows[0]?.item && rows[1]?.item
                  ? 'Select 1 and 2 to split.'
                  : 'Tabs open separately.')}
          </p>
        ) : (
          <p>
            {!all.length
              ? 'Edit this layout to replace unavailable items.'
              : existing
                ? 'Switch to an open tab or select items for new tabs.'
                : 'Select items to open new tabs.'}
          </p>
        )}
        <OpenNotice items={items} />
      </div>
    </Dialog>
  );
}

type Action =
  { kind: 'split' | 'tabs' } | { kind: 'edit'; layout?: Layout } | { kind: 'remove' | 'open'; layout: Layout };

export function Layouts({ space, tabs }: WindowProps) {
  const [action, setAction] = useState<Action>();
  const create = useRef<HTMLButtonElement>(null);
  const [saved, setSaved] = useState<string>();
  const result = useRef<HTMLButtonElement>(null);
  const layouts = space.layouts ?? [];
  function close() {
    setAction(undefined);
    if (action?.kind === 'tabs' || (action?.kind === 'edit' && !action.layout)) {
      (result.current ?? create.current)?.focus();
      setSaved(undefined);
    }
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
          <Menu
            title="New layout"
            trigger={
              <Button ref={create} variant="outline" className="ui-control">
                <Plus />
                New layout
              </Button>
            }
            entries={[
              {
                type: 'item',
                label: 'From open tabs',
                icon: <PanelsTopLeft />,
                onSelect: () => setAction({ kind: 'tabs' }),
              },
              {
                type: 'item',
                label: 'From saved items',
                icon: <Bookmark />,
                onSelect: () => setAction({ kind: 'edit' }),
              },
            ]}
          />
        </div>
      </div>
      {!layouts.length ? (
        <p className="empty">Save a group of tabs to review and reopen together.</p>
      ) : (
        <ul className="rows">
          {layouts.map((layout) => {
            const split = layout.split && supportsSplit();
            const Icon = split ? Columns2 : PanelsTopLeft;
            const missing = layout.itemIds.some((id) => !available.has(id));
            return (
              <ListRow key={layout.id}>
                <Button
                  ref={layout.name === saved ? result : undefined}
                  variant="ghost"
                  className="row-main"
                  onClick={() => setAction({ kind: 'open', layout })}
                >
                  <span className="tile">
                    <Icon />
                  </span>
                  <span className="row-label">
                    <bdi>{layout.name}</bdi>
                    <small>
                      {missing
                        ? 'Item unavailable · Review layout'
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
      {action?.kind === 'tabs' && <LayoutFromTabs space={space} tabs={tabs} close={close} saved={setSaved} />}
      {action?.kind === 'edit' && <LayoutEditor space={space} layout={action.layout} close={close} />}
      {action?.kind === 'open' && <RestoreLayout space={space} tabs={tabs} layout={action.layout} close={close} />}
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
