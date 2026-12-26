import { choiceLabels } from './references';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useCallback, useState, type ReactNode } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { ProviderSettings } from './provider-settings';
import { SiteExceptions } from './site-exceptions';
import { UpdateCheck } from '@rezics/updater/react';
import { vaultUpdates } from './updates';
import { RefreshCw } from 'lucide-react';
import type { KnownDevice, State } from '@rezics/vault';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { DeviceIdentity, Failure, Field, Prompt, Value, date, useClient, useTask } from './ui';
import { browserClient, syncEntry } from './browser';
import { forgetWorkspaceLinks } from './browser-workspace-links';
import { SignIn, hostedSync } from './sign-in';
import { TrustedDevices } from './trusted';
import { EmergencySection } from './emergency';
import { ManagedProtection, ProtectionSwitch } from './protection';
import { PortableBackup } from './portable-backup';
import { automatic, security, syncLabel, text } from './messages';
import type { BackupStatus } from './backups';

export function Revoke({ label, action }: { label: ReactNode; action: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useTask();
  return (
    <>
      <Button variant="outline" size="sm" className="ui-touch-target" onClick={() => setOpen(true)}>
        {text.revoke}
      </Button>
      {open && (
        <Prompt title={text.revoke} description={text.revokeHelp} close={() => setOpen(false)}>
          <div className="grid gap-4">
            <div>{label}</div>
            <Failure message={error} />
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  await action();
                  setOpen(false);
                })
              }
            >
              {text.revoke}
            </Button>
          </div>
        </Prompt>
      )}
    </>
  );
}

function DeviceRow({
  device,
  label,
  current,
  canRevoke,
}: {
  device: KnownDevice;
  label: string;
  current: boolean;
  canRevoke: boolean;
}) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const [edit, setEdit] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="grid min-w-0 flex-1 gap-1">
        <DeviceIdentity device={device.id} label={label} />
        <p className="text-xs text-muted-foreground">
          {text.lastSeen} · {date(device.lastSeen)}
        </p>
        {current && <p className="text-sm">{text.thisDevice}</p>}
      </div>
      {device.revoked ? (
        text.revoked
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="ui-touch-target" onClick={() => setEdit(true)}>
            {text.rename}
          </Button>
          {!current && canRevoke && (
            <Revoke
              label={<DeviceIdentity device={device.id} label={label} />}
              action={() => client.revokeDevice(device.id)}
            />
          )}
        </div>
      )}
      {edit && !device.revoked && (
        <Prompt title={text.rename} description={text.deviceHelp} close={() => setEdit(false)}>
          <form
            className="grid gap-4"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              const name = String(new FormData(event.currentTarget).get('name'));
              run(async () => {
                await client.nameDevice(device.id, name);
                setEdit(false);
              });
            }}
          >
            <DeviceIdentity device={device.id} label={label} />
            <Field name="name" label={text.deviceName} defaultValue={device.name} required maxLength={100} />
            <Failure message={error} />
            <Button type="submit" disabled={pending}>
              {text.save}
            </Button>
          </form>
        </Prompt>
      )}
    </div>
  );
}

function AutomaticBackups({ status }: { status?: BackupStatus | null }) {
  const [hours, setHours] = useState(24);
  if (status === null) return <p role="status">{text.loading}</p>;
  if (!status) return <p className="text-sm text-muted-foreground">{automatic.unsupported}</p>;
  const { plan, error, pending, run } = status;
  const reselect = error === 'permission' || status.notice === 'picker';
  return (
    <FormSection id="automatic-backups" tabIndex={-1} title={automatic.title} description={automatic.detail}>
      {status.notice === 'changed' && (
        <p role="status" className="text-sm font-medium">
          {automatic.changed}
        </p>
      )}
      <Label className="grid gap-2">
        {automatic.interval}
        <NativeSelect
          className="w-full"
          aria-label={automatic.interval}
          value={plan?.hours ?? hours}
          disabled={pending}
          onChange={(event) => {
            const hours = Number(event.target.value);
            setHours(hours);
            if (plan) run({ hours });
          }}
        >
          {automatic.intervals.map(([value, title]) => (
            <option key={value} value={value}>
              {title}
            </option>
          ))}
        </NativeSelect>
      </Label>
      {plan && (
        <div className="grid gap-1 rounded-xl bg-muted p-4 text-sm" role="status">
          <strong dir="auto">{plan.name}</strong>
          <p>{plan.saved ? automatic.saved + ' · ' + date(new Date(plan.saved).toISOString()) : automatic.none}</p>
          {plan.beforeSwitch !== undefined && (
            <>
              <p>
                {automatic.previous} · {date(new Date(plan.beforeSwitch).toISOString())}
              </p>
              <p className="text-muted-foreground">{automatic.retained}</p>
            </>
          )}
          {pending ? (
            <p>{automatic.busy}</p>
          ) : (
            error !== 'settings' &&
            plan.next > 0 && (
              <p>
                {error ? automatic.retry : automatic.next} · {date(new Date(plan.next).toISOString())}
              </p>
            )
          )}
        </div>
      )}
      <Failure message={error && automatic[error]} />
      {status.notice === 'picker' && <Failure message={plan ? automatic.unchanged : automatic.picker} />}
      <div className="flex flex-wrap gap-2">
        {error === 'settings' && (
          <Button disabled={pending} onClick={() => run('check')}>
            {text.retry}
          </Button>
        )}
        {plan && !reselect && error !== 'settings' && (
          <Button disabled={pending} onClick={() => run('now')}>
            {error ? text.retry : automatic.now}
          </Button>
        )}
        <Button
          variant={plan && !reselect ? 'outline' : 'default'}
          disabled={pending || error === 'settings'}
          onClick={() => run({ choose: plan?.hours ?? hours })}
        >
          {plan ? (reselect ? automatic.allow : automatic.choose) : automatic.enable}
        </Button>
        {plan && (
          <Button variant="outline" disabled={pending} onClick={() => run('stop')}>
            {automatic.stop}
          </Button>
        )}
      </div>
    </FormSection>
  );
}

