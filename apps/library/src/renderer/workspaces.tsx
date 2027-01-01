import { useGameText } from './game-text';
import type { WorkspaceKey } from '@rezics/launcher-contract';
import type { LibraryResourceKind } from '@rezics/library-contract';
import { toast } from '@rezics/ui/toaster';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  Code2,
  Eye,
  EyeOff,
  Gamepad2,
  LayoutGrid,
  Music,
  Palette,
  Pencil,
  Pin,
  Plus,
  Settings2,
  Star,
  Trash2,
} from 'lucide-react';
import { createContext, useContext, useMemo, useRef, useState } from 'react';
import {
  matchesRule,
  membershipOf,
  newWorkspace,
  readProfile,
  rememberLaunch,
  visibleProfile,
  withMembership,
  withPin,
  workspaceAccents,
  workspaceIcons,
  workspaceName,
  workspaceResource,
  workspaceRules,
  workspaceThemes,
  type Workspace,
  type WorkspaceProfile,
} from './workspace-model';
import './workspace-manager.css';

export type { WorkspaceKey };

const storageKey = 'rezics.library.workspaces';
const icons = {
  library: LayoutGrid,
  gamepad: Gamepad2,
  briefcase: BriefcaseBusiness,
  palette: Palette,
  book: BookOpen,
  music: Music,
  code: Code2,
  star: Star,
};
const ruleNames = {
  all: 'All items',
  games: 'All games',
  work: 'Projects, tools and other work',
  manual: 'Choose individually',
};
const themes = { inherit: 'Library default', system: 'System', light: 'Light', dark: 'Dark' };
const warning = 'Couldn’t save workspaces on this device. Changes apply until you close Library.';

function readWorkspaces() {
  try {
    return readProfile(JSON.parse(window.localStorage.getItem(storageKey) ?? 'null'));
  } catch {
    return readProfile(null);
  }
}

export function useWorkspacePreferences() {
  const [profile, setProfile] = useState(readWorkspaces);
  const [temporary, setTemporary] = useState(false);
  const active = profile.all.find((space) => space.id === profile.current)!;
  // An import can finish after another workspace edit. Apply it to the latest device state.
  const latest = useRef(profile);
  function save(update: (current: WorkspaceProfile) => WorkspaceProfile) {
    const next = visibleProfile(update(latest.current));
    latest.current = next;
    setProfile(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setTemporary(false);
    } catch {
      if (!temporary) toast.add({ title: warning });
      setTemporary(true);
    }
    return next;
  }
  return { profile, active, temporary, save };
}

export const WorkspacePreferences = createContext<ReturnType<typeof useWorkspacePreferences> | null>(null);

type WorkspaceDialog =
  | { type: 'manage' }
  | { type: 'edit'; space: Workspace }
  | { type: 'create'; fromManager: boolean }
  | {
      type: 'membership';
      key: WorkspaceKey;
      title: string;
      detail: string | undefined;
      kind: LibraryResourceKind | undefined;
    };

