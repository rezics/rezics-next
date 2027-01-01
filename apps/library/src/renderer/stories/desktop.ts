import { defaultTransfers } from '../../shared/task-hub';
import {
  hasGameDestination,
  videoGameType,
  type MinecraftAccounts,
  type VisualNovelCatalogEntry,
  type VisualNovelSubjectMatch,
} from '@rezics/launcher-contract';
import { serverFixture } from './servers';
import { steamShortcuts } from './steam';
import { modProfiles } from './thunderstore';
import { firstGame } from './first-game';
import { presetFixture } from '../../plugins/visual-novel/presets.fixture';
import type { MinecraftDownloadSource, OverlayPreferences, Session } from '@rezics/launcher-contract';
import type { DesktopApi, DesktopOverlayStatus } from '../../shared/desktop';
import { editLibrary, journalsFor, libraryFor, type Profile } from './library';
import { readProfile } from '../workspace-model';
import { resourceFixture } from './resources';

function signal<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe(listener: (value: T) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish(value: T) {
      for (const notify of listeners) notify(value);
    },
  };
}

export function minecraftPlayers(
  withDefault: boolean,
): Pick<DesktopApi, 'minecraftAccounts' | 'selectMinecraftAccount'> {
  const offline = 'offline:0132456789ab4abca123456789012345';
  const validUntil = Date.now() + 3600000;
  const accounts: MinecraftAccounts = {
    activeId: withDefault ? offline : null,
    persistent: true,
    profiles: [
      { kind: 'microsoft', id: 'owner', name: 'River', state: 'ready', validUntil },
      { kind: 'offline', id: offline, ownerId: 'owner', name: 'Ridge', state: 'ready', validUntil },
    ],
  };
  return {
    minecraftAccounts: async () => structuredClone(accounts),
    selectMinecraftAccount: async (id) => {
      accounts.activeId = id;
    },
  };
}

const harbor = { id: '018943aa-abcd-4abc-9abc-0123456789ab', title: 'Harbor Pilot' };
const namesakes = Array.from({ length: 9 }, (_, i) => ({
  id: '018943aa-abc' + (i + 1) + '-4abc-9abc-0123456789ab',
  title: 'Night Train',
  description:
    2010 +
    i +
    ' · ' +
    ['East Bay', 'Canal', 'Harbour', 'Riverside', 'Port', 'Valley', 'Orchard', 'Market', 'North Pier'][i],
}));

function titlePage(term: string, cursor?: string, others: { id: string; title: string }[] = []) {
  const all = [...namesakes, ...others].filter(
    ({ title, id }) => title.toLowerCase().includes(term.toLowerCase()) || term.endsWith(id),
  );
  const offset = cursor ? 8 : 0;
  return { matches: all.slice(offset, offset + 8), next: !cursor && all.length > 8 ? 'later' : null };
}

