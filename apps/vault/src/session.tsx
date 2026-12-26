import { VaultOptions } from './references';
import { cn } from '@rezics/ui/utils';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { isTauri } from '@tauri-apps/api/core';
import { UpdatePrompt } from '@rezics/updater/react';
import { vaultUpdates } from './updates';
import {
  Clock3,
  Folder,
  FolderOpen,
  GitMerge,
  Star,
  Tags,
  ListFilter,
  History as Timeline,
  KeyRound,
  KeySquare,
  LockKeyhole,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react';
import type { Client, State } from '@rezics/vault';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Brand, Failure, Field, observeLifecycle, Prompt, useClient, useFieldError, useTask } from './ui';
import { Gate, SaveCode } from './onboarding';
import { SiteLogins, useSiteRequest, type SiteRequest } from './autofill';
import { BrowserWorkspace, workspaceDirection } from './browser-workspace';
import { useWorkspaceLinks } from './browser-workspace-links';
import { browserClient, updateVaultTitle } from './browser';
import { Access } from './access';
import { Browse, type Filter } from './browse';
import { VaultProfile, useProfileDestination } from './vault-profile';
import { EditorActivity, LockSoon, type EditorKind } from './editor-activity';
import type { LoginSelection } from './site-login-conflict';
import { LoginLibrary } from './login-library';
import { AuthenticatorPage } from './authenticator-page';
import { library, location as libraryLocation, pageFor } from './folders';
import { History } from './history';
import { PasswordNotice, Settings } from './settings';
import { WaitingForDevice, ContinueApproval } from './trusted';
import { recovery as words } from './messages';
import { EmergencyNotice } from './emergency';
import { access, automatic, items, text, timeline } from './messages';
import type { BackupStatus, StartBackups } from './backups';

export type Page = Filter | 'logins' | 'totp' | 'history' | 'access' | 'settings' | 'workspace';
type Created = { id: string; code: string };

function NewVault({ recover, close, done }: { recover: boolean; close: () => void; done: (created: Created) => void }) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const field = useFieldError();
  const identity = useProfileDestination('new-vault');
  const title = recover ? text.recoverUnsent : text.newVault;
  return (
    <Prompt title={title} description={recover ? text.recoverUnsentHelp : text.nameDetail} close={close}>
      <form
        className="grid gap-4"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get('name')).trim();
          if (!recover && !name) return field.reject(event.currentTarget, 'name', text.missingName);
          run(async () => {
            identity.check();
            done(await (recover ? client.recoverUnsent() : client.createVault(name)));
          });
        }}
      >
        {identity.destination}
        {identity.review}
        {!recover && (
          <Field label={text.name} name="name" problem={field.problem('name')} onChange={field.clear} required />
        )}
        <Failure message={error} />
        <Button type="submit" disabled={pending || identity.blocked}>
          {title}
        </Button>
      </form>
    </Prompt>
  );
}

