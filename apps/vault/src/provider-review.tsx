import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronRight, KeyRound, Plus } from 'lucide-react';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ChoiceHint, Reference, searchPrefixes } from './references';
import type { Client } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Brand, Failure, Field, useTask } from './ui';
import {
  approve,
  choices,
  excluded,
  requestUser,
  verificationOptions,
  type Choice,
  type CredentialRequest,
} from './provider';
import { blocked } from './site-exceptions';

const actions = {
  create: 'Create passkey',
  get: 'Sign in with passkey',
  save: 'Save password',
  password: 'Fill password',
};

function references(options: Choice[]) {
  const vaults = identityPeers(
    options,
    (o) => o.vault,
    (o) => [o.vaultName],
  );
  const items = identityPeers(
    options.filter((o) => !!o.item),
    (o) => o.item!,
    (o) => [o.vaultName, o.title, o.username, !!o.update, !!o.shared],
  );
  return { vaults: searchPrefixes([...vaults.keys()]), items: searchPrefixes([...items.keys()]) };
}

function Account({
  choice,
  request,
  hints,
  detail = false,
}: {
  choice: Choice;
  request: CredentialRequest;
  hints: ReturnType<typeof references>;
  detail?: boolean;
}) {
  const vault = hints.vaults.get(choice.vault);
  const item = choice.item && hints.items.get(choice.item);
  const otherSite = choice.site && choice.site !== request.origin && request.kind === 'create';
  return (
    <span className="grid min-w-0 flex-1 gap-1 text-left whitespace-normal wrap-anywhere">
      <bdi className="font-bold">{choice.title}</bdi>
      {!requestUser(request) && <bdi>{choice.username}</bdi>}
      {otherSite && <bdi dir="ltr">{choice.site}</bdi>}
      <span className="text-xs text-muted-foreground">
        <bdi>{choice.vaultName}</bdi>
        {choice.shared ? ' · Shared' : ''}
        {choice.update ? ' · Update password' : request.kind === 'save' && !choice.creating ? ' · Add password' : ''}
      </span>
      {(vault || item) &&
        (detail ? (
          <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            {item && choice.item && (
              <span>
                Item <Reference label="Item" value={choice.item} prefixLength={item.length} />
              </span>
            )}
            {vault && (
              <span>
                Vault <Reference label="Vault" value={choice.vault} prefixLength={vault.length} />
              </span>
            )}
          </span>
        ) : (
          <ChoiceHint item={item} vault={vault} />
        ))}
    </span>
  );
}

type Props = {
  system?: boolean;
  verifyAccount?: () => Promise<void>;
  client: Client;
  request: CredentialRequest;
  active: () => boolean;
  finish: (result?: object) => void;
};

