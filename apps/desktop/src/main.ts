import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, screen, session, shell, WebContentsView } from 'electron';
import { developmentProfileName } from './development-profile';
import { admittedExportFilename, browserExportHelp } from './export-download';
import { desktopAppId, windowIcon } from './identity';
import { createOfflineBookHost } from './offline-book-host';
import { offlineBookFrame, offlineBookScheme } from './offline-book-protocol';
import { openCollectionExport } from './open-export';
import {
  externalWebLink,
  isTrustedNavigation,
  parseBookChapterLink,
  parseLaunchLink,
  parseSubjectLink,
} from './protocol';
import { checkPublicBookChapter } from './public-book-chapter';
import {
  checkPublicSubjectPin,
  pinMenuEntries,
  pinMenuId,
  pinnedSubjectUrl,
  sameSubjectPin,
  subjectPinAt,
} from './public-subject-pin';
import {
  backChannel,
  cancelLinkChannel,
  downloadsChannel,
  openLinkChannel,
  pasteChannel,
  retryChannel,
  shellOrigin,
  shellScheme,
  shellUrl,
  shellStateChannel,
} from './shell-bridge';
import { webWindowDepartures } from './web-departure';
import { createWorkspaceShortcut, developmentAppPath } from './windows-shortcut';
import {
  destinations,
  ordinaryLaunch,
  desktopLaunch,
  workspaceAt,
  workspaceForKey,
  workspaceLocale,
  workspaceName,
  workspaces,
  workspaceUrl,
  type DesktopLaunch,
  type Destination,
  type WorkspaceKey,
  type WorkspaceLaunch,
} from './workspace-menu';
import {
  maximumWorkspacePins,
  readWorkspaceState,
  restoreWindowBounds,
  writeWorkspaceState,
  type WorkspacePin,
  type WorkspaceState,
} from './workspace-restore';

const productionOrigins = { webOrigin: 'https://rezics.com', authOrigin: 'https://auth.rezics.com' };
const unreachableWebsiteCodes = new Set([-7, -101, -102, -105, -106, -109, -118]);
const originFile = join(import.meta.dirname, 'origins.json');
const icon = join(import.meta.dirname, windowIcon);
const development = existsSync(originFile);
const origins = development ? readDevelopmentOrigins() : productionOrigins;
const websiteOnly = { webOrigin: origins.webOrigin, authOrigin: origins.webOrigin };
if (app.commandLine.hasSwitch('no-sandbox')) {
  console.error('REZICS Desktop requires the Chromium sandbox.');
  process.exit(1);
}
const profileName = development ? developmentProfileName(origins.webOrigin, origins.authOrigin) : 'REZICS Desktop';
const userData = join(app.getPath('appData'), profileName);
mkdirSync(userData, { recursive: true, mode: 0o700 });
app.setPath('userData', userData);
if (process.platform === 'win32') app.setAppUserModelId(desktopAppId);
const checkpoint = join(userData, 'workspace.json');

