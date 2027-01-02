import {
  isLibraryScope,
  type BindingLocation,
  type BindingPage,
  type LibraryDesktopApi,
  type LibraryRef,
  type LibraryResource,
  libraryQueryLimit,
  type LibraryResourceKind,
  type LibraryScope,
  type LibraryTargetKind,
  type LibraryTeam,
} from '@rezics/library-contract';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import {
  BookOpen,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  CodeXml,
  Earth,
  File,
  Folder,
  FolderKanban,
  Gamepad2,
  GitBranch,
  Globe,
  Image,
  Monitor,
  Package,
  Search,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react';
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Failure, Pending, useCatalogueRead } from '../actions';
import { readResourceWindow, type ResourceRead } from './read-window';
import { Identifier } from '../identifier';

export type ResourceContext = {
  api: LibraryDesktopApi;
  accountId: string | null | undefined;
  selected: LibraryRef | null;
  onSelect: (ref: LibraryRef | null) => void;
  onInspect: (location: BindingLocation) => void;
  renderActions?: ((ref: LibraryRef, resource: LibraryResource) => ReactNode) | undefined;
};

export { resourceNames } from '../library/model/shelf';
export const targetNames: Record<LibraryTargetKind, string> = {
  folder: 'Folder',
  file: 'File',
  repository: 'Checkout',
  link: 'Web page',
  roblox: 'Roblox game',
  game: 'Installed game',
  tool: 'Creative tool',
  minecraft: 'Minecraft instance',
  world: 'Minecraft world',
};

const resourceIcons = {
  project: FolderKanban,
  repository: GitBranch,
  software: CodeXml,
  game: Gamepad2,
  book: BookOpen,
  asset: Image,
  other: Package,
};
export const targetIcons = {
  folder: Folder,
  file: File,
  repository: GitBranch,
  game: Gamepad2,
  tool: Wrench,
  minecraft: Boxes,
  world: Earth,
  link: Globe,
  roblox: Gamepad2,
};

export function targetLabel(kind: LibraryTargetKind) {
  return kind === 'minecraft' || kind === 'world' ? targetNames[kind] : targetNames[kind].toLowerCase();
}

export function typeOptions<T extends string>(labels: Record<T, string>) {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}

export function ResourceIcon({ kind }: { kind: LibraryResourceKind }) {
  const Icon = resourceIcons[kind];
  return (
    <span className="resource-icon" data-kind={kind}>
      <Icon aria-hidden="true" />
    </span>
  );
}

export function scopeName(scope: LibraryScope) {
  return scope === 'local'
    ? 'This device'
    : scope === 'personal'
      ? 'Personal'
      : 'Team ' + scope.slice('organization:'.length);
}

export type TeamChoice = Pick<LibraryTeam, 'id'> & Partial<LibraryTeam>;
export const ChosenTeam = createContext<TeamChoice>({ id: '' });

export function teamName(team: TeamChoice) {
  return team.displayName || (team.handle ? '@' + team.handle : 'Team ' + team.id);
}

function TeamLabel({ team }: { team: TeamChoice }) {
  return (
    <span className="resource-team">
      <strong>
        <bdi>{teamName(team)}</bdi>
      </strong>
      {team.handle && team.displayName && <bdi>@{team.handle}</bdi>}
      {team.owner !== undefined && <span>{team.owner ? 'Owner' : 'Member · Read only'}</span>}
    </span>
  );
}

export function Source({
  scope,
  choice,
  compact = false,
}: {
  scope: LibraryScope;
  choice?: TeamChoice | undefined;
  compact?: boolean;
}) {
  const current = useContext(ChosenTeam);
  const team = choice ?? current;
  const Icon = scope === 'local' ? Monitor : scope === 'personal' ? UserRound : Users;
  return (
    <span className="resource-source" title={scopeName(scope)}>
      <Icon aria-hidden="true" />
      {scope === 'organization:' + team.id && team.owner !== undefined ? (
        <TeamLabel team={team} />
      ) : compact && scope.startsWith('organization:') ? (
        <>
          Team <Identifier label="Team ID" value={scope.slice('organization:'.length)} />
        </>
      ) : (
        scopeName(scope)
      )}
    </span>
  );
}

