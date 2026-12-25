import { CSPProvider } from '@base-ui/react/csp-provider';
import {
  isActiveMinecraftPreparation,
  type Instance,
  type LaunchIssue,
  type MinecraftPreparation,
  type MinecraftPreparationMode,
  type Session,
} from '@rezics/launcher-contract';
import { LoadingFeedbackProvider } from '@rezics/ui/loading-feedback';
import { MetaLine } from '@rezics/ui/meta-line';
import { Toaster } from '@rezics/ui/toaster';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent } from '@rezics/ui/shadcn/tabs';
import {
  PanelsTopLeft,
  Download,
  FolderKanban,
  Heart,
  Layers3,
  Settings2,
  Search,
  ArrowLeft,
  ExternalLink,
  LibraryBig,
  PanelLeft,
  Play,
  Puzzle,
  Wrench,
} from 'lucide-react';
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import {
  type LaunchSetup,
  collectionCreators,
  bundledGamePanels,
  bundledInstancePresentation,
  bundledLibraryPanels,
} from '../plugins/builtin-plugins';
import { MinecraftPreparationActivity, useMinecraftPreparations } from '../plugins/minecraft/preparation';
import { Failure, Pending, useAction } from './actions';
import { CreativeTools, ToolRail, useCreativeTools } from '../plugins/creative-tools';
import { ArchivedInstances } from './archived-instances';
import { ConfirmAction } from './confirm-action';
import { ImportGame } from './create-instance';
import { GameIcon, instanceMetadata } from './installed-games';
import { GameAtlasPanel } from './game-atlas';
import { GameArt } from './library-covers';
import { CloudWorkspace } from './cloud-workspace';
import { LauncherMode, useDeviceAccount, useOfflineMode } from './launcher-mode';
import { OverlayControls, OverlayPreferencePanel } from './overlay-controls';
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
import { GameSidebar } from './library-sidebar';
import { LibraryDialogs } from './library-dialogs';
import { CommandPalette } from './command-palette';
import { CollectionPage, LocalLibrary, LibraryNotice } from './library-page';
import { useLibraryState, type LibraryState } from './library-state';
import './styles.css';
import './library.css';
import './appearance.css';

type GameNavigation = { panel: string; focusId?: string };

type SurfacePage =
  | { type: 'library'; instanceId?: string }
  | { type: 'downloads' }
  | { type: 'game'; instance: Instance; navigation?: GameNavigation };
type View =
  | SurfacePage
  | { type: 'installed'; returnId?: string }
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
  | { type: 'tools' }
  | { type: 'collections' }
  | { type: 'create'; kind: string; destination?: string };