export function useWorkspaces(
  onSwitch: (nextId: string) => void,
  protect: (leave: () => void) => void,
  accountId: string | null,
) {
  const preferences = useContext(WorkspacePreferences);
  if (!preferences) throw new Error('useWorkspaces requires AppearanceProvider.');
  const { profile, active, temporary, save } = preferences;
  const [dialog, setDialog] = useState<WorkspaceDialog>();
  if (dialog?.type === 'membership' && dialog.key.startsWith('resource:') && !workspaceResource(dialog.key, accountId))
    setDialog(undefined);
  const opener = useRef<HTMLElement>(null);
  const includes = useMemo(() => membershipOf(active), [active]);

  function openDialog(next: WorkspaceDialog) {
    if (!dialog) {
      // A menu item disappears as the dialog opens. Remember its trigger for cancellation.
      const focused = document.activeElement;
      const triggerId = focused?.closest('[role="menu"]')?.getAttribute('aria-labelledby');
      opener.current = triggerId ? document.getElementById(triggerId) : (focused?.closest('button') ?? null);
    }
    setDialog(next);
  }

  function updateActive(change: (space: Workspace) => Workspace) {
    save((current) => ({
      ...current,
      all: current.all.map((space) => (space.id === active.id ? change(space) : space)),
    }));
  }

  function change(patch: Partial<WorkspaceProfile>, applied?: () => void) {
    function apply() {
      const next = save((current) => ({ ...current, ...patch }));
      if (next.current !== active.id) {
        opener.current = null;
        onSwitch(next.current);
      }
      applied?.();
    }
    if (visibleProfile({ ...profile, ...patch }).current !== active.id) protect(apply);
    else apply();
  }

  return {
    active,
    all: profile.all,
    startup: profile.startup,
    includes,
    temporary,
    dialog,
    setDialog,
    change,
    opener,
    switchTo(id: string) {
      protect(() => {
        const next = save((current) => ({ ...current, current: id }));
        onSwitch(next.current);
      });
    },
    setLayout(layout: Workspace['layout']) {
      updateActive((space) => ({ ...space, layout }));
    },
    include(keys: WorkspaceKey[]) {
      updateActive((space) => withMembership(space, keys, true));
    },
    opened(key: WorkspaceKey) {
      if (active.id !== 'all' && active.showRecent && active.rule !== 'games')
        updateActive((space) => rememberLaunch(space, key));
    },
    forgetShortcut(id: string) {
      const keep = (key: WorkspaceKey) => key !== `tool:${id}`;
      save((current) => ({
        ...current,
        all: current.all.map((space) => ({
          ...space,
          pins: space.pins.filter(keep),
          recent: space.recent.filter(keep),
          included: space.included.filter(keep),
          excluded: space.excluded.filter(keep),
        })),
      }));
    },
    togglePin(key: WorkspaceKey) {
      updateActive((space) => withPin(space, key, !space.pins.includes(key)));
    },
    create: () => openDialog({ type: 'create', fromManager: dialog?.type === 'manage' }),
    manage: () => openDialog({ type: 'manage' }),
    membership: (key: WorkspaceKey, title: string, detail?: string, kind?: LibraryResourceKind) =>
      openDialog({ type: 'membership', key, title, detail, kind }),
  };
}

export type WorkspaceState = ReturnType<typeof useWorkspaces>;

function WorkspaceIcon({ space }: { space: Workspace }) {
  const Icon = icons[space.icon];
  return <Icon aria-hidden="true" data-workspace-accent={space.accent} />;
}

