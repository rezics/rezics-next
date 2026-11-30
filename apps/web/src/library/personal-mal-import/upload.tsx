import { ImportDetails, ImportFileInput, ImportUploadPanel } from '../personal-list-import/presentation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { MAL_ROWS, MAL_UPLOAD_BYTES, MAL_UPLOADS } from './contract';
import { MalAction } from './controls';
import { Input } from '@rezics/ui/shadcn/input';

export function MalUploadForm({
  busy,
  disabled,
  onUpload,
}: {
  busy: boolean;
  disabled?: boolean;
  onUpload: (xml: string) => void;
}) {
  const inputId = useId();
  const helpId = useId();
  const input = useRef<HTMLInputElement>(null);
  async function submit() {
    const file = input.current?.files?.[0];
    if (!file) return;
    if (file.size > MAL_UPLOAD_BYTES) {
      onUpload('');
      return;
    }
    onUpload(await file.text());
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
          <MalAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
            {busy ? m.library_mal_uploading() : m.library_mal_upload()}
          </MalAction>
        }
      >
        <Field>
          <FieldLabel htmlFor={inputId} className="items-center">
            {m.library_mal_file_label()}
          </FieldLabel>
          <ImportFileInput
            ref={input}
            id={inputId}
            accept=".xml,text/xml,application/xml"
            aria-describedby={helpId}
            disabled={busy || disabled}
          />
          <p id={helpId} className="text-sm text-muted-foreground">
            {m.library_mal_guidance({ size: MAL_UPLOAD_BYTES / (1024 * 1024), rows: MAL_ROWS, uploads: MAL_UPLOADS })}
          </p>
        </Field>
      </ImportUploadPanel>
    </form>
  );
}

/** Reopen finite native evidence without another file or provider request. The handle stays private. */
export function MalRetainedUpload({ busy, onOpen }: { busy: boolean; onOpen: (id: string) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return (
    <ImportDetails title={m.library_import_retained()}>
      <p>{m.library_import_reopen_help()}</p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (input.current?.reportValidity()) onOpen(input.current.value);
        }}
      >
        <label className="block" htmlFor={id}>
          {m.library_mal_label_upload_id()}
        </label>
        <Input
          ref={input}
          id={id}
          className="w-full min-w-0"
          required
          pattern="[0-9a-fA-F-]{36}"
          autoComplete="off"
          disabled={busy}
        />
        <MalAction type="submit" disabled={busy}>
          {m.library_mal_label_reopen()}
        </MalAction>
      </form>
    </ImportDetails>
  );
}
