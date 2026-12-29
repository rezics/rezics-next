import {
  minecraftOfflineName,
  minecraftOfflineNameHint,
  type Instance,
  type MinecraftAccounts,
  type MinecraftOfflineProfile,
  type MinecraftSavedAccount,
} from '@rezics/launcher-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { UserRound, UserRoundPlus } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { ConfirmAction } from '../../renderer/confirm-action';
import { useConnection } from '../../renderer/library-mode';
import type { DesktopApi } from '../../shared/desktop';
import type { LaunchSetupProps } from '../builtin-plugins';
import { InstanceLaunchProfiles, requiredInstallation, useLaunchProfiles } from './launch-profiles';

export type MinecraftAccountApi = Pick<
  DesktopApi,
  | 'minecraftAccounts'
  | 'selectMinecraftAccount'
  | 'forgetMinecraftAccount'
  | 'createMinecraftOfflineProfile'
  | 'editMinecraftOfflineProfile'
  | 'beginMinecraftSignIn'
  | 'readMinecraftSignIn'
  | 'cancelMinecraftSignIn'
  | 'onMinecraftSignInChanged'
  | 'openMicrosoftSignIn'
>;

type AccountApi = Pick<MinecraftAccountApi, 'minecraftAccounts' | 'onMinecraftSignInChanged'>;
type AccountRead = ReturnType<typeof useAccounts>;
const InstanceAccounts = createContext<AccountRead | null>(null);

function useAccounts(api: AccountApi) {
  const remote = useRemote(api.minecraftAccounts);
  const reload = remote.reload;
  useEffect(() => api.onMinecraftSignInChanged(reload), [api, reload]);
  useEffect(() => {
    if (remote.error || remote.pending || !remote.data) return;
    const expiry = Math.min(...remote.data.profiles.map((profile) => profile.validUntil ?? Infinity));
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(reload, Math.max(1000, expiry - Date.now() + 50));
    return () => clearTimeout(timer);
  }, [remote.data, remote.pending, remote.error, reload]);
  return remote;
}

type AccountSourceProps = { api: AccountApi; children: (accounts: AccountRead) => ReactNode };

function StandaloneAccounts({ api, children }: AccountSourceProps) {
  return children(useAccounts(api));
}

function AccountSource(props: AccountSourceProps) {
  const accounts = useContext(InstanceAccounts);
  return accounts ? props.children(accounts) : <StandaloneAccounts {...props} />;
}

function effectivePlayer(data: MinecraftAccounts, override?: string) {
  return data.profiles.find((profile) => profile.id === (override ?? data.activeId));
}

function requiredPlayer(accounts: AccountRead, override?: string) {
  const { data, pending, error } = accounts;
  if (pending || error || !data || data.offlineError || effectivePlayer(data, override)) return;
  if (override && data.profiles.length) {
    const fallback = effectivePlayer(data);
    return {
      label: 'Choose player',
      panel: 'settings',
      focusId: 'minecraft-instance-player',
      message: fallback
        ? `Instance player removed. Choose a replacement or use the default (${label(fallback)}).`
        : 'Instance player removed. Choose a saved player for this instance.',
    };
  }
  return {
    label: 'Choose player',
    panel: 'overview',
    focusId: 'minecraft-account',
    message: override
      ? 'Instance player removed. Add a player, then select them in Settings.'
      : 'No default player selected for Minecraft.',
  };
}

export function MinecraftLaunchSetup({ api, instance, instanceUnavailable, preparing, children }: LaunchSetupProps) {
  const accounts = useAccounts(api);
  const online = useConnection();
  const checkProfiles = !!instance.minecraft?.prepared && !instanceUnavailable && !preparing;
  const profiles = useLaunchProfiles(api, instance.id, checkProfiles);
  const checkingProfiles = checkProfiles && profiles.pending;
  const checking = checkingProfiles || accounts.pending;
  const installation = profiles.error ? undefined : requiredInstallation(profiles.data, online);
  const choice = instanceUnavailable
    ? undefined
    : (installation ?? requiredPlayer(accounts, instance.minecraft?.settings?.accountId));
  return (
    <InstanceAccounts value={accounts}>
      <InstanceLaunchProfiles value={profiles}>
        {children({
          requiredChoice: choice,
          playLabel: checkingProfiles ? 'Checking launch profiles…' : accounts.pending ? 'Checking player…' : undefined,
          checking,
          blocked: checking || !!choice,
          revision: undefined,
          refresh: accounts.reload,
        })}
      </InstanceLaunchProfiles>
    </InstanceAccounts>
  );
}

function label(profile: Pick<MinecraftSavedAccount, 'name' | 'kind'>) {
  return profile.name + (profile.kind === 'offline' ? ' · Offline' : ' · Microsoft');
}

