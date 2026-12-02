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
import type { RpcResult } from '../shared/desktop';
import {
  automaticBackupChannel,
  extensionsChangedChannel,
  footprintRecordingChangedChannel,
  installedChangedChannel,
  launchReportChangedChannel,
  minecraftPreparationChannel,
  minecraftSignInChannel,
  modFolderChangedChannel,
  overlayPreferencesChannel,
  overlayStatusChannel,
  releaseActivationChannel,
  rpcChannel,
  saveHistoryChangedChannel,
  sessionChannel,
} from '../shared/desktop';
import { readPackagedMinecraftClientId } from '../shared/minecraft-client';
import { createLauncherHost } from './host';
import {
  createReleaseActivationInbox,
  releaseActivationArgument,
  secondInstanceReleaseActivation,
} from './release-activation';
import { createDesktopRpc } from './rpc';

const scheme = 'rezics-launcher';
const rendererUrl = `${scheme}://app/`;
const rendererRoot = resolve(import.meta.dirname, 'renderer');
const iconPath = resolve(import.meta.dirname, 'rezics.png');
const githubCommitPath = /^\/[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}\/commit\/[a-f0-9]{40}$/u;
const runFile = promisify(execFile);
protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true } }]);
app.enableSandbox();

const releaseActivations = createReleaseActivationInbox();
const releaseActivation = releaseActivationArgument(process.argv);
let showLauncher: (() => void) | undefined;
if (app.requestSingleInstanceLock(releaseActivation && { releaseActivation: releaseActivation.link })) {
  if (releaseActivation) releaseActivations.offer(releaseActivation.activation);
  app.on('second-instance', (_event, _commandLine, _workingDirectory, data: unknown) => {
    const activation = secondInstanceReleaseActivation(data);
    if (activation) releaseActivations.offer(activation);
    showLauncher?.();
  });
  void app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      console.error('Could not start REZICS Launcher.', error);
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
  const canStoreSecrets =
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
  let launcher: BrowserWindow | null = null;
  const host = await createLauncherHost({
    dataDir,
    catalogUrl,
    webUrl,
    launcherVersion: app.getVersion(),
    locale: app.getLocale(),
    ...(process.platform === 'linux' && { linuxRenameDirectory }),
    ...(minecraftClientId && { minecraftClientId }),
    ...(canStoreSecrets && {
      secretStorage: {
        encrypt: (plain: string) => safeStorage.encryptString(plain).toString('base64'),
        decrypt: (encrypted: string) => safeStorage.decryptString(Buffer.from(encrypted, 'base64')),
      },
    }),
    overlayExecutable: overlayPath(),
    automation: {
      onInstalledChanged(archivedInstanceIds) {
        if (launcher && !launcher.webContents.isDestroyed()) {
          launcher.webContents.send(installedChangedChannel, archivedInstanceIds);
        }
      },
      onSaveHistoryChanged(instanceId) {
        if (launcher && !launcher.webContents.isDestroyed()) {
          launcher.webContents.send(saveHistoryChangedChannel, instanceId);
        }
      },
      onModFolderChanged(instanceId) {
        if (launcher && !launcher.webContents.isDestroyed()) {
          launcher.webContents.send(modFolderChangedChannel, instanceId);
        }
      },
      onExtensionsChanged() {
        if (launcher && !launcher.webContents.isDestroyed()) launcher.webContents.send(extensionsChangedChannel);
      },
      onFootprintRecordingChanged() {
        if (launcher && !launcher.webContents.isDestroyed()) {
          launcher.webContents.send(footprintRecordingChangedChannel);
        }
      },
    },
    onOverlayStatus(status) {
      if (launcher && !launcher.webContents.isDestroyed()) launcher.webContents.send(overlayStatusChannel, status);
    },
    onOverlayPreferences(value) {
      if (launcher && !launcher.webContents.isDestroyed()) launcher.webContents.send(overlayPreferencesChannel, value);
    },
    async openExternal(link: string) {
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
  const { core, overlay } = host;
  let closing = false;
  let quitting = false;
  let quitRequest: { confirmed: boolean } | undefined;
  const { handlers: handle, abandonRendererRequests } = createDesktopRpc(host, () => launcher);
  const stopSession = core.subscribe((value) => {
    if (launcher && !launcher.webContents.isDestroyed()) launcher.webContents.send(sessionChannel, value);
  });
  const stopSignIn = core.subscribeMinecraftSignIn(() => {
    if (launcher && !launcher.webContents.isDestroyed()) launcher.webContents.send(minecraftSignInChannel);
  });
  const stopPreparation = core.subscribeMinecraftPreparation((value) => {
    if (launcher && !launcher.webContents.isDestroyed()) {
      launcher.webContents.send(minecraftPreparationChannel, value);
    }
  });
  const stopBackup = core.subscribeAutomaticBackup((instanceId, value) => {
    if (launcher && !launcher.webContents.isDestroyed()) {
      launcher.webContents.send(automaticBackupChannel, instanceId, value);
    }
  });
  const stopLaunchReport = core.subscribeLaunchReport((instanceId) => {
    if (launcher && !launcher.webContents.isDestroyed()) {
      launcher.webContents.send(launchReportChangedChannel, instanceId);
    }
  });

  registerRendererRoutes();
  session.defaultSession.setPermissionRequestHandler((_view, _permission, resolve) => resolve(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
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
    if (closing) return { ok: false, error: 'The Launcher host is closing.' };
    if (name === 'launch' && quitRequest?.confirmed) {
      return { ok: false, error: 'Quit is scheduled. Cancel it from the Launcher tray to start another game.' };
    }
    try {
      return { ok: true, value: await handle[name as keyof typeof handle](...args) };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 320) : 'The launcher could not complete the action.',
      };
    }
  });

  const tray = new Tray(nativeImage.createFromPath(iconPath));
  tray.on('click', show);
  updateTray();
  app.on('activate', show);
  showLauncher = show;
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
      if (!quitRequest) void scheduleQuit(work === 'playing');
      return;
    }
    event.preventDefault();
    closing = true;
    releaseActivations.disconnect();
    const packagesClosed = abandonRendererRequests();
    stopSession();
    stopSignIn();
    stopPreparation();
    stopBackup();
    stopLaunchReport();
    void packagesClosed
      .then(() => host.close())
      .catch(() => {})
      .finally(() => {
        quitting = true;
        tray.destroy();
        app.quit();
      });
  });
  show();

  function launcherFrame(event: IpcMainEvent | IpcMainInvokeEvent) {
    const frame = event.senderFrame;
    if (
      launcher &&
      event.sender === launcher.webContents &&
      frame?.url === rendererUrl &&
      frame === launcher.webContents.mainFrame
    ) {
      return frame;
    }
  }

  function cancelQuit() {
    quitRequest = undefined;
    updateTray();
  }

  function updateTray() {
    const pending = quitRequest?.confirmed;
    tray.setToolTip(pending ? 'REZICS Launcher · Quit scheduled' : 'REZICS Launcher');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Launcher', click: show },
        { type: 'separator' },
        pending
          ? { label: 'Cancel scheduled quit', click: cancelQuit }
          : { label: 'Quit Launcher', click: () => app.quit() },
      ]),
    );
  }

  async function scheduleQuit(ask: boolean) {
    const request = { confirmed: false };
    quitRequest = request;
    if (ask) {
      const options: MessageBoxOptions = {
        type: 'question',
        title: 'Quit REZICS Launcher',
        message: 'A game is starting or still running.',
        detail: 'Launcher can quit after the game closes and its automatic save backup completes.',
        buttons: ['Keep Launcher open', 'Quit after game closes'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      };
      const choice = await (
        launcher?.isVisible() ? dialog.showMessageBox(launcher, options) : dialog.showMessageBox(options)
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
    if (launcher) {
      if (launcher.isMinimized()) launcher.restore();
      launcher.show();
      launcher.focus();
      return;
    }
    const window = new BrowserWindow({
      title: 'REZICS Launcher',
      icon: iconPath,
      width: 1120,
      height: 760,
      minWidth: 680,
      minHeight: 520,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: resolve(import.meta.dirname, 'preload.cjs'),
      },
    });
    launcher = window;
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.on('will-redirect', (event) => event.preventDefault());
    window.webContents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) abandonWindowRequests();
    });
    window.webContents.on('render-process-gone', abandonWindowRequests);
    window.on('close', (event) => {
      if (quitting) return;
      event.preventDefault();
      window.hide();
    });
    window.on('closed', () => {
      if (launcher === window) {
        releaseActivations.disconnect();
        launcher = null;
      }
    });
    void window.loadURL(rendererUrl).catch(() => console.error('Could not load the launcher interface.'));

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
