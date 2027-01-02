import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  protocol,
  safeStorage,
  session,
  shell,
  Tray,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type MessageBoxOptions,
} from 'electron';
import { gameText } from '../shared/game-text';
import { installWindowPicker } from './window-picker';
import type { RpcResult } from '../shared/desktop';
import {
  automaticBackupChannel,
  extensionActivityChannel,
  extensionsChangedChannel,
  footprintRecordingChangedChannel,
  installedChangedChannel,
  launchReportChangedChannel,
  minecraftDownloadSourceChannel,
  minecraftPreparationChannel,
  minecraftSignInChannel,
  modFolderChangedChannel,
  overlayPreferencesChannel,
  overlayStatusChannel,
  windowPickerLocaleChannel,
  releaseActivationChannel,
  rpcChannel,
  saveHistoryChangedChannel,
  sessionChannel,
  tasksChannel,
} from '../shared/desktop';
import { libraryAppId } from '../shared/identity';
import { readPackagedMinecraftClientId } from '../shared/minecraft-client';
import { createLibraryHost } from './host';
import { desktopLibraryReview } from './automation-library-review';
import {
  createReleaseActivationInbox,
  releaseActivationArgument,
  secondInstanceReleaseActivation,
} from './release-activation';
import { createDesktopRpc } from './rpc';
import { liveRenderer } from './live-renderer';
import { desktopSecretStorage } from './secret-storage';

declare const __REZICS_LIBRARY_DEBUG__: boolean;
const development = __REZICS_LIBRARY_DEBUG__ && !app.isPackaged;
const source =
  development && process.env.REZICS_LIBRARY_VITE ? liveRenderer(process.env.REZICS_LIBRARY_VITE) : undefined;
delete process.env.REZICS_LIBRARY_VITE;
const hiddenCheck = process.env.REZICS_LIBRARY_TEST_HEADLESS === '1';
if (hiddenCheck && (!development || !app.commandLine.getSwitchValue('user-data-dir'))) {
  throw new Error('Desktop checks require a debug build and a disposable profile.');
}

const scheme = 'rezics-library';
const rendererUrl = `${scheme}://app/`;
const rendererRoot = resolve(import.meta.dirname, 'renderer');
const iconPath = resolve(import.meta.dirname, process.platform === 'win32' ? 'library.ico' : 'library.png');
const trayIconPath = process.platform === 'darwin' ? resolve(import.meta.dirname, 'libraryTemplate.png') : iconPath;
const githubCommitPath = /^\/[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}\/commit\/[a-f0-9]{40}$/u;
const runFile = promisify(execFile);
protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: !!source } },
]);
app.enableSandbox();
if (process.platform === 'win32') app.setAppUserModelId(libraryAppId);

const releaseActivations = createReleaseActivationInbox();
const releaseActivation = releaseActivationArgument(process.argv);
let showLibrary: (() => void) | undefined;
if (app.requestSingleInstanceLock(releaseActivation && { releaseActivation: releaseActivation.link })) {
  if (releaseActivation) releaseActivations.offer(releaseActivation.activation);
  app.on('second-instance', (_event, _commandLine, _workingDirectory, data: unknown) => {
    const activation = secondInstanceReleaseActivation(data);
    if (activation) releaseActivations.offer(activation);
    showLibrary?.();
  });
  void app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      console.error('Could not start REZICS Library.', error);
      app.exit(1);
    });
} else {
  app.quit();
}

async function linuxRenameDirectory(source: string, destination: string) {
  const workspaceBun = resolve(app.getAppPath(), '../../node_modules/.bin/bun');
  const bun = await access(workspaceBun, constants.X_OK).then(
    () => workspaceBun,
    () => 'bun',
  );
  // Electron can read the bundled helper through ASAR. Bun needs its contents over stdin.
  const helper = await readFile(resolve(import.meta.dirname, 'rename-directory.mjs'));
  const invocation = runFile(bun, ['-', source, destination], { maxBuffer: 4096 });
  invocation.child.stdin?.on('error', () => {});
  invocation.child.stdin?.end(helper);
  const { stdout } = await invocation;
  const status = stdout.trim();
  if (!/^\d{1,4}$/u.test(status)) throw new Error('The Linux directory publication helper returned an invalid result.');
  return Number(status);
}