function description(player: MinecraftSavedAccount, profiles: MinecraftSavedAccount[]) {
  if (player.kind === 'microsoft') {
    if (player.state === 'renew-online') return 'Expired. Launcher needs a connection to renew at launch.';
    if (player.state === 'needs-sign-in') return 'Reconnect to authorize this Microsoft account.';
    return player.validUntil ? `Verified until ${new Date(player.validUntil).toLocaleString()}.` : 'Verified.';
  }
  if (player.state === 'name-conflict') return 'This name matches a Microsoft player. Edit the offline name.';
  if (player.state === 'link-required') return 'Edit this player to link a Microsoft account that owns Minecraft Java.';
  const owner = profiles.find(({ id }) => id === player.ownerId);
  if (player.state === 'needs-sign-in')
    return `Reconnect ${owner?.name ?? 'the linked owner'} online to enable offline play.`;
  return `Single-player with ${owner?.name ?? 'the linked owner'} verified until ${new Date(player.validUntil!).toLocaleString()}.`;
}

function NextPlayer({
  data,
  override,
  settings,
}: {
  data: MinecraftAccounts;
  override?: string | undefined;
  settings?: boolean;
}) {
  const player = effectivePlayer(data, override);
  return (
    <div className="grid gap-1 text-sm" role="status">
      {data.playing && (
        <p>
          Playing now as <strong>{label(data.playing)}</strong>
        </p>
      )}
      {player ? (
        <>
          <p>
            {override ? 'Instance override' : 'Default for new sessions'} · <strong>{label(player)}</strong>
          </p>
          <p className="muted">{description(player, data.profiles)}</p>
        </>
      ) : data.offlineError ? null : override ? (
        <p>
          The saved account was removed.{' '}
          {!data.profiles.length
            ? 'Add a player on Overview, then select them in Settings.'
            : settings
              ? 'Select a player for this instance above.'
              : 'Choose a replacement in Settings → Instance account.'}
        </p>
      ) : (
        <p className="muted">
          No default player.{' '}
          {!data.profiles.length
            ? 'Add an account to get started.'
            : settings
              ? 'Select a player above to use them for this instance only.'
              : 'Select “Use as default” next to a saved player or add an account.'}
        </p>
      )}
    </div>
  );
}

