import { useState, type ReactNode } from 'react';
import { FolderOpen, Star, Tags, Users } from 'lucide-react';
import {
  categories,
  type Entry,
  type LabelKind,
  type LibraryFilter,
  type OrganizationChange,
  type Scope,
  type View,
} from '@rezics/vault';
import { organization, type Label as SavedLabel, type OrganizationView } from '@rezics/vault/view';
import { ListRowControl } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { ChoiceField } from '@rezics/ui/choice-field';
import { CancelPrompt, Failure, Field, Prompt, useClient, useTask } from './ui';
import { items, kinds, text } from './messages';
import { websiteHost } from './item-list';
import { writable } from './model';
import { IdleWarning, useEditorActivity } from './editor-activity';
import { useProfileDestination } from './vault-profile';
import { ChoiceHint, folderNames, labelHints, Reference, tagNames } from './references';

const categoryLabels = {
  all: 'All types',
  logins: 'Logins',
  passkeys: 'Passkeys',
  authenticators: 'Authenticators',
  notes: 'Notes',
  identities: 'Identities',
  developer: 'Developer keys',
  files: 'Files',
} satisfies Record<LibraryFilter['category'], string>;

export function Category({
  value,
  change,
}: {
  value: LibraryFilter['category'];
  change: (value: LibraryFilter['category']) => void;
}) {
  return (
    <ChoiceField
      aria-label="Item type"
      className="flex-1"
      value={value}
      items={categories.map((value) => ({ value, label: categoryLabels[value] }))}
      onValueChange={change}
    />
  );
}

export function describeFilter(f: LibraryFilter, tags: Map<string, string>) {
  return [
    categoryLabels[f.category],
    f.query && '“' + f.query + '”',
    f.tag && (tags.get(f.tag) ?? 'Missing tag'),
    f.favorite && 'Favorites',
    f.withoutPasskey && 'No saved passkey',
  ]
    .filter(Boolean)
    .join(' · ');
}

function ScopeNote({ view, scope }: { view: View; scope: Scope }) {
  return (
    <>
      <bdi>{view.name}</bdi> ·{' '}
      {scope === 'personal'
        ? 'Only you can see these changes.'
        : 'Everyone with full vault access can see these changes. Folders and tags never grant access.'}
    </>
  );
}

function useOrganization(view: View, scope: Scope, trigger?: HTMLButtonElement) {
  const client = useClient();
  const task = useTask();
  useEditorActivity('item');
  const identity = useProfileDestination(view.directory.id + scope);
  const key = JSON.stringify([
    view.directory.id,
    view.directory.epoch,
    (scope === 'personal' ? view.personal : view.heads)
      ?.filter((e) => e.value.organization)
      .map((e) => e.id)
      .sort(),
  ]);
  const [start] = useState(key);
  const [region] = useState(() => (trigger ?? document.activeElement)?.closest('main'));
  const changed = start !== key;
  return {
    submit(changes: OrganizationChange[], done: () => void, erase?: { item: string; code: string }) {
      task.run(async () => {
        identity.check();
        if (changed) throw Error('Organization changed. Reopen to review the new values.');
        if (erase)
          await client.destroy(
            scope === 'personal' ? client.snapshot().profileId! : view.directory.id,
            'item',
            erase.item,
            erase.code,
          );
        else if (changes.length) await client.organize(view, scope, changes);
        done();
        // The selected item can remount after a new projection. Return to its
        // command, or to the destination heading after creating/deleting a label.
        requestAnimationFrame(() => {
          if (trigger) {
            // Moving out of a matching folder can remove the row from search results.
            const target = trigger.isConnected
              ? trigger
              : region?.querySelector<HTMLInputElement>('input[type="search"]');
            target?.focus({ preventScroll: true });
            return;
          }
          const result =
            region?.querySelector<HTMLElement>('[data-organize="' + scope + '"]') ??
            region?.querySelector<HTMLElement>('[data-library-title]') ??
            region?.querySelector<HTMLElement>('article[tabindex]');
          result?.focus({ preventScroll: true });
        });
      });
    },
    warning: (
      <>
        <IdleWarning />
        {identity.review && (
          <>
            {identity.destination}
            {identity.review}
          </>
        )}
        <Failure
          message={changed && !task.pending ? 'Organization changed. Reopen to review the new values.' : task.error}
        />
      </>
    ),
    blocked: identity.blocked || task.pending || changed,
  };
}

function Check({
  checked,
  change,
  children,
}: {
  checked: boolean;
  change: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Label className="ui-touch-target justify-start leading-snug wrap-anywhere">
      <Checkbox checked={checked} onCheckedChange={(v) => change(v === true)} />
      {children}
    </Label>
  );
}