function Launcher({ account }: { account: ReactNode }) {
  const offline = useOfflineMode();
  const accountId = useDeviceAccount();
  const [view, setView] = useState<View>({ type: 'installed' });
  const [railOpen, setRailOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  if (offline && (view.type === 'library' || view.type === 'open-source')) setView({ type: 'installed' });
  const handoff = useContext(InstallHandoff);
  // Commit the destination before the previous review's passive cleanup runs.
  useLayoutEffect(() => {
    if (handoff) handoff.current = view.type === 'downloads';
  }, [handoff, view.type]);
  const lastView = useRef(view);
  const content = useRef<HTMLElement>(null);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    if (document.activeElement?.id === 'library-search') return;
    setRailOpen(false);
    if (view.type === 'installed' && view.returnId) {
      const previous = document.getElementById(`installed-${view.returnId}`);
      if (previous) {
        previous.focus();
        return;
      }
    }
    if (view.type === 'game' && view.navigation?.focusId) return;
    const title = content.current?.querySelector('h1');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    content.current?.scrollTo(0, 0);
  }, [view]);
  const api = window.launcher;
  const library = useLibraryState(api, openInstalled);
  const tools = useCreativeTools(view.type === 'tools' ? api : undefined);
  const openTools = () => setView({ type: 'tools' });
  const instances = library.index.all;
  const reloadInstances = library.reload;
  useEffect(() => {
    const search = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'f' &&
        !document.querySelector('[role="dialog"]')
      ) {
        event.preventDefault();
        // The next keystroke can arrive before the next animation frame.
        if (window.matchMedia('(width < 680px)').matches) flushSync(() => setRailOpen(true));
        document.getElementById('library-search')?.focus();
      }
    };
    document.addEventListener('keydown', search);
    return () => document.removeEventListener('keydown', search);
  }, []);
  useEffect(
    () =>
      api.onInstalledChanged((archivedInstanceIds) => {
        reloadInstances();
        if (archivedInstanceIds?.length) {
          setView((current) =>
            current.type === 'game' && archivedInstanceIds.includes(current.instance.id)
              ? { type: 'installed' }
              : current,
          );
        }
      }),
    [api, reloadInstances],
  );
  const openTasks = useCallback(() => setView({ type: 'downloads' }), []);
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
  const sessionAction = useAction();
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
    const instanceId = page.type === 'game' ? page.instance.id : page.type === 'library' ? page.instanceId : undefined;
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
    if (library.current && !library.current.members.has(instance.id)) library.browse();
    setView({ type: 'game', instance, navigation: { panel, ...(focusId && { focusId }) } });
  };

  function created(instance: Instance) {
    // The archive spans all providers. A previous collection or search may exclude the restored game.
    if (view.type === 'archive') library.browse();
    if (view.type === 'create' && view.destination) {
      library.membership(view.destination, instance, true);
    }
    reloadInstances();
    openGame(instance);
  }

  function openLibrary() {
    setView({ type: 'library' });
  }
  function openInstalled() {
    setView({ type: 'installed' });
  }
  function openArchive() {
    setView({ type: 'archive' });
  }
  const installed = view.type === 'installed';
  const localSection = installed || view.type === 'collections';
  const inCollection = !!library.current && (installed || view.type === 'game' || view.type === 'create');
  const extensions = view.type === 'extensions' || view.type === 'support';
  const support = (instanceId?: string) => setView({ type: 'support', ...(instanceId && { instanceId }) });
  const openCollections = () => setView({ type: 'collections' });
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
  return (
    <div className="desktop" data-rail-open={railOpen}>
      <header className="launcher-top">
        <Button
          className="rail-toggle"
          variant="ghost"
          aria-label={view.type === 'tools' ? 'Tools sidebar' : 'Library sidebar'}
          aria-controls="library-rail"
          aria-expanded={railOpen}
          onClick={() => setRailOpen(!railOpen)}
        >
          <PanelLeft />
        </Button>
        <div className="brand">
          <RezicsMark product="launcher" />
          <strong>REZICS</strong>
        </div>
        <nav aria-label="Launcher">
          <Button
            variant="ghost"
            aria-current={
              (!inCollection && installed) || (view.type === 'game' && !inCollection) || view.type === 'archive'
                ? 'page'
                : undefined
            }
            onClick={() => library.browse()}
          >
            <LibraryBig aria-hidden="true" />
            Library
          </Button>
          <Button
            variant="ghost"
            aria-current={view.type === 'collections' || inCollection ? 'page' : undefined}
            onClick={openCollections}
          >
            <Layers3 aria-hidden="true" />
            Collections
          </Button>
          <Button variant="ghost" aria-current={view.type === 'tools' ? 'page' : undefined} onClick={openTools}>
            <PanelsTopLeft aria-hidden="true" />
            Tools
          </Button>
          <Button
            variant="ghost"
            aria-current={extensions ? 'page' : undefined}
            onClick={() => setView({ type: 'extensions' })}
          >
            <Puzzle aria-hidden="true" />
            Extensions
          </Button>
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
            <Button variant="ghost" aria-label="REZICS online" title="REZICS online" onClick={openLibrary}>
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
      </header>
      <aside className="rail" id="library-rail">
        {view.type === 'tools' ? (
          <ToolRail tools={tools} close={() => setRailOpen(false)} />
        ) : (
          <GameSidebar
            index={library.index}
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
            open={(instance) => {
              if (library.current && !library.current.members.has(instance.id)) library.browse();
              openGame(instance);
            }}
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
              <OverlayControls key={session.sessionId} api={api} sessionId={session.sessionId} />
            )}
            {!offline &&
              session.destinations.map((target) => (
                <Button
                  key={target.id}
                  variant="ghost"
                  disabled={sessionAction.pending}
                  onClick={() => void sessionAction.run(() => api.openDestination(session.sessionId, target.id))}
                >
                  {target.label}
                </Button>
              ))}
            <Failure error={sessionAction.error} />
          </section>
        )}
        {account}
      </aside>
      <main className="content" data-library={localSection} ref={content}>
        {view.type !== 'tools' && <LibraryNotice library={library} />}
        {view.type === 'tools' ? (
          <CreativeTools tools={tools} api={api} />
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
                openOnline={offline ? undefined : openLibrary}
                openCatalogue={offline ? undefined : () => setView({ type: 'open-source' })}
              />
            </DownloadsSurface>
          </>
        ) : view.type === 'settings' ? (
          <>
            <h1>Settings</h1>
            <div className="stack">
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
              <OverlayPreferencePanel api={api} />
              <div className="installed-options">
                {bundledLibraryPanels.map(({ key, Component }) => (
                  <Component key={key} api={api} />
                ))}
              </div>
              <Button className="self-start" variant="outline" onClick={openArchive}>
                Archived instances
              </Button>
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
        ) : view.type === 'library' ? (
          <div className="stack">
            <h1>REZICS online</h1>
            {accountId && (
              <CloudWorkspace
                key={JSON.stringify([accountId, view.instanceId])}
                accountId={accountId}
                api={api}
                instances={instances}
                initialId={view.instanceId}
                openGame={openGame}
                refresh={reloadInstances}
              />
            )}
            <OnlineSurface api={api} manage={(provider) => manageView(provider, view, 'REZICS online')}>
              <Button className="self-start" variant="outline" onClick={() => setView({ type: 'open-source' })}>
                Open-source games
              </Button>
              {accountId && (
                <p className="wrap-anywhere">
                  Device account <bdi>{accountId}</bdi>
                </p>
              )}
              <p className="muted">Your browser can use a different account from Launcher.</p>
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
              />
            )}
          </div>
        ) : view.type === 'game' && game ? (
          <Game
            key={game.id}
            instance={game}
            library={library}
            manageSurface={(provider, panel, label) =>
              manageView(provider, { type: 'game', instance: game, navigation: { panel } }, label)
            }
            support={() => support(game.id)}
            back={() => {
              if (!library.visible.some((candidate) => candidate.id === game.id)) library.browse();
              setView({ type: 'installed', returnId: game.id });
            }}
            session={session}
            refresh={reloadInstances}
            openInstance={created}
            openPanel={openPanel}
            openArchive={openArchive}
            openCloud={!offline && accountId ? () => setView({ type: 'library', instanceId: game.id }) : undefined}
            openCatalogue={() => setView({ type: 'open-source', from: game })}
            preparation={preparations.get(game.id)}
            preparingMinecraft={activePreparations.length > 0}
            initialNavigation={view.navigation}
          />
        ) : (
          <LocalLibrary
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
        )}
      </main>
      <LibraryDialogs library={library} />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        api={api}
        instances={library.index.all}
        collections={library.index.groups}
        instance={game}
        openGame={(instance) => {
          if (library.current && !library.current.members.has(instance.id)) library.browse();
          openGame(instance);
        }}
        openCollection={(id) => library.browse(id)}
        destinations={[
          { id: 'library', title: 'Library', keywords: 'all games', open: () => library.browse() },
          { id: 'tools', title: 'Creative tools', keywords: 'ComfyUI desktop applications studio', open: openTools },
          { id: 'collections', title: 'Collections', open: openCollections },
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
                { id: 'online', title: 'REZICS online', open: openLibrary },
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
  preparation: MinecraftPreparation | undefined;
  preparingMinecraft: boolean;
  initialNavigation: GameNavigation | undefined;
};

function Game(props: GameProps) {
  const Provider = bundledInstancePresentation(props.instance)?.LaunchSetup;
  if (!Provider) return <GameWorkspace {...props} />;
  return (
    <Provider api={window.launcher} instance={props.instance}>
      {(setup) => <GameWorkspace {...props} setup={setup} />}
    </Provider>
  );
}

function GameWorkspace({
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
  const presentation = bundledInstancePresentation(instance);
  const LaunchRecovery = presentation?.LaunchRecovery;
  const canLaunch = presentation?.canLaunch(instance) ?? true;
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
  const sections = composeGameSurfaces(baseSections, { ...panelProps, manageSurface, focusId: navigation?.focusId });
  const selectedPanel = sections.find(({ id }) => id === navigation?.panel)?.id ?? sections[0]?.id ?? 'saves';
  useEffect(() => {
    // Remember the initial section so installing an extension never steals a current tab.
    if (!extensions.pending && navigation?.panel !== selectedPanel) setNavigation({ panel: selectedPanel });
  }, [extensions.pending, navigation?.panel, selectedPanel]);
  const backingUp = automaticBackup.status?.state === 'running';

  return (
    <div className="stack">
      <div className="game-nav">
        <Button variant="ghost" size="sm" onClick={back}>
          <ArrowLeft aria-hidden="true" data-icon="inline-start" />
          {library.current && library.visible.some((item) => item.id === instance.id)
            ? library.current.title
            : 'All games'}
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
          <Button size="icon-sm" variant="ghost" aria-label="Game support" title="Game support" onClick={support}>
            <Puzzle />
          </Button>
          {openCloud && (
            <Button variant="outline" size="sm" onClick={openCloud}>
              Profile and sync
            </Button>
          )}
          {instance.kind !== 'minecraft' && (
            <ConfirmAction
              label="Archive instance"
              title={`Archive ${instance.name}?`}
              description="This removes the instance from Installed and keeps its REZICS link and backup history. The game and its saves stay in their current folders."
              disabled={action.pending || repair.pending || activeSession !== null || backingUp}
              confirm={async () => {
                await api.setLocalGameArchived(instance.id, true);
                refresh();
                openArchive();
              }}
            />
          )}
          <Button
            title="Collections and cover"
            aria-label="Collections and cover"
            className="max-sm:size-8 max-sm:p-0"
            variant="outline"
            size="sm"
            onClick={() => library.setDialog({ type: 'manage', game: instance })}
          >
            <FolderKanban />
            <span className="max-sm:hidden">Collections and cover</span>
          </Button>
        </div>
      </div>
      <header className="game-heading" data-overview={selectedPanel === 'overview'}>
        <span className="detail-cover" aria-hidden="true">
          <GameArt game={instance} compact={selectedPanel !== 'overview'} />
        </span>
        <div className="game-title">
          <h1>{instance.name}</h1>
          {library.index.editionLabels.has(instance.id) && <small className="installation-id">{instance.id}</small>}
          <div className="game-subtitle">
            <GameIcon instance={instance} />
            <MetaLine className="muted" items={instanceMetadata(instance)} />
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
          {setup?.control(selectPanel)}
        </div>
        <div className="actions">
          {!offline && instance.openSource && (
            <Button variant="outline" onClick={openCatalogue}>
              View release in catalogue
            </Button>
          )}
          {instance.openSource && (
            <Button
              id="open-source-repair"
              variant="outline"
              disabled={action.pending || repair.pending || activeSession !== null || backingUp}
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
          {canLaunch && !session && instance.kind === 'local' && !instance.openSource && (
            <ProtectedPlay
              key={instance.id}
              api={api}
              instanceId={instance.id}
              disabled={action.pending || backingUp}
            />
          )}
          {canLaunch && !session && instance.kind !== 'minecraft' && !instance.openSource && (
            <LifetimeChoice mode={tracking} disabled={action.pending} change={setTracking} />
          )}
          {(canLaunch || activeSession || isActiveMinecraftPreparation(preparation)) && (
            <Button
              className="launch-game"
              size="lg"
              disabled={
                action.pending ||
                repair.pending ||
                session !== null ||
                backingUp ||
                setup?.blocked ||
                (instance.kind === 'minecraft' && preparingMinecraft)
              }
              onClick={() =>
                void action.run(async () => {
                  setRepaired(false);
                  try {
                    if (setup)
                      await api.launch(instance.id, tracking === 'direct' ? undefined : tracking, setup.revision);
                    else if (tracking === 'direct') await api.launch(instance.id);
                    else await api.launch(instance.id, tracking);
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
                  : 'Play'}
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
        <LaunchRecovery key={instance.id} api={api} instance={instance} selectPanel={selectPanel} />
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
        <GameSections sections={sections} current={selectedPanel} select={(panel) => setNavigation({ panel })} />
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
        <p role="alert">Open this page in the REZICS Launcher desktop app.</p>
      )}
    </CSPProvider>
  );
}