async function start() {
  const webUrl = process.env.REZICS_WEB_URL ?? 'https://rezics.com';
  const catalogUrl = process.env.REZICS_CATALOG_URL ?? 'https://api.rezics.com';
  const minecraftClientId = app.isPackaged
    ? await readPackagedMinecraftClientId(process.resourcesPath)
    : process.env.REZICS_MINECRAFT_CLIENT_ID;
  const webOrigin = new URL(webUrl).origin;
  const dataDir = app.getPath('userData');
  let libraryWindow: BrowserWindow | null = null;
  function refuseTestNetwork(): never {
    process.env.REZICS_LIBRARY_TEST_ONLINE_ATTEMPT = '1';
    throw new Error('The isolated desktop fixture has no network access.');
  }
  const secretStorage = desktopSecretStorage(safeStorage);
  const host = await createLibraryHost({
    dataDir,
    ...(hiddenCheck && { fetch: (async () => refuseTestNetwork()) as unknown as typeof fetch }),
    catalogUrl,
    webUrl,
    launcherVersion: app.getVersion(),
    locale: app.getLocale(),
    ...(process.platform === 'linux' && { linuxRenameDirectory }),
    ...(minecraftClientId && { minecraftClientId }),
    secretStorage,
    overlayExecutable: overlayPath(),
    automation: {
      libraryReview: desktopLibraryReview(() => (hiddenCheck ? null : libraryWindow)),
      onInstalledChanged(archivedInstanceIds) {
        if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
          libraryWindow.webContents.send(installedChangedChannel, archivedInstanceIds);
        }
      },
      onSaveHistoryChanged(instanceId) {
        if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
          libraryWindow.webContents.send(saveHistoryChangedChannel, instanceId);
        }
      },
      onModFolderChanged(instanceId) {
        if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
          libraryWindow.webContents.send(modFolderChangedChannel, instanceId);
        }
      },
      onExtensionsChanged() {
        if (libraryWindow && !libraryWindow.webContents.isDestroyed())
          libraryWindow.webContents.send(extensionsChangedChannel);
      },
      onFootprintRecordingChanged() {
        if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
          libraryWindow.webContents.send(footprintRecordingChangedChannel);
        }
      },
    },
    onOverlayStatus(status) {
      if (libraryWindow && !libraryWindow.webContents.isDestroyed())
        libraryWindow.webContents.send(overlayStatusChannel, status);
    },
    onOverlayPreferences(value) {
      if (libraryWindow && !libraryWindow.webContents.isDestroyed())
        libraryWindow.webContents.send(overlayPreferencesChannel, value);
    },
    async openExternal(link: string) {
      if (hiddenCheck) refuseTestNetwork();
      const url = new URL(link);
      const rezicsPage = url.origin === webOrigin && ['https:', 'http:'].includes(url.protocol);
      const sourceCommit =
        url.origin === 'https://github.com' &&
        link === url.origin + url.pathname &&
        githubCommitPath.test(url.pathname);
      if (url.username || url.password || (!rezicsPage && !sourceCommit)) {
        throw new Error('The destination is outside the configured REZICS website and release source links.');
      }
      await shell.openExternal(url.href);
    },
  });
  const { core } = host;
  let closing = false;
  let quitting = false;
  let quitRequest: { confirmed: boolean } | undefined;
  let pickerText = gameText(app.getLocale());
  const { handlers: handle, abandonRendererRequests } = createDesktopRpc(
    host,
    () => libraryWindow,
    {
      catalogUrl,
      dataDir,
      secretStorage,
      issuer: process.env.REZICS_AUTH_URL,
      locale: app.getLocale(),
      ...(hiddenCheck && { fetcher: (async () => refuseTestNetwork()) as unknown as typeof fetch }),
      openExternal: async (url) => {
        if (hiddenCheck) refuseTestNetwork();
        await shell.openExternal(url);
      },
    },
    (...labels) => pickerText(...labels),
  );
  const stopSession = core.subscribe((value) => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed())
      libraryWindow.webContents.send(sessionChannel, value);
  });
  const stopSignIn = core.subscribeMinecraftSignIn(() => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed())
      libraryWindow.webContents.send(minecraftSignInChannel);
  });
  const stopDownloads = core.subscribeMinecraftDownloadSource(() => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed())
      libraryWindow.webContents.send(minecraftDownloadSourceChannel);
  });
  const stopPreparation = core.subscribeMinecraftPreparation((value) => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
      libraryWindow.webContents.send(minecraftPreparationChannel, value);
    }
  });
  const stopActivity = core.workbench.onActivityChanged(() => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed())
      libraryWindow.webContents.send(extensionActivityChannel);
  });
  const stopTasks = host.tasks.subscribe((snapshot, finished) => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
      libraryWindow.webContents.send(tasksChannel, snapshot, finished);
      if (finished?.state === 'completed' && finished.kind === 'package') {
        libraryWindow.webContents.send(extensionsChangedChannel);
      }
      if (finished?.state === 'completed' && finished.instanceId) {
        if (finished.kind === 'backup' || finished.kind === 'restore' || finished.kind === 'download') {
          libraryWindow.webContents.send(saveHistoryChangedChannel, finished.instanceId);
        }
        if (finished.kind === 'mod-install')
          libraryWindow.webContents.send(modFolderChangedChannel, finished.instanceId);
      }
    }
  });
  const stopBackup = core.subscribeAutomaticBackup((instanceId, value) => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
      libraryWindow.webContents.send(automaticBackupChannel, instanceId, value);
    }
  });
  const stopLaunchReport = core.subscribeLaunchReport((instanceId) => {
    if (libraryWindow && !libraryWindow.webContents.isDestroyed()) {
      libraryWindow.webContents.send(launchReportChangedChannel, instanceId);
    }
  });

  registerRendererRoutes();
  ipcMain.on(windowPickerLocaleChannel, (event, language: unknown) => {
    if (launcherFrame(event) && (language === 'en' || language === 'zh-Hans' || language === 'zh-Hant'))
      pickerText = gameText(language);
  });
  installWindowPicker(
    session.defaultSession,
    () => (hiddenCheck || closing ? null : libraryWindow),
    rendererUrl,
    () => pickerText,
  );
  ipcMain.on(releaseActivationChannel, (event, acknowledged: unknown) => {
    const frame = launcherFrame(event);
    if (!frame || closing) return;
    if (acknowledged === undefined) {
      releaseActivations.connect((sequence, activation) => {
        if (!frame.isDestroyed() && !frame.detached && frame.url === rendererUrl) {
          frame.send(releaseActivationChannel, sequence, activation);
        }
      });
    } else if (typeof acknowledged === 'number') {
      releaseActivations.acknowledge(acknowledged);
    }
  });
  ipcMain.handle(rpcChannel, async (event, name: unknown, ...args: unknown[]): Promise<RpcResult<unknown>> => {
    if (!launcherFrame(event) || typeof name !== 'string' || !Object.hasOwn(handle, name)) {
      return { ok: false, error: 'This request is unavailable from the current window.' };
    }
    if (closing) return { ok: false, error: 'The Library host is closing.' };
    if (name === 'startCreativeTool' && quitRequest?.confirmed)
      return { ok: false, error: 'Quit is scheduled. Cancel it before opening a tool.' };
    if ((name === 'launch' || name === 'launchProtectedGame') && quitRequest?.confirmed) {
      return { ok: false, error: 'Cancel the scheduled quit in the REZICS Library tray menu to start another game.' };
    }
    try {
      return { ok: true, value: await handle[name as keyof typeof handle](...args) };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 320) : 'Library could not complete the action.',
      };
    }
  });

  if (!hiddenCheck) app.dock?.setIcon(iconPath);
  const tray = hiddenCheck ? undefined : new Tray(nativeImage.createFromPath(trayIconPath));
  tray?.on('click', show);
  updateTray();
  app.on('activate', show);
  showLibrary = show;
  app.on('window-all-closed', () => {});
  app.on('before-quit', (event) => {
    if (quitting) return;
    if (closing) {
      event.preventDefault();
      return;
    }
    const work = core.gameWorkState();
    if (work !== 'idle' || (quitRequest && !quitRequest.confirmed)) {
      event.preventDefault();
      if (!quitRequest) void scheduleQuit(!hiddenCheck && work === 'playing');
      return;
    }
    event.preventDefault();
    closing = true;
    releaseActivations.disconnect();
    const packagesClosed = abandonRendererRequests();
    stopSession();
    stopSignIn();
    stopDownloads();
    stopPreparation();
    stopBackup();
    stopActivity();
    stopTasks();
    stopLaunchReport();
    void packagesClosed
      .then(() => host.close())
      .catch(() => {})
      .finally(() => {
        quitting = true;
        tray?.destroy();
        app.quit();
      });
  });
  show();

  function launcherFrame(event: IpcMainEvent | IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    if (
      libraryWindow &&
      event.sender === libraryWindow.webContents &&
      frame?.url === rendererUrl &&
      frame === libraryWindow.webContents.mainFrame
    ) {
      return frame;
    }
  }

  function cancelQuit() {
    quitRequest = undefined;
    updateTray();
  }

  function updateTray() {
    if (!tray) return;
    const pending = quitRequest?.confirmed;
    tray.setToolTip(pending ? 'REZICS Library · Quit scheduled' : 'REZICS Library');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open REZICS Library', click: show },
        { type: 'separator' },
        pending
          ? { label: 'Cancel scheduled quit', click: cancelQuit }
          : { label: 'Quit REZICS Library', click: () => app.quit() },
      ]),
    );
  }

  async function scheduleQuit(ask: boolean) {
    const request = { confirmed: false };
    quitRequest = request;
    if (ask) {
      const options: MessageBoxOptions = {
        type: 'question',
        title: 'Quit REZICS Library',
        message: 'A game is starting or still running.',
        detail:
          'REZICS Library waits for the game and automatic backup. If asked, confirm game closure in Active game before quitting.',
        buttons: ['Keep REZICS Library open', 'Quit after game closes'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      };
      const choice = await (
        libraryWindow?.isVisible() ? dialog.showMessageBox(libraryWindow, options) : dialog.showMessageBox(options)
      ).catch(() => undefined);
      if (choice?.response !== 1) {
        cancelQuit();
        return;
      }
    }
    request.confirmed = true;
    updateTray();
    await core.waitForGameWork();
    if (quitRequest === request) app.quit();
  }

  function show(): void {
    if (closing) return;
    if (libraryWindow) {
      if (hiddenCheck) return;
      if (libraryWindow.isMinimized()) libraryWindow.restore();
      libraryWindow.show();
      libraryWindow.focus();
      return;
    }
    const window = new BrowserWindow({
      show: !hiddenCheck,
      title: 'REZICS Library',
      icon: iconPath,
      width: 1120,
      height: 760,
      minWidth: 680,
      minHeight: 520,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff',
      autoHideMenuBar: true,
      webPreferences: {
        devTools: development,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: resolve(import.meta.dirname, 'preload.cjs'),
      },
    });
    libraryWindow = window;
    if (development) {
      window.webContents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown' || input.isAutoRepeat || input.alt) return;
        const modifier = process.platform === 'darwin' ? input.meta : input.control;
        if (input.key === 'F12' || (modifier && input.shift && input.code === 'KeyI')) {
          event.preventDefault();
          if (window.webContents.isDevToolsOpened()) window.webContents.closeDevTools();
          else window.webContents.openDevTools({ mode: 'right', activate: !hiddenCheck });
        }
      });
      if (!hiddenCheck && process.argv.includes('--open-devtools')) {
        window.webContents.once('did-finish-load', () => window.webContents.openDevTools({ mode: 'right' }));
      }
    }
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.on('will-redirect', (event) => event.preventDefault());
    window.webContents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) abandonWindowRequests();
    });
    window.webContents.on('render-process-gone', abandonWindowRequests);
    window.on('close', (event) => {
      if (quitting || hiddenCheck) return;
      event.preventDefault();
      window.hide();
    });
    window.on('closed', () => {
      if (libraryWindow === window) {
        releaseActivations.disconnect();
        libraryWindow = null;
      }
    });
    void window.loadURL(rendererUrl).catch(() => console.error('Could not load the Library interface.'));

    function abandonWindowRequests() {
      releaseActivations.disconnect();
      void abandonRendererRequests();
    }
  }
}

function registerRendererRoutes(): void {
  protocol.handle(scheme, (request) => {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.hostname !== 'app') return new Response(null, { status: 404 });
    if (source) return source(url);
    try {
      const pathname = decodeURIComponent(url.pathname);
      const asset = resolve(rendererRoot, pathname === '/' ? 'index.html' : `.${pathname}`);
      const candidate = relative(rendererRoot, asset);
      if (!candidate || candidate === '..' || candidate.startsWith(`..${sep}`) || isAbsolute(candidate)) {
        return new Response(null, { status: 404 });
      }
      return net.fetch(pathToFileURL(asset).href);
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

function overlayPath(): string | undefined {
  if (process.env.REZICS_OVERLAY_PATH) return resolve(process.env.REZICS_OVERLAY_PATH);
  if (process.platform !== 'win32' || process.arch !== 'x64') return;
  return app.isPackaged
    ? resolve(process.resourcesPath, 'rezics-overlay.exe')
    : resolve(app.getAppPath(), '../overlay/target/release/rezics-overlay.exe');
}