function OfflineForm({
  api,
  data,
  editing,
  finish,
  cancel,
}: {
  api: MinecraftAccountApi;
  data: MinecraftAccounts;
  editing: MinecraftOfflineProfile | null;
  finish: () => void;
  cancel: () => void;
}) {
  const id = useId();
  const action = useAction();
  const [name, setName] = useState(editing?.name ?? '');
  const [ownerId, setOwnerId] = useState<string | null>(editing?.ownerId ?? null);
  const owners = data.profiles.filter((profile) => profile.kind === 'microsoft');
  const linked = owners.find((owner) => owner.id === ownerId);
  const conflict = data.profiles.some((row) => row.id !== editing?.id && row.name.toLowerCase() === name.toLowerCase());
  const invalid = !minecraftOfflineName.test(name);
  const current = editing && data.profiles.find((row) => row.id === editing.id);
  const stale =
    editing && (current?.kind !== 'offline' || current.name !== editing.name || current.ownerId !== editing.ownerId);
  const disabled = action.pending || !!stale;
  const invalidOwner = !!ownerId && !linked;
  const options = [
    { label: 'Link later', value: 'none' },
    ...owners.map((owner) => ({
      label: owner.name + (owner.state === 'ready' ? ' · Verified' : ' · Reconnect'),
      value: 'owner:' + owner.id,
    })),
  ];

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || invalid || conflict || invalidOwner) return;
    void action.run(async () => {
      if (editing) await api.editMinecraftOfflineProfile(editing.id, { name, ownerId });
      else await api.createMinecraftOfflineProfile({ name, ownerId });
      finish();
    });
  }
  return (
    <form className="grid max-w-xl gap-4 border-y py-4" aria-labelledby={id + '-title'} onSubmit={save}>
      <h3 id={id + '-title'}>{editing ? 'Edit offline player' : 'New offline player'}</h3>
      <Field>
        <FieldLabel htmlFor={id + '-name'}>Player name</FieldLabel>
        <Input
          id={id + '-name'}
          name="offlineName"
          value={name}
          required
          maxLength={16}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          aria-invalid={!!name && (invalid || conflict)}
          aria-describedby={id + '-hint'}
          onChange={(event) => setName(event.target.value)}
        />
        <FieldDescription id={id + '-hint'}>
          {minecraftOfflineNameHint} {editing && 'Renaming keeps this player’s local identity.'}
        </FieldDescription>
        {conflict && <FieldError>Choose a different player name. This one is already saved.</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor={id + '-owner'}>Microsoft owner</FieldLabel>
        <Select
          items={options}
          value={invalidOwner ? null : ownerId ? 'owner:' + ownerId : 'none'}
          disabled={disabled}
          onValueChange={(value) => {
            if (value) setOwnerId(value === 'none' ? null : value.slice('owner:'.length));
          }}
        >
          <SelectTrigger id={id + '-owner'}>
            <SelectValue placeholder="Choose an owner" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription>
          {linked?.state === 'ready'
            ? 'The owner verifies Java ownership. Only the offline player enters the game.'
            : linked
              ? 'Reconnect this owner online before playing offline.'
              : 'Save now without signing in. To play, sign in with an account that owns Minecraft Java and link it here.'}
        </FieldDescription>
        {invalidOwner && <FieldError>Select another owner or link later.</FieldError>}
      </Field>
      <Failure error={stale ? 'This player changed. Cancel and open the latest profile.' : action.error} />
      <div className="actions">
        <Button type="submit" disabled={disabled || invalid || conflict || invalidOwner}>
          {editing ? 'Save player' : 'Create offline player'}
        </Button>
        <Button type="button" variant="ghost" disabled={action.pending} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

type AccountProps = { api: MinecraftAccountApi; instance?: Instance };

export function MinecraftAccount(props: AccountProps) {
  return (
    <AccountSource api={props.api}>{(accounts) => <AccountManager {...props} accounts={accounts} />}</AccountSource>
  );
}

function AccountManager({ api, instance, accounts }: AccountProps & { accounts: AccountRead }) {
  const online = useConnection();
  const data = accounts.data;
  const offlineError = data?.offlineError;
  const signIn = useRemote(api.readMinecraftSignIn);
  const reloadSignIn = signIn.reload;
  useEffect(() => api.onMinecraftSignInChanged(reloadSignIn), [api, reloadSignIn]);
  const [editing, setEditing] = useState<MinecraftOfflineProfile | null>();
  const action = useAction();
  const cancel = useAction();
  const browser = useAction();
  const state = signIn.data?.state;
  const device = signIn.data?.state === 'waiting' && signIn.data.device;
  const signingIn = state === 'requesting' || state === 'waiting' || state === 'saving';
  const disabled = action.pending || cancel.pending || signingIn || editing !== undefined;
  const canConnect = online && !disabled && !!signIn.data;
  const hasMicrosoft = data?.profiles.some((player) => player.kind === 'microsoft');

  function begin(accountId?: string) {
    void action.run(() => api.beginMinecraftSignIn(accountId));
  }

  return (
    <section className="stack" aria-labelledby="minecraft-account">
      <div className="section-heading">
        <h2 id="minecraft-account" tabIndex={-1}>
          Minecraft accounts
        </h2>
        {data && (
          <div className="actions">
            {!signingIn && (
              <Button size="sm" variant="outline" disabled={!canConnect} onClick={() => begin()}>
                {hasMicrosoft ? 'Add Microsoft account' : 'Sign in with Microsoft'}
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={disabled || !!offlineError} onClick={() => setEditing(null)}>
              <UserRoundPlus aria-hidden="true" data-icon="inline-start" />
              Add offline player
            </Button>
          </div>
        )}
      </div>
      {accounts.pending && !data && <Pending>Checking accounts…</Pending>}
      <Failure error={accounts.error ?? offlineError} retry={accounts.reload} />
      {data && !accounts.pending && !accounts.error && (
        <NextPlayer data={data} override={instance?.minecraft?.settings?.accountId} />
      )}
      {!online && !offlineError && (
        <p className="muted">Microsoft sign-in needs a connection. Offline players can be managed on this device.</p>
      )}
      {signingIn && (
        <div className="stack">
          {state === 'requesting' && <Pending>Requesting a Microsoft sign-in code…</Pending>}
          {state === 'saving' && <Pending>Saving your Minecraft profile…</Pending>}
          {device && (
            <div className="signin" role="status">
              <span>Enter this code in your browser. Launcher will finish signing in after you approve.</span>
              <code>{device.code}</code>
              <span className="muted">
                Expires at {new Date(device.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </span>
            </div>
          )}
          <div className="actions">
            {device && (
              <Button
                disabled={cancel.pending || browser.pending}
                onClick={() => void browser.run(api.openMicrosoftSignIn)}
              >
                Open Microsoft sign-in
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={cancel.pending || state === 'saving'}
              onClick={() => void cancel.run(api.cancelMinecraftSignIn)}
            >
              Cancel sign-in
            </Button>
          </div>
        </div>
      )}
      {state === 'signed-in' && <p role="status">Microsoft sign-in completed.</p>}

      {data && editing !== undefined && (
        <OfflineForm
          api={api}
          data={data}
          editing={editing}
          finish={() => {
            setEditing(undefined);
            accounts.reload();
          }}
          cancel={() => setEditing(undefined)}
        />
      )}
      {data && data.profiles.length > 0 && (
        <ul className="rows" aria-label="Saved Minecraft players">
          {data.profiles.map((player) => {
            const selected = player.id === data.activeId;
            const playing = player.id === data.playing?.id;
            const offline = player.kind === 'offline';
            return (
              <li className="row-item" key={player.id}>
                <div className="row-content">
                  <UserRound className="row-icon" aria-hidden="true" />
                  <div className="row-text">
                    <div className="actions">
                      <strong>{player.name}</strong>
                      <Badge variant="outline">{offline ? 'Offline' : 'Microsoft'}</Badge>
                      {selected && <Badge variant="secondary">Default</Badge>}
                      {playing && <Badge>Playing</Badge>}
                    </div>
                    <span className="muted">{description(player, data.profiles)}</span>
                  </div>
                  <div className="actions" role="group" aria-label={label(player)}>
                    {!selected && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={disabled || !!offlineError}
                        onClick={() =>
                          void action.run(async () => {
                            await api.selectMinecraftAccount(player.id);
                            accounts.reload();
                          })
                        }
                      >
                        Use as default
                      </Button>
                    )}
                    {offline ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={disabled || playing}
                        onClick={() => setEditing(player)}
                      >
                        Edit player
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canConnect || playing}
                        onClick={() => begin(player.id)}
                      >
                        Reconnect
                      </Button>
                    )}
                    <ConfirmAction
                      label={offline ? 'Remove player' : 'Remove account'}
                      title={`Remove ${player.name}?`}
                      description={
                        offline
                          ? 'Worlds and backups stay on this device. Creating the same name later gives it a new player identity.'
                          : 'Launcher will forget this sign-in. Offline players linked to it will need a verified owner before they can play.'
                      }
                      destructive
                      disabled={disabled || playing}
                      confirm={async () => {
                        await api.forgetMinecraftAccount(player.id);
                        accounts.reload();
                      }}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {hasMicrosoft && !data?.persistent && (
        <p className="muted">
          Microsoft accounts are held in memory until REZICS Library closes. Offline players stay on this device.
        </p>
      )}
      {action.pending && !signingIn && <Pending>Updating account…</Pending>}

      <Failure error={signIn.error} retry={reloadSignIn} />
      <Failure
        error={
          action.error ??
          cancel.error ??
          (signIn.data?.state === 'failed' ? signIn.data.message : device ? browser.error : undefined)
        }
      />
    </section>
  );
}

type InstanceAccountProps = {
  api: AccountApi & Pick<DesktopApi, 'setMinecraftSettings'>;
  instance: Instance;
  running: boolean;
  refresh: () => void;
};

export function MinecraftInstanceAccount(props: InstanceAccountProps) {
  return <AccountSource api={props.api}>{(remote) => <InstanceAccount {...props} remote={remote} />}</AccountSource>;
}

function InstanceAccount({ api, instance, running, refresh, remote }: InstanceAccountProps & { remote: AccountRead }) {
  const id = 'minecraft-instance-player';
  const action = useAction();
  const offlineError = remote.data?.offlineError;
  const selected = instance.minecraft?.settings?.accountId;
  const profiles = remote.data?.profiles ?? [];
  const current = remote.data && effectivePlayer(remote.data);
  const missing = !!selected && !!remote.data && !effectivePlayer(remote.data, selected);
  const defaultAccount = 'default';
  const defaultLabel = current
    ? `Default (${label(current)})`
    : remote.data && !remote.pending && !remote.error && !offlineError
      ? 'Default (none selected)'
      : 'Default account';
  const items = [
    { value: defaultAccount, label: defaultLabel },
    ...profiles.map((profile) => ({ value: `profile:${profile.id}`, label: label(profile) })),
  ];
  return (
    <section className="stack" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>Instance account</h2>
      <Field>
        <FieldLabel htmlFor={id}>Use account for this instance</FieldLabel>
        <Select
          items={items}
          value={selected && !missing ? `profile:${selected}` : missing ? null : defaultAccount}
          disabled={running || action.pending || !remote.data}
          onValueChange={(value) => {
            if (!value) return;
            void action.run(async () => {
              await api.setMinecraftSettings(instance.id, {
                accountId: value === defaultAccount ? null : value.slice('profile:'.length),
              });
              refresh();
            });
          }}
        >
          <SelectTrigger id={id}>
            <SelectValue placeholder="Choose an account" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem
                  key={item.value}
                  value={item.value}
                  disabled={!!offlineError && item.value === defaultAccount}
                >
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {remote.data && !remote.pending && !remote.error && (
        <NextPlayer data={remote.data} override={selected} settings />
      )}
      <Failure error={remote.error ?? offlineError} retry={remote.reload} />
      <Failure error={action.error} />
    </section>
  );
}
