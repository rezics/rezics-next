import { useGameText } from '../game-text';
import {
  isLibraryScope,
  parseLibraryLink,
  type BindingLocation,
  type LibraryRef,
  type LibraryDesktopApi,
  type LibraryResourceKind,
  type LibraryScope,
} from '@rezics/library-contract';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { Input } from '@rezics/ui/shadcn/input';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { FileSearch, FolderSearch, Link2, X } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Failure, useAction } from '../actions';
import type { Workspace } from '../workspace-model';
import { useResourceRows, type ResourceRow } from './browse';
import { ResourceDetail } from './detail';
import { ResourceEditor, type EditRequest } from './editor';
import { locationText } from './link';
import {
  ChosenTeam,
  type TeamChoice,
  ResourceDialog,
  Source,
  TeamField,
  resourceNames,
  scopeName,
  teamName,
  typeOptions,
  useSearchTerm,
  type ResourceContext,
} from './shared';
import './resources.css';

export type { ResourceRow };

export type ResourceShelf = {
  rows: ResourceRow[];
  pages: ReactNode;
  controls: ReactNode;
  filters: string[];
  findBy: ReactNode;
  create: () => void;
  offer: ReactNode;
  open: (ref: LibraryRef, trigger?: HTMLElement) => void;
  openShortcut: (ref: LibraryRef, trigger: HTMLElement) => void;
  detail: ReactNode;
  identifying: boolean;
  showGames: boolean;
  showTools: boolean;
  incomplete: boolean;
  loading: boolean;
  reset: () => void;
  clearFilters: () => void;
};

type Props = ResourceContext & {
  version: number;
  active: boolean;
  query: string;
  workspace: Workspace;
  onSaved: (ref: LibraryRef) => void;
};

