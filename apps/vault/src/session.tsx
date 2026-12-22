import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import {
  Clock3,
  Folder,
  FolderOpen,
  GitMerge,
  History as Timeline,
  KeyRound,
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
import { Brand, Failure, Field, observeLifecycle, Prompt, useClient, useTask } from './ui';
import { Gate, SaveCode } from './onboarding';
import { Autofill } from './autofill';
import { BrowserWorkspace, workspaceDirection } from './browser-workspace';
import { Access } from './access';
import { Browse, type Filter } from './browse';
import { History } from './history';
import { PasswordNotice, Settings } from './settings';
import { WaitingForDevice } from './trusted';
import { recovery as words } from './messages';
import { EmergencyNotice } from './emergency';
import { group } from './model';
import { access, automatic, items, syncLabel, text, timeline } from './messages';
import type { BackupStatus, StartBackups } from './backups';

export type Page = Filter | 'history' | 'access' | 'settings' | 'workspace';
type Created = { id: string; code: string };

function NewVault({ recover, close, done }: { recover: boolean; close: () => void; done: (created: Created) => void }) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const title = recover ? text.recoverUnsent : text.newVault;
  return (
    <Prompt title={title} description={recover ? text.recoverUnsentHelp : text.nameDetail} close={close}>
      <form
        className="grid gap-4"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get('name')).trim();
          run(async () => done(await (recover ? client.recoverUnsent() : client.createVault(name))));
        }}
      >
        {!recover && <Field label={text.name} name="name" required />}
        <Failure message={error} />
        <Button type="submit" disabled={pending}>
          {title}
        </Button>
      </form>
    </Prompt>
  );
}

