import { useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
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

const selectClass = 'min-h-9 w-full min-w-0 rounded-md border bg-background px-2';

function optionLabel(candidate: GoodreadsCandidate, candidates: GoodreadsCandidate[]): string {
  const sameTitle = candidates.some((item) => item.id !== candidate.id && item.label === candidate.label);
  return sameTitle ? `${candidate.label} (${candidate.id})` : candidate.label;
}

export function GoodreadsReviewRow({
  row,
  busy,
  disposition,
  reviewed,
  onEdit,
  onChoose,
  onDisposition,
}: {
  row: GoodreadsRow;
  busy: boolean;
  disposition: GoodreadsDisposition | undefined;
  reviewed: boolean;
  onEdit: () => void;
  onChoose: (choice: GoodreadsChoice) => void;
  onDisposition: (value: Exclude<GoodreadsDisposition, 'applied'> | null) => void;
}) {
  const [targetId, setTargetId] = useState('');
  const [stateId, setStateId] = useState('');
  const id = useId();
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
      className="min-w-0 space-y-3 border-t border-border py-3 [overflow-wrap:anywhere]"
      aria-labelledby={`${id}-title`}
    >
      <div>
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
      </div>
      {matchNotice ? <p className="text-sm">{matchNotice}</p> : null}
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
              <label className="grid min-w-0 gap-1 text-sm">
                {m.library_goodreads_edition()}
                <select
                  className={selectClass}
                  disabled={busy}
                  value={targetId}
                  onChange={(event) => {
                    onEdit();
                    setTargetId(event.currentTarget.value);
                    setStateId('');
                  }}
                >
                  <option value="" disabled>
                    {m.library_goodreads_choose_edition()}
                  </option>
                  {row.candidates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {optionLabel(item, row.candidates)}
                    </option>
                  ))}
                </select>
              </label>
              {candidate && existingState === null ? (
                <label className="grid min-w-0 gap-1 text-sm">
                  {m.library_goodreads_state()}
                  <select
                    className={selectClass}
                    disabled={busy}
                    value={stateId}
                    onChange={(event) => {
                      onEdit();
                      setStateId(event.currentTarget.value);
                    }}
                  >
                    <option value="" disabled>
                      {m.library_goodreads_choose_state()}
                    </option>
                    {candidate.states.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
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
          {existingLabel ? <p className="text-sm">{m.library_goodreads_existing({ state: existingLabel })}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            {existingState ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => onDisposition('retained')}>
                {m.library_goodreads_keep_existing()}
              </Button>
            ) : null}
            {candidate && state && row.rowToken && existingState === null ? (
              <Button
                type="button"
                disabled={busy || reviewed}
                onClick={() =>
                  onChoose({
                    rowToken: row.rowToken!,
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
    </li>
  );
}
