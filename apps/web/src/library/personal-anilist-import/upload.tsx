import { ImportDetails, ImportFileInput, ImportUploadPanel } from '../personal-list-import/presentation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useEffect, useId, useRef, useState } from 'react';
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
  const inputId = useId();
  const helpId = useId();
  const formatId = useId();
  const attestId = useId();
  const scoreId = useId();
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
  const [scoreFormat, setScoreFormat] = useState<AniListScoreFormat | ''>('');
  const [retainedId, setRetainedId] = useState('');
  const retainedIdInput = useId();
  async function submit() {
    const token = ++revision.current;
    onEdit?.();
    const file = input.current?.files?.[0];
    if (!file) {
      onUpload('', null);
      return;
    }
    if (file.size > ANILIST_UPLOAD_BYTES) {
      onUpload('', null);
      return;
    }
    const upload = await file.text();
    if (token === revision.current) onUpload(upload, scoreFormat || null);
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
        <p id={helpId} className="text-sm text-muted-foreground">
          {m.library_anilist_guidance({ size: Math.floor(ANILIST_UPLOAD_BYTES / 1024), rows: ANILIST_ROWS })}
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
        <Field>
          <FieldLabel htmlFor={inputId} className="items-center">
            {m.library_anilist_file_label()}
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