function Location({
  org,
  item,
  folder,
  setFolder,
  parent,
}: {
  org: OrganizationView;
  item: string;
  folder: string;
  setFolder: (id: string) => void;
  parent?: boolean;
}) {
  const conflict = org.places.get(item)?.conflict;
  const folders = folderNames(org, item);
  return (
    <div className="grid min-w-0 gap-2">
      {conflict && (
        <p role="alert" className="text-sm">
          Location conflict ·{' '}
          {conflict
            .map((id) => (id ? (folders.get(id) ?? org.labels.get(id)?.title ?? 'Missing folder') : items.noFolder))
            .join(' / ')}
          . Choose a location to repair it.
        </p>
      )}
      <ChoiceField
        label={parent ? items.parent : items.folder}
        value={folder}
        onValueChange={setFolder}
        items={[
          { value: '', label: items.noFolder },
          ...(parent ? [] : [{ value: 'new', label: 'New folder…' }]),
          ...[...folders].map(([value, label]) => ({ value, label })),
        ]}
      />
    </div>
  );
}

export function LabelEditor({
  view,
  scope,
  kind,
  label,
  parent,
  initial,
  close,
  done,
}: {
  view: View;
  scope: Scope;
  kind: LabelKind;
  label?: SavedLabel;
  parent?: string;
  initial?: LibraryFilter;
  close: () => void;
  done: (id?: string) => void;
}) {
  const org = organization(view, scope);
  const [item] = useState(() => label?.item ?? crypto.randomUUID());
  const place = org.places.get(item);
  const [folder, setFolder] = useState(place?.folder ?? parent ?? '');
  const [title, setTitle] = useState(label?.title ?? '');
  const [filter, setFilter] = useState<LibraryFilter>(label?.filter ?? initial ?? { category: 'all' });
  const [remove, setRemove] = useState(false);
  const [permanent, setPermanent] = useState(false);
  const state = useClient().snapshot();
  const canErase = !state.delegation && (scope === 'personal' || view.directory.owner === state.profileId);
  const { submit, warning, blocked } = useOrganization(view, scope);
  const occupied =
    kind === 'folder' && [...org.places.values()].some((p) => p.folder === item || p.conflict?.includes(item));
  const name = kind === 'filter' ? 'saved filter' : kind;
  const invalid = !!filter.tag && org.labels.get(filter.tag)?.type !== 'tag';
  const hint = label && labelHints(org).get(label.item);
  return (
    <Prompt
      title={remove ? 'Delete ' + name + '?' : (label ? 'Edit ' : 'New ') + name}
      description={
        <>
          <ScopeNote view={view} scope={scope} />
          {hint && (
            <>
              {' '}
              · <bdi className="font-mono">{hint}</bdi>
            </>
          )}
        </>
      }
      close={close}
    >
      <form
        autoComplete="off"
        className="grid min-w-0 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const changes: OrganizationChange[] = [];
          if (remove || !label || label.versions || title.trim() !== label.title || kind === 'filter')
            changes.push({ type: kind, item, title, removed: remove, filter });
          if (!remove && kind === 'folder' && (place?.conflict || (place?.folder ?? '') !== folder))
            changes.push({ type: 'location', target: item, folder: folder || undefined });
          const code = String(new FormData(e.currentTarget).get('destruction') ?? '').trim();
          submit(
            changes,
            () => done(remove ? undefined : item),
            remove && permanent && canErase ? { item, code } : undefined,
          );
        }}
      >
        {remove ? (
          <>
            <p>
              Delete <bdi>{label?.title}</bdi>? All items will stay in the vault.
            </p>
            {canErase && (
              <Check checked={permanent} change={setPermanent}>
                Permanently erase earlier versions too
              </Check>
            )}
            {canErase && permanent && (
              <Field
                label={scope === 'personal' ? 'Personal organization destruction code' : text.destructionCode}
                name="destruction"
                required
                type="password"
                hint={
                  (scope === 'personal'
                    ? 'Find the code in Settings on the device that first saved your organization. '
                    : '') +
                  'Erasure cannot be undone. Existing backups may still contain this ' +
                  name +
                  '.'
                }
              />
            )}
          </>
        ) : (
          <>
            {label?.versions && (
              <p role="alert" className="text-sm">
                Conflicting edits · {label.versions.join(' / ')}. Save the name to keep or delete this {name}.
              </p>
            )}
            <Field label={items.title} value={title} onChange={(e) => setTitle(e.target.value)} required />
            {kind === 'folder' && <Location org={org} item={item} folder={folder} setFolder={setFolder} parent />}
            {kind === 'filter' && (
              <>
                <Category
                  value={filter.category}
                  change={(category) =>
                    setFilter({ ...filter, category, withoutPasskey: category === 'logins' && filter.withoutPasskey })
                  }
                />
                <Field
                  label="Search terms"
                  value={filter.query ?? ''}
                  onChange={(e) => setFilter({ ...filter, query: e.target.value })}
                />
                <ChoiceField
                  label="Personal tag"
                  value={filter.tag ?? ''}
                  onValueChange={(tag) => setFilter({ ...filter, tag: tag || undefined })}
                  items={[
                    { value: '', label: 'Any tag' },
                    ...(invalid ? [{ value: filter.tag!, label: 'Missing tag' }] : []),
                    ...[...tagNames(org)].map(([value, label]) => ({ value, label })),
                  ]}
                />
                <Check checked={!!filter.favorite} change={(favorite) => setFilter({ ...filter, favorite })}>
                  Favorites only
                </Check>
                {filter.category === 'logins' && (
                  <Check
                    checked={!!filter.withoutPasskey}
                    change={(withoutPasskey) => setFilter({ ...filter, withoutPasskey })}
                  >
                    No passkey visible in this vault
                  </Check>
                )}
              </>
            )}
            {occupied && <p className="text-sm text-muted-foreground">{items.folderOccupied}</p>}
          </>
        )}
        {warning}
        <div className="flex flex-wrap justify-end gap-2">
          {label && !remove && (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-destructive"
              disabled={occupied}
              onClick={() => setRemove(true)}
            >
              Delete {name}
            </Button>
          )}
          <CancelPrompt />
          <Button
            variant={remove ? 'destructive' : 'default'}
            disabled={blocked || (!remove && (!title.trim() || invalid))}
            type="submit"
          >
            {remove ? (permanent ? 'Erase permanently' : 'Delete') : text.save}
          </Button>
        </div>
      </form>
    </Prompt>
  );
}

