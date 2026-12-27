import { useEffect, useState } from 'react';
import type { Entry, Scope, View } from '@rezics/vault';
import { liveItem } from '@rezics/vault/view';
import { Organize, type ItemChoice } from './organization';
import { Button } from '@rezics/ui/shadcn/button';
import { Details } from './details';
import { PasswordChange, type PasswordAction } from './login-password';
import { ItemAudience } from './item-audience';
import type { Draft } from './editor';
import { items, text } from './messages';
import { itemAudience, writable, type Groups } from './model';
import { Failure, useClient } from './ui';

// Revision IDs are immutable. Drop a previous selection synchronously, including when
// an access change replaces one of its versions with an unreadable marker.
export function useEntries(vault: string, ids: string[], heads: Entry[]) {
  const client = useClient();
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([vault, ids, attempt]);
  const [result, setResult] = useState<{ key: string; heads: Entry[]; rows?: Map<string, Entry>; failed?: boolean }>();
  useEffect(() => {
    let canceled = false;
    if (ids.length) {
      void client.entries(vault, ids).then(
        (rows) => {
          if (!canceled) setResult({ key, heads, rows: new Map(rows.map((row) => [row.id, row])) });
        },
        () => {
          if (!canceled) setResult({ key, heads, failed: true });
        },
      );
    } else setResult(undefined);
    return () => {
      canceled = true;
    };
  }, [client, key, heads]);
  const current = result?.key === key && result.heads === heads;
  return {
    rows: current ? result.rows : undefined,
    failed: current && result.failed,
    retry: () => setAttempt((value) => value + 1),
  };
}

export function ReadStatus({ retry }: { retry?: () => void }) {
  return retry ? (
    <div className="grid justify-items-start gap-2">
      <Failure message={items.unavailable} />
      <Button type="button" variant="outline" onClick={retry}>
        {text.retry}
      </Button>
    </div>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      {items.loading}
    </p>
  );
}

export function ItemDetails({
  view,
  profile,
  groups,
  versions,
  choice,
  follow,
  edit,
}: {
  view: View;
  profile: string;
  groups: Groups;
  versions: Entry[];
  choice?: ItemChoice;
  follow: (item: string) => void;
  edit: (draft: Draft) => void;
}) {
  // Keep the confirmation and undo alive while a saved revision replaces the detail row.
  const [password, manage] = useState<PasswordAction>();
  const item = versions[0]!.item;
  // Password revisions can arrive during a personal edit. Only access to
  // the same live item is required to keep this dialog mounted.
  const [selection, select] = useState<{ vault: string; item: string; scope: Scope }>();
  const target = versions.find(liveItem);
  const scope = selection?.vault === view.directory.id && selection.item === item ? selection.scope : undefined;
  const ids = versions.filter((row) => !row.redacted && !row.destroyed).map((row) => row.id);
  const { rows, failed, retry } = useEntries(view.directory.id, ids, view.heads);
  const loading = ids.length > 0 && !rows;
  const missing = ids.some((id) => !rows?.has(id));
  return (
    <>
      {password &&
        (password.login.item === item || password.login.account === item) &&
        password.login.vaultId === view.directory.id && (
          <PasswordChange {...password} close={() => manage(undefined)} />
        )}
      {target && scope && (scope === 'personal' || writable(view, profile)) && (
        <Organize view={view} row={target} choice={choice} scope={scope} close={() => select(undefined)} />
      )}
      {loading || missing ? (
        <ReadStatus retry={loading && !failed ? undefined : retry} />
      ) : (
        <>
          <div className="mb-4">
            <ItemAudience view={view} audience={itemAudience(view, profile, item)} />
          </div>
          <Details
            add={edit}
            choice={choice}
            manage={manage}
            organize={(scope) => select({ scope, vault: view.directory.id, item })}
            key={item}
            view={view}
            rows={versions.map((row) => rows?.get(row.id) ?? row)}
            groups={groups}
            writable={writable(view, profile, item)}
            owner={view.directory.owner === profile}
            follow={follow}
            edit={(row) =>
              edit({
                item,
                value: row.value,
                startVersion: versions.findIndex((version) => version.id === row.id) + 1,
                parents: versions.map((version) => version.id),
              })
            }
          />
        </>
      )}
    </>
  );
}
