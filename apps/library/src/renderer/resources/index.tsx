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
import { ListToolbar } from '@rezics/ui/toolbar';
import { ChevronDown, FileSearch, FolderSearch, Link2, Plus, X } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Failure, useAction } from '../actions';
import { BrowseSource } from './browse';
import { ResourceDetail } from './detail';
import { ResourceEditor, type EditRequest } from './editor';
import { locationText } from './link';
import {
  ChosenTeam,
  type TeamChoice,
  ResourceDialog,
  SearchField,
  TeamField,
  resourceNames,
  scopeName,
  typeOptions,
  useCurrentVisit,
  useSearch,
  type ResourceLibraryProps,
} from './shared';
import './resources.css';

export type { ResourceLibraryProps };

export function ResourceLibrary(props: ResourceLibraryProps) {
  return <LibraryVisit key={props.accountId ?? 'offline'} {...props} />;
}

function LibraryVisit({ api, accountId, selected, onSelect, onInspect, renderActions }: ResourceLibraryProps) {
  const { text, setText, query } = useSearch();
  const [kind, setKind] = useState<LibraryResourceKind | ''>('');
  const [team, setTeam] = useState<TeamChoice>({
    id: selected?.scope.startsWith('organization:') ? selected.scope.slice(13) : '',
  });
  const [filter, setFilter] = useState<LibraryScope | 'all'>(accountId ? (selected?.scope ?? 'all') : 'local');
  const [modal, setModal] = useState<'team' | 'link'>();
  const [editor, setEditor] = useState<EditRequest>();
  const [offer, setOffer] = useState<BindingLocation>();
  const [identify, setIdentify] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [revisions, setRevisions] = useState<Record<string, number>>({});
  const [refresh, setRefresh] = useState(0);
  const [blocked, setBlocked] = useState<LibraryScope>();
  const [message, setMessage] = useState('');
  const [trail, setTrail] = useState<LibraryRef[]>([]);
  const picker = useAction();
  const visit = useCurrentVisit();
  const view = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const selectionKey =
    selected && [selected.scope, selected.resourceId, selected.targetId, selected.revision].join('/');
  const previous = useRef(selectionKey);
  const online = !!accountId;
  const teamScope = 'organization:' + team.id;
  const readOnly = filter === teamScope && team.owner === false;
  const sources: LibraryScope[] = !online
    ? ['local']
    : filter === 'all'
      ? ['local', 'personal', ...(isLibraryScope(teamScope) ? [teamScope] : [])]
      : [filter];
  const current = selected?.scope;
  const invalidate = useCallback((scope: LibraryScope) => {
    setRevisions((values) => ({ ...values, [scope]: (values[scope] ?? 0) + 1 }));
  }, []);
  const sourceFailed = useCallback(
    (scope: LibraryScope) => {
      // A failing page may be the first notice of withdrawn team access.
      setTeam((value) =>
        scope === 'organization:' + value.id && value.owner !== undefined ? { id: value.id } : value,
      );
      if (scope === current) setRefresh((value) => value + 1);
    },
    [current],
  );
  const accessChanged = useCallback(
    (unavailable: boolean) => {
      setBlocked(unavailable ? current : undefined);
      if (unavailable) {
        setMessage('');
        setEditor(undefined);
        setTeam((value) => (current === 'organization:' + value.id ? { id: value.id } : value));
      }
    },
    [current],
  );

  useLayoutEffect(() => {
    const was = previous.current;
    previous.current = selectionKey;
    if (was === selectionKey) return;
    setFiltersOpen(false);
    if (selectionKey) {
      const detail = view.current?.querySelector<HTMLElement>('.resource-detail');
      detail?.focus({ preventScroll: true });
      detail?.scrollIntoView({ block: 'nearest' });
    } else if (was && opener.current?.isConnected && document.activeElement?.id !== 'resource-search') {
      opener.current.focus();
    }
  }, [selectionKey]);

  function select(ref: LibraryRef | null, source?: HTMLButtonElement) {
    setMessage('');
    setBlocked(undefined);
    setTrail([]);
    if (source) opener.current = source;
    onSelect(ref);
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
    void picker.run(async () => {
      const location = await api.pick(kind);
      if (location && visit.current) {
        setOffer(location);
        setIdentify(true);
        select(null);
      }
    });
  }
  function create(scope: LibraryScope) {
    setEditor({ mode: 'create', scope, ...(offer && 'path' in offer && { locationKind: offer.kind }) });
  }
  function saved(destination: LibraryRef | null, choice?: TeamChoice) {
    if (!editor) return;
    const scope = destination?.scope ?? editor.scope;
    setEditor(undefined);
    invalidate(scope);
    setRefresh((value) => value + 1);
    if (scope.startsWith('organization:'))
      setTeam((value) => choice ?? (scope === teamScope ? value : { id: scope.slice(13) }));
    if (!sources.includes(scope)) setFilter(scope);
    select(destination);
    setMessage(destination ? 'Resource saved.' : 'Resource deleted. Files are unchanged.');
  }
  function openLink(ref: LibraryRef) {
    setModal(undefined);
    setOffer(undefined);
    setIdentify(false);
    if (ref.scope.startsWith('organization:'))
      setTeam((value) => (ref.scope === teamScope ? value : { id: ref.scope.slice(13) }));
    setFilter(ref.scope);
    select(ref);
  }
  return (
    <ChosenTeam value={team}>
      <div className="resource-library" ref={view}>
        <ListToolbar
          label="Library"
          className="resource-toolbar"
          scope={<h1>Library</h1>}
          actions={
            <>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button size="sm" variant="ghost" disabled={picker.pending} />}>
                  <FolderSearch /> Find by <ChevronDown />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-auto">
                  <DropdownMenuItem onClick={() => startLocation('folder')}>
                    <FolderSearch />
                    Folder
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => startLocation('file')}>
                    <FileSearch />
                    File
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setModal('link')}>
                    <Link2 />
                    Library link
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button onClick={() => create(filter === 'all' || readOnly ? 'local' : filter)}>
                <Plus />
                {readOnly ? 'New on device' : 'New resource'}
              </Button>
            </>
          }
        />
        {/* Keep the search visible after blur so a pointer press below it finishes on the same target. */}
        <div className="resource-filters" data-open={filtersOpen} onFocus={() => setFiltersOpen(true)}>
          {!identify && (
            <SearchField
              id="resource-search"
              label="Search resources"
              value={text}
              onChange={(value) => {
                setText(value);
                select(null);
              }}
            />
          )}
          <ChoiceField
            className="resource-filter"
            aria-label="Library source"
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
              className="resource-filter"
              aria-label="Resource type"
              value={kind}
              items={[{ value: '', label: 'All types' }, ...typeOptions(resourceNames)]}
              onValueChange={(value: LibraryResourceKind | '') => {
                setKind(value);
                select(null);
              }}
            />
          )}
          {filter.startsWith('organization:') && (
            <Button variant="ghost" size="sm" onClick={() => setModal('team')}>
              Change team
            </Button>
          )}
        </div>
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
        <div className="resource-columns" data-selected={!!selected} data-blocked={!!blocked && sources.length === 1}>
          <div className="resource-results">
            {sources
              .filter((scope) => scope !== blocked)
              .map((scope) => (
                <BrowseSource
                  key={scope + '-' + (revisions[scope] ?? 0)}
                  api={api}
                  scope={scope}
                  query={identify ? '' : query}
                  kind={identify ? '' : kind}
                  identify={identify ? offer : undefined}
                  selected={selected}
                  create={() => create(scope)}
                  unavailable={sourceFailed}
                  multiple={sources.length > 1 && (scope !== teamScope || team.owner !== false)}
                  clear={() => {
                    setText('');
                    setKind('');
                    select(null);
                  }}
                  select={select}
                />
              ))}
          </div>
          {selected &&
            (selected.scope === 'local' || online ? (
              <ResourceDetail
                key={selected.scope + selected.resourceId}
                selected={selected}
                api={api}
                onSelect={onSelect}
                renderActions={renderActions}
                offer={offer}
                onInspect={onInspect}
                edit={setEditor}
                revision={refresh}
                accessChanged={accessChanged}
                linked={() => {
                  setMessage('');
                  if (identify) invalidate(selected.scope);
                  setOffer(undefined);
                  setIdentify(false);
                }}
                openRelated={(ref) => {
                  setTrail((prior) => [...prior, selected].slice(-24));
                  onSelect(ref);
                }}
                back={() => {
                  const origin = trail.at(-1);
                  if (!origin || origin.scope !== selected.scope) return select(null);
                  setBlocked(undefined);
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
            ))}
        </div>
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
      </div>
    </ChosenTeam>
  );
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
