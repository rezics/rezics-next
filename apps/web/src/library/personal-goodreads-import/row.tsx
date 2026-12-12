import { useId, useState, type ReactNode } from 'react';
import { ImportAction as Button } from '../../features/import-review/controls';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import type { GoodreadsCandidate, GoodreadsRow } from './native';

export type GoodreadsChoice = {
  rowToken: string;
  targetId: string;
  state: string;
  editionLabel: string;
  stateLabel: string;
};

export type GoodreadsDisposition = 'skipped' | 'retained' | 'applied';

export function dispositionLabel(disposition: GoodreadsDisposition) {
  switch (disposition) {
    case 'applied':
      return m.library_goodreads_applied();
    case 'retained':
      return m.library_goodreads_retained();
    case 'skipped':
      return m.library_goodreads_skipped();
  }
}

function optionLabel(candidate: GoodreadsCandidate, candidates: GoodreadsCandidate[]): string {
  const sameTitle = candidates.some((item) => item.id !== candidate.id && item.label === candidate.label);
  return sameTitle ? `${candidate.label} (${candidate.id})` : candidate.label;
}

export function GoodreadsReviewRow({
  row,
  busy,
  disposition,
  reviewed,
  feedback,
  onEdit,
  onChoose,
  onDisposition,
}: {
  row: GoodreadsRow;
  busy: boolean;
  disposition: GoodreadsDisposition | undefined;
  reviewed: boolean;
  feedback: ReactNode;
  onEdit: () => void;
  onChoose: (choice: GoodreadsChoice) => void;
  onDisposition: (value: Exclude<GoodreadsDisposition, 'applied'> | null) => void;
}) {
  const [targetId, setTargetId] = useState('');
  const [stateId, setStateId] = useState('');
  const id = useId();
  const rowToken = row.rowToken;
  const candidate = row.candidates.find((item) => item.id === targetId);
  const state = candidate?.states.find((item) => item.id === stateId);
  const existingState = candidate?.existingState ?? null;
  const existingLabel = candidate?.states.find((item) => item.id === existingState)?.label ?? existingState;
  const matchNotice = {
    exact: null,
    multiple: m.library_goodreads_multiple(),
    unmatched: m.library_goodreads_unmatched(),
    duplicate: m.library_goodreads_duplicate(),
    incomplete: m.library_goodreads_incomplete(),
  }[row.match];
  return (
    <li
      className="grid min-w-0 items-start gap-3 py-5 [overflow-wrap:anywhere] md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8"
      aria-labelledby={`${id}-title`}
    >
      <div className="min-w-0 space-y-1">
        <h3 id={`${id}-title`} className="font-semibold">
          {row.title || m.library_goodreads_untitled()}
        </h3>
        {row.author ? <p className="text-sm text-muted-foreground">{row.author}</p> : null}
        {row.isbn13 || row.isbn ? (
          <p className="text-sm text-muted-foreground">
            {m.library_goodreads_isbn({ value: row.isbn13 || row.isbn || '' })}
          </p>
        ) : null}
        {row.exclusiveShelf ? (
          <p className="text-sm text-muted-foreground">{m.library_goodreads_shelf({ shelf: row.exclusiveShelf })}</p>
        ) : null}
        {matchNotice ? <p className="pt-1 text-sm font-medium">{matchNotice}</p> : null}
      </div>
      <div className="min-w-0 space-y-3">
        {disposition ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="status">{dispositionLabel(disposition)}</p>
            {disposition !== 'applied' ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => onDisposition(null)}>
                {m.library_goodreads_undo_choice()}
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            {row.candidates.length ? (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="grid min-w-0 gap-1 text-sm">
                  <label htmlFor={id + '-edition'}>{m.library_goodreads_edition()}</label>
                  <NativeSelect
                    id={id + '-edition'}
                    className="w-full min-w-0 max-w-full"
                    disabled={busy}
                    value={targetId}
                    onChange={(event) => {
                      onEdit();
                      setTargetId(event.currentTarget.value);
                      setStateId('');
                    }}
                  >
                    <NativeSelectOption value="" disabled>
                      {m.library_goodreads_choose_edition()}
                    </NativeSelectOption>
                    {row.candidates.map((item) => (
                      <NativeSelectOption key={item.id} value={item.id}>
                        {optionLabel(item, row.candidates)}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                {candidate && rowToken && existingState === null ? (
                  <div className="grid min-w-0 gap-1 text-sm">
                    <label htmlFor={id + '-state'}>{m.library_goodreads_state()}</label>
                    <NativeSelect
                      id={id + '-state'}
                      className="w-full min-w-0 max-w-full"
                      disabled={busy}
                      value={stateId}
                      onChange={(event) => {
                        onEdit();
                        setStateId(event.currentTarget.value);
                      }}
                    >
                      <NativeSelectOption value="" disabled>
                        {m.library_goodreads_choose_state()}
                      </NativeSelectOption>
                      {candidate.states.map((item) => (
                        <NativeSelectOption key={item.id} value={item.id}>
                          {item.label}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                ) : null}
                {candidate ? (
                  <div className="min-w-0 text-sm sm:col-span-2">
                    <p className="text-muted-foreground">{m.library_goodreads_edition_id({ id: candidate.id })}</p>
                    <a
                      className="underline underline-offset-4"
                      href={subjectHref(candidate, getLocale()).href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {m.content_edition_details()}
                    </a>
                  </div>
                ) : null}
              </div>
            ) : null}
            {feedback}
            {existingLabel ? <p className="text-sm">{m.library_goodreads_existing({ state: existingLabel })}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              {existingState ? (
                <Button type="button" variant="outline" disabled={busy} onClick={() => onDisposition('retained')}>
                  {m.library_goodreads_keep_existing()}
                </Button>
              ) : null}
              {candidate && state && rowToken && existingState === null ? (
                <Button
                  type="button"
                  disabled={busy || reviewed}
                  onClick={() =>
                    onChoose({
                      rowToken,
                      targetId: candidate.id,
                      state: state.id,
                      editionLabel: candidate.label,
                      stateLabel: state.label,
                    })
                  }
                >
                  {reviewed ? m.library_goodreads_reviewed() : m.library_goodreads_review_choice()}
                </Button>
              ) : null}
              <Button type="button" variant="ghost" disabled={busy} onClick={() => onDisposition('skipped')}>
                {m.library_goodreads_skip()}
              </Button>
            </div>
          </>
        )}
      </div>
    </li>
  );
}
