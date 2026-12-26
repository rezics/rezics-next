import { useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, Cloud, FileUp, KeyRound, LockKeyhole, Smartphone, Users } from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { cn } from '@rezics/ui/utils';
import { Brand, CopyButton, Failure, Field, useClient, useFieldError, useTask } from './ui';
import { useBackupFile } from './backup-file';
import { browserClient, syncEntry } from './browser';
import { SignIn, hostedSync } from './sign-in';
import { text, recovery as words } from './messages';

export function Center({ children, split }: { children: ReactNode; split?: ReactNode }) {
  return (
    <main
      className={cn(
        'mx-auto flex min-h-svh max-w-md flex-col justify-center gap-6 px-5 py-7 sm:px-6 sm:py-12',
        split && 'md:max-w-4xl md:gap-8',
      )}
    >
      <Brand />
      {split ? (
        <div className="grid gap-6 md:grid-cols-2 md:gap-10 lg:gap-14">
          <div className="grid min-w-0 content-start gap-5">{children}</div>
          <section className="min-w-0 border-t pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-10 lg:pl-14">
            {split}
          </section>
        </div>
      ) : (
        children
      )}
    </main>
  );
}

function StepHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="grid gap-2">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {children}
    </header>
  );
}

type SaveCodeProps = { code: string; done: () => void } & ({ recovery: true } | { recovery: false; name?: string });

export function SaveCode(props: SaveCodeProps) {
  const { code, recovery, done } = props;
  const [checking, setChecking] = useState(false);
  const [approver, setApprover] = useState(false);
  const client = useClient();
  const { setupAccount, deviceLock } = client.snapshot();
  const field = useFieldError();
  const { pending, error, run, clearError } = useTask();
  if (checking)
    return (
      <Center>
        <StepHeading title={text.checkRecovery}>
          <p className="text-muted-foreground">{text.checkHelp}</p>
        </StepHeading>
        <form
          autoComplete="off"
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            const form = event.currentTarget;
            const value = String(new FormData(form).get('suffix')).trim();
            if (value !== code && (setupAccount || value !== code.slice(-4)))
              return field.reject(form, 'suffix', text.codeMismatch);
            if (!setupAccount) return done();
            run(async () => {
              await client.finishSetup(code, approver);
              done();
            });
          }}
        >
          <Field
            name="suffix"
            type="password"
            label={setupAccount ? 'Full recovery code' : text.lastFour}
            hint={setupAccount ? 'Enter the complete RV1 code from your saved copy.' : text.checkCase}
            problem={field.problem('suffix')}
            onChange={() => {
              field.clear();
              clearError();
            }}
            className={setupAccount ? 'font-mono' : 'font-mono text-lg tracking-[0.4em]'}
            readOnly={pending}
            required
            autoFocus
          />
          {setupAccount && deviceLock && (
            <div className="grid gap-1.5">
              <Label className="ui-touch-target">
                <Checkbox checked={approver} onCheckedChange={setApprover} disabled={pending} />
                Allow this device to approve access to Vault on other devices
              </Label>
              <p className="text-sm text-muted-foreground">
                Choose this on a personal device. Without an approver, you will need your recovery code to open Vault on
                another device.
              </p>
            </div>
          )}
          <Failure message={error && text.setupFailed} />
          <div className="grid gap-2">
            <Button type="submit" size="lg" className="ui-touch-target" disabled={pending}>
              {error ? text.retry : text.confirmRecovery}
            </Button>
            {setupAccount && error && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  client.cancelSetup();
                  done();
                }}
              >
                {text.localCopy}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className="ui-touch-target"
              disabled={pending}
              onClick={() => {
                field.clear();
                clearError();
                setChecking(false);
              }}
            >
              <ArrowLeft />
              {text.showAgain}
            </Button>
          </div>
        </form>
      </Center>
    );
  const label = recovery ? text.recovery : text.destructionCode;
  return (
    <Center>
      <StepHeading title={recovery ? text.keepRecovery : text.keepDestruction}>
        {!props.recovery && props.name && (
          <p className="font-semibold">
            <bdi>{props.name}</bdi>
          </p>
        )}
        <p className="text-muted-foreground">{recovery ? text.recoveryHelp : text.destructionHelp}</p>
      </StepHeading>
      <div className="grid min-w-0 gap-1 rounded-xl bg-muted px-4 pt-2 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium">{label}</span>
          <CopyButton label={label} value={code} />
        </div>
        <p className="font-mono text-lg break-all select-all" dir="ltr">
          {code}
        </p>
      </div>
      <Button size="lg" className="ui-touch-target" onClick={recovery ? () => setChecking(true) : done}>
        {text.kept}
      </Button>
    </Center>
  );
}