app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  { scheme: shellScheme, privileges: { standard: true, secure: true } },
  { scheme: offlineBookScheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let openWindow: ReturnType<typeof start> | undefined;
const launch = (args: readonly string[]) => desktopLaunch(args, origins.webOrigin, developmentAppPath);
let pending = launch(process.argv);

if (app.requestSingleInstanceLock()) {
  app.on('open-url', (event, url) => {
    event.preventDefault();
    receive(parseLaunchLink(url, origins.webOrigin));
  });
  app.on('second-instance', (_event, args) => {
    if (args.length === 1 || (process.platform === 'win32' && ordinaryLaunch(args, developmentAppPath))) openWindow?.();
    else receive(launch(args));
  });
  app.on('activate', () => openWindow?.());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  void app
    .whenReady()
    .then(() => {
      openWindow = start(pending);
      pending = undefined;
    })
    .catch(() => {
      console.error('REZICS Desktop could not start.');
      app.exit(1);
    });
} else {
  app.quit();
}

function receive(route: DesktopLaunch | undefined): void {
  if (!route) return;
  if (openWindow) openWindow(route);
  else pending = route;
}

function readDevelopmentOrigins(): typeof productionOrigins {
  const value = JSON.parse(readFileSync(originFile, 'utf8')) as Partial<typeof productionOrigins>;
  function loopback(input: unknown): string {
    if (typeof input !== 'string') throw new Error('Missing desktop development origin.');
    const url = new URL(input);
    if (
      url.origin !== input ||
      !['http:', 'https:'].includes(url.protocol) ||
      !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    )
      throw new Error('Invalid desktop development origin.');
    return input;
  }
  return { webOrigin: loopback(value.webOrigin), authOrigin: loopback(value.authOrigin) };
}

function start(initial: DesktopLaunch | undefined): (route?: DesktopLaunch) => void {
  if (!app.isPackaged) app.dock?.setIcon(icon);
  registerShell();
  const webSession = session.fromPartition('persist:rezics-web', { cache: false });
  const offlineSession = session.fromPartition('rezics-offline-book', { cache: false });
  const offlineBooks = createOfflineBookHost({
    webOrigin: origins.webOrigin,
    webSession,
    offlineSession,
    appRoot: import.meta.dirname,
    userData,
  });
  const productPreferences = {
    session: webSession,
    sandbox: true,
    nodeIntegration: false,
    contextIsolation: true,
    webviewTag: false,
    webSecurity: true,
  };
  for (const partition of [session.defaultSession, webSession, offlineSession]) {
    partition.setPermissionCheckHandler(() => false);
    partition.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  }
  const guardDeparture = webWindowDepartures();
  const productContents = new Set<Electron.WebContents>();
  const admittedPages = new WeakSet<Electron.WebContents>();
  const pendingWorkspaces = new WeakMap<Electron.WebContents, WorkspaceLaunch>();
  const pendingSave = new WeakSet<Electron.WebContents>();
  const explainedExports = new Set<string>();
  session.defaultSession.on('will-download', (event) => event.preventDefault());
  webSession.on('will-download', (event, item, contents, frame) => {
    if (
      !productContents.has(contents) ||
      frame === null ||
      frame !== contents.mainFrame ||
      pendingSave.has(contents) ||
      !isTrustedNavigation(frame.url, websiteOnly)
    ) {
      event.preventDefault();
      return;
    }
    const download = {
      initiatorOrigin: item.getInitiatorOrigin(),
      urlChain: item.getURLChain(),
      mediaType: item.getMimeType(),
      filename: item.getFilename(),
    };
    const window =
      (download.mediaType.startsWith('text/') || download.mediaType === 'application/zip') &&
      item.hasUserGesture() &&
      admittedPages.has(contents) &&
      !contents.isLoadingMainFrame()
        ? BrowserWindow.getFocusedWindow()
        : undefined;
    const visible = window && (window === current ? actions?.visibleWebsite() : window.webContents);
    const requestedPage =
      window?.isVisible() &&
      !window.isMinimized() &&
      visible === contents &&
      contents.isFocused() &&
      contents.focusedFrame === frame
        ? frame.url
        : undefined;
    const filename = admittedExportFilename(origins.webOrigin, download, requestedPage);
    if (!filename) {
      event.preventDefault();
      if (!requestedPage || !window) return;
      const help = browserExportHelp(origins.webOrigin, requestedPage, download);
      // One native explanation per known action per launch, including across Web windows.
      if (!help || explainedExports.has(help.message)) return;
      explainedExports.add(help.message);
      pendingSave.add(contents);
      void dialog
        .showMessageBox(window, { type: 'info', ...help, buttons: ['OK'], defaultId: 0, cancelId: 0 })
        .catch(() => {})
        .finally(() => pendingSave.delete(contents));
      return;
    }
    pendingSave.add(contents);
    item.once('done', () => pendingSave.delete(contents));
    item.setSaveDialogOptions({
      title: 'Save REZICS Export',
      defaultPath: filename,
      properties: ['showOverwriteConfirmation', 'dontAddToRecent'],
    });
  });

  const saved = readWorkspaceState(checkpoint);
  let state: WorkspaceState = saved ?? { version: 1 };
  let current: BrowserWindow | undefined;
  let actions:
    | {
        websiteUrl(): string;
        navigate(href: string): void;
        retry(): void;
        recoveryDownloads(): void;
        leaveRecovery(): void;
        setLinkEntry(visible: boolean): void;
        paste(): void;
        openLink(input: unknown): boolean;
        visibleWebsite(): Electron.WebContents | undefined;
        resumeWorkspace(href: string): boolean;
        openPin(pin: WorkspacePin): Promise<void>;
        openDownloads(): Promise<void>;
        back(): void;
        forward(): void;
        reload(): void;
      }
    | undefined;

  const fromShell = (event: Electron.IpcMainInvokeEvent) => {
    const contents = current?.webContents;
    return (
      contents &&
      event.sender === contents &&
      event.senderFrame === contents.mainFrame &&
      event.senderFrame?.url === shellUrl
    );
  };
  ipcMain.handle(backChannel, (event, ...args: unknown[]) => {
    if (fromShell(event) && args.length === 0) actions?.leaveRecovery();
  });
  ipcMain.handle(retryChannel, (event, ...args: unknown[]) => {
    if (fromShell(event) && args.length === 0) actions?.retry();
  });
  ipcMain.handle(downloadsChannel, (event, ...args: unknown[]) => {
    if (fromShell(event) && args.length === 0) actions?.recoveryDownloads();
  });
  ipcMain.handle(pasteChannel, (event, ...args: unknown[]) => {
    if (fromShell(event) && args.length === 0) actions?.paste();
  });
  ipcMain.handle(openLinkChannel, (event, ...args: unknown[]) =>
    fromShell(event) && args.length === 1 ? (actions?.openLink(args[0]) ?? false) : false,
  );
  ipcMain.handle(cancelLinkChannel, (event, ...args: unknown[]) => {
    if (fromShell(event) && args.length === 0) actions?.setLinkEntry(false);
  });

  function navigateWindow(focused: Electron.BaseWindow | undefined, command: 'back' | 'forward' | 'reload') {
    if (!focused || focused === current) return actions?.[command]();
    if (!(focused instanceof BrowserWindow)) return;
    const contents = focused.webContents;
    if (!productContents.has(contents)) return;
    if (command === 'reload') contents.reload();
    else if (command === 'back') contents.navigationHistory.goBack();
    else contents.navigationHistory.goForward();
  }

  function workspaceSource(focused: Electron.BaseWindow | undefined) {
    const source = focused ?? BrowserWindow.getFocusedWindow() ?? current;
    if (source && source !== current) {
      if (!(source instanceof BrowserWindow) || source.isDestroyed() || !productContents.has(source.webContents))
        return;
      return { popup: source, locale: workspaceLocale(origins.webOrigin, source.webContents.getURL()) };
    }
    return { locale: workspaceLocale(origins.webOrigin, actions?.websiteUrl()) };
  }

  function openWorkspace(focused: Electron.BaseWindow | undefined, workspace: Destination, target: 'current' | 'new') {
    const source = workspaceSource(focused);
    if (!source) return;
    const href = workspaceUrl(origins.webOrigin, workspace.path, source.locale);
    if (target === 'new' && current) {
      // Let the native menu return focus to its owner before showing the new window.
      setImmediate(() => loadWorkspace(createProductWindow(), { href, workspace }));
    } else if (target === 'current' && source.popup) {
      loadWorkspace(source.popup, { href, workspace });
    } else openMainWindow(href);
  }

  // A shortcut cannot tell whether a page has unsaved edits. Only focus an
  // exact landing page, never navigate an existing document or hidden reader.
  function activateWorkspace(request: WorkspaceLaunch) {
    if (current && actions?.resumeWorkspace(request.href)) {
      showWindow(current);
      return;
    }
    for (const window of BrowserWindow.getAllWindows()) {
      const page = window === current ? actions?.visibleWebsite() : window.webContents;
      if (!page) continue;
      const opening = pendingWorkspaces.get(page);
      if (!opening && (!admittedPages.has(page) || page.isLoadingMainFrame())) continue;
      if ((opening?.href ?? page.getURL()) !== request.href) continue;
      showWindow(window);
      return;
    }
    if (!current) openMainWindow(request.href);
    else loadWorkspace(createProductWindow(), request);
  }

  // Only the main window has the shell's recovery view. Retry the original start
  // in the same window, even if sign-in redirected the failed request.
  function loadWorkspace(popup: BrowserWindow, request: WorkspaceLaunch) {
    const { href, workspace } = request;
    const contents = popup.webContents;
    pendingWorkspaces.set(contents, request);
    void popup
      .loadURL(href)
      .catch(async (error: NodeJS.ErrnoException) => {
        if (popup.isDestroyed() || error.code === 'ERR_ABORTED') return;
        const failed = contents.getURL();
        const stillFailed = () =>
          !contents.isDestroyed() &&
          pendingWorkspaces.get(contents) === request &&
          !admittedPages.has(contents) &&
          contents.getURL() === failed;
        if (!stillFailed()) return;
        const back = contents.navigationHistory.canGoBack();
        const choice = await dialog
          .showMessageBox(popup, {
            title: 'REZICS Desktop',
            type: 'warning',
            message: `${workspaceName(workspace)} couldn’t load`,
            detail: 'Check your connection and try again. Your other windows stay open.',
            buttons: ['Try Again', back ? 'Go Back' : 'Close Window'],
            cancelId: 1,
          })
          .catch(() => undefined);
        if (!choice || !stillFailed() || contents.isLoadingMainFrame()) return;
        if (choice.response === 0) loadWorkspace(popup, { href, workspace });
        else if (back) contents.navigationHistory.goBack();
        else popup.close();
      })
      .finally(() => {
        if (pendingWorkspaces.get(contents) === request) pendingWorkspaces.delete(contents);
      });
  }

  function setStartup(focused: Electron.BaseWindow | undefined, key?: WorkspaceKey) {
    const next = { ...state };
    if (key) {
      const locale = workspaceSource(focused)?.locale;
      next.startup = locale ? { key, locale } : { key };
    } else delete next.startup;
    if (!persist(next)) {
      setMenu();
      dialog.showErrorBox(
        'REZICS Desktop',
        'Your startup choice could not be saved. The previous choice still applies.',
      );
    }
  }

  // Independent workspaces can outlive the shell. Only shell commands need to reopen it.
  function mainFileActions() {
    if (!current) createWindow(origins.webOrigin);
    else current.show();
    return actions;
  }

  const pinTitles = new Map<string, string>();
  let pinCheck: AbortController | undefined;
  const hasPin = (pin: WorkspacePin) => state.pins?.some((item) => sameSubjectPin(pin, item));
  function clearPinTitle(pin: WorkspacePin) {
    if (pinTitles.delete(pinMenuId(pin))) setMenu();
  }
  const cancelPinCheck = () => {
    pinCheck?.abort();
    pinCheck = undefined;
  };
  const verifyPin = async (pin: WorkspacePin, owner: BrowserWindow) => {
    cancelPinCheck();
    clearPinTitle(pin);
    const check = new AbortController();
    pinCheck = check;
    const outcome = await checkPublicSubjectPin(origins.webOrigin, pin, check.signal);
    if (pinCheck !== check) return;
    pinCheck = undefined;
    if (!owner.isDestroyed()) return outcome;
  };

  async function pinSubject(source: BrowserWindow) {
    const currentPin = () => {
      if (source.isDestroyed()) return;
      const page = source === current ? actions?.visibleWebsite() : source.webContents;
      if (!page || page.isDestroyed() || !admittedPages.has(page) || page.isLoadingMainFrame()) return;
      return subjectPinAt(page.getURL(), origins.webOrigin);
    };
    const pin = currentPin();
    if (!pin) {
      pinNotice(source, 'Open a public Subject overview to pin it.');
      return;
    }
    if (hasPin(pin)) return;
    if ((state.pins?.length ?? 0) >= maximumWorkspacePins) {
      pinNotice(source, `Remove a pin before adding more than ${maximumWorkspacePins}.`);
      return;
    }
    const outcome = await verifyPin(pin, source);
    if (!outcome || hasPin(pin) || !sameSubjectPin(pin, currentPin())) return;
    if (outcome.status !== 'public') {
      pinNotice(
        source,
        outcome.status === 'concealed' ? 'This Subject is not public.' : 'The Subject could not be checked.',
      );
      return;
    }
    if (outcome.title) pinTitles.set(pinMenuId(pin), outcome.title);
    if (!updatePins([...(state.pins ?? []), pin])) {
      pinTitles.delete(pinMenuId(pin));
      pinNotice(source, 'The pin could not be saved.');
    }
  }

  function setMenu() {
    const pins: Electron.MenuItemConstructorOptions[] = pinMenuEntries(state.pins ?? [], pinTitles).map(
      ({ pin, id, label }) => ({
        id,
        label,
        submenu: [
          { label: 'Open', click: () => void mainFileActions()?.openPin(pin) },
          {
            label: 'Remove Pin',
            click: (_item, source = BrowserWindow.getFocusedWindow() ?? current) => {
              if (!forgetPin(pin) && source instanceof BrowserWindow)
                pinNotice(source, 'The pin could not be removed.');
            },
          },
        ],
      }),
    );
    const menuLabel = (label: string) => (process.platform === 'win32' ? label : label.replace('&', ''));
    const commands = (target: 'current' | 'new') =>
      (target === 'current' ? destinations : workspaces).map<Electron.MenuItemConstructorOptions>((workspace) => ({
        label: menuLabel(workspace.label),
        click: (_item, window) => openWorkspace(window, workspace, target),
      }));
    const menu: Electron.MenuItemConstructorOptions[] = [
      {
        label: 'File',
        submenu: [
          {
            label: 'Open REZICS Link…',
            accelerator: 'CmdOrCtrl+L',
            click: () => mainFileActions()?.setLinkEntry(true),
          },
          {
            label: 'Pin Current Subject',
            click: (_item, source = BrowserWindow.getFocusedWindow() ?? current) => {
              if (source instanceof BrowserWindow) void pinSubject(source);
            },
          },
          { label: 'Pinned Subjects', enabled: pins.length !== 0, submenu: pins },
          ...(offlineBooks.available
            ? [{ label: 'Downloaded Chapters', click: () => void mainFileActions()?.openDownloads() }]
            : []),
          {
            label: 'Open Collection Export…',
            click: (_item, source = BrowserWindow.getFocusedWindow() ?? current) => {
              if (source instanceof BrowserWindow) void chooseCollectionExport(source);
            },
          },
          { type: 'separator' },
          { role: process.platform === 'darwin' ? 'close' : 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: menuLabel('&Workspace'),
        submenu: [
          { label: 'Open in This Window', enabled: false },
          ...commands('current'),
          { type: 'separator' },
          { label: menuLabel('Open in &New Window'), submenu: commands('new') },
          {
            label: menuLabel('&At Startup'),
            submenu: [
              {
                label: menuLabel('&Resume Reading or Open Home'),
                type: 'radio',
                checked: !state.startup,
                click: (_item, window) => setStartup(window),
              },
              ...workspaces.map<Electron.MenuItemConstructorOptions>(({ label, key }) => ({
                label: menuLabel(label),
                type: 'radio',
                checked: state.startup?.key === key,
                click: (_item, window) => setStartup(window, key),
              })),
            ],
          },
          ...(process.platform === 'win32'
            ? [
                {
                  label: 'Create Windows Shortc&ut',
                  submenu: destinations.map<Electron.MenuItemConstructorOptions>((workspace) => ({
                    label: workspace.label + '…',
                    click: (_item, window = BrowserWindow.getFocusedWindow() ?? current) => {
                      const source = workspaceSource(window);
                      if (window instanceof BrowserWindow && source)
                        void createWorkspaceShortcut(window, workspace, source.locale);
                    },
                  })),
                },
              ]
            : []),
        ],
      },
      {
        label: 'View',
        submenu: [
          { label: 'Back', accelerator: 'Alt+Left', click: (_item, window) => navigateWindow(window, 'back') },
          { label: 'Forward', accelerator: 'Alt+Right', click: (_item, window) => navigateWindow(window, 'forward') },
          { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: (_item, window) => navigateWindow(window, 'reload') },
        ],
      },
    ];
    if (process.platform === 'darwin') menu.unshift({ role: 'appMenu' });
    Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
  }
  setMenu();

  // Apply the preference only on cold launch. Activation must never retry a cancelled sign-in.
  const startup = workspaceForKey(state.startup?.key);
  if (initial) openMainWindow(initial.href);
  else if (startup) openMainWindow(workspaceUrl(origins.webOrigin, startup.path, state.startup?.locale));
  else openMainWindow(saved?.invalidStartup ? origins.webOrigin : undefined);
  return (requested) => {
    if (requested && 'workspace' in requested) activateWorkspace(requested);
    else openMainWindow(requested?.href);
  };

  function showWindow(window: BrowserWindow) {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }

  function openMainWindow(href?: string) {
    let window = current;
    if (!window && !href) window = BrowserWindow.getAllWindows().find((item) => productContents.has(item.webContents));
    if (window) {
      if (href) actions?.navigate(href);
      showWindow(window);
    } else {
      createWindow(href);
    }
  }

  function persist(next = state): boolean {
    try {
      writeWorkspaceState(checkpoint, next);
      state = next;
      return true;
    } catch {
      console.warn('REZICS Desktop could not save its workspace.');
      return false;
    }
  }

  function updatePins(pins: WorkspacePin[], removeRestore?: WorkspacePin): boolean {
    const next = { ...state, pins };
    if (removeRestore && sameSubjectPin(removeRestore, next.subject)) delete next.subject;
    if (!persist(next)) return false;
    setMenu();
    return true;
  }

  function forgetPin(pin: WorkspacePin, concealed = false): boolean {
    clearPinTitle(pin);
    const pins = state.pins ?? [];
    const remaining = pins.filter((item) => !sameSubjectPin(pin, item));
    return remaining.length === pins.length || updatePins(remaining, concealed ? pin : undefined);
  }

  function createProductWindow(parent?: BrowserWindow) {
    const popup = new BrowserWindow({
      ...(parent ? { parent } : {}),
      icon,
      width: 1100,
      height: 760,
      title: 'REZICS Desktop',
      webPreferences: productPreferences,
    });
    guardProductContents(popup.webContents, popup);
    guardDeparture(popup, popup.webContents);
    return popup;
  }

  function guardProductContents(contents: Electron.WebContents, window: BrowserWindow) {
    productContents.add(contents);
    contents.on('did-navigate', (_event, _url, status) => {
      pendingWorkspaces.delete(contents);
      if (status >= 200 && status < 300) admittedPages.add(contents);
      else admittedPages.delete(contents);
    });
    contents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
      if (mainFrame && code !== -3) admittedPages.delete(contents);
    });
    contents.on('render-process-gone', () => admittedPages.delete(contents));
    contents.once('destroyed', () => productContents.delete(contents));
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('content-bounds-updated', (event) => event.preventDefault());
    const guardNavigation = (event: { url: string; isMainFrame: boolean; preventDefault(): void }) => {
      if (isTrustedNavigation(event.url, origins)) return;
      if (!event.isMainFrame && externalWebLink(event.url)?.startsWith('https://')) return;
      event.preventDefault();
    };
    contents.on('will-frame-navigate', guardNavigation);
    contents.on('will-redirect', guardNavigation);
    contents.setWindowOpenHandler(({ url, referrer, features, postBody }) => {
      if (
        contents.focusedFrame !== contents.mainFrame ||
        !isTrustedNavigation(contents.getURL(), websiteOnly) ||
        !isTrustedNavigation(url, websiteOnly) ||
        (referrer.url && !isTrustedNavigation(referrer.url, websiteOnly)) ||
        postBody ||
        features.split(',').some((value) => !['', 'noopener', 'noreferrer'].includes(value.trim()))
      )
        return { action: 'deny' };
      setImmediate(() => {
        if (window.isDestroyed() || contents.isDestroyed() || !isTrustedNavigation(contents.getURL(), websiteOnly)) {
          return;
        }
        const popup = createProductWindow(window);
        void popup.loadURL(url).catch(() => {
          if (!popup.isDestroyed() && !popup.webContents.getURL()) popup.close();
        });
      });
      return { action: 'deny' };
    });
    contents.on('context-menu', (_event, params) => {
      if (!(params.frame === contents.mainFrame && isTrustedNavigation(params.frameURL, origins))) return;
      const link = externalWebLink(params.linkURL);
      if (link && !isTrustedNavigation(link, origins)) {
        Menu.buildFromTemplate([
          {
            label: 'Open link in browser…',
            click: () => void handOff(window, link),
          },
        ]).popup({ window });
      } else if (params.isEditable || params.selectionText) {
        Menu.buildFromTemplate(
          params.isEditable ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }] : [{ role: 'copy' }],
        ).popup({ window });
      }
    });
  }

  function createWindow(requested: string | undefined) {
    const primary = screen.getPrimaryDisplay();
    const workAreas = [
      primary.workArea,
      ...screen
        .getAllDisplays()
        .filter((display) => display.id !== primary.id)
        .map((display) => display.workArea),
    ];
    const bounds = restoreWindowBounds(state.bounds, workAreas);
    const maximized = state.maximized;
    const window = new BrowserWindow({
      title: 'REZICS Desktop',
      icon,
      width: 1200,
      height: 820,
      ...bounds,
      show: false,
      webPreferences: {
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
        preload: join(import.meta.dirname, 'preload.cjs'),
      },
    });
    const view = new WebContentsView({ webPreferences: { ...productPreferences, ...offlineBooks.hostedPreload } });
    const contents = view.webContents;
    current = window;
    window.contentView.addChildView(view);
    guardProductContents(contents, window);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-frame-navigate', (event) => event.preventDefault());
    window.webContents.on('will-redirect', (event) => event.preventDefault());
    window.webContents.on('will-attach-webview', (event) => event.preventDefault());

    const restoredPin = requested ? undefined : state.pins?.find((pin) => sameSubjectPin(pin, state.subject));
    const restoredChapter = requested ? undefined : state.chapter;
    let lastWebsiteUrl = requested ?? (restoredPin ? origins.webOrigin : restoredWebsiteUrl(state));
    let openingWorkspace: WorkspaceLaunch | undefined;
    let checkpointTimer: NodeJS.Timeout | undefined;
    let chapterCheck: AbortController | undefined;
    let pinnedNavigation: { pin: WorkspacePin; restoring: boolean } | undefined;
    let linkEntry = false;
    let recovery = false;
    let navigationIntent = 0;
    const updateVisibleView = () => {
      const offline = offlineBooks.localView;
      view.setVisible(!offline && !linkEntry && !recovery);
      offline?.setVisible(!linkEntry);
      if (!window.isFocused()) return;
      if (offline?.getVisible()) offline.webContents.focus();
      else if (view.getVisible()) contents.focus();
      else window.webContents.focus();
    };
    guardDeparture(
      window,
      contents,
      () => {
        openingWorkspace = undefined;
        pinnedNavigation = undefined;
        updateVisibleView();
      },
      () => !!offlineBooks.localView,
    );
    const syncShell = () => {
      window.webContents.send(shellStateChannel, {
        webOrigin: origins.webOrigin,
        entry: linkEntry,
        recovery,
        ...(recovery && openingWorkspace
          ? { workspace: workspaceName(openingWorkspace.workspace), downloads: offlineBooks.available }
          : {}),
        canGoBack: contents.navigationHistory.canGoBack(),
      });
    };
    const setLinkEntry = (visible: boolean) => {
      if (visible === linkEntry) return;
      linkEntry = visible;
      updateVisibleView();
      syncShell();
    };
    const showRecovery = () => {
      recovery = true;
      syncShell();
      updateVisibleView();
    };
    const fit = () => {
      const { width, height } = window.getContentBounds();
      const size = { x: 0, y: 0, width, height };
      view.setBounds(size);
      offlineBooks.localView?.setBounds(size);
    };
    const saveGeometry = () => {
      if (checkpointTimer) clearTimeout(checkpointTimer);
      state = { ...state, bounds: window.getNormalBounds(), maximized: window.isMaximized() };
      checkpointTimer = setTimeout(persist, 250);
    };
    const cancelChapterCheck = () => {
      chapterCheck?.abort();
      chapterCheck = undefined;
    };
    const verifyChapter = async (chapter: string) => {
      cancelChapterCheck();
      const check = new AbortController();
      chapterCheck = check;
      const outcome = await checkPublicBookChapter(origins.webOrigin, chapter, check.signal);
      if (chapterCheck !== check || window.isDestroyed()) return;
      chapterCheck = undefined;
      return outcome;
    };
    const removeChapter = (chapter: string) => {
      if (state.chapter !== chapter) return;
      const next = { ...state };
      delete next.chapter;
      persist(next);
    };
    const rememberChapter = async (chapter: string) => {
      const outcome = await verifyChapter(chapter);
      if (outcome === 'public' && state.chapter !== chapter) persist({ ...state, chapter });
      else if (outcome === 'concealed') removeChapter(chapter);
    };
    const remember = (url: string) => {
      if (!isTrustedNavigation(url, websiteOnly)) return;
      lastWebsiteUrl = url;
      const chapter = parseBookChapterLink(url, origins.webOrigin);
      if (chapter) {
        void rememberChapter(chapter.chapter);
        return;
      }
      const subject = parseSubjectLink(url, origins.webOrigin);
      if (!subject || (!state.chapter && subject.id === state.subject?.id && subject.locale === state.subject.locale))
        return;
      const { id, locale } = subject;
      const next = { ...state, subject: locale ? { id, locale } : { id } };
      delete next.chapter;
      persist(next);
    };

    contents.on('did-start-navigation', (event) => {
      if (!event.isMainFrame) return;
      cancelPinCheck();
      if (isTrustedNavigation(event.url, origins)) {
        cancelChapterCheck();
        navigationIntent++;
        if (event.isSameDocument) offlineBooks.close();
        else offlineBooks.leaveForWebsite(event.url);
      }
      if (!event.isSameDocument && !pinnedNavigation && isTrustedNavigation(event.url, websiteOnly))
        lastWebsiteUrl = event.url;
    });
    contents.on('will-redirect', (event) => {
      if (
        event.isMainFrame &&
        pinnedNavigation &&
        !sameSubjectPin(pinnedNavigation.pin, subjectPinAt(event.url, origins.webOrigin))
      ) {
        clearPinTitle(pinnedNavigation.pin);
        event.preventDefault();
      }
    });
    contents.on('did-navigate', (_event, url) => {
      offlineBooks.finishRetry();
      openingWorkspace = undefined;
      if (
        pinnedNavigation &&
        (!admittedPages.has(contents) || !sameSubjectPin(pinnedNavigation.pin, subjectPinAt(url, origins.webOrigin)))
      )
        clearPinTitle(pinnedNavigation.pin);
      pinnedNavigation = undefined;
      if (admittedPages.has(contents)) remember(url);
      recovery = false;
      syncShell();
      updateVisibleView();
    });
    contents.on('did-navigate-in-page', (_event, url, mainFrame) => {
      if (mainFrame && admittedPages.has(contents)) remember(url);
    });
    contents.on('did-fail-load', (_event, code, _description, url, mainFrame) => {
      if (!mainFrame || offlineBooks.localView) return;
      if (code === -3) return offlineBooks.finishRetry();
      showRecovery();
      // A failed workspace needs its own retry, even with books saved offline.
      if (
        !openingWorkspace &&
        url === lastWebsiteUrl &&
        unreachableWebsiteCodes.has(code) &&
        isTrustedNavigation(url, websiteOnly)
      ) {
        const chapter = parseBookChapterLink(url, origins.webOrigin)?.chapter;
        void offlineBooks.open(chapter ?? '/', true).catch(() => {});
      } else offlineBooks.finishRetry();
    });
    contents.on('did-stop-loading', () => {
      if (recovery || linkEntry) updateVisibleView();
    });
    contents.on('render-process-gone', () => {
      cancelPinCheck();
      cancelChapterCheck();
      offlineBooks.finishRetry();
      showRecovery();
    });
    const navigate = (href: string, pin?: WorkspacePin, restoring = false) => {
      if (!isTrustedNavigation(href, origins)) return;
      const workspace = workspaceAt(origins.webOrigin, href);
      openingWorkspace = workspace ? { workspace, href } : undefined;
      navigationIntent++;
      // Web can still veto this load. Retire the live reader only at did-start-navigation.
      offlineBooks.cancelOpen();
      cancelPinCheck();
      cancelChapterCheck();
      const visit = pin ? { pin, restoring } : undefined;
      pinnedNavigation = visit;
      if (!restoring) setLinkEntry(false);
      void contents.loadURL(href).catch(() => {
        if (visit && pinnedNavigation === visit && !contents.isDestroyed()) {
          clearPinTitle(visit.pin);
          pinnedNavigation = undefined;
          if (visit.restoring) navigate(origins.webOrigin, undefined, true);
          else pinNotice(window, 'The pinned Subject could not be opened.');
          return;
        }
        if (!contents.isDestroyed() && !contents.getURL() && !contents.isLoadingMainFrame()) showRecovery();
      });
    };
    const retry = () => navigate(openingWorkspace?.href ?? lastWebsiteUrl);
    const activeContents = () => offlineBooks.localView?.webContents ?? contents;
    const returnToWebsite = (chapter?: string) => {
      if (chapter === undefined) {
        if (recovery) retry();
        else if (admittedPages.has(contents)) offlineBooks.close();
        else navigate(origins.webOrigin);
        return;
      }
      const original = recovery && parseBookChapterLink(lastWebsiteUrl, origins.webOrigin)?.chapter === chapter;
      navigate(original ? lastWebsiteUrl : origins.webOrigin + chapter);
    };
    offlineBooks.attach({
      window,
      hosted: contents,
      changed() {
        fit();
        updateVisibleView();
      },
      retired: showRecovery,
      retryOnline: returnToWebsite,
    });
    const openPin = async (pin: WorkspacePin, restoring = false) => {
      if (!hasPin(pin)) return;
      if (!restoring) {
        cancelChapterCheck();
        navigationIntent++;
        offlineBooks.cancelOpen();
      }
      const outcome = await verifyPin(pin, window);
      if (!outcome || !hasPin(pin)) return;
      if (outcome.status === 'public') {
        if (outcome.title) {
          pinTitles.set(pinMenuId(pin), outcome.title);
          setMenu();
        }
        navigate(pinnedSubjectUrl(origins.webOrigin, pin), pin, restoring);
        return;
      }
      if (outcome.status === 'concealed') forgetPin(pin, true);
      if (
        restoring ||
        !contents.getURL() ||
        (outcome.status === 'concealed' && sameSubjectPin(pin, subjectPinAt(contents.getURL(), origins.webOrigin)))
      )
        navigate(origins.webOrigin, undefined, restoring);
      pinNotice(
        window,
        outcome.status === 'concealed'
          ? 'This Subject is no longer public.'
          : 'The pinned Subject could not be checked.',
      );
    };
    actions = {
      websiteUrl: () => contents.getURL(),
      navigate,
      leaveRecovery: () => {
        if (recovery && !linkEntry && !offlineBooks.localView && contents.navigationHistory.canGoBack())
          contents.navigationHistory.goBack();
      },
      retry: () => {
        if (recovery && !linkEntry && !offlineBooks.localView) retry();
      },
      recoveryDownloads: () => {
        if (openingWorkspace && recovery && !linkEntry && !offlineBooks.localView && offlineBooks.available)
          void actions?.openDownloads();
      },
      setLinkEntry,
      paste() {
        if (linkEntry && window.isFocused() && window.webContents.isFocused()) window.webContents.paste();
      },
      openLink(input) {
        if (!linkEntry) return false;
        const route = parseLaunchLink(input, origins.webOrigin);
        if (!route) return false;
        navigate(route.href);
        return true;
      },
      visibleWebsite: () => (view.getVisible() ? contents : undefined),
      resumeWorkspace(href) {
        if (linkEntry || offlineBooks.localView || openingWorkspace?.href !== href) return false;
        if (recovery && !contents.isLoadingMainFrame()) retry();
        return true;
      },
      openPin,
      async openDownloads() {
        cancelPinCheck();
        cancelChapterCheck();
        const ticket = ++navigationIntent;
        if ((await offlineBooks.open('/', false).catch(() => false)) || ticket !== navigationIntent) return;
        pinNotice(
          window,
          'Can’t open downloaded chapters for this session. Reconnect and check your sign-in, then try again.',
        );
      },
      back: () => {
        if (linkEntry) return setLinkEntry(false);
        const history = activeContents().navigationHistory;
        if (history.canGoBack()) history.goBack();
        else if (offlineBooks.localView && (recovery || admittedPages.has(contents))) offlineBooks.close();
      },
      forward: () => {
        if (linkEntry) return;
        const history = activeContents().navigationHistory;
        if (history.canGoForward()) history.goForward();
      },
      reload: () => {
        if (linkEntry) return;
        const offline = offlineBooks.localView;
        if (offline) {
          const path = offlineBookFrame(offline.webContents.getURL());
          returnToWebsite(path === '/' ? undefined : path);
        } else if (view.getVisible() && contents.getURL()) contents.reload();
        else retry();
      },
    };
    window.on('resize', () => {
      fit();
      saveGeometry();
    });
    window.on('move', saveGeometry);
    window.on('maximize', saveGeometry);
    window.on('unmaximize', saveGeometry);
    window.on('focus', () => {
      offlineBooks.checkExpiration();
      updateVisibleView();
    });
    window.on('close', () => {
      saveGeometry();
      clearTimeout(checkpointTimer);
      persist();
    });
    window.on('closed', () => {
      cancelPinCheck();
      cancelChapterCheck();
      offlineBooks.detach();
      if (!contents.isDestroyed()) contents.close();
      current = undefined;
      actions = undefined;
      pinTitles.clear();
      setMenu();
    });

    fit();
    void window
      .loadURL(shellUrl)
      .then(() => {
        if (window.isDestroyed()) return;
        syncShell();
        if (maximized) window.maximize();
        window.show();
      })
      .catch(() => {});
    const restoreSubject = () => {
      if (restoredPin) void openPin(restoredPin, true);
      else navigate(lastWebsiteUrl, undefined, true);
    };
    if (restoredChapter) {
      void verifyChapter(restoredChapter).then(async (outcome) => {
        if (outcome === 'public') navigate(origins.webOrigin + restoredChapter, undefined, true);
        else if (outcome === 'concealed') {
          removeChapter(restoredChapter);
          restoreSubject();
        } else if (outcome === 'unreachable') {
          const ticket = navigationIntent;
          const opened = await offlineBooks.open(restoredChapter, true).catch(() => false);
          if (!opened && ticket === navigationIntent && !window.isDestroyed())
            navigate(origins.webOrigin, undefined, true);
        } else if (outcome === 'unavailable') navigate(origins.webOrigin, undefined, true);
      });
    } else {
      restoreSubject();
    }
  }
}

