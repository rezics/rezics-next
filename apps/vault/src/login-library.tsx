import { ChoiceHint, searchPrefixes } from './references';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, GitMerge, KeyRound, Users } from 'lucide-react';
import type { Entry, State, View } from '@rezics/vault';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListRow } from '@rezics/ui/list-row';
import { ListToolbar } from '@rezics/ui/toolbar';
import { SortMenu } from '@rezics/ui/sort-selector';
import { Button } from '@rezics/ui/shadcn/button';
import { Prompt, useClient } from './ui';
import type { LoginSelection } from './site-login-conflict';
import { SiteControl, exceptionsUnavailable } from './site-exceptions';
import { loginFields, missingFields } from './site-origin';
import { Editor, type Draft } from './editor';
import { ItemDetails } from './entries';
import { credentialsFor, folderPath, matchesAccount, passwordItem } from '@rezics/vault/view';
import { library as indexLibrary } from './folders';
import { itemAddress, useItemList } from './item-list';
import { access, items, kinds } from './messages';
import { group, itemAudience, writable } from './model';
import { destinations, NewItem } from './new-item';

function account(row: Entry) {
  return (
    !row.deleted &&
    !row.destroyed &&
    !row.invalid &&
    !row.redacted &&
    ['login', 'password', 'passkey', 'website'].includes(row.value.kind)
  );
}

function website(row: Entry, methods: Entry[] = []) {
  if (!account(row) || (row.value.kind !== 'login' && !passwordItem(row.value))) return;
  const hasPasskey = methods.some((e) => e.value.kind === 'passkey' && !!e.credential);
  const fields = loginFields(
    row.value.url,
    row.value.username,
    row.hasSecret || methods.some((e) => passwordItem(e.value) && e.hasSecret && matchesAccount(e.value, row.value)),
  );
  if (hasPasskey) return { site: fields.site, missing: '' };
  return { site: fields.site, missing: missingFields(fields) };
}

function library(vaults: View[], profile: string, exceptions?: readonly string[] | null) {
  const blockedSites = new Set(exceptions);
  const occurrences = new Map<string, number>();
  const sources = new Map<string, number>();
  const rows = vaults.flatMap((view) => {
    sources.set(view.name, (sources.get(view.name) ?? 0) + 1);
    const { groups, personal: org, children } = indexLibrary(view);
    return [...groups.values()].flatMap((versions) => {
      const visible = versions.filter(account);
      if (!visible.length) return [];
      const item = visible[0]!.item;
      const parent = visible[0]!.value.account;
      if (parent && children.get(parent)?.includes(visible[0]!)) return [];
      const methods = children.get(item) ?? [];
      const vault = view.directory.id;
      const audience = itemAudience(view, profile, item);
      const readOnly = !writable(view, profile, item);
      const login = versions.length === 1 ? website(visible[0]!, methods) : undefined;
      const denied = !!login?.site && blockedSites.has(login.site);
      const missing = login?.missing;
      const keys = new Set<string>();
      const labels = visible.map(({ value }) => {
        const site = itemAddress(value);
        const path = folderPath(org, org.places.get(item)?.folder)
          .map((row) => row.title)
          .join(' / ');
        const identity = [
          value.title,
          value.username,
          site,
          view.name,
          path,
          readOnly,
          audience.readers,
          missing,
          denied,
          versions.length > 1,
        ];
        const key = JSON.stringify(identity);
        keys.add(key);
        const words = [
          value.title,
          value.username,
          site,
          view.name,
          path,
          kinds[value.kind],
          ...methods.flatMap((e) => [
            kinds[e.value.kind],
            e.value.title,
            e.credential?.rpId,
            ...[...(org.places.get(e.item)?.tags ?? [])].map((id) => org.labels.get(id)?.title),
          ]),
          ...[...(org.places.get(item)?.tags ?? [])].map((id) => org.labels.get(id)?.title),
          readOnly ? 'read-only' : '',
          denied ? 'site blocked' : '',
          missing,
          access.readers(audience.readers),
        ]
          .join(' ')
          .toLocaleLowerCase();
        return { title: value.title, username: value.username, site, path, words, key };
      });
      for (const key of keys) occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
      return [
        {
          vault,
          name: view.name,
          item,
          labels,
          methods: [...new Set(methods.map((e) => kinds[e.value.kind]))],
          readOnly,
          denied,
          missing,
          readers: audience.readers,
          conflict: versions.length > 1,
        },
      ];
    });
  });
  const itemPrefixes = searchPrefixes(
    rows.filter((row) => row.labels.some((label) => (occurrences.get(label.key) ?? 0) > 1)).map((row) => row.item),
  );
  const vaultPrefixes = searchPrefixes(vaults.map((view) => view.directory.id));
  return {
    rows,
    occurrences,
    sources,
    itemPrefixes,
    vaultPrefixes,
    incompleteCount: rows.filter((row) => row.missing).length,
  };
}

