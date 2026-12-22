import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Clock3, Eye, EyeOff, GitMerge, Plus, ArrowLeft, ShieldCheck } from 'lucide-react';
import type { Content, Entry, View } from '@rezics/vault';
import { initials } from '@rezics/ui/avatar-initials';
import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { AuthenticatorCode } from './authenticator-code';
import { Editor, type Draft } from './editor';
import { ItemDetails } from './entries';
import { folderChoices, folderPath } from './folders';
import { searchTerms, useItemList } from './item-list';
import { codes, items, kinds, text } from './messages';
import { group, writable, type Groups } from './model';
import { useClient } from './ui';

type Account = { view: View; groups: Groups; row: Entry };
const identity = ({ view, row }: Account) => view.directory.id + '/' + row.id;

function folderFilters(vaults: View[], scope: string) {
  const folders = new Map<string, { label: string; vault: string; id: string }>();
  for (const view of vaults) {
    const vault = view.directory.id;
    if (scope && scope !== vault) continue;
    const prefix = !scope && vaults.length > 1 ? view.name + ' / ' : '';
    for (const [id, path] of folderChoices(group(view.heads), '')) {
      folders.set(vault + '/' + id, { label: prefix + path, vault, id });
    }
  }
  return folders;
}

function accounts(vaults: View[], scope: string, folder: string, query: string) {
  const terms = query.split(/\s+/);
  const results: Account[] = [];
  for (const view of vaults) {
    if (scope && scope !== view.directory.id) continue;
    const groups = group(view.heads);
    for (const row of view.heads) {
      const { value } = row;
      if (row.deleted || row.redacted || row.invalid || row.destroyed || !(value.kind === 'totp' || value.otp))
        continue;
      const location = value.folder ? view.directory.id + '/' + value.folder : 'none';
      if (folder && location !== folder) continue;
      if (query) {
        const words = [view.name, ...searchTerms(value, groups)].join(' ').toLocaleLowerCase();
        if (!terms.every((word) => words.includes(word))) continue;
      }
      results.push({ view, groups, row });
    }
  }
  return results.sort(
    (a, b) =>
      a.row.value.title.localeCompare(b.row.value.title) ||
      (a.row.value.username ?? '').localeCompare(b.row.value.username ?? '') ||
      a.view.name.localeCompare(b.view.name) ||
      identity(a).localeCompare(identity(b)),
  );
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
    const requests = new Map<string, string[]>();
    const retained = new Map<string, Content | null>();
    for (const account of visible) {
      const key = identity(account);
      const current = values.get(key);
      if (current) {
        retained.set(key, current);
        continue;
      }
      const { view, row } = account;
      const list = requests.get(view.directory.id) ?? [];
      list.push(row.id);
      requests.set(view.directory.id, list);
    }
    setValues(retained);
    for (const [vault, revisions] of requests) {
      void client
        .entries(vault, revisions)
        .catch(() => [])
        .then((entries) => {
          if (canceled) return;
          const result = new Map<string, Content | null>();
          for (const id of revisions) result.set(vault + '/' + id, null);
          for (const row of entries) {
            if (row.deleted || row.redacted || row.invalid || row.destroyed) continue;
            const { kind, title, otp, secret, otpSecret } = row.value;
            result.set(vault + '/' + row.id, { kind, title, otp, ...(kind === 'totp' ? { secret } : { otpSecret }) });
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
  const { values, retry } = useCodeValues(hidden ? [] : visible);
  return (
    <ul className="vault-accounts">
      {visible.map((account) => {
        const { view, groups, row } = account;
        const { title, username, url, folder, kind } = row.value;
        const versions = groups.get(row.item)!;
        const conflict = versions.length > 1;
        const key = identity(account);
        const content = values.get(key);
        const path = [view.name, ...folderPath(groups, folder).map((e) => e.value.title)].join(' / ');
        const name = [title, username || url, path, conflict ? items.version(versions.indexOf(row) + 1) : '']
          .filter(Boolean)
          .join(' · ');
        return (
          <li className="vault-account min-w-0" key={key}>
            <Button
              variant="ghost"
              className="h-auto min-h-14 w-full justify-start gap-3 rounded-xl px-1.5 py-2 text-left"
              aria-label={codes.open + ' · ' + name}
              title={name}
              data-account={key}
              onClick={() => open(account)}
            >
              <span className="vault-monogram" data-tone={(title.codePointAt(0) ?? 0) % 6} aria-hidden="true">
                {initials(title)}
              </span>
              <span className="min-w-0 flex-1">
                <bdi className="block truncate text-base font-bold tracking-tight">{title}</bdi>
                <bdi className="block truncate text-sm text-muted-foreground">{username || url || kinds[kind]}</bdi>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Button>
            {hidden ? (
              <p className="flex h-14 items-center gap-3 px-1.5 text-muted-foreground">
                <EyeOff className="size-4" />
                {codes.hidden}
              </p>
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
            <div className="flex min-w-0 items-center gap-1.5 px-1.5 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <bdi className="truncate" title={path}>
                {path}
              </bdi>
              {conflict && (
                <span className="ml-auto flex shrink-0 items-center gap-1 text-foreground" title={codes.collision}>
                  <GitMerge className="size-3.5" />
                  {items.version(versions.indexOf(row) + 1)}
                </span>
              )}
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
}: {
  vaults: View[];
  profile: string;
  preferred: string;
}) {
  const client = useClient();
  const list = useItemList(24);
  const [hidden, setHidden] = useState(false);
  const [scope, setScope] = useState('');
  const [folder, setFolder] = useState('');
  const [selected, select] = useState<{ vault: string; item: string }>();
  const [editor, setEditor] = useState<{ vault: string; draft: Draft }>();
  const activeScope = vaults.some((v) => v.directory.id === scope) ? scope : '';
  const folders = useMemo(() => folderFilters(vaults, activeScope), [vaults, activeScope]);
  const activeFolder = folder === 'none' || folders.has(folder) ? folder : '';
  const location = folders.get(activeFolder);
  const results = useMemo(
    () => accounts(vaults, activeScope, activeFolder, list.query),
    [vaults, activeScope, activeFolder, list.query],
  );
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
      (button ?? list.search.current)?.focus();
      origin.current = '';
    }
  }, [selected, !!versions]);

  return (
    <div className="mx-auto min-w-0 max-w-[78rem] px-4 pb-8 sm:px-7 lg:px-9">
      {view && versions ? (
        <article className="mx-auto max-w-xl pt-5 outline-none" tabIndex={-1} ref={detail}>
          <Button className="ui-control" variant="ghost" onClick={() => select(undefined)}>
            <ArrowLeft />
            {codes.back}
          </Button>
          <h1 className="mt-6 mb-2 text-sm font-semibold text-muted-foreground">{view.name}</h1>
          <ItemDetails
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
            <div className="flex flex-wrap items-center gap-2">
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
                <Button
                  className="ui-control"
                  onClick={() =>
                    setEditor({
                      vault: destination.directory.id,
                      draft: {
                        item: crypto.randomUUID(),
                        value: { kind: 'totp', title: '', folder: location?.id },
                        parents: [],
                      },
                    })
                  }
                >
                  <Plus />
                  {codes.add}
                </Button>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-center md:gap-4">
              {list.input(codes.search, codes.hint)}
              <div className="flex min-w-0 gap-2 md:max-w-[50%]">
                {vaults.length > 1 && (
                  <NativeSelect
                    aria-label={codes.filter}
                    className="min-w-0 flex-1 md:w-40 md:flex-initial"
                    value={activeScope}
                    onChange={(event) => {
                      setScope(event.target.value);
                      setFolder('');
                      list.first();
                    }}
                  >
                    <option value="">{codes.all}</option>
                    {vaults.map((v) => (
                      <option key={v.directory.id} value={v.directory.id}>
                        {v.name}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                {(folders.size > 0 || activeFolder) && (
                  <NativeSelect
                    aria-label={codes.folder}
                    className="min-w-0 flex-1 md:w-48 md:flex-initial"
                    value={activeFolder}
                    onChange={(event) => {
                      setFolder(event.target.value);
                      list.first();
                    }}
                  >
                    <option value="">{codes.folders}</option>
                    <option value="none">{items.noFolder}</option>
                    {[...folders].map(([id, folder]) => (
                      <option key={id} value={id}>
                        {folder.label}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </div>
            </div>
          </header>
          <p role="status" className="border-b pb-3 text-xs font-semibold text-muted-foreground">
            {codes.count(results.length)}
            {vaults.length === 1 && ' · ' + vaults[0]!.name}
            {location && ' · ' + location.label}
          </p>
          {results.length ? (
            <>
              <AccountList
                visible={list.slice(results)}
                hidden={hidden}
                open={(account) => {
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
            if (editor.draft.parents.length) return;
            const nextScope = activeScope && editor.vault !== activeScope ? '' : activeScope;
            const latest = client.snapshot().vaults;
            const saved = latest.find((v) => v.directory.id === editor.vault)?.heads.find((row) => row.item === item);
            const savedFolder = saved?.value.folder ? editor.vault + '/' + saved.value.folder : 'none';
            const nextFolder = activeFolder === savedFolder ? activeFolder : '';
            setFolder(nextFolder);
            const rows = accounts(latest, nextScope, nextFolder, '');
            const index = rows.findIndex(({ view, row }) => view.directory.id === editor.vault && row.item === item);
            setScope(nextScope);
            list.update('', Math.max(0, index));
            if (index >= 0) {
              const key = identity(rows[index]!);
              requestAnimationFrame(() => {
                const button = grid.current?.querySelector<HTMLButtonElement>(
                  '[data-account="' + CSS.escape(key) + '"]',
                );
                button?.focus();
              });
            }
          }}
        />
      )}
    </div>
  );
}