type SessionOptions = {
  fillPlatform?: 'android' | 'desktop';
  initialPage?: Page;
  backups?: StartBackups;
  routing?: boolean;
};
function Manager({
  state,
  initialPage = 'all',
  fillPlatform = browserClient ? (/Android/i.test(navigator.userAgent) ? 'android' : 'desktop') : undefined,
  backups,
  routing,
  login,
  editing,
  interrupted,
  dismissInterruption,
}: SessionOptions & {
  state: State;
  login: SiteRequest;
  editing?: EditorKind;
  interrupted?: EditorKind | 'request';
  dismissInterruption: () => void;
}) {
  const client = useClient();
  const siteControls = !state.delegation && (import.meta.env.MODE === 'extension' || !!fillPlatform);
  const workspaceError = useWorkspaceLinks(client, state);
  const [backup, setBackup] = useState<BackupStatus | undefined | null>(backups ? null : undefined);
  useEffect(() => backups?.(client, setBackup), [client, backups, state.device]);
  const [vault, setVault] = useState('');
  const [codeFolder, setCodeFolder] = useState<string>();
  const [create, setCreate] = useState<'new' | 'recover'>();
  const direction = state.delegation ? undefined : workspaceDirection();
  const home = browserClient && routing ? 'logins' : 'all';
  const destination: Page = direction
    ? 'workspace'
    : routing && location.hash === '#authenticator'
      ? 'totp'
      : browserClient && routing && location.hash === '#sync'
        ? 'settings'
        : home;
  const [page, navigate] = useState<Page>(() => (routing || direction ? destination : initialPage));
  // Browser commands can retarget this tab while an editor owns an unsaved draft.
  // Follow the latest fragment when the editor closes. Lock still unmounts the manager.
  const [requested, request] = useState(false);
  useEffect(() => {
    if (!routing) return;
    const follow = () => request(true);
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [routing]);
  useLayoutEffect(() => {
    if (requested && !editing) {
      setCodeFolder(undefined);
      navigate(destination);
      request(false);
    }
  }, [requested, editing, destination]);
  function setPage(next: Page) {
    if (next !== 'totp') setCodeFolder(undefined);
    if (
      routing &&
      ((next === 'totp') !== (location.hash === '#authenticator') ||
        (direction && next !== 'workspace') ||
        (browserClient && location.hash === '#sync' && next !== 'settings'))
    ) {
      const url = new URL(location.href);
      url.hash = next === 'totp' ? 'authenticator' : next === 'settings' && initialPage === 'settings' ? 'sync' : '';
      window.history.pushState(null, '', url);
      if (browserClient) updateVaultTitle();
    }
    navigate(next);
  }
  const [created, setCreated] = useState<Created>();
  const { pending, error, run } = useTask();
  const view = state.vaults.find((v) => v.directory.id === vault) ?? state.vaults[0];
  const profile = state.profileId!;
  const lib = useMemo(() => view && library(view), [view]);
  const address = lib && libraryLocation(lib, page);
  const label = address?.label;
  const roots = lib
    ? [...lib.personal.labels.values()]
        .filter((row) => row.type === 'folder' && !lib.personal.places.get(row.item)?.folder)
        .sort((a, b) => a.title.localeCompare(b.title))
        .slice(0, 6)
    : [];
  const conflicts = lib ? lib.conflicts.size + lib.repairs.length : 0;
  const owner = !!view && view.directory.owner === profile;
  const nav: { id: Page; title: string; icon: typeof KeyRound }[] = [
    { id: 'all', title: items.all, icon: KeyRound },
    { id: 'favorites', title: 'Favorites', icon: Star },
    { id: 'folders', title: items.folders, icon: FolderOpen },
    { id: 'tags', title: items.tags, icon: Tags },
    { id: 'filters', title: 'Saved filters', icon: ListFilter },
    { id: 'conflicts', title: items.conflicts + (conflicts ? ' · ' + conflicts : ''), icon: GitMerge },
    { id: 'trash', title: items.trash, icon: Trash2 },
    { id: 'history', title: timeline.history, icon: Timeline },
  ];
  if (owner) nav.push({ id: 'access', title: access.manage, icon: Users });
  if (direction) nav.push({ id: 'workspace', title: 'Workspace snapshot', icon: FolderOpen });
  const section = address?.kind ? pageFor(address.kind, 'personal') : page;
  const current = nav.find((entry) => entry.id === section) ?? nav[0]!;
  const active: Page =
    page === 'logins' || page === 'settings' || page === 'totp' || label || address?.index ? page : current.id;
  const [selectedLogin, selectLogin] = useState<LoginSelection>();
  useLayoutEffect(() => {
    if (active !== 'logins') selectLogin(undefined);
  }, [active]);
  function switchVault(id: string) {
    setVault(id);
    if (active !== 'workspace') setPage('all');
  }
  if (created)
    return (
      <SaveCode
        code={created.code}
        recovery={false}
        name={state.vaults.find((v) => v.directory.id === created.id)?.name}
        done={() => setCreated(undefined)}
      />
    );
  return (
    <div className="vault-shell">
      {!browserClient && isTauri() && active !== 'settings' && <UpdatePrompt target={vaultUpdates} />}
      <header className="border-b px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Brand compact />
          <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">
            {!!state.unsent && (
              <Button variant="outline" onClick={() => setCreate('recover')}>
                {text.recoverUnsent}
              </Button>
            )}
            <VaultProfile state={state} settings={() => setPage('settings')} />
            {state.signedIn && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={text.sync}
                title={text.sync}
                className="ui-touch-target"
                disabled={pending || state.status === 'syncing'}
                onClick={() => run(() => client.sync())}
              >
                <RefreshCw className={state.status === 'syncing' ? 'motion-safe:animate-spin' : undefined} />
              </Button>
            )}
            <Button
              size="icon"
              variant={page === 'settings' ? 'secondary' : 'ghost'}
              aria-label={text.settings}
              title={text.settings}
              className="ui-touch-target"
              aria-pressed={page === 'settings'}
              onClick={() => setPage(page === 'settings' ? home : 'settings')}
            >
              <Settings2 />
            </Button>
            <Button
              variant="outline"
              className="ui-control max-sm:px-2"
              title={isTauri() ? text.lock : 'Lock all Vault tabs in this browser profile'}
              onClick={() => void client.lock('profile')}
            >
              <LockKeyhole />
              <span className="max-sm:sr-only">{text.lock}</span>
            </Button>
          </div>
        </div>
        <Failure message={state.error || error || workspaceError} />
        {backup?.error && page !== 'settings' && (
          <Button
            variant="outline"
            className="mt-2"
            onClick={() => {
              flushSync(() => setPage('settings'));
              document.getElementById('automatic-backups')?.focus();
            }}
          >
            {automatic.attention}
          </Button>
        )}
        {routing && !state.delegation && <ContinueApproval state={state} />}
        {state.passwordChange && <PasswordNotice state={state} />}
        {!!state.recovery?.requests.length && state.enrolled && (
          <Button
            variant="outline"
            className="mt-2"
            onClick={() => {
              flushSync(() => setPage('settings'));
              document.getElementById('trusted-devices')?.focus();
            }}
          >
            {words.request}
          </Button>
        )}
        {state.delegation && (
          <p className="mt-2 text-sm">
            {words.delegated} · {words.signed}
          </p>
        )}
        <EmergencyNotice state={state} settings={() => setPage('settings')} />
        {interrupted && (interrupted !== 'request' || !login.site) && (
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-muted p-3">
            <div role="status" className="min-w-0 flex-1 basis-64">
              {interrupted !== 'request' && (
                <>
                  <p className="font-semibold">Vault locked while you were editing.</p>
                  <p>Unsaved changes were cleared. Check the saved version before trying again.</p>
                </>
              )}
              {(interrupted === 'site' || interrupted === 'request') && !login.site && (
                <p>The website request ended. Open Vault from the website again to fill a login.</p>
              )}
            </div>
            {view && active !== 'logins' && interrupted !== 'item' && (
              <Button
                variant="outline"
                onClick={() => {
                  setPage('logins');
                  dismissInterruption();
                }}
              >
                Open logins
              </Button>
            )}
            <Button variant="ghost" onClick={dismissInterruption}>
              Dismiss notice
            </Button>
          </div>
        )}
        <SiteLogins
          state={state}
          view={view}
          createVault={() => setCreate('new')}
          {...login}
          openConflict={
            editing
              ? undefined
              : (target) => {
                  setVault(target.vault);
                  selectLogin(target);
                  setPage('logins');
                }
          }
        />
      </header>
      <div className={cn('grid min-h-0 min-w-0', view && 'lg:grid-cols-[15.5rem_minmax(0,1fr)]')}>
        {view && (
          <aside className="flex min-w-0 items-center gap-2 border-b bg-muted/40 px-3 py-2 lg:block lg:overflow-y-auto lg:border-r lg:border-b-0 lg:py-4">
            <Button
              variant={active === 'logins' ? 'secondary' : 'ghost'}
              className="ui-control hidden min-w-0 w-full justify-start gap-3 rounded-lg text-left lg:flex"
              aria-current={active === 'logins' ? 'page' : undefined}
              onClick={() => setPage('logins')}
            >
              <KeySquare />
              Logins
            </Button>
            <Button
              variant={active === 'totp' ? 'secondary' : 'ghost'}
              className="ui-control hidden min-w-0 w-full justify-start gap-3 rounded-lg text-left lg:flex"
              aria-current={active === 'totp' ? 'page' : undefined}
              onClick={() => setPage('totp')}
            >
              <Clock3 className="text-brand" />
              {items.otp}
            </Button>
            <NativeSelect
              className="min-w-0 flex-1 lg:hidden"
              aria-label={text.section}
              value={section === page ? active : section}
              onChange={(event) => setPage(event.target.value as Page)}
            >
              <option value="logins">Logins</option>
              <option value="totp">{items.otp}</option>
              {nav.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id === 'access' ? access.short : item.title}
                </option>
              ))}
              <option value="settings">{text.settings}</option>
            </NativeSelect>
            <div
              className={
                active === 'totp' || active === 'logins'
                  ? 'mt-3 hidden items-center gap-2 border-t pt-4 lg:flex'
                  : 'flex min-w-0 flex-1 items-center gap-2 lg:mt-3 lg:border-t lg:pt-4'
              }
            >
              <NativeSelect
                aria-label={text.vault}
                value={view.directory.id}
                className="min-w-0 flex-1"
                onChange={(event) => switchVault(event.target.value)}
              >
                <VaultOptions views={state.vaults} />
              </NativeSelect>
              <Button
                size="icon"
                variant="outline"
                className="ui-touch-target"
                aria-label={text.newVault}
                title={text.newVault}
                onClick={() => setCreate('new')}
              >
                <Plus />
              </Button>
            </div>
            <nav aria-label={text.section} className="flex items-center gap-1 lg:block">
              {active === 'logins' && (
                <Button className="ui-control lg:hidden" variant="ghost" onClick={() => setPage('all')}>
                  <KeyRound />
                  {items.all}
                </Button>
              )}
              <Button
                size="icon"
                variant="ghost"
                className={cn('ui-touch-target lg:hidden', active !== 'totp' && 'max-[370px]:hidden')}
                aria-label={active === 'totp' ? items.all : items.otp}
                title={active === 'totp' ? items.all : items.otp}
                onClick={() => setPage(active === 'totp' ? 'all' : 'totp')}
              >
                {active === 'totp' ? <KeyRound /> : <Clock3 className="text-brand" />}
              </Button>
              <div className="mt-3 hidden gap-1 lg:grid">
                {nav.map(({ id, title, icon: Icon }) => (
                  <Button
                    key={id}
                    variant={section === id && !label ? 'secondary' : 'ghost'}
                    aria-current={section === id && !label ? 'page' : undefined}
                    className="ui-control min-w-0 justify-start gap-3 rounded-lg text-left"
                    onClick={() => setPage(id)}
                  >
                    <Icon />
                    <span className="truncate">{title}</span>
                  </Button>
                ))}
                {!!roots.length && (
                  <div className="mt-3 grid gap-1 border-t pt-3">
                    {roots.map(
                      (entry) =>
                        entry && (
                          <Button
                            key={entry.item}
                            variant={entry.item === label?.item ? 'secondary' : 'ghost'}
                            className="ui-control h-auto min-w-0 justify-start gap-3 rounded-lg text-left"
                            aria-current={entry.item === label?.item ? 'page' : undefined}
                            onClick={() => setPage(`folder:${entry.item}`)}
                          >
                            <Folder className="text-muted-foreground" />
                            <span className="grid min-w-0">
                              <span className="truncate">{entry.title}</span>
                              {lib?.labels.personal.has(entry.item) && (
                                <bdi className="font-mono text-xs text-muted-foreground">
                                  {lib.labels.personal.get(entry.item)}
                                </bdi>
                              )}
                            </span>
                          </Button>
                        ),
                    )}
                  </div>
                )}
              </div>
            </nav>
          </aside>
        )}
        <main
          key={active === 'totp' || active === 'logins' ? active : view?.directory.id}
          className="min-h-0 min-w-0 lg:overflow-y-auto"
        >
          {active === 'settings' ? (
            <Settings siteControls={siteControls} state={state} openVault={switchVault} backupStatus={backup} />
          ) : !view && state.signedIn && !state.lastSync ? (
            <EmptyState
              title={state.status === 'syncing' ? text.initialSync : text.awaitingSync}
              description={text.syncDetail}
              icon={<RefreshCw className={state.status === 'syncing' ? 'motion-safe:animate-spin' : undefined} />}
              headingLevel={1}
              role="status"
              busy={state.status === 'syncing'}
              actions={
                state.status !== 'syncing' && (
                  <Button disabled={pending} onClick={() => run(() => client.sync())}>
                    {text.resumeSync}
                  </Button>
                )
              }
            />
          ) : !view ? (
            <EmptyState
              title={text.empty}
              description={text.emptyDetail}
              headingLevel={1}
              icon={<KeyRound />}
              actions={
                <Button onClick={() => setCreate('new')}>
                  <Plus />
                  {text.newVault}
                </Button>
              }
            />
          ) : active === 'logins' ? (
            <LoginLibrary
              selected={selectedLogin}
              select={selectLogin}
              fillPlatform={login.site ? undefined : fillPlatform}
              siteControls={siteControls}
              requestSite={login.site}
              state={state}
              current={view}
              selectVault={setVault}
              createVault={() => setCreate('new')}
            />
          ) : active === 'totp' ? (
            <AuthenticatorPage
              initialFolder={codeFolder}
              vaults={state.vaults}
              profile={profile}
              preferred={view.directory.id}
              selectVault={setVault}
            />
          ) : active === 'workspace' ? (
            direction && (
              <BrowserWorkspace
                key={view.directory.id + '/' + view.directory.epoch + '/' + direction}
                view={view}
                profile={profile}
                direction={direction}
                close={() => setPage('all')}
              />
            )
          ) : active === 'history' ? (
            <History
              key={view.directory.id + '/' + view.directory.epoch}
              view={view}
              profile={profile}
              devices={state.devices}
            />
          ) : active === 'access' ? (
            <Access view={view} connected={state.signedIn} />
          ) : (
            <Browse
              key={active}
              filter={active}
              view={view}
              profile={profile}
              title={label?.title ?? current.title}
              lib={lib!}
              navigate={setPage}
              showCodes={(folder, scope) => {
                setCodeFolder(view.directory.id + '/' + scope + '/' + folder);
                setPage('totp');
              }}
            />
          )}
        </main>
      </div>
      {create && (
        <NewVault
          recover={create === 'recover'}
          close={() => setCreate(undefined)}
          done={({ id, code }) => {
            setCreated({ id, code });
            setCreate(undefined);
            if (active === 'totp' || active === 'logins') {
              setVault(id);
              setCodeFolder(undefined);
            } else switchVault(id);
          }}
        />
      )}
    </div>
  );
}