function pinNotice(window: BrowserWindow, message: string): void {
  if (!window.isDestroyed()) void dialog.showMessageBox(window, { message, buttons: ['OK'] }).catch(() => {});
}

function restoredWebsiteUrl(state: WorkspaceState): string {
  if (!state.subject) return origins.webOrigin;
  const path = state.subject.locale ? `/${state.subject.locale}` : '';
  return `${origins.webOrigin}${path}/subjects/${state.subject.id}`;
}

async function handOff(window: BrowserWindow, link: string) {
  try {
    const { response } = await dialog.showMessageBox(window, {
      type: 'question',
      message: 'Open this website in your browser?',
      detail: new URL(link).hostname,
      buttons: ['Cancel', 'Open in Browser'],
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 1) await shell.openExternal(link);
  } catch {
    if (!window.isDestroyed()) dialog.showErrorBox('REZICS Desktop', 'The link could not be opened.');
  }
}

async function chooseCollectionExport(window: BrowserWindow) {
  const result = await openCollectionExport({
    async selectFile() {
      const selection = await dialog.showOpenDialog(window, {
        properties: ['openFile', 'dontAddToRecent'],
        filters: [{ name: 'REZICS Collection export', extensions: ['jsonld'] }],
        buttonLabel: 'Open in Default App',
      });
      if (!window.isDestroyed() && !selection.canceled && selection.filePaths.length === 1) {
        return selection.filePaths[0];
      }
    },
    openPath: (path) => (window.isDestroyed() ? Promise.resolve('Window closed') : shell.openPath(path)),
  });
  if (window.isDestroyed() || result === 'cancelled' || result === 'opened') return;
  await dialog
    .showMessageBox(window, {
      type: 'error',
      message:
        result === 'invalid' ? 'Choose a REZICS Collection export up to 4 MB.' : 'The export could not be opened.',
      buttons: ['OK'],
    })
    .catch(() => {});
}

function registerShell() {
  const files = new Map<string, [file: string, mediaType: string]>([
    [shellUrl, ['shell.html', 'text/html; charset=utf-8']],
    [`${shellOrigin}/shell.css`, ['shell.css', 'text/css; charset=utf-8']],
    [`${shellOrigin}/manrope.woff2`, ['manrope.woff2', 'font/woff2']],
    [`${shellOrigin}/shell.js`, ['shell.js', 'text/javascript; charset=utf-8']],
  ]);
  protocol.handle(shellScheme, (request) => {
    const asset = request.method === 'GET' ? files.get(request.url) : undefined;
    if (!asset) return new Response(null, { status: 404 });
    const [file, type] = asset;
    return new Response(readFileSync(join(import.meta.dirname, file)), { headers: { 'Content-Type': type } });
  });
}
