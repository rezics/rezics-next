import { useLayoutEffect, useState } from 'react';
import { Download, FileCheck2 } from 'lucide-react';
import type { BackupCheck, State } from '@rezics/vault';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { downloadBackup } from './download';
import { useBackupFile } from './backup-file';
import { text } from './messages';
import { Failure, Prompt, useClient, useTask } from './ui';
import { ProfileIdentity } from './vault-profile';

function recovery(password: boolean, managed?: boolean) {
  if (managed)
    return 'To restore offline, enter the backup password used for this export. Account recovery does not unlock the file.';
  return password
    ? 'Keep the RV1 recovery code or the master password used at export separate from the file.'
    : 'You need the RV1 recovery code to restore this copy. Keep it separate from the file.';
}

function CheckBackup({ state, close }: { state: State; close: () => void }) {
  const client = useClient();
  const [closing, setClosing] = useState(false);
  const { file, chooser } = useBackupFile(closing);
  const [attempt, retry] = useState(0);
  const [answer, show] = useState<{ file: File; attempt: number; result?: BackupCheck; error?: string }>();
  const current = answer && answer.file === file && answer.attempt === attempt ? answer : undefined;
  const result = current?.result;
  useLayoutEffect(() => {
    if (!file || closing) return;
    const read = new AbortController();
    let finished = false;
    void client.checkBackup(file, read.signal).then(
      (result) => {
        finished = true;
        if (!read.signal.aborted) show({ file, attempt, result });
      },
      (error: unknown) => {
        finished = true;
        if (!read.signal.aborted)
          show({ file, attempt, error: (error instanceof Error && error.message) || text.failure });
      },
    );
    return () => {
      if (!finished) read.abort();
    };
  }, [client, file, attempt, closing]);

  return (
    <Prompt
      title="Check backup"
      description="Choose a file to check it offline against your unlocked profile. Nothing will be imported or changed."
      close={close}
      onClosing={() => setClosing(true)}
    >
      <div className="grid min-w-0 gap-4" onChange={() => show(undefined)}>
        <ProfileIdentity state={state} />
        {chooser}
        {file && !current && !closing && <p role="status">Checking backup…</p>}
        {result && (
          <div role="status" className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
            <strong>Backup verified for this profile</strong>
            <p>
              {result.vaults === 1 ? '1 vault' : result.vaults.toLocaleString() + ' vaults'} in this file.
              {result.isolatedEdits && ' Includes separate unsent edits.'}
            </p>
            <p>{recovery(result.passwordProtected, state.managed)}</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          This checks file integrity. It can’t tell you whether your latest edits are included or whether your password
          or code works. Test a restore on an empty installation before removing your only copy.
        </p>
        <Failure message={current?.error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            {result ? 'Done' : 'Cancel'}
          </Button>
          {current?.error && (
            <Button type="button" disabled={closing} onClick={() => retry((value) => value + 1)}>
              Check again
            </Button>
          )}
        </div>
      </div>
    </Prompt>
  );
}

export function PortableBackup({ state }: { state: State }) {
  const client = useClient();
  const { pending, run, error } = useTask();
  const [checking, check] = useState<{ profile: State['profileId']; client: typeof client }>();
  if (checking && (checking.profile !== state.profileId || checking.client !== client)) check(undefined);
  const [notice, setNotice] = useState<string>();
  const localCodes = state.vaults.some((view) => view.heads.some((entry) => !entry.deleted && entry.value.localOtp));
  return (
    <FormSection id="portable-backup" tabIndex={-1} title={text.backup} description={text.backupDetail}>
      <ProfileIdentity state={state} />
      <div className="grid gap-2 text-sm">
        <p>{recovery(state.passwordProtected, state.managed)}</p>
        {localCodes && (
          <p className="font-medium">
            Device-only setup keys are in use. Arrange another sign-in method before losing access to this device.
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            run(async () => {
              setNotice(undefined);
              setNotice(await downloadBackup(client.backup()));
            })
          }
        >
          <Download />
          {pending ? 'Exporting…' : text.export}
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => check({ profile: state.profileId, client })}>
          <FileCheck2 />
          Check backup
        </Button>
      </div>
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <Failure message={error} />
      <p className="text-sm text-muted-foreground">
        Keep an earlier copy until you check the new file. On an empty installation choose{' '}
        <strong>Import backup</strong> to restore offline.
      </p>
      {checking && <CheckBackup state={state} close={() => check(undefined)} />}
    </FormSection>
  );
}