export function useResourceVisit({
  api,
  accountId,
  selected,
  onSelect,
  onInspect,
  renderActions,
  active,
  version,
  query: text,
  workspace,
  onSaved,
}: Props) {
  const t = useGameText();
  const query = useSearchTerm(text);
  // A target ID can recur in a personal copy of a local project.
  const owner = selected && selected.scope + '/' + selected.resourceId;
  const [copyChoice, setCopyChoice] = useState<{ owner: typeof owner; copies: Record<string, string | undefined> }>();
  const copies = copyChoice && copyChoice.owner === owner ? copyChoice.copies : {};
  function chooseCopy(targetId: string, binding?: string) {
    setCopyChoice({ owner, copies: { ...copies, [targetId]: binding } });
  }
  const [kind, setKind] = useState<LibraryResourceKind | ''>('');
  const [team, setTeam] = useState<TeamChoice>({
    id: selected?.scope.startsWith('organization:') ? selected.scope.slice(13) : '',
  });
  const [filter, setFilter] = useState<LibraryScope | 'all'>(accountId ? (selected?.scope ?? 'all') : 'local');
  const [modal, setModal] = useState<'team' | 'link'>();
  const [editor, setEditor] = useState<EditRequest>();
  const [offer, setOffer] = useState<BindingLocation>();
  const [identify, setIdentify] = useState(false);
  const [retries, retry] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [blocked, setBlocked] = useState<LibraryScope>();
  const [message, setMessage] = useState('');
  const [trail, setTrail] = useState<LibraryRef[]>([]);
  const picker = useAction();
  // Discard private state before rendering the new session. Remounting the entire desktop
  // would also discard an unrelated, unsaved reading journal during a network change.
  const [context, setContext] = useState({ api, workspace: workspace.id });
  if (context.api !== api || context.workspace !== workspace.id) {
    setContext({ api, workspace: workspace.id });
    setKind('');
    setTeam({ id: '' });
    setFilter(accountId ? 'all' : 'local');
    setModal(undefined);
    setEditor(undefined);
    setOffer(undefined);
    setIdentify(false);
    setCopyChoice(undefined);
    setBlocked(undefined);
    setMessage('');
    setTrail([]);
  }
  const ticket = useRef(0);
  const view = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement>(null);
  const selectionKey =
    selected && [selected.scope, selected.resourceId, selected.targetId, selected.revision].join('/');

  const online = !!accountId;
  const teamId = 'organization:' + team.id;
  const teamScope = isLibraryScope(teamId) ? teamId : undefined;
  const readOnly = filter === teamScope && team.owner === false;
  const current = selected?.scope;
  const sourceFailed = useCallback(
    (scope: LibraryScope) => {
      // A failing page may be the first notice of withdrawn team access.
      setTeam((value) =>
        scope === 'organization:' + value.id && value.owner !== undefined ? { id: value.id } : value,
      );
      if (scope === current) setRefresh((value) => value + 1);
      setEditor((value) => (value?.scope === scope ? undefined : value));
    },
    [current],
  );
  const accessChanged = useCallback(
    (unavailable: boolean) => {
      setBlocked(unavailable ? current : undefined);
      if (unavailable) {
        setMessage('');
        setEditor(undefined);
        setCopyChoice(undefined);
        setTeam((value) => (current === 'organization:' + value.id ? { id: value.id } : value));
      }
    },
    [current],
  );

  useLayoutEffect(() => {
    opener.current = null;
  }, [api, workspace.id]);
  const previous = useRef({ active, key: selectionKey, text });
  useLayoutEffect(() => {
    const was = previous.current;
    previous.current = { active, key: selectionKey, text };
    if (!active) {
      setModal(undefined);
      setEditor(undefined);
      return;
    }
    if (text !== was.text && was.key === selectionKey) {
      if (selected) select(null);
      setIdentify(false);
      return;
    }
    if (was.active && was.key === selectionKey) return;
    if (selectionKey) {
      const article = view.current?.querySelector<HTMLElement>('.resource-detail');
      article?.focus({ preventScroll: true });
      article?.scrollIntoView({ block: 'nearest' });
    } else if (was.key && document.activeElement?.id !== 'library-search') {
      const button = opener.current;
      const target = button?.isConnected ? button : button?.id && document.getElementById(button.id);
      if (target) target.focus();
      if (!target || document.activeElement !== target) document.getElementById('library-search')?.focus();
      opener.current = null;
    }
  }, [active, selectionKey, text]);
  useLayoutEffect(
    () => () => {
      ticket.current++;
    },
    [active, api, workspace.id],
  );

  function unblock() {
    if (blocked) retry((value) => value + 1);
    setBlocked(undefined);
  }
  function select(ref: LibraryRef | null, source?: HTMLElement) {
    setMessage('');
    unblock();
    setTrail([]);
    setCopyChoice(undefined);
    if (source || (ref && !selected)) opener.current = source ?? null;
    onSelect(ref);
  }
  function reset() {
    ticket.current++;
    setFilter(online ? 'all' : 'local');
    setKind('');
    setIdentify(false);
    setOffer(undefined);
    select(null);
  }
  function filterBy(value: string) {
    if (value === 'team') {
      setModal('team');
      return;
    }
    if (value === 'all' || isLibraryScope(value)) {
      setFilter(value);
      select(null);
    }
  }
  function startLocation(kind: 'folder' | 'file') {
    const attempt = ++ticket.current;
    void picker.run(async () => {
      const location = await api.pick(kind);
      if (location && attempt === ticket.current) {
        setOffer(location);
        setIdentify(true);
        select(null);
      }
    });
  }
  function create() {
    const scope = filter === 'all' || readOnly ? 'local' : filter;
    setEditor({
      mode: 'create',
      scope,
      kind: (!identify && kind) || (workspace.rule === 'games' ? 'game' : 'project'),
      ...(offer && 'path' in offer && { locationKind: offer.kind }),
    });
  }
  function saved(destination: LibraryRef | null, choice?: TeamChoice) {
    if (!editor) return;
    const scope = destination?.scope ?? editor.scope;
    setEditor(undefined);
    setRefresh((value) => value + 1);
    if (scope.startsWith('organization:'))
      setTeam((value) => choice ?? (scope === teamScope ? value : { id: scope.slice(13) }));
    if (filter !== 'all' && scope !== filter) setFilter(scope);
    if (destination && (editor.mode === 'create' || editor.mode === 'copy')) onSaved(destination);
    select(destination);
    setMessage(destination ? 'Resource saved.' : 'Resource deleted. Files are unchanged.');
  }
  function openLink(ref: LibraryRef, source?: HTMLElement) {
    setModal(undefined);
    setOffer(undefined);
    setIdentify(false);
    select(ref, source);
  }

  const searching = identify && !!offer;
  const local = !searching && (filter === 'all' || filter === 'local');
  const results = useResourceRows({
    api,
    accountId: accountId ?? null,
    workspace,
    active,
    filter,
    team: teamScope,
    query: searching ? '' : query,
    kind: searching ? '' : kind,
    identify: searching ? offer : undefined,
    version: version + retries,
    blocked,
    unavailable: sourceFailed,
  });
  const changing = !searching && text.trim() !== query;
  const shelf: ResourceShelf = {
    ...results,
    rows: changing ? [] : results.rows,
    incomplete: changing || results.incomplete,
    loading: changing || results.loading,
    identifying: searching,
    filters: [
      ...(filter !== 'all' && online ? [filter === teamScope ? teamName(team) : scopeName(filter)] : []),
      ...(kind && !searching ? [resourceNames[kind]] : []),
    ],
    showGames: local && (!kind || kind === 'game'),
    showTools: local && (!kind || kind === 'software'),
    create,
    reset,
    clearFilters() {
      setFilter(online ? 'all' : 'local');
      if (!searching) setKind('');
      select(null);
    },
    open: select,
    openShortcut: openLink,
    findBy: (
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={picker.pending}
          render={
            <ToolbarButton icon={<FolderSearch />} label={t('Find by', '查找方式', '搜尋方式')} disclosure compact />
          }
        />
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => startLocation('folder')}>
            <FolderSearch />
            {t('Folder', '文件夹', '資料夾')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => startLocation('file')}>
            <FileSearch />
            {t('File', '文件', '檔案')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setModal('link')}>
            <Link2 />
            {t('Library link', '库链接', '遊戲庫連結')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
    controls: (
      <div className="resource-filters">
        <ChoiceField
          label="Library source"
          value={filter.startsWith('organization:') ? 'team' : filter}
          onValueChange={filterBy}
          items={[
            ...(online ? [{ value: 'all', label: 'All libraries' }] : []),
            { value: 'local', label: 'This device' },
            { value: 'personal', label: 'Personal', disabled: !online },
            { value: 'team', label: 'Team', disabled: !online },
          ]}
        />
        {!identify && (
          <ChoiceField<LibraryResourceKind | ''>
            label="Resource type"
            value={kind}
            items={[{ value: '', label: 'All types' }, ...typeOptions(resourceNames)]}
            onValueChange={(value: LibraryResourceKind | '') => {
              setKind(value);
              select(null);
            }}
          />
        )}
        {filter === teamScope && (
          <>
            <Source scope={filter} />
            <Button variant="ghost" size="sm" onClick={() => setModal('team')}>
              Change team
            </Button>
          </>
        )}
      </div>
    ),
    offer: !!(message || offer || picker.error) && (
      <>
        <Failure error={picker.error} />
        {message && (
          <p role="status" className="muted">
            {message}
          </p>
        )}
        {offer && (
          <div className="resource-offer">
            <div>
              <h3>{identify ? 'Resources using this location' : 'Choose a target to link this location'}</h3>
              <bdi>{locationText(offer)}</bdi>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setIdentify(!identify);
                select(null);
              }}
            >
              {identify ? 'Browse to link' : 'Show matches'}
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Clear location"
              onClick={() => {
                setOffer(undefined);
                setIdentify(false);
              }}
            >
              <X />
            </Button>
          </div>
        )}
      </>
    ),
    detail: active && selected && (
      <div className="resource-visit" ref={view}>
        {selected.scope === 'local' || online ? (
          <ResourceDetail
            key={selected.scope + selected.resourceId}
            selected={selected}
            api={api}
            onSelect={onSelect}
            copies={copies}
            chooseCopy={chooseCopy}
            renderActions={renderActions}
            offer={offer}
            onInspect={onInspect}
            edit={setEditor}
            revision={refresh}
            accessChanged={accessChanged}
            linked={() => {
              setMessage('');
              setOffer(undefined);
              setIdentify(false);
            }}
            openRelated={(ref) => {
              setCopyChoice(undefined);
              setTrail((prior) => [...prior, selected].slice(-24));
              onSelect(ref);
            }}
            back={() => {
              const origin = trail.at(-1);
              if (!origin || origin.scope !== selected.scope) return select(null);
              unblock();
              setCopyChoice(undefined);
              setTrail((prior) => prior.slice(0, -1));
              onSelect(origin);
            }}
          />
        ) : (
          <div className="resource-detail stack" tabIndex={-1}>
            <p role="alert">Sign in to view this library.</p>
            <Button variant="outline" onClick={() => select(null)}>
              Back to this device
            </Button>
          </div>
        )}
      </div>
    ),
  };
  const inTeam = (content: ReactNode) => content && <ChosenTeam value={team}>{content}</ChosenTeam>;
  return {
    ...shelf,
    pages: inTeam(shelf.pages),
    controls: inTeam(shelf.controls),
    detail: inTeam(shelf.detail),
    dialogs: active && (
      <ChosenTeam value={team}>
        {editor && (
          <ResourceEditor
            api={api}
            request={editor}
            connected={online}
            saved={saved}
            close={() => {
              setEditor(undefined);
              if (editor.mode !== 'create') setRefresh((value) => value + 1);
            }}
          />
        )}
        {modal === 'team' && (
          <TeamDialog
            api={api}
            initial={team}
            close={() => setModal(undefined)}
            choose={(value) => {
              setTeam(value);
              setModal(undefined);
              filterBy('organization:' + value.id);
            }}
          />
        )}
        {modal === 'link' && <LinkDialog connected={online} open={openLink} close={() => setModal(undefined)} />}
      </ChosenTeam>
    ),
  };
}