export function WorkspaceSwitcher({ state }: { state: WorkspaceState }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const t = useGameText();
  function label(space: Workspace) {
    if (space.id === 'games' && space.name === 'Games') return t('Games', '游戏', '遊戲');
    if (space.id === 'all' && space.name === 'All') return t('All', '全部', '全部');
    if (space.id === 'work' && space.name === 'Work') return t('Work', '工作', '工作');
    return space.name;
  }
  const { active, dialog } = state;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              ref={trigger}
              className="workspace-trigger"
              variant="ghost"
              aria-label={t('Switch workspace', '切换工作区', '切換工作區')}
              aria-description={label(active)}
              title={label(active)}
            />
          }
        >
          <WorkspaceIcon space={active} />
          <span>{label(active)}</span>
          <ChevronDown aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="workspace-menu" finalFocus={!dialog}>
          {state.all
            .filter((space) => !space.hidden)
            .map((space) => (
              <DropdownMenuItem
                key={space.id}
                aria-current={space.id === active.id || undefined}
                onClick={() => state.switchTo(space.id)}
              >
                <WorkspaceIcon space={space} />
                <span>{label(space)}</span>
                {space.id === active.id && <Check aria-hidden="true" />}
              </DropdownMenuItem>
            ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={state.create}>
            <Plus aria-hidden="true" /> {t('New workspace', '新工作区', '新增工作區')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={state.manage}>
            <Settings2 aria-hidden="true" /> {t('Manage workspaces', '管理工作区', '管理工作區')}
          </DropdownMenuItem>
          {state.temporary && <p role="status">{warning}</p>}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) state.setDialog(undefined);
          }}
        >
          <DialogContent
            className="workspace-dialog"
            finalFocus={() => (state.opener.current?.isConnected ? state.opener.current : trigger.current)}
          >
            {dialog.type === 'manage' ? (
              <Manage state={state} />
            ) : dialog.type === 'membership' ? (
              <Membership state={state} item={dialog} />
            ) : (
              <WorkspaceEditor state={state} editing={dialog.type === 'edit' ? dialog.space : undefined} />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function Choice<Value extends string>({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: { value: Value; label: string }[];
  value: Value;
  change: (value: Value) => void;
}) {
  return (
    <div className="workspace-choice">
      <span>{label}</span>
      <Select
        items={options}
        value={value}
        onValueChange={(next) => {
          if (next !== null) change(next);
        }}
      >
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="workspace-options">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Manage({ state }: { state: WorkspaceState }) {
  const { all, active, startup, change } = state;
  const visible = all.filter((space) => !space.hidden);
  function move(index: number, offset: number) {
    const next = [...all];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    change({ all: next });
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Manage workspaces</DialogTitle>
        <DialogDescription>Reorder, edit or hide workspaces on this device.</DialogDescription>
      </DialogHeader>
      {/* Reset the selector when hiding a row so its old options cannot overwrite the fallback. */}
      <Choice
        key={visible.length}
        label="Open at startup"
        value={startup ?? ''}
        options={[
          { value: '', label: 'Last used view and workspace' },
          ...visible.map((space) => ({ value: space.id, label: space.name })),
        ]}
        change={(id) => change({ startup: id || null })}
      />
      <ul className="workspace-rows">
        {all.map((space, index) => {
          const { id, name, hidden } = space;
          const hideLabel = (hidden ? 'Show ' : 'Hide ') + name;
          return (
            <li key={id}>
              <Button
                variant="ghost"
                className="workspace-edit"
                aria-label={'Edit ' + name}
                onClick={() => state.setDialog({ type: 'edit', space })}
              >
                <WorkspaceIcon space={space} />
                <span>
                  <strong>{name}</strong>
                  <small>
                    {hidden ? 'Hidden · ' : active.id === id ? 'Current · ' : ''}
                    {ruleNames[space.rule]}
                  </small>
                </span>
                <Pencil aria-hidden="true" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={index === 0}
                title="Move up"
                aria-label={'Move ' + name + ' up'}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={index === all.length - 1}
                title="Move down"
                aria-label={'Move ' + name + ' down'}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden="true" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={id === 'all'}
                title={id === 'all' ? 'Always visible' : hideLabel}
                aria-label={id === 'all' ? name + ' is always visible' : hideLabel}
                onClick={() => change({ all: all.map((row) => (row.id === id ? { ...row, hidden: !hidden } : row)) })}
              >
                {hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </Button>
            </li>
          );
        })}
      </ul>
      {state.temporary && <p role="status">{warning}</p>}
      <DialogFooter className="workspace-actions">
        <Button className="workspace-new" variant="outline" onClick={state.create}>
          <Plus aria-hidden="true" />
          New workspace
        </Button>
        <Button onClick={() => state.setDialog(undefined)}>Done</Button>
      </DialogFooter>
    </>
  );
}

function WorkspaceEditor({ state, editing }: { state: WorkspaceState; editing: Workspace | undefined }) {
  const [draft, setDraft] = useState(() => editing ?? newWorkspace(crypto.randomUUID()));
  const [deleting, setDeleting] = useState(false);
  const permanent = draft.id === 'all';
  const duplicate = state.all.some(
    (space) => space.id !== draft.id && workspaceName(space.name) === workspaceName(draft.name),
  );
  const invalid = !draft.name.trim() || duplicate;
  const change = (patch: Partial<Workspace>) => setDraft((current) => ({ ...current, ...patch }));
  const cancel = () =>
    editing || (state.dialog?.type === 'create' && state.dialog.fromManager)
      ? state.manage()
      : state.setDialog(undefined);
  function save() {
    if (invalid) return;
    // An import can finish while the editor is open. Keep its item references.
    const latest = state.all.find((space) => space.id === draft.id) ?? draft;
    const next = { ...draft, name: draft.name.trim(), included: latest.included, excluded: latest.excluded };
    const includes = membershipOf(next);
    next.pins = latest.pins.filter(includes);
    next.recent = next.showRecent && next.rule !== 'games' ? latest.recent.filter(includes) : [];
    if (editing) {
      state.change({ all: state.all.map((space) => (space.id === editing.id ? next : space)) });
      state.manage();
    } else {
      state.change({ all: [...state.all, next], current: next.id }, () => state.setDialog(undefined));
    }
  }

  if (deleting && editing)
    return (
      <>
        <DialogHeader>
          <DialogTitle>Delete {editing.name}?</DialogTitle>
          <DialogDescription>
            This removes the workspace and its pins. Your resources, games, tools and files stay in place.
            {state.active.id === editing.id && state.startup === editing.id
              ? ' The full library will open now and at startup.'
              : state.active.id === editing.id
                ? ' The full library will open.'
                : state.startup === editing.id && ' Startup will open the full library.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button autoFocus variant="ghost" onClick={() => setDeleting(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              state.change({ all: state.all.filter((space) => space.id !== editing.id) }, state.manage);
            }}
          >
            Delete workspace
          </Button>
        </DialogFooter>
      </>
    );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing ? 'Edit workspace' : 'New workspace'}</DialogTitle>
        <DialogDescription>
          {permanent
            ? 'This workspace always shows the full library.'
            : 'Choose what joins automatically. Use an item’s menu to add or remove it individually.'}
        </DialogDescription>
      </DialogHeader>
      <form
        className="workspace-editor"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label>
          Workspace name
          <Input
            autoFocus
            autoComplete="off"
            placeholder="Studio"
            value={draft.name}
            aria-invalid={duplicate}
            maxLength={64}
            onChange={(event) => change({ name: event.currentTarget.value })}
          />
        </label>
        {duplicate && <span role="alert">A workspace already uses this name.</span>}
        {!permanent && (
          <Choice
            label="Include"
            options={workspaceRules.map((value) => ({ value, label: ruleNames[value] }))}
            value={draft.rule}
            change={(rule) => change({ rule })}
          />
        )}
        <div className="workspace-fields">
          <Choice
            label="Theme"
            options={workspaceThemes.map((value) => ({ value, label: themes[value] }))}
            value={draft.theme}
            change={(theme) => change({ theme })}
          />
          <Choice
            label="Layout"
            options={[
              { value: 'list', label: 'List' },
              { value: 'grid', label: 'Grid' },
            ]}
            value={draft.layout}
            change={(layout) => change({ layout })}
          />
        </div>
        <fieldset>
          <legend>Icon</legend>
          <ToggleGroup
            aria-label="Icon"
            value={[draft.icon]}
            onValueChange={([value]) => {
              const icon = workspaceIcons.find((icon) => icon === value);
              if (icon) change({ icon });
            }}
          >
            {workspaceIcons.map((icon) => {
              const Icon = icons[icon];
              return (
                <ToggleGroupItem key={icon} value={icon} aria-label={icon} title={icon}>
                  <Icon aria-hidden="true" />
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </fieldset>
        <fieldset>
          <legend>Accent</legend>
          <ToggleGroup
            aria-label="Accent"
            value={[draft.accent]}
            onValueChange={([value]) => {
              const accent = workspaceAccents.find((accent) => accent === value);
              if (accent) change({ accent });
            }}
          >
            {workspaceAccents.map((accent) => (
              <ToggleGroupItem
                key={accent}
                value={accent}
                aria-label={accent}
                title={accent}
                data-workspace-accent={accent}
              >
                <span>{draft.accent === accent && <Check aria-hidden="true" />}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </fieldset>
        <fieldset>
          <legend>Show in this workspace</legend>
          <div className="workspace-visibility">
            <label>
              <Checkbox
                checked={draft.showExtensions}
                onCheckedChange={(showExtensions) => change({ showExtensions })}
              />{' '}
              Extensions tab
            </label>
            {draft.rule !== 'games' && (
              <label>
                <Checkbox checked={draft.showRecent} onCheckedChange={(showRecent) => change({ showRecent })} />{' '}
                Recently used
              </label>
            )}
          </div>
        </fieldset>
        <DialogFooter className="workspace-actions">
          {editing && !permanent && (
            <Button type="button" variant="ghost" className="workspace-delete" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden="true" /> Delete
            </Button>
          )}
          <Button variant="ghost" type="button" onClick={cancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={invalid}>
            {editing ? 'Save changes' : 'Create workspace'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

function membershipLabel(space: Workspace, key: WorkspaceKey, included: boolean, kind?: LibraryResourceKind) {
  if (space.id === 'all') return 'Always included';
  if (!included && space.pins.includes(key)) return 'Pin will be removed';
  if (included !== matchesRule(space, key, kind)) return included ? 'Added individually' : 'Excluded';
  return ruleNames[space.rule];
}

function Membership({
  state,
  item,
}: {
  state: WorkspaceState;
  item: Extract<WorkspaceDialog, { type: 'membership' }>;
}) {
  type Change = { included: boolean; pinned: boolean };
  const contains = (space: Workspace) =>
    space.included.includes(item.key) ||
    (!space.excluded.includes(item.key) && matchesRule(space, item.key, item.kind));
  const [changes, setChanges] = useState(new Map<string, Change>());
  const close = () => state.setDialog(undefined);
  const update = (id: string, value: Change) => setChanges((current) => new Map(current).set(id, value));
  function save() {
    if (changes.get(state.active.id)?.included === false) state.opener.current = null;
    state.change({
      all: state.all.map((space) => {
        const change = changes.get(space.id);
        if (!change) return space;
        const next = contains(space) === change.included ? space : withMembership(space, [item.key], change.included);
        return change.included ? withPin(next, item.key, change.pinned) : next;
      }),
    });
    close();
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{item.title}</DialogTitle>
        <DialogDescription>{item.detail || (item.key.startsWith('game:') ? 'Game' : 'Tool')}</DialogDescription>
      </DialogHeader>
      <fieldset>
        <legend>Show in workspaces</legend>
        <ul className="workspace-rows">
          {state.all.map((space) => {
            const change = changes.get(space.id);
            const included = change?.included ?? contains(space);
            const pinned = change?.pinned ?? space.pins.includes(item.key);
            const pinLabel = (included && pinned ? 'Unpin from ' : 'Pin in ') + space.name;
            return (
              <li key={space.id}>
                <label>
                  <Checkbox
                    checked={included}
                    aria-label={space.name}
                    disabled={space.id === 'all'}
                    onCheckedChange={(value) => update(space.id, { included: value, pinned })}
                  />
                  <WorkspaceIcon space={space} />
                  <span>
                    <strong>{space.name}</strong>
                    <small>
                      {space.hidden && 'Hidden · '}
                      {membershipLabel(space, item.key, included, item.kind)}
                    </small>
                  </span>
                </label>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={pinLabel}
                  title={pinLabel}
                  disabled={!included}
                  aria-pressed={included && pinned}
                  onClick={() => update(space.id, { included, pinned: !pinned })}
                >
                  <Pin fill={included && pinned ? 'currentColor' : 'none'} aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <DialogFooter>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button onClick={save}>Save changes</Button>
      </DialogFooter>
    </>
  );
}