function WebsiteHelp({ platform }: { platform: 'android' | 'desktop' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="link" size="sm" className="min-h-9 px-0 text-sm" onClick={() => setOpen(true)}>
        How to fill
      </Button>
      {open && (
        <Prompt
          title="Fill a website login"
          description="The website can read your login as soon as you fill it."
          close={() => setOpen(false)}
        >
          <ol className="grid list-decimal gap-3 pl-5 text-sm leading-relaxed">
            <li>Open the HTTPS sign-in page. Keep the empty login fields in view.</li>
            <li>
              {platform === 'android' ? (
                <>
                  In the browser toolbar, open <strong>Extensions</strong> and choose <strong>REZICS Vault</strong>. The
                  three-dot menu opens the manager without requesting a fill.
                </>
              ) : (
                <>
                  Choose <strong>REZICS Vault</strong> in the toolbar or Extensions menu. The default shortcut is{' '}
                  <kbd>Alt+Shift+V</kbd>.
                </>
              )}
            </li>
            <li>
              Review the site and choose your account. Select <strong>Fill login</strong>, then submit the form
              yourself.
            </li>
          </ol>
          <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">
            Creating an account? Choose <strong>Add login for this site</strong>, save it and use{' '}
            <strong>Review sign-up</strong> before leaving the page.
          </p>
        </Prompt>
      )}
    </>
  );
}

