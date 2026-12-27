import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { CreativeTool, WorkspaceKey, Instance, WorkbenchContribution } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Command, CommandInput, CommandItem, CommandList, CommandShortcut } from '@rezics/ui/shadcn/command';
import { Kbd } from '@rezics/ui/shadcn/kbd';
import { AppWindow, PanelsTopLeft, Compass, Gamepad2, Layers3, Puzzle } from 'lucide-react';
import { useMemo, useState, type RefObject } from 'react';
import { editionNames, gameTerms, kinds } from './library/model/library-model';

export type PaletteSources = {
  instances: readonly Instance[];
  tools?: { items: readonly CreativeTool[]; open: (tool: CreativeTool) => void };
  inWorkspace?: (key: WorkspaceKey) => boolean;
  workspaces?: readonly { id: string; name: string; open: () => void }[];
  collections: readonly { id: string; title: string; games: readonly Instance[] }[];
  destinations: readonly { id: string; title: string; keywords?: string; open: () => void }[];
};

export type CommandTarget = { command: WorkbenchContribution; game: Instance | undefined };
type Entry = {
  key: string;
  title: string;
  detail?: string;
  keywords?: string;
} & (
  | { kind: 'Launcher' | 'Tool' | 'Workspace'; open: () => void }
  | { kind: 'Collection'; id: string }
  | { kind: 'Game'; game: Instance }
  | { kind: 'Command'; target: CommandTarget }
);

const icons = {
  Workspace: PanelsTopLeft,
  Tool: AppWindow,
  Launcher: Compass,
  Collection: Layers3,
  Game: Gamepad2,
  Command: Puzzle,
};
const limit = 40;
const normalize = (text: string) => text.normalize('NFKC').trim().toLowerCase();

function index(entry: Entry) {
  const title = normalize(entry.title);
  const keywords = normalize([entry.kind, entry.detail, entry.keywords].join(' '));
  const commandId = entry.kind === 'Command' ? normalize(entry.target.command.id) : undefined;
  return { entry, title, commandId, terms: title + ' ' + keywords };
}

function commandEntries(commands: readonly WorkbenchContribution[], game?: Instance) {
  const titles = identityPeers(
    commands,
    (row) => row.id,
    (row) => [row.title],
  );
  const peers = identityPeers(
    commands,
    (row) => row.id,
    (row) => [row.title, row.extension],
  );
  return commands.map((command) =>
    index({
      kind: 'Command',
      key: 'command/' + (game?.id ?? '') + '/' + command.id,
      title: command.title,
      detail: [
        game ? 'Game · ' + game.name : 'Library',
        titles.has(command.id) && command.extension,
        peers.has(command.id) && shortenIdentifier(command.id, peers.get(command.id)),
      ]
        .filter(Boolean)
        .join(' · '),
      keywords: command.extension + ' ' + command.id,
      target: { command, game },
    }),
  );
}

// Keep only the strongest matches in each tier, even for a large library.
function matches(groups: ReturnType<typeof index>[][], query: string) {
  const normalized = normalize(query);
  const onlyCommands = normalized.startsWith('>');
  const needle = normalized.slice(onlyCommands ? 1 : 0).trim();
  if (!needle) {
    // Surface every available category near the top before filling the remaining slots.
    const sources = onlyCommands ? groups.filter((group) => group[0]?.entry.kind === 'Command') : groups;
    const total = sources.reduce((count, group) => count + group.length, 0);
    const rows = sources.flatMap((group) => group.slice(0, 2)).map((item) => item.entry);
    for (const group of sources) {
      for (const item of group.slice(2, 2 + limit - rows.length)) rows.push(item.entry);
    }
    return { rows, total, onlyCommands };
  }
  const words = needle.split(/\s+/);
  const tiers: Entry[][] = [[], [], [], []];
  let total = 0;
  for (const group of groups) {
    for (const { entry, title, terms, commandId } of group) {
      if (onlyCommands && entry.kind !== 'Command') continue;
      if (!words.every((word) => terms.includes(word))) continue;
      total++;
      const exact = title === needle || commandId === needle;
      const tier = tiers[exact ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3]!;
      if (tier.length < limit) tier.push(entry);
    }
  }
  return { rows: tiers.flat().slice(0, limit), total, onlyCommands };
}

