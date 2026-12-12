import {
  bundledSurfaces,
  gameSurfaceSlots,
  type GlobalSurfaceSlot,
  type SurfaceSlot,
  type WorkbenchContext,
  type WorkbenchSurface,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { RotateCcw } from 'lucide-react';
import { Fragment, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Failure } from './actions';
import { SurfaceWidgetView, type WidgetHost } from './surface-widgets';
import { ProviderGames, WorkbenchGame } from './workbench-game';
import { Contributions, WorkbenchCommand, useContributions, type ContributionsApi } from './workbench-library';

type Section = { id: string; label: string; content: ReactNode };
type GameHost = WidgetHost & {
  selectPanel: (panel: string, focusId: string) => void;
  focusId?: string | undefined;
};
type SurfaceProps = {
  api: ContributionsApi;
  context: WorkbenchContext | undefined;
  game?: GameHost & { sections: Section[] };
  slot: SurfaceSlot;
  label: string;
  children: ReactNode;
};

const standard = 'default';

function readChoice(key: string) {
  try {
    return window.localStorage.getItem(key) || standard;
  } catch {
    return standard;
  }
}

function Blocks({ surface, host, fallback }: { surface: WorkbenchSurface; host: SurfaceProps; fallback?: ReactNode }) {
  const { api, context, game } = host;
  return (
    <div className="stack">
      {surface.blocks.map((block, index) => {
        switch (block.kind) {
          case 'default':
            return <Fragment key="default">{fallback}</Fragment>;
          case 'text':
            return (
              <p key={index} className="whitespace-pre-wrap text-sm wrap-anywhere">
                {block.text}
              </p>
            );
          case 'command': {
            const id = surface.extension + '/' + block.command;
            const command = context?.commands.find((entry) => entry.id === id);
            return command ? (
              <WorkbenchCommand key={id} api={api} instanceId={game?.instance.id} command={command} />
            ) : (
              <p key={id} className="muted">
                Command unavailable.
              </p>
            );
          }
          case 'open': {
            const localMods = block.slot === 'mods' && game?.instance.kind === 'local' && context?.loaders.length;
            const section = game?.sections.find((entry) => entry.id === (localMods ? 'workbench' : block.slot));
            return (
              <div key={'open:' + block.slot}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!section}
                  onClick={() => section && game?.selectPanel(section.id, 'game-panel-' + section.id)}
                >
                  {section
                    ? block.slot === 'settings'
                      ? 'Edit settings'
                      : 'Open ' + section.label
                    : 'Unavailable · ' + block.slot}
                </Button>
              </div>
            );
          }
          case 'widget':
            return game && <SurfaceWidgetView key={block.id} id={block.id} host={game} />;
        }
      })}
    </div>
  );
}

// A layout change must not unmount an active device challenge or move the shelf into extension UI.
function OnlineLayout({ host, selected }: { host: SurfaceProps; selected: WorkbenchSurface | undefined }) {
  const anchor = selected?.blocks.findIndex((block) => block.kind === 'default') ?? -1;
  function contribution(start: number, end?: number) {
    if (!selected || anchor < 0) return null;
    const blocks = selected.blocks.slice(start, end);
    if (!blocks.length) return null;
    return (
      <section
        key={selected.id + ':' + start}
        className="grid min-w-0 gap-2 border-s-2 border-border ps-3 wrap-anywhere"
      >
        <p className="muted">Extension · {selected.id}</p>
        <Blocks surface={{ ...selected, blocks }} host={host} />
      </section>
    );
  }
  return (
    <>
      {contribution(0, anchor)}
      <div className="stack min-w-0">{host.children}</div>
      {contribution(anchor + 1)}
    </>
  );
}