function desktop(profile: Profile, overrides?: Partial<DesktopApi>) {
  let library = structuredClone(libraryFor(profile));
  const installed = signal<readonly string[] | undefined>();
  const imports =
    profile === 'empty' || profile === 'welcome'
      ? firstGame(
          () => library,
          () => installed.publish(undefined),
        )
      : undefined;
  const sessions = signal<Session | null>();
  const sourceChanged = signal<void>();
  let source: MinecraftDownloadSource = 'official';
  const overlays = signal<DesktopOverlayStatus>();
  const preferences = signal<OverlayPreferences>();
  let overlay: OverlayPreferences = { enabled: true, shortcut: 'ctrl-shift-space' };
  let shortcutBusy = profile === 'playing';

  function instance(id: string) {
    const game = library.instances.find((entry) => entry.id === id);
    if (!game) throw new Error('This game is no longer installed.');
    return game;
  }

  function playing(id: string): Session {
    return {
      sessionId: 'session-' + id,
      instanceId: id,
      title: instance(id).name,
      startedAt: Date.UTC(2026, 4, 13, 13),
      pid: 8462,
      destinations: [],
    };
  }

  let session = profile === 'playing' || profile === 'game-links' ? playing('game-harbor') : null;
  let failedLink: DesktopOverlayStatus['failedLink'];
  if (session && profile === 'game-links') {
    session.destinations = [
      { id: 'info', label: 'Game info' },
      { id: 'guide', label: 'Find guides' },
      { id: 'community', label: 'Community' },
      { id: 'atlas', label: 'Open Atlas · r8', selection: 1 },
    ];
    failedLink = { sessionId: session.sessionId, destination: 'atlas' };
  }
  function overlayStatus(): DesktopOverlayStatus {
    if (!session) return { state: 'inactive' };
    const active = { sessionId: session.sessionId, shortcut: overlay.shortcut, ...(failedLink && { failedLink }) };
    if (!overlay.enabled) return { ...active, state: 'disabled' };
    return shortcutBusy ? { ...active, state: 'failed', reason: 'hotkey' } : { ...active, state: 'ready' };
  }

  function changePreferences(patch: Partial<OverlayPreferences>) {
    const next = { ...overlay, ...patch };
    if (next.shortcut !== overlay.shortcut) shortcutBusy = false;
    overlay = next;
    preferences.publish(overlay);
    overlays.publish(overlayStatus());
    return overlay;
  }

  const catalog = new Map<string, VisualNovelCatalogEntry>();
  const api: Partial<DesktopApi> = {
    ...resourceFixture(),
    readVisualNovelCatalog: async (id) => catalog.get(id) ?? { revision: 'initial', details: null },
    saveVisualNovelCatalog: async (id, details, revision) => {
      if ((catalog.get(id)?.revision ?? 'initial') !== revision)
        throw new Error('Open the catalog again to review the latest details.');
      const next = { revision: crypto.randomUUID(), details };
      catalog.set(id, next);
      return next;
    },
    searchVisualNovelSubjects: async (term, _request, cursor) => {
      // Harbor Pilot can be linked by ID even though it is absent from visual novel title search.
      const page = titlePage(term, cursor, term.endsWith(harbor.id) ? [harbor] : []);
      return {
        ...page,
        matches: page.matches.map((item): VisualNovelSubjectMatch => ({ ...item, type: videoGameType })),
      };
    },
    cancelVisualNovelSubjectSearch: async () => {},
    searchVisualNovelCatalog: async (query) => ({
      matches: [
        {
          title: 'Night Train',
          originalTitle: '夜行列車',
          developer: 'North Pier',
          released: '2016',
          vndbId: 'v17',
          developerIds: 'p1',
        },
        {
          title: 'Night Train',
          originalTitle: '',
          developer: 'Orchard',
          released: '2021',
          vndbId: 'v42',
          developerIds: 'p2',
        },
      ].filter((row) => row.vndbId === query || row.title.toLowerCase().includes(query.toLowerCase())),
      more: false,
    }),
    cancelVisualNovelCatalogSearch: async () => {},
    ...journalsFor(() => library, false),
    ...presetFixture(),
    ...serverFixture((id) => api.launch!(id), profile === 'returning'),
    ...steamShortcuts(instance, profile === 'steam-changed'),
    ...imports?.api,
    onInstalledChanged: installed.subscribe,
    listCreativeTools: async () => [],
    // A host read returns a fresh snapshot, even if only a journal changed.
    readGameLibrary: async () => structuredClone(library),
    searchInstallGames: async (term, cursor) =>
      titlePage(term, cursor, [harbor, { id: '018943aa-abcd-4abc-9abc-0123456789ac', title: 'Harbor Pilot II' }]),
    searchInstallPlatforms: async (term, cursor) =>
      titlePage(term, cursor, [{ id: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'Harbour' }]),
    readRezicsDevice: async () => ({ connected: false }),
    async editGameLibrary(change) {
      library = editLibrary(library, change);
      return structuredClone(library);
    },
    listInstances: async () => library.instances,
    listArchivedInstances: async () => [],
    async readLocalGameSettings(id) {
      const input = imports?.paths.get(id);
      const { name, subjectId, installSource } = instance(id);
      return {
        name,
        ...(subjectId && { subjectId }),
        ...(installSource && { installSource }),
        revision: '1',
        executable: input?.executable ?? 'D:/Games/' + id + '/play.exe',
        workingDirectory:
          input?.workingDirectory ?? input?.executable.slice(0, input.executable.lastIndexOf('/')) ?? 'D:/Games/' + id,
        defaultWorkingDirectory: !input?.workingDirectory,
        saveDirectory:
          input?.saveDirectory ??
          (input ? input.executable.slice(0, input.executable.lastIndexOf('/')) : 'D:/Games/' + id) + '/saves',
        defaultSaveDirectory: !input?.saveDirectory,
        launchArguments: [],
        issues: {},
      };
    },
    async readVisualNovelSettings(id) {
      const input = imports?.paths.get(id);
      const { name, subjectId, installSource } = instance(id);
      return {
        name,
        ...(subjectId && { subjectId }),
        ...(installSource && { installSource }),
        revision: '1',
        executable: input?.executable ?? 'D:/Novels/' + id + '/story.exe',
        ...(input?.saveDirectory && { saveDirectory: input.saveDirectory }),
        ...(id === 'game-night-train' && { saveDirectory: 'D:/Novels/' + id + '/game/saves' }),
        metadata: input
          ? { engine: 'unknown' }
          : { title: name, engine: 'renpy', version: '1.2', gameSaveDirectory: 'game/saves' },
      };
    },
    ...modProfiles(
      instance,
      () => installed.publish(undefined),
      profile === 'mod-profiles' ? 'ready' : profile === 'mod-recovery' ? 'recovery' : 'empty',
    ),
    readTasks: async () => ({
      revision: 0,
      transfers: defaultTransfers,
      gameDownloadsRevision: 0,
      persistent: true,
      tasks: [],
    }),
    listOpenSourceDownloads: async () => ({ items: [], nextCursor: null }),
    readMinecraftPreparationActivity: async () => [],
    readMinecraftPreparation: async () => null,
    readMinecraftDownloadSource: async () => source,
    setMinecraftDownloadSource: async (value) => {
      source = value;
      sourceChanged.publish();
      return value;
    },
    onMinecraftDownloadSourceChanged: sourceChanged.subscribe,
    readMinecraftLaunchProfiles: async () => ({ state: 'ready' }),
    ...(profile === 'returning'
      ? minecraftPlayers(true)
      : { minecraftAccounts: async () => ({ activeId: null, profiles: [], persistent: false }) }),
    readMinecraftSignIn: async () => ({ state: 'idle' }),
    listMinecraftWorlds: async () => [],
    readSnapshotHistory: async () => ({ snapshots: [], issues: [] }),
    automaticBackupStatus: async () => ({ state: 'idle' }),
    footprintStatus: async () => ({ enabled: false, error: null }),
    readLastLaunchFailure: async () => null,
    readLaunchReport: async () => null,
    workbenchContext: async () => ({ libraries: [], games: [], commands: [], views: [], loaders: [] }),
    onExtensionActivityChanged: () => () => {},
    listExtensionActivity: async () => [],
    copyExtensionDiagnostic: async () => {},
    clearExtensionActivity: async () => {},
    listWorkbenchExtensions: async () => ({ extensions: [], favorites: [], issues: [], safeMode: false }),
    listOverlayExtensions: async () => [],
    listPackages: async () => ({ items: [], nextCursor: null }),
    async openDestination(sessionId, destination, selection) {
      if (session?.sessionId !== sessionId || !hasGameDestination(session, destination, selection)) {
        throw new Error('Could not open this game link.');
      }
      if (destination === 'atlas') {
        session = { ...session, destinations: session.destinations.filter(({ id }) => id !== destination) };
        sessions.publish(session);
        failedLink = { sessionId, destination };
      } else {
        failedLink = undefined;
      }
      overlays.publish(overlayStatus());
      if (failedLink) throw new Error('Could not open this game link.');
    },
    currentSession: async () => session,
    onSession: sessions.subscribe,
    async reviewProtectedGame(id) {
      return { ticket: id, platform: 'win32', executable: 'play.exe', directory: id };
    },
    async discardProtectedGame() {},
    async launchProtectedGame(id, network) {
      session = {
        ...playing(id),
        lifetime: 'confirm',
        pid: 0,
        protection: { platform: 'win32', executable: 'play.exe', network },
      };
      sessions.publish(session);
      return true;
    },
    async launch(id, mode, revision) {
      const game = instance(id);
      if (game.kind === 'local' && !game.openSource && revision !== (game.modProfile?.revision ?? null))
        throw new Error('The game, selection or profile changed. Review the setup again in Mod profiles.');
      if (mode === 'direct') delete game.tracking;
      else if (mode) game.tracking = mode;
      session = { ...playing(id), ...(game.tracking && { lifetime: 'confirm' as const, pid: 0 }) };
      sessions.publish(session);
      return session;
    },
    async confirmGameClosed(id) {
      if (session?.sessionId !== id || session.lifetime !== 'confirm') throw new Error('This session has ended.');
      session = null;
      sessions.publish(null);
    },
    async stopGame(id) {
      if (session?.sessionId !== id) throw new Error('This session has ended.');
      session = null;
      sessions.publish(null);
    },
    onOverlayPreferences: preferences.subscribe,
    overlayPreferences: async () => overlay,
    updateOverlayPreferences: async (patch) => changePreferences(patch),
    overlayStatus: async () => overlayStatus(),
    onOverlayStatus: overlays.subscribe,
    async restartOverlay() {
      shortcutBusy = false;
      overlays.publish(overlayStatus());
    },
    async setOverlayShortcut(_, shortcut) {
      changePreferences({ shortcut });
    },
  };

  Object.assign(api, overrides);

  // Keep unsupported calls stable for useRemote dependencies. Never forward a call to a preload bridge.
  const unavailable = async () => {
    throw new Error('This action requires the desktop host.');
  };
  const subscribe = () => () => {};
  return new Proxy(api, {
    get(target, key) {
      if (Reflect.has(target, key)) return Reflect.get(target, key);
      if (typeof key !== 'string' || key === 'then') return undefined;
      return key.startsWith('on') ? subscribe : unavailable;
    },
  });
}

export function withDesktop(
  profile: Profile,
  setup?: () => Partial<DesktopApi>,
  workspace: 'games' | 'all' | 'work' = profile === 'welcome' ? 'all' : 'games',
) {
  return () => {
    const values = new Map<string, string>();
    values.set('rezics.library.workspaces', JSON.stringify({ ...readProfile(null), current: workspace }));
    if (profile !== 'welcome') values.set('rezics.library.mode', profile === 'game-links' ? 'web' : 'offline');
    const storage: Storage = {
      get length() {
        return values.size;
      },
      key: (index) => [...values.keys()][index] ?? null,
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
      clear: () => values.clear(),
    };
    // Scope preferences and generated artwork to this canvas, including when served alongside Web.
    const overrides = { library: desktop(profile, setup?.()), localStorage: storage, indexedDB: undefined };
    const original = Object.keys(overrides).map((key) => [key, Object.getOwnPropertyDescriptor(window, key)] as const);
    for (const [key, value] of Object.entries(overrides)) {
      Object.defineProperty(window, key, { configurable: true, value });
    }
    return () => {
      for (const [key, descriptor] of original) {
        if (descriptor) Object.defineProperty(window, key, descriptor);
        else Reflect.deleteProperty(window, key);
      }
    };
  };
}