export function PaletteResults({
  host,
  search,
  current,
  libraryCommands,
  gameCommands,
  pending,
  select,
}: {
  host: PaletteSources;
  search: RefObject<HTMLInputElement | null>;
  current: Instance | undefined;
  libraryCommands: readonly WorkbenchContribution[];
  gameCommands: readonly WorkbenchContribution[];
  pending: boolean;
  select: (entry: Entry) => void;
}) {
  const [query, setQuery] = useState('');
  const { instances, collections, destinations, tools, inWorkspace } = host;
  const games = useMemo(() => {
    const editions = editionNames(instances);
    return instances.map((game) =>
      index({
        kind: 'Game',
        key: 'game/' + game.id,
        game,
        title: game.name,
        detail: [kinds[game.kind], game.minecraft?.version, game.openSource?.version, editions.get(game.id)]
          .filter(Boolean)
          .join(' · '),
        keywords: gameTerms(game),
      }),
    );
  }, [instances]);
  const groups = useMemo(
    () =>
      collections.map(({ title, id, games }) =>
        index({
          kind: 'Collection',
          key: 'collection/' + id,
          title,
          id,
          detail: games.length + ' ' + (games.length === 1 ? 'game' : 'games'),
        }),
      ),
    [collections],
  );
  const shortcuts = useMemo(
    () =>
      destinations.map((item) =>
        index({
          kind: 'Launcher',
          key: 'launcher/' + item.id,
          ...item,
        }),
      ),
    [destinations],
  );
  const scoped = useMemo(() => commandEntries(gameCommands, current), [gameCommands, current]);
  const library = useMemo(() => commandEntries(libraryCommands), [libraryCommands]);
  const spaces = (host.workspaces ?? []).map((space) =>
    index({
      kind: 'Workspace',
      key: 'workspace/' + space.id,
      title: space.name,
      open: space.open,
    }),
  );
  const applications = useMemo(() => {
    const nearby: ReturnType<typeof index>[] = [];
    const localGames: ReturnType<typeof index>[] = [];
    const elsewhere: ReturnType<typeof index>[] = [];
    if (tools)
      for (const tool of tools.items) {
        const local = !inWorkspace || inWorkspace(`tool:${tool.id}`);
        (local ? nearby : elsewhere).push(
          index({
            kind: 'Tool',
            key: 'tool/' + tool.id,
            title: tool.name,
            detail: tool.path,
            open: () => tools.open(tool),
          }),
        );
      }
    for (const item of games) {
      const outside = inWorkspace && item.entry.kind === 'Game' && !inWorkspace(`game:${item.entry.game.id}`);
      (outside ? elsewhere : localGames).push(item);
    }
    return [nearby, localGames, elsewhere];
  }, [games, tools, inWorkspace]);
  const { rows, total, onlyCommands } = matches([shortcuts, scoped, library, spaces, groups, ...applications], query);

  return (
    <>
      <Command
        label="Find applications, workspaces, collections or commands"
        loop
        shouldFilter={false}
        vimBindings={false}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
          )
            event.preventDefault();
        }}
      >
        <CommandInput
          name="paletteSearch"
          ref={search}
          value={query}
          maxLength={256}
          placeholder="Find a game, tool, workspace or command"
          onValueChange={setQuery}
        />
        <CommandList label="Quick open results" className="mt-2">
          {rows.map((entry) => {
            const Icon = icons[entry.kind];
            return (
              <CommandItem key={entry.key} value={entry.key} onSelect={() => select(entry)}>
                <Icon aria-hidden="true" />
                <span className="grid min-w-0">
                  <bdi className="truncate font-medium" title={entry.title}>
                    {entry.title}
                  </bdi>
                  {entry.detail && (
                    <span
                      className={
                        entry.kind === 'Tool'
                          ? 'text-xs text-muted-foreground wrap-anywhere whitespace-normal'
                          : 'truncate text-xs text-muted-foreground'
                      }
                      title={entry.detail}
                    >
                      {entry.detail}
                    </span>
                  )}
                </span>
                <CommandShortcut className="tracking-normal shrink-0">{entry.kind}</CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandList>
        {!rows.length && !pending && (
          <p className="py-6 px-3 text-center text-muted-foreground" role="status">
            {onlyCommands
              ? 'No matching commands. Open a game to find its commands or check Extensions.'
              : 'No matches. Try a different name or command ID.'}
          </p>
        )}
      </Command>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted-foreground">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Commands only"
          aria-pressed={onlyCommands}
          onClick={() => {
            setQuery(onlyCommands ? query.trimStart().slice(1).trimStart() : ('> ' + query).slice(0, 256));
            search.current?.focus();
          }}
        >
          <Kbd aria-hidden="true">&gt;</Kbd> Commands only
        </Button>
        <span role="status">
          {total > rows.length
            ? rows.length + ' of ' + total + ' · Refine search'
            : total + ' ' + (total === 1 ? 'result' : 'results')}
        </span>
        <span className="ms-auto hidden items-center gap-1 sm:flex" aria-hidden="true">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> Move <Kbd>Enter</Kbd> Open <Kbd>Esc</Kbd> Close
        </span>
      </div>
    </>
  );
}