function OrganizationCode() {
  const client = useClient();
  const [code, setCode] = useState('');
  const { pending, error, run } = useTask();
  const title = 'Personal organization destruction code';
  return (
    <div className="grid gap-2">
      <Button
        className="ui-control justify-self-start"
        variant="outline"
        disabled={pending}
        onClick={() => run(async () => setCode(await client.organizationDestruction()))}
      >
        {title}
      </Button>
      <Failure message={error} />
      {code && (
        <Prompt
          title={title}
          description="Save a separate copy before removing this installation. This code permanently erases private folder, tag and filter names and their earlier versions. Account recovery and backups cannot retrieve the code."
          close={() => setCode('')}
        >
          <Value label={text.destructionCode} value={code} secret />
        </Prompt>
      )}
    </div>
  );
}

export function Settings({
  siteControls,
  state,
  openVault,
  backupStatus,
}: {
  siteControls: boolean;
  state: State;
  openVault: (id: string) => void;
  backupStatus?: BackupStatus | null;
}) {
  const client = useClient();
  const [connect, setConnect] = useState(syncEntry && !state.signedIn && !state.managed);
  const close = useCallback(() => setConnect(false), []);
  const sync = useTask();
  const deviceLabels = choiceLabels(
    state.devices,
    (device) => device.id,
    (device) => device.name || text.unnamed,
  );
  return (
    <article className="mx-auto grid max-w-2xl gap-8 px-5 py-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">
          {siteControls || import.meta.env.MODE === 'extension' ? text.settings : text.backupAndSync}
        </h1>
        <Button
          variant="outline"
          onClick={() => {
            const backup = document.getElementById('portable-backup');
            backup?.focus({ preventScroll: true });
            backup?.scrollIntoView({ block: 'start' });
          }}
        >
          Backups
        </Button>
      </div>
      <ProtectionSwitch state={state} />
      {state.managed && <ManagedProtection state={state} />}
      {browserClient && !!chrome.webAuthenticationProxy && <ProviderSettings state={state} />}
      {siteControls && <SiteExceptions state={state} />}
      {state.hasOrganizationCode && <OrganizationCode key={state.profileId} />}
      <FormSection
        title={browserClient ? text.browserAccount : text.syncSettings}
        description={state.managed ? undefined : text.syncCodes}
      >
        {hostedSync && (
          <a href="/auth/account" className="w-fit text-sm font-semibold text-primary">
            {text.hostedAccount}
          </a>
        )}
        {connect ? (
          <SignIn server={state.server} done={close} />
        ) : (
          <>
            <div className="grid gap-1 rounded-xl bg-muted p-4">
              <strong role="status">{syncLabel(state)}</strong>
              <p>{state.server}</p>
              {state.lastSync && (
                <p>
                  {text.lastSync} · {date(state.lastSync)}
                </p>
              )}
              {!!state.pending && (
                <p>
                  {text.pending} · {state.pending.toLocaleString()}
                </p>
              )}
            </div>
            <Failure message={sync.error || state.error} />
            <div className="flex flex-wrap gap-2">
              {state.signedIn ? (
                <>
                  {browserClient && state.status === 'account-paused' && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        window.open(chrome.runtime.getURL('index.html#account'), '_blank', 'noopener,noreferrer')
                      }
                    >
                      Open REZICS Account
                    </Button>
                  )}
                  <Button
                    disabled={sync.pending || state.status === 'syncing'}
                    onClick={() => sync.run(() => client.sync())}
                  >
                    <RefreshCw />
                    {text.sync}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={sync.pending}
                    onClick={() =>
                      sync.run(async () => {
                        try {
                          await client.disconnect();
                        } finally {
                          if (!client.snapshot().signedIn) forgetWorkspaceLinks(state.device);
                        }
                      })
                    }
                  >
                    {text.disconnect}
                  </Button>
                </>
              ) : state.managed ? (
                <Button onClick={() => void client.lock()}>Lock and reconnect account</Button>
              ) : (
                <Button onClick={() => setConnect(true)}>
                  {hostedSync || browserClient ? text.connectAccount : text.connect}
                </Button>
              )}
            </div>
          </>
        )}
        {state.profileId && (
          <NativeDisclosure label="Profile and verification keys">
            {browserClient && state.server === browserSync && state.pairedAccount && (
              <Value label={text.pairedAccount} value={state.pairedAccount} />
            )}
            <Value label={text.profile} value={state.profileId} />
            {state.publicKey && <Value label={text.key} value={state.publicKey} />}
            {state.signingKey && <Value label={security.key} value={state.signingKey} />}
          </NativeDisclosure>
        )}
      </FormSection>
      {state.signedIn && (
        <FormSection title={text.devices}>
          <p className="text-sm text-muted-foreground">
            Revoking a device stops future sync. Change exposed passwords and replace copied authenticator secrets.
            Offline copies can still be opened.
          </p>
          {state.devices.map((device) => (
            <DeviceRow
              label={deviceLabels.get(device.id)!}
              canRevoke={!!state.recovery?.canEnroll}
              key={device.id}
              device={device}
              current={device.id === state.device}
            />
          ))}
        </FormSection>
      )}
      {state.signedIn && !state.delegation && !state.managed && <TrustedDevices state={state} />}
      {!state.delegation && <EmergencySection state={state} openVault={openVault} />}
      {state.managed && !state.archivePassword ? (
        <FormSection title={text.backup} id="portable-backup" tabIndex={-1}>
          <p>Set a backup password under Protection on this device to export an offline copy.</p>
        </FormSection>
      ) : (
        <>
          <PortableBackup state={state} />
          <AutomaticBackups status={backupStatus} />
        </>
      )}
      <Security state={state} forgetBackups={backupStatus?.forget} />
      {!browserClient && isTauri() && (
        <FormSection title="About & updates">
          <UpdateCheck target={vaultUpdates} />
        </FormSection>
      )}
    </article>
  );
}