const idleLimit = 5 * 60 * 1000;
const warningWindow = 60 * 1000;

function useIdleLock(client: Client, locked: boolean, dismissLogin: () => void) {
  const [soon, warn] = useState(false);
  const [gate, resetGate] = useState(0);
  const interrupt = useEffectEvent((leaving: boolean) => {
    // A second lock signal can arrive while someone is typing on the locked screen.
    // In that case there is no unlocked-to-locked transition to clear the request.
    if (client.snapshot().locked) {
      resetGate((id) => id + 1);
      dismissLogin();
    }
    void client.lock(leaving ? 'page' : undefined);
  });
  useLayoutEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    const root = document.documentElement;
    let deadline = Date.now() + idleLimit;
    let timer: ReturnType<typeof setTimeout>;
    let warning = false;
    warn(false);

    function lock() {
      // lock() publishes its empty, locked snapshot before awaiting native key disposal.
      if (!client.snapshot().locked) flushSync(() => void client.lock());
    }
    function check() {
      if (locked || Date.now() < deadline) return false;
      lock();
      return true;
    }
    function tick() {
      clearTimeout(timer);
      if (locked || check()) return;
      const remaining = deadline - Date.now();
      warning = remaining <= warningWindow;
      warn(warning);
      timer = setTimeout(tick, warning ? remaining : remaining - warningWindow);
    }
    function suspend() {
      root.setAttribute('data-vault-covered', '');
    }
    function resume() {
      tick();
      root.removeAttribute('data-vault-covered');
    }
    function activity(event: Event) {
      if (document.hidden || !event.isTrusted) return;
      if (root.hasAttribute('data-vault-covered')) {
        // A transient system prompt can interrupt a WebView without a matching foreground event.
        if (event.type === 'keydown' || event.type === 'pointerdown') {
          event.preventDefault();
          event.stopImmediatePropagation();
          window.dispatchEvent(new Event('vault:resume'));
        }
        return;
      }
      if (check()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else if (!locked) {
        deadline = Date.now() + idleLimit;
        // Keep the target still until click. Removing the warning on pointerdown
        // moves the pressed button away before pointerup can activate it.
        if (warning && event.type !== 'pointerdown') {
          if (event.type === 'pointerup') {
            clearTimeout(timer);
            timer = setTimeout(tick, 400); // A drag can end without a click.
          } else tick();
        }
      }
    }

    if (!locked) timer = setTimeout(tick, idleLimit - warningWindow);
    observeLifecycle(signal, suspend, resume);
    window.addEventListener('pagehide', () => flushSync(() => interrupt(true)), { signal });
    // Native hosts distinguish screen lock from an app switch for pairing.
    // Browsers may deliver only a visibility change when the device locks.
    window.addEventListener('vault:device-lock', () => flushSync(() => interrupt(false)), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!isTauri() && document.hidden && client.snapshot().deviceLock) lock();
      },
      { signal },
    );
    // Layout changes and focus restoration can scroll a dialog without user input.
    for (const name of ['keydown', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'input', 'wheel']) {
      document.addEventListener(name, activity, { capture: true, signal });
    }
    return () => {
      listeners.abort();
      clearTimeout(timer);
    };
  }, [client, locked]);
  return { soon, gate };
}

