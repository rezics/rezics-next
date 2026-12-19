import { useEffect, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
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
import { createClient, type Client, type State } from '@rezics/vault';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Brand, ClientContext, Failure, Field, Prompt, statuses, useClient, useTask } from './ui';
import { Center, Gate, SaveCode } from './onboarding';
import { Autofill } from './autofill';
import { Access } from './access';
import { Browse, type Filter } from './browse';
import { History } from './history';
import { Settings } from './settings';
import { group } from './model';
import { access, items, security, text, timeline } from './messages';
import './styles.css';

type Page = Filter | 'history' | 'access' | 'settings';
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

function Manager({ state }: { state: State }) {
  const client = useClient();
  const [vault, setVault] = useState('');
  const [create, setCreate] = useState<'new' | 'recover'>();
  const [page, setPage] = useState<Page>('all');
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
  const current = nav.find((entry) => entry.id === page) ?? nav[0]!;
  const active = page === 'settings' ? page : current.id;
  function switchVault(id: string) {
    setVault(id);
    setPage('all');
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
                : statuses[state.status]}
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
            <Settings state={state} />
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

function Session() {
  const client = useClient();
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  const [recovery, setRecovery] = useState('');
  useEffect(() => {
    if (state.locked) {
      setRecovery('');
      return;
    }
    let lastActive = Date.now();
    const lock = () => void client.lock();
    const check = () => {
      if (Date.now() - lastActive >= 5 * 60 * 1000) lock();
    };
    const activity = () => {
      check();
      lastActive = Date.now();
    };
    const interval = window.setInterval(check, 10000);
    window.addEventListener('pagehide', lock);
    document.addEventListener('visibilitychange', check);
    document.addEventListener('keydown', activity);
    document.addEventListener('pointerdown', activity);
    document.addEventListener('scroll', activity, true);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', lock);
      document.removeEventListener('visibilitychange', check);
      document.removeEventListener('keydown', activity);
      document.removeEventListener('pointerdown', activity);
      document.removeEventListener('scroll', activity, true);
    };
  }, [client, state.locked]);
  if (state.locked || !state.profileId)
    return <Gate key={state.profileId ?? 'empty'} existing={!!state.profileId} onCode={setRecovery} />;
  if (recovery) return <SaveCode code={recovery} recovery done={() => setRecovery('')} />;
  return <Manager key={state.profileId} state={state} />;
}

function App() {
  const [client, setClient] = useState<Client>();
  const [error, setError] = useState(false);
  const [offlineError, setOfflineError] = useState(false);
  useEffect(() => {
    void createClient().then(setClient, () => setError(true));
    if (import.meta.env.PROD && import.meta.env.MODE !== 'extension' && !isTauri() && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('./sw.js').catch(() => setOfflineError(true));
    }
  }, []);
  if (error)
    return (
      <Center>
        <Failure message={text.unavailable} />
        <Button onClick={() => location.reload()}>{text.retry}</Button>
      </Center>
    );
  if (!client)
    return (
      <Center>
        <p role="status">{text.loading}</p>
      </Center>
    );
  return (
    <ClientContext value={client}>
      {offlineError && <Failure message={security.offline} />}
      <Session />
    </ClientContext>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