export function TeamField({
  api,
  team,
  onChange,
  writing = false,
}: {
  api: LibraryDesktopApi;
  team: TeamChoice;
  onChange: (value: TeamChoice) => void;
  writing?: boolean;
}) {
  const [browse, setBrowse] = useState(false);
  const invalid = !!team.id && !isLibraryScope('organization:' + team.id);
  const read = useCallback((cursor?: string) => api.teams(cursor), [api]);
  return (
    <>
      <div>
        <Button variant="outline" size="sm" aria-expanded={browse} onClick={() => setBrowse(!browse)}>
          <Users />
          {browse ? 'Hide teams' : 'Browse my teams'}
        </Button>
        {browse && (
          <PageList
            read={read}
            name="teams"
            empty={<p className="muted">No memberships found. You can still enter an organization ID.</p>}
          >
            {(items) =>
              items.map((item) => (
                <div className="resource-option" key={item.id}>
                  <div>
                    <TeamLabel team={item} />
                    <Identifier label="Organization" value={item.id} peers={items.map((peer) => peer.id)} />
                  </div>
                  <Button
                    disabled={writing && !item.owner}
                    variant="outline"
                    size="sm"
                    aria-label={'Choose ' + teamName(item)}
                    onClick={() => {
                      onChange(item);
                      setBrowse(false);
                    }}
                  >
                    Choose
                  </Button>
                </div>
              ))
            }
          </PageList>
        )}
      </div>
      {team.owner !== undefined && <TeamLabel team={team} />}
      <label className="resource-field">
        Organization ID
        <Input
          value={team.id}
          aria-invalid={invalid}
          autoComplete="off"
          placeholder="Paste the team UUID"
          onChange={(event) => onChange({ id: event.currentTarget.value.trim() })}
        />
        {invalid && <span className="muted">Enter the full organization UUID.</span>}
      </label>
      <p className="muted">
        {writing ? 'Only owners can save to a team. ' : ''}Enter the ID directly without sharing your membership list.
      </p>
    </>
  );
}

export function Destination({
  api,
  connected,
  from,
  onChoose,
}: {
  api: LibraryDesktopApi;
  connected: boolean;
  from?: LibraryScope | undefined;
  onChoose: (scope: LibraryScope, team?: TeamChoice) => void;
}) {
  const [where, setWhere] = useState(from ? '' : 'local');
  const [team, setTeam] = useState<TeamChoice>({ id: '' });
  const scope = where === 'team' ? 'organization:' + team.id : where;
  return (
    <div className="stack">
      <ChoiceField
        label="Destination"
        value={where}
        onValueChange={setWhere}
        items={[
          ...(from ? [{ value: '', label: 'Choose a destination', disabled: true }] : []),
          ...(from !== 'local' ? [{ value: 'local', label: 'This device · Private' }] : []),
          ...(from !== 'personal'
            ? [{ value: 'personal', label: 'Personal · Your account', disabled: !connected }]
            : []),
          { value: 'team', label: 'Team · Organization members', disabled: !connected },
        ]}
      />
      {where === 'team' && <TeamField api={api} writing team={team} onChange={setTeam} />}
      {scope === from && <p role="alert">Choose a different destination.</p>}
      {!connected && <p className="muted">Sign in to use your personal library or a team.</p>}
      <div className="actions">
        <Button
          disabled={!isLibraryScope(scope) || scope === from}
          onClick={() => {
            if (isLibraryScope(scope)) onChoose(scope, where === 'team' ? team : undefined);
          }}
        >
          Continue
        </Button>
      </div>
    </div>
  );
}

