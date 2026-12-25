import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, GitMerge, KeyRound, Users } from 'lucide-react';
import type { Entry, State, View } from '@rezics/vault';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Prompt, useClient } from './ui';
import { SiteControl, exceptionsUnavailable } from './site-exceptions';
import { origin as loginOrigin } from './site-origin';
import { Editor, type Draft } from './editor';
import { ItemDetails } from './entries';
import { folderPath } from './folders';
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
    ['login', 'password', 'website'].includes(row.value.kind)
  );
}

function siteOf(row: Entry) {
  return account(row) && row.value.kind === 'login' ? loginOrigin(row.value.url) : undefined;
}

function library(vaults: View[], profile: string, exceptions?: readonly string[] | null) {
  const blockedSites = new Set(exceptions);
  const occurrences = new Map<string, number>();
  const sources = new Map<string, number>();
  const rows = vaults.flatMap((view) => {
    const groups = group(view.heads);
    return [...groups.values()].flatMap((versions) => {
      const visible = versions.filter(account);
      if (!visible.length) return [];
      const item = visible[0]!.item;
      const vault = view.directory.id;
      sources.set(item, (sources.get(item) ?? 0) + 1);
      const audience = itemAudience(view, profile, item);
      const readOnly = !writable(view, profile, item);
      const origin = versions.length === 1 && siteOf(visible[0]!);
      const denied = !!origin && blockedSites.has(origin);
      const labels = visible.map(({ value }) => {
        const site = itemAddress(value);
        const path = folderPath(groups, value.folder)
          .map((row) => row.value.title)
          .join(' / ');
        const identity = [value.title, value.username, site, view.name, path, readOnly, audience.readers];
        const key = JSON.stringify(identity);
        occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
        const words = [
          value.title,
          value.username,
          site,
          view.name,
          path,
          kinds[value.kind],
          readOnly ? 'read-only' : '',
          denied ? 'site blocked' : '',
          access.readers(audience.readers),
        ]
          .join(' ')
          .toLocaleLowerCase();
        return { title: value.title, username: value.username, site, path, words, key };
      });
      return [
        {
          vault,
          name: view.name,
          item,
          labels,
          readOnly,
          denied,
          readers: audience.readers,
          conflict: versions.length > 1,
        },
      ];
    });
  });
  return { rows, occurrences, sources };
}

type Selection = { vault: string; item: string };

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
  state,
  current,
  createVault,
  selectVault,
  fillPlatform,
  siteControls,
  requestSite,
}: {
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
  const { rows, occurrences, sources } = useMemo(
    () => library(state.vaults, profile, exceptions),
    [state.vaults, profile, exceptions],
  );
  const results = useMemo(() => {
    const terms = list.query.split(/\s+/);
    return rows
      .flatMap((row) => {
        const label = row.labels.find((v) =>
          terms.every((term) => v.words.includes(term) || (term.length >= 8 && row.item.startsWith(term))),
        );
        return label ? [{ ...row, ...label }] : [];
      })
      .sort((a, b) => a.title.localeCompare(b.title) || a.name.localeCompare(b.name) || a.item.localeCompare(b.item));
  }, [rows, list.query]);
  const [selected, select] = useState<Selection>();
  const [editing, edit] = useState<{ vault: string; draft: Draft }>();
  const detail = useRef<HTMLElement>(null);
  const origin = useRef<HTMLButtonElement>(null);
  const [warning, setWarning] = useState('');
  const view = state.vaults.find((v) => v.directory.id === selected?.vault);
  const groups = useMemo(() => group(view?.heads ?? []), [view?.heads]);
  const versions = selected && groups.get(selected.item);
  const accountRow = siteControls && versions?.length === 1 ? versions[0] : undefined;
  const site = accountRow && siteOf(accountRow);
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
                All vaults · {items.count(results.length)}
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
          {list.input('Search logins', 'Search site, username, vault or folder')}
        </div>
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
                          </span>
                          {(occurrences.get(row.key) ?? 0) > 1 && (
                            <span>
                              Item ID · <bdi>{row.item}</bdi>
                              {(sources.get(row.item) ?? 0) > 1 && (
                                <>
                                  {' '}
                                  · Vault ID <bdi>{row.vault}</bdi>
                                </>
                              )}
                            </span>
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
            title={list.query ? 'No matching logins' : 'No logins yet'}
            icon={<KeyRound />}
            description={list.query ? undefined : 'Logins, passwords and websites from all your vaults appear here.'}
            actions={
              list.query ? (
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
          {accountRow && site && site !== requestSite && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
              {exceptions === null ? (
                <p role="alert">{exceptionsUnavailable} Open Settings to review blocked sites.</p>
              ) : (
                <>
                  <p className="grid min-w-0 gap-1 wrap-anywhere" role="status">
                    <strong>{denied ? 'Site blocked' : 'Website logins allowed'}</strong>
                    <bdi>{site}</bdi>
                  </p>
                  <SiteControl
                    key={accountRow.id}
                    site={site}
                    denied={denied}
                    reviewAllow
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
                        siteOf(rows[0]) === site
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
