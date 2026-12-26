import { useState, type ReactNode } from 'react';
import { FolderOpen, Star, Tags, Users } from 'lucide-react';
import type { Entry, LabelKind, LibraryFilter, OrganizationChange, Scope, View } from '@rezics/vault';
import { organization, type Label as SavedLabel, type OrganizationView } from '@rezics/vault/view';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { CancelPrompt, Failure, Field, Prompt, useClient, useTask } from './ui';
import { items, text } from './messages';
import { writable } from './model';
import { IdleWarning, useEditorActivity } from './editor-activity';
import { useProfileDestination } from './vault-profile';
import { folderNames, labelHints, Reference, tagNames } from './references';

const categories = {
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
    <NativeSelect
      className="min-w-0 flex-1"
      aria-label="Item type"
      value={value}
      onChange={(e) => change(e.target.value as LibraryFilter['category'])}
    >
      {Object.entries(categories).map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </NativeSelect>
  );
}

export function describeFilter(f: LibraryFilter, tags: Map<string, string>) {
  return [
    categories[f.category],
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

function useOrganization(view: View, scope: Scope) {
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
  const [region] = useState(() => document.activeElement?.closest('main'));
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
      <Label className="grid gap-2">
        {parent ? items.parent : items.folder}
        <NativeSelect className="w-full" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">{items.noFolder}</option>
          {!parent && <option value="new">New folder…</option>}
          {[...folders].map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </NativeSelect>
      </Label>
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
                <Label className="grid gap-2">
                  Personal tag
                  <NativeSelect
                    value={filter.tag ?? ''}
                    className="w-full"
                    onChange={(e) => setFilter({ ...filter, tag: e.target.value || undefined })}
                  >
                    <option value="">Any tag</option>
                    {invalid && <option value={filter.tag}>Missing tag</option>}
                    {[...tagNames(org)].map(([id, title]) => (
                      <option value={id} key={id}>
                        {title}
                      </option>
                    ))}
                  </NativeSelect>
                </Label>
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

export function Organize({ view, row, scope, close }: { view: View; row: Entry; scope: Scope; close: () => void }) {
  const org = organization(view, scope);
  const target = row.item;
  const place = org.places.get(target);
  const [favorite, setFavorite] = useState(!!place?.favorite);
  const [folder, setFolder] = useState(place?.folder ?? '');
  const [newFolder, setNewFolder] = useState('');
  const [tags, setTags] = useState(() => new Set(place?.tags));
  const [tag, setTag] = useState('');
  const { submit, warning, blocked } = useOrganization(view, scope);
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
          <bdi>{row.value.title}</bdi> ·{' '}
          {row.value.username ? <bdi>{row.value.username}</bdi> : <Reference label={items.id} value={row.item} />}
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