export type ItemChoice = { personal: string; shared: string; hint?: string };

export function Placement({ choice }: { choice: ItemChoice }) {
  return (
    <>
      {(['personal', 'shared'] as const).map((scope) => {
        const path = choice[scope];
        if (!path) return null;
        const Icon = scope === 'personal' ? FolderOpen : Users;
        return (
          <span key={scope} className="mt-1 flex items-start gap-1.5">
            <Icon aria-hidden className="mt-0.5 size-3 shrink-0" />
            <span>
              {scope === 'personal' ? 'My folder' : 'Shared folder'} ·{' '}
              <bdi className="font-semibold text-foreground">{path}</bdi>
            </span>
          </span>
        );
      })}
    </>
  );
}

export function OrganizeShortcut({
  view,
  row,
  describedBy,
  choice,
}: {
  view: View;
  row: Entry;
  describedBy: string;
  choice?: ItemChoice;
}) {
  const [trigger, setTrigger] = useState<HTMLButtonElement>();
  return (
    <ListRowControl>
      <Button
        size="icon"
        variant="ghost"
        className="ui-touch-target text-muted-foreground"
        aria-label="Organize for me"
        aria-describedby={describedBy}
        title="Organize for me"
        onClick={(event) => setTrigger(event.currentTarget)}
      >
        <Tags />
      </Button>
      {trigger && (
        <Organize
          view={view}
          row={row}
          choice={choice}
          trigger={trigger}
          scope="personal"
          close={() => setTrigger(undefined)}
        />
      )}
    </ListRowControl>
  );
}

