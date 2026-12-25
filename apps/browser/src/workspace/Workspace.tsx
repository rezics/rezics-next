import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { UpdateCheck, UpdatePrompt } from '@rezics/updater/react';
import { browserUpdates } from '../updates';
import { PlatformBar, platformSearchClass, phoneTabClass, shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import enginePin from '../../../../browser/chromium.pin?raw';
import {
  ArrowUpRight,
  Bot,
  Check,
  ChevronsUpDown,
  CircleUserRound,
  Clock3,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  Globe2,
  KeyRound,
  LayoutGrid,
  PanelsTopLeft,
  Pencil,
  Plus,
  Server,
  ServerCog,
  Star,
  Trash2,
  Unlink,
  Users,
  X,
} from 'lucide-react';
import { address, protocols } from '../remote/catalog';
import { Agents, useTasks } from './Agents';
import { SiteBatch } from './SiteBatch';
import { CommandBar, type Command } from './CommandBar';
import { Dialog } from './common';
import { Editors, type Editor } from './Editors';
import {
  addLocal,
  errorText,
  isLocal,
  isServer,
  openItem,
  openVault,
  selectSpace,
  siteLabel,
  type Item,
  type Run,
  type Site,
  type Workspace as Space,
} from './library';
import { Tabs, tabSite, useTabs } from './Tabs';
import { WorkspaceTransfer } from './WorkspaceTransfer';
import { requireGesture, trustedPage, workspacePage, type Direction } from '@rezics/browser-contract/workspace';
import { unfollow } from './shared';
import type { Shared } from './store';

const sections = [
  { title: 'Home', icon: LayoutGrid },
  { title: 'Tabs', icon: PanelsTopLeft },
  { title: 'Files', icon: Folder },
  { title: 'Servers', icon: Server },
  { title: 'Agents', icon: Bot },
] as const;

const icons = { site: Globe2, file: FileText, directory: Folder };
const resourceIcon = (item: Item) => (isServer(item) ? protocols[item.kind].icon : icons[item.kind]);
function detail(item: Item) {
  if (isLocal(item)) return item.kind === 'file' ? 'Local file' : 'Local folder';
  if (isServer(item)) return protocols[item.kind].title + ' · ' + address(item);
  return siteLabel(item.url);
}

function Resources({ items, edit, run }: { items: Item[]; edit: (editor: Editor) => void; run: Run }) {
  return (
    <ul className="rows">
      {items.map((item) => {
        const Icon = resourceIcon(item);
        const description = detail(item);
        const showDetail = item.kind !== 'site' || item.name !== description;
        const label = item.kind === 'site' && showDetail ? item.name + ' · ' + description : item.name;
        return (
          <ListRow key={item.id}>
            <Button variant="ghost" className="row-main" onClick={() => run(() => openItem(item))}>
              <span className={item.kind === 'site' ? 'tile max-sm:hidden' : 'tile'}>
                <Icon />
              </span>
              <span className="row-label">
                <bdi className={isLocal(item) ? 'local-name' : undefined}>{item.name}</bdi>
                {showDetail && (
                  <small className={item.kind === 'site' ? 'destination' : undefined}>{description}</small>
                )}
              </span>
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              className="ui-touch-target"
              title="Edit link"
              aria-label={'Edit ' + label}
              onClick={() =>
                edit(
                  isLocal(item)
                    ? { kind: 'local', item }
                    : isServer(item)
                      ? { kind: 'server', item }
                      : { kind: 'site', item },
                )
              }
            >
              <Pencil />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              className="ui-touch-target"
              title="Remove link"
              aria-label={'Remove ' + label}
              onClick={(event) => edit({ kind: 'remove', item, trigger: event.currentTarget })}
            >
              <Trash2 />
            </Button>
          </ListRow>
        );
      })}
    </ul>
  );
}

type Section = (typeof sections)[number]['title'];

function SharedList({ space, source }: { space: Space; source: Shared }) {
  const [opening, setOpening] = useState<Shared['items'][number]>();
  const [removing, setRemoving] = useState(false);
  return (
    <section>
      <div className="section-head">
        <h2>
          <bdi>{source.name}</bdi>
        </h2>
        <Button variant="destructive" className="ui-control" onClick={() => setRemoving(true)}>
          <Unlink />
          Stop following
        </Button>
      </div>
      <p className="shared-note">
        Read-only · Last change {new Date(source.updated).toLocaleString()}. Open and sync Vault to refresh.
      </p>
      {!source.items.length ? (
        <p role="status">Updates paused. Check the snapshot and resolve conflicts in Vault.</p>
      ) : (
        <ul className="rows">
          {source.items.map((item) => {
            const Icon = resourceIcon(item);
            return (
              <ListRow key={item.id}>
                <Button variant="ghost" className="row-main" onClick={() => setOpening(item)}>
                  <span className="tile">
                    <Icon />
                  </span>
                  <span className="row-label">
                    <bdi>{item.name}</bdi>
                    <small>{item.kind === 'site' ? item.url : detail(item)}</small>
                  </span>
                  <ArrowUpRight />
                </Button>
              </ListRow>
            );
          })}
        </ul>
      )}
      {opening && (
        <Dialog
          title="Open a shared destination?"
          label="Open in new tab"
          close={() => setOpening(undefined)}
          save={async (_, event) => {
            requireGesture(event, workspacePage);
            if (!source.items.some((item) => item.id === opening.id))
              throw new Error('This destination changed. Review it again.');
            await openItem(opening);
          }}
        >
          <p className="shared-destination">
            <bdi>{opening.kind === 'site' ? opening.url : detail(opening)}</bdi>
          </p>
          <p>
            {opening.kind === 'site'
              ? 'Opening this site uses your browser profile, including existing sign-ins.'
              : 'Review the connection details in the new tab before connecting.'}
          </p>
        </Dialog>
      )}
      {removing && (
        <Dialog
          title="Stop following?"
          label="Stop following"
          danger
          close={() => setRemoving(false)}
          save={(_, event) => {
            requireGesture(event, workspacePage);
            return unfollow(space.id, source.id);
          }}
        >
          <p>
            Remove <bdi>{source.name}</bdi> and its shared links from this workspace. Local links, open tabs and the
            note in Vault stay intact.
          </p>
        </Dialog>
      )}
    </section>
  );
}

function VaultIcon({ className }: { className?: string }) {
  return <RezicsMark product="vault" className={['size-5 shrink-0', className].filter(Boolean).join(' ')} />;
}

export function Workspace({
  space,
  spaces,
  openUpdates = false,
}: {
  space: Space;
  spaces: Space[];
  openUpdates?: boolean;
}) {
  const mobile = useIsMobile();
  const [view, setSection] = useState<Section | { question: string; source?: chrome.tabs.Tab }>(
    location.search === '?section=files' ? 'Files' : 'Home',
  );
  const section = typeof view === 'string' ? view : 'Agents';
  const [editor, edit] = useState<Editor>();
  const switcher = useRef<HTMLButtonElement>(null);
  const [picker, setPicker] = useState(false);
  const [updates, setUpdates] = useState(openUpdates);
  const [transfer, setTransfer] = useState<Direction>();
  const [error, setError] = useState('');
  const tabs = useTabs();
  const agents = useTasks(section === 'Agents');
  const { waiting } = agents;
  const sites = space.items.filter((item): item is Site => item.kind === 'site');
  const files = space.items.filter(isLocal);
  const servers = space.items.filter(isServer);

  useEffect(() => {
    document.title = (section === 'Home' ? 'New tab' : section) + ' · ' + space.name;
    window.scrollTo(0, 0);
  }, [section, space.name]);

  const run: Run = async (action) => {
    setError('');
    try {
      await action();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(errorText(e));
    }
  };
  const addFile: Command = {
    title: 'Open file',
    icon: FilePlus2,
    action: () =>
      run(() =>
        typeof showOpenFilePicker === 'function'
          ? addLocal(space.id, false)
          : chrome.tabs.create({ url: chrome.runtime.getURL('index.html#pick') }),
      ),
  };
  const addFolder: Command = {
    title: 'Open folder',
    icon: FolderOpen,
    action: () => run(() => addLocal(space.id, true)),
  };
  const addSite: Command = { title: 'Pin site', icon: Star, action: () => edit({ kind: 'site' }) };
  const addServer: Command = { title: 'Add server', icon: ServerCog, action: () => edit({ kind: 'server' }) };
  const fileCommands = typeof showDirectoryPicker === 'function' ? [addFile, addFolder] : [addFile];
  const shortcuts = [addSite, ...fileCommands, addServer];
  const vault: (Command & { label?: string; hideOnNarrow?: boolean })[] = [
    {
      title: 'Vault passwords',
      label: 'Passwords',
      detail: 'Password manager · Saved passwords',
      icon: VaultIcon,
      action: () => run(() => openVault('passwords')),
    },
    {
      title: 'Authenticator',
      label: 'Authenticator',
      hideOnNarrow: true,
      detail: 'Vault · Verification codes (TOTP)',
      icon: Clock3,
      action: () => run(() => openVault('authenticator')),
    },
    { title: 'REZICS Account', icon: CircleUserRound, action: () => run(() => openVault('account')) },
  ];
  const commands: Command[] = [
    ...shortcuts,
    { title: 'Switch workspace', icon: LayoutGrid, action: () => setPicker(true) },
    { title: 'Check for updates', icon: ArrowUpRight, action: () => setUpdates(true) },
    ...vault,
    ...sections.map(({ title, icon }) => ({ title, icon, action: () => setSection(title) })),
    ...tabs.tabs.map((tab) => {
      const url = tabSite(tab);
      return {
        title: tab.title || 'Tab ' + (tab.index + 1),
        effect: 'Switch to tab',
        icon: PanelsTopLeft,
        detail: url ? siteLabel(url) : 'Browser',
        address: url,
        action: () => run(() => chrome.tabs.update(tab.id, { active: true })),
      };
    }),
    ...space.items.map((item) => ({
      title: item.name,
      effect: item.kind === 'site' ? 'Open new tab' : undefined,
      icon: resourceIcon(item),
      detail: detail(item),
      address: item.kind === 'site' ? item.url.split(/[?#]/, 1)[0] : undefined,
      action: () => run(() => openItem(item)),
    })),
  ];

  function changeSpace(mode: 'create' | 'rename' | 'remove') {
    setPicker(false);
    edit({ kind: 'workspace', mode });
  }
  const quickButton = (item: Command) => (
    <Button variant="outline" className="ui-control" key={item.title} onClick={item.action}>
      <item.icon />
      {item.title}
    </Button>
  );

  const commandBar = (
    <CommandBar
      key={section}
      run={run}
      commands={commands}
      ask={section === 'Agents' ? undefined : (question) => setSection({ question })}
    />
  );
  return (
    <div className="shell">
      <UpdatePrompt target={browserUpdates} />
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background pt-[env(safe-area-inset-top)]">
        <PlatformBar
          actionsClassName="max-sm:gap-0"
          leading={
            <>
              <Button
                variant="ghost"
                size="icon"
                className="ui-touch-target max-sm:hidden"
                aria-label="REZICS Browser"
                onClick={() => setSection('Home')}
              >
                <RezicsMark product="browser" />
              </Button>
              <Button
                variant="ghost"
                className="ui-touch-target min-w-0 shrink max-sm:gap-1 max-sm:px-0 md:max-w-56"
                onClick={() => setPicker(true)}
                aria-haspopup="dialog"
                ref={switcher}
                title="Manage workspaces"
              >
                <span className="shrink-0 sm:hidden max-[360px]:[&_img]:size-5">
                  <RezicsMark product="browser" />
                </span>
                <bdi className="truncate">{space.name}</bdi>
                <ChevronsUpDown />
              </Button>
            </>
          }
          actions={
            <>
              {mobile && commandBar}
              {vault.map((item) => (
                <Button
                  variant="ghost"
                  key={item.title}
                  onClick={item.action}
                  size="icon"
                  className={
                    'ui-touch-target lg:w-auto lg:gap-1 lg:px-1.5' + (item.hideOnNarrow ? ' max-[380px]:hidden' : '')
                  }
                  title={item.title}
                  aria-label={item.title}
                >
                  <item.icon />
                  {item.label && <span className="hidden lg:inline">{item.label}</span>}
                </Button>
              ))}
            </>
          }
        >
          <div className={platformSearchClass + ' max-md:hidden'}>{!mobile && commandBar}</div>
        </PlatformBar>
      </header>
      <main className="work">
        <h1 className="sr-only">{section}</h1>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <nav
            className="flex gap-1 max-md:-mx-4 max-md:-mt-4 max-md:flex-[1_0_100%] max-md:gap-0 max-md:border-b max-md:p-1"
            aria-label="Workspace"
          >
            {sections.map(({ title, icon: Icon }) => {
              const count = title === 'Tabs' ? tabs.tabs.length : title === 'Agents' ? waiting : 0;
              return (
                <Button
                  variant="ghost"
                  className={mobile ? phoneTabClass + ' h-auto' : shellNavigationLinkClass}
                  key={title}
                  aria-current={section === title ? 'page' : undefined}
                  onClick={() => setSection(title)}
                >
                  <Icon />
                  {title}
                  {count > 0 && <span className="count">{count}</span>}
                </Button>
              );
            })}
          </nav>

          {section === 'Home' && <div className="actions shortcuts">{shortcuts.map(quickButton)}</div>}
        </div>

        {section === 'Home' && (
          <>
            {waiting > 0 && (
              <Button variant="secondary" className="notice ui-control" onClick={() => setSection('Agents')}>
                <Bot />
                {waiting} agent {waiting === 1 ? 'task needs' : 'tasks need'} review <ArrowUpRight />
              </Button>
            )}
            <section>
              <div className="section-head">
                <h2>Pinned sites</h2>
                <SiteBatch space={space} tabs={tabs.tabs} mode="open" />
              </div>
              {!sites.length ? (
                <p className="empty">Use the star beside an open tab to keep it here.</p>
              ) : (
                <Resources items={sites} edit={edit} run={run} />
              )}
            </section>
            {(files.length > 0 || servers.length > 0) && (
              <section>
                <div className="section-head">
                  <h2>Files &amp; servers</h2>
                </div>
                <Resources items={space.items.filter((i) => i.kind !== 'site')} edit={edit} run={run} />
              </section>
            )}
            {space.following?.map((source) => (
              <SharedList key={source.id} source={source} space={space} />
            ))}
          </>
        )}

        {(section === 'Home' || section === 'Tabs') && (
          <section>
            <div className="section-head">
              <h2>In this window</h2>
              <div className="actions">
                <small>{tabs.tabs.length} open</small>
                <SiteBatch space={space} tabs={tabs.tabs} mode="save" />
              </div>
            </div>
            <Tabs
              ask={(source) => setSection({ question: '', source })}
              state={tabs}
              run={run}
              addSite={(url, name) => edit({ kind: 'site', url, name })}
            />
          </section>
        )}

        {section === 'Files' && (
          <section>
            <div className="section-head">
              <h2>Local links</h2>
              <div className="actions">{fileCommands.map(quickButton)}</div>
            </div>
            {files.length ? (
              <Resources items={files} edit={edit} run={run} />
            ) : (
              <p className="empty">Open a local file{fileCommands.length > 1 && ' or folder'} in a read-only tab.</p>
            )}
          </section>
        )}

        {section === 'Servers' && (
          <section>
            <div className="section-head">
              <h2>Saved connections</h2>
              {quickButton(addServer)}
            </div>
            {servers.length ? (
              <Resources items={servers} edit={edit} run={run} />
            ) : (
              <p className="empty">Add a server and choose how to connect to it.</p>
            )}
          </section>
        )}

        {section === 'Agents' && (
          <Agents
            source={typeof view === 'string' ? undefined : view.source}
            state={agents}
            tabs={tabs.tabs}
            space={space}
            draft={typeof view === 'string' ? undefined : view.question}
          />
        )}
      </main>

      {error && (
        <div className="toast" role="alert">
          {error}
          <Button
            size="icon-sm"
            variant="ghost"
            className="ui-touch-target"
            aria-label="Dismiss error"
            onClick={() => setError('')}
          >
            <X />
          </Button>
        </div>
      )}

      {picker && (
        <Dialog title="Workspaces" close={() => setPicker(false)}>
          <div className="choices">
            {spaces.map((s) => (
              <Button
                variant={s.id === space.id ? 'secondary' : 'ghost'}
                type="button"
                key={s.id}
                aria-pressed={s.id === space.id}
                onClick={() => {
                  setPicker(false);
                  run(() => selectSpace(s.id));
                }}
              >
                <bdi>{s.name}</bdi>
                {s.id === space.id && <Check />}
              </Button>
            ))}
            <Button variant="ghost" type="button" onClick={() => changeSpace('create')}>
              <Plus />
              New workspace
            </Button>
          </div>
          {trustedPage(workspacePage) && (
            <div className="choices">
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  setPicker(false);
                  setTransfer('save');
                }}
              >
                <KeyRound />
                Save snapshot to Vault
              </Button>
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  setPicker(false);
                  setTransfer('update');
                }}
              >
                <Pencil />
                Update snapshot in Vault
              </Button>
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  setPicker(false);
                  setTransfer('import');
                }}
              >
                <LayoutGrid />
                Import snapshot from Vault
              </Button>
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  setPicker(false);
                  setSection('Home');
                  setTransfer('follow');
                }}
              >
                <Users />
                Follow a Vault snapshot
              </Button>
            </div>
          )}
          <footer className="actions">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setPicker(false);
                setUpdates(true);
              }}
            >
              About &amp; updates
            </Button>
            <Button variant="ghost" type="button" onClick={() => changeSpace('rename')}>
              <Pencil />
              Rename
            </Button>
            {spaces.length > 1 && (
              <Button type="button" variant="destructive" className="ui-control" onClick={() => changeSpace('remove')}>
                <Trash2 />
                Remove
              </Button>
            )}
          </footer>
        </Dialog>
      )}

      {updates && (
        <Dialog title="About & updates" close={() => setUpdates(false)}>
          <UpdateCheck
            target={browserUpdates}
            engine={`Chromium engine ${import.meta.env.VITE_REZICS_CHROMIUM_VERSION ?? enginePin.trim()}`}
          />
        </Dialog>
      )}
      {transfer && <WorkspaceTransfer space={space} direction={transfer} close={() => setTransfer(undefined)} />}
      {editor && (
        <Editors
          key={editor.kind}
          editor={editor}
          space={space}
          close={() => {
            edit(undefined);
            if (editor.kind === 'workspace') switcher.current?.focus();
            if (editor.kind === 'remove' && editor.trigger.isConnected) editor.trigger.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