export function LoginLibrary({
  selected,
  select,
  state,
  current,
  createVault,
  selectVault,
  fillPlatform,
  siteControls,
  requestSite,
}: {
  selected?: LoginSelection;
  select: (target?: LoginSelection) => void;
  siteControls: boolean;
  requestSite?: string;
  fillPlatform?: 'android' | 'desktop';
  state: State;
  current: View;
  createVault: () => void;
  selectVault: (id: string) => void;
}) {
  const client = useClient();
  const profile = state.profileId!;
  const exceptions = siteControls ? state.siteExceptions : undefined;
  const list = useItemList(24);
  const [review, setReview] = useState(false);
  const [sort, setSort] = useState<'title' | 'vault'>('title');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const { rows, occurrences, sources, itemPrefixes, vaultPrefixes, incompleteCount } = useMemo(
    () => library(state.vaults, profile, exceptions),
    [state.vaults, profile, exceptions],
  );
  const results = useMemo(() => {
    const terms = list.query.split(/\s+/);
    return rows
      .flatMap((row) => {
        if (review && !row.missing) return [];
        const label = row.labels.find((v) =>
          terms.every(
            (term) =>
              v.words.includes(term) || (term.length >= 8 && (row.item.startsWith(term) || row.vault.startsWith(term))),
          ),
        );
        return label ? [{ ...row, ...label }] : [];
      })
      .sort((a, b) => {
        const title = a.title.localeCompare(b.title);
        const vault = a.name.localeCompare(b.name) || a.vault.localeCompare(b.vault);
        const order = sort === 'title' ? title || vault : vault || title;
        return (direction === 'asc' ? 1 : -1) * (order || a.item.localeCompare(b.item));
      });
  }, [rows, list.query, review, sort, direction]);
  const [editing, edit] = useState<{ vault: string; draft: Draft }>();
  const detail = useRef<HTMLElement>(null);
  const origin = useRef<HTMLButtonElement>(null);
  const [warning, setWarning] = useState('');
  const view = state.vaults.find((v) => v.directory.id === selected?.vault);
  const groups = useMemo(() => group(view?.heads ?? []), [view?.heads]);
  const versions = selected && groups.get(selected.item);
  const accountRow = versions?.length === 1 ? versions[0] : undefined;
  const login =
    accountRow &&
    view &&
    website(
      accountRow,
      credentialsFor(view, accountRow.item).filter((e) => groups.get(e.item)?.length === 1),
    );
  const missing = login?.missing;
  const site = siteControls && login?.site;
  const denied = !!site && !!exceptions?.includes(site);
  const available = versions?.some((row) => !row.redacted && !row.destroyed && !row.invalid);
  const target = state.vaults.find((v) => v.directory.id === editing?.vault);
  const allowed = target && editing && !state.delegation && writable(target, profile, editing.draft.item);
  useEffect(() => {
    if (editing && !allowed) {
      edit(undefined);
      setWarning(access.lost);
    }
  }, [editing, allowed]);
  useLayoutEffect(() => {
    if (selected && !available) {
      select(undefined);
      setWarning(items.unavailable);
    } else if (selected) {
      detail.current?.focus({ preventScroll: true });
      detail.current?.scrollIntoView({ block: 'start' });
    } else if (origin.current) {
      const button = origin.current.isConnected ? origin.current : list.search.current;
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: 'center' });
      origin.current = null;
    }
  }, [selected, available, list.search]);
  return (
    <div className="mx-auto min-w-0 max-w-3xl px-4 pb-8 sm:px-7">
      {warning && (
        <p className="py-3 text-sm" role="alert">
          {warning}
        </p>
      )}
      <section hidden={!!available} aria-label="All vaults">
        <div className="sticky top-0 z-10 grid gap-4 bg-background pt-5 pb-3 sm:pt-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-x-3">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Logins</h1>
                {fillPlatform && !state.delegation && <WebsiteHelp platform={fillPlatform} />}
              </div>
              <p className="mt-1 text-sm text-muted-foreground" role="status">
                All vaults · {review ? results.length + ' of ' + items.count(rows.length) : items.count(results.length)}
              </p>
            </div>
            {!state.delegation && (
              <NewItem
                state={state}
                views={destinations(state)}
                current={current}
                createVault={createVault}
                edit={(draft, vault) => {
                  setWarning('');
                  edit({ draft, vault });
                }}
              />
            )}
          </div>
          <ListToolbar
            label="Login list controls"
            className="gap-2"
            filters={
              <>
                <div className="min-w-0 flex-[1_1_17rem]">
                  {list.input('Search logins', 'Site, username, vault or folder')}
                </div>
                {(incompleteCount > 0 || review) && (
                  <Button
                    type="button"
                    variant={review ? 'secondary' : 'outline'}
                    className="ui-control"
                    aria-pressed={review}
                    onClick={() => {
                      list.first();
                      setReview(!review);
                    }}
                  >
                    {review && <Check aria-hidden />} Incomplete logins ({incompleteCount})
                  </Button>
                )}
              </>
            }
            sort={
              results.length > 1 && (
                <SortMenu<'title' | 'vault'>
                  label="Sort logins"
                  value={sort}
                  options={
                    state.vaults.length > 1 || sort === 'vault'
                      ? [
                          { value: 'title', label: 'Title' },
                          { value: 'vault', label: 'Vault' },
                        ]
                      : [{ value: 'title', label: 'Title' }]
                  }
                  onValueChange={(field) => {
                    list.first();
                    setSort(field);
                  }}
                  direction={{
                    label: 'Direction',
                    ascending: 'A to Z',
                    descending: 'Z to A',
                    value: direction,
                    onValueChange: (value) => {
                      list.first();
                      setDirection(value);
                    },
                  }}
                />
              )
            }
          />
        </div>
        {review && incompleteCount > 0 && (
          <p className="pb-3 text-sm text-muted-foreground">
            These logins need details for website filling. This check skips conflicts and Password and Website items.
          </p>
        )}
        {results.length ? (
          <>
            <ul className="grid min-w-0 divide-y">
              {list.slice(results).map((row) => {
                const Icon = row.conflict ? GitMerge : row.readers ? Users : KeyRound;
                return (
                  <ListRow key={row.vault + '/' + row.item} className="min-w-0">
                    <Button
                      variant="ghost"
                      className="list-row-overlay h-auto w-full min-w-0 justify-start gap-3 rounded-lg px-2 py-4 text-left whitespace-normal"
                      onClick={(e) => {
                        setWarning('');
                        selectVault(row.vault);
                        origin.current = e.currentTarget;
                        select({ vault: row.vault, item: row.item });
                      }}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
                        <Icon aria-hidden />
                      </span>
                      <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere sm:grid-cols-[3fr_2fr] sm:items-center sm:gap-4">
                        <span className="grid min-w-0 gap-0.5">
                          <bdi className="font-semibold">{row.title}</bdi>
                          {row.username && <bdi className="font-normal">{row.username}</bdi>}
                          {row.missing && <span className="text-xs font-semibold">{row.missing}</span>}
                          {row.denied && <span className="text-xs font-semibold">Site blocked</span>}
                          {row.site && row.site !== row.title && (
                            <bdi className="text-xs font-normal text-muted-foreground">{row.site}</bdi>
                          )}
                        </span>
                        <span className="grid min-w-0 gap-0.5 text-xs font-normal text-muted-foreground">
                          <span>
                            <bdi>{row.name}</bdi>
                            {row.path && (
                              <>
                                {' '}
                                / <bdi>{row.path}</bdi>
                              </>
                            )}
                          </span>
                          <span>
                            {row.conflict && <strong>{items.conflicts} · </strong>}
                            {row.readOnly && 'Read-only · '}
                            {access.readers(row.readers)}
                            {!!row.methods.length && ' · ' + row.methods.join(' · ')}
                          </span>
                          {(occurrences.get(row.key) ?? 0) > 1 && (
                            <ChoiceHint
                              item={itemPrefixes.get(row.item)}
                              vault={(sources.get(row.name) ?? 0) > 1 ? vaultPrefixes.get(row.vault) : undefined}
                            />
                          )}
                        </span>
                      </span>
                      <ChevronRight className="text-muted-foreground" aria-hidden />
                    </Button>
                  </ListRow>
                );
              })}
            </ul>
            {list.controls(results.length)}
          </>
        ) : (
          <EmptyState
            title={
              review && !incompleteCount ? 'No incomplete logins' : list.query ? 'No matching logins' : 'No logins yet'
            }
            icon={<KeyRound />}
            description={
              review || list.query ? undefined : 'Logins, passwords and websites from all your vaults appear here.'
            }
            actions={
              review && !incompleteCount ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    list.clear();
                    setReview(false);
                  }}
                >
                  Show all logins
                </Button>
              ) : list.query ? (
                <Button variant="outline" onClick={list.clear}>
                  {items.clear}
                </Button>
              ) : undefined
            }
          />
        )}
      </section>
      {view && selected && versions && available && (
        <article className="mx-auto max-w-xl pt-5 outline-none" tabIndex={-1} ref={detail}>
          <Button
            variant="ghost"
            className="ui-control mb-5"
            onClick={() => {
              select(undefined);
              if (!origin.current) requestAnimationFrame(() => list.search.current?.focus());
            }}
          >
            <ArrowLeft />
            Back to logins
          </Button>
          {!writable(view, profile, selected.item) && <p className="mb-2 text-sm text-muted-foreground">Read-only</p>}
          {missing && (
            <div role="status" className="mb-4 grid gap-1 text-sm">
              <strong>{missing}</strong>
              <p>
                {state.delegation || !writable(view, profile, selected.item)
                  ? 'This login cannot be filled. Ask someone with write access to complete it.'
                  : 'Choose Edit to complete this login. Check the site and who can read the login before saving.'}
              </p>
            </div>
          )}
          {accountRow && site && site !== requestSite && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
              {exceptions === null ? (
                <p role="alert">{exceptionsUnavailable} Open Settings to review blocked sites.</p>
              ) : (
                <>
                  <p className="grid min-w-0 gap-1 wrap-anywhere" role="status">
                    <strong>{denied ? 'Site blocked' : missing ? 'Site settings' : 'Website logins allowed'}</strong>
                    <bdi>{site}</bdi>
                  </p>
                  <SiteControl
                    key={accountRow.id}
                    site={site}
                    denied={denied}
                    active={() => {
                      const latest = client.snapshot();
                      const source = latest.vaults.find((v) => v.directory.id === view.directory.id);
                      const rows = source?.heads.filter((row) => row.item === accountRow.item);
                      return (
                        latest.profileId === profile &&
                        latest.device === state.device &&
                        source?.directory.epoch === view.directory.epoch &&
                        rows?.length === 1 &&
                        rows[0]?.id === accountRow.id &&
                        website(rows[0])?.site === site
                      );
                    }}
                  />
                </>
              )}
            </div>
          )}
          <ItemDetails
            key={selected.vault + '/' + selected.item}
            view={view}
            profile={profile}
            groups={groups}
            versions={versions}
            follow={(item) => select({ vault: selected.vault, item })}
            edit={(draft) => {
              setWarning('');
              edit({ vault: selected.vault, draft });
            }}
          />
        </article>
      )}
      {target && editing && allowed && (
        <Editor
          view={target}
          groups={group(target.heads)}
          draft={editing.draft}
          close={() => edit(undefined)}
          done={(item) => {
            edit(undefined);
            selectVault(editing.vault);
            select({ vault: editing.vault, item });
          }}
        />
      )}
    </div>
  );
}
