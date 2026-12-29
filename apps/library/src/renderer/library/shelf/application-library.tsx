import { ListToolbar } from '@rezics/ui/toolbar';
import { LibraryRailItem } from '@rezics/ui/library-rail';
import { libraryLimits, type CreativeTool, type Instance, type WorkspaceKey } from '@rezics/launcher-contract';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { Input } from '@rezics/ui/shadcn/input';
import { AppWindow, Gamepad2, LibraryBig, PanelsTopLeft, Pin, Plus, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { ToolIcon, type useCreativeTools } from '../../../plugins/creative-tools';
import { Failure } from '../../actions';
import { LibraryLayoutSwitch } from './installed-games';
import { GameArt } from './library-covers';
import { collator, gameTerms, kinds } from '../model/library-model';
import type { LibraryState } from '../model/library-state';
import type { WorkspaceState } from '../../workspaces';

type Tools = ReturnType<typeof useCreativeTools>;
type Entry = { key: WorkspaceKey; name: string; detail: string; time: number } & (
  | { game: Instance; tool?: never }
  | { tool: CreativeTool; game?: never }
);

function matchesTool(tool: CreativeTool, term: string) {
  return [tool.name, tool.path].some((text) => text.normalize('NFKC').toLowerCase().includes(term));
}

export function useApplications(library: LibraryState, tools: Tools, workspaces: WorkspaceState) {
  const { index, filter } = library;
  const { active, includes } = workspaces;
  const entries = useMemo(() => {
    const items = new Map<WorkspaceKey, Entry>();
    for (const game of index.all) {
      const key: WorkspaceKey = `game:${game.id}`;
      items.set(key, {
        key,
        name: game.name,
        game,
        detail: index.editionLabels.get(game.id) ?? kinds[game.kind],
        time: index.lastPlayed[game.id] ?? 0,
      });
    }
    for (const tool of tools.data ?? []) {
      const key: WorkspaceKey = `tool:${tool.id}`;
      const last = tool.last;
      const time = last && (last.outcome === 'closed' || last.outcome === 'opened') ? Date.parse(last.at) : 0;
      items.set(key, { key, name: tool.name, tool, detail: tool.path, time });
    }
    return items;
  }, [index, tools.data]);
  const scopedTools = useMemo(() => tools.data?.filter((tool) => includes(`tool:${tool.id}`)), [tools.data, includes]);
  const term = filter.query?.normalize('NFKC').toLowerCase().trim() ?? '';
  const visibleTools = useMemo(
    () => (term ? scopedTools?.filter((tool) => matchesTool(tool, term)) : scopedTools),
    [term, scopedTools],
  );
  const pins = useMemo(() => active.pins.flatMap<Entry>((key) => entries.get(key) ?? []), [entries, active.pins]);
  const recent = useMemo(() => {
    const latest: Entry[] = [];
    if (!active.showRecent || active.rule === 'games') return latest;
    const pinned = new Set(active.pins);
    if (active.id !== 'all')
      return active.recent.flatMap((key) => (!pinned.has(key) && entries.has(key) ? [entries.get(key)!] : []));
    for (const entry of entries.values()) {
      if (!entry.time || !includes(entry.key) || pinned.has(entry.key)) continue;
      const position = latest.findIndex((other) => other.time < entry.time);
      if (position < 0 && latest.length === 6) continue;
      latest.splice(position < 0 ? latest.length : position, 0, entry);
      latest.length = Math.min(latest.length, 6);
    }
    return latest;
  }, [entries, includes, active]);
  return { entries, scopedTools, visibleTools, pins, recent, term };
}
type Apps = ReturnType<typeof useApplications>;
function EntryIcon({ entry }: { entry: Entry }) {
  return (
    <span className="rail-thumbnail" aria-hidden>
      {entry.game ? <GameArt game={entry.game} compact /> : <ToolIcon tool={entry.tool} />}
    </span>
  );
}

type ShortcutsProps = {
  entries: Entry[];
  openGame: (game: Instance) => void;
  openTool: (tool: CreativeTool) => void;
  recent?: boolean;
  label?: string;
};
export function Shortcuts({ entries, openGame, openTool, recent, label }: ShortcutsProps) {
  if (!entries.length) return null;
  return (
    <section className="app-shortcuts">
      <h2>{label ?? (recent ? 'Recently used' : 'Pinned')}</h2>
      {entries.map((entry) => (
        <LibraryRailItem
          key={entry.key}
          label={<bdi>{entry.name}</bdi>}
          detail={(entry.tool || entry.detail !== kinds[entry.game.kind]) && entry.detail}
          thumbnail={<EntryIcon entry={entry} />}
          render={(content) => (
            <button
              type="button"
              title={entry.name + ' · ' + entry.detail}
              onClick={() => (entry.game ? openGame(entry.game) : openTool(entry.tool))}
            >
              {content}
            </button>
          )}
        />
      ))}
    </section>
  );
}

export function ApplicationRail({
  library,
  apps,
  close,
  openGame,
  openTool,
  home,
  existing,
  resources,
}: {
  library: LibraryState;
  apps: Apps;
  close: () => void;
  home: boolean;
  existing?: (() => void) | undefined;
  resources?: ReactNode;
} & Pick<ShortcutsProps, 'openGame' | 'openTool'>) {
  const shortcuts = { openGame, openTool };
  const toolMatches = apps.visibleTools ?? [];
  const matches = apps.term
    ? [
        ...toolMatches.slice(0, 30).map((tool) => apps.entries.get(`tool:${tool.id}`)!),
        ...library.matched.slice(0, 30).map((game) => apps.entries.get(`game:${game.id}`)!),
      ]
    : [];
  return (
    <>
      <div className="rail-home">
        <Button variant="ghost" aria-current={home ? 'page' : undefined} onClick={() => library.browse()}>
          <LibraryBig /> Applications <span>{library.scope.all.length + (apps.scopedTools?.length ?? 0)}</span>
        </Button>
      </div>
      <div className="rail-search">
        <label className="installed-search">
          <Search aria-hidden />
          <Input
            id="library-search"
            type="search"
            aria-label="Search workspace"
            placeholder="Search workspace"
            value={library.filter.query ?? ''}
            maxLength={libraryLimits.query}
            onChange={(event) => library.change({ query: event.currentTarget.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') close();
            }}
          />
        </label>
      </div>
      <div className="rail-games">
        {apps.term ? (
          matches.length ? (
            <Shortcuts {...shortcuts} entries={matches.slice(0, 30)} label="Matches" />
          ) : (
            <p className="rail-empty">No matches in this workspace.</p>
          )
        ) : (
          <>
            {resources}
            <Shortcuts {...shortcuts} entries={apps.pins} />
            <Shortcuts {...shortcuts} recent entries={apps.recent} />
            {!resources && !apps.pins.length && !apps.recent.length && (
              <p className="rail-empty">Pin applications from their Workspaces menu for quick access here.</p>
            )}
          </>
        )}
      </div>
      {existing && (
        <Button variant="ghost" className="rail-add" onClick={existing}>
          <Plus /> Add existing
        </Button>
      )}
    </>
  );
}

export function WorkspaceButton({
  state,
  entry,
}: {
  state: WorkspaceState;
  entry: Pick<Entry, 'key' | 'name' | 'detail'>;
}) {
  const pinned = state.active.pins.includes(entry.key);
  const Icon = pinned ? Pin : PanelsTopLeft;
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={'Workspaces for ' + entry.name}
      aria-description={entry.detail}
      title={pinned ? 'Pinned · Manage workspaces' : 'Workspaces and pinning'}
      onClick={() => state.membership(entry.key, entry.name, entry.detail)}
    >
      <Icon fill={pinned ? 'currentColor' : 'none'} />
    </Button>
  );
}

export function ApplicationJump({ toolCount, gameCount }: { toolCount: number; gameCount: number }) {
  if (!toolCount || !gameCount) return null;
  function jump(id: string) {
    const heading = document.getElementById(id);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }
  return (
    <nav className="app-jump" aria-label="Jump to applications">
      <Button className="ui-control-sm" variant="ghost" size="sm" onClick={() => jump('creative-tools-title')}>
        <AppWindow /> Tools · {toolCount}
      </Button>
      <Button className="ui-control-sm" variant="ghost" size="sm" onClick={() => jump('app-games')}>
        <Gamepad2 /> Games · {gameCount}
      </Button>
    </nav>
  );
}

export function ApplicationShelf({
  state,
  addTool,
  addGame,
  existing,
  children,
  apps,
  tools,
  library,
  hasGames,
}: {
  state: WorkspaceState;
  addTool: () => void;
  addGame: () => void;
  existing?: (() => void) | undefined;
  children: ReactNode;
  apps: Apps;
  tools: Tools;
  library: LibraryState;
  hasGames: boolean;
}) {
  const { active } = state;
  const canAdd = !!tools.data && !tools.error && !tools.picker.pending;
  const toolCount = apps.visibleTools?.length ?? 0;
  const count = toolCount + library.visible.length;
  const empty = !count && !!tools.data && !tools.error && (!hasGames || (!!library.data && !library.error));
  const chooseExisting = active.rule === 'manual' && apps.entries.size > 0 && existing;
  return (
    <>
      <ListToolbar
        className="shelf-heading app-heading"
        label={active.name}
        scope={
          <h1>
            <bdi>{active.name}</bdi> <span>{count}</span>
          </h1>
        }
        view={<LibraryLayoutSwitch application layout={active.layout} onLayoutChange={state.setLayout} />}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" className="ui-control-sm" />}>
              <Plus /> Add
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {existing && (
                <DropdownMenuItem onClick={existing}>
                  <LibraryBig /> Add existing
                </DropdownMenuItem>
              )}
              <DropdownMenuItem disabled={!canAdd} onClick={addTool}>
                <AppWindow /> Add tool
              </DropdownMenuItem>
              <DropdownMenuItem onClick={addGame}>
                <Gamepad2 /> Import a game
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
      <ApplicationJump toolCount={toolCount} gameCount={count - toolCount} />
      <div className="app-groups" data-mixed={toolCount > 0 && count > toolCount}>
        {children}
        {empty &&
          (apps.term ? (
            <EmptyState
              title={
                <>
                  No matches in <bdi>{active.name}</bdi>
                </>
              }
              role="status"
              actions={
                <Button className="ui-control" variant="outline" onClick={() => library.browse()}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={
                <>
                  Add your first application to <bdi>{active.name}</bdi>
                </>
              }
              description={
                chooseExisting
                  ? 'Choose games and tools from your library. You can add an application to more than one workspace.'
                  : 'Choose an installed Windows .exe or Linux executable, including an AppImage.'
              }
              actions={
                <>
                  {chooseExisting && (
                    <Button className="ui-control" onClick={chooseExisting}>
                      <LibraryBig /> Add existing
                    </Button>
                  )}
                  <Button
                    className="ui-control"
                    variant={chooseExisting ? 'outline' : 'default'}
                    disabled={!canAdd}
                    onClick={addTool}
                  >
                    <Plus /> Add tool
                  </Button>
                  {(hasGames || active.rule === 'manual') && (
                    <Button className="ui-control" variant="outline" onClick={addGame}>
                      Import a game
                    </Button>
                  )}
                </>
              }
            />
          ))}
      </div>
    </>
  );
}

export function AddExisting({
  apps,
  state,
  library,
  tools,
  close,
}: {
  apps: Apps;
  state: WorkspaceState;
  library: LibraryState;
  tools: Tools;
  close: () => void;
}) {
  const [selected, setSelected] = useState(new Set<WorkspaceKey>());
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(60);
  const { entries } = apps;
  const { includes } = state;
  const candidates = useMemo(
    () =>
      Array.from(entries.values())
        .filter((entry) => !includes(entry.key))
        .sort((a, b) => collator.compare(a.name, b.name)),
    [entries, includes],
  );
  const term = query.normalize('NFKC').toLowerCase().trim();
  const matches = term
    ? candidates.filter((entry) =>
        entry.tool
          ? matchesTool(entry.tool, term)
          : gameTerms(entry.game).includes(term) || entry.detail.toLowerCase().includes(term),
      )
    : candidates;
  const keys = candidates.filter((entry) => selected.has(entry.key)).map((entry) => entry.key);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="library-dialog existing-apps">
        <DialogHeader>
          <DialogTitle>
            Add to <bdi>{state.active.name}</bdi>
          </DialogTitle>
          <DialogDescription>
            Choose an installed game or tool. For a resource, use Workspaces in its Library menu.
          </DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          aria-label="Find applications"
          placeholder="Search games and tools"
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value);
            setLimit(60);
          }}
        />
        <div className="existing-options">
          <Failure error={library.error} retry={library.reload} />
          <Failure error={tools.error} retry={tools.reload} />
          {matches.slice(0, limit).map((entry) => (
            <label key={entry.key}>
              <Checkbox
                checked={selected.has(entry.key)}
                onCheckedChange={(checked) =>
                  setSelected((previous) => {
                    const next = new Set(previous);
                    if (checked) next.add(entry.key);
                    else next.delete(entry.key);
                    return next;
                  })
                }
              />
              <EntryIcon entry={entry} />
              <span>
                <strong>
                  <bdi>{entry.name}</bdi>
                </strong>
                <small>
                  <bdi>{entry.detail}</bdi>
                </small>
              </span>
              <small>{entry.game ? 'Game' : 'Tool'}</small>
            </label>
          ))}
          {matches.length > limit && (
            <Button variant="ghost" onClick={() => setLimit(limit + 60)}>
              Show more ({matches.length - limit})
            </Button>
          )}
          {!matches.length && (
            <p role="status">
              {tools.pending || library.pending
                ? 'Loading applications…'
                : term
                  ? 'No matching applications.'
                  : tools.error || library.error
                    ? 'No other applications available.'
                    : 'All installed games and tools are already here.'}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!keys.length}
            onClick={() => {
              state.include(keys);
              library.browse();
              close();
            }}
          >
            Add selected ({keys.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