function Manager({ state, initialPage, backups }: { state: State; initialPage: Page; backups?: StartBackups }) {
  const client = useClient();
  const [backup, setBackup] = useState<BackupStatus | undefined | null>(backups ? null : undefined);
  useEffect(() => backups?.(client, setBackup), [client, backups, state.device]);
  const [vault, setVault] = useState('');
  const [create, setCreate] = useState<'new' | 'recover'>();
  const direction = state.delegation ? undefined : workspaceDirection();
  const [page, setPage] = useState<Page>(direction ? 'workspace' : initialPage);
  const [code, setCode] = useState('');
  const { pending, error, run } = useTask();
  const view = state.vaults.find((v) => v.directory.id === vault) ?? state.vaults[0];
  const profile = state.profileId!;
  const heads = group(view?.heads ?? []);
  const folders = [...heads.values()].flatMap((rows) => {
    const folder = rows.find((row) => !row.deleted && row.value.kind === 'folder');
    return folder ? [folder] : [];
  });
  const conflicts = [...heads.values()].filter((rows) => rows.length > 1).length;
  const owner = !!view && view.directory.owner === profile;
  const nav: { id: Page; title: string; icon: typeof KeyRound }[] = [
    { id: 'all', title: items.all, icon: KeyRound },
    { id: 'totp', title: items.otp, icon: Clock3 },
    { id: 'conflicts', title: items.conflicts + (conflicts ? ' · ' + conflicts : ''), icon: GitMerge },
    { id: 'trash', title: items.trash, icon: Trash2 },
    { id: 'history', title: timeline.history, icon: Timeline },
    { id: 'folders', title: items.folders, icon: FolderOpen },
  ];
  if (owner) nav.splice(5, 0, { id: 'access', title: access.manage, icon: Users });
  for (const f of folders) nav.push({ id: `folder:${f.item}`, title: f.value.title, icon: Folder });
  if (direction) nav.push({ id: 'workspace', title: 'Workspace snapshot', icon: FolderOpen });
  const current = nav.find((entry) => entry.id === page) ?? nav[0]!;
  const active = page === 'settings' ? page : current.id;
  function switchVault(id: string) {
    setVault(id);
    if (active !== 'workspace') setPage('all');
  }
  if (code) return <SaveCode code={code} recovery={false} done={() => setCode('')} />;
  return (
    <div className="vault-shell">
      <header className="border-b px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Brand />
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {!!state.unsent && (
              <Button variant="outline" onClick={() => setCreate('recover')}>
                {text.recoverUnsent}
              </Button>
            )}
            <span role="status" className="text-xs text-muted-foreground">
              {state.transfer
                ? (state.transfer.phase === 'download' ? text.download : text.upload) +
                  ' · ' +
                  (state.transfer.completed + 1).toLocaleString() +
                  ' / ' +
                  state.transfer.total.toLocaleString()
                : syncLabel(state)}
              {!state.transfer && state.pending > 0 && ' · ' + state.pending.toLocaleString()}
            </span>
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
              onClick={() => setPage(page === 'settings' ? 'all' : 'settings')}
            >
              <Settings2 />
            </Button>
            <Button variant="outline" className="ui-control" onClick={() => void client.lock()}>
              <LockKeyhole />
              {text.lock}
            </Button>
          </div>
        </div>
        <Failure message={state.error || error} />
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
        <Autofill state={state} />
      </header>
      <div className="grid min-h-0 min-w-0 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="min-w-0 border-b bg-muted/40 p-3 lg:overflow-y-auto lg:border-r lg:border-b-0">
          <div className="flex items-center gap-2">
            {view && (
              <NativeSelect
                aria-label={text.vault}
                value={view.directory.id}
                className="min-w-0 flex-1"
                onChange={(event) => switchVault(event.target.value)}
              >
                {state.vaults.map((v) => (
                  <option key={v.directory.id} value={v.directory.id}>
                    {v.name}
                  </option>
                ))}
              </NativeSelect>
            )}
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
          {view && (
            <nav aria-label={text.section} className="mt-3">
              <NativeSelect
                className="w-full lg:hidden"
                aria-label={text.section}
                value={active}
                onChange={(event) => setPage(event.target.value as Page)}
              >
                {nav.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
                <option value="settings">{text.settings}</option>
              </NativeSelect>
              <div className="hidden gap-1 lg:grid">
                {nav.map(({ id, title, icon: Icon }) => (
                  <Button
                    key={id}
                    variant={active === id ? 'secondary' : 'ghost'}
                    aria-current={active === id ? 'page' : undefined}
                    className="ui-control min-w-0 justify-start rounded-md text-left"
                    onClick={() => setPage(id)}
                  >
                    <Icon className={id.startsWith('folder:') ? 'ml-3' : undefined} />
                    <span className="truncate">{title}</span>
                  </Button>
                ))}
              </div>
            </nav>
          )}
        </aside>
        <main key={view?.directory.id} className="min-h-0 min-w-0 lg:overflow-y-auto">
          {active === 'settings' ? (
            <Settings state={state} openVault={switchVault} backupStatus={backup} />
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
              headingLevel={1}
              icon={<KeyRound />}
              actions={
                <Button onClick={() => setCreate('new')}>
                  <Plus />
                  {text.newVault}
                </Button>
              }
            />
          ) : active === 'workspace' ? (
            direction && <BrowserWorkspace view={view} profile={profile} direction={direction} close={() => setPage('all')} />
          ) : active === 'history' ? (
            <History view={view} profile={profile} devices={state.devices} />
          ) : active === 'access' ? (
            <Access view={view} connected={state.signedIn} />
          ) : (
            <Browse key={active} filter={active} view={view} profile={profile} title={current.title} />
          )}
        </main>
      </div>
      {create && (
        <NewVault
          recover={create === 'recover'}
          close={() => setCreate(undefined)}
          done={({ id, code }) => {
            setCode(code);
            setCreate(undefined);
            switchVault(id);
          }}
        />
      )}
    </div>
  );
}

const idleLimit = 5 * 60 * 1000;

function useIdleLock(client: Client, locked: boolean) {
  useLayoutEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    const root = document.documentElement;
    let deadline = Date.now() + idleLimit;
    let timer: ReturnType<typeof setTimeout>;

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
      if (!check()) timer = setTimeout(tick, deadline - Date.now());
    }
    function suspend() {
      root.setAttribute('data-vault-covered', '');
    }
    function resume() {
      check();
      root.removeAttribute('data-vault-covered');
    }
    function activity(event: Event) {
      if (document.hidden) return;
      if (root.hasAttribute('data-vault-covered')) {
        // A transient system prompt can interrupt a WebView without a matching foreground event.
        if (event.isTrusted && event.type !== 'scroll') {
          event.preventDefault();
          event.stopImmediatePropagation();
          window.dispatchEvent(new Event('vault:resume'));
        }
        return;
      }
      if (check()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else deadline = Date.now() + idleLimit;
    }

    if (!locked) timer = setTimeout(tick, idleLimit);
    observeLifecycle(signal, suspend, resume);
    window.addEventListener('pagehide', lock, { signal });
    for (const name of ['keydown', 'pointerdown', 'scroll']) {
      document.addEventListener(name, activity, { capture: true, signal });
    }
    return () => {
      listeners.abort();
      clearTimeout(timer);
    };
  }, [client, locked]);
}

export function Session({ initialPage = 'all', backups }: { initialPage?: Page; backups?: StartBackups }) {
  const client = useClient();
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  const [recovery, setRecovery] = useState('');
  useIdleLock(client, state.locked);
  useEffect(() => {
    if (state.locked) setRecovery('');
  }, [state.locked]);
  if (state.assistance) return <WaitingForDevice request={state.assistance} />;
  if (state.locked || !state.profileId)
    return (
      <Gate
        profileId={state.profileId}
        trusted={!!state.enrolled && !state.delegation}
        assistServer={!state.delegation ? state.server : undefined}
        approved={state.signedIn && !state.lastSync}
        refreshServer={state.refreshServer}
        onCode={setRecovery}
      />
    );
  if (recovery) return <SaveCode code={recovery} recovery done={() => setRecovery('')} />;
  return <Manager key={state.profileId} state={state} initialPage={initialPage} backups={backups} />;
}
