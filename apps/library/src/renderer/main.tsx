import { LocalClips } from './clips';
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
import type { BindingLocation, LibraryRef, LibraryResource, LibraryResourceKind } from '@rezics/library-contract';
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
  PanelLeft,
  Play,
  Puzzle,
  Server,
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
  Shortcuts,
  AddExisting,
  WorkspaceButton,
} from './library/shelf/application-library';
import { WorkspaceSwitcher, useWorkspaces } from './workspaces';
import { resourceKey, workspaceResources } from './workspace-model';
import { ResourceShortcuts, resourceSource } from './library/shelf/resource-shortcuts';
import { useLibraryHome } from './library-home';
import { useResourceVisit } from './resources';
import { itemFilters, ResourceMatches } from './library/sidebar/shelf-filters';
import { GamePicker } from './library/unified';
import { activeGameLabel, launchGame } from './library/shelf/game-launch';
import { DropdownMenuItem } from '@rezics/ui/shadcn/dropdown-menu';
import { ToolDetail, ToolDialogs, useCreativeTools } from '../plugins/creative-tools';
import { LibraryLanguage, LanguageMenu } from './library-language';
import { GameFileActions } from './game-verification';
import { GameStorage } from './game-storage';
import { useGameText } from './game-text';
import { ArchivedInstances } from './archived-instances';
import { ConfirmAction } from './confirm-action';
import { ImportGame } from './create-instance';
import { installationLabel } from './library/model/library-model';
import { GameIcon, installationMetadata, instanceMetadata } from './library/shelf/installed-games';
import { InstallationPicker } from './installation-picker';
import { GameAtlasPanel } from './game-atlas';
import { GameArt } from './library/shelf/library-covers';
import { CloudWorkspace } from './cloud-workspace';
import type { OfferRepair } from '../shared/agent-cloud';
import { forCloudAccount } from '../shared/cloud';
import { LibraryMode, useDeviceAccount, useDeviceAccountName, useOfflineMode } from './library-mode';
import { OverlayControls, OverlayPreferencePanel, useOverlayStatus } from './overlay-controls';
import { LinkFailure, SessionLinks } from './session-links';
import { InstallHandoff, OpenTaskHub } from './package-install-review';
import { OpenSourceGames, Packages } from './packages';
import { supportsPackReview } from '../shared/game-pack';
import { GamePackInstaller } from './game-pack';
import { ReleaseActivation } from './release-activation';
import { RezicsShelf } from './rezics-shelf';
import { AppearanceProvider, AppearanceSettings } from './appearance';
import { Saves, useAutomaticBackup } from './saves';
import { TaskHubPanel, useTaskHub } from './task-hub';
import { LifetimeChoice, LifetimeStatus, type TrackingMode } from './game-lifetime';
import { ProtectedPlay } from './protected-play';
import { StopGame } from './stop-game';
import { GameSections } from './game-sections';
import { GameDiagnosticsSettings } from './game-diagnostics';
import { RemotePlaySettings } from './remote-play/settings';
import { GameSupport } from './game-support';
import { WorkbenchExtensions } from './workbench-extensions';
import { WorkbenchGame, hasGameContributions } from './workbench-game';
import { useContributions } from './workbench-library';
import { composeGameSurfaces, DownloadsSurface, OnlineSurface } from './surface-host';
import { GameSidebar } from './library/sidebar/library-sidebar';
import { LibraryDialogs } from './library/collections/library-dialogs';
import { CommandPalette } from './command-palette';
import { CollectionPage } from './library/collections/collection-page';
import { LibraryPage, LibraryNotice } from './library/shelf/library-page';
import { useLibraryState, useShelfResults, type LibraryState } from './library/model/library-state';
import { ControllerHints, ControllerSettings, useController } from './controller';
import './styles.css';
import './library/library.css';
import './appearance.css';
import './library/shelf/application-library.css';

type GameNavigation = { recoveryId?: string; panel: string; focusId?: string; world?: string };

type Origin = 'resource' | 'picker';

type SurfacePage =
  | { type: 'online'; instanceId?: string; reviewAgent?: true }
  | { type: 'downloads' }
  | {
      type: 'game';
      instance: Instance;
      railGroup?: string;
      navigation?: GameNavigation;
      origin?: Origin;
      returnId?: string;
    };
type View =
  | SurfacePage
  | { type: 'library'; returnId?: string; restore?: string }
  | { type: 'tool'; id: string; origin?: 'resource'; returnId?: string }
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

