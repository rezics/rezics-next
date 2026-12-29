import type { CreativeTool, Instance } from '@rezics/launcher-contract';
import type { ResourceRow } from '../../resources';
import type { LibraryResourceKind } from '@rezics/library-contract';
import { libraryWindow } from './library-model';

export const resourceNames: Record<LibraryResourceKind, string> = {
  project: 'Project',
  repository: 'Repository',
  game: 'Game',
  software: 'Application',
  asset: 'Asset',
  book: 'Book',
  other: 'Other',
};

type Entry = { id: string; name: string; kind: string; time: number };
type ShelfItem =
  | { type: 'game'; game: Instance }
  | { type: 'tool'; tool: CreativeTool }
  | { type: 'resource'; row: ResourceRow };
export type ShelfEntry = Entry & ShelfItem;

export function resourceCardId({ scope, resourceId, targetId }: ResourceRow['ref']) {
  return ['resource', scope, resourceId, targetId].filter(Boolean).join('-');
}

// Each installation has its own history. Even an identical Subject never identifies a particular copy.
export function shelfEntries(
  games: readonly Instance[],
  played: Readonly<Record<string, number>>,
  tools: readonly CreativeTool[],
  resources: readonly ResourceRow[],
): ShelfEntry[] {
  const result: ShelfEntry[] = [];
  for (const game of games)
    result.push({
      type: 'game',
      game,
      id: 'installed-' + game.id,
      name: game.name,
      kind: game.kind,
      time: played[game.id] ?? 0,
    });
  for (const tool of tools) {
    const last = tool.last;
    const time = last && (last.outcome === 'opened' || last.outcome === 'closed') ? Date.parse(last.at) : 0;
    result.push({ type: 'tool', tool, id: 'tool-' + tool.id, name: tool.name, kind: 'Desktop tools', time });
  }
  for (const row of resources)
    result.push({
      type: 'resource',
      row,
      id: resourceCardId(row.ref),
      name: row.item.name,
      kind: resourceNames[row.item.kind],
      time: 0,
    });
  return result;
}

// Saved rows already have a bounded window per source. Device pagination must never
// conceal a whole page of matches or make a new remote page look identical to the last.
export function shelfWindow(entries: readonly ShelfEntry[], anchor?: string, earlier = 0, later = 0) {
  const local = entries.filter((entry) => entry.type !== 'resource');
  const { from, to } = libraryWindow(local, anchor, earlier, later);
  let localIndex = 0;
  const rows: { item: ShelfEntry; position: number }[] = [];
  for (const [index, item] of entries.entries()) {
    if (item.type !== 'resource') {
      const at = localIndex++;
      if (at < from || at >= to) continue;
    }
    rows.push({ item, position: index + 1 });
  }
  return { rows, previous: from, remaining: local.length - to };
}

export const deviceLabels = {
  all: 'Any device status',
  device: 'Installed or linked',
  unbound: 'Needs a link',
  install: 'Needs installation',
  online: 'Web links',
  review: 'Choose or review',
};
export type DeviceFilter = keyof typeof deviceLabels;

export function matchesDevice(entry: ShelfItem, filter: DeviceFilter) {
  if (filter === 'all' || filter === deviceState(entry)) return true;
  // A project can have a local component and still need a target choice.
  return (
    filter === 'device' &&
    entry.type === 'resource' &&
    entry.row.preview?.status === 'targets' &&
    entry.row.preview.linked.length > 0
  );
}

function deviceState(entry: ShelfItem): Exclude<DeviceFilter, 'all'> {
  if (entry.type === 'game')
    return entry.game.kind === 'minecraft' && !entry.game.minecraft?.prepared ? 'install' : 'device';
  if (entry.type === 'tool')
    return entry.tool.last?.outcome === 'missing' || entry.tool.last?.outcome === 'changed' ? 'review' : 'device';
  const { item, preview } = entry.row;
  if (item.targets.length === 1 && (item.targets[0]?.kind === 'roblox' || item.targets[0]?.kind === 'link'))
    return 'online';
  return preview?.status === 'linked' ? 'device' : preview?.status === 'unbound' ? 'unbound' : 'review';
}
