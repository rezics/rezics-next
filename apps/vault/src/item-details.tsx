import { useState } from 'react';
import type { Entry, Scope, View } from '@rezics/vault';
import { liveItem } from '@rezics/vault/view';
import { Organize, type ItemChoice } from './organization';
import { ReadStatus, useEntries } from './entries';
import { Details } from './details';
import { PasswordChange, type PasswordAction } from './login-password';
import { ItemAudience } from './item-audience';
import { ChoiceHint, type ChoiceHintProps } from './references';
import type { Draft } from './editor';
import { itemAudience, writable, type Groups } from './model';

export function ItemDetails({
  view,
  profile,
  groups,
  versions,
  choice,
  hint,
  follow,
  edit,
}: {
  view: View;
  profile: string;
  groups: Groups;
  versions: Entry[];
  choice?: ItemChoice;
  hint?: ChoiceHintProps;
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
            {hint && <ChoiceHint {...hint} />}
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
                hint: hint ?? (choice?.hint ? { item: choice.hint } : undefined),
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
