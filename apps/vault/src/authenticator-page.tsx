import { vaultChoices, choiceLabels, folderNames } from './references';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Clock3, Eye, EyeOff, FolderPlus, GitMerge, Plus, ArrowLeft, ShieldCheck } from 'lucide-react';
import type { Content, Entry, Scope, View } from '@rezics/vault';
import { initials } from '@rezics/ui/avatar-initials';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import { AuthenticatorCode } from './authenticator-code';
import { Editor, type Draft } from './editor';
import { ItemDetails } from './item-details';
import { folderPath, itemFolder, organization } from '@rezics/vault/view';
import { hasCode, inFolder } from './folders';
import { LabelEditor } from './organization';
import { LocalChoice } from './local-choice';
import { searchIndex, useItemList, useItemOrder } from './item-list';
import { codes, items, kinds, text } from './messages';
import { group, writable, type Groups } from './model';
import { useClient } from './ui';

type Account = { view: View; groups: Groups; row: Entry; path: string };
const codeKey = (view: View, revision: string) => view.directory.id + '/' + view.directory.epoch + '/' + revision;
const identity = ({ view, row }: Account) => codeKey(view, row.id);

function focusAccount(button: HTMLButtonElement) {
  button.focus({ preventScroll: true });
  button.closest('li')?.scrollIntoView({ block: 'center' });
}

function folderFilters(vaults: View[], scope: string) {
  const folders = new Map<string, { label: string; vault: string; id: string; mode: Scope }>();
  const names = choiceLabels(
    vaults,
    (view) => view.directory.id,
    (view) => view.name,
  );
  for (const view of vaults) {
    const vault = view.directory.id;
    if (scope && scope !== vault) continue;
    const prefix = !scope && vaults.length > 1 ? names.get(vault) + ' / ' : '';
    for (const mode of ['personal', 'shared'] as const)
      for (const [id, path] of folderNames(organization(view, mode))) {
        folders.set(vault + '/' + mode + '/' + id, {
          label: prefix + (mode === 'shared' ? 'Shared / ' : '') + path,
          vault,
          id,
          mode,
        });
      }
  }
  return folders;
}

function accounts(vaults: View[], scope: string, folder: string) {
  const [vault, mode, parent] = folder.split('/');
  const results: (Account & { words: string })[] = [];
  for (const view of vaults) {
    if (scope && scope !== view.directory.id) continue;
    const groups = group(view.heads);
    const personal = organization(view);
    const shared = organization(view, 'shared');
    const org = mode === 'shared' ? shared : personal;
    const words = searchIndex(groups, personal, shared);
    for (const row of view.heads) {
      const location = itemFolder(org, row);
      if (!hasCode(row)) continue;
      if (folder === 'none') {
        if (location) continue;
      } else if (folder && (vault !== view.directory.id || !parent || !inFolder(org, row, parent))) continue;
      const path = [view.name, ...folderPath(org, location).map((f) => f.title)].join(' / ');
      results.push({ view, groups, row, path, words: view.name.toLocaleLowerCase() + ' ' + words(row) });
    }
  }
  return results;
}

function orderAccounts<T extends Account>(rows: T[], sort: 'title' | 'vault', direction: 'asc' | 'desc') {
  return [...rows].sort((a, b) => {
    const title =
      a.row.value.title.localeCompare(b.row.value.title) ||
      (a.row.value.username ?? '').localeCompare(b.row.value.username ?? '');
    const vault = a.view.name.localeCompare(b.view.name);
    const order =
      sort === 'title' ? title || vault : vault || a.view.directory.id.localeCompare(b.view.directory.id) || title;
    return (direction === 'asc' ? 1 : -1) * (order || identity(a).localeCompare(identity(b)));
  });
}

// One read per visible vault. Keep only the material needed by client.otp
// so embedded codes never leave passwords or notes in the page state.
function useCodeValues(visible: Account[]) {
  const client = useClient();
  const [attempt, setAttempt] = useState(0);
  const [values, setValues] = useState(new Map<string, Content | null>());
  const ids = visible.map(identity).join(',');
  useEffect(() => {
    let canceled = false;
    const requests = new Map<View, string[]>();
    const retained = new Map<string, Content | null>();
    for (const account of visible) {
      const key = identity(account);
      const current = values.get(key);
      if (current) {
        retained.set(key, current);
        continue;
      }
      const { view, row } = account;
      const list = requests.get(view) ?? [];
      list.push(row.id);
      requests.set(view, list);
    }
    setValues(retained);
    for (const [view, revisions] of requests) {
      void client
        .entries(view.directory.id, revisions)
        .catch(() => [])
        .then((entries) => {
          if (canceled) return;
          const result = new Map<string, Content | null>();
          for (const id of revisions) result.set(codeKey(view, id), null);
          for (const row of entries) {
            if (row.deleted || row.redacted || row.invalid || row.destroyed) continue;
            const { kind, title, otp, secret, otpSecret, localOtp } = row.value;
            result.set(codeKey(view, row.id), {
              kind,
              title,
              otp,
              localOtp,
              ...(kind === 'totp' ? { secret } : { otpSecret }),
            });
          }
          setValues((previous) => new Map([...previous, ...result]));
        });
    }
    return () => {
      canceled = true;
    };
  }, [client, ids, attempt]);
  return { values, retry: () => setAttempt((n) => n + 1) };
}