export function Session(options: SessionOptions) {
  const login = useSiteRequest();
  return <VaultSession login={login} {...options} />;
}

export function VaultSession({ login, ...options }: SessionOptions & { login: SiteRequest }) {
  const client = useClient();
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  const [recovery, setRecovery] = useState('');
  const { soon, gate } = useIdleLock(client, state.locked, login.dismiss);
  const [editing, setEditing] = useState<EditorKind>();
  const [interrupted, setInterrupted] = useState<EditorKind | 'request'>();
  useEffect(() => {
    if (!state.locked && (editing || login.site)) setInterrupted(undefined);
  }, [editing, login.site, state.locked]);
  const endSession = useEffectEvent((sameProfile: boolean) => {
    setRecovery('');
    setEditing(undefined);
    // Keep only a generic interruption category in this mounted session.
    setInterrupted(sameProfile ? (editing ?? (login.site ? 'request' : undefined)) : undefined);
    login.dismiss();
  });
  const dismissLogin = useEffectEvent(login.dismiss);
  // Both code reviews temporarily replace the manager. Keep the original deadline
  // and revoke on a real session boundary, even between two batched renders.
  useLayoutEffect(() => {
    let { locked, profileId, device, delegation, profileLocks } = client.snapshot();
    const stop = client.subscribe(() => {
      const next = client.snapshot();
      const changed =
        profileId && (profileId !== next.profileId || device !== next.device || delegation !== next.delegation);
      if (changed || (!locked && next.locked)) endSession(!!profileId && !changed);
      else if (profileLocks !== next.profileLocks) dismissLogin();
      profileLocks = next.profileLocks;
      device = next.device;
      delegation = next.delegation;
      locked = next.locked;
      profileId = next.profileId;
    });
    return () => {
      stop();
      dismissLogin();
    };
  }, [client]);
  useEffect(() => {
    if (state.locked) setRecovery('');
  }, [state.locked]);
  if (state.assistance) return <WaitingForDevice request={state.assistance} />;
  if (state.locked || !state.profileId)
    return (
      <Gate
        key={gate + '/' + state.selection + '/' + state.profileLocks}
        profileId={state.profileId}
        trusted={!!state.enrolled && !state.approvalByDevice && !state.delegation}
        assistServer={!state.delegation ? state.server : undefined}
        approved={state.signedIn && !state.lastSync}
        refreshServer={state.refreshServer}
        onCode={setRecovery}
        pendingLogin={!!login.site}
      />
    );
  if (recovery) return <SaveCode code={recovery} recovery done={() => setRecovery('')} />;
  return (
    <EditorActivity value={setEditing}>
      <LockSoon value={soon}>
        <Manager
          key={JSON.stringify([state.profileId, state.device, state.delegation])}
          login={login}
          state={state}
          editing={editing}
          interrupted={interrupted}
          dismissInterruption={() => setInterrupted(undefined)}
          {...options}
        />
      </LockSoon>
    </EditorActivity>
  );
}
