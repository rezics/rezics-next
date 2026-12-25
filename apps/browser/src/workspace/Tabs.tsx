import { trustedPage, workspacePage } from '@rezics/browser-contract/workspace';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { readableTab } from '../agent/page';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Columns2,
  FolderPlus,
  Globe2,
  MoreHorizontal,
  Moon,
  Pencil,
  Sparkles,
  Pin,
  PinOff,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import { Dialog, field } from './common';
import { errorText, selectSpace, siteLabel, type Run, type Workspace } from './library';
import { canSplit, separate } from './pairing';
import { canSleep, sleepTab } from './tabSleep';
import {
  assignWorkspaceTab,
  currentWorkspaceTab,
  membershipKey,
  moveWorkspaceTab,
  readMembership,
} from './tabMembership';

type Group = chrome.tabGroups.TabGroup;
type Tab = chrome.tabs.Tab & { id: number };

export function useTabs(space?: Workspace, spaces?: Workspace[]) {
  const [allTabs, setTabs] = useState<Tab[]>([]);
  const [owners, setOwners] = useState<Record<number, string>>({});
  const [groups, setGroups] = useState<Group[]>([]);
  const [error, setError] = useState('');
  const spaceId = space?.id;
  useEffect(() => {
    if (!chrome.tabs) {
      setError('This browser does not support managing open tabs.');
      return;
    }
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      if (document.hidden) return;
      try {
        const self = await chrome.tabs.getCurrent();
        const [list, groups, owners] = await Promise.all([
          chrome.tabs.query(self?.windowId == null ? { currentWindow: true } : { windowId: self.windowId }),
          chrome.tabGroups?.query({ windowId: self?.windowId }) ?? [],
          spaceId ? readMembership() : {},
        ]);
        if (current !== generation) return;
        setTabs(list.filter((tab): tab is Tab => tab.id != null && tab.id !== self?.id && !tab.incognito));
        setGroups(groups);
        setOwners(owners);
        setError('');
      } catch (e) {
        if (current === generation) setError(errorText(e));
      }
    }
    function changed(changes: Record<string, chrome.storage.StorageChange>) {
      if (changes[membershipKey]) void refresh();
    }
    function show() {
      void refresh();
      // A native address-bar navigation replaces the visible new tab page.
      // Remember that tab now, without claiming other windows or the reader.
      if (spaceId && !document.hidden && trustedPage(workspacePage))
        void chrome.tabs
          .getCurrent()
          .then((self) => self && assignWorkspaceTab(spaceId, self))
          .catch((e) => setError(errorText(e)));
    }
    const events = [
      chrome.tabs.onCreated,
      chrome.tabs.onUpdated,
      chrome.tabs.onMoved,
      chrome.tabs.onRemoved,
      chrome.tabs.onReplaced,
      chrome.tabs.onActivated,
      chrome.tabs.onAttached,
      chrome.tabs.onDetached,
      chrome.tabGroups?.onUpdated,
      chrome.tabGroups?.onCreated,
      chrome.tabGroups?.onRemoved,
    ];
    for (const event of events) event?.addListener(refresh);
    const session = chrome.storage?.session;
    session?.onChanged.addListener(changed);
    document.addEventListener('visibilitychange', show);
    show();
    return () => {
      ++generation;
      for (const event of events) event?.removeListener(refresh);
      session?.onChanged.removeListener(changed);
      document.removeEventListener('visibilitychange', show);
    };
  }, [spaceId]);

  const valid = new Set(spaces?.map((s) => s.id));
  const membership = new Map<number, string>();
  for (const tab of allTabs) {
    const id = owners[tab.id];
    if (id && valid.has(id)) membership.set(tab.id, id);
  }
  const unassigned = allTabs.filter((t) => !membership.has(t.id));
  const tabs = spaceId ? allTabs.filter((t) => (membership.get(t.id) ?? spaces?.[0]?.id) === spaceId) : allTabs;
  const visibleGroups = new Set(tabs.map((tab) => tab.groupId));
  return { tabs, groups: groups.filter((g) => visibleGroups.has(g.id)), allTabs, unassigned, membership, error };
}

export function tabSite(tab: Tab) {
  const address = tab.url || tab.pendingUrl;
  if (!address) return '';
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.origin + url.pathname;
  } catch {
    return '';
  }
}

