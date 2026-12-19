import { useCallback, useState, type ReactNode } from 'react';
import { ArrowLeft, Cloud, FileUp, LockKeyhole } from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { Brand, Failure, Field, useClient, useTask, Value } from './ui';
import { SignIn } from './sign-in';
import { text } from './messages';

export function Center({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-8 px-6 py-12">
      <Brand />
      {children}
    </main>
  );
}

export function SaveCode({ code, recovery, done }: { code: string; recovery: boolean; done: () => void }) {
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
        <Button onClick={done}>{text.kept}</Button>
      </FormSection>
    </Center>
  );
}

export function Gate({
  existing,
  refreshServer,
  onCode,
}: {
  existing: boolean;
  refreshServer?: string;
  onCode: (code: string) => void;
}) {
  const client = useClient();
  const [mode, setMode] = useState<'create' | 'unlock' | 'recover' | 'import' | 'connect'>(
    existing ? 'unlock' : 'create',
  );
  const [useRecovery, setUseRecovery] = useState(false);
  const back = useCallback(() => setMode(existing ? 'unlock' : 'create'), [existing]);
  const { pending, error, run } = useTask();
  if (mode === 'connect')
    return (
      <Center>
        <SignIn headingLevel={1} done={back} server={refreshServer} refresh={existing} />
      </Center>
    );
  const creating = mode === 'create' || mode === 'recover';
  const title = { create: text.welcome, unlock: text.locked, import: text.import, recover: text.recover };
  const labels = { create: text.create, unlock: text.unlock, import: text.import, recover: text.recover };
  return (
    <Center>
      <div className="grid gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{title[mode]}</h1>
        {mode === 'create' && <p className="text-muted-foreground">{text.welcomeDetail}</p>}
        {!existing && !isTauri() && import.meta.env.MODE !== 'extension' && (
          <p className="text-xs text-muted-foreground">{text.privateWindow}</p>
        )}
      </div>
      <form
        key={mode}
        autoComplete="off"
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const password = String(data.get('password'));
          run(async () => {
            if (creating && password !== data.get('confirm')) throw Error(text.mismatch);
            if (mode === 'create') onCode(await client.create(password));
            else if (mode === 'unlock') await client.unlock(password);
            else if (mode === 'recover') await client.recover(String(data.get('code')).trim(), password);
            else await client.importBackup(await (data.get('file') as File).text(), password, useRecovery);
          });
        }}
      >
        {mode === 'import' && (
          <>
            <Field type="file" label={text.backup} name="file" required />
            <Label className="ui-touch-target">
              <Checkbox checked={useRecovery} onCheckedChange={setUseRecovery} />
              {text.useRecovery}
            </Label>
          </>
        )}
        {mode === 'recover' && <Field label={text.recovery} name="code" type="password" required />}
        <Field
          key={String(useRecovery)}
          label={creating ? text.newPassword : mode === 'import' && useRecovery ? text.recovery : text.password}
          name="password"
          type="password"
          autoComplete={creating ? 'new-password' : 'off'}
          minLength={creating ? 12 : 1}
          required
        />
        {creating && (
          <>
            <p className="text-xs text-muted-foreground">{text.passwordAdvice}</p>
            <Field label={text.confirmPassword} name="confirm" type="password" autoComplete="new-password" required />
          </>
        )}
        <Failure message={error} />
        <Button type="submit" size="lg" disabled={pending}>
          <LockKeyhole />
          {labels[mode]}
        </Button>
      </form>
      <div className="flex flex-wrap justify-center gap-2">
        {mode === 'create' ? (
          <>
            <Button variant="outline" disabled={pending} onClick={() => setMode('import')}>
              <FileUp />
              {text.import}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setMode('connect')}>
              <Cloud />
              {text.connect}
            </Button>
          </>
        ) : mode === 'unlock' ? (
          <>
            {refreshServer && (
              <Button
                variant="outline"
                className="ui-control whitespace-normal"
                disabled={pending}
                onClick={() => setMode('connect')}
              >
                {text.refreshPassword}
              </Button>
            )}
            <Button variant="ghost" disabled={pending} onClick={() => setMode('recover')}>
              {text.useRecovery}
            </Button>
          </>
        ) : (
          <Button variant="ghost" disabled={pending} onClick={back}>
            <ArrowLeft />
            {text.back}
          </Button>
        )}
      </div>
    </Center>
  );
}
