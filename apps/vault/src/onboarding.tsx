import { useState, type ReactNode } from 'react';
import { ArrowLeft, Cloud, FileUp, KeyRound, LockKeyhole } from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { Brand, Failure, Field, useClient, useTask, Value } from './ui';
import { browserClient, syncEntry } from './browser';
import { SignIn, hostedSync } from './sign-in';
import { text, recovery as words } from './messages';

export function Center({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-8 px-6 py-12">
      <Brand />
      {children}
    </main>
  );
}

export function SaveCode({ code, recovery, done }: { code: string; recovery: boolean; done: () => void }) {
  const client = useClient();
  const staged = recovery && client.snapshot().setupAccount;
  const [approver, setApprover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  if (checking)
    return (
      <Center>
        <FormSection headingLevel={1} title={text.checkRecovery} description={text.checkHelp}>
          <form
            autoComplete="off"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get('suffix')).trim();
              if (saving) return;
              if (value !== code.slice(-4) && value !== code) return setError(text.codeMismatch);
              if (!staged) return done();
              setSaving(true);
              void client
                .finishSetup(code, approver)
                .then(done)
                .catch(() => {
                  setSaving(false);
                  setError(
                    'Could not finish setup. Check the account and connection, or continue locally and reconnect in Settings.',
                  );
                });
            }}
          >
            <Field name="suffix" type="password" label={text.lastFour} required />
            <Failure message={error} />
            {staged && client.snapshot().deviceLock && (
              <>
                <Label className="ui-touch-target">
                  <Checkbox checked={approver} onCheckedChange={setApprover} disabled={saving} />
                  Allow this device to approve access to Vault on other devices
                </Label>
                <p className="text-sm text-muted-foreground">
                  Choose this on a personal device. Without an approver, you will need your recovery code to open Vault
                  on another device.
                </p>
              </>
            )}
            <Button type="submit" disabled={saving}>
              {text.confirmRecovery}
            </Button>
            {!!staged && error && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  client.cancelSetup();
                  done();
                }}
              >
                Keep a local copy
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => {
                setError('');
                setChecking(false);
              }}
            >
              {text.showAgain}
            </Button>
          </form>
        </FormSection>
      </Center>
    );
  return (
    <Center>
      <FormSection
        headingLevel={1}
        title={recovery ? text.keepRecovery : text.keepDestruction}
        description={recovery ? text.recoveryHelp : text.destructionHelp}
      >
        <div className="rounded-xl bg-muted px-4 py-5">
          <Value label={recovery ? text.recovery : text.destructionCode} value={code} />
        </div>
        <Button onClick={recovery ? () => setChecking(true) : done}>{text.kept}</Button>
      </FormSection>
    </Center>
  );
}

type Route = 'assist' | 'trusted' | 'takeover' | 'connect' | 'restore' | 'refresh' | 'recover' | 'import';
type GateProps = {
  profileId?: string;
  refreshServer?: string;
  assistServer?: string;
  trusted?: boolean;
  approved: boolean;
  onCode: (code: string) => void;
};

export function Gate({ profileId, refreshServer, assistServer, trusted, approved, onCode }: GateProps) {
  // Approval installs a locked profile. Preserve only the chosen route across that transition.
  const [route, go] = useState<Route | undefined>((syncEntry || hostedSync) && !profileId ? 'connect' : undefined);
  if (
    (!profileId && (route === 'connect' || route === 'restore' || route === 'takeover')) ||
    route === 'assist' ||
    (refreshServer && (route === 'refresh' || route === 'trusted'))
  )
    return (
      <Center>
        <SignIn
          key={profileId}
          headingLevel={1}
          done={() => go(undefined)}
          server={route === 'assist' ? assistServer : refreshServer}
          mode={route}
        />
        {route === 'connect' && !profileId && (
          <Button variant="ghost" onClick={() => go(undefined)}>
            Use an offline Vault or import a backup
          </Button>
        )}
      </Center>
    );
  const mode = profileId
    ? route === 'recover' || route === 'restore'
      ? 'recover'
      : 'unlock'
    : route === 'import'
      ? 'import'
      : 'create';
  return (
    <Credentials
      key={(profileId ?? 'empty') + '/' + mode}
      mode={mode}
      approved={approved}
      refreshServer={refreshServer}
      assistServer={assistServer}
      trusted={trusted}
      onCode={onCode}
      go={go}
    />
  );
}

