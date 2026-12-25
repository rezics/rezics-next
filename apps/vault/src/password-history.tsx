import { useEffect, useState } from 'react';
import type { Client, Entry } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRight } from 'lucide-react';
import type { Login } from './site-logins';
import { origin } from './site-origin';
import { date, useClient } from './ui';

export type LoginVersion = { revision: string; recorded: string; distance: number };

// Use only summaries on the latest item history page. A matching URL before an
// account change, deletion, unavailable version or branch is not a safe choice.
export async function passwordVersions(client: Client, login: Login) {
  const state = client.snapshot();
  const vault = state.vaults.find((v) => v.directory.id === login.vaultId);
  const versions: LoginVersion[] = [];
  if (
    !state.profileId ||
    state.locked ||
    state.delegation ||
    vault?.directory.owner !== state.profileId ||
    login.readOnly ||
    login.audience.readers ||
    login.audience.standby
  )
    return versions;
  const { moments } = await client.history(login.vaultId, { item: login.item });
  const revisions = new Map<string, { row: Entry; recorded: string }>();
  for (const moment of moments) {
    if (moment.actor !== state.profileId) continue;
    for (const row of moment.entries)
      if (row.item === login.item) revisions.set(row.id, { row, recorded: moment.recorded });
  }
  let revision: string | undefined = login.revision;
  while (revision) {
    const match = revisions.get(revision);
    if (!match) break;
    const { row, recorded } = match;
    if (
      row.deleted ||
      row.destroyed ||
      row.invalid ||
      row.redacted ||
      !row.hasSecret ||
      row.value.kind !== 'login' ||
      row.value.username !== login.username ||
      origin(row.value.url) !== login.site ||
      row.parents.length > 1
    )
      break;
    if (revision !== login.revision) versions.push({ revision, recorded, distance: versions.length + 1 });
    revisions.delete(revision);
    revision = row.parents[0];
  }
  return versions;
}

export function versionName(version: LoginVersion) {
  return version.distance === 1 ? 'Previous version' : version.distance + ' versions ago';
}

export function PasswordHistory({ login, choose }: { login: Login; choose: (version: LoginVersion) => void }) {
  const client = useClient();
  const [versions, show] = useState<LoginVersion[]>();
  const [attempt, retry] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let canceled = false;
    void passwordVersions(client, login).then(
      (result) => {
        if (!canceled) show(result);
      },
      () => {
        if (!canceled) fail(true);
      },
    );
    return () => {
      canceled = true;
    };
  }, [client, login, attempt]);
  if (failed)
    return (
      <div className="grid gap-2">
        <p role="alert">Could not read login history.</p>
        <Button
          variant="outline"
          type="button"
          onClick={() => {
            fail(false);
            retry((v) => v + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  if (!versions) return <p role="status">Loading login history…</p>;
  return (
    <>
      {versions.length ? (
        <>
          <div className="grid gap-2">
            {login.recorded && <p className="font-semibold">Current version · {date(login.recorded)}</p>}
            <p>
              Choose a version saved before the change. Edits to notes or other fields can leave the password unchanged.
            </p>
          </div>
          <ul className="divide-y border-y">
            {versions.map((version) => (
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
        </>
      ) : (
        <p role="status">No earlier password is available here for this account and website.</p>
      )}
      <p className="text-sm text-muted-foreground">
        Only recent versions of this personal login appear here. For other changes, review History in the original
        vault.
      </p>
    </>
  );
}