function LibraryDesktop({ account }: { account: ReactNode }) {
  const t = useGameText();
  const api = window.library;
  const offline = useOfflineMode();
  const accountId = useDeviceAccount();
  const accountName = useDeviceAccountName();
  const { principal, identity, resources, version, selected, select, isCurrent } = useLibraryHome(
    api,
    offline,
    accountId,
  );
  const journal = useJournalDeparture();
  const { protect } = journal;
  const workspaces = useWorkspaces(
    (id) => {
      select(null);
      commitView({ type: 'library', restore: id });
    },
    protect,
    principal,
  );
  const { active, includes } = workspaces;
  const [view, commitView] = useState<View>({ type: 'library' });
  const home = view.type === 'library';
  const origin = view.type === 'game' || view.type === 'tool' ? view.origin : undefined;
  const [pickerVisit, setPickerVisit] = useState<string>();
  const visit = JSON.stringify([identity, active.id]);
  const showPicker = pickerVisit === visit && (home || origin === 'picker' || (origin === 'resource' && !!selected));
  if (pickerVisit && !showPicker) setPickerVisit(undefined);
  const setView = useCallback(
    (next: View, prepare?: () => void) => {
      const navigate = () => {
        const inspect = (next.type === 'game' || next.type === 'tool') && next.origin === 'resource';
        if (!inspect && !(next.type === 'library' && origin === 'resource')) select(null);
        prepare?.();
        commitView(next);
      };
      if (next.type === 'game' && view.type === 'game' && next.instance.id === view.instance.id) navigate();
      else protect(navigate);
    },
    [view, protect, origin, select],
  );
  const [railOpen, setRailOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  if (offline && (view.type === 'online' || view.type === 'open-source')) commitView({ type: 'library' });
  const handoff = useContext(InstallHandoff);
  // Commit the destination before the previous review's passive cleanup runs.
  useLayoutEffect(() => {
    if (handoff) handoff.current = view.type === 'downloads';
  }, [handoff, view.type]);
  const positions = useRef(new Map<string, number>());
  const lastView = useRef(view);
  const content = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected) setRailOpen(false);
  }, [selected]);
  const includesGame = useCallback((game: Instance) => includes(`game:${game.id}`), [includes]);
  const hasGames =
    active.rule === 'games' || active.rule === 'all' || active.included.some((key) => key.startsWith('game:'));
  const shelf = useLibraryState(
    api,
    (id) => {
      if (id !== active.id) workspaces.switchTo(id);
      else {
        select(null);
        commitView({ type: 'library' });
      }
    },
    active.id,
    includesGame,
    hasGames ? active.id : 'all',
    hasGames,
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
  const showTool = (tool: CreativeTool) => setView({ type: 'tool', id: tool.id });
  const hasTools = !!apps.scopedTools?.length;
  const memberships = useMemo(() => workspaceResources(active, principal), [active, principal]);
  const gamesOnly = active.rule === 'games' && !hasTools && !memberships.length;
  const workspaceTitle =
    active.id === 'all' && active.name === 'All'
      ? t('All items', '全部项目', '所有項目')
      : gamesOnly && active.name === 'Games' && !active.excluded.length
        ? t('All games', '全部游戏', '所有遊戲')
        : active.name;
  function entryActions(key: WorkspaceKey, name: string, detail?: string, kind?: LibraryResourceKind) {
    const pinned = active.pins.includes(key);
    return (
      <>
        <DropdownMenuItem onClick={() => workspaces.togglePin(key)}>
          {pinned ? <PinOff /> : <Pin />} {pinned ? 'Unpin from ' : 'Pin in '}
          <bdi>{active.name}</bdi>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => workspaces.membership(key, name, detail, kind)}>
          <PanelsTopLeft /> Workspaces
        </DropdownMenuItem>
      </>
    );
  }
  const gameActions = (game: Instance) =>
    entryActions(`game:${game.id}`, game.name, library.index.editionLabels.get(game.id));
  const toolActions = (tool: CreativeTool) => entryActions(`tool:${tool.id}`, tool.name, tool.path);
  const resourceActions = (ref: LibraryRef, item: LibraryResource) =>
    entryActions(resourceKey(ref, principal), item.name, resourceSource(ref), item.kind);
  const selectedTool = view.type === 'tool' ? tools.data?.find((tool) => tool.id === view.id) : undefined;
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
          commitView((current) =>
            current.type === 'game' && archivedInstanceIds.includes(current.instance.id)
              ? { type: 'library' }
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
  const activeName = session
    ? installationLabel(session.title, library.index.editionLabels.get(session.instanceId))
    : '';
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

  function openFromShelf(instance: Instance, railGroup?: string) {
    setView({ type: 'game', instance, ...(railGroup && { railGroup }) }, () => {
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
  const openPanel = (instance: Instance, panel: string, focusId?: string, recoveryId?: string) => {
    setView(
      { type: 'game', instance, navigation: { panel, ...(focusId && { focusId }), ...(recoveryId && { recoveryId }) } },
      () => {
        if (library.current && !library.current.members.has(instance.id)) shelf.browse();
      },
    );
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
  function includeResource(ref: LibraryRef) {
    if (!isCurrent()) return;
    const key = resourceKey(ref, principal);
    if (!includes(key)) workspaces.include([key]);
  }
  function inspect(location: BindingLocation, returnId?: string) {
    if (!isCurrent() || lastView.current !== view || !home || !('instanceId' in location)) return;
    const destination = returnId ? { returnId } : { origin: 'resource' as const };
    if (location.kind === 'tool') {
      tools.reload();
      setView({ type: 'tool', id: location.instanceId, ...destination });
      return;
    }
    const instance = library.index.byId.get(location.instanceId);
    if (!instance || library.error || (location.kind !== 'game' && instance.kind !== 'minecraft')) {
      reloadInstances();
      toast.add({ title: 'Installation unavailable. Refresh the library and try again.' });
      return;
    }
    setView({
      type: 'game',
      instance,
      ...destination,
      ...(location.kind === 'world' && {
        navigation: { panel: 'saves', focusId: 'saves-heading', world: location.world },
      }),
    });
  }
  function openLibrary() {
    setView({ type: 'library' });
  }
  function openArchive() {
    setView({ type: 'archive' });
  }
  const inCollection =
    hasGames && !!library.current && !origin && !selected && (home || view.type === 'game' || view.type === 'create');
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
  const saved = useResourceVisit({
    api: resources,
    accountId: principal,
    selected,
    onSelect: select,
    onInspect: inspect,
    renderActions: resourceActions,
    version,
    active: home && (!library.current || !!selected),
    workspace: active,
    query: library.filter.query ?? '',
    onSaved: includeResource,
  });
  const results = useShelfResults(library, saved, apps.visibleTools);
  const restoring = useRef<View | null>(null);
  const loadingShelf = saved.loading || library.pending || tools.pending;
  useLayoutEffect(() => {
    const resume = restoring.current === view;
    if (lastView.current === view && !resume) return;
    restoring.current = null;
    // The originating device or team row may arrive after the navigation. Do not take
    // focus back if the user has already chosen another control in the meantime.
    if (resume && document.activeElement !== document.body) return;
    const previousView = lastView.current;
    lastView.current = view;
    if (home && (selected || showPicker || (previousView.type === 'game' && previousView.origin === 'picker'))) {
      setRailOpen(false);
      return;
    }
    const position = view.type === 'library' && view.restore ? (positions.current.get(view.restore) ?? 0) : 0;
    if (document.querySelector('.workspace-dialog[role="dialog"]')) {
      setRailOpen(false);
      content.current?.scrollTo(0, position);
      return;
    }
    // A choice may own focus in a listbox portal outside the filter panel.
    if (document.activeElement?.id === 'library-search' || (home && document.getElementById('library-filters'))) {
      content.current?.scrollTo(0, 0);
      return;
    }
    setRailOpen(false);
    if (view.type === 'library' && view.returnId) {
      const previous = document.getElementById(view.returnId);
      if (previous) {
        previous.focus();
        previous.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (loadingShelf) {
        restoring.current = view;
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
  }, [view, home, selected, showPicker, loadingShelf]);
  const resourceShortcuts = memberships.length > 0 && (
    <ResourceShortcuts
      key={JSON.stringify([identity, active.id, version])}
      api={resources}
      state={workspaces}
      entries={memberships}
      selected={home ? selected : null}
      open={(ref, trigger) => {
        if (!isCurrent() || lastView.current !== view) return;
        setView({ type: 'library' }, () => saved.openShortcut(ref, trigger));
      }}
    />
  );

  const filters = home && !selected && !library.current ? itemFilters(library, saved) : undefined;
  const matching =
    apps.term && home && (results.saved.length || results.tools.length) ? (
      <>
        <ResourceMatches rows={results.saved} open={saved.open} />
        <Shortcuts
          label="Tools"
          entries={results.tools.slice(0, 30).map((tool) => apps.entries.get(`tool:${tool.id}`)!)}
          openTool={showTool}
          openGame={openFromShelf}
        />
      </>
    ) : null;
  const pinned = !apps.term && (
    <>
      {resourceShortcuts}
      <Shortcuts entries={apps.pins} openTool={showTool} openGame={openFromShelf} />
      <Shortcuts entries={apps.recent} recent openTool={showTool} openGame={openFromShelf} />
    </>
  );
  function resetWorkspace() {
    protect(() => {
      setPickerVisit(undefined);
      saved.reset();
      shelf.browse();
    });
  }
  function showSession() {
    flushSync(() => setRailOpen(true));
    document.getElementById('active-game')?.focus();
  }
  const controller = useController(api, resetWorkspace, () => setView({ type: 'settings' }));
  const desktop = (
    <div
      className="desktop"
      data-rail-open={railOpen}
      data-controller={controller.active || undefined}
      data-controller-large={controller.options.large || undefined}
    >
      <header className="launcher-top">
        <Button
          className="rail-toggle"
          variant="ghost"
          aria-label={t('Library sidebar', '游戏库侧栏', '遊戲庫側邊欄')}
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
            aria-current={
              (!inCollection && (home || view.type === 'game')) || view.type === 'archive' || view.type === 'tool'
                ? 'page'
                : undefined
            }
            onClick={resetWorkspace}
          >
            <LibraryBig aria-hidden="true" />
            {t('Library', '游戏库', '遊戲庫')}
          </Button>
          {hasGames && (
            <Button
              variant="ghost"
              aria-current={view.type === 'collections' || inCollection ? 'page' : undefined}
              onClick={openCollections}
            >
              <Layers3 aria-hidden="true" />
              {t('Collections', '收藏集', '收藏集')}
            </Button>
          )}
          {(hasGames || view.type === 'servers') && (
            <Button variant="ghost" aria-current={view.type === 'servers' ? 'page' : undefined} onClick={openServers}>
              <Server aria-hidden="true" />
              {t('Servers', '服务器', '伺服器')}
            </Button>
          )}
          {(active.showExtensions || extensions) && (
            <Button
              variant="ghost"
              aria-current={extensions ? 'page' : undefined}
              onClick={() => setView({ type: 'extensions' })}
            >
              <Puzzle aria-hidden="true" />
              {t('Extensions', '扩展', '擴充功能')}
            </Button>
          )}
        </nav>
        <div className="top-utilities">
          <Button
            variant="ghost"
            aria-label={t('Command palette', '命令面板', '命令面板')}
            title={t('Command palette (Ctrl+Shift+P)', '命令面板 (Ctrl+Shift+P)', '命令面板 (Ctrl+Shift+P)')}
            aria-keyshortcuts="Control+Shift+P Meta+Shift+P"
            onClick={() => setPaletteOpen(true)}
          >
            <Search aria-hidden="true" />
          </Button>
          {!offline && (
            <Button
              variant="ghost"
              aria-label={t('REZICS online', 'REZICS 在线', 'REZICS 線上')}
              title={t('REZICS online', 'REZICS 在线', 'REZICS 線上')}
              onClick={openOnline}
            >
              <ExternalLink />
              <span>{t('REZICS online', 'REZICS 在线', 'REZICS 線上')}</span>
            </Button>
          )}
          <Button
            variant="ghost"
            aria-label={t('Task Hub', '任务中心', '工作中心')}
            title={
              attention
                ? t('Task Hub · Tasks need attention', '任务中心 · 有任务需要处理', '工作中心 · 有工作需要處理')
                : t(
                    'Task Hub · Downloads, backups and sync',
                    '任务中心 · 下载、备份与同步',
                    '工作中心 · 下載、備份與同步',
                  )
            }
            aria-current={view.type === 'downloads' ? 'page' : undefined}
            onClick={openTasks}
          >
            <Download aria-hidden="true" />
            {runningTasks > 0 && <span>{runningTasks}</span>}
            {attention && <span aria-label={t('Tasks need attention', '有任务需要处理', '有工作需要處理')}>!</span>}
          </Button>
          <Button
            variant="ghost"
            aria-label={t('Settings', '设置', '設定')}
            title={t('Settings', '设置', '設定')}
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
        {home && session && !failedLink && !railOpen && (
          <div className="show-session-links">
            <Button variant="ghost" aria-controls="active-game" onClick={showSession}>
              Show active game
              <bdi className="max-w-full truncate">{activeName}</bdi>
            </Button>
          </div>
        )}
      </header>
      <aside className="rail" id="library-rail">
        {!hasGames ? (
          <ApplicationRail
            filters={filters}
            title={workspaceTitle}
            results={matching}
            resources={resourceShortcuts}
            library={library}
            apps={apps}
            home={home && !selected}
            reset={resetWorkspace}
            close={() => setRailOpen(false)}
            openTool={showTool}
            openGame={openGame}
            existing={hasTools || library.scope.all.length ? addExisting : undefined}
          />
        ) : (
          <GameSidebar
            key={active.id}
            title={workspaceTitle}
            filters={filters}
            mixed={!library.current && !gamesOnly}
            results={matching}
            workspaceId={active.id}
            pinned={pinned}
            renderActions={gameActions}
            index={library.scope}
            matched={results.games}
            filter={library.filter}
            change={library.change}
            active={game?.id}
            activeGroup={view.type === 'game' ? view.railGroup : undefined}
            playing={session?.instanceId}
            groupId={inCollection ? library.current?.id : undefined}
            home={resetWorkspace}
            isHome={home && !selected && !inCollection}
            save={() => library.setDialog({ type: 'new', filter: library.filter })}
            create={() => library.setDialog({ type: 'new' })}
            open={openFromShelf}
            openGroup={(id) => library.browse(id)}
            add={() => setView({ type: 'create', kind: 'local' })}
          />
        )}
        {session && (
          <section className="session" id="active-game" aria-label="Active game" tabIndex={-1}>
            <Badge variant="secondary">
              <Play aria-hidden="true" data-icon="inline-start" /> {activeGameLabel(session)}
            </Badge>
            <strong>
              <bdi>{activeName}</bdi>
            </strong>
            <LifetimeStatus key={`tracking-${session.sessionId}`} session={session} name={activeName} api={api} />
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
        data-library={home || view.type === 'collections'}
        ref={content}
        onScroll={(event) => {
          if (home && !selected) positions.current.set(active.id, event.currentTarget.scrollTop);
        }}
      >
        {(hasGames || !home) && !selected && <LibraryNotice library={library} />}
        {(home || view.type === 'tool') && (
          <ToolDialogs
            tools={tools}
            api={api}
            query={apps.term}
            onRelocated={resetWorkspace}
            onRemoved={(id) => {
              workspaces.forgetShortcut(id);
              if (view.type === 'tool') openLibrary();
            }}
            onSaved={(tool) => {
              workspaces.include([`tool:${tool.id}`]);
              saved.reset();
              shelf.browse();
              commitView({ type: 'library', returnId: 'tool-' + tool.id });
            }}
          />
        )}
        {home ? (
          saved.detail || (
            <LibraryPage
              title={workspaceTitle}
              hasGames={hasGames}
              tools={tools}
              results={results}
              workspaces={workspaces}
              library={library}
              resources={resources}
              saved={saved}
              quick={{
                session,
                preparations,
                active: !showPicker && (!!library.current || saved.showGames),
                onLaunched: (instance) => workspaces.opened(`game:${instance.id}`),
              }}
              api={api}
              returnId={view.returnId}
              gameActions={gameActions}
              toolActions={toolActions}
              resourceActions={resourceActions}
              openPanel={openPanel}
              open={openGame}
              openTool={showTool}
              inspect={inspect}
              archive={openArchive}
              collections={openCollections}
              support={() => support()}
              create={openCreate}
              addExisting={addExisting}
              findGame={() => setPickerVisit(visit)}
            />
          )
        ) : view.type === 'tool' ? (
          <>
            <Button
              className="shelf-back"
              variant="ghost"
              size="sm"
              onClick={() => setView({ type: 'library', returnId: view.returnId ?? 'tool-' + view.id })}
            >
              <ArrowLeft />
              Back to {origin ? 'Library' : active.name}
            </Button>
            <div className="section-heading">
              <h1>{selectedTool?.name ?? 'Tool'}</h1>
              {tools.data?.some((tool) => tool.id === view.id) && !includes(`tool:${view.id}`) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    workspaces.include([`tool:${view.id}`]);
                    library.browse();
                    setView({ type: 'library', returnId: 'tool-' + view.id });
                  }}
                >
                  <Plus /> Add to <bdi>{active.name}</bdi>
                </Button>
              )}
            </div>
            {selectedTool && (
              <ToolDetail
                api={api}
                tools={tools}
                tool={selectedTool}
                actions={toolActions(selectedTool)}
                onOpened={(id) => workspaces.opened(`tool:${id}`)}
              />
            )}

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
            <div className="section-heading">
              <h1 id="task-hub-heading" tabIndex={-1}>
                {t('Task Hub', '任务中心', '工作中心')}
              </h1>
              <LanguageMenu />
            </div>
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
            <h1>{t('Settings', '设置', '設定')}</h1>
            <div className="stack">
              <Button variant="outline" className="self-start" onClick={workspaces.manage}>
                <PanelsTopLeft /> Manage workspaces
              </Button>
              <LanguageMenu />

              <ControllerSettings controls={controller} api={api} />
              <AppearanceSettings />
              {accountId && (
                <GameDiagnosticsSettings key={JSON.stringify([accountId, offline])} api={api} accountId={accountId} />
              )}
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
                  {!offline && <RemotePlaySettings key={accountId} />}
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
                {t('Open-source games', '开源游戏', '開源遊戲')}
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
          <ArchivedInstances api={api} back={openLibrary} openInstance={created} />
        ) : view.type === 'create' ? (
          <div className="create-workspace">
            {Creator ? (
              <Creator
                api={api}
                instances={library.current?.games ?? []}
                openPanel={openPanel}
                cancel={openLibrary}
                done={created}
              />
            ) : (
              <ImportGame
                key={JSON.stringify([view.kind, view.destination])}
                api={api}
                library={library}
                destination={view.destination}
                cancel={openLibrary}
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
            origin={origin}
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
              origin ? openLibrary() : setView({ type: 'library', returnId: view.returnId ?? 'installed-' + game.id })
            }
            session={session}
            showSession={showSession}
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
        ) : null}
        {showPicker && (
          <GamePicker
            api={api}
            resources={resources}
            library={library}
            accountId={principal}
            active={home && !selected}
            openGame={(instance) => setView({ type: 'game', instance, origin: 'picker' })}
            saved={(ref) => {
              if (!isCurrent() || lastView.current !== view) return;
              includeResource(ref);
              saved.open(ref);
            }}
            close={() => {
              setPickerVisit(undefined);
              requestAnimationFrame(() => document.getElementById('library-add')?.focus());
            }}
          />
        )}
      </main>
      {game &&
        journal.prompt(
          installationLabel(game.name, library.index.editionLabels.get(game.id)),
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
      {saved.dialogs}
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
            keywords: 'resources project repository folder installed games applications tools',
            open: resetWorkspace,
          },
          { id: 'workspaces', title: 'Manage workspaces', open: workspaces.manage },
          {
            id: 'add-tool',
            title: 'Add a tool',
            keywords: 'desktop application software ComfyUI',
            open: () =>
              protect(() => {
                shelf.browse();
                tools.choose();
              }),
          },
          { id: 'collections', title: t('Collections', '收藏集', '收藏集'), open: openCollections },
          {
            id: 'servers',
            title: t('Servers', '服务器', '伺服器'),
            keywords: 'Minecraft multiplayer saved recent browser',
            open: openServers,
          },
          {
            id: 'create',
            title: t('Add a game', '添加游戏', '新增遊戲'),
            keywords: 'import local',
            open: () => openCreate('local'),
          },
          {
            id: 'support',
            title: t('Game support', '游戏支持', '遊戲支援'),
            keywords: 'minecraft java visual novels providers',
            open: () => support(game?.id),
          },
          {
            id: 'extensions',
            title: t('Extensions', '扩展', '擴充功能'),
            keywords: 'plugins',
            open: () => setView({ type: 'extensions' }),
          },
          {
            id: 'downloads',
            title: t('Task Hub · Downloads and backups', '任务中心 · 下载与备份', '工作中心 · 下載與備份'),
            open: openTasks,
          },
          { id: 'settings', title: t('Settings', '设置', '設定'), open: () => setView({ type: 'settings' }) },
          { id: 'archive', title: t('Archived instances', '归档实例', '封存的執行個體'), open: openArchive },
          ...(!offline
            ? [
                { id: 'online', title: t('REZICS online', 'REZICS 在线', 'REZICS 線上'), open: openOnline },
                {
                  id: 'open-source',
                  title: t('Open-source games', '开源游戏', '開源遊戲'),
                  open: () => setView({ type: 'open-source' }),
                },
              ]
            : []),
        ]}
      />
      <ControllerHints controls={controller} />
      <ReleaseActivation api={api} instances={instances} onInstalled={reloadInstances} openGame={openGame} />
    </div>
  );
  return <OpenTaskHub.Provider value={openTasks}>{desktop}</OpenTaskHub.Provider>;
}

type GameProps = {
  origin: Origin | undefined;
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
  showSession: () => void;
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
      api={window.library}
      instance={props.instance}
      instanceUnavailable={!!props.library.error}
      preparing={props.preparingMinecraft}
    >
      {(setup) => <GameWorkspace {...props} setup={setup} />}
    </Provider>
  );
}

function GameWorkspace({
  origin,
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
  showSession,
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
  const api = window.library;
  const offline = useOfflineMode();
  const action = useAction();
  const repair = useAction();
  const t = useGameText();
  const [chosenTracking, setTracking] = useState<TrackingMode>();
  const tracking = chosenTracking ?? instance.tracking ?? 'direct';
  useEffect(() => setTracking(undefined), [instance.id, instance.tracking]);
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
  const name = installationLabel(instance.name, edition);
  const checkingGame = localGame && (library.pending || !!library.error);
  const presentation = bundledInstancePresentation(instance);
  const LaunchRecovery = presentation?.LaunchRecovery;
  const canLaunch = presentation?.canLaunch(instance) ?? true;
  const choice =
    canLaunch && !setup?.checking && !session && !action.pending && !isActiveMinecraftPreparation(preparation)
      ? setup?.requiredChoice
      : undefined;
  const trackingPending = activeSession && !activeSession.pid;
  const showPlay =
    !choice && !trackingPending && (canLaunch || activeSession || isActiveMinecraftPreparation(preparation));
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
      label: t('Saves', '存档', '存檔'),
      content: (
        <Saves
          key={activeSession?.sessionId ?? 'closed'}
          edition={edition}
          initialWorld={initialNavigation?.world}
          initialRecoveryId={navigation?.recoveryId}
          onRecoveryOpened={(id) =>
            setNavigation((current) => (current?.recoveryId === id ? { panel: 'saves' } : current))
          }
          instance={instance}
          running={activeSession !== null}
          automatic={automaticBackup}
        />
      ),
    },
    { id: 'clips', label: t('Clips', '片段', '片段'), content: <LocalClips key={instance.id} instance={instance} /> },

    ...(supportsPackReview(instance)
      ? [
          {
            id: 'game-packs',
            label: t('Game packs', '游戏包', '遊戲包'),
            content: (
              <GamePackInstaller
                key={instance.id}
                api={api}
                instanceId={instance.id}
                busy={session !== null || action.pending || automaticBackup.status?.state === 'running'}
              />
            ),
          },
        ]
      : []),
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
          {origin
            ? origin === 'picker'
              ? 'Back to results'
              : t('Back to Library', '返回游戏库', '返回遊戲庫')
            : library.current && library.visible.some((item) => item.id === instance.id)
              ? library.current.title
              : workspaceTitle}
        </Button>
        <div className="actions">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('Favorite game', '收藏游戏', '收藏遊戲')}
            aria-pressed={library.index.favorites.has(instance.id)}
            disabled={library.locked}
            onClick={() => library.membership('favorites', instance, !library.index.favorites.has(instance.id))}
          >
            <Heart fill={library.index.favorites.has(instance.id) ? 'currentColor' : 'none'} />
          </Button>
          {workspaceAction}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('Game support', '游戏支持', '遊戲支援')}
            title={t('Game support', '游戏支持', '遊戲支援')}
            onClick={support}
          >
            <Puzzle />
          </Button>
          {openCloud && (
            <Button variant="outline" size="sm" onClick={openCloud}>
              Profile and sync
            </Button>
          )}
          {instance.kind === 'local' && (
            <GameStorage
              key={instance.id}
              instance={instance}
              api={api}
              disabled={archiveDisabled}
              done={(change) => {
                refresh();
                if (change === 'uninstall' || change === 'unlink') openArchive();
              }}
            />
          )}
          {journal.beforeArchive ? (
            <Button variant="outline" size="sm" disabled={archiveDisabled} onClick={journal.beforeArchive}>
              Archive instance
            </Button>
          ) : (
            instance.kind !== 'minecraft' && (
              <ConfirmAction
                label={t('Archive instance', '归档实例', '封存執行個體')}
                title={t('Archive ', '归档 ', '封存 ') + name + '?'}
                description={t(
                  'Hide from Installed and keep the game, saves and backups. Archive frees no space. Restore from Archived instances.',
                  '从已安装列表隐藏并保留游戏、存档和备份。归档不释放空间，可从归档列表恢复。',
                  '從已安裝清單隱藏並保留遊戲、存檔和備份。封存不釋放空間，可從封存清單復原。',
                )}
                disabled={archiveDisabled || instance.storageCleanup === true}
                confirm={async () => {
                  await api.setLocalGameArchived(instance.id, true);
                  refresh();
                  openArchive();
                }}
              />
            )
          )}
          <Button
            title={t('Collections and cover', '收藏集和封面', '收藏集和封面')}
            aria-label={t('Collections and cover', '收藏集和封面', '收藏集和封面')}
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
            <MetaLine className="muted" items={installationMetadata(instance, edition, t)} />
            {!offline && instance.subjectId && (
              <Button
                variant="link"
                size="sm"
                disabled={subjectAction.pending}
                onClick={() => void subjectAction.run(() => api.openGameInfo(instance.id))}
              >
                {t('View on REZICS', '在 REZICS 中查看', '在 REZICS 中檢視')} <ExternalLink aria-hidden="true" />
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
              {t('View release in catalogue', '在目录中查看版本', '在目錄中檢視版本')}
            </Button>
          )}
          {instance.openSource && (
            <GameFileActions
              key={JSON.stringify([
                instance.id,
                instance.openSource.packageId,
                instance.openSource.releaseId,
                instance.openSource.version,
              ])}
              api={api}
              name={name}
              instanceId={instance.id}
              installation={instance.openSource}
              disabled={archiveDisabled}
              repair={() => {
                setRepaired(false);
                void repair.run(async () => {
                  await api.repairOpenSourceGame(instance.id);
                  await resolveLaunchIssue('open-source-game');
                  setRepaired(true);
                  refresh();
                });
              }}
            />
          )}
          {canLaunch && !session && localGame && !instance.modProfile && (
            <ProtectedPlay
              key={instance.id}
              api={api}
              instanceId={instance.id}
              name={name}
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
          {showPlay && (
            <Button
              className="launch-game h-auto min-h-10 max-w-full py-2 wrap-anywhere whitespace-normal"
              size="lg"
              disabled={
                action.pending ||
                repair.pending ||
                session !== null ||
                backingUp ||
                setup?.checking ||
                setup?.blocked ||
                checkingGame ||
                (instance.kind === 'minecraft' && preparingMinecraft)
              }
              onClick={() =>
                void action.run(async () => {
                  setRepaired(false);
                  try {
                    await launchGame(api, instance, setup, chosenTracking);
                    if (chosenTracking) refresh();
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
              {activeSession ? activeGameLabel(activeSession) : (setup?.playLabel ?? t('Play', '开始游戏', '開始遊戲'))}
            </Button>
          )}
          {activeSession && !activeSession.lifetime && (
            <StopGame key={activeSession.sessionId} sessionId={activeSession.sessionId} name={name} />
          )}
          {session && (!activeSession || trackingPending) && (
            <Button
              variant={trackingPending ? 'default' : 'outline'}
              size={trackingPending ? 'lg' : 'default'}
              aria-controls="active-game"
              onClick={showSession}
            >
              Show active game
            </Button>
          )}
        </div>
      </header>
      {!session && chosenTracking && chosenTracking !== (instance.tracking ?? 'direct') && (
        <p role="status" className="muted">
          Play saves this tracking choice for this installation, including quick play and Steam shortcuts.
        </p>
      )}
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
          {t(
            'You can verify game files offline. Repair can contact REZICS if the local recovery copy is missing or damaged.',
            '验证游戏文件可离线进行。如果本地恢复副本缺失或损坏，修复时可能会连接 REZICS。',
            '驗證遊戲檔案可離線進行。如果本機復原副本遺失或損毀，修復時可能會連線至 REZICS。',
          )}
        </p>
      )}
      {action.pending && <Pending>Preparing game…</Pending>}
      {repair.pending && (
        <Pending>
          {t('Verifying and repairing game files…', '正在验证和修复游戏文件…', '正在驗證和修復遊戲檔案…')}
        </Pending>
      )}
      <Failure error={repair.error} />
      {repaired && (
        <p className="muted" role="status">
          {t(
            'Repair completed. Verify the game files again to check the result.',
            '修复完成，可重新验证游戏文件以检查结果。',
            '修復完成，可重新驗證遊戲檔案以檢查結果。',
          )}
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

export function LibraryApp({ development }: { development: boolean }) {
  const handoff = useRef(false);
  return (
    <LibraryLanguage>
      <CSPProvider disableStyleElements>
        {window.library ? (
          <LoadingFeedbackProvider label="Loading">
            <AppearanceProvider>
              <Toaster />
              <InstallHandoff.Provider value={handoff}>
                <LibraryMode api={window.library} device={window.library} development={development}>
                  {(account) => <LibraryDesktop account={account} />}
                </LibraryMode>
              </InstallHandoff.Provider>
            </AppearanceProvider>
          </LoadingFeedbackProvider>
        ) : (
          <p role="alert">Open this page in the REZICS Library desktop app.</p>
        )}
      </CSPProvider>
    </LibraryLanguage>
  );
}
