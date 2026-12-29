import { CSPProvider } from '@base-ui/react/csp-provider';
import {
  isActiveMinecraftPreparation,
  type CreativeTool,
  type WorkspaceKey,
  type Instance,
  type LaunchIssue,
  type MinecraftPreparation,
  type MinecraftPreparationMode,
  type Session,
} from '@rezics/launcher-contract';
import type { BindingLocation, LibraryRef } from '@rezics/library-contract';
import { LoadingFeedbackProvider } from '@rezics/ui/loading-feedback';
import { MetaLine } from '@rezics/ui/meta-line';
import { toast, Toaster } from '@rezics/ui/toaster';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent } from '@rezics/ui/shadcn/tabs';
import {
  PanelsTopLeft,
  Pin,
  PinOff,
  Plus,
  Download,
  FolderKanban,
  Heart,
  Layers3,
  Settings2,
  Search,
  ArrowLeft,
  ExternalLink,
  LibraryBig,
  AppWindow,
  PanelLeft,
  Play,
  Puzzle,
  Server,
  Wrench,
} from 'lucide-react';
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import {
  type LaunchSetup,
  collectionCreators,
  ServerBrowser,
  bundledGamePanels,
  bundledInstancePresentation,
  bundledLibraryPanels,
} from '../plugins/builtin-plugins';
import { JournalVisit } from '../plugins/visual-novel/journal';
import { useJournalDeparture } from '../plugins/visual-novel/journal-departure';
import { MinecraftPreparationActivity, useMinecraftPreparations } from '../plugins/minecraft/preparation';
import { Failure, Pending, useAction } from './actions';
import {
  useApplications,
  ApplicationRail,
  ApplicationShelf,
  Shortcuts,
  AddExisting,
  WorkspaceButton,
} from './library/shelf/application-library';
import { WorkspaceSwitcher, useWorkspaces } from './workspaces';
import { resourceKey, workspaceResources } from './workspace-model';
import { ResourceShortcuts, resourceSource } from './library/shelf/resource-shortcuts';
import { LibraryViews, useLibraryHome, type LibraryHome } from './library-home';
import { ResourceLibrary } from './resources';
import { GameShelf } from './library/unified';
import { DropdownMenuItem } from '@rezics/ui/shadcn/dropdown-menu';
import { CreativeTools, useCreativeTools } from '../plugins/creative-tools';
import { ArchivedInstances } from './archived-instances';
import { ConfirmAction } from './confirm-action';
import { ImportGame } from './create-instance';
import { GameIcon, installationMetadata, instanceMetadata } from './library/shelf/installed-games';
import { InstallationPicker } from './installation-picker';
import { GameAtlasPanel } from './game-atlas';
import { GameArt } from './library/shelf/library-covers';
import { CloudWorkspace } from './cloud-workspace';
import type { OfferRepair } from '../shared/agent-cloud';
import { forCloudAccount } from '../shared/cloud';
import { LauncherMode, useDeviceAccount, useDeviceAccountName, useOfflineMode } from './launcher-mode';
import { OverlayControls, OverlayPreferencePanel, useOverlayStatus } from './overlay-controls';
import { LinkFailure, SessionLinks } from './session-links';
import { InstallHandoff } from './package-install-review';
import { OpenSourceGames, Packages } from './packages';
import { ReleaseActivation } from './release-activation';
import { RezicsShelf } from './rezics-shelf';
import { AppearanceProvider, AppearanceSettings } from './appearance';
import { Saves, useAutomaticBackup } from './saves';
import { TaskHubPanel, useTaskHub } from './task-hub';
import { LifetimeChoice, LifetimeStatus, type TrackingMode } from './game-lifetime';
import { ProtectedPlay } from './protected-play';
import { StopGame } from './stop-game';
import { GameSections } from './game-sections';
import { GameSupport } from './game-support';
import { WorkbenchExtensions } from './workbench-extensions';
import { WorkbenchGame, hasGameContributions } from './workbench-game';
import { useContributions } from './workbench-library';
import { composeGameSurfaces, DownloadsSurface, OnlineSurface } from './surface-host';
import { GameSidebar } from './library/sidebar/library-sidebar';
import { LibraryDialogs } from './library/collections/library-dialogs';
import { CommandPalette } from './command-palette';
import { CollectionPage } from './library/collections/collection-page';
import { LocalLibrary, LibraryNotice } from './library/shelf/library-page';
import { useLibraryState, type LibraryState } from './library/model/library-state';
import './styles.css';
import './library/library.css';
import './appearance.css';
import './library/shelf/application-library.css';

type GameNavigation = { panel: string; focusId?: string; world?: string };

type SurfacePage =
  | { type: 'online'; instanceId?: string; reviewAgent?: true }
  | { type: 'downloads' }
  | { type: 'game'; instance: Instance; navigation?: GameNavigation; returnTo?: LibraryHome };
type View =
  | SurfacePage
  | LibraryHome
  | { type: 'installed'; returnId?: string; toolId?: string; restore?: string }
  | { type: 'tool'; id: string; returnTo?: LibraryHome }
  | { type: 'open-source'; from?: Instance }
  | {
      type: 'extensions';
      origin?: { page: SurfacePage; label: string };
      example?: string;
      provider?: string;
      instanceId?: string;
    }
  | { type: 'support'; instanceId?: string }
  | { type: 'archive' }
  | { type: 'settings' }
  | { type: 'collections' }
  | { type: 'servers'; preferred?: string }
  | { type: 'create'; kind: string; destination?: string };