function TeamDialog({
  api,
  initial,
  choose,
  close,
}: {
  api: LibraryDesktopApi;
  initial: TeamChoice;
  choose: (team: TeamChoice) => void;
  close: () => void;
}) {
  const [team, setTeam] = useState(initial);
  return (
    <ResourceDialog
      title="Choose a team"
      description="Only resources you can access in this organization will appear."
      close={close}
    >
      <form
        className="resource-body stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (isLibraryScope('organization:' + team.id)) choose(team);
        }}
      >
        <TeamField api={api} team={team} onChange={setTeam} />
        <Button type="submit" disabled={!isLibraryScope('organization:' + team.id)}>
          Show team library
        </Button>
      </form>
    </ResourceDialog>
  );
}

function LinkDialog({
  connected,
  open,
  close,
}: {
  connected: boolean;
  open: (ref: LibraryRef) => void;
  close: () => void;
}) {
  const [text, setText] = useState('');
  const ref = parseLibraryLink(text.trim());
  const allowed = ref && (connected || ref.scope === 'local');
  return (
    <ResourceDialog
      title="Open a Library link"
      description="Check the selected resource here before opening its destination."
      close={close}
    >
      <form
        className="resource-body stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (ref && allowed) open(ref);
        }}
      >
        <Input
          autoFocus
          aria-label="Library link"
          type="url"
          placeholder="Paste a Library link"
          value={text}
          maxLength={1024}
          onChange={(event) => setText(event.currentTarget.value)}
        />
        {text &&
          (!ref ? (
            <p role="alert">Paste a complete REZICS Library link.</p>
          ) : !allowed ? (
            <p role="alert">Sign in first to use this link.</p>
          ) : (
            <p className="muted">
              {scopeName(ref.scope)} · {ref.revision ? 'Revision ' + ref.revision : 'Latest version'}
            </p>
          ))}
        <Button type="submit" disabled={!allowed}>
          View resource
        </Button>
      </form>
    </ResourceDialog>
  );
}
