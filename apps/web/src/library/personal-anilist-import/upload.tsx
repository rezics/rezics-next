import { ImportFileField } from '../../features/import-review/file-field';
import { useImportFileReader } from '../personal-list-import/file-reader';
import { ImportDetails, ImportUploadPanel } from '../personal-list-import/presentation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import {
  ANILIST_ROWS,
  ANILIST_SCORE_FORMATS,
  ANILIST_UPLOAD_BYTES,
  isScoreFormat,
  type AniListScoreFormat,
} from './contract';
import { ImportAction } from '../../features/import-review/controls';
import { aniListScoreFormatLabel } from './meaning';
import { ImportRetainedUpload } from '../personal-list-import/retained-upload';

export function AniListUploadForm({
  busy,
  disabled = false,
  onUpload,
  onEdit,
  onReopen,
}: {
  busy: boolean;
  disabled?: boolean;
  onEdit?: () => void;
  onUpload: (upload: string, scoreFormat: AniListScoreFormat | null) => void;
  onReopen?: (importId: string) => void;
}) {
  const formatId = useId();
  const attestId = useId();
  const scoreId = useId();
  const input = useRef<HTMLInputElement>(null);
  const { edit, read, failure } = useImportFileReader(ANILIST_UPLOAD_BYTES, m.library_anilist_too_large(), onEdit);
  const [scoreFormat, setScoreFormat] = useState<AniListScoreFormat | ''>('');
  async function submit() {
    if (busy || disabled) return;
    edit();
    const file = input.current?.files?.[0];
    await read(file, (contents) => onUpload(contents, scoreFormat || null));
  }
  const scoreFormatOptions = [
    { value: null, label: aniListScoreFormatLabel(null) },
    ...ANILIST_SCORE_FORMATS.map((format) => ({ value: format, label: aniListScoreFormatLabel(format) })),
  ];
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
          <p>{m.library_anilist_intro()}</p>
          <p id={attestId} className="text-sm text-muted-foreground">
            {m.library_anilist_attestation()}
          </p>
        </div>
        <ImportUploadPanel
          action={
            <ImportAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
              {busy ? m.library_anilist_uploading() : m.library_anilist_upload()}
            </ImportAction>
          }
        >
          <ImportFileField
            label={m.library_anilist_file_label()}
            guidance={m.library_anilist_guidance({ size: Math.floor(ANILIST_UPLOAD_BYTES / 1024), rows: ANILIST_ROWS })}
            ref={input}
            onChange={edit}
            accept="application/json,.json"
            aria-describedby={`${attestId} ${formatId}`}
            disabled={busy || disabled}
            aria-required
            {...(failure ? { error: failure } : {})}
          />
          <Field>
            <FieldLabel id={`${scoreId}-label`} htmlFor={scoreId} className="items-center">
              {m.library_anilist_score_format()}
            </FieldLabel>
            <NativeSelect
              id={scoreId}
              data-anilist-score-format
              className="w-full max-w-full sm:max-w-xs"
              disabled={busy || disabled}
              value={scoreFormat}
              onChange={(event) => {
                const value = event.currentTarget.value;
                edit();
                setScoreFormat(isScoreFormat(value) ? value : '');
              }}
            >
              {scoreFormatOptions.map(({ value, label }) => (
                <NativeSelectOption key={value ?? ''} value={value ?? ''}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </ImportUploadPanel>
        <ImportDetails>
          <p>{m.library_anilist_whose_upload()}</p>
          <p>{m.library_anilist_not_official()}</p>
          <p>{m.library_anilist_not_account()}</p>
          <p id={formatId} className="text-sm text-muted-foreground">
            {m.library_anilist_dialect()}
          </p>
        </ImportDetails>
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
