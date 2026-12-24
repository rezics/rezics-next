import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { readableTab } from '../agent/page';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { useEffect, useState } from 'react';
import { FolderPlus, Globe2, MoreHorizontal, Pencil, Sparkles, Pin, PinOff, Star, Volume2, X } from 'lucide-react';
import { Dialog, field } from './common';
import { errorText, siteLabel, type Run } from './library';

type Group = chrome.tabGroups.TabGroup;
type Tab = chrome.tabs.Tab & { id: number };

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [error, setError] = useState('');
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
        const [list, groups] = await Promise.all([
          chrome.tabs.query({ currentWindow: true }),
          chrome.tabGroups?.query({ windowId: self?.windowId }) ?? [],
        ]);
        if (current !== generation) return;
        setTabs(list.filter((tab): tab is Tab => tab.id != null && tab.id !== self?.id));
        setGroups(groups);
        setError('');
      } catch (e) {
        setError(errorText(e));
      }
    }
    const events = [
      chrome.tabs.onCreated,
      chrome.tabs.onUpdated,
      chrome.tabs.onMoved,
      chrome.tabs.onRemoved,
      chrome.tabs.onActivated,
      chrome.tabs.onAttached,
      chrome.tabs.onDetached,
      chrome.tabGroups?.onUpdated,
      chrome.tabGroups?.onCreated,
      chrome.tabGroups?.onRemoved,
    ];
    for (const event of events) event?.addListener(refresh);
    document.addEventListener('visibilitychange', refresh);
    void refresh();
    return () => {
      ++generation;
      for (const event of events) event?.removeListener(refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return { tabs, groups, error };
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

export function Tabs({
  state,
  run,
  addSite,
  ask,
}: {
  ask: (tab: Tab) => void;
  state: ReturnType<typeof useTabs>;
  run: Run;
  addSite: (url: string, name: string) => void;
}) {
  const [editing, setEditing] = useState<{ group: Group } | { tab: Tab }>();
  const { tabs, groups, error } = state;
  if (error) return <p role="alert">{error}</p>;
  if (!tabs.length) return <p className="empty">Your other tabs in this window will appear here.</p>;
  const sections = new Map<number, Tab[]>();
  for (const tab of tabs) {
    if (!sections.has(tab.groupId)) sections.set(tab.groupId, []);
    sections.get(tab.groupId)!.push(tab);
  }
  return (
    <>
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
                const name = tab.title || 'Tab ' + (tab.index + 1);
                const path = url && siteLabel(url);
                const destination = path ? name + ' · ' + path : name;
                const pin = tab.pinned ? 'Unpin tab' : 'Pin tab';
                const entries: MenuEntry[] = [];
                if (readableTab(tab))
                  entries.push({
                    type: 'item',
                    label: 'Ask about this tab',
                    icon: <Sparkles />,
                    onSelect: () => ask(tab),
                  });
                if (chrome.tabGroups && !tab.pinned)
                  entries.push({
                    type: 'item',
                    label: 'Move tab to group',
                    icon: <FolderPlus />,
                    onSelect: () => setEditing({ tab }),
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
                    onSelect: () => run(() => chrome.tabs.remove(tab.id)),
                  },
                );
                return (
                  <ListRow key={tab.id}>
                    <Button
                      variant="ghost"
                      className="row-main"
                      onClick={() => run(() => chrome.tabs.update(tab.id, { active: true }))}
                    >
                      {tab.audible ? <Volume2 /> : <Globe2 />}
                      <span className="row-label">
                        <bdi>{name}</bdi>
                        {url && <small className="destination">{path}</small>}
                      </span>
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
      {editing && <GroupEditor {...editing} groups={groups} close={() => setEditing(undefined)} />}
    </>
  );
}
