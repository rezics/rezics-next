import { Reference } from './references';
import { isTauri } from '@tauri-apps/api/core';
import { useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { State } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { browserClient, hostedSync } from './browser';
import { PausedBrowserAccount } from './browser-account';
import { ProtectionSwitch } from './protection';
import { syncLabel, text } from './messages';
import { Failure, Field, Prompt, useClient, useTask, Value } from './ui';

function shortId(state: State) {
  return state.profileId?.slice(0, 8);
}

export function ProfileIdentity({ state }: { state: State }) {
  return (
    <span className="grid min-w-0 gap-1 text-sm text-muted-foreground wrap-anywhere">
      <span>
        {state.delegation ? 'Delegated profile' : state.managed ? 'Account recovery' : 'Independent profile'} ·{' '}
        {state.profileName ? (
          <bdi className="font-semibold text-foreground">{state.profileName}</bdi>
        ) : (
          state.profileId && <Reference value={state.profileId} label="Vault profile" />
        )}
      </span>
      {state.pairedAccount && (
        <span>
          Paired account <Reference value={state.pairedAccount} label="Paired account" />
        </span>
      )}
    </span>
  );
}

function profileKey(state: State) {
  return JSON.stringify([
    state.profileId,
    state.profileName,
    state.server,
    state.pairedAccount,
    state.status === 'account-paused',
  ]);
}

// A local edit can reach the paired account later, even when the browser is offline.
export function useProfileDestination(target: string) {
  const client = useClient();
  const state = client.snapshot();
  const identity = profileKey(state);
  const [initial] = useState(identity);
  const [confirmed, confirm] = useState('');
  const paused = state.status === 'account-paused';
  const review = paused || identity !== initial;
  const key = JSON.stringify([identity, target]);
  const blocked = review && confirmed !== key;
  return {
    blocked,
    check() {
      const latest = client.snapshot();
      if (latest.locked || blocked || identity !== profileKey(latest))
        throw Error('The Vault profile changed. Review the destination again.');
    },
    destination: (
      <div className="grid min-w-0 gap-2">
        <ProfileIdentity state={state} />
        {review && (
          <p role="status" className="text-sm">
            {paused
              ? state.pairedAccount
                ? 'Sync paused after an account change. Edits can sync to the original account when it reconnects.'
                : 'The paired account is unavailable. Edits can sync to the original account when it reconnects.'
              : 'The profile details changed while you were editing.'}
          </p>
        )}
      </div>
    ),
    review: review && (
      <Label className="ui-touch-target leading-snug wrap-anywhere">
        <Checkbox checked={!blocked} onCheckedChange={(checked) => confirm(checked ? key : '')} />
        <span>
          Save to Vault profile <bdi>{state.profileName || shortId(state)}</bdi>
          {state.pairedAccount && (
            <>
              {' '}
              paired with <bdi>{state.pairedAccount}</bdi>
            </>
          )}
        </span>
      </Label>
    ),
  };
}

function ProfileSheet({ state, close, settings }: { state: State; close: () => void; settings: () => void }) {
  const client = useClient();
  const [original] = useState(state.profileName);
  const [value, change] = useState(original ?? '');
  const { run, pending, error, clearError } = useTask();
  const paused = !state.delegation && state.status === 'account-paused';
  const hostedAccount = !browserClient && hostedSync && state.signedIn && state.server === hostedSync;
  const stale = original !== state.profileName && !pending;
  function save(name: string) {
    run(async () => {
      await client.nameProfile(state.profileId!, original, name);
      close();
    });
  }
  const openSettings = (
    <Button
      variant={paused && !hostedAccount && !browserClient ? 'outline' : 'ghost'}
      className="ui-touch-target"
      disabled={pending}
      onClick={() => {
        close();
        settings();
      }}
    >
      {paused ? 'Open sync settings' : 'Open settings'}
    </Button>
  );
  return (
    <Prompt title="Vault profile" description={state.delegation ? 'Delegated access' : syncLabel(state)} close={close}>
      <div className="grid min-w-0 gap-5">
        {paused && (
          <div className="grid min-w-0 gap-3 border-b pb-4">
            {state.pairedAccount && <Value label="Paired account" value={state.pairedAccount} />}
            <p>
              {state.pairedAccount
                ? 'Check that you’re signed in with the paired account. Changes saved here can sync to it later.'
                : 'Check which account this profile belongs to before saving. Local changes can sync later.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <PausedBrowserAccount state={state} disabled={pending} />
              {hostedAccount && (
                <a
                  href={pending ? undefined : '/auth/account'}
                  aria-disabled={pending || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-touch-target inline-flex items-center gap-2 font-semibold text-primary"
                >
                  {text.hostedAccount}
                  <ExternalLink aria-hidden className="size-4 shrink-0" />
                </a>
              )}
              {openSettings}
            </div>
          </div>
        )}
        {!state.delegation && (
          <form
            className="grid min-w-0 gap-3"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              if (value.trim() && !stale) save(value);
            }}
          >
            <Field
              label="Profile nickname"
              placeholder="Personal or work"
              value={value}
              maxLength={40}
              disabled={pending}
              onChange={(event) => {
                clearError();
                change(event.target.value);
              }}
              hint="Encrypted on this installation. Shown only after unlock. Excluded from sync and backups."
            />
            <Failure
              message={
                stale
                  ? 'The nickname changed in another window. Reopen this profile.'
                  : original === null && !error
                    ? 'Could not read the nickname. Replace or remove it here.'
                    : error
              }
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending || stale || !value.trim() || value.trim() === original}>
                Save nickname
              </Button>
              {original !== undefined && (
                <Button type="button" variant="ghost" disabled={pending || stale} onClick={() => save('')}>
                  Remove nickname
                </Button>
              )}
            </div>
          </form>
        )}
        <div className="grid min-w-0 gap-3 border-t pt-4">
          <Value label={text.profile} value={state.profileId!} />
          {!paused && state.pairedAccount && <Value label="Paired account" value={state.pairedAccount} />}
          {state.server && <Value label="Sync server" value={state.server} />}
        </div>
        <div className="grid gap-2 text-sm">
          <ProtectionSwitch state={state} />
          {!isTauri() && (
            <p>Locking clears unsaved edits in all Vault tabs in this browser profile. Unlock each tab separately.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={pending} onClick={() => void client.lock('profile')}>
              Lock Vault
            </Button>
            {!paused && openSettings}
          </div>
        </div>
      </div>
    </Prompt>
  );
}

export function VaultProfile({ state, settings }: { state: State; settings: () => void }) {
  const [open, setOpen] = useState(false);
  const label =
    state.profileName ||
    (state.managed
      ? 'Account vaults'
      : state.selection === 'independent'
        ? 'Independent vaults'
        : 'Profile ' + shortId(state));
  return (
    <>
      <Button
        variant="ghost"
        className="h-auto min-h-11 min-w-0 gap-1 px-2 py-1 text-left"
        aria-label={'Vault profile · ' + label}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className="grid min-w-0 max-w-[max(7rem,32vw)] gap-0.5 sm:max-w-56">
          <bdi className="truncate text-xs font-semibold">{label}</bdi>
          <span role="status" className="text-xs text-muted-foreground whitespace-normal">
            {state.transfer
              ? (state.transfer.phase === 'download' ? text.download : text.upload) +
                ' · ' +
                (state.transfer.completed + 1).toLocaleString() +
                ' / ' +
                state.transfer.total.toLocaleString()
              : state.status === 'account-paused'
                ? 'Sync paused'
                : syncLabel(state)}
            {!state.transfer && state.pending > 0 && ' · ' + state.pending.toLocaleString()}
          </span>
        </span>
        <ChevronDown aria-hidden className="size-3" />
      </Button>
      {open && <ProfileSheet state={state} close={() => setOpen(false)} settings={settings} />}
    </>
  );
}