function Credentials({
  mode,
  approved,
  refreshServer,
  assistServer,
  trusted,
  onCode,
  go,
}: Omit<GateProps, 'profileId'> & {
  mode: 'create' | 'unlock' | 'recover' | 'import';
  go: (route?: Route) => void;
}) {
  const client = useClient();
  const { deviceLock, supportsDeviceLock, passwordProtected, setupAccount } = client.snapshot();
  const [useRecovery, setUseRecovery] = useState(mode === 'import' && supportsDeviceLock);
  const [separate, setSeparate] = useState(false);
  const { pending, error, run } = useTask();
  const recovering = mode === 'recover' || useRecovery;
  const creating = mode === 'create' || recovering;
  const canUseDevice = creating ? supportsDeviceLock : mode === 'unlock' && deviceLock;
  const needsApproval = mode === 'unlock' && !passwordProtected && !deviceLock;
  const useDevice = canUseDevice && !separate;
  const title = {
    create: text.welcome,
    unlock: text.locked,
    import: text.import,
    recover: supportsDeviceLock ? text.recoverVault : text.recover,
  };
  const labels = {
    create: text.create,
    unlock: text.unlock,
    import: text.import,
    recover: supportsDeviceLock ? text.recoverVault : text.recover,
  };
  const help = {
    create: setupAccount
      ? 'No Vault is synced with this account yet. Create one and save your recovery code outside Vault.'
      : text.welcomeDetail,
    unlock: needsApproval ? text.noPassword : approved ? text.approved : undefined,
    import: text.importHelp,
    recover: approved ? text.recoverApproved : text.recoverLocal,
  };
  return (
    <Center>
      <div className="grid gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{title[mode]}</h1>
        {hostedSync && (
          <a href="/auth/account" className="w-fit text-sm font-semibold text-primary">
            {text.hostedAccount}
          </a>
        )}
        {help[mode] && <p className="text-muted-foreground">{help[mode]}</p>}
        {(mode === 'create' || mode === 'import') && !isTauri() && import.meta.env.MODE !== 'extension' && (
          <p className="text-xs text-muted-foreground">{text.privateWindow}</p>
        )}
      </div>
      {!needsApproval && (
        <form
          autoComplete="off"
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const password = useDevice ? null : String(data.get('password'));
            run(async () => {
              if (creating && !useDevice && password !== data.get('confirm')) throw Error(text.mismatch);
              const code = String(data.get('code') ?? '').trim();
              if (recovering && !code.startsWith('RV1-')) throw Error(text.invalidRecovery);
              if (mode === 'create') onCode(await client.create(password));
              else if (mode === 'unlock') await (password === null ? client.unlockDevice() : client.unlock(password));
              else if (mode === 'recover') await client.recover(code, password);
              else {
                const archive = data.get('file') as File;
                if (useRecovery) await client.importBackup(archive, code, password);
                else if (password !== null) await client.importBackup(archive, password);
              }
            });
          }}
        >
          {mode === 'import' && (
            <>
              <Field type="file" label={text.backup} name="file" required />
              <Label className="ui-touch-target">
                <Checkbox checked={useRecovery} onCheckedChange={setUseRecovery} disabled={pending} />
                {text.useRecovery}
              </Label>
            </>
          )}
          {recovering && (
            <>
              <Field label={text.recovery} name="code" type="password" required />
              <p className="text-xs text-muted-foreground">{text.whichCode}</p>
            </>
          )}
          {creating && (useDevice || !supportsDeviceLock) && (
            <p className="text-sm text-muted-foreground">{useDevice ? text.deviceProtectionHelp : text.unsupported}</p>
          )}
          {!useDevice && (
            <Field
              key={String(useRecovery)}
              label={creating ? text.newPassword : text.password}
              name="password"
              type="password"
              autoComplete={creating ? 'new-password' : 'off'}
              minLength={creating ? 12 : 1}
              required
            />
          )}
          {creating && !useDevice && (
            <>
              <p className="text-xs text-muted-foreground">{text.passwordAdvice}</p>
              <Field label={text.confirmPassword} name="confirm" type="password" autoComplete="new-password" required />
            </>
          )}
          <Failure message={error} />
          <Button type="submit" size="lg" disabled={pending}>
            <LockKeyhole />
            {useDevice
              ? mode === 'unlock'
                ? text.deviceUnlock
                : recovering
                  ? text.deviceRecovery
                  : text.deviceLock
              : labels[mode]}
          </Button>
          {canUseDevice && (creating || passwordProtected) && (
            <Button type="button" variant="outline" disabled={pending} onClick={() => setSeparate(!separate)}>
              {useDevice ? text.separate : text.deviceLock}
            </Button>
          )}
        </form>
      )}
      {mode === 'create' && setupAccount ? (
        <Button variant="ghost" disabled={pending} onClick={() => client.cancelSetup()}>
          Use an offline Vault
        </Button>
      ) : mode === 'create' ? (
        <div className="grid gap-2">
          <h2 className="text-sm font-medium">{text.returning}</h2>
          <Button variant="outline" disabled={pending} onClick={() => go('connect')}>
            <Cloud />
            {hostedSync || browserClient ? text.connectAccount : text.connect}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => go('restore')}>
            <KeyRound />
            {text.recoverSynced}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => go('assist')}>
            {words.ask}
          </Button>
          <Button variant="ghost" disabled={pending} onClick={() => go('takeover')}>
            {words.enter}
          </Button>
          <Button variant="ghost" disabled={pending} onClick={() => go('import')}>
            <FileUp />
            {text.import}
          </Button>
        </div>
      ) : mode === 'unlock' ? (
        <div className="flex flex-wrap justify-center gap-2">
          {trusted && refreshServer && (
            <Button variant="outline" disabled={pending} onClick={() => go('trusted')}>
              {words.own}
            </Button>
          )}
          {assistServer && (
            <Button variant="outline" disabled={pending} onClick={() => go('assist')}>
              {words.ask}
            </Button>
          )}
          {refreshServer && passwordProtected && (
            <Button
              variant="outline"
              className="ui-control whitespace-normal"
              disabled={pending}
              onClick={() => go('refresh')}
            >
              {text.refreshPassword}
            </Button>
          )}
          <Button variant="ghost" disabled={pending} onClick={() => go('recover')}>
            {text.useRecovery}
          </Button>
        </div>
      ) : (
        <Button variant="ghost" disabled={pending} onClick={() => go()}>
          <ArrowLeft />
          {text.back}
        </Button>
      )}
    </Center>
  );
}
