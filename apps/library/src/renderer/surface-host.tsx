import { Identifier } from './identifier';
import {
  bundledSurfaces,
  gameSurfaceSlots,
  type GlobalSurfaceSlot,
  type SurfaceSlot,
  type SurfaceSource,
  type WorkbenchContext,
  type WorkbenchSurface,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { RotateCcw } from 'lucide-react';
import { Fragment, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { choiceProvider, readChoice, standard, surfaceKey } from './surface-choice';
import { Failure } from './actions';
import { SurfaceWidgetView, type WidgetHost } from './surface-widgets';
import { ProviderGames, WorkbenchGame } from './workbench-game';
import { Contributions, WorkbenchCommand, useContributions, type ContributionsApi } from './workbench-library';

type Section = { id: string; label: string; content: ReactNode };
type Manage = (provider?: string) => void;
type GameHost = WidgetHost & {
  manageSurface?: ((provider: string | undefined, panel: string, label: string) => void) | undefined;
  focusId?: string | undefined;
  focusRequest?: object | undefined;
};
type SurfaceProps = {
  manage?: Manage | undefined;
  api: ContributionsApi;
  context: WorkbenchContext | undefined;
  game?: GameHost & { sections: Section[] };
  slot: SurfaceSlot;
  label: string;
  children: ReactNode;
};

function Attribution({
  id,
  source,
  manage,
}: {
  id: string;
  source: SurfaceSource | undefined;
  manage?: Manage | undefined;
}) {
  const provider = source?.extension ?? choiceProvider(id);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <div className="min-w-0 text-xs text-muted-foreground wrap-anywhere">
        {source && (
          <p>
            Extension · <bdi className="font-medium text-foreground">{source.name}</bdi> · <bdi>{source.version}</bdi>
          </p>
        )}
        {!source && (
          <p>
            Extension view <Identifier value={id} label="View" />
          </p>
        )}
      </div>
      {manage && (
        <Button
          size="sm"
          variant="link"
          className="px-0 text-[var(--tint)] underline underline-offset-4"
          aria-label={source ? 'Manage extension ' + source.name : 'Find extension'}
          onClick={() => manage(provider)}
        >
          {source ? 'Manage extension' : 'Find extension'}
        </Button>
      )}
    </div>
  );
}

function fallbackMessage(source: SurfaceSource | undefined) {
  switch (source?.activation) {
    case 'paused':
      return 'Safe mode paused this extension. Showing the default view.';
    case 'disabled':
      return 'Extension disabled. To use this view again, open Manage extension and choose Enable.';
    case 'blocked':
      return 'This extension needs dependencies. Showing the default view.';
    default:
      return 'Selected view unavailable. Showing the default and keeping your choice.';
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
        <p className="muted">
          Extension · <bdi>{selected.title}</bdi>
        </p>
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
  const key = surfaceKey(game?.instance.id, slot);
  const trigger = useRef<HTMLButtonElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [choice, setChoice] = useState(() => readChoice(key));
  const [temporary, setTemporary] = useState(false);
  // A host recovery link needs the original focus target, even when a provider replaced the whole panel.
  const focus = game?.focusId;
  // A second request for the same heading must reopen the default view after an explicit override.
  const request = game?.focusRequest ?? focus;
  const [override, setOverride] = useState<typeof request>();
  if (override && override !== request) setOverride(undefined);
  const recovering = !!focus && request !== override && !focus.startsWith('game-panel-');
  const offers = (context?.surfaces ?? []).filter((item) => !item.builtin && item.slot === slot);
  const replacements = offers.filter((item) => item.mode === 'replace');
  const preferred = replacements.find((item) => item.id === choice);
  const selected = recovering ? undefined : preferred;
  const sources = new Map(
    context?.surfaceSources?.filter((source) => source.slot === slot).map((source) => [source.id, source]),
  );
  const saved = sources.get(choice);
  const source = saved?.mode === 'replace' ? saved : undefined;
  const extensions = offers.filter((item) => item.mode === 'extend');
  const builtin =
    game &&
    (context?.surfaces ?? bundledSurfaces).find(
      (item) => item.builtin && item.slot === slot && item.game === 'rezics.' + game.instance.kind,
    );
  const minecraftMods = slot === 'mods' && game?.instance.kind === 'minecraft';
  const replacementHost = minecraftMods
    ? {
        ...host,
        game: {
          ...game,
          openMods: () => {
            setOverride(undefined);
            game.selectPanel('mods', 'minecraft-mods-target');
          },
        },
      }
    : host;
  const fallback = builtin ? <Blocks surface={builtin} host={host} /> : children;
  const items = [
    { value: standard, label: 'Default view' },
    ...replacements.map(({ id, title }) => ({
      value: id,
      label: [title, sources.get(id)?.name].filter(Boolean).join(' · '),
    })),
  ];

  function choose(next: string | null) {
    if (!next) return;
    setChoice(next);
    setOverride(request);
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
      {(temporary || replacements.length > 0 || (context && choice !== standard)) && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {replacements.length > 0 && (
            <Select items={items} value={selected?.id ?? standard} onValueChange={choose}>
              <SelectTrigger ref={trigger} aria-label={label + ' view'} className="max-w-full sm:max-w-80">
                <SelectValue className="min-w-0 truncate">
                  <bdi>{selected?.title ?? 'Default view'}</bdi>
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className="w-80 max-w-(--available-width)">
                <SelectGroup>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value} className="[&>span]:min-w-0 [&>span]:shrink">
                      <span className="whitespace-normal wrap-anywhere">
                        <bdi>{item.label}</bdi>
                        {item.value !== standard && (
                          <bdi dir="ltr" className="block text-xs">
                            {item.value}
                          </bdi>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          {choice !== standard && (
            <>
              {!selected && (
                <div className="min-w-0 grid gap-1 wrap-anywhere" role="status">
                  {source && (
                    <strong className="text-sm">
                      <bdi>{source.title}</bdi>
                    </strong>
                  )}
                  <p className="muted">
                    {recovering && preferred ? 'Opened the default view for this action.' : fallbackMessage(source)}
                  </p>
                </div>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  choose(standard);
                  (trigger.current ?? area.current)?.focus();
                }}
              >
                <RotateCcw aria-hidden="true" /> {minecraftMods ? 'Restore default Mods view' : 'Restore default'}
              </Button>
            </>
          )}
          {choice !== standard && (
            <div className="basis-full min-w-0">
              <Attribution id={choice} source={source} manage={host.manage} />
            </div>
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
          <Blocks surface={selected} host={replacementHost} fallback={fallback} />
        </section>
      ) : (
        fallback
      )}
      {extensions.map((surface) => (
        <section key={surface.id} className="grid min-w-0 gap-2 border-t border-border py-4 wrap-anywhere">
          <h2>
            <bdi>{surface.title}</bdi>
          </h2>
          <Attribution id={surface.id} source={sources.get(surface.id)} manage={host.manage} />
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
    const { context, api, instance, running, manageSurface } = host;
    const manage: Manage | undefined = manageSurface
      ? (provider) => manageSurface(provider, section.id, section.label)
      : undefined;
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
            <Surface
              manage={manage}
              key={instance.id + '/mods'}
              api={api}
              context={context}
              game={game}
              slot="mods"
              label="Mods"
            >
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
          manage={manage}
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

type GlobalProps = { manage?: Manage | undefined; api: ContributionsApi; children: ReactNode };

function GlobalSurface({
  api,
  children,
  slot,
  label,
  manage,
}: GlobalProps & { slot: GlobalSurfaceSlot; label: string }) {
  const { context, error, reload } = useContributions(api);
  return (
    <>
      <Failure error={error} retry={reload} />
      <Surface manage={manage} api={api} context={context} slot={slot} label={label}>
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
