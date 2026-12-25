import { useEffect, useState } from 'react';
import { text } from './messages';
import { Field, useClient } from './ui';

const issues = {
  empty: 'This file is empty. Choose another copy or export the backup again.',
  format: 'Choose an encrypted Vault backup. This file does not match the backup format.',
  incomplete: 'This backup looks incomplete. Finish downloading it or choose another copy.',
};

export function useBackupFile(pending: boolean) {
  const client = useClient();
  const [selection, select] = useState<{ file?: File }>({});
  const [result, finish] = useState<{ selection: typeof selection; problem?: string }>();
  useEffect(() => {
    const { file } = selection;
    if (!file) return;
    let current = true;
    void client.backupIssue(file).then(
      (issue) => {
        if (current) finish({ selection, problem: issue && issues[issue] });
      },
      () => {
        if (current)
          finish({ selection, problem: 'Vault couldn’t read this file. Save a local copy and select it again.' });
      },
    );
    return () => {
      current = false;
    };
  }, [selection, client]);
  const checking = !!selection.file && result?.selection !== selection;
  const problem = result?.selection === selection ? result.problem : undefined;
  return {
    file: checking || problem ? undefined : selection.file,
    chooser: (
      <>
        <Field
          // Android offers camera capture for unrestricted inputs. Some document
          // providers report the exported JSON as generic binary data.
          type="file"
          accept=".json,application/json,application/octet-stream"
          label={text.backup}
          name="backup"
          disabled={pending}
          required
          problem={problem}
          onChange={(event) => select({ file: event.currentTarget.files?.[0] })}
        />
        {checking && <p role="status">Reading file format…</p>}
      </>
    ),
  };
}