type Route = 'assist' | 'trusted' | 'takeover' | 'connect' | 'restore' | 'refresh' | 'recover' | 'import';
type GateProps = {
  pendingLogin?: boolean;
  profileId?: string;
  refreshServer?: string;
  assistServer?: string;
  trusted?: boolean;
  approved: boolean;
  onCode: (code: string) => void;
};

export function Gate({ profileId, refreshServer, assistServer, trusted, approved, onCode, pendingLogin }: GateProps) {
  const client = useClient();
  const state = client.snapshot();
  const independent = state.selection === 'independent';
  const { pending, error, run } = useTask();
  // Approval installs a locked profile. Preserve only the chosen route across that transition.
  const [route, setRoute] = useState<Route | undefined>(
    (state.managed || independent || ((syncEntry || hostedSync) && state.selection !== 'local')) &&
      !profileId &&
      !state.setupAccount
      ? 'connect'
      : undefined,
  );
  const [previous, setPrevious] = useState<Route>();
  function go(next?: Route) {
    setPrevious(route);
    setRoute(next);
  }
  if (state.managed)
    return (
      <Center>
        {profileId && state.status === 'account-paused' ? (
          <>
            <StepHeading title="Account changed">
              <p>Vault locked. Open the active account’s vaults or unlock this copy offline.</p>
            </StepHeading>
            <Button disabled={pending} onClick={() => run(() => client.switchProfile('managed'))}>
              Open current account
            </Button>
          </>
        ) : (
          <SignIn headingLevel={1} server={state.server} done={() => {}} />
        )}
        {state.deviceLock && (
          <Button variant="outline" disabled={pending} onClick={() => run(() => client.unlockDevice())}>
            Unlock with this device
          </Button>
        )}
        {state.archivePassword && (
          <form
            className="grid gap-3"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              const password = String(new FormData(event.currentTarget).get('password'));
              run(() => client.unlock(password));
            }}
          >
            <Field label="Backup password" name="password" type="password" required />
            <Button type="submit" disabled={pending} variant="outline">
              Unlock offline
            </Button>
          </form>
        )}
        <div className="grid divide-y border-t">
          {(
            [
              [
                'independent',
                LockKeyhole,
                'Open independent vaults',
                'Only your own unlock methods can open these. REZICS cannot recover them.',
              ],
              [
                'local',
                Smartphone,
                'Use local profile',
                'Work offline, import a backup or connect to your own server.',
              ],
            ] as const
          ).map(([target, Icon, label, help]) => (
            <Button
              key={target}
              variant="ghost"
              aria-label={label}
              aria-describedby={'profile-' + target}
              disabled={pending}
              className="h-auto w-full justify-start gap-3 px-1 py-4 text-left whitespace-normal"
              onClick={() => run(() => client.switchProfile(target))}
            >
              <Icon aria-hidden />
              <span className="grid flex-1 gap-1">
                {label}
                <span id={'profile-' + target} className="text-sm font-normal text-muted-foreground">
                  {help}
                </span>
              </span>
              <ChevronRight aria-hidden />
            </Button>
          ))}
        </div>
        <Failure message={error} />
      </Center>
    );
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
          done={() =>
            independent && !client.snapshot().setupAccount && !client.snapshot().profileId
              ? run(() => client.switchProfile('local'))
              : go(undefined)
          }
          server={route === 'assist' ? assistServer : refreshServer}
          mode={route}
        />
        {independent && (
          <Button variant="outline" onClick={() => run(() => client.switchProfile('managed'))}>
            Back to account vaults
          </Button>
        )}
        <Failure message={error} />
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
      previous={previous}
      onCode={onCode}
      pendingLogin={pendingLogin}
      go={go}
    />
  );
}

