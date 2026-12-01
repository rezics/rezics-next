import { ImportFileField } from '../../features/import-review/file-field';
import { useImportFileReader } from '../personal-list-import/file-reader';
import { ImportDetails, ImportUploadPanel } from '../personal-list-import/presentation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ANILIST_ROWS, ANILIST_SCORE_FORMATS, ANILIST_UPLOAD_BYTES, type AniListScoreFormat } from './contract';
import { AniListAction } from './controls';
import { aniListScoreFormatLabel } from './meaning';
import { Input } from '@rezics/ui/shadcn/input';

export function AniListUploadForm({
  busy,
  disabled,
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
  const { edit, read, readFailed } = useImportFileReader(onEdit);
  const [scoreFormat, setScoreFormat] = useState<AniListScoreFormat | ''>('');
  const [retainedId, setRetainedId] = useState('');
  const retainedIdInput = useId();
  async function submit() {
    if (busy || disabled) return;
    edit();
    const file = input.current?.files?.[0];
    if (!file) {
      onUpload('', null);
      return;
    }
    if (file.size > ANILIST_UPLOAD_BYTES) {
      onUpload('', null);
      return;
    }
    await read(file, (contents) => onUpload(contents, scoreFormat || null));
  }
  const scoreFormatOptions = [
    { value: null, label: aniListScoreFormatLabel(null) },
    ...ANILIST_SCORE_FORMATS.map((format) => ({ value: format, label: aniListScoreFormatLabel(format) })),
  ];
  return (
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
      <ImportDetails>
        <p>{m.library_anilist_whose_upload()}</p>
        <p>{m.library_anilist_not_official()}</p>
        <p>{m.library_anilist_not_account()}</p>
        <p id={formatId} className="text-sm text-muted-foreground">
          {m.library_anilist_dialect()}
        </p>
      </ImportDetails>
      <ImportUploadPanel
        action={
          <AniListAction type="submit" size="lg" disabled={busy || disabled} aria-busy={busy}>
            {busy ? m.library_anilist_uploading() : m.library_anilist_upload()}
          </AniListAction>
        }
      >
        <Field>
          <FieldLabel id={`${scoreId}-label`} htmlFor={scoreId} className="items-center">
            {m.library_anilist_score_format()}
          </FieldLabel>
          <Select<string, false>
            items={scoreFormatOptions}
            disabled={busy || disabled}
            value={scoreFormat || null}
            onValueChange={(value) => {
              edit();
              setScoreFormat((value ?? '') as AniListScoreFormat | '');
            }}
          >
            <SelectTrigger
              id={scoreId}
              aria-labelledby={`${scoreId}-label`}
              {...{ 'data-anilist-score-format': true }}
              className="w-full max-w-full sm:max-w-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {scoreFormatOptions.map(({ value, label, ...itemProps }) => (
                  <SelectItem key={value ?? ''} value={value} {...itemProps}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <ImportFileField
          label={m.library_anilist_file_label()}
          guidance={m.library_anilist_guidance({ size: Math.floor(ANILIST_UPLOAD_BYTES / 1024), rows: ANILIST_ROWS })}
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
              onChange={(event) => setRetainedId(event.target.value)}
            />
            <AniListAction
              type="button"
              disabled={busy || disabled || !retainedId}
              onClick={() => onReopen(retainedId)}
            >
              {m.library_anilist_reopen()}
            </AniListAction>
          </Field>
        </ImportDetails>
      ) : null}
    </form>
  );
}
