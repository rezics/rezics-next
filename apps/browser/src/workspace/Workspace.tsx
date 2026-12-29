import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { UpdateCheck, UpdatePrompt } from '@rezics/updater/react';
import { browserUpdates } from '../updates';
import { PlatformBar, platformSearchClass, phoneTabClass, shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { ListRow } from '@rezics/ui/list-row';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import enginePin from '../../../../browser/chromium.pin?raw';
import {
  ArrowUpRight,
  Bot,
  Check,
  ChevronsUpDown,
  CircleUserRound,
  Columns2,
  NotebookPen,
  Clock3,
  FilePlus2,
  Folder,
  FolderOpen,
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
import { resourceIcon, Resources } from './Resources';
import { destinations } from './destinations';
import { Layouts, RestoreLayout, SplitDialog } from './Layouts';
import { SiteSets } from './SiteSets';
import { supportsSplit } from './pairing';
import { Notes } from './Notes';
import { NewNoteDrafts } from './NewNote';
import { AccountEntry, useShelf, WorkspaceAccount } from './WorkspaceAccount';
import { createWorkspaceTab } from './tabMembership';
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
  describeLink,
  type Run,
  type Workspace as Space,
} from './library';
import { Tabs, useTabs } from './Tabs';
import { WorkspaceTransfer } from './WorkspaceTransfer';
import { requireGesture, trustedPage, workspacePage, type Direction } from '@rezics/browser-contract/workspace';
import { unfollow } from './shared';
import type { Layout, Shared } from './store';

const sections = [
  { title: 'Home', icon: LayoutGrid },
  { title: 'Tabs', icon: PanelsTopLeft },
  { title: 'Files', icon: Folder },
  { title: 'Servers', icon: Server },
  { title: 'Knowledge', icon: NotebookPen },
  { title: 'Agents', icon: Bot },
] as const;

type Section = (typeof sections)[number]['title'];

function sectionLabel(section: Section) {
  return section === 'Knowledge' ? 'Notes' : section;
}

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
                    <small>{item.kind === 'site' ? item.url : describeLink(item)}</small>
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
            await openItem(opening, space.id);
          }}
        >
          <p className="shared-destination">
            <bdi>{opening.kind === 'site' ? opening.url : describeLink(opening)}</bdi>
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

interface WorkspaceProps {
  space: Space;
  spaces: Space[];
  openUpdates?: boolean;
}

// Preserve the last section in this page only. Key all dialogs and active reviews
// to a single workspace so a switch can never retarget a confirmation.
export function Workspace(props: WorkspaceProps) {
  const [sections] = useState(() => new Map<string, Section>());
  const [noteReview, setNoteReview] = useState<string>();
  useEffect(() => {
    for (const id of sections.keys()) if (!props.spaces.some((space) => space.id === id)) sections.delete(id);
  }, [props.spaces, sections]);
  return (
    <WorkspaceAccount>
      <NewNoteDrafts space={props.space} spaces={props.spaces}>
        <SpaceView
          key={props.space.id}
          {...props}
          visited={sections}
          noteReview={noteReview}
          onNoteReview={setNoteReview}
        />
      </NewNoteDrafts>
    </WorkspaceAccount>
  );
}