function Surface(host: SurfaceProps) {
  const { slot, label, context, game, children } = host;
  const key = 'rezics.launcher.surface.' + JSON.stringify([game?.instance.id, slot]);
  const trigger = useRef<HTMLButtonElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [choice, setChoice] = useState(() => readChoice(key));
  const [temporary, setTemporary] = useState(false);
  // A host recovery link needs the original focus target, even when a provider replaced the whole panel.
  const focus = game?.focusId;
  const [override, setOverride] = useState<string>();
  if (override && override !== focus) setOverride(undefined);
  const recovering = !!focus && focus !== override && !focus.startsWith('game-panel-');
  const offers = (context?.surfaces ?? []).filter((item) => !item.builtin && item.slot === slot);
  const replacements = offers.filter((item) => item.mode === 'replace');
  const selected = recovering ? undefined : replacements.find((item) => item.id === choice);
  const extensions = offers.filter((item) => item.mode === 'extend');
  const builtin =
    game &&
    (context?.surfaces ?? bundledSurfaces).find(
      (item) => item.builtin && item.slot === slot && item.game === 'rezics.' + game.instance.kind,
    );
  const fallback = builtin ? <Blocks surface={builtin} host={host} /> : children;
  const items = [
    { value: standard, label: 'Default view' },
    ...replacements.map(({ id, title }) => ({ value: id, label: title + ' · ' + id })),
  ];

  function choose(next: string | null) {
    if (!next) return;
    setChoice(next);
    setOverride(focus);
    try {
      if (next === standard) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, next);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  return (
    <div className="stack min-w-0" tabIndex={-1} ref={area}>
      {(replacements.length > 0 || (context && choice !== standard)) && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {replacements.length > 0 && (
            <Select items={items} value={selected?.id ?? standard} onValueChange={choose}>
              <SelectTrigger ref={trigger} aria-label={label + ' view'} className="max-w-full sm:max-w-80">
                <SelectValue className="min-w-0 truncate">{selected?.title ?? 'Default view'}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className="w-80 max-w-(--available-width)">
                <SelectGroup>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value} className="[&>span]:min-w-0 [&>span]:shrink">
                      <span className="whitespace-normal wrap-anywhere">{item.label}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          {choice !== standard && (
            <>
              {!selected && (
                <p className="muted" role="status">
                  {recovering
                    ? 'Opened the default view for this action.'
                    : 'Selected view unavailable. Showing the default.'}
                </p>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  choose(standard);
                  (trigger.current ?? area.current)?.focus();
                }}
              >
                <RotateCcw aria-hidden="true" /> Restore default
              </Button>
            </>
          )}
          {temporary && (
            <p className="muted" role="alert">
              Could not save this choice for next time.
            </p>
          )}
        </div>
      )}
      {slot === 'online' ? (
        <OnlineLayout host={host} selected={selected} />
      ) : selected ? (
        <section key={selected.id} className="grid min-w-0 gap-3 wrap-anywhere" aria-label={selected.title}>
          <p className="muted">{selected.id}</p>
          <Blocks surface={selected} host={host} fallback={fallback} />
        </section>
      ) : (
        fallback
      )}
      {extensions.map((surface) => (
        <section key={surface.id} className="grid min-w-0 gap-2 border-t border-border py-4 wrap-anywhere">
          <h2>{surface.title}</h2>
          <p className="muted">{surface.id}</p>
          <Blocks surface={surface} host={host} />
        </section>
      ))}
    </div>
  );
}

export function composeGameSurfaces(
  sections: Section[],
  host: GameHost & {
    api: ComponentProps<typeof WorkbenchGame>['api'];
    context: WorkbenchContext | undefined;
  },
): Section[] {
  const game = { ...host, sections };
  return sections.map((section) => {
    const { context, api, instance, running } = host;
    if (section.id === 'workbench' && instance.kind === 'local' && context?.loaders.length) {
      // Keep unrelated commands and views outside a replacement for the loader controls.
      return {
        ...section,
        content: (
          <>
            <ProviderGames
              key={instance.id}
              api={api}
              instanceId={instance.id}
              games={context.games}
              running={running}
            />
            <Surface key={instance.id + '/mods'} api={api} context={context} game={game} slot="mods" label="Mods">
              <WorkbenchGame
                api={api}
                instance={instance}
                running={running}
                context={{ ...context, games: [], commands: [], views: [] }}
              />
            </Surface>
            <Contributions api={api} context={context} instanceId={instance.id} />
          </>
        ),
      };
    }
    const slot = gameSurfaceSlots.find((id) => id === section.id);
    if (!slot) return section;
    return {
      ...section,
      content: (
        <Surface
          key={host.instance.id + '/' + slot}
          api={host.api}
          context={host.context}
          game={game}
          slot={slot}
          label={section.label}
        >
          {section.content}
        </Surface>
      ),
    };
  });
}

type GlobalProps = { api: ContributionsApi; children: ReactNode };

function GlobalSurface({ api, children, slot, label }: GlobalProps & { slot: GlobalSurfaceSlot; label: string }) {
  const { context, error, reload } = useContributions(api);
  return (
    <>
      <Failure error={error} retry={reload} />
      <Surface api={api} context={context} slot={slot} label={label}>
        {children}
      </Surface>
    </>
  );
}

export function DownloadsSurface(props: GlobalProps) {
  return <GlobalSurface {...props} slot="downloads" label="Downloads" />;
}

export function OnlineSurface(props: GlobalProps) {
  return <GlobalSurface {...props} slot="online" label="REZICS online" />;
}