export function PasswordNotice({ state }: { state: State }) {
  const [open, setOpen] = useState(false);
  const change = state.passwordChange;
  if (!change) return null;
  if (change === 'pending')
    return (
      <p className="pt-2 text-sm" role="status">
        {state.passwordProtected ? security.waiting : text.syncingProtection}
      </p>
    );
  const deviceChange = !state.passwordProtected || change.syncedDeviceOnly;
  const title = deviceChange ? text.protectionReview : security.review;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
      <p role="status">{deviceChange ? text.protectionConflict : security.conflict}</p>
      {state.signedIn ? (
        <Button variant="outline" className="ui-touch-target" onClick={() => setOpen(true)}>
          {title}
        </Button>
      ) : (
        <p>{security.reconnect}</p>
      )}
      {open && state.signedIn && (
        <Prompt
          title={title}
          description={deviceChange ? text.confirmProtection : security.reviewHelp}
          close={() => setOpen(false)}
        >
          <PasswordDecision
            key={change.review}
            review={change.review}
            state={state}
            syncedDeviceOnly={!!change.syncedDeviceOnly}
          />
        </Prompt>
      )}
    </div>
  );
}

function PasswordDecision({
  review,
  state,
  syncedDeviceOnly,
}: {
  review: string;
  state: State;
  syncedDeviceOnly: boolean;
}) {
  const client = useClient();
  const [choice, setChoice] = useState('');
  const [recovery, setRecovery] = useState(syncedDeviceOnly);
  const deviceChange = syncedDeviceOnly || !state.passwordProtected;
  const canAdopt = !syncedDeviceOnly || state.deviceLock || state.supportsDeviceLock;
  const { error, pending, run } = useTask();
  return (
    <form
      autoComplete="off"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!choice) return;
        const data = new FormData(event.currentTarget);
        const password = String(data.get('password'));
        run(() =>
          client.resolvePassword(
            review,
            choice === 'synced'
              ? { use: 'synced', password }
              : {
                  use: 'device',
                  password: recovery ? password.trim() : password,
                  recovery,
                  devicePassword: String(data.get('device') ?? ''),
                },
          ),
        );
      }}
    >
      <Label className="grid gap-2">
        {deviceChange ? text.protectionChoice : security.use}
        <NativeSelect
          className="w-full"
          required
          value={choice}
          disabled={pending}
          onChange={(event) => {
            setChoice(event.target.value);
            setRecovery(syncedDeviceOnly);
          }}
        >
          <option value="" disabled>
            {deviceChange ? text.chooseProtection : security.choose}
          </option>
          <option value="synced" disabled={!canAdopt}>
            {syncedDeviceOnly ? text.syncedDeviceOnly : security.synced}
          </option>
          <option value="device">{state.passwordProtected ? security.device : text.keepDeviceOnly}</option>
        </NativeSelect>
      </Label>
      {!canAdopt && <p className="text-sm">{text.unsupported}</p>}
      {choice && (
        <>
          {!deviceChange && <p className="text-sm">{choice === 'device' ? security.useDevice : security.useSynced}</p>}
          {choice === 'device' && !syncedDeviceOnly && (
            <Label className="ui-touch-target">
              <Checkbox checked={recovery} disabled={pending} onCheckedChange={setRecovery} />
              {text.useRecovery}
            </Label>
          )}
          <Field
            key={choice + recovery}
            type="password"
            label={recovery ? text.recovery : security.syncedPassword}
            name="password"
            required
          />
          {choice === 'device' && state.passwordProtected && (
            <Field type="password" label={security.devicePassword} name="device" required />
          )}
        </>
      )}
      <Failure message={error} />
      <Button type="submit" disabled={pending || !choice}>
        {security.confirm}
      </Button>
    </form>
  );
}