function GroupFields({ group }: { group?: Group }) {
  return (
    <>
      <Label className="grid min-w-0 gap-2 leading-snug">
        Name
        <Input name="title" required maxLength={80} defaultValue={group?.title} />
      </Label>
      <Label className="grid min-w-0 gap-2 leading-snug">
        Color
        <NativeSelect className="w-full min-w-0" name="color" defaultValue={group?.color || 'green'}>
          {['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'].map((color) => (
            <option key={color} value={color}>
              {color[0].toUpperCase() + color.slice(1)}
            </option>
          ))}
        </NativeSelect>
      </Label>
    </>
  );
}

function GroupEditor({ tab, group, groups, close }: { tab?: Tab; group?: Group; groups: Group[]; close: () => void }) {
  const [choice, setChoice] = useState(tab?.groupId !== -1 ? String(tab?.groupId) : 'new');
  return (
    <Dialog
      title={group ? 'Edit tab group' : 'Move tab to group'}
      close={close}
      save={async (data) => {
        const title = field(data, 'title');
        const color = field(data, 'color') as Group['color'];
        if ((group || choice === 'new') && !title) throw new Error('Enter a group name.');
        if (group) return chrome.tabGroups.update(group.id, { title, color });
        if (!tab) return;
        if (choice === 'none') return chrome.tabs.ungroup(tab.id);
        if (choice === 'new') {
          const id = await chrome.tabs.group({ tabIds: tab.id });
          return chrome.tabGroups.update(id, { title, color });
        }
        return chrome.tabs.group({ tabIds: tab.id, groupId: Number(choice) });
      }}
    >
      {tab && (
        <Label className="grid min-w-0 gap-2 leading-snug">
          Group
          <NativeSelect className="w-full min-w-0" value={choice} onChange={(e) => setChoice(e.currentTarget.value)}>
            <option value="new">Create a group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title || 'Untitled · ' + g.color}
              </option>
            ))}
            {tab.groupId !== -1 && <option value="none">Remove from group</option>}
          </NativeSelect>
        </Label>
      )}
      {(group || choice === 'new') && <GroupFields group={group} />}
    </Dialog>
  );
}

function tabName(tab: Tab) {
  return tab.title || 'Tab ' + (tab.index + 1);
}

function isSplit(tab: Tab) {
  return (tab.splitViewId ?? -1) >= 0;
}

function tabIcon(tab: Tab) {
  if (tab.discarded) return Moon;
  if (tab.audible) return Volume2;
  if (isSplit(tab)) return Columns2;
  if (tab.pinned) return Pin;
  return Globe2;
}

type Move = { tab: Tab; from: Workspace; to: Workspace };

