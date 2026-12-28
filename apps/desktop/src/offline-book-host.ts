import { join } from 'node:path';
import { ipcMain, powerMonitor, WebContentsView } from 'electron';
import { OfflineBookAuthority, type ResolvedOfflineBookAuthority } from './offline-book-authority';
import {
  offlineBookCancelPreviewChannel,
  offlineBookDownloadChannel,
  offlineBookExportInfoChannel,
  offlineBookListChannel,
  offlineBookOriginArgument,
  offlineBookPreviewChannel,
  offlineBookReadChannel,
  offlineBookRemoveChannel,
  offlineBookRetryChannel,
  offlineBookScopeChannel,
} from './offline-book-bridge';
import { offlineBookFrame, offlineBookOrigin, registerOfflineBookProtocol } from './offline-book-protocol';
import { selectOfflineChapter } from './offline-book-selection';
import { OfflineBookStore } from './offline-book-store';
import { isBookChapterCheckpoint, isBookReaderPath, isTrustedNavigation, parseBookChapterLink } from './protocol';

type Options = {
  webOrigin: string;
  webSession: Electron.Session;
  offlineSession: Electron.Session;
  appRoot: string;
  userData: string;
};

type Attachment = {
  window: Electron.BrowserWindow;
  hosted: Electron.WebContents;
  changed: () => void;
  readerNavigated: () => void;
  sessionChanged: () => void;
  retired: () => void;
  retryOnline: (chapter?: string) => void;
};

type LocalReader = {
  view: WebContentsView;
  parent: Attachment;
  scope: ResolvedOfflineBookAuthority;
  reconnecting: boolean;
};

type Caller = {
  parent: Attachment;
  frame: Electron.WebFrameMain;
  url: string;
  reader?: LocalReader;
  path?: string;
};

const sessionCookieName = '__Host-rezics_session';
const maximumOfferBytes = 3 * 1024 * 1024;
const offerReadTimeout = 15_000;
const maximumExpirationCheckInterval = 60_000;

