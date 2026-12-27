import { useEffect, useState } from 'react';
import type { Client, Entry, PasswordPage, PasswordVersion, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight } from 'lucide-react';
import type { Login } from './site-logins';
import { date, useClient, Value } from './ui';
import { ReadStatus, useEntries } from './entries';
import { RestoreDialog } from './restore-dialog';

export type LoginVersion = PasswordVersion;

export async function passwordVersions(
  client: Client,
  login: Login,
  cursor?: PasswordPage['next'],
): Promise<PasswordPage> {
  const state = client.snapshot();
  const vault = state.vaults.find((v) => v.directory.id === login.vaultId);
  if (
    !state.profileId ||
    state.locked ||
    state.delegation ||
    vault?.directory.owner !== state.profileId ||
    vault.heads.find((row) => row.id === login.revision)?.moment?.actor !== state.profileId ||
    login.readOnly ||
    login.audience.readers ||
    login.audience.standby
  )
    return { versions: [] };
  return client.passwords(login.vaultId, login.revision, cursor);
}

export function versionName(version: LoginVersion) {
  return version.distance === 1 ? 'Previous password' : version.distance + ' passwords ago';
}

// The website shortcut only offers a restore. Values can be opened deliberately
// in the manager, including by a read-only recipient with earlier grants.
export function SavedPasswords({ view, current, writable }: { view: View; current: Entry; writable: boolean }) {
  const [open, toggle] = useState(false);
  const [choice, choose] = useState<LoginVersion>();
  const [review, restore] = useState(false);
  const { rows, failed, retry } = useEntries(view.directory.id, choice ? [choice.revision] : [], view.heads);
  const prior = choice && rows?.get(choice.revision);
  return (
    <div className="grid min-w-0 gap-3">
      <Button
        variant="outline"
        className="ui-control justify-self-start"
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          choose(undefined);
          restore(false);
        }}
      >
        {open ? 'Hide password history' : 'Password history'}
      </Button>
      {open &&
        (choice ? (
          <>
            <p className="text-sm">{date(choice.recorded)}</p>
            {prior &&
            !prior.deleted &&
            !prior.redacted &&
            !prior.invalid &&
            prior.item === current.item &&
            prior.value.secret ? (
              <>
                <Value key={prior.id} label={versionName(choice)} value={prior.value.secret} secret />
                {writable && (
                  <Button className="ui-control justify-self-start" variant="outline" onClick={() => restore(true)}>
                    Review password restore
                  </Button>
                )}
                {review && writable && (
                  <RestoreDialog
                    view={view}
                    request={{ mode: 'password', source: choice.revision, current: current.id }}
                    when={date(choice.recorded)}
                    close={() => restore(false)}
                    done={() => restore(false)}
                  />
                )}
              </>
            ) : (
              <ReadStatus retry={failed || rows ? retry : undefined} />
            )}
            <Button variant="link" className="justify-self-start px-0" onClick={() => choose(undefined)}>
              Back to saved passwords
            </Button>
          </>
        ) : (
          <PasswordHistory vault={view.directory.id} current={current.id} choose={choose} />
        ))}
    </div>
  );
}

type ListProps = { choose: (version: LoginVersion) => void } & (
  | { login: Login; vault?: never; current?: never }
  | { login?: never; vault: string; current: string }
);
export function PasswordHistory({ login, choose, vault, current }: ListProps) {
  const client = useClient();
  const [page, show] = useState<PasswordPage>();
  const [cursor, more] = useState<PasswordPage['next']>();
  const [attempt, retry] = useState(0);
  const [loading, load] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let canceled = false;
    load(true);
    fail(false);
    void (login ? passwordVersions(client, login, cursor) : client.passwords(vault, current, cursor))
      .then(
        (result) => {
          if (!canceled)
            show((prior) =>
              cursor && prior ? { versions: [...prior.versions, ...result.versions], next: result.next } : result,
            );
        },
        () => {
          if (!canceled) fail(true);
        },
      )
      .finally(() => {
        if (!canceled) load(false);
      });
    return () => {
      canceled = true;
    };
  }, [client, login, vault, current, cursor, attempt]);
  if (failed)
    return (
      <div className="grid gap-2">
        <p role="alert">Could not read password history.</p>
        <Button variant="outline" type="button" onClick={() => retry((v) => v + 1)}>
          Try again
        </Button>
      </div>
    );
  if (!page) return <p role="status">Loading password history…</p>;
  return (
    <>
      {page.versions.length ? (
        <>
          <p>
            {login
              ? 'Choose an earlier password for this account. Your other fields will stay as they are.'
              : 'Select a change to inspect the saved password.'}
          </p>
          <ul className="divide-y border-y">
            {page.versions.map((version) => (
              <li key={version.revision}>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto w-full justify-between py-3 text-left whitespace-normal"
                  onClick={() => choose(version)}
                >
                  <span className="grid gap-1">
                    {versionName(version)}
                    <span className="font-normal text-muted-foreground">{date(version.recorded)}</span>
                  </span>
                  <ChevronRight aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
          {page.next && (
            <Button variant="outline" type="button" disabled={loading} onClick={() => more(page.next)}>
              {loading ? 'Loading…' : 'Older passwords'}
            </Button>
          )}
        </>
      ) : (
        <p role="status">No earlier password is available here for this account and website.</p>
      )}
      <p className="text-sm text-muted-foreground">
        For changes to the site, username or other fields, open History in the original vault.
      </p>
    </>
  );
}
