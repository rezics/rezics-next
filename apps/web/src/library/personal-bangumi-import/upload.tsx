import { ImportFileField } from '../../features/import-review/file-field';
import { useImportFileReader } from '../personal-list-import/file-reader';
import { useId, useRef } from 'react';
import { ImportDetails, ImportUploadPanel } from '../personal-list-import/presentation';
import { m } from '../../paraglide/messages.js';
import { BANGUMI_FORMAT, BANGUMI_ROWS, BANGUMI_UPLOAD_BYTES } from './contract';
import { ImportAction } from '../../features/import-review/controls';
import { ImportRetainedUpload } from '../personal-list-import/retained-upload';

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
    <>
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
            <ImportAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
              {busy ? m.library_bangumi_uploading() : m.library_bangumi_upload()}
            </ImportAction>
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
      </form>
      {onReopen ? (
        <ImportRetainedUpload
          label={m.library_anilist_retained_id()}
          action={m.library_anilist_reopen()}
          disabled={busy || disabled}
          onOpen={onReopen}
        />
      ) : null}
    </>
  );
}
