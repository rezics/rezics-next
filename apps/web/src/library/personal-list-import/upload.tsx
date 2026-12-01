import { ImportFileField } from '../../features/import-review/file-field';
import { useEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { ImportAction } from '../../features/import-review/controls';
import { ImportUploadPanel } from './presentation';

export function VndbUploadForm({
  busy,
  disabled,
  onUpload,
  onEdit,
  onReadFailure,
}: {
  busy: boolean;
  disabled?: boolean;
  onEdit?: () => void;
  onUpload: (xml: string) => void;
  onReadFailure: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  useEffect(
    () => () => {
      revision.current += 1;
    },
    [],
  );
  function edit() {
    revision.current += 1;
    onEdit?.();
  }

  async function submit() {
    const token = ++revision.current;
    onEdit?.();
    const file = input.current?.files?.[0];
    if (!file) return;
    try {
      const xml = await file.text();
      if (token === revision.current) onUpload(xml);
    } catch {
      if (token === revision.current) onReadFailure();
    }
  }

  return (
    <form
      className="h-auto min-w-0 max-w-3xl space-y-4 [overflow-wrap:anywhere]"
      data-vndb-stage="upload"
      tabIndex={-1}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="max-w-prose space-y-2">
        <p>{m.library_vndb_intro()}</p>
        <p className="text-sm text-muted-foreground">{m.library_vndb_own_export()}</p>
      </div>
      <ImportUploadPanel
        action={
          <ImportAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
            {busy ? m.library_vndb_uploading() : m.library_vndb_upload()}
          </ImportAction>
        }
      >
        <ImportFileField
          label={m.library_vndb_file_label()}
          guidance={m.library_vndb_bounds()}
          ref={input}
          onChange={edit}
          accept="application/xml,text/xml,.xml"
          disabled={busy || disabled}
        />
      </ImportUploadPanel>
    </form>
  );
}
