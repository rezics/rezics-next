import { ImportFileField } from '../../features/import-review/file-field';
import { useImportFileReader } from '../personal-list-import/file-reader';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useRef, useState } from 'react';
import { ImportDetails, ImportUploadPanel } from '../personal-list-import/presentation';
import { m } from '../../paraglide/messages.js';
import { BANGUMI_FORMAT, BANGUMI_ROWS, BANGUMI_UPLOAD_BYTES } from './contract';
import { BangumiAction } from './controls';
import { Input } from '@rezics/ui/shadcn/input';

export function BangumiUploadForm({
  busy,
  disabled,
  onUpload,
  onEdit,
  onReopen,
}: {
  busy: boolean;
  disabled?: boolean;
  onEdit?: () => void;
  onUpload: (upload: string) => void;
  onReopen?: (uploadId: string) => void;
}) {
  const retainedIdInput = useId();
  const [retainedId, setRetainedId] = useState('');
  const formatId = useId();
  const attestId = useId();
  const input = useRef<HTMLInputElement>(null);
  const { edit, read, readFailed } = useImportFileReader(onEdit);
  async function submit() {
    if (busy || disabled) return;
    edit();
    const file = input.current?.files?.[0];
    if (!file) return;
    if (file.size > BANGUMI_UPLOAD_BYTES) {
      onUpload('');
      return;
    }
    await read(file, onUpload);
  }
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="max-w-prose space-y-2">
        <p>{m.library_bangumi_intro()}</p>
        <p id={attestId} className="text-sm text-muted-foreground">
          {m.library_bangumi_attestation()}
        </p>
      </div>
      <ImportDetails>
        <p>{m.library_bangumi_not_official()}</p>
        <p>{m.library_bangumi_not_account()}</p>
        <p id={formatId} className="text-sm text-muted-foreground">
          {m.library_bangumi_format({ format: BANGUMI_FORMAT })}
        </p>
      </ImportDetails>
      <ImportUploadPanel
        action={
          <BangumiAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
            {busy ? m.library_bangumi_uploading() : m.library_bangumi_upload()}
          </BangumiAction>
        }
      >
        <ImportFileField
          label={m.library_bangumi_file_label()}
          guidance={m.library_bangumi_guidance({ size: Math.floor(BANGUMI_UPLOAD_BYTES / 1024), rows: BANGUMI_ROWS })}
          ref={input}
          onChange={edit}
          accept="application/json,.json"
          aria-describedby={`${attestId} ${formatId}`}
          disabled={busy || disabled}
          error={readFailed ? m.library_vndb_file_read_error() : undefined}
        />
      </ImportUploadPanel>
      {onReopen ? (
        <ImportDetails title={m.library_import_retained()}>
          <p>{m.library_import_reopen_help()}</p>
          <Field>
            <FieldLabel htmlFor={retainedIdInput}>{m.library_anilist_retained_id()}</FieldLabel>
            <Input
              id={retainedIdInput}
              className="w-full"
              value={retainedId}
              disabled={busy || disabled}
              autoComplete="off"
              onChange={(event) => setRetainedId(event.target.value)}
            />
            <BangumiAction
              type="button"
              disabled={busy || disabled || !retainedId}
              onClick={() => onReopen(retainedId)}
            >
              {m.library_anilist_reopen()}
            </BangumiAction>
          </Field>
        </ImportDetails>
      ) : null}
    </form>
  );
}
