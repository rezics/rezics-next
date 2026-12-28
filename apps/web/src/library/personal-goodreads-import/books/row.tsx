import { useId, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identifierPreview } from '@rezics/ui/short-identifier';
import {
  bookChoice,
  selectBookFields,
  type BookConsent,
  type BookChoice,
  type BookMatch,
  type BookOutcome,
  type BookSourceRow,
} from '@rezics/client/book-transfer';
import { formatJournalDate, formatJournalAssessment } from '@rezics/progress';
import { ImportAction as Button } from '../../../features/import-review/controls';
import { getLocale } from '../../../paraglide/runtime.js';
import { ShellPathLink } from '../../../shell/path-link';
import { m } from '../../../paraglide/messages.js';
import { insightsHref } from '../../activity/statistics/reading-insights/address';
import { EditionOption, ReviewedEdition } from '../row';

export function needsCheck(receipt: BookOutcome | undefined) {
  return (
    !!receipt &&
    (receipt.entry === 'changed' ||
      receipt.history?.outcome === 'conflict' ||
      receipt.history?.outcome === 'refused' ||
      !!receipt.labels?.skipped.length ||
      !!receipt.labels?.issue)
  );
}

export function TransferRow({
  row,
  match,
  choice,
  receipt,
  editable,
  consent,
  occupied,
  onChange,
}: {
  row: BookSourceRow;
  match: BookMatch;
  choice: BookChoice | undefined;
  receipt: BookOutcome | undefined;
  editable: boolean;
  consent: BookConsent;
  occupied: Set<string>;
  onChange: (choice: BookChoice | null) => void;
}) {
  const id = useId();
  const [target, setTarget] = useState('');
  const candidate = match.candidates.find((value) => value.id === target);
  const peers = match.candidates.map((value) => value.id);
  const [state, setState] = useState('');
  const selected = bookChoice(match, target, candidate?.existingState ?? state);
  const reason = {
    unmatched: m.library_goodreads_unmatched(),
    incomplete: m.library_goodreads_incomplete(),
    multiple: m.library_goodreads_multiple(),
    duplicate: m.library_goodreads_duplicate(),
    exact: null,
  }[match.match];
  const projection = !editable && choice ? selectBookFields(row, choice, consent) : null;
  const details = editable ? row : projection?.journal;
  const labels = editable ? row.labels : (projection?.labels ?? []);
  const day = details
    ? [formatJournalDate(details.startDate), formatJournalDate(details.finishDate)].filter(Boolean).join(' – ')
    : '';
  const year =
    (receipt?.history?.outcome === 'verified' || receipt?.history?.outcome === 'present') && details?.finishDate?.year;
  return (
    <li
      aria-labelledby={id}
      className="grid min-w-0 items-start gap-3 py-4 wrap-anywhere md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8"
    >
      <div className="min-w-0 space-y-1 text-sm text-muted-foreground">
        <h3 id={id} className="text-base font-semibold text-foreground">
          {row.ordinal + 1} · <bdi>{row.title}</bdi>
        </h3>
        {row.author && (
          <p>
            <bdi>{row.author}</bdi>
          </p>
        )}
        <p>
          {[
            row.exclusiveShelf,
            day,
            details?.units != null
              ? details.units / 4 + '/5 → ' + formatJournalAssessment(details.units) + '/10'
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {(row.isbn || row.isbn13) && <p>{[row.isbn, row.isbn13].filter(Boolean).join(' · ')}</p>}
        {!!labels.length && (
          <p>
            {m.library_import_labels()} · <bdi>{labels.join(' · ')}</bdi>
          </p>
        )}
        {details?.reflection && (
          <NativeDisclosure label={m.book_transfer_review()}>
            <p className="whitespace-pre-wrap">
              <bdi>{details.reflection}</bdi>
            </p>
          </NativeDisclosure>
        )}
        {row.duplicateOf !== null && (
          <p className="font-medium text-foreground">
            {m.library_goodreads_duplicate()} · {row.duplicateOf + 1}
          </p>
        )}
        {!!row.issues.length && (
          <p className="font-medium text-foreground">{m.book_transfer_missing({ fields: row.issues.join(', ') })}</p>
        )}
      </div>
      <div className="min-w-0 space-y-2 text-sm">
        {choice ? (
          <>
            <ReviewedEdition
              item={{
                targetId: choice.targetId,
                state: choice.stateLabel,
                edition: {
                  label: choice.edition,
                  ...(peers.length > 1 && { preview: identifierPreview(choice.targetId, peers) }),
                },
              }}
            />
            {receipt ? (
              <p>
                {receipt.entry === 'changed'
                  ? m.library_goodreads_stale()
                  : receipt.entry === 'added'
                    ? m.library_goodreads_applied()
                    : m.library_goodreads_retained()}
              </p>
            ) : (
              choice.existing && <p>{m.library_goodreads_retained()}</p>
            )}
            {year && (
              <ShellPathLink className="ui-control underline" href={insightsHref(year, getLocale())}>
                {m.library_insights_title()} {year}
              </ShellPathLink>
            )}
            {!!receipt?.labels?.skipped.length && (
              <p>{m.book_transfer_missing({ fields: receipt.labels.skipped.join(', ') })}</p>
            )}
            {needsCheck(receipt) && <p>{m.book_transfer_hold()}</p>}
            {editable && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setTarget('');
                  setState('');
                  onChange(null);
                }}
              >
                {m.library_goodreads_undo_choice()}
              </Button>
            )}
          </>
        ) : editable ? (
          <>
            {reason && <p>{reason}</p>}
            {match.basis === 'title' && !!match.candidates.length && <p>{m.library_goodreads_fallback()}</p>}
            {!!match.candidates.length && (
              <fieldset className="grid min-w-0 gap-2">
                <legend className="mb-1">{m.library_goodreads_choose_edition()}</legend>
                {match.candidates.map((item) => (
                  <EditionOption
                    key={item.id}
                    item={item}
                    name={id + '-edition'}
                    edition={{
                      label: item.label,
                      ...(peers.length > 1 && { preview: identifierPreview(item.id, peers) }),
                    }}
                    checked={target === item.id}
                    disabled={occupied.has(item.id)}
                    onChange={() => {
                      setTarget(item.id);
                      setState('');
                    }}
                  />
                ))}
                {match.candidates.some((item) => occupied.has(item.id)) && (
                  <p>{m.library_goodreads_target_duplicate()}</p>
                )}
              </fieldset>
            )}
            {candidate && !candidate.existingState && (
              <div className="grid gap-1">
                <label htmlFor={id + '-status'}>{m.library_goodreads_state()}</label>
                <ChoiceField
                  id={id + '-status'}
                  value={state}
                  onValueChange={setState}
                  items={[
                    { value: '', label: m.library_goodreads_choose_state(), disabled: true },
                    ...candidate.states.map((option) => ({ value: option.id, label: option.label })),
                  ]}
                />
              </div>
            )}
            {selected && !occupied.has(selected.targetId) && (
              <Button type="button" onClick={() => onChange(selected)}>
                {selected.existing ? m.library_goodreads_keep_existing() : m.library_goodreads_review_choice()}
              </Button>
            )}
          </>
        ) : (
          <p>{m.library_goodreads_skipped()}</p>
        )}
      </div>
    </li>
  );
}
