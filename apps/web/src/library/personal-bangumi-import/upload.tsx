import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useRef, useState } from 'react';
import { ImportDetails, ImportFileInput, ImportUploadPanel } from '../personal-list-import/presentation';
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
  const inputId = useId();
  const helpId = useId();
  const formatId = useId();
  const attestId = useId();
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
    if (file.size > BANGUMI_UPLOAD_BYTES) {
      onUpload('');
      return;
    }
    const upload = await file.text();
    if (token === revision.current) onUpload(upload);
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
        <p id={helpId} className="text-sm text-muted-foreground">
          {m.library_bangumi_guidance({ size: Math.floor(BANGUMI_UPLOAD_BYTES / 1024), rows: BANGUMI_ROWS })}
        </p>
      </ImportDetails>
      <ImportUploadPanel
        action={
          <BangumiAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
            {busy ? m.library_bangumi_uploading() : m.library_bangumi_upload()}
          </BangumiAction>
        }
      >
        <Field>
          <FieldLabel htmlFor={inputId} className="items-center">
            {m.library_bangumi_file_label()}
          </FieldLabel>
          <ImportFileInput
            ref={input}
            id={inputId}
            onChange={edit}
            accept="application/json,.json"
            aria-describedby={`${attestId} ${formatId} ${helpId}`}
            disabled={busy || disabled}
          />
        </Field>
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
