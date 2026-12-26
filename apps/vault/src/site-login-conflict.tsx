import { ChoiceHint, searchPrefixes } from './references';
import { identityPeers } from '@rezics/ui/short-identifier';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { State } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { SiteLoginPicker } from './site-login-picker';
import { logins, siteConflicts, trashedLogins, type Login } from './site-logins';
import { useItemList } from './item-list';
import { access } from './messages';
import { Failure, Prompt, useClient, useTask } from './ui';

type Conflict = ReturnType<typeof siteConflicts>[number];
export type LoginSelection = { vault: string; item: string };

export function SiteConflicts({
  site,
  conflicts,
  active,
  open,
  close,
}: {
  site: string;
  conflicts: Conflict[];
  active: () => boolean;
  open: (selection: LoginSelection) => void;
  close: () => void;
}) {
  const list = useItemList(5);
  const client = useClient();
  const { run, pending, error } = useTask();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function review(row: Conflict) {
    run(async () => {
      if (!active() || document.hidden) return;
      const allowed = await client.siteAllowed(site);
      if (
        !mounted.current ||
        !active() ||
        document.hidden ||
        document.documentElement.hasAttribute('data-vault-covered')
      )
        return;
      if (!allowed || !siteConflicts(client.snapshot(), site).some((candidate) => candidate.id === row.id))
        throw Error('Vault changed. Check the current versions in Logins.');
      close();
      open({ vault: row.vault, item: row.item });
    });
  }
  const peers = identityPeers(
    conflicts,
    (row) => row.id,
    (row) => [row.name, row.title, ...row.usernames, row.otherSites, row.readOnly, row.readers],
  );
  const itemPrefixes = searchPrefixes(conflicts.map((row) => row.item));
  const vaultPrefixes = searchPrefixes(conflicts.map((row) => row.vault));
  const visible = conflicts.filter((row) =>
    [row.name, row.title, ...row.usernames, row.item, row.vault].join(' ').toLocaleLowerCase().includes(list.query),
  );
  return (
    <Prompt title="Review conflicts" description={<bdi className="break-all">{site}</bdi>} close={close}>
      <section className="grid gap-3">
        <p>Open an item in Logins to compare its versions. Vault cannot fill it until the conflict is resolved.</p>
        {(conflicts.length > 5 || list.query) && list.input('Search conflicts', 'Account, title, vault or ID')}
        {!visible.length && <p role="status">No matching conflicts.</p>}
        <Failure message={error} />
        <ul className="min-w-0 divide-y border-y">
          {list.slice(visible).map((row) => (
            <li key={row.id}>
              <Button
                variant="ghost"
                className="h-auto w-full justify-between gap-2 rounded-none px-1 py-3 text-left wrap-anywhere whitespace-normal"
                disabled={pending}
                onClick={() => review(row)}
              >
                <span className="grid min-w-0 flex-1 gap-1">
                  {!!row.usernames.length && <bdi>{row.usernames.join(' · ')}</bdi>}
                  <span className="font-normal">
                    <bdi>{row.title}</bdi> · <bdi>{row.name}</bdi>
                  </span>
                  {row.otherSites && (
                    <span className="font-normal">
                      A version uses a different or missing website. Check the address before merging.
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {row.readOnly && 'Read-only · '}
                    {access.readers(row.readers)}
                  </span>
                  {peers.has(row.id) && (
                    <ChoiceHint
                      item={itemPrefixes.get(row.item)}
                      vault={row.ambiguous ? vaultPrefixes.get(row.vault) : undefined}
                    />
                  )}
                </span>
                <ChevronRight aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        {list.controls(visible.length)}
      </section>
    </Prompt>
  );
}

function duplicates(matches: Login[], conflicts: Conflict[], username?: string) {
  const saved = matches.filter((login) => login.username === username);
  const unresolved = conflicts.filter((row) => username && row.usernames.includes(username));
  const key =
    saved.length || unresolved.length
      ? JSON.stringify([username, ...[...saved, ...unresolved].map((row) => row.id).sort()])
      : '';
  return { saved, unresolved, key };
}

export function useSiteDuplicates(
  state: State,
  site: string | undefined,
  username: string | undefined,
  edit?: (login: Login, signal: AbortSignal) => Promise<void>,
) {
  const loginsHere = useMemo(() => (site ? logins(state, site) : []), [state, site]);
  const trash = useMemo(() => (site ? trashedLogins(state, site) : []), [state, site]);
  const conflicts = useMemo(() => (site ? siteConflicts(state, site) : []), [state, site]);
  const { saved: matches, unresolved, key } = duplicates(loginsHere, conflicts, username);
  const [confirmed, setConfirmed] = useState('');
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const control = useRef<HTMLElement>(null);
  useEffect(() => {
    setConfirmed('');
    if (!matches.length) setOpen(false);
  }, [key, matches.length]);
  const needsChoice = !!key && confirmed !== key;
  function review() {
    control.current?.querySelector<HTMLElement>('button, [role="checkbox"]')?.focus({ preventScroll: true });
    control.current?.scrollIntoView({ block: 'center' });
  }
  return {
    needsChoice,
    review,
    check(latest: State) {
      if (!site) return;
      const current = duplicates(logins(latest, site), siteConflicts(latest, site), username);
      if (current.key && current.key !== confirmed) {
        requestAnimationFrame(review);
        throw Error('Saved logins changed. Review the matching logins again.');
      }
    },
    notice: !key
      ? trash.some((login) => login.username === username) && (
          <p role="status" className="rounded-lg bg-muted p-3 text-sm">
            This username is in Trash for this site. Saving creates another login. To review the deleted one, cancel
            this draft and open Trash.
          </p>
        )
      : site && (
          <section ref={control} className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
            {!!unresolved.length && (
              <p role="status">
                This username has conflicting versions in{' '}
                <bdi>{[...new Set(unresolved.map((row) => row.name))].join(', ')}</bdi>. Cancel this draft to review
                conflicts in Logins, or save a separate login.
              </p>
            )}
            {!!matches.length && (
              <>
                <p role="status">
                  {matches.length === 1
                    ? 'A saved login already uses this username on this site.'
                    : matches.length + ' saved logins use this username on this site.'}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="justify-self-start"
                  onClick={() => {
                    setFailed(undefined);
                    setOpen(true);
                  }}
                >
                  Review saved logins
                </Button>
              </>
            )}
            <Label className="ui-touch-target leading-snug">
              <Checkbox checked={!needsChoice} onCheckedChange={(checked) => setConfirmed(checked ? key : '')} />
              Save as a separate login
            </Label>
            {open && !!matches.length && (
              <SiteLoginPicker
                site={site}
                matches={matches}
                busy={busy}
                failed={failed}
                close={() => setOpen(false)}
                edit={
                  edit &&
                  ((login, signal) => {
                    if (busy) return;
                    setBusy(true);
                    setFailed(undefined);
                    void edit(login, signal)
                      .catch(() => setFailed(login.id))
                      .finally(() => setBusy(false));
                  })
                }
              />
            )}
          </section>
        ),
  };
}