function ReturnOptions({ pending, go, previous }: { pending: boolean; go: (route: Route) => void; previous?: Route }) {
  const options = [
    ['connect', Cloud, hostedSync || browserClient ? text.connectAccount : text.connect, text.connectHint],
    ['import', FileUp, text.import, text.importHint],
    ['restore', KeyRound, text.recoverSynced, text.restoreHint],
    ['assist', Smartphone, words.ask, text.assistHint],
    ['takeover', Users, words.enter, text.takeoverHint],
  ] as const;
  return (
    <>
      <h2 className="mb-2 text-lg font-bold tracking-tight md:mb-4 md:text-2xl">{text.returning}</h2>
      <div className="-mx-2 grid">
        {options.map(([route, Icon, label, hint]) => (
          <Button
            key={route}
            variant="ghost"
            disabled={pending}
            autoFocus={previous === route}
            className="h-auto min-h-12 justify-start gap-3 rounded-xl px-2 py-2 text-left whitespace-normal md:py-3"
            aria-label={label}
            aria-describedby={'hint-' + route}
            onClick={() => go(route)}
          >
            <Icon className="size-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{label}</span>
              <span id={'hint-' + route} className="block text-xs font-normal text-muted-foreground">
                {hint}
              </span>
            </span>
            <ChevronRight className="shrink-0 text-muted-foreground" />
          </Button>
        ))}
      </div>
    </>
  );
}

