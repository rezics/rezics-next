import { ImportFileField } from '../../features/import-review/file-field';
import { useImportFileReader } from '../personal-list-import/file-reader';
import { ImportUploadPanel } from '../personal-list-import/presentation';
import { useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { MAL_ROWS, MAL_UPLOAD_BYTES, MAL_UPLOADS } from './contract';
import { ImportAction } from '../../features/import-review/controls';

export function MalUploadForm({
  busy,
  disabled,
  onUpload,
}: {
  busy: boolean;
  disabled?: boolean;
  onUpload: (xml: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { edit, read, readFailed } = useImportFileReader();
  async function submit() {
    if (busy || disabled) return;
    edit();
    const file = input.current?.files?.[0];
    if (!file) return;
    if (file.size > MAL_UPLOAD_BYTES) {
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
      <p className="max-w-prose">{m.library_mal_intro()}</p>
      <ImportUploadPanel
        action={
          <ImportAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
            {busy ? m.library_mal_uploading() : m.library_mal_upload()}
          </ImportAction>
        }
      >
        <ImportFileField
          label={m.library_mal_file_label()}
          guidance={m.library_mal_guidance({
            size: MAL_UPLOAD_BYTES / (1024 * 1024),
            rows: MAL_ROWS,
            uploads: MAL_UPLOADS,
          })}
          ref={input}
          onChange={edit}
          accept=".xml,text/xml,application/xml"
          disabled={busy || disabled}
          error={readFailed ? m.library_vndb_file_read_error() : undefined}
        />
      </ImportUploadPanel>
    </form>
  );
}