function Launcher({ account }: { account: ReactNode }) {
  const api = window.launcher;
  const offline = useOfflineMode();
  const accountId = useDeviceAccount();
  const accountName = useDeviceAccountName();
  const { principal, identity, resources, shortcutsVersion, selected, select, isCurrent } = useLibraryHome(
    api,
    offline,
    accountId,
  );
  const journal = useJournalDeparture();
  const { protect } = journal;
  const workspaces = useWorkspaces((id): void => commitView({ type: 'installed', restore: id }), protect, principal);
  const { active, includes } = workspaces;
  const [view, commitView] = useState<View>(() => ({ type: workspaces.startup ? 'installed' : workspaces.home }));
  const home = view.type === 'resources' || view.type === 'shelf';
  const returnTo = view.type === 'game' || view.type === 'tool' ? view.returnTo : undefined;
  const source = home ? view : returnTo;
  const keepShelf = source?.type === 'shelf' || source?.fromShelf;
  useLayoutEffect(() => {
    if ((home || view.type === 'installed') && workspaces.home !== view.type) workspaces.change({ home: view.type });
  }, [home, view.type, workspaces]);
  const setView = useCallback(
    (next: View, prepare?: () => void) => {
      const navigate = () => {
        prepare?.();
        commitView(next);
      };
      if (next.type === 'game' && view.type === 'game' && next.instance.id === view.instance.id) navigate();
      else protect(navigate);
    },
    [view, protect],
  );
  const [railOpen, setRailOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [visit, startVisit] = useState(0);
  if (offline && (view.type === 'online' || view.type === 'open-source')) commitView({ type: workspaces.home });
  const handoff = useContext(InstallHandoff);
  // Commit the destination before the previous review's passive cleanup runs.
  useLayoutEffect(() => {
    if (handoff) handoff.current = view.type === 'downloads';
  }, [handoff, view.type]);
  const positions = useRef(new Map<string, number>());
  const lastView = useRef(view);
  const content = useRef<HTMLElement>(null);
  useEffect(() => {
    if (lastView.current === view) return;
    const previousView = lastView.current;
    lastView.current = view;
    if (view.type === 'shelf' && previousView.type === 'game' && previousView.returnTo?.type === 'shelf') {
      setRailOpen(false);
      return;
    }
    const position = view.type === 'installed' && view.restore ? (positions.current.get(view.restore) ?? 0) : 0;
    if (document.querySelector('.workspace-dialog[role="dialog"]')) {
      setRailOpen(false);
      content.current?.scrollTo(0, position);
      return;
    }
    if (document.activeElement?.id === 'library-search') {
      content.current?.scrollTo(0, 0);
      return;
    }
    setRailOpen(false);
    const toolId = view.type === 'tool' ? view.id : view.type === 'installed' ? view.toolId : undefined;
    if (toolId) {
      const row = document.getElementById('tool-' + toolId);
      if (row) {
        row.focus();
        row.scrollIntoView({ block: 'nearest' });
        return;
      }
    }
    if (view.type === 'installed' && view.returnId) {
      const previous = document.getElementById(`installed-${view.returnId}`);
      if (previous) {
        previous.focus();
        return;
      }
    }
    if (view.type === 'game' && view.navigation?.focusId) return;
    const title = content.current?.querySelector<HTMLElement>('h1:not([hidden] *)');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    content.current?.scrollTo(0, position);
  }, [view]);
  const includesGame = useCallback((game: Instance) => includes(`game:${game.id}`), [includes]);
  const hasGames =
    active.rule === 'games' || active.rule === 'all' || active.included.some((key) => key.startsWith('game:'));
  const gameWorkspace = active.rule === 'games';
  const shelf = useLibraryState(
    api,
    (id) => {
      if (id !== active.id) workspaces.switchTo(id);
      else commitView({ type: 'installed' });
    },
    active.id,
    includesGame,
    hasGames ? active.id : 'all',
    gameWorkspace,
  );
  // Defer filter and workspace changes along with the destination so Stay preserves the shelf.
  const library: LibraryState = {
    ...shelf,
    browse: (...args) => protect(() => shelf.browse(...args)),
    change: (filter) => protect(() => shelf.change(filter)),
  };
  const tools = useCreativeTools(api);
  const apps = useApplications(library, tools, workspaces);
  const [adding, setAdding] = useState(false);
  const addExisting = active.id === 'all' ? undefined : () => setAdding(true);
  const showTool = (tool: CreativeTool) => {
    if (!includes(`tool:${tool.id}`)) {
      setView({ type: 'tool', id: tool.id });
      return;
    }
    setView({ type: 'installed', toolId: tool.id }, () => {
      if (library.current || !apps.visibleTools?.some((t) => t.id === tool.id)) shelf.browse();
    });
  };
  const gameShelf = gameWorkspace || (hasGames && !!library.current);
  const hasTools = !!apps.scopedTools?.length;
  const workspaceTitle =
    gameWorkspace && active.name === 'Games' && !active.excluded.length && !hasTools ? 'All games' : active.name;
  function entryActions(key: WorkspaceKey, name: string, detail?: string) {
    const pinned = active.pins.includes(key);
    return (
      <>
        <DropdownMenuItem onClick={() => workspaces.togglePin(key)}>
          {pinned ? <PinOff /> : <Pin />} {pinned ? 'Unpin from ' : 'Pin in '}
          <bdi>{active.name}</bdi>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => workspaces.membership(key, name, detail)}>
          <PanelsTopLeft /> Workspaces
        </DropdownMenuItem>
      </>
    );
  }
  const gameActions = (game: Instance) =>
    entryActions(`game:${game.id}`, game.name, library.index.editionLabels.get(game.id));
  const showTools = (singleId?: string) => (
    <CreativeTools
      api={api}
      tools={{
        ...tools,
        data: singleId ? tools.data?.filter((tool) => tool.id === singleId) : apps.visibleTools,
        query: singleId ? '' : apps.term,
      }}
      layout={singleId ? 'list' : active.layout}
      onRelocated={() => library.browse()}
      onOpened={(id) => workspaces.opened(`tool:${id}`)}
      onRemoved={workspaces.forgetShortcut}
      onSaved={(tool) => {
        workspaces.include([`tool:${tool.id}`]);
        library.browse();
      }}
      renderActions={(tool) => entryActions(`tool:${tool.id}`, tool.name, tool.path)}
    />
  );
  const instances = library.index.all;
  const reloadInstances = library.reload;
  useEffect(() => {
    const search = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'f' &&
        !document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        event.preventDefault();
        if (home) {
          flushSync(() => setRailOpen(false));
          document.getElementById(view.type === 'shelf' ? 'game-shelf-search' : 'resource-search')?.focus();
          return;
        }
        // The next keystroke can arrive before the next animation frame.
        if (window.matchMedia('(width < 680px)').matches) flushSync(() => setRailOpen(true));
        document.getElementById('library-search')?.focus();
      }
    };
    document.addEventListener('keydown', search);
    return () => document.removeEventListener('keydown', search);
  }, [home, view.type]);
  useEffect(
    () =>
      api.onInstalledChanged((archivedInstanceIds) => {
        reloadInstances();
        if (archivedInstanceIds?.length) {
          commitView((current) =>
            current.type === 'game' && archivedInstanceIds.includes(current.instance.id)
              ? { type: 'installed' }
              : current,
          );
        }
      }),
    [api, reloadInstances],
  );
  const openTasks = useCallback(() => protect(() => commitView({ type: 'downloads' })), [protect]);
  const hub = useTaskHub(api, openTasks);
  const preparations = useMinecraftPreparations(api, reloadInstances);
  const activePreparations: MinecraftPreparation[] = [];
  const interruptedPreparations: MinecraftPreparation[] = [];
  let latestFinished: MinecraftPreparation | undefined;
  for (const attempt of preparations.values()) {
    if (isActiveMinecraftPreparation(attempt)) activePreparations.push(attempt);
    else if (attempt.interrupted) interruptedPreparations.push(attempt);
    else if (!latestFinished || latestFinished.updatedAt <= attempt.updatedAt) latestFinished = attempt;
  }
  const runningTasks = activePreparations.length + hub.count;
  const attention = hub.needsAttention;
  const [session, setSession] = useState<Session | null>(null);
  const overlay = useOverlayStatus(api, session?.sessionId);
  const failedLink =
    session && overlay?.failedLink?.sessionId === session.sessionId ? overlay.failedLink.destination : undefined;
  const libraryAction = useAction();
  useEffect(() => {
    let active = true;
    let received = false;
    const unsubscribe = api.onSession((value) => {
      received = true;
      if (active) {
        setSession(value);
        if (value) reloadInstances();
      }
    });
    void api.currentSession().then(
      (value) => {
        if (active && !received) setSession(value);
      },
      () => {},
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [api, reloadInstances]);

  function manageView(provider: string | undefined, page: SurfacePage, label: string) {
    const instanceId = page.type === 'game' ? page.instance.id : page.type === 'online' ? page.instanceId : undefined;
    setView({
      type: 'extensions',
      origin: { page, label },
      ...(instanceId && { instanceId }),
      ...(provider && { provider }),
    });
  }

  function openGame(instance: Instance) {
    setView({ type: 'game', instance });
  }

  function openFromShelf(instance: Instance) {
    setView({ type: 'game', instance }, () => {
      if (library.current && !library.current.members.has(instance.id)) shelf.browse();
    });
  }

  function openPreparation(instance: Instance, mode: MinecraftPreparationMode) {
    const navigation =
      mode === 'upgrade'
        ? { panel: 'version', focusId: 'minecraft-version-change-heading' }
        : { panel: 'overview', focusId: 'minecraft-preparation-heading' };
    setView({ type: 'game', instance, navigation });
  }

  const game = view.type === 'game' ? (library.index.byId.get(view.instance.id) ?? view.instance) : undefined;
  const releaseInstance = view.type === 'open-source' ? view.from : undefined;
  const contribution = view.type === 'create' ? collectionCreators.find((c) => c.id === view.kind) : undefined;
  const Creator = contribution?.Component;
  const openPanel = (instance: Instance, panel: string, focusId?: string) => {
    setView({ type: 'game', instance, navigation: { panel, ...(focusId && { focusId }) } }, () => {
      if (library.current && !library.current.members.has(instance.id)) shelf.browse();
    });
  };

  function includeImports(ids: string[]) {
    if (ids.length) workspaces.include(ids.map((id) => `game:${id}`));
  }

  function created(instance: Instance) {
    if (view.type === 'create') includeImports([instance.id]);
    // The archive spans all providers. A previous collection or search may exclude the restored game.
    if (view.type === 'archive') library.browse(undefined, includesGame(instance) ? active.id : 'all');
    if (view.type === 'create' && view.destination) {
      library.membership(view.destination, instance, true);
    }
    reloadInstances();
    openGame(instance);
  }

  function openOnline() {
    setView({ type: 'online' });
  }
  function openResource(ref: LibraryRef) {
    if (!isCurrent() || lastView.current !== view) return;
    setView({ type: 'resources', ...(view.type === 'shelf' && { fromShelf: true }) }, () => {
      // A sidebar shortcut starts its own visit, without the last project's offered folder or repository origin.
      if (view.type === 'resources') startVisit((value) => value + 1);
      select(ref);
    });
  }
  function inspect(location: BindingLocation) {
    if (!isCurrent() || lastView.current !== view || view.type !== 'resources' || !('instanceId' in location)) return;
    if (location.kind === 'tool') {
      tools.reload();
      setView({ type: 'tool', id: location.instanceId, returnTo: view });
      return;
    }
    const instance = library.index.byId.get(location.instanceId);
    if (!instance || library.error || (location.kind !== 'game' && instance.kind !== 'minecraft')) {
      reloadInstances();
      toast.add({ title: 'Installation unavailable. Check Launcher and try again.' });
      return;
    }
    setView({
      type: 'game',
      instance,
      returnTo: view,
      ...(location.kind === 'world' && {
        navigation: { panel: 'saves', focusId: 'saves-heading', world: location.world },
      }),
    });
  }
  const memberships = useMemo(() => workspaceResources(active, principal), [active, principal]);
  const resourceShortcuts = memberships.length > 0 && (
    <ResourceShortcuts
      key={JSON.stringify([identity, active.id, shortcutsVersion])}
      api={resources}
      state={workspaces}
      entries={memberships}
      selected={view.type === 'resources' ? selected : null}
      open={openResource}
    />
  );
  const views = home && <LibraryViews current={view.type} open={setView} />;
  function openInstalled() {
    setView({ type: 'installed' });
  }
  function openArchive() {
    setView({ type: 'archive' });
  }
  const installed = view.type === 'installed';
  const localSection = installed || home || view.type === 'collections';
  const inCollection =
    hasGames && !!library.current && !returnTo && (installed || view.type === 'game' || view.type === 'create');
  const extensions = view.type === 'extensions' || view.type === 'support';
  const support = (instanceId?: string) => setView({ type: 'support', ...(instanceId && { instanceId }) });
  const openServers = () => setView({ type: 'servers', ...(game?.minecraft?.prepared && { preferred: game.id }) });
  const openCollections = () => {
    protect(() => {
      if (!hasGames) shelf.browse(undefined, 'all');
      commitView({ type: 'collections' });
    });
  };
  const openCreate = (kind: string, group = library.current) => {
    const destination =
      group &&
      ((kind === 'local' && (group.mode === 'manual' || group.mode === 'favorites')) ||
        (group.mode === 'provider' &&
          collectionCreators.some((entry) => entry.id === kind && entry.batch && entry.collection === group.id)))
        ? group.id
        : undefined;
    setView({ type: 'create', kind, ...(destination && { destination }) });
  };
  const gameLibrary = (
    <LocalLibrary
      hasOtherApps={!!tools.data?.length}
      title={workspaceTitle}
      tools={gameWorkspace && !library.current && hasTools ? showTools() : undefined}
      toolCount={apps.visibleTools?.length ?? 0}
      embedded={!gameShelf}
      addExisting={addExisting}
      layout={active.layout}
      onLayoutChange={workspaces.setLayout}
      renderActions={gameActions}
      api={api}
      library={library}
      returnId={view.type === 'installed' ? view.returnId : undefined}
      playing={session?.instanceId}
      openPanel={openPanel}
      open={openGame}
      archive={openArchive}
      collections={openCollections}
      support={() => support()}
      create={openCreate}
    />
  );
  return (
    <div className="desktop" data-rail-open={railOpen}>
      <header className="launcher-top">
        <Button
          className="rail-toggle"
          variant="ghost"
          aria-label="Library sidebar"
          aria-controls="library-rail"
          aria-expanded={railOpen}
          onClick={() => setRailOpen(!railOpen)}
        >
          <PanelLeft />
        </Button>
        <div className="brand">
          <RezicsMark product="library" />
          <strong>REZICS Library</strong>
          <WorkspaceSwitcher state={workspaces} />
        </div>
        <nav aria-label="REZICS Library">
          <Button
            variant="ghost"
            aria-current={home ? 'page' : undefined}
            onClick={() => setView(returnTo ?? { type: workspaces.home === 'shelf' ? 'shelf' : 'resources' })}
          >
            <LibraryBig aria-hidden="true" />
            Library
          </Button>
          <Button
            variant="ghost"
            aria-current={
              (!inCollection && installed) ||
              (view.type === 'game' && !inCollection) ||
              view.type === 'archive' ||
              view.type === 'tool'
                ? 'page'
                : undefined
            }
            onClick={() => library.browse()}
          >
            <AppWindow aria-hidden="true" />
            Launcher
          </Button>
          {hasGames && (
            <Button
              variant="ghost"
              aria-current={view.type === 'collections' || inCollection ? 'page' : undefined}
              onClick={openCollections}
            >
              <Layers3 aria-hidden="true" />
              Collections
            </Button>
          )}
          {(hasGames || view.type === 'servers') && (
            <Button variant="ghost" aria-current={view.type === 'servers' ? 'page' : undefined} onClick={openServers}>
              <Server aria-hidden="true" />
              Servers
            </Button>
          )}
          {(active.showExtensions || extensions) && (
            <Button
              variant="ghost"
              aria-current={extensions ? 'page' : undefined}
              onClick={() => setView({ type: 'extensions' })}
            >
              <Puzzle aria-hidden="true" />
              Extensions
            </Button>
          )}
        </nav>
        <div className="top-utilities">
          <Button
            variant="ghost"
            aria-label="Command palette"
            title="Command palette (Ctrl+Shift+P)"
            aria-keyshortcuts="Control+Shift+P Meta+Shift+P"
            onClick={() => setPaletteOpen(true)}
          >
            <Search aria-hidden="true" />
          </Button>
          {!offline && (
            <Button variant="ghost" aria-label="REZICS online" title="REZICS online" onClick={openOnline}>
              <ExternalLink />
              <span>REZICS online</span>
            </Button>
          )}
          <Button
            variant="ghost"
            aria-label="Task Hub"
            title={attention ? 'Task Hub · Tasks need attention' : 'Task Hub · Downloads, backups and sync'}
            aria-current={view.type === 'downloads' ? 'page' : undefined}
            onClick={openTasks}
          >
            <Download aria-hidden="true" />
            {runningTasks > 0 && <span>{runningTasks}</span>}
            {attention && <span aria-label="Tasks need attention">!</span>}
          </Button>
          <Button
            variant="ghost"
            aria-label="Settings"
            title="Settings"
            aria-current={view.type === 'settings' ? 'page' : undefined}
            onClick={() => setView({ type: 'settings' })}
          >
            <Settings2 aria-hidden="true" />
          </Button>
        </div>
        {failedLink && !railOpen && (
          <div className="show-session-links" role="alert">
            <Button
              variant="ghost"
              aria-controls="library-rail"
              onClick={() => {
                flushSync(() => setRailOpen(true));
                document.getElementById('game-link-failure')?.focus();
              }}
            >
              <LinkFailure destination={failedLink} />
              Show active game
            </Button>
          </div>
        )}
      </header>
      <aside className="rail" id="library-rail">
        {home ? (
          <>
            {views}
            <div className="rail-games">
              {resourceShortcuts}
              <Shortcuts entries={apps.pins} openTool={showTool} openGame={openGame} label="Pinned applications" />
              <Shortcuts entries={apps.recent} recent openTool={showTool} openGame={openGame} />
            </div>
          </>
        ) : !gameShelf ? (
          <ApplicationRail
            resources={resourceShortcuts}
            library={library}
            apps={apps}
            home={installed}
            close={() => setRailOpen(false)}
            openTool={showTool}
            openGame={openGame}
            existing={hasTools || library.scope.all.length ? addExisting : undefined}
          />
        ) : (
          <GameSidebar
            key={active.id}
            title={workspaceTitle}
            hasTools={!library.current && hasTools}
            workspaceId={active.id}
            toolMatches={
              !library.current && apps.term && apps.visibleTools?.length ? (
                <Shortcuts
                  label="Tools"
                  entries={apps.visibleTools.slice(0, 30).map((tool) => apps.entries.get(`tool:${tool.id}`)!)}
                  openTool={showTool}
                  openGame={openGame}
                />
              ) : undefined
            }
            pinned={
              !apps.term && (
                <>
                  {resourceShortcuts}
                  <Shortcuts entries={apps.pins} openTool={showTool} openGame={openFromShelf} />
                </>
              )
            }
            renderActions={gameActions}
            index={library.scope}
            matched={library.matched}
            filter={library.filter}
            change={library.change}
            active={game?.id}
            playing={session?.instanceId}
            groupId={inCollection ? library.current?.id : undefined}
            home={() => library.browse()}
            isHome={installed && !inCollection}
            save={() => library.setDialog({ type: 'new', filter: library.filter })}
            create={() => library.setDialog({ type: 'new' })}
            open={openFromShelf}
            openGroup={(id) => library.browse(id)}
            add={() => setView({ type: 'create', kind: 'local' })}
          />
        )}
        {session && (
          <section className="session" aria-label="Active game">
            <Badge variant="secondary">
              <Play aria-hidden="true" data-icon="inline-start" />{' '}
              {session.protection ? 'Protected play' : session.pid ? 'Playing' : 'Check game'}
            </Badge>
            <strong>{session.title}</strong>
            <LifetimeStatus key={`tracking-${session.sessionId}`} session={session} api={api} />
            {session.pid > 0 && !session.protection && (
              <OverlayControls key={session.sessionId} api={api} sessionId={session.sessionId} status={overlay} />
            )}
            <SessionLinks
              key={`links-${session.sessionId}`}
              api={api}
              session={session}
              failed={failedLink}
              offline={offline}
              railOpen={railOpen}
            />
          </section>
        )}
        {account}
      </aside>
      <main
        className="content"
        data-library={localSection}
        ref={content}
        onScroll={(event) => {
          if (installed) positions.current.set(active.id, event.currentTarget.scrollTop);
        }}
      >
        {views}
        {keepShelf && (
          <div hidden={view.type !== 'shelf'}>
            <GameShelf
              key={identity}
              api={api}
              accountId={principal}
              resources={resources}
              active={view.type === 'shelf'}
              instances={instances}
              editions={library.index.editionLabels}
              instancesError={library.error ?? library.data?.issue}
              reloadInstances={reloadInstances}
              openGame={(instance) => setView({ type: 'game', instance, returnTo: { type: 'shelf' } })}
              openResource={openResource}
              addGame={() => setView({ type: 'create', kind: 'local' })}
            />
          </div>
        )}
        {!home && (hasGames || !installed) && <LibraryNotice library={library} />}
        {gameWorkspace && active.included.some((key) => key.startsWith('tool:')) && !hasTools && installed && (
          <Failure error={tools.error} retry={tools.reload} />
        )}
        {view.type === 'resources' ? (
          <ResourceLibrary
            key={JSON.stringify([identity, visit])}
            api={resources}
            accountId={principal}
            selected={selected}
            onSelect={select}
            onInspect={inspect}
            renderActions={(ref, resource) =>
              entryActions(resourceKey(ref, principal), resource.name, resourceSource(ref))
            }
          />
        ) : view.type === 'shelf' ? null : view.type === 'tool' ? (
          <>
            <Button
              className="shelf-back"
              variant="ghost"
              size="sm"
              onClick={returnTo ? () => setView(returnTo) : openInstalled}
            >
              <ArrowLeft />
              Back to {returnTo ? 'Library' : active.name}
            </Button>
            <div className="section-heading">
              <h1>{returnTo ? 'Tool' : 'Search result'}</h1>
              {tools.data?.some((tool) => tool.id === view.id) && !includes(`tool:${view.id}`) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    workspaces.include([`tool:${view.id}`]);
                    library.browse();
                    setView({ type: 'installed', toolId: view.id });
                  }}
                >
                  <Plus /> Add to <bdi>{active.name}</bdi>
                </Button>
              )}
            </div>
            {showTools(view.id)}
            {tools.data && !tools.data.some((tool) => tool.id === view.id) && (
              <p role="status">This shortcut is no longer in your library.</p>
            )}
          </>
        ) : view.type === 'servers' ? (
          <ServerBrowser
            api={api}
            instances={instances}
            preferred={view.preferred}
            sessionActive={!!session}
            InstallationPicker={InstallationPicker}
            extensions={() => support()}
          />
        ) : view.type === 'collections' ? (
          <CollectionPage library={library} />
        ) : view.type === 'downloads' ? (
          <>
            <h1>Task Hub</h1>
            <DownloadsSurface api={api} manage={(provider) => manageView(provider, view, 'Task Hub')}>
              <MinecraftPreparationActivity
                api={api}
                active={activePreparations}
                interrupted={interruptedPreparations}
                recent={latestFinished}
                instances={instances}
                open={openPreparation}
              />
              <TaskHubPanel
                api={api}
                hub={hub}
                instances={instances}
                hasPreparations={!!(activePreparations.length || interruptedPreparations.length || latestFinished)}
                openGame={openPanel}
                openExtensions={() => setView({ type: 'extensions' })}
                openOnline={offline ? undefined : openOnline}
                openCatalogue={offline ? undefined : () => setView({ type: 'open-source' })}
              />
            </DownloadsSurface>
          </>
        ) : view.type === 'settings' ? (
          <>
            <h1>Settings</h1>
            <div className="stack">
              <Button variant="outline" className="self-start" onClick={workspaces.manage}>
                <PanelsTopLeft /> Manage workspaces
              </Button>
              <AppearanceSettings />
              {offline && accountId && (
                <CloudWorkspace
                  key={accountId}
                  localOnly
                  accountId={accountId}
                  api={api}
                  instances={instances}
                  initialId={undefined}
                  openGame={openGame}
                  refresh={reloadInstances}
                />
              )}
              {hasGames && (
                <>
                  <OverlayPreferencePanel api={api} />
                  <div className="installed-options">
                    {bundledLibraryPanels.map(({ key, Component }) => (
                      <Component key={key} api={api} />
                    ))}
                  </div>
                  <Button className="self-start" variant="outline" onClick={openArchive}>
                    Archived instances
                  </Button>
                </>
              )}
            </div>
          </>
        ) : view.type === 'support' ? (
          <GameSupport
            api={api}
            library={library}
            open={openPanel}
            initialId={view.instanceId}
            create={(kind, group) => {
              library.browse(group.id);
              openCreate(kind, group);
            }}
            reviewExample={(example, instanceId) =>
              setView({ type: 'extensions', example, ...(instanceId && { instanceId }) })
            }
            extensions={(instanceId, provider) =>
              setView({ type: 'extensions', ...(instanceId && { instanceId }), ...(provider && { provider }) })
            }
          />
        ) : view.type === 'extensions' ? (
          <>
            {view.origin && (
              <div className="surface-return">
                <Button size="sm" variant="outline" onClick={() => view.origin && setView(view.origin.page)}>
                  <ArrowLeft aria-hidden="true" />
                  Back to {view.origin.label}
                </Button>
              </div>
            )}
            <div className="section-heading">
              <h1>Extensions</h1>
              <Button variant="outline" onClick={() => support(view.instanceId)}>
                Game support
              </Button>
            </div>
            <div className="stack">
              {typeof api.listWorkbenchExtensions === 'function' && (
                <WorkbenchExtensions
                  api={api}
                  offline={offline}
                  initialExample={view.example}
                  initialProvider={view.provider}
                  openSupport={() => support(view.instanceId)}
                />
              )}
              <OverlayPreferencePanel api={api} />
              <Packages api={api} />
            </div>
          </>
        ) : view.type === 'online' ? (
          <div className="stack">
            <div className="section-heading">
              <h1>REZICS online</h1>
              {accountName && accountName !== accountId && (
                <p className="muted wrap-anywhere">
                  Signed in to REZICS Library as <bdi>{accountName}</bdi>
                </p>
              )}
            </div>
            {accountId && (
              <CloudWorkspace
                key={JSON.stringify([accountId, view.instanceId])}
                accountId={accountId}
                api={api}
                instances={instances}
                initialId={view.instanceId}
                reviewAgent={!!view.reviewAgent}
                session={session}
                openGame={openGame}
                refresh={reloadInstances}
              />
            )}
            <OnlineSurface api={api} manage={(provider) => manageView(provider, view, 'REZICS online')}>
              <Button className="self-start" variant="outline" onClick={() => setView({ type: 'open-source' })}>
                Open-source games
              </Button>
              <p className="muted">Your browser can use a different account from REZICS Library.</p>
              <Button
                className="self-start"
                disabled={libraryAction.pending}
                onClick={() => void libraryAction.run(api.openRezicsLibrary)}
              >
                Open REZICS Library <ExternalLink aria-hidden="true" data-icon="inline-end" />
              </Button>
              <Failure error={libraryAction.error} />
              <RezicsShelf key={accountId} api={api} instances={instances} openGame={openGame} />
            </OnlineSurface>
          </div>
        ) : view.type === 'open-source' ? (
          <OpenSourceGames
            api={api}
            instances={instances}
            onInstall={openGame}
            {...(releaseInstance && {
              installedRelease: { instance: releaseInstance, back: () => openGame(releaseInstance) },
            })}
          />
        ) : view.type === 'archive' ? (
          <ArchivedInstances api={api} back={openInstalled} openInstance={created} />
        ) : view.type === 'create' ? (
          <div className="create-workspace">
            {Creator ? (
              <Creator
                api={api}
                instances={library.current?.games ?? []}
                openPanel={openPanel}
                cancel={openInstalled}
                done={created}
              />
            ) : (
              <ImportGame
                key={JSON.stringify([view.kind, view.destination])}
                api={api}
                library={library}
                destination={view.destination}
                cancel={openInstalled}
                done={created}
                initialKind={contribution?.importKind}
                batchMode={contribution?.batch}
                onImported={includeImports}
              />
            )}
          </div>
        ) : view.type === 'game' && game ? (
          <Game
            key={game.id}
            journal={journal}
            returnTo={returnTo}
            workspaceTitle={workspaceTitle}
            onLaunched={() => workspaces.opened(`game:${game.id}`)}
            workspaceAction={
              <WorkspaceButton
                state={workspaces}
                entry={{
                  key: `game:${game.id}`,
                  name: game.name,
                  detail: library.index.editionLabels.get(game.id) ?? instanceMetadata(game).join(' · '),
                }}
              />
            }
            instance={game}
            library={library}
            manageSurface={(provider, panel, label) =>
              manageView(provider, { type: 'game', instance: game, navigation: { panel } }, label)
            }
            support={() => support(game.id)}
            back={() =>
              returnTo
                ? setView(returnTo)
                : setView({ type: 'installed', returnId: game.id }, () => {
                    if (includesGame(game) && !library.visible.some((candidate) => candidate.id === game.id))
                      shelf.browse();
                  })
            }
            session={session}
            refresh={reloadInstances}
            openInstance={created}
            openPanel={openPanel}
            openArchive={openArchive}
            openCloud={!offline && accountId ? () => setView({ type: 'online', instanceId: game.id }) : undefined}
            offerRepair={
              !offline && accountId && game.kind === 'local' && !game.openSource
                ? async (patch, revision, reviewed) => {
                    await forCloudAccount(api, accountId).offerAgentRepair(game.id, patch, revision, reviewed);
                    if (lastView.current === view) setView({ type: 'online', instanceId: game.id, reviewAgent: true });
                  }
                : undefined
            }
            openCatalogue={() => setView({ type: 'open-source', from: game })}
            preparation={preparations.get(game.id)}
            preparingMinecraft={activePreparations.length > 0}
            initialNavigation={view.navigation}
          />
        ) : gameShelf ? (
          gameLibrary
        ) : (
          <ApplicationShelf
            state={workspaces}
            apps={apps}
            tools={tools}
            library={library}
            hasGames={hasGames}
            existing={addExisting}
            addTool={tools.choose}
            addGame={() => openCreate('local')}
          >
            {(active.rule !== 'manual' ||
              hasTools ||
              tools.choice ||
              tools.picker.error ||
              tools.error ||
              !tools.data) &&
              showTools()}
            {!!library.visible.length && (
              <section aria-labelledby="app-games">
                <h2 id="app-games" tabIndex={-1}>
                  Games
                </h2>
                {gameLibrary}
              </section>
            )}
          </ApplicationShelf>
        )}
      </main>
      {game &&
        journal.prompt(
          [game.name, library.index.editionLabels.get(game.id)].filter(Boolean).join(' · '),
          workspaces.dialog
            ? undefined
            : () => {
                setRailOpen(false);
                setView({
                  type: 'game',
                  instance: game,
                  navigation: {
                    panel: 'journal',
                    focusId: journal.status === 'Import review' ? 'vn-journal-import' : 'vn-journal-heading',
                  },
                });
              },
        )}
      <LibraryDialogs library={library} />
      {adding && (
        <AddExisting state={workspaces} apps={apps} tools={tools} library={library} close={() => setAdding(false)} />
      )}
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        api={api}
        instances={library.index.all}
        tools={{ items: tools.data ?? [], open: showTool }}
        workspaces={workspaces.all
          .filter((space) => !space.hidden)
          .map((space) => ({ id: space.id, name: space.name, open: () => workspaces.switchTo(space.id) }))}
        inWorkspace={includes}
        collections={hasGames ? library.scope.groups : library.index.groups}
        instance={game}
        openGame={openFromShelf}
        openCollection={(id) => library.browse(id)}
        destinations={[
          {
            id: 'library',
            title: 'Library',
            keywords: 'resources project repository folder',
            open: () => setView({ type: 'resources' }),
          },
          {
            id: 'shelf',
            title: 'Games shelf',
            keywords: 'personal connected local games',
            open: () => setView({ type: 'shelf' }),
          },
          {
            id: 'launcher',
            title: 'Launcher',
            keywords: 'installed games applications tools',
            open: () => library.browse(),
          },
          { id: 'workspaces', title: 'Manage workspaces', open: workspaces.manage },
          {
            id: 'add-tool',
            title: 'Add a tool',
            keywords: 'desktop application software ComfyUI',
            open: () =>
              protect(() => {
                shelf.browse(undefined, gameWorkspace ? 'all' : active.id);
                tools.choose();
              }),
          },
          { id: 'collections', title: 'Collections', open: openCollections },
          {
            id: 'servers',
            title: 'Servers',
            keywords: 'Minecraft multiplayer saved recent browser',
            open: openServers,
          },
          { id: 'create', title: 'Add a game', keywords: 'import local', open: () => openCreate('local') },
          {
            id: 'support',
            title: 'Game support',
            keywords: 'minecraft java visual novels providers',
            open: () => support(game?.id),
          },
          { id: 'extensions', title: 'Extensions', keywords: 'plugins', open: () => setView({ type: 'extensions' }) },
          { id: 'downloads', title: 'Task Hub · Downloads and backups', open: openTasks },
          { id: 'settings', title: 'Settings', open: () => setView({ type: 'settings' }) },
          { id: 'archive', title: 'Archived instances', open: openArchive },
          ...(!offline
            ? [
                { id: 'online', title: 'REZICS online', open: openOnline },
                { id: 'open-source', title: 'Open-source games', open: () => setView({ type: 'open-source' }) },
              ]
            : []),
        ]}
      />
      <ReleaseActivation api={api} onInstalled={reloadInstances} openGame={openGame} />
    </div>
  );
}