function Security({ state, forgetBackups }: { state: State; forgetBackups?: () => Promise<void> }) {
  const client = useClient();
  const [mode, setMode] = useState<'change' | 'forget' | 'convert'>();
  const titles = {
    change: state.passwordProtected ? security.change : text.addPassword,
    forget: security.forget,
    convert: text.convert,
  };
  const descriptions = {
    change: state.passwordProtected ? text.passwordAdvice : text.addPasswordHelp,
    forget: security.risk,
    convert: text.convertHelp,
  };
  const [changed, setChanged] = useState(false);
  const { pending, error, run } = useTask();
  return (
    <FormSection
      title={text.protection}
      description={
        state.managed
          ? 'Forgetting this profile also removes any destruction code kept on this installation. Save it first.'
          : state.passwordProtected
            ? security.detail
            : text.deviceOnly
      }
    >
      {changed && !state.passwordChange && (
        <p role="status">{state.passwordProtected ? security.changed : text.protectionChanged}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {state.passwordProtected && (state.supportsDeviceLock || state.deviceLock) && (
          <Button variant="outline" onClick={() => setMode('convert')}>
            {text.convert}
          </Button>
        )}
        {!state.managed && (
          <Button variant="outline" onClick={() => setMode('change')}>
            {titles.change}
          </Button>
        )}
        <Button variant="destructive" onClick={() => setMode('forget')}>
          {security.forget}
        </Button>
      </div>
      {mode && (
        <Prompt title={titles[mode]} description={descriptions[mode]} close={() => setMode(undefined)}>
          <form
            className="grid gap-4"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const password = String(data.get('password') ?? '');
              run(async () => {
                if (mode === 'convert') {
                  await client.useDeviceLock(password, String(data.get('code')).trim());
                  setChanged(true);
                } else if (mode === 'forget') {
                  await client.forget(password);
                  forgetWorkspaceLinks(state.device);
                  await forgetBackups?.();
                } else {
                  const next = String(data.get('next'));
                  if (next !== data.get('confirm')) throw Error(text.mismatch);
                  await client.setPassword(password, next);
                  setChanged(true);
                }
                setMode(undefined);
              });
            }}
          >
            {state.managed && !state.signedIn && state.archivePassword && !state.deviceLock ? (
              <Field type="password" name="password" label="Backup password" required />
            ) : state.passwordProtected ? (
              <Field type="password" name="password" label={text.password} required />
            ) : (
              <p>
                {state.managed && !state.deviceLock
                  ? 'Keep your account connected to confirm removal.'
                  : text.verifyDevice}
              </p>
            )}
            {mode === 'convert' ? (
              <Field type="password" name="code" label={text.recovery} required />
            ) : mode === 'change' ? (
              <>
                <Field
                  type="password"
                  name="next"
                  label={text.newPassword}
                  autoComplete="new-password"
                  minLength={12}
                  required
                />
                <Field
                  type="password"
                  name="confirm"
                  label={text.confirmPassword}
                  autoComplete="new-password"
                  required
                />
              </>
            ) : (
              <Label className="ui-touch-target">
                <Checkbox required />
                {security.understood}
              </Label>
            )}
            <Failure message={error} />
            <Button type="submit" variant={mode === 'forget' ? 'destructive' : 'default'} disabled={pending}>
              {titles[mode]}
            </Button>
          </form>
        </Prompt>
      )}
    </FormSection>
  );
}