function AccountList({
  visible,
  hidden,
  open,
}: {
  visible: Account[];
  hidden: boolean;
  open: (account: Account) => void;
}) {
  const { values, retry } = useCodeValues(
    hidden ? [] : visible.filter(({ groups, row }) => groups.get(row.item)?.length === 1),
  );
  return (
    <ul className="vault-accounts">
      {visible.map((account) => {
        const { view, groups, row, path } = account;
        const { title, username, url, kind } = row.value;
        const versions = groups.get(row.item)!;
        const conflict = versions.length > 1;
        const key = identity(account);
        const content = values.get(key);
        const name = [title, username || url, path, conflict ? items.version(versions.indexOf(row) + 1) : '']
          .filter(Boolean)
          .join(' · ');
        return (
          <li className="vault-account min-w-0" key={key}>
            <Button
              variant="ghost"
              className="h-auto min-h-14 w-full justify-start gap-3 rounded-xl px-1.5 py-2 text-left whitespace-normal"
              aria-label={codes.open + ' · ' + name}
              title={name}
              data-account={key}
              onClick={() => open(account)}
            >
              <span className="vault-monogram" data-tone={(title.codePointAt(0) ?? 0) % 6} aria-hidden="true">
                {initials(title)}
              </span>
              <span className="min-w-0 flex-1">
                <bdi className="block text-base font-bold tracking-tight">{title}</bdi>
                <bdi className="block text-sm text-muted-foreground">{username || url || kinds[kind]}</bdi>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Button>
            {conflict ? (
              <p className="flex min-h-14 items-center px-1.5 text-sm text-muted-foreground">
                Open to review conflicting versions.
              </p>
            ) : hidden ? (
              <p className="flex h-14 items-center gap-3 px-1.5 text-muted-foreground">
                <EyeOff className="size-4" />
                {codes.hidden}
              </p>
            ) : content?.localOtp && !content.localOtp.seed ? (
              <p className="flex min-h-14 items-center px-1.5 text-sm text-muted-foreground">{codes.unavailable}</p>
            ) : content === null ? (
              <div className="flex min-h-14 items-center justify-between gap-2">
                <span className="text-destructive">{codes.failed}</span>
                <Button variant="outline" onClick={retry}>
                  {text.retry}
                </Button>
              </div>
            ) : content ? (
              <AuthenticatorCode value={content} account={name} />
            ) : (
              <div aria-busy="true" aria-label={items.loading} className="flex h-14 items-center">
                <div className="h-7 w-2/3 rounded-md bg-muted motion-safe:animate-pulse" />
              </div>
            )}
            <div className="grid gap-1 px-1.5 text-xs font-medium text-muted-foreground">
              <bdi className="font-semibold text-foreground">{path}</bdi>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                {row.value.localOtp ? codes.local : codes.portable}
                {conflict && (
                  <span className="ml-auto flex shrink-0 items-center gap-1 text-foreground" title={codes.collision}>
                    <GitMerge className="size-3.5" />
                    {items.version(versions.indexOf(row) + 1)}
                  </span>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function AuthenticatorPage({
  vaults,
  profile,
  preferred,
  selectVault,
  initialFolder,
}: {
  vaults: View[];
  profile: string;
  preferred: string;
  selectVault: (id: string) => void;
  initialFolder?: string;
}) {
  const client = useClient();
  const list = useItemList(24);
  const { sort, direction, sortMenu } = useItemOrder(list.first);
  const [hidden, setHidden] = useState(false);
  const [scope, setScope] = useState('');
  const [folder, setFolder] = useState(initialFolder ?? '');
  const [selected, select] = useState<{ vault: string; item: string }>();
  const [editor, setEditor] = useState<{ vault: string; draft: Draft }>();
  const activeScope = vaults.some((v) => v.directory.id === scope) ? scope : '';
  const folders = useMemo(() => folderFilters(vaults, activeScope), [vaults, activeScope]);
  const activeFolder = folder === 'none' || folders.has(folder) ? folder : '';
  const location = folders.get(activeFolder);
  const index = useMemo(() => accounts(vaults, activeScope, activeFolder), [vaults, activeScope, activeFolder]);
  const ordered = useMemo(() => orderAccounts(index, sort, direction), [index, sort, direction]);
  const results = useMemo(() => {
    const terms = list.query.split(/\s+/);
    return list.query ? ordered.filter(({ words }) => terms.every((term) => words.includes(term))) : ordered;
  }, [ordered, list.query]);
  const destinations = vaults.filter((v) => writable(v, profile));
  const target = location?.vault || activeScope;
  const destination =
    destinations.find((v) => v.directory.id === (target || preferred)) ?? (!target ? destinations[0] : undefined);
  const view = vaults.find((v) => v.directory.id === selected?.vault);
  const groups = useMemo(() => group(view?.heads ?? []), [view]);
  const versions = selected && groups.get(selected.item);
  const editing = vaults.find((v) => v.directory.id === editor?.vault);
  const editingGroups = useMemo(() => group(editing?.heads ?? []), [editing]);
  useEffect(() => {
    if (editor && (!editing || !writable(editing, profile, editor.draft.item))) setEditor(undefined);
  }, [editor, editing, profile]);
  const [folderEdit, editFolder] = useState<'new' | 'existing'>();
  const folderView = vaults.find((v) => v.directory.id === (target || preferred)) ?? vaults[0];
  const folderMode = location?.mode ?? 'personal';
  const canOrganize = folderView && (folderMode === 'personal' || writable(folderView, profile));
  function create() {
    if (!destination) return;
    setEditor({
      vault: destination.directory.id,
      draft: {
        item: crypto.randomUUID(),
        value: { kind: 'totp', title: '' },
        initialFolder: location && { scope: location.mode, id: location.id },
        parents: [],
      },
    });
  }
  const detail = useRef<HTMLElement>(null);
  const origin = useRef('');
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected && !versions) select(undefined);
    else if (selected) detail.current?.focus();
    else if (origin.current) {
      const button = [...(grid.current?.querySelectorAll<HTMLButtonElement>('[data-account]') ?? [])].find(
        (target) => target.dataset.account === origin.current,
      );
      if (button) focusAccount(button);
      else list.search.current?.focus();
      origin.current = '';
    }
  }, [selected, !!versions]);

  return (
    <div className="mx-auto min-w-0 max-w-[78rem] px-4 pb-8 sm:px-7 lg:px-9">
      {view && versions ? (
        <article className="mx-auto max-w-xl pt-5 outline-none" tabIndex={-1} ref={detail}>
          <Button className="ui-control mb-5" variant="ghost" onClick={() => select(undefined)}>
            <ArrowLeft />
            {codes.back}
          </Button>
          <h1 className="sr-only">{items.otp}</h1>
          <ItemDetails
            key={view.directory.id + '/' + versions[0]!.item}
            view={view}
            profile={profile}
            versions={versions}
            groups={groups}
            follow={(item) => select({ vault: view.directory.id, item })}
            edit={(draft) => setEditor({ vault: view.directory.id, draft })}
          />
        </article>
      ) : (
        <div ref={grid}>
          <header className="sticky top-0 z-10 grid gap-4 bg-background pt-4 pb-4 sm:gap-5 sm:pt-8">
            <div className="flex flex-wrap items-center gap-1 min-[360px]:gap-2">
              <h1 className="mr-auto text-[clamp(1.25rem,6vw,1.5rem)] font-bold tracking-tight sm:text-3xl">
                {items.otp}
              </h1>
              <Button
                size="icon"
                variant="ghost"
                className="ui-touch-target"
                onClick={() => setHidden(!hidden)}
                aria-label={hidden ? codes.show : codes.hide}
                title={hidden ? codes.show : codes.hide}
              >
                {hidden ? <Eye /> : <EyeOff />}
              </Button>
              {destination && (
                <Button className="ui-control max-[360px]:px-2" onClick={create}>
                  <Plus className="max-[360px]:hidden" />
                  {codes.add}
                </Button>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-center md:gap-4">
              {list.input(codes.search, codes.hint)}
              <div className="flex min-w-0 gap-2 md:max-w-[50%]">
                {vaults.length > 1 && (
                  <ChoiceField
                    aria-label={codes.filter}
                    className="flex-1 md:w-40 md:flex-initial"
                    value={activeScope}
                    items={[{ value: '', label: codes.all }, ...vaultChoices(vaults)]}
                    onValueChange={(id) => {
                      if (id) selectVault(id);
                      setScope(id);
                      setFolder('');
                      list.first();
                    }}
                  />
                )}
                {(folders.size > 0 || activeFolder || destination) && (
                  <LocalChoice
                    compact
                    label={codes.folder}
                    search={items.searchFolders}
                    choices={folders}
                    className="flex-1 md:w-48 md:flex-initial"
                    value={activeFolder}
                    fixed={[
                      { value: '', label: codes.folders },
                      { value: 'none', label: items.noFolder },
                    ]}
                    onValueChange={(id) => {
                      const folder = folders.get(id);
                      if (folder) selectVault(folder.vault);
                      setFolder(id);
                      list.first();
                    }}
                  />
                )}
                {canOrganize && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ui-touch-target shrink-0"
                    title={items.newFolder}
                    aria-label={items.newFolder}
                    onClick={() => editFolder('new')}
                  >
                    <FolderPlus />
                  </Button>
                )}
              </div>
            </div>
          </header>
          <ListToolbar
            label={items.otp}
            className="border-b pb-2"
            scopeClassName="flex-1"
            scope={
              <p role="status" className="min-w-0 text-xs font-semibold text-muted-foreground">
                {codes.count(results.length)}
                {vaults.length === 1 && ' · ' + vaults[0]!.name}
                {location && (
                  <Button
                    variant="link"
                    className="h-auto max-w-full px-2 py-0 text-xs"
                    disabled={!canOrganize}
                    onClick={() => editFolder('existing')}
                  >
                    <span className="truncate">{location.label}</span>
                    <ChevronRight />
                  </Button>
                )}
              </p>
            }
            sort={sortMenu('Sort accounts', results.length, vaults.length > 1 && !activeScope && !location)}
          />
          {results.length ? (
            <>
              <AccountList
                visible={list.slice(results)}
                hidden={hidden}
                open={(account) => {
                  selectVault(account.view.directory.id);
                  origin.current = identity(account);
                  select({ vault: account.view.directory.id, item: account.row.item });
                }}
              />
              {list.controls(results.length)}
            </>
          ) : (
            <EmptyState
              title={list.query || activeScope || activeFolder ? codes.noResults : items.noCodes}
              description={!list.query && !activeScope && !activeFolder && destination ? codes.empty : undefined}
              icon={<Clock3 />}
              actions={
                list.query || activeScope || activeFolder ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setScope('');
                      setFolder('');
                      list.clear();
                    }}
                  >
                    {items.clear}
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      )}
      {folderView && folderEdit && canOrganize && (
        <LabelEditor
          view={folderView}
          scope={folderMode}
          kind="folder"
          label={
            folderEdit === 'existing' && location
              ? organization(folderView, folderMode).labels.get(location.id)
              : undefined
          }
          parent={folderEdit === 'new' ? location?.id : undefined}
          close={() => editFolder(undefined)}
          done={(id) => {
            editFolder(undefined);
            setFolder(id ? folderView.directory.id + '/' + folderMode + '/' + id : '');
            list.update('');
          }}
        />
      )}
      {editing && editor && writable(editing, profile, editor.draft.item) && (
        <Editor
          view={editing}
          groups={editingGroups}
          draft={editor.draft}
          destinations={
            editor.draft.parents.length
              ? undefined
              : {
                  views: destinations,
                  choose: (vault) => setEditor({ ...editor, vault }),
                }
          }
          close={() => setEditor(undefined)}
          done={(item) => {
            setEditor(undefined);
            const latest = client.snapshot().vaults;
            if (editor.draft.parents.length) {
              // The original button belonged to the previous revision. Follow the edited
              // account only when the new revision is unambiguous and still in the list.
              const matches = accounts(latest, activeScope, activeFolder).filter(
                ({ view, row }) => view.directory.id === editor.vault && row.item === item,
              );
              if (editor.draft.parents.some((id) => codeKey(editing, id) === origin.current) && matches.length === 1)
                origin.current = identity(matches[0]!);
              requestAnimationFrame(() => detail.current?.focus());
              return;
            }
            selectVault(editor.vault);
            const nextScope = activeScope ? editor.vault : '';
            const saved = latest.find((v) => v.directory.id === editor.vault);
            const parent = saved && organization(saved, folderMode).places.get(item)?.folder;
            const savedFolder = parent ? editor.vault + '/' + folderMode + '/' + parent : 'none';
            const nextFolder = activeFolder === savedFolder ? activeFolder : '';
            setFolder(nextFolder);
            const rows = orderAccounts(accounts(latest, nextScope, nextFolder), sort, direction);
            const index = rows.findIndex(({ view, row }) => view.directory.id === editor.vault && row.item === item);
            setScope(nextScope);
            list.update('', Math.max(0, index));
            if (index >= 0) {
              const key = identity(rows[index]!);
              requestAnimationFrame(() => {
                const button = grid.current?.querySelector<HTMLButtonElement>(
                  '[data-account="' + CSS.escape(key) + '"]',
                );
                if (button) focusAccount(button);
              });
            }
          }}
        />
      )}
    </div>
  );
}