export function ProviderReview({ client, request, active, finish, system, verifyAccount }: Props) {
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  const [selected, select] = useState<string>();
  const [passwordMode, setPasswordMode] = useState(false);
  const { run, pending, error, clearError } = useTask();
  const options = choices(state, request);
  const hints = references(options);
  const choice = options.find((item) => item.key === selected);
  const title = useRef<HTMLHeadingElement>(null);
  const name = requestUser(request);
  const saving = !!name;
  const action = choice?.update ? 'Update password' : actions[request.kind];
  useEffect(() => {
    title.current?.focus();
  }, [selected, state.locked]);
  const locked = state.locked;
  const { system: systemAvailable, password: passwordAvailable } = verificationOptions(state, !!verifyAccount);
  const systemCheck = systemAvailable && (!passwordMode || !passwordAvailable);
  const ready = systemAvailable || passwordAvailable;
  function unavailable() {
    if (state.delegation) return 'Open your own profile in Vault.';
    if (!state.profileId && !systemCheck) return 'Open Vault on this device first.';
    if (!ready) return 'Enable device unlock or set a backup password in Vault to verify requests on this device.';
    if (!locked && blocked(state, request.origin)) return 'This site is blocked. Review blocked sites in Vault.';
    if (state.status === 'account-paused') return 'Open Vault and check the signed-in account.';
    if (selected && !choice) return 'This account changed. Choose again.';
    if (locked || options.length) return;
    if (excluded(state, request)) return 'This website already has a matching passkey in Vault.';
    return saving
      ? 'Create a private vault first, then return to the website.'
      : 'No matching credentials. Check the profile and sync status in Vault.';
  }
  const reason = unavailable();
  return (
    <main
      className="mx-auto grid w-full max-w-md gap-5 p-5 sm:p-7"
      onKeyDown={(e) => {
        if (e.key === 'Escape') finish();
      }}
    >
      <Brand />
      <header className="grid gap-2">
        <h1 ref={title} tabIndex={-1} className="text-xl font-bold tracking-tight outline-none">
          {choice || locked || saving ? action : 'Choose an account'}
        </h1>
        {'rpOnly' in request && request.rpOnly ? (
          <p>
            Passkey for{' '}
            <bdi dir="ltr" className="font-semibold">
              {request.rpId}
            </bdi>
          </p>
        ) : (
          <bdi dir="ltr" className="font-semibold">
            {request.origin}
          </bdi>
        )}
        {'rpId' in request && request.rpId !== new URL(request.origin).hostname && (
          <p>
            Passkey for{' '}
            <bdi dir="ltr" className="font-semibold">
              {request.rpId}
            </bdi>
          </p>
        )}
        {name && <bdi>{name}</bdi>}
      </header>
      {reason ? (
        <p role="alert">{reason}</p>
      ) : locked ? (
        <form
          className="grid gap-4"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            const password = String(new FormData(e.currentTarget).get('password') ?? '');
            e.currentTarget.reset();
            run(async () => {
              if (!active()) throw Error('This request has expired.');
              if (systemCheck && state.deviceLock) await client.unlockDevice();
              else if (systemCheck && state.managed && verifyAccount) await verifyAccount();
              else await client.unlock(password);
              if (!active()) finish();
            });
          }}
        >
          {systemCheck ? (
            <p>Verify on this device to see matching accounts.</p>
          ) : (
            <Field
              label={state.managed ? 'Vault backup password' : 'Vault master password'}
              type="password"
              name="password"
              autoComplete="off"
              required
            />
          )}
          <Button type="submit" disabled={pending}>
            {systemCheck ? 'Verify on this device' : 'Unlock Vault'}
          </Button>
          {systemAvailable && passwordAvailable && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                clearError();
                setPasswordMode(systemCheck);
              }}
            >
              {systemCheck
                ? state.managed
                  ? 'Use backup password'
                  : 'Use master password'
                : 'Use device verification'}
            </Button>
          )}
        </form>
      ) : !choice ? (
        <section className="grid gap-3">
          {saving && <p className="text-sm text-muted-foreground">Choose a login in a private vault.</p>}
          <ul className="divide-y border-y">
            {options.map((item) => {
              const Icon = item.creating ? Plus : KeyRound;
              return (
                <li key={item.key}>
                  <Button
                    variant="ghost"
                    className="h-auto w-full justify-start gap-3 px-1 py-3 text-left"
                    onClick={() => {
                      clearError();
                      select(item.key);
                    }}
                  >
                    <Icon aria-hidden />
                    <Account request={request} hints={hints} choice={item} />
                    <ChevronRight aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <section className="grid gap-4">
          <div className="border-y py-4">
            <Account request={request} hints={hints} choice={choice} detail />
          </div>
          <p>
            {request.kind === 'get'
              ? 'The website receives a signed response. Your private key stays in Vault.'
              : request.kind === 'create'
                ? 'Vault saves this passkey privately. The website receives its public key.'
                : choice.update
                  ? 'Replace this saved password. Its earlier versions remain in Vault history.'
                  : request.kind === 'save'
                    ? 'Save a separate password. Existing passwords stay unchanged.'
                    : 'The website will receive this username and password.'}
          </p>
          {system && saving && (
            <p className="text-sm text-muted-foreground">Open Vault after saving to sync with your other devices.</p>
          )}
          <Button
            disabled={pending}
            onClick={() => run(async () => finish(await approve(client, request, choice, active)))}
          >
            {action}
          </Button>
        </section>
      )}
      <Failure message={error} />
      <footer className="flex justify-between">
        {selected && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              clearError();
              select(undefined);
            }}
          >
            Back
          </Button>
        )}
        <Button className="ml-auto" variant="ghost" onClick={() => finish()}>
          Cancel
        </Button>
      </footer>
    </main>
  );
}
