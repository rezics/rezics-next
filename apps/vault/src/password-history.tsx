import { useEffect, useState } from 'react';
import type { Client, PasswordPage, PasswordVersion } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight } from 'lucide-react';
import type { Login } from './site-logins';
import { date, useClient } from './ui';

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

export function PasswordHistory({ login, choose }: { login: Login; choose: (version: LoginVersion) => void }) {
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
    void passwordVersions(client, login, cursor)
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
  }, [client, login, cursor, attempt]);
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
          <p>Choose an earlier password for this account. Your other fields will stay as they are.</p>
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