export function createOfflineBookHost({ webOrigin, webSession, offlineSession, appRoot, userData }: Options) {
  const websiteOnly = { webOrigin, authOrigin: webOrigin };
  const website = new URL(webOrigin);
  const preload = join(appRoot, 'offline-book-preload.cjs');
  const available = registerOfflineBookProtocol(offlineSession, join(appRoot, 'offline-reader'));
  const store = new OfflineBookStore(join(userData, 'offline-books'));
  const authority = new OfflineBookAuthority({
    origin: webOrigin,
    bindingFile: join(userData, 'offline-book-authority.json'),
    readCookie,
    fetchViewer: (url, signal) =>
      webSession.fetch(url, { method: 'GET', credentials: 'include', cache: 'no-store', redirect: 'error', signal }),
  });
  const hostedPreload: Pick<Electron.WebPreferences, 'preload' | 'additionalArguments'> = available
    ? { preload, additionalArguments: [offlineBookOriginArgument + webOrigin] }
    : {};
  let attached: Attachment | undefined;
  let local: LocalReader | undefined;
  let preview: { caller: Caller; selection: ReturnType<typeof selectOfflineChapter> } | undefined;
  let visit = 0;

  function forgetPreview() {
    visit++;
    preview = undefined;
  }

  let intent = 0;
  let expiresAt: number | null = null;
  let expirationTimer: ReturnType<typeof setTimeout> | undefined;

  async function readCookie() {
    const cookies = await webSession.cookies.get({
      url: webOrigin + '/_desktop/book-download-viewer',
      name: sessionCookieName,
    });
    if (cookies.length === 0) return null;
    const [cookie] = cookies;
    if (
      cookies.length === 1 &&
      cookie?.name === sessionCookieName &&
      cookie.domain === website.hostname &&
      cookie.path === '/' &&
      cookie.hostOnly === true &&
      cookie.httpOnly === true &&
      cookie.secure === true &&
      cookie.expirationDate !== undefined
    )
      return { value: cookie.value, expiresAt: cookie.expirationDate * 1_000 };
  }

  function cookieChanged(_event: Electron.Event, cookie: Electron.Cookie) {
    if (cookie.name !== sessionCookieName || !cookie.domain) return;
    const domain = cookie.domain.replace(/^\./u, '');
    if (domain !== website.hostname && !website.hostname.endsWith(`.${domain}`)) return;
    scopeChanged();
  }

  function scopeChanged() {
    attached?.sessionChanged();
    if (!available) return;
    expiresAt = null;
    clearTimeout(expirationTimer);
    expirationTimer = undefined;
    authority.invalidate();
    const parent = attached;
    retire();
    if (parent && usable(parent) && isTrustedNavigation(parent.hosted.getURL(), websiteOnly))
      parent.hosted.send(offlineBookScopeChannel);
  }

  function checkExpiration(): void {
    clearTimeout(expirationTimer);
    expirationTimer = undefined;
    if (expiresAt === null) return;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      scopeChanged();
      return;
    }
    // The Website cookie can last longer than a single timer and the wall clock can move.
    expirationTimer = setTimeout(checkExpiration, Math.min(remaining, maximumExpirationCheckInterval));
    expirationTimer.unref();
  }

  function watchExpiration(scope: ResolvedOfflineBookAuthority): void {
    if (expiresAt === scope.expiresAt) return;
    expiresAt = scope.expiresAt;
    checkExpiration();
  }

  function usable(parent: Attachment): boolean {
    return attached === parent && !parent.window.isDestroyed() && !parent.hosted.isDestroyed();
  }

  function cancelOpen(): void {
    intent++;
  }

  function close(): void {
    forgetPreview();
    cancelOpen();
    const reader = local;
    local = undefined;
    if (!reader) return;
    const { parent, view } = reader;
    if (!parent.window.isDestroyed()) parent.window.contentView.removeChildView(view);
    if (!view.webContents.isDestroyed()) view.webContents.close();
    if (usable(parent)) parent.changed();
  }

  // While retrying this exact chapter, keep only its isolated history available
  // for a transport failure. The hidden document cannot call the bridge.
  function leaveForWebsite(url: string): void {
    const chapter = local && parseBookChapterLink(url, webOrigin)?.chapter;
    if (!local || !chapter || chapter !== offlineBookFrame(local.view.webContents.getURL())) return close();
    cancelOpen();
    forgetPreview();
    local.reconnecting = true;
    local.view.setVisible(false);
    local.parent.changed();
  }

  function finishRetry(): void {
    if (local?.reconnecting) close();
  }

  function retire(): void {
    const reader = local;
    if (reader && usable(reader.parent)) reader.parent.retired();
    close();
  }

  function callerFor(event: Electron.IpcMainInvokeEvent): Caller {
    const parent = attached;
    const frame = event.senderFrame;
    const sender = event.sender;
    if (parent && usable(parent) && frame && !sender.isDestroyed() && frame === sender.mainFrame) {
      const url = frame.url;
      if (sender.getURL() === url) {
        const reader = local;
        if (reader && !reader.reconnecting && sender === reader.view.webContents) {
          const path = offlineBookFrame(url);
          if (path !== undefined) return { parent, frame, url, path, reader };
        }
        if (
          !reader &&
          sender === parent.hosted &&
          isTrustedNavigation(url, websiteOnly) &&
          isBookReaderPath(new URL(url).pathname) &&
          parent.window.contentView.children.some(
            (view) => view instanceof WebContentsView && view.webContents === sender && view.getVisible(),
          )
        )
          return { parent, frame, url };
      }
    }
    throw new Error('The offline library requires the current Reader view.');
  }

  function sameCaller(event: Electron.IpcMainInvokeEvent, caller: Caller): void {
    const current = callerFor(event);
    if (
      current.parent !== caller.parent ||
      current.frame !== caller.frame ||
      current.url !== caller.url ||
      current.reader !== caller.reader
    )
      throw new Error('The Reader view has changed.');
  }

  async function currentScope(
    event: Electron.IpcMainInvokeEvent,
    caller: Caller,
    scope: ResolvedOfflineBookAuthority,
  ): Promise<void> {
    const current = await authority.stillCurrent(scope);
    sameCaller(event, caller);
    if (current) {
      watchExpiration(scope);
      if (scope.expiresAt === null || scope.expiresAt > Date.now()) return;
      checkExpiration();
    }
    if (caller.reader && local === caller.reader) retire();
    throw new Error('The offline library account has changed.');
  }

  async function scopeFor(event: Electron.IpcMainInvokeEvent, caller: Caller): Promise<ResolvedOfflineBookAuthority> {
    const scope = await authority.resolve();
    const retained = caller.reader?.scope;
    if (scope.state === 'unavailable' || (retained && !sameSession(retained, scope))) {
      if (caller.reader && local === caller.reader) retire();
      throw new Error('The offline library account is unavailable.');
    }
    await currentScope(event, caller, scope);
    return scope;
  }

  // Shell interactions also belong to the Website session when downloads are unavailable.
  webSession.cookies.on('changed', cookieChanged);
  if (available) {
    powerMonitor.on('resume', checkExpiration);
    ipcMain.handle(offlineBookPreviewChannel, async (event, ...args: unknown[]) => {
      const href = chapterArgument(args);
      const caller = callerFor(event);
      if ((caller.path ?? parseBookChapterLink(caller.url, webOrigin)?.chapter) !== href)
        return { state: 'unavailable' };
      forgetPreview();
      const opening = visit;
      const scope = await scopeFor(event, caller);
      const active = () => opening === visit && usable(caller.parent);
      if (!active()) return { state: 'expired' };
      const selection = selectOfflineChapter({ store, authority, scope, href, active });
      const result = await selection.previewExactChapter({ href });
      sameCaller(event, caller);
      if (!active()) return { state: 'expired' };
      if (result.state === 'ready') preview = { caller, selection };
      return result;
    });
    ipcMain.handle(offlineBookExportInfoChannel, async (event, previewId: unknown) => {
      const current = preview;
      if (!current || typeof previewId !== 'string') return { state: 'expired' };
      sameCaller(event, current.caller);
      const result = await current.selection.exportExactChapterInfo({ previewId });
      sameCaller(event, current.caller);
      return current === preview ? result : { state: 'expired' };
    });
    ipcMain.handle(offlineBookCancelPreviewChannel, (event, previewId: unknown) => {
      if (!preview || typeof previewId !== 'string') return { cancelled: false };
      sameCaller(event, preview.caller);
      return preview.selection.cancelExactChapterPreview({ previewId });
    });
    ipcMain.handle(offlineBookReadChannel, async (event, ...args: unknown[]) => {
      const href = chapterArgument(args);
      const caller = callerFor(event);
      if (!caller.reader) return { state: 'online' };
      if (caller.path !== href) throw new Error('The requested chapter is not the current offline document.');
      const scope = await scopeFor(event, caller);
      if (scope.state === 'online') {
        caller.parent.retryOnline(href);
        return { state: 'online' };
      }
      const manifest = await store.read(scope.owner, href);
      await currentScope(event, caller, scope);
      return { state: 'offline', manifest };
    });
    ipcMain.handle(offlineBookListChannel, async (event, ...args: unknown[]) => {
      requireNoArguments(args);
      const caller = callerFor(event);
      const scope = await scopeFor(event, caller);
      const chapters = await store.list(scope.owner);
      await currentScope(event, caller, scope);
      return chapters;
    });
    ipcMain.handle(offlineBookRemoveChannel, async (event, ...args: unknown[]) => {
      const href = chapterArgument(args);
      const caller = callerFor(event);
      const scope = await scopeFor(event, caller);
      await store.remove(scope.owner, href, () => currentScope(event, caller, scope));
      await currentScope(event, caller, scope);
    });
    ipcMain.handle(offlineBookDownloadChannel, async (event, ...args: unknown[]) => {
      const href = chapterArgument(args);
      const caller = callerFor(event);
      if (caller.reader || parseBookChapterLink(caller.url, webOrigin)?.chapter !== href)
        throw new Error('Open the exact hosted chapter to download it.');
      const scope = await scopeFor(event, caller);
      if (scope.state !== 'online') throw new Error('Open the chapter online to download it.');
      const url = webOrigin + '/api/book-offline-offer?' + new URLSearchParams({ href });
      const signal = AbortSignal.timeout(offerReadTimeout);
      const response = await webSession.fetch(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal,
      });
      const manifest = await readOffer(response, url, signal);
      await currentScope(event, caller, scope);
      await store.store(scope.owner, href, manifest, () => currentScope(event, caller, scope));
      await currentScope(event, caller, scope);
    });
    ipcMain.handle(offlineBookRetryChannel, async (event, ...args: unknown[]) => {
      requireNoArguments(args);
      const caller = callerFor(event);
      if (!caller.reader) throw new Error('The packaged Reader is not open.');
      await scopeFor(event, caller);
      caller.parent.retryOnline(caller.path === '/' ? undefined : caller.path);
    });
  }

  function attach(parent: Attachment): void {
    detach();
    attached = parent;
    parent.hosted.on('did-start-navigation', forgetPreview);
    parent.hosted.on('did-navigate-in-page', forgetPreview);
  }

  function detach(): void {
    close();
    attached?.hosted.off('did-start-navigation', forgetPreview);
    attached?.hosted.off('did-navigate-in-page', forgetPreview);
    attached = undefined;
  }

  async function open(path: string, offlineOnly: boolean): Promise<boolean> {
    const parent = attached;
    if (!available || !parent || !usable(parent) || (path !== '/' && !exactChapter(path))) return false;
    const opening = ++intent;
    const current = () => opening === intent && usable(parent);
    try {
      const scope = await authority.resolve();
      if (!current() || scope.state === 'unavailable' || (offlineOnly && scope.state !== 'offline')) return false;
      if (offlineOnly && path === '/' && (await store.list(scope.owner)).chapters.length === 0) return false;
      if (!(await authority.stillCurrent(scope)) || !current()) return false;
      watchExpiration(scope);
      if (!current()) return false;

      if (local && sameSession(local.scope, scope)) {
        const contents = local.view.webContents;
        const currentPath = offlineBookFrame(contents.getURL());
        if (offlineOnly && local.reconnecting && path === currentPath) {
          // Re-read the exact copy before restoring this history entry's scroll.
          local.reconnecting = false;
          contents.reload();
          parent.changed();
          return true;
        }
        if (!local.reconnecting && path === '/') {
          if (currentPath === '/') parent.changed();
          else void contents.loadURL(offlineBookOrigin + '/').catch(() => {});
          return true;
        }
      }

      close();
      if (!usable(parent)) return false;
      const view = new WebContentsView({
        webPreferences: {
          session: offlineSession,
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
          webviewTag: false,
          webSecurity: true,
          preload,
        },
      });
      const reader = { view, parent, scope, reconnecting: false };
      local = reader;
      const contents = view.webContents;
      const navigated = () => {
        if (local === reader && usable(parent)) parent.readerNavigated();
      };
      contents.on('did-navigate', navigated);
      contents.on('did-navigate-in-page', (_event, _url, mainFrame) => {
        if (mainFrame) navigated();
      });
      contents.on('did-start-navigation', forgetPreview);
      contents.on('did-navigate-in-page', forgetPreview);
      const failed = () => {
        if (local === reader) retire();
      };
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
      contents.on('will-attach-webview', (event) => event.preventDefault());
      contents.on('will-frame-navigate', (event) => {
        if (!event.isMainFrame || offlineBookFrame(event.url) === undefined) event.preventDefault();
      });
      contents.on('will-redirect', (event) => event.preventDefault());
      contents.on('render-process-gone', failed);
      contents.once('destroyed', failed);
      contents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
        if (mainFrame && code !== -3) failed();
      });
      parent.window.contentView.addChildView(view);
      parent.changed();
      void contents.loadURL(offlineBookOrigin + path).catch(failed);
      return true;
    } catch {
      return false;
    } finally {
      if (current()) finishRetry();
    }
  }

  return {
    available,
    hostedPreload,
    get localView() {
      return local?.reconnecting ? undefined : local?.view;
    },
    attach,
    detach,
    cancelOpen,
    leaveForWebsite,
    finishRetry,
    close,
    open,
    checkExpiration,
  };
}

