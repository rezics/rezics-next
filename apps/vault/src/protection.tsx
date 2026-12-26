import { useState } from 'react';
import type { State } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { FormSection } from '@rezics/ui/form-layout';
import { CopyButton, Failure, Field, Prompt, useTask, useClient } from './ui';

export function ProtectionSwitch({ state }: { state: State }) {
  const client = useClient();
  const { error, run, pending } = useTask();
  if (state.delegation) return null;
  const managed = state.managed;
  return (
    <div className="grid gap-2 text-sm">
      <h3 className="font-semibold">{managed ? 'Account recovery' : 'Independent protection'}</h3>
      {state.pairedAccount && <bdi className="break-all font-semibold">{state.pairedAccount}</bdi>}
      <p>
        {managed
          ? 'REZICS can recover this profile after account verification. For secrets only you can recover, open a separate independent profile.'
          : 'REZICS cannot recover these vaults. Keep your recovery code or an enrolled device available.'}
      </p>
      <p className="text-muted-foreground">Switching locks this profile. Vaults, shares and backups stay separate.</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => run(() => client.switchProfile(managed ? 'independent' : 'managed'))}
        >
          {managed ? 'Open independent vaults' : 'Open account vaults'}
        </Button>
        {state.selection && state.selection !== 'local' && (
          <Button variant="ghost" disabled={pending} onClick={() => run(() => client.switchProfile('local'))}>
            Use local profile
          </Button>
        )}
      </div>
      <Failure message={error} />
    </div>
  );
}

export function ManagedProtection({ state }: { state: State }) {
  const client = useClient();
  const { error, pending, run, clearError } = useTask();
  const [mode, choose] = useState<'backup' | 'destroy'>();
  const [code, show] = useState('');
  function close() {
    choose(undefined);
    clearError();
    show('');
  }
  return (
    <FormSection title="Protection on this device">
      <p className="text-sm">
        {state.sessionLock
          ? 'Your screen lock opens this copy and verifies website requests while this device is signed in. Disconnecting removes this access.'
          : state.deviceLock
            ? 'Device unlock is available offline.'
            : state.archivePassword
              ? 'Your backup password also opens this local copy offline.'
              : 'Use a backup password to open this local copy and exported backups offline.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {(!state.deviceLock || state.sessionLock) && state.supportsDeviceLock && (
          <Button variant="outline" disabled={pending} onClick={() => run(() => client.useDeviceLock('', ''))}>
            {state.sessionLock ? 'Keep device unlock after disconnecting' : 'Enable device unlock'}
          </Button>
        )}
        <Button variant="outline" onClick={() => choose('backup')}>
          {state.archivePassword ? 'Change backup password' : 'Set backup password'}
        </Button>
        {state.personal && state.vaults.some((view) => view.directory.id === state.personal) && (
          <Button variant="outline" onClick={() => choose('destroy')}>
            Save destruction code
          </Button>
        )}
      </div>
      {!mode && <Failure message={error} />}
      {mode === 'destroy' && (
        <Prompt
          title="Personal destruction code"
          close={close}
          description="This code authorizes permanent deletion. It stays on the installation that created Personal. Save it separately before removing local data."
        >
          {code ? (
            <div className="grid gap-2">
              <code className="break-all select-all">{code}</code>
              <CopyButton label="Destruction code" value={code} />
            </div>
          ) : (
            <Button disabled={pending} onClick={() => run(async () => show(await client.personalDestruction()))}>
              Reveal code
            </Button>
          )}
          <Failure message={error} />
        </Prompt>
      )}
      {mode === 'backup' && (
        <Prompt
          title="Backup password"
          close={close}
          description="This password opens this local copy and new backups offline. Earlier backups still need their original password. Account recovery stays on."
        >
          <form
            className="grid gap-4"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              run(async () => {
                const password = String(data.get('password'));
                if (password !== data.get('confirm')) throw Error('The passwords do not match.');
                await client.setArchivePassword(password);
                close();
              });
            }}
          >
            <Field
              name="password"
              type="password"
              label="New backup password"
              minLength={12}
              hint="Use at least 12 characters."
              required
            />
            <Field name="confirm" type="password" label="Repeat backup password" minLength={12} required />
            <Failure message={error} />
            <Button type="submit" disabled={pending}>
              Save backup password
            </Button>
          </form>
        </Prompt>
      )}
    </FormSection>
  );
}
