import { NotebookPen, PanelsTopLeft } from 'lucide-react';
import type { Command } from './CommandBar';
import { folderPath } from './folders';
import { describeLink, openItem, siteLabel, type Run, type Workspace } from './library';
import { noteDisplay, noteMatch, openNote, type ResearchNote } from './note-library';
import { openAccountNote } from './account-library';
import { resourceIcon } from './Resources';
import { tabSite, type useTabs } from './Tabs';

// Both the side panel and the new tab search the same workspace. A live tab
// activates in place. A saved resource always opens its own destination.
export function destinations(
  space: Workspace,
  tabs: ReturnType<typeof useTabs>['tabs'],
  run: Run,
  personal?: ResearchNote[],
) {
  const live: Command[] = tabs.map((tab) => {
    const url = tabSite(tab);
    return {
      title: tab.title || 'Tab ' + (tab.index + 1),
      effect: 'Switch to tab',
      icon: PanelsTopLeft,
      detail: url ? siteLabel(url) : 'Browser',
      address: url,
      action: () => run(() => chrome.tabs.update(tab.id, { active: true })),
    };
  });
  const notes: Command[] = (personal ?? space.notes ?? [])
    .toSorted((a, b) => b.updated - a.updated)
    .map((note) => ({
      ...noteDisplay(note),
      effect: personal ? 'Open account note' : 'Open note',
      matchDetail: (needle: string) => noteMatch(note, needle),
      icon: NotebookPen,
      action: () => run(() => (personal ? openAccountNote(space.id, note.id) : openNote(space.id, note.id))),
    }));
  const links: Command[] = space.items.map((item) => ({
    title: item.name,
    effect: 'Open new tab',
    icon: resourceIcon(item),
    detail: [describeLink(item), folderPath(space.folders ?? [], item.folderId)].filter(Boolean).join(' · '),
    address: item.kind === 'site' ? item.url.split(/[?#]/, 1)[0] : undefined,
    action: () => run(() => openItem(item, space.id)),
  }));
  return { live, notes, links };
}