function SpaceView({
  space,
  spaces,
  openUpdates = false,
  visited,
  noteReview,
  onNoteReview,
}: WorkspaceProps & { visited: Map<string, Section>; noteReview?: string; onNoteReview: (id?: string) => void }) {
  const mobile = useIsMobile();
  const shelf = useShelf();
  const [view, setSection] = useState<Section | { question: string; source?: chrome.tabs.Tab }>(
    visited.get(space.id) ??
      (location.search === '?section=files'
        ? 'Files'
        : new URLSearchParams(location.search).get('section') === 'knowledge'
          ? 'Knowledge'
          : 'Home'),
  );
  const section = typeof view === 'string' ? view : 'Agents';
  const [editor, edit] = useState<Editor>();
  const switcher = useRef<HTMLButtonElement>(null);
  const [picker, setPicker] = useState(false);
  const [updates, setUpdates] = useState(openUpdates);
  const [transfer, setTransfer] = useState<Direction>();
  // The old view releases its review on unmount. Explain the interruption in the new view.
  const [error, setError] = useState(
    noteReview && noteReview !== space.id
      ? 'Switching workspaces closed the review. Return to the original workspace and try again in Notes.'
      : '',
  );
  const tabs = useTabs(space, spaces);
  const [split, setSplit] = useState<chrome.tabs.Tab | 'choose'>();
  const [layout, restoreLayout] = useState<Layout>();
  const agents = useTasks(section === 'Agents');
  const { waiting } = agents;
  const files = space.items.filter(isLocal);
  const servers = space.items.filter(isServer);

  useEffect(() => {
    visited.set(space.id, section);
    document.title = (section === 'Home' ? 'New tab' : sectionLabel(section)) + ' · ' + space.name;
    window.scrollTo(0, 0);
  }, [section, space.name, space.id, visited]);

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
          : createWorkspaceTab(space.id, { url: chrome.runtime.getURL('index.html#pick') }),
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
  ];
  const vaultAccount = { title: 'Vault account', icon: CircleUserRound, action: () => run(() => openVault('account')) };
  const { live, links, notes } = destinations(space, tabs.tabs, run, shelf.active?.notes);
  const commands: Command[] = [
    ...shortcuts,
    { title: 'Switch workspace', icon: LayoutGrid, action: () => setPicker(true) },
    { title: 'Check for updates', icon: ArrowUpRight, action: () => setUpdates(true) },
    ...vault,
    vaultAccount,
    ...sections.map(({ title, icon }) => ({ title: sectionLabel(title), icon, action: () => setSection(title) })),
    ...live,
    ...notes,
    ...links,
    ...(supportsSplit() ? [{ title: 'Split tabs', icon: Columns2, action: () => setSplit('choose') }] : []),
    ...(space.layouts ?? []).map((layout) => ({
      title: layout.name,
      effect: 'Review layout',
      detail: layout.itemIds.length + ' saved items',
      icon: PanelsTopLeft,
      action: () => restoreLayout(layout),
    })),
    ...spaces
      .filter((entry) => entry.id !== space.id)
      .map((entry) => ({
        title: entry.name,
        effect: 'Switch workspace',
        icon: LayoutGrid,
        action: () => run(() => selectSpace(entry.id)),
      })),
  ];

  function changeSpace(mode: 'create' | 'rename' | 'remove') {
    setPicker(false);
    edit({ kind: 'workspace', mode });
  }
  const quickButton = (item: Command) => (
    <Button variant="outline" className="ui-control" key={item.title} onClick={item.action} title={item.title}>
      <item.icon />
      <span>{item.title}</span>
    </Button>
  );

  const returning = tabs.tabs.length > 0 || notes.length > 0 || space.items.length > 0 || !!space.layouts?.length;
  const recent = section === 'Home' && tabs.tabs.length > 5;
  const resources = section === 'Home' && (
    <>
      <section>
        <Resources
          space={space}
          edit={edit}
          run={run}
          actions={
            <>
              {returning && (
                <Menu
                  title="Add to workspace"
                  trigger={
                    <Button variant="ghost" className="ui-control max-sm:px-1" aria-label="Add to workspace">
                      <Plus />
                      <span className="max-sm:sr-only">Add</span>
                    </Button>
                  }
                  entries={shortcuts.map(({ title, icon: Icon, action }) => ({
                    type: 'item',
                    label: title,
                    icon: <Icon />,
                    onSelect: action,
                  }))}
                />
              )}
              <SiteBatch space={space} tabs={tabs.allTabs} mode="open" />
            </>
          }
        />
      </section>
      {space.following?.map((source) => (
        <SharedList key={source.id} source={source} space={space} />
      ))}
    </>
  );
  const commandBar = (
    <CommandBar
      spaceId={space.id}
      key={section + shelf.key}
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
                    'ui-touch-target ' + (item.hideOnNarrow ? 'max-[380px]:hidden' : 'lg:w-auto lg:gap-1 lg:px-1.5')
                  }
                  title={item.title}
                  aria-label={item.title}
                >
                  <item.icon />
                  {item.label && !item.hideOnNarrow && <span className="hidden lg:inline">{item.label}</span>}
                </Button>
              ))}
              <AccountEntry compact={mobile} />
            </>
          }
        >
          <div className={platformSearchClass + ' max-md:hidden'}>{!mobile && commandBar}</div>
        </PlatformBar>
      </header>
      <main className={section === 'Home' ? 'work workspace-home' : 'work'}>
        <h1 className="sr-only">{sectionLabel(section)}</h1>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            className="flex gap-1 max-md:-mx-4 max-md:-mt-4 max-md:flex-[1_0_100%] max-md:gap-0 max-md:border-b max-md:p-1"
            aria-label="Workspace"
          >
            {sections.map(({ title, icon: Icon }) => {
              const count = title === 'Tabs' ? tabs.tabs.length : title === 'Agents' ? waiting : 0;
              return (
                <Button
                  variant="ghost"
                  className={mobile ? phoneTabClass + ' h-auto max-[360px]:text-[0.6875rem]' : shellNavigationLinkClass}
                  key={title}
                  aria-current={section === title ? 'page' : undefined}
                  onClick={() => setSection(title)}
                >
                  <Icon />
                  {sectionLabel(title)}
                  {count > 0 && <span className="count">{count}</span>}
                </Button>
              );
            })}
          </nav>

          {section === 'Home' && !returning && <div className="actions shortcuts">{shortcuts.map(quickButton)}</div>}
        </div>

        {section === 'Home' && waiting > 0 && (
          <Button variant="secondary" className="notice ui-control" onClick={() => setSection('Agents')}>
            <Bot />
            {waiting} agent {waiting === 1 ? 'task needs' : 'tasks need'} review <ArrowUpRight />
          </Button>
        )}
        {(section === 'Home' || section === 'Tabs') && (
          <div className={section === 'Home' ? 'desk' : 'mt-6'}>
            <div className="desk-column">
              <section>
                <div className="section-head">
                  <h2>{recent ? 'Recent tabs' : 'Open tabs'}</h2>
                  <div className="actions">
                    {recent && (
                      <Button
                        variant="ghost"
                        className="ui-control max-sm:px-1"
                        aria-label={`Show all ${tabs.tabs.length} tabs`}
                        onClick={(event) => {
                          setSection('Tabs');
                          if (event.detail === 0)
                            requestAnimationFrame(() => document.getElementById('filter-open-tabs')?.focus());
                        }}
                      >
                        All {tabs.tabs.length} <ArrowUpRight />
                      </Button>
                    )}
                    <SiteBatch space={space} tabs={tabs.tabs} mode="save" />
                  </div>
                </div>
                <Tabs
                  key={section}
                  home={section === 'Home'}
                  space={space}
                  spaces={spaces}
                  split={setSplit}
                  ask={(source) => setSection({ question: '', source })}
                  state={tabs}
                  run={run}
                  addSite={(url, name) => edit({ kind: 'site', url, name })}
                />
              </section>
              {section === 'Home' && notes.length > 0 && (
                <section>
                  <div className="section-head">
                    <h2>{shelf.active ? 'Recent account notes' : 'Recent notes'}</h2>
                    <Button variant="ghost" className="ui-control" onClick={() => setSection('Knowledge')}>
                      All notes <ArrowUpRight />
                    </Button>
                  </div>
                  <ul className="rows">
                    {notes.slice(0, 2).map((note, index) => (
                      <ListRow key={index}>
                        <Button variant="ghost" className="row-main" onClick={note.action}>
                          <span className="tile">
                            <NotebookPen />
                          </span>
                          <span className="row-label">
                            <bdi>{note.title}</bdi>
                            <small>{note.detail}</small>
                          </span>
                        </Button>
                      </ListRow>
                    ))}
                  </ul>
                </section>
              )}
              {mobile && resources}
              {section === 'Home' && <Layouts space={space} tabs={tabs.tabs} />}
              {section === 'Home' && shelf.personal && (
                <SiteSets key={shelf.personal.owner} space={space} personal={shelf.personal} />
              )}
            </div>
            {!mobile && resources && <div className="desk-column">{resources}</div>}
          </div>
        )}

        {split && (
          <SplitDialog
            space={space}
            tabs={tabs.tabs}
            first={split === 'choose' ? undefined : split}
            close={() => setSplit(undefined)}
          />
        )}
        {layout && (
          <RestoreLayout space={space} tabs={tabs.tabs} layout={layout} close={() => restoreLayout(undefined)} />
        )}
        {section === 'Knowledge' && <Notes key={shelf.key} space={space} run={run} onReview={onNoteReview} />}

        {section === 'Files' && (
          <section>
            <div className="section-head">
              <h2>Local links</h2>
              <div className="actions">{fileCommands.map(quickButton)}</div>
            </div>
            {files.length ? (
              <Resources space={space} items={files} edit={edit} run={run} />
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
              <Resources space={space} items={servers} edit={edit} run={run} />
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
                aria-label={s.name}
                aria-pressed={s.id === space.id}
                onClick={() => {
                  setPicker(false);
                  run(() => selectSpace(s.id));
                }}
              >
                <bdi>{s.name}</bdi>
                {s.id === space.id && <Check />}
                <small className="ms-auto shrink-0">
                  {s.items.length} {s.items.length === 1 ? 'link' : 'links'}
                </small>
              </Button>
            ))}
            <Button variant="ghost" type="button" onClick={() => changeSpace('create')}>
              <Plus />
              New workspace
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                setPicker(false);
                vaultAccount.action();
              }}
            >
              <CircleUserRound /> Vault account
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