type GameProps = {
  returnTo: LibraryHome | undefined;
  journal: ReturnType<typeof useJournalDeparture>;
  onLaunched: () => void;
  workspaceTitle: string;
  workspaceAction: ReactNode;
  manageSurface: (provider: string | undefined, panel: string, label: string) => void;
  library: LibraryState;
  openPanel: (instance: Instance, panel: string, focusId?: string) => void;
  instance: Instance;
  back: () => void;
  session: Session | null;
  refresh: () => void;
  openInstance: (instance: Instance) => void;
  openArchive: () => void;
  openCatalogue: () => void;
  support: () => void;
  openCloud: (() => void) | undefined;
  offerRepair: OfferRepair | undefined;
  preparation: MinecraftPreparation | undefined;
  preparingMinecraft: boolean;
  initialNavigation: GameNavigation | undefined;
};

function Game(props: GameProps) {
  if (props.instance.kind !== 'visual-novel') return <GameSetup {...props} />;
  return (
    <JournalVisit report={props.journal.report} deciding={props.journal.deciding}>
      <GameSetup {...props} />
    </JournalVisit>
  );
}

function GameSetup(props: GameProps) {
  const Provider = bundledInstancePresentation(props.instance)?.LaunchSetup;
  if (!Provider) return <GameWorkspace {...props} />;
  return (
    <Provider
      api={window.launcher}
      instance={props.instance}
      instanceUnavailable={!!props.library.error}
      preparing={props.preparingMinecraft}
    >
      {(setup) => <GameWorkspace {...props} setup={setup} />}
    </Provider>
  );
}