export function Organize({
  view,
  row,
  scope,
  choice,
  trigger,
  close,
}: {
  view: View;
  row: Entry;
  scope: Scope;
  choice?: ItemChoice;
  trigger?: HTMLButtonElement;
  close: () => void;
}) {
  const org = organization(view, scope);
  const host = websiteHost(row.value);
  const target = row.item;
  const place = org.places.get(target);
  const [favorite, setFavorite] = useState(!!place?.favorite);
  const [folder, setFolder] = useState(place?.folder ?? '');
  const [newFolder, setNewFolder] = useState('');
  const [tags, setTags] = useState(() => new Set(place?.tags));
  const [tag, setTag] = useState('');
  const { submit, warning, blocked } = useOrganization(view, scope, trigger);
  return (
    <Prompt
      title={scope === 'personal' ? 'Organize for me' : 'Organize for everyone'}
      description={<ScopeNote view={view} scope={scope} />}
      close={close}
    >
      <form
        autoComplete="off"
        className="grid min-w-0 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const changes: OrganizationChange[] = [];
          if (favorite !== !!place?.favorite) changes.push({ type: 'favorite', target, active: favorite });
          if (folder === 'new') {
            const item = crypto.randomUUID();
            changes.push({ type: 'folder', item, title: newFolder }, { type: 'location', target, folder: item });
          } else if (place?.conflict || (place?.folder ?? '') !== folder)
            changes.push({ type: 'location', target, folder: folder || undefined });
          for (const tag of new Set([...tags, ...(place?.tags ?? [])])) {
            if (tags.has(tag) !== !!place?.tags.has(tag))
              changes.push({ type: 'membership', target, tag, active: tags.has(tag) });
          }
          if (tag.trim()) {
            const item = crypto.randomUUID();
            changes.push(
              { type: 'tag', title: tag.trim(), item },
              { type: 'membership', target, tag: item, active: true },
            );
          }
          submit(changes, close);
        }}
      >
        <p className="text-sm font-semibold wrap-anywhere">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <bdi>{row.value.title}</bdi>
            {choice?.hint && <ChoiceHint item={choice.hint} />}
          </span>
          <span className="block font-normal">
            {kinds[row.value.kind]}
            {row.value.username && (
              <>
                {' '}
                · <bdi>{row.value.username}</bdi>
              </>
            )}
          </span>
          {!row.value.username && !choice?.hint && <Reference label={items.id} value={row.item} />}
          <span className="block text-xs font-normal text-muted-foreground">
            {host && host !== row.value.title && <bdi className="block">{host}</bdi>}
            {choice && <Placement choice={choice} />}
          </span>
        </p>
        {scope === 'personal' && (
          <Check checked={favorite} change={setFavorite}>
            <Star className="size-4" />
            Favorite
          </Check>
        )}
        <Location org={org} item={target} folder={folder} setFolder={setFolder} />
        {folder === 'new' && (
          <Field label="New folder name" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} required />
        )}
        <fieldset className="grid min-w-0 gap-2">
          <legend className="sr-only">{items.tags}</legend>
          <div className="grid max-h-44 min-w-0 overflow-y-auto">
            {[...tagNames(org)].map(([item, title]) => (
              <Check
                key={item}
                checked={tags.has(item)}
                change={(checked) => {
                  const next = new Set(tags);
                  if (checked) next.add(item);
                  else next.delete(item);
                  setTags(next);
                }}
              >
                <bdi>{title}</bdi>
              </Check>
            ))}
          </div>
          <Field label="New tag" value={tag} onChange={(e) => setTag(e.target.value)} />
        </fieldset>
        {warning}
        <div className="flex justify-end gap-2">
          <CancelPrompt />
          <Button type="submit" disabled={blocked}>
            {scope === 'personal' ? 'Save' : 'Save for everyone'}
          </Button>
        </div>
      </form>
    </Prompt>
  );
}

export function ItemOrganization({ view, row, open }: { view: View; row: Entry; open: (scope: Scope) => void }) {
  const profile = useClient().snapshot().profileId!;
  const shared = writable(view, profile);
  return (
    <div className="grid min-w-0 gap-2">
      {(['personal', 'shared'] as const).map((mode) => {
        const org = organization(view, mode);
        const place = org.places.get(row.item);
        const mine = mode === 'personal';
        const path = place?.folder && folderNames(org).get(place.folder);
        const names = tagNames(org);
        const tags = [...(place?.tags ?? [])].map((id) => names.get(id));
        const canChange = mine || shared;
        if (!mine && !place && (!shared || (view.directory.members.length === 1 && !org.labels.size))) return null;
        return (
          <div key={mode} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
            {canChange && (
              <Button data-organize={mode} className="ui-control" variant="outline" onClick={() => open(mode)}>
                {mine ? <Tags /> : <Users />}
                {place?.conflict ? 'Repair location' : mine ? 'Organize' : 'Organize for everyone'}
              </Button>
            )}
            {!canChange && <span>Shared</span>}
            {place?.favorite && <Star className="size-4 fill-current" aria-label="Favorite" />}
            {path && (
              <span className="flex min-w-0 items-center gap-1">
                <FolderOpen className="size-4 shrink-0" />
                <bdi>{path}</bdi>
              </span>
            )}
            {tags.map((name, i) => (
              <bdi key={i} className="rounded-md bg-muted px-2 py-1">
                {name}
              </bdi>
            ))}
            {place?.conflict && <span role="alert">Location conflict</span>}
          </div>
        );
      })}
    </div>
  );
}