function sameSession(left: ResolvedOfflineBookAuthority, right: ResolvedOfflineBookAuthority): boolean {
  return (
    left.owner.origin === right.owner.origin &&
    left.owner.account === right.owner.account &&
    left.fingerprint === right.fingerprint &&
    left.expiresAt === right.expiresAt
  );
}

function exactChapter(href: unknown): href is string {
  return isBookChapterCheckpoint(href) && href.length <= 1024;
}

function chapterArgument(args: unknown[]): string {
  const input = args[0];
  if (args.length === 1 && input && typeof input === 'object' && Object.keys(input).length === 1 && 'href' in input) {
    if (exactChapter(input.href)) return input.href;
  }
  throw new TypeError('An exact offline chapter link is required.');
}

function requireNoArguments(args: unknown[]): void {
  if (args.length !== 0) throw new TypeError('The offline Reader operation takes no arguments.');
}

async function readOffer(response: Response, url: string, signal: AbortSignal): Promise<unknown> {
  const contentType = response.headers.get('content-type')?.split(';', 1)[0]?.trim()?.toLowerCase();
  const cache = response.headers
    .get('cache-control')
    ?.toLowerCase()
    .split(',')
    .map((part) => part.trim());
  const length = response.headers.get('content-length');
  if (
    response.status !== 200 ||
    response.redirected ||
    (response.url && response.url !== url) ||
    contentType !== 'application/json' ||
    !cache?.includes('private') ||
    !cache.includes('no-store') ||
    (length !== null && (!/^\d+$/u.test(length) || Number(length) > maximumOfferBytes)) ||
    !response.body
  ) {
    void response.body?.cancel().catch(() => {});
    throw new Error('The Website did not offer this exact chapter for offline reading.');
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximumOfferBytes) throw new Error('The offline chapter is too large.');
      parts.push(value);
    }
    signal.throwIfAborted();
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts, bytes)));
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