function BringTab({
  space,
  choices,
  move,
  close,
}: {
  space: Workspace;
  choices: Move[];
  move: (choice: Move) => Promise<void>;
  close: () => void;
}) {
  const [choice, choose] = useState<Move>();
  const available = choice && choices.some((c) => c.tab.id === choice.tab.id && c.from.id === choice.from.id);
  return (
    <Dialog
      title="Bring a tab here"
      close={close}
      disabled={!available}
      label={choice && isSplit(choice.tab) ? 'Move split' : 'Move tab'}
      save={async () => {
        if (choice) await move(choice);
      }}
    >
      <p>
        Move an open tab to <bdi className="font-semibold">{space.name}</bdi>.
        {choices.some((c) => isSplit(c.tab)) && ' Both sides of a split move together.'}
      </p>
      {!choices.length && <p>No other tabs in this window.</p>}
      <ul className="choices">
        {choices.map((entry) => {
          const { tab, from } = entry;
          const url = tabSite(tab);
          const selected = choice?.tab.id === tab.id;
          return (
            <li key={tab.id}>
              <Button
                type="button"
                className="w-full"
                variant={selected ? 'secondary' : 'ghost'}
                aria-pressed={selected}
                onClick={() => choose(entry)}
              >
                <span className="row-label flex-1">
                  <bdi>{tabName(tab)}</bdi>
                  <small className="destination">
                    <bdi>{from.name}</bdi>
                    {url && ' · ' + siteLabel(url)}
                    {isSplit(tab) && ' · Split'}
                  </small>
                </span>
                {selected && <Check />}
              </Button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

export function Tabs({
  space,
  spaces,
  split,
  state,
  run,
  addSite,
  ask,
}: {
  space: Workspace;
  spaces: Workspace[];
  split?: (tab: chrome.tabs.Tab) => void;
  ask: (tab: Tab) => void;
  state: ReturnType<typeof useTabs>;
  run: Run;
  addSite: (url: string, name: string) => void;
}) {
  const [editing, setEditing] = useState<{ group: Group } | { tab: Tab }>();
  const [bringing, bring] = useState(false);
  const [sleeping, reviewSleep] = useState<Tab>();
  const [discarding, setDiscarding] = useState(false);
  const [moved, setMoved] = useState<Move>();
  const receipt = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<number | 'bring' | null>(null);
  const { tabs, groups, allTabs, membership, error } = state;
  const byId = new Map(spaces.map((s) => [s.id, s]));
  const choices: Move[] = [];
  for (const tab of allTabs) {
    const from = byId.get(membership.get(tab.id) ?? spaces[0]!.id)!;
    if (from.id !== space.id) choices.push({ tab, from, to: space });
  }
  const destination = moved && membership.get(moved.tab.id) === moved.to.id ? byId.get(moved.to.id) : undefined;
  useEffect(() => {
    if (destination && !bringing) receipt.current?.focus();
  }, [moved, destination?.id, bringing]);
  useEffect(() => {
    if (sleeping || restoreFocus.current == null) return;
    const button = document.getElementById('workspace-tab-' + restoreFocus.current);
    if (button) {
      restoreFocus.current = null;
      requestAnimationFrame(() => button.focus());
    }
  });
  const reviewed = sleeping && tabs.find((tab) => tab.id === sleeping.id);
  const changed = sleeping && !discarding && (!reviewed || !canSleep(reviewed) || reviewed.url !== sleeping.url);
  const recent = tabs.length > 1 && tabs.reduce((a, b) => (a.lastAccessed > b.lastAccessed ? a : b));
  async function move(choice: Move) {
    await moveWorkspaceTab(choice.tab, choice.from.id, choice.to.id, space.id);
    setMoved(choice);
  }
  if (error) return <p role="alert">{error}</p>;
  const sections = new Map<number, Tab[]>();
  for (const tab of tabs) {
    if (!sections.has(tab.groupId)) sections.set(tab.groupId, []);
    sections.get(tab.groupId)!.push(tab);
  }
  return (
    <>
      {moved && destination && (
        <div ref={receipt} tabIndex={-1} className="actions mb-2 rounded-lg bg-muted px-3 py-1">
          <span role="status" className="min-w-0 flex-1">
            Moved {isSplit(moved.tab) ? 'split' : 'tab'} to <bdi className="font-semibold">{destination.name}</bdi>
          </span>
          {destination.id !== space.id && (
            <Button variant="outline" size="sm" onClick={() => run(() => selectSpace(destination.id))}>
              Switch
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              run(async () => {
                await moveWorkspaceTab(moved.tab, destination.id, moved.from.id, space.id);
                restoreFocus.current = moved.from.id === space.id ? moved.tab.id : 'bring';
                setMoved(undefined);
              })
            }
          >
            Undo
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={() => setMoved(undefined)}>
            <X />
          </Button>
        </div>
      )}
      {!chrome.storage.session && spaces.length > 1 ? (
        <p className="empty">
          This browser lists all live tabs in <bdi>{spaces[0]!.name}</bdi>.
        </p>
      ) : (
        !tabs.length && <p className="empty">No other tabs in this workspace.</p>
      )}
      {Array.from(sections, ([groupId, members]) => {
        const group = groups.find((g) => g.id === groupId);
        return (
          <div className="tab-group" key={groupId}>
            {(group || sections.size > 1) && (
              <div className="group-label">
                {group && <span className="dot" data-color={group.color} />}
                <strong>{group ? group.title || 'Untitled' : 'Ungrouped'}</strong>
                {group && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="ui-touch-target"
                    aria-label="Edit group"
                    title="Edit group"
                    onClick={() => setEditing({ group })}
                  >
                    <Pencil />
                  </Button>
                )}
              </div>
            )}
            <ul className="rows">
              {members.map((tab) => {
                const url = tabSite(tab);
                const name = tabName(tab);
                const path = url && siteLabel(url);
                const destination = path ? name + ' · ' + path : name;
                const Icon = tabIcon(tab);
                const pin = tab.pinned ? 'Unpin tab' : 'Pin tab';
                const entries: MenuEntry[] = [];
                if (readableTab(tab))
                  entries.push({
                    type: 'item',
                    label: 'Ask about this tab',
                    icon: <Sparkles />,
                    onSelect: () => ask(tab),
                  });
                if (split && canSplit(tab))
                  entries.push({ type: 'item', label: 'Split with…', icon: <Columns2 />, onSelect: () => split(tab) });
                if (isSplit(tab) && typeof chrome.tabs.unsplit === 'function')
                  entries.push({
                    type: 'item',
                    label: 'Separate tabs',
                    icon: <Columns2 />,
                    onSelect: () => run(() => separate(space.id, tab)),
                  });
                if (spaces.length > 1 && chrome.storage.session)
                  entries.push({
                    type: 'submenu',
                    label: isSplit(tab) ? 'Move split to workspace' : 'Move to workspace',
                    entries: spaces
                      .filter((s) => s.id !== space.id)
                      .map((to) => ({
                        type: 'item',
                        label: to.name,
                        onSelect: () => run(() => move({ tab, from: space, to })),
                      })),
                  });
                if (chrome.tabGroups && !tab.pinned)
                  entries.push({
                    type: 'item',
                    label: 'Move tab to group',
                    icon: <FolderPlus />,
                    onSelect: () => setEditing({ tab }),
                  });
                if (canSleep(tab))
                  entries.push({
                    type: 'item',
                    label: 'Sleep tab',
                    icon: <Moon />,
                    onSelect: () => reviewSleep(tab),
                  });
                entries.push(
                  {
                    type: 'item',
                    label: pin,
                    icon: tab.pinned ? <PinOff /> : <Pin />,
                    onSelect: () => run(() => chrome.tabs.update(tab.id, { pinned: !tab.pinned })),
                  },
                  { type: 'separator' },
                  {
                    type: 'destructive',
                    label: 'Close tab',
                    icon: <X />,
                    onSelect: () =>
                      run(async () => {
                        await currentWorkspaceTab(space.id, tab);
                        await chrome.tabs.remove(tab.id);
                      }),
                  },
                );
                return (
                  <ListRow key={tab.id}>
                    <Button
                      variant="ghost"
                      id={'workspace-tab-' + tab.id}
                      className="row-main"
                      onClick={() => run(() => chrome.tabs.update(tab.id, { active: true }))}
                    >
                      <Icon />
                      <span className="row-label">
                        <bdi>{name}</bdi>
                        {url && <small className="destination">{path}</small>}
                      </span>
                      {tab.discarded ? (
                        <small className="ms-auto shrink-0 font-medium">Sleeping</small>
                      ) : (
                        recent === tab && !!tab.lastAccessed && <small className="ms-auto shrink-0">Last active</small>
                      )}
                    </Button>
                    {url && (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="ui-touch-target"
                        title="Save site"
                        aria-label={'Save site ' + destination}
                        onClick={() => addSite(url, tab.title || '')}
                      >
                        <Star />
                      </Button>
                    )}
                    <Menu
                      title={path ? path.replaceAll('/', '/\u200b') : name}
                      entries={entries}
                      trigger={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="ui-touch-target"
                          title="More"
                          aria-label={'More actions for ' + destination}
                        >
                          <MoreHorizontal />
                        </Button>
                      }
                    />
                  </ListRow>
                );
              })}
            </ul>
          </div>
        );
      })}
      {!!choices.length && chrome.storage.session && (
        <Button id="workspace-tab-bring" className="ui-control mt-2" variant="outline" onClick={() => bring(true)}>
          <ArrowRightLeft /> Bring a tab here
        </Button>
      )}
      {sleeping && (
        <Dialog
          title="Sleep tab?"
          label="Sleep tab"
          disabled={changed}
          close={() => {
            restoreFocus.current ??= sleeping.id;
            setDiscarding(false);
            reviewSleep(undefined);
          }}
          save={async () => {
            // A successful discard can replace the tab before the dialog closes.
            setDiscarding(true);
            try {
              restoreFocus.current = await sleepTab(space.id, sleeping);
            } catch (e) {
              setDiscarding(false);
              throw e;
            }
          }}
        >
          <div>
            <bdi className="font-medium">{tabName(sleeping)}</bdi>
            {tabSite(sleeping) && (
              <p>
                <bdi dir="ltr">{siteLabel(tabSite(sleeping))}</bdi>
              </p>
            )}
          </div>
          {changed ? (
            <p role="alert">This tab changed. Cancel and choose an inactive web tab.</p>
          ) : (
            <p>
              The browser will unload this page to free memory. Unsaved changes may be lost. Select the tab to reload
              it.
            </p>
          )}
        </Dialog>
      )}
      {bringing && <BringTab space={space} choices={choices} move={move} close={() => bring(false)} />}
      {editing && <GroupEditor {...editing} groups={groups} close={() => setEditing(undefined)} />}
    </>
  );
}