function GameWorkspace({
  returnTo,
  journal,
  workspaceAction,
  onLaunched,
  workspaceTitle,
  setup,
  library,
  openPanel,
  instance,
  back,
  session,
  refresh,
  openInstance,
  openArchive,
  openCatalogue,
  openCloud,
  offerRepair,
  manageSurface,
  support,
  preparation,
  preparingMinecraft,
  initialNavigation,
}: GameProps & { setup?: LaunchSetup }) {
  const api = window.launcher;
  const offline = useOfflineMode();
  const action = useAction();
  const repair = useAction();
  const [tracking, setTracking] = useState<TrackingMode>('direct');
  const [repaired, setRepaired] = useState(false);
  const subjectAction = useAction();
  const automaticBackup = useAutomaticBackup(api, instance.id);
  const [{ revision: launchRevision, finishedAt: launchFinishedAt }, setLaunchAttempt] = useState({
    revision: 0,
    finishedAt: 0,
  });
  const [resolvedLaunchRevision, setResolvedLaunchRevision] = useState(0);
  const launchError = resolvedLaunchRevision < launchRevision ? action.error : undefined;
  // The setup control owns validation errors it can now explain and clear on repair.
  useEffect(() => {
    if (setup?.issue && launchError?.endsWith(setup.issue)) setResolvedLaunchRevision(launchRevision);
  }, [setup?.issue, launchError, launchRevision]);
  const activeSession = session?.instanceId === instance.id ? session : null;
  const localGame = instance.kind === 'local' && !instance.openSource;
  const edition = library.index.editionLabels.get(instance.id);
  const checkingGame = localGame && (library.pending || !!library.error);
  const presentation = bundledInstancePresentation(instance);
  const LaunchRecovery = presentation?.LaunchRecovery;
  const canLaunch = presentation?.canLaunch(instance) ?? true;
  const choice =
    canLaunch && !session && !action.pending && !isActiveMinecraftPreparation(preparation)
      ? setup?.requiredChoice
      : undefined;
  const panels = bundledGamePanels(instance);
  const overview = panels.find(({ placement }) => placement === 'overview');
  const extensions = useContributions(api, instance.id);
  const [navigation, setNavigation] = useState(initialNavigation);
  useEffect(() => {
    if (initialNavigation) setNavigation(initialNavigation);
  }, [initialNavigation]);
  useEffect(() => {
    if (navigation?.focusId) document.getElementById(navigation.focusId)?.focus();
  }, [navigation]);

  const selectPanel = (panel: string, focusId: string) => setNavigation({ panel, focusId });
  const resolveLaunchIssue = useCallback(
    async (kind: LaunchIssue['kind']) => {
      if (!launchError) return;
      const report = await api.readLaunchReport(instance.id).catch(() => null);
      if (report?.issue?.kind === kind && report.issue.summary.startsWith(launchError)) {
        setResolvedLaunchRevision((current) => Math.max(current, launchRevision));
      }
    },
    [api, instance.id, launchError, launchRevision],
  );
  useEffect(() => {
    if (preparation?.mode === 'repair' && preparation.state === 'ready' && preparation.updatedAt > launchFinishedAt) {
      void resolveLaunchIssue('installation');
    }
  }, [launchFinishedAt, preparation, resolveLaunchIssue]);
  const panelProps = {
    journals: library.index.journals,
    api,
    instance,
    instances: library.index.all,
    context: extensions.context,
    openPanel,
    running: activeSession !== null,
    sessionActive: session !== null,
    offerRepair,
    resolveLaunchIssue,
    preparation,
    refresh: () => {
      refresh();
      if (instance.kind === 'local') extensions.reload();
    },
    openInstance,
    openArchive,
    selectPanel,
  };
  const baseSections = [
    ...(overview ? [{ id: 'overview', label: overview.label, content: <overview.Component {...panelProps} /> }] : []),
    ...panels
      .filter(({ placement }) => placement === 'game')
      .map(({ id, label, Component }) => ({
        id,
        label,
        content: <Component {...panelProps} />,
      })),
    ...(!extensions.error && hasGameContributions(extensions.previous)
      ? [
          {
            id: 'workbench',
            label: 'Game extensions',
            content: extensions.context ? (
              <WorkbenchGame
                api={api}
                instance={instance}
                running={activeSession !== null}
                context={extensions.context}
              />
            ) : (
              <Pending>Refreshing extensions…</Pending>
            ),
          },
        ]
      : []),
    {
      id: 'saves',
      label: 'Saves',
      content: (
        <Saves
          key={activeSession?.sessionId ?? 'closed'}
          edition={edition}
          initialWorld={initialNavigation?.world}
          instance={instance}
          running={activeSession !== null}
          automatic={automaticBackup}
        />
      ),
    },
    {
      id: 'atlas',
      label: 'Atlas',
      content: <GameAtlasPanel key={instance.id} api={api} instance={instance} />,
    },
    ...panels
      .filter(({ placement }) => placement === 'utility')
      .map(({ id, label, Component }) => ({
        id,
        label,
        content: <Component {...panelProps} />,
      })),
  ];
  const sections = composeGameSurfaces(baseSections, {
    ...panelProps,
    manageSurface,
    focusId: navigation?.focusId,
    focusRequest: navigation,
  });
  const navigationSections = journal.status
    ? sections.map((section) =>
        section.id === 'journal' ? { ...section, label: section.label + ' · ' + journal.status } : section,
      )
    : sections;
  const selectedPanel = sections.find(({ id }) => id === navigation?.panel)?.id ?? sections[0]?.id ?? 'saves';
  useEffect(() => {
    // Remember the initial section so installing an extension never steals a current tab.
    if (!extensions.pending && navigation?.panel !== selectedPanel) setNavigation({ panel: selectedPanel });
  }, [extensions.pending, navigation?.panel, selectedPanel]);
  const backingUp = automaticBackup.status?.state === 'running';
  const archiveDisabled = action.pending || repair.pending || activeSession !== null || backingUp;

  return (
    <div className="stack">
      <div className="game-nav">
        <Button variant="ghost" size="sm" onClick={back}>
          <ArrowLeft aria-hidden="true" data-icon="inline-start" />
          {returnTo
            ? returnTo.type === 'shelf'
              ? 'Back to games'
              : 'Back to Library'
            : library.current && library.visible.some((item) => item.id === instance.id)
              ? library.current.title
              : workspaceTitle}
        </Button>
        <div className="actions">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Favorite game"
            aria-pressed={library.index.favorites.has(instance.id)}
            disabled={library.locked}
            onClick={() => library.membership('favorites', instance, !library.index.favorites.has(instance.id))}
          >
            <Heart fill={library.index.favorites.has(instance.id) ? 'currentColor' : 'none'} />
          </Button>
          {workspaceAction}
          <Button size="icon-sm" variant="ghost" aria-label="Game support" title="Game support" onClick={support}>
            <Puzzle />
          </Button>
          {openCloud && (
            <Button variant="outline" size="sm" onClick={openCloud}>
              Profile and sync
            </Button>
          )}
          {journal.beforeArchive ? (
            <Button variant="outline" size="sm" disabled={archiveDisabled} onClick={journal.beforeArchive}>
              Archive instance
            </Button>
          ) : (
            instance.kind !== 'minecraft' && (
              <ConfirmAction
                label="Archive instance"
                title={`Archive ${[instance.name, edition].filter(Boolean).join(' · ')}?`}
                description="This removes the instance from Installed and keeps its REZICS link and backup history. The game and its saves stay in their current folders."
                disabled={archiveDisabled}
                confirm={async () => {
                  await api.setLocalGameArchived(instance.id, true);
                  refresh();
                  openArchive();
                }}
              />
            )
          )}
          <Button
            title="Collections and cover"
            aria-label="Collections and cover"
            className="max-md:size-11 max-md:p-0"
            variant="outline"
            size="sm"
            onClick={() => library.setDialog({ type: 'manage', game: instance })}
          >
            <FolderKanban />
            <span className="max-md:hidden">Collections and cover</span>
          </Button>
        </div>
      </div>
      <header className="game-heading" data-overview={selectedPanel === 'overview'}>
        <span className="detail-cover" aria-hidden="true">
          <GameArt game={instance} compact={selectedPanel !== 'overview'} />
        </span>
        <div className="game-title">
          <h1>{instance.name}</h1>
          <div className="game-subtitle">
            <GameIcon instance={instance} />
            <MetaLine className="muted" items={installationMetadata(instance, edition)} />
            {!offline && instance.subjectId && (
              <Button
                variant="link"
                size="sm"
                disabled={subjectAction.pending}
                onClick={() => void subjectAction.run(() => api.openGameInfo(instance.id))}
              >
                View on REZICS <ExternalLink aria-hidden="true" />
              </Button>
            )}
          </div>
          {setup?.control?.(selectPanel)}
          {choice && (
            <p className="mt-1 text-sm" role="status">
              {choice.message}
            </p>
          )}
        </div>
        <div className="actions max-w-full">
          {!offline && instance.openSource && (
            <Button variant="outline" onClick={openCatalogue}>
              View release in catalogue
            </Button>
          )}
          {instance.openSource && (
            <Button
              id="open-source-repair"
              variant="outline"
              disabled={archiveDisabled}
              onClick={() => {
                setRepaired(false);
                void repair.run(async () => {
                  await api.repairOpenSourceGame(instance.id);
                  await resolveLaunchIssue('open-source-game');
                  setRepaired(true);
                  refresh();
                });
              }}
            >
              <Wrench aria-hidden="true" data-icon="inline-start" /> Repair game
            </Button>
          )}
          {canLaunch && !session && localGame && !instance.modProfile && (
            <ProtectedPlay
              key={instance.id}
              api={api}
              instanceId={instance.id}
              disabled={action.pending || backingUp || checkingGame}
            />
          )}
          {canLaunch && !session && instance.kind !== 'minecraft' && !instance.openSource && (
            <LifetimeChoice mode={tracking} disabled={action.pending} change={setTracking} />
          )}
          {choice && (
            <Button size="lg" onClick={() => selectPanel(choice.panel, choice.focusId)}>
              {choice.label}
            </Button>
          )}
          {!choice && (canLaunch || activeSession || isActiveMinecraftPreparation(preparation)) && (
            <Button
              className="launch-game h-auto min-h-10 max-w-full py-2 wrap-anywhere whitespace-normal"
              size="lg"
              disabled={
                action.pending ||
                repair.pending ||
                session !== null ||
                backingUp ||
                setup?.blocked ||
                checkingGame ||
                (instance.kind === 'minecraft' && preparingMinecraft)
              }
              onClick={() =>
                void action.run(async () => {
                  setRepaired(false);
                  try {
                    if (setup && instance.kind !== 'minecraft' && !instance.openSource)
                      await api.launch(instance.id, tracking === 'direct' ? undefined : tracking, setup.revision);
                    else if (tracking === 'direct') await api.launch(instance.id);
                    else await api.launch(instance.id, tracking);
                    onLaunched();
                  } catch (error) {
                    if (localGame) refresh();
                    throw error;
                  } finally {
                    setup?.refresh();
                    const finishedAt = Date.now();
                    setLaunchAttempt(({ revision }) => ({ revision: revision + 1, finishedAt }));
                  }
                })
              }
            >
              <Play aria-hidden="true" data-icon="inline-start" />
              {activeSession?.protection
                ? 'Protected play'
                : activeSession
                  ? activeSession.pid
                    ? 'Playing'
                    : 'Check game'
                  : (setup?.playLabel ?? 'Play')}
            </Button>
          )}
          {activeSession && !activeSession.lifetime && <StopGame sessionId={activeSession.sessionId} />}
          {activeSession && !activeSession.pid && <span className="muted">Check Active game to finish tracking.</span>}
        </div>
      </header>
      {!session && tracking !== 'direct' && (
        <p className="muted">
          {tracking === 'handoff'
            ? 'Windows follows this program and its child processes. For a game opened by another client, choose Confirm manually.'
            : 'Close the game and its starting program, then confirm in Active game to finish tracking and back up saves.'}{' '}
          Force stop is unavailable. If tracking fails, confirm closure in Active game.
        </p>
      )}
      <Failure error={subjectAction.error} />
      <Failure error={extensions.error} retry={extensions.reload} />
      {offline && instance.openSource && (
        <p className="muted">
          Repair uses a local copy first. If it is missing or damaged, Launcher checks REZICS for the same release.
        </p>
      )}
      {action.pending && <Pending>Preparing game…</Pending>}
      {repair.pending && <Pending>Verifying and repairing game files…</Pending>}
      <Failure error={repair.error} />
      {repaired && (
        <p className="muted" role="status">
          Game verified and ready to play.
        </p>
      )}
      {selectedPanel !== 'saves' && backingUp && <Pending>Backing up saves…</Pending>}
      {selectedPanel !== 'saves' && automaticBackup.status?.state === 'failed' && (
        <div className="grid gap-2">
          <Failure error="Automatic backup failed." />
          <Button
            className="justify-self-start"
            size="sm"
            variant="outline"
            onClick={() => selectPanel('saves', 'saves-heading')}
          >
            Open save history
          </Button>
        </div>
      )}
      {LaunchRecovery && !action.pending && !action.error && !activeSession && selectedPanel !== 'logs' && (
        <LaunchRecovery
          key={instance.id}
          api={api}
          instance={instance}
          selectPanel={selectPanel}
          primaryAction={choice?.recovery}
        />
      )}
      <Failure error={launchError} />
      {(launchError || (action.error && setup?.issue)) && navigation?.panel !== 'logs' && (
        <div>
          <Button variant="outline" size="sm" onClick={() => selectPanel('logs', 'launch-log-heading')}>
            View launch log
          </Button>
        </div>
      )}
      <Tabs value={selectedPanel} onValueChange={(panel: string) => setNavigation({ panel })}>
        <GameSections
          sections={navigationSections}
          current={selectedPanel}
          select={(panel) => setNavigation({ panel })}
        />
        {sections.map(({ id, content }) => (
          <TabsContent
            key={id}
            className={id === 'overview' ? 'stack' : undefined}
            value={id}
            keepMounted={id === 'workbench'}
          >
            {content}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

export function LauncherApp({ development }: { development: boolean }) {
  const handoff = useRef(false);
  return (
    <CSPProvider disableStyleElements>
      {window.launcher ? (
        <LoadingFeedbackProvider label="Loading">
          <AppearanceProvider>
            <Toaster />
            <InstallHandoff.Provider value={handoff}>
              <LauncherMode api={window.launcher} device={window.launcher} development={development}>
                {(account) => <Launcher account={account} />}
              </LauncherMode>
            </InstallHandoff.Provider>
          </AppearanceProvider>
        </LoadingFeedbackProvider>
      ) : (
        <p role="alert">Open this page in the REZICS Library desktop app.</p>
      )}
    </CSPProvider>
  );
}