function Credentials({
  previous,
  mode,
  approved,
  refreshServer,
  assistServer,
  trusted,
  onCode,
  pendingLogin,
  go,
}: Omit<GateProps, 'profileId'> & {
  previous?: Route;
  mode: 'create' | 'unlock' | 'recover' | 'import';
  go: (route?: Route) => void;
}) {
  const client = useClient();
  const { deviceLock, supportsDeviceLock, passwordProtected, setupAccount } = client.snapshot();
  const [useRecovery, setUseRecovery] = useState(mode === 'import' && supportsDeviceLock);
  const [separate, setSeparate] = useState(false);
  const { pending, error, run, clearError } = useTask();
  const { file, chooser } = useBackupFile(pending);
  const field = useFieldError();
  function reset() {
    field.clear();
    clearError();
  }
  const recovering = mode === 'recover' || useRecovery;
  const creating = mode === 'create' || recovering;
  const canUseDevice = creating ? supportsDeviceLock : mode === 'unlock' && deviceLock;
  const needsApproval = mode === 'unlock' && !passwordProtected && !deviceLock;
  const useDevice = canUseDevice && !separate;
  const title = {
    create: setupAccount ? 'Set up independent vaults' : text.welcome,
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
      ? 'REZICS cannot recover these vaults. Save your recovery code outside Vault in case you lose your device or forget your password.'
      : pendingLogin
        ? 'Set up Vault offline to save a website login. If the request expires, open Vault again from the login page.'
        : text.welcomeDetail,
    unlock: needsApproval ? text.noPassword : approved ? text.approved : undefined,
    import:
      text.importHelp +
      ' For an account vault, clear Use a recovery code and enter the backup password in the password field.',
    recover: approved ? text.recoverApproved : text.recoverLocal,
  };
  return (
    <Center
      split={mode === 'create' && !setupAccount && <ReturnOptions pending={pending} previous={previous} go={go} />}
    >
      <StepHeading title={title[mode]}>
        {hostedSync && (
          <a href="/auth/account" className="w-fit text-sm font-semibold text-primary">
            {text.hostedAccount}
          </a>
        )}
        {mode === 'unlock' && client.snapshot().status === 'account-paused' && (
          <p role="status">
            The browser account changed. Unlock the existing Vault profile to work offline. Sync is paused.
          </p>
        )}
        {setupAccount && <p className="break-all font-semibold">{setupAccount}</p>}
        {help[mode] && <p className="text-muted-foreground">{help[mode]}</p>}
      </StepHeading>
      {!needsApproval && (
        <form
          autoComplete="off"
          className="grid gap-4"
          onChange={reset}
          onSubmit={(event) => {
            event.preventDefault();
            if (mode === 'import' && !file) return;
            const form = event.currentTarget;
            const data = new FormData(form);
            const password = useDevice ? null : String(data.get('password'));
            const code = String(data.get('code') ?? '').trim();
            if (recovering && !code.startsWith('RV1-')) return field.reject(form, 'code', text.invalidRecovery);
            if (creating && !useDevice && password !== data.get('confirm'))
              return field.reject(form, 'confirm', text.mismatch);
            run(async () => {
              if (mode === 'create') onCode(await client.create(password));
              else if (mode === 'unlock') await (password === null ? client.unlockDevice() : client.unlock(password));
              else if (mode === 'recover') await client.recover(code, password);
              else if (file) {
                if (useRecovery) await client.importBackup(file, code, password);
                else if (password !== null) await client.importBackup(file, password);
              }
            });
          }}
        >
          {mode === 'import' && chooser}
          {(mode !== 'import' || file) && (
            <>
              {mode === 'import' && (
                <Label className="ui-touch-target">
                  <Checkbox
                    checked={useRecovery}
                    onCheckedChange={(next) => {
                      reset();
                      setUseRecovery(next);
                    }}
                    disabled={pending}
                  />
                  {text.useRecovery}
                </Label>
              )}
              {recovering && (
                <Field
                  label={text.recovery}
                  name="code"
                  type="password"
                  hint={text.whichCode}
                  problem={field.problem('code')}
                  required
                />
              )}
              {creating && useDevice && !setupAccount && (
                <p className="text-sm text-muted-foreground">{text.deviceProtectionHelp}</p>
              )}
              {!useDevice && (
                <Field
                  key={String(useRecovery)}
                  label={creating ? text.newPassword : text.password}
                  name="password"
                  type="password"
                  autoComplete={creating ? 'new-password' : 'off'}
                  hint={creating ? (supportsDeviceLock ? text.passwordAdvice : text.passwordOnly) : undefined}
                  minLength={creating ? 12 : 1}
                  required
                />
              )}
              {creating && !useDevice && (
                <Field
                  label={text.confirmPassword}
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  problem={field.problem('confirm')}
                  required
                />
              )}
              {!setupAccount &&
                (mode === 'create' || mode === 'import') &&
                !isTauri() &&
                import.meta.env.MODE !== 'extension' && (
                  <p className="text-xs text-muted-foreground">{text.privateWindow}</p>
                )}
              <Failure
                message={
                  mode === 'import' && error
                    ? (useRecovery
                        ? 'Check the RV1 code for this backup and your new unlock method.'
                        : 'Check the backup or master password used at export. Independent profiles also accept RV1.') +
                      ' Keep the original file. If the backup is incomplete, try another copy.'
                    : error
                }
              />
              {mode === 'import' && pending && (
                <p role="status">Verifying and restoring the backup. Keep Vault open.</p>
              )}
              <Button type="submit" size="lg" className="ui-touch-target" disabled={pending}>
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
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    reset();
                    setSeparate(!separate);
                  }}
                >
                  {useDevice ? text.separate : text.deviceLock}
                </Button>
              )}
            </>
          )}
        </form>
      )}
      {mode === 'create' && setupAccount ? (
        <Button variant="ghost" disabled={pending} onClick={() => run(() => client.switchProfile('managed'))}>
          Back to account vaults
        </Button>
      ) : mode === 'create' ? (
        <Button variant="outline" disabled={pending} onClick={() => run(() => client.switchProfile('managed'))}>
          Open account vaults
        </Button>
      ) : mode === 'unlock' ? (
        <div className="flex flex-wrap justify-center gap-2">
          {trusted && refreshServer && (
            <Button
              variant="outline"
              disabled={pending}
              autoFocus={previous === 'trusted'}
              onClick={() => go('trusted')}
            >
              {words.own}
            </Button>
          )}
          {assistServer && (
            <Button variant="outline" disabled={pending} autoFocus={previous === 'assist'} onClick={() => go('assist')}>
              {words.ask}
            </Button>
          )}
          {refreshServer && passwordProtected && (
            <Button
              variant="outline"
              className="ui-control whitespace-normal"
              disabled={pending}
              autoFocus={previous === 'refresh'}
              onClick={() => go('refresh')}
            >
              {text.refreshPassword}
            </Button>
          )}
          <Button variant="outline" disabled={pending} onClick={() => run(() => client.switchProfile('managed'))}>
            Open account vaults
          </Button>
          <Button variant="ghost" disabled={pending} autoFocus={previous === 'recover'} onClick={() => go('recover')}>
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
