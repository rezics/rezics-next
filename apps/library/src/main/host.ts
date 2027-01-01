import type { LauncherOptions } from '@rezics/launcher-core';
import type { OverlayPreferences } from '@rezics/launcher-contract';
import { createLauncher, openOverlayPreferences } from '@rezics/launcher-core';
import { mkdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DesktopOverlayStatus } from '../shared/desktop';
import { runAutomation, type AutomationRequest } from './automation-commands';
import { createLibraryAutomation, type LibraryReview } from './automation-library';
import { createResourceLibrary, type ResourcePorts } from './resource-library';
import { visualNovels } from './plugins/visual-novel-automation';
import { listenForAutomation } from './automation-transport';
import { TaskHub } from './task-hub';
import { OverlayBridge } from './overlay-bridge';
import { SessionLinks } from './session-links';

export type LibraryHostOptions = LauncherOptions & {
  resources?: ResourcePorts;
  overlayExecutable?: string | undefined;
  onOverlayStatus?: (status: DesktopOverlayStatus) => void;
  onOverlayPreferences?: (value: OverlayPreferences) => void;
  automation?: {
    libraryReview?: LibraryReview;
    onInstalledChanged?: (archivedInstanceIds?: readonly string[]) => void;
    onSaveHistoryChanged?: (instanceId: string) => void;
    onModFolderChanged?: (instanceId: string) => void;
    onExtensionsChanged?: () => void;
    onFootprintRecordingChanged?: () => void;
    onTerminalQuit?: () => void;
  };
};

export type LibraryHost = Awaited<ReturnType<typeof createLibraryHost>>;

export class LibraryProfileBusyError extends Error {
  constructor(cause: unknown) {
    super('Another Library host has this profile open. Close that host and retry.', { cause });
  }
}

const commandsWhileQuitting = new Set<AutomationRequest['command']>([
  'quit-host',
  'game-status',
  'stop-game',
  'confirm-game-closed',
  'launch-report',
  'launch-log',
  'list-installed',
  'list-backups',
  'backup-history',
  'read-automatic-backups',
  'minecraft-preparations',
  'minecraft-preparation',
  'cancel-minecraft-preparation',
]);

export async function createLibraryHost({
  overlayExecutable,
  onOverlayStatus,
  onOverlayPreferences,
  automation,
  resources: ports,
  ...options
}: LibraryHostOptions) {
  await mkdir(options.dataDir, { recursive: true });
  const dataDir = await realpath(options.dataDir);
  const ownership = new DatabaseSync(join(dataDir, 'host.sqlite'));
  let closeResources: (() => void) | undefined;
  try {
    // SQLite releases the write lock if the process exits unexpectedly.
    ownership.exec('PRAGMA busy_timeout = 0; BEGIN IMMEDIATE');
    const preferences = await openOverlayPreferences(dataDir);
    const core = createLauncher({
      ...options,
      dataDir,
      ...(process.platform === 'win32' && process.arch === 'x64' && overlayExecutable
        ? { gameObserver: overlayExecutable }
        : {}),
    });
    const resources = createResourceLibrary(dataDir, core, ports);
    closeResources = () => resources.close();
    const library = createLibraryAutomation(resources, automation?.libraryReview);
    function notifyOverlay() {
      try {
        onOverlayStatus?.(links.desktopStatus(overlay.status()));
      } catch {
        // Closing the desktop window cannot interrupt a handoff or a session change.
      }
    }
    const links = new SessionLinks((...args) => core.openDestination(...args), notifyOverlay);
    const overlay = new OverlayBridge(
      overlayExecutable,
      (...args) => links.open(...args),
      notifyOverlay,
      preferences,
      onOverlayPreferences,
    );
    const tasks = new TaskHub(dataDir);
    const disconnect = core.subscribe((session) => {
      tasks.setPlaying(!!session);
      links.setSession(session);
      overlay.setSession(session);
    });
    let imports = Promise.resolve();
    const preparationStarts = new Set<Promise<unknown>>();
    let quitPending = false;

    const stopAutomation =
      automation &&
      (await listenForAutomation(dataDir, automate).catch(async (error: unknown) => {
        await tasks.close();
        throw error;
      }));
    let closing: Promise<void> | undefined;
    return {
      core,
      resources,
      tasks,
      links,
      overlay,
      automate,
      importVisualNovels,
      requestTerminalQuit,
      waitForTerminalWork,
      close: () => (closing ??= close()),
    };

    async function automate(request: AutomationRequest, signal?: AbortSignal) {
      signal?.throwIfAborted();
      if (quitPending && !commandsWhileQuitting.has(request.command)) {
        throw new Error(
          'The terminal host is waiting to quit. You can inspect or stop the current game or preparation.',
        );
      }
      if (request.command === 'confirm-game-closed') {
        const session = await core.currentSession();
        if (!automation?.onTerminalQuit || session?.protection || session?.lifetime === 'interrupted')
          throw new Error('Confirm this session in the desktop Active game panel.');
      }
      let work = runAutomation(
        { core, overlay, library, tasks, importVisualNovels, requestTerminalQuit, quitPending },
        request,
        signal,
      );
      if (request.command === 'prepare-minecraft' || request.command === 'start-minecraft-version-change') {
        const start = work;
        preparationStarts.add(start);
        work = start.finally(() => preparationStarts.delete(start));
      }
      const result = await work;
      if (result.installedChanged) automation?.onInstalledChanged?.(result.archivedInstanceIds);
      if (result.saveHistoryChanged) automation?.onSaveHistoryChanged?.(result.saveHistoryChanged);
      if (result.modFolderChanged) automation?.onModFolderChanged?.(result.modFolderChanged);
      if (result.extensionsChanged) automation?.onExtensionsChanged?.();
      if (result.footprintRecordingChanged) automation?.onFootprintRecordingChanged?.();
      return result;
    }

    function requestTerminalQuit() {
      const request = automation?.onTerminalQuit;
      if (!request) throw new Error('Use quit-host with a terminal host started by serve.');
      if (quitPending) return;
      quitPending = true;
      request();
    }

    async function waitForTerminalWork() {
      // A preparation accepted before quit can still be acquiring its instance lock.
      await Promise.allSettled(preparationStarts);
      await Promise.all([core.waitForGameWork(), core.waitForPreparationWork()]);
    }

    function importVisualNovels(batch: unknown[], base: string, fromScan?: true) {
      const result = imports.then(async () => {
        const rows = await visualNovels(core, batch, base, { apply: true, ...(fromScan && { fromScan }) });
        if (rows.some(({ status }) => status === 'imported')) automation?.onInstalledChanged?.();
        return rows;
      });
      imports = result.then(
        () => {},
        () => {},
      );
      return result;
    }

    async function close() {
      try {
        await stopAutomation?.();
        await imports;
        if (core.gameWorkState() !== 'idle') await core.waitForGameWork();
        disconnect();
        await overlay.waitForPreferences();
        await Promise.all([overlay.stop(), core.cancelMinecraftSignIn(), core.waitForPreparationWork()]);
      } finally {
        try {
          await tasks.close();
        } finally {
          try {
            resources.close();
          } finally {
            ownership.close();
          }
        }
      }
    }
  } catch (error) {
    try {
      closeResources?.();
    } finally {
      ownership.close();
    }
    if (
      error &&
      typeof error === 'object' &&
      (('errcode' in error && error.errcode === 5) || ('code' in error && error.code === 'SQLITE_BUSY'))
    ) {
      throw new LibraryProfileBusyError(error);
    }
    throw error;
  }
}