export function ResourceDialog({
  title,
  description,
  children,
  close,
  busy = false,
}: {
  title: ReactNode;
  description: ReactNode;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="resource-dialog" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function SearchField({
  id,
  label,
  value,
  onChange,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <div className="installed-search">
      <Search aria-hidden="true" />
      <Input
        type="search"
        id={id}
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={libraryQueryLimit}
        autoComplete="off"
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </div>
  );
}

export function useSearch() {
  const [text, setText] = useState('');
  return { text, setText, query: useSearchTerm(text) };
}

export function useSearchTerm(text: string) {
  const [query, setQuery] = useState(text.trim());
  useEffect(() => {
    if (!text.trim()) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => setQuery(text.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [text]);
  return query;
}

// An account switch or navigation can outlive a picker or a native review.
export function useCurrentVisit() {
  const current = useRef(true);
  useLayoutEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);
  return current;
}

export function usePageWindow<T>(
  read: ResourceRead<T> | undefined,
  name: string,
  { forwardOnly = false, active = true, keepPrevious = false, version = 0, followEmpty = false } = {},
) {
  // Keep recent positions and a way to restart, even over a long or sparse search.
  const [state, setState] = useState<{ read: typeof read; trail: string[]; page: number }>({
    read,
    trail: [],
    page: 1,
  });
  if (state.read !== read) setState({ read, trail: [], page: 1 });
  const cursor = state.trail.at(-1);
  // Mutating a binding refreshes its preview without forgetting how to go back.
  const scan = useRef<AbortController | null>(null);
  const consumed = useMemo(() => (forwardOnly ? new Set<string>() : undefined), [forwardOnly, read]);
  const load = useCallback(async () => {
    if (!active || !read) return;
    if (!followEmpty) return read(cursor);
    scan.current?.abort();
    const controller = new AbortController();
    scan.current = controller;
    return readResourceWindow(read, state.trail, controller.signal, consumed);
  }, [read, cursor, state.trail, version, active, followEmpty, consumed]);
  useLayoutEffect(() => () => scan.current?.abort(), [load]);
  const scope = useMemo(() => ({}), [read]);
  const { data, error, pending, reload } = useCatalogueRead(
    load,
    keepPrevious ? scope : undefined,
    read && active ? 'activity' : 'hidden',
  );
  const heading = useRef<HTMLDivElement>(null);
  function go(trail: string[], page: number) {
    setState({ read, trail: trail.slice(-24), page });
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }
  const next = pending || error ? null : data?.next;
  const navigation = (
    <div tabIndex={-1} ref={heading} className="resource-paging">
      {!(forwardOnly && error) && (cursor || next) && (
        <nav aria-label={name + ' pages'}>
          <span>Page {state.page}</span>
          {(state.page > 2 || (forwardOnly && state.page > 1)) && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={forwardOnly ? 'Restart search' : 'First page'}
              onClick={() => go([], 1)}
            >
              <ChevronsLeft />
            </Button>
          )}
          {!forwardOnly && (
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous page"
              disabled={!cursor || (state.trail.length === 1 && state.page > 2)}
              onClick={() => go(state.trail.slice(0, -1), state.page - 1)}
            >
              <ChevronLeft />
            </Button>
          )}
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            disabled={pending || !next || !!error}
            onClick={() => {
              if (next) go([...state.trail, next], state.page + 1);
            }}
          >
            <ChevronRight />
          </Button>
        </nav>
      )}
    </div>
  );
  // Folder discovery consumes its continuation at dispatch. A failed step can only restart.
  const retry = forwardOnly && cursor ? () => go([], 1) : reload;
  return { data, error, pending, reload: retry, cursor, navigation };
}

export function PageList<T>({
  read,
  name,
  empty,
  onFailure,
  forwardOnly = false,
  children,
}: {
  read: (cursor?: string) => Promise<BindingPage<T>>;
  name: string;
  empty: ReactNode;
  onFailure?: () => void;
  forwardOnly?: boolean;
  children: (items: T[]) => ReactNode;
}) {
  const { data, pending, error, reload, cursor, navigation } = usePageWindow(read, name, {
    forwardOnly,
    followEmpty: forwardOnly,
    keepPrevious: !forwardOnly,
  });
  useEffect(() => {
    if (error && !pending) onFailure?.();
  }, [onFailure, error, pending]);
  const next = data?.next;
  return (
    <div className="resource-page" aria-busy={pending}>
      {navigation}
      {error ? (
        forwardOnly ? (
          <>
            <Failure error={error} />
            <Button className="mt-2" type="button" size="sm" variant="outline" onClick={reload}>
              Restart search
            </Button>
          </>
        ) : (
          <Failure error={error} retry={reload} />
        )
      ) : !data ? (
        <Pending>Loading {name}…</Pending>
      ) : (
        <div inert={pending}>
          {data.incomplete && (
            <p role="status" className="resource-warning">
              Some locations could not be checked. More matches may exist.
            </p>
          )}
          {data.items.length ? (
            children(data.items)
          ) : next ? (
            <p className="muted">No matches here. More results remain to check.</p>
          ) : cursor || data.incomplete ? (
            <p className="muted">No more matches in the results checked.</p>
          ) : (
            empty
          )}
        </div>
      )}
    </div>
  );
}
