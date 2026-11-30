import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { VndbAction } from './controls';
import { ImportFileInput, ImportUploadPanel } from './presentation';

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
  const inputId = useId();
  const helpId = useId();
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
          <VndbAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
            {busy ? m.library_vndb_uploading() : m.library_vndb_upload()}
          </VndbAction>
        }
      >
        <Field>
          <FieldLabel htmlFor={inputId} className="items-center">
            {m.library_vndb_file_label()}
          </FieldLabel>
          <ImportFileInput
            ref={input}
            id={inputId}
            onChange={edit}
            accept="application/xml,text/xml,.xml"
            aria-describedby={helpId}
            disabled={busy || disabled}
          />
          <p id={helpId} className="text-sm text-muted-foreground">
            {m.library_vndb_bounds()}
          </p>
        </Field>
      </ImportUploadPanel>
    </form>
  );
}
