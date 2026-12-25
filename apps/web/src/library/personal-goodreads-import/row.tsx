import { ArrowUpRightIcon } from 'lucide-react';
import { ImportTarget, useCatalogueTarget } from '../personal-list-import/catalogue-target';
import { ImportDetails } from '../personal-list-import/presentation';
import { SubjectCover, rowRatio } from '../subject-row';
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

type Edition = { targetId: string; edition: string; state: string };
export type GoodreadsDisposition = { kind: 'skipped' } | ({ kind: 'retained' | 'applied' } & Edition);

export function ReviewedEdition({ item }: { item: Edition }) {
  return (
    <div className="min-w-0 space-y-1">
      <ImportTarget target={item.targetId} edition={item.edition} />
      <p className="text-sm">
        {m.library_goodreads_state()} · {item.state}
      </p>
      <ImportDetails>
        <p>{m.library_goodreads_edition_id({ id: item.targetId })}</p>
      </ImportDetails>
    </div>
  );
}

export function dispositionLabel(disposition: GoodreadsDisposition) {
  switch (disposition.kind) {
    case 'applied':
      return m.library_goodreads_applied();
    case 'retained':
      return m.library_goodreads_retained();
    case 'skipped':
      return m.library_goodreads_skipped();
  }
}

function editionLabel(item: GoodreadsCandidate, duplicate: boolean) {
  return duplicate ? `${item.label} (${item.id})` : item.label;
}

function EditionOption({
  item,
  name,
  duplicate,
  checked,
  disabled,
  onChange,
}: {
  item: GoodreadsCandidate;
  name: string;
  duplicate: boolean;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  const { root, subject } = useCatalogueTarget(item.id);
  const label = editionLabel(item, duplicate);
  const existing = item.states.find((state) => state.id === item.existingState)?.label ?? item.existingState;
  return (
    <div
      ref={root}
      className="flex min-w-0 items-center gap-2 rounded-md border px-3 has-checked:border-primary has-checked:bg-muted/40"
    >
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3">
        <input
          className="size-4 shrink-0 accent-primary"
          type="radio"
          name={name}
          value={item.id}
          aria-label={label}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
        />
        {subject ? <SubjectCover subject={subject} size="xs" ratio={rowRatio([subject])} /> : null}
        <span className="grid min-w-0 gap-1 text-start">
          <bdi className="font-medium">{item.label}</bdi>
          {duplicate ? <bdi className="text-xs text-muted-foreground">{item.id}</bdi> : null}
          {existing ? (
            <span className="text-sm text-muted-foreground">{m.library_goodreads_existing({ state: existing })}</span>
          ) : null}
        </span>
      </label>
      <a
        className="ui-control inline-flex shrink-0 items-center justify-center rounded-md px-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        href={subjectHref(item, getLocale()).href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={m.content_edition_details() + ' · ' + label + ' · ' + m.books_catalogue_new_tab()}
      >
        <ArrowUpRightIcon aria-hidden className="size-4" />
      </a>
    </div>
  );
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
  onDisposition: (value: GoodreadsDisposition | null) => void;
}) {
  const [targetId, setTargetId] = useState('');
  const [stateId, setStateId] = useState('');
  const id = useId();
  const rowToken = row.rowToken;
  const candidate = row.candidates.find((item) => item.id === targetId);
  const state = candidate?.states.find((item) => item.id === stateId);
  const existingState = candidate?.existingState ?? null;
  const existingLabel = candidate?.states.find((item) => item.id === existingState)?.label ?? existingState;
  const duplicateLabel = (item: GoodreadsCandidate) =>
    row.candidates.some((other) => other.id !== item.id && other.label === item.label);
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
        {matchNotice && !disposition ? <p className="pt-1 text-sm font-medium">{matchNotice}</p> : null}
      </div>
      <div className="min-w-0 space-y-3">
        {disposition ? (
          <div className="space-y-2">
            {disposition.kind !== 'skipped' ? <ReviewedEdition item={disposition} /> : null}
            <p role="status">{dispositionLabel(disposition)}</p>
            {disposition.kind !== 'applied' ? (
              <Button type="button" variant="outline" disabled={busy} onClick={() => onDisposition(null)}>
                {m.library_goodreads_undo_choice()}
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            {row.candidates.length ? (
              <div className="grid min-w-0 gap-3">
                <fieldset className="grid min-w-0 gap-2 text-sm">
                  <legend className="mb-2">{m.library_goodreads_choose_edition()}</legend>
                  {row.candidates.map((item) => (
                    <EditionOption
                      key={item.id}
                      name={id + '-edition'}
                      item={item}
                      duplicate={duplicateLabel(item)}
                      checked={item.id === targetId}
                      disabled={busy}
                      onChange={() => {
                        onEdit();
                        setTargetId(item.id);
                        setStateId('');
                      }}
                    />
                  ))}
                </fieldset>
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
              </div>
            ) : null}
            {feedback}
            <div className="flex flex-wrap items-center gap-2">
              {candidate && existingLabel ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    onDisposition({
                      kind: 'retained',
                      targetId: candidate.id,
                      edition: editionLabel(candidate, duplicateLabel(candidate)),
                      state: existingLabel,
                    })
                  }
                >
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
                      editionLabel: editionLabel(candidate, duplicateLabel(candidate)),
                      stateLabel: state.label,
                    })
                  }
                >
                  {reviewed ? m.library_goodreads_reviewed() : m.library_goodreads_review_choice()}
                </Button>
              ) : null}
              <Button type="button" variant="ghost" disabled={busy} onClick={() => onDisposition({ kind: 'skipped' })}>
                {m.library_goodreads_skip()}
              </Button>
            </div>
          </>
        )}
      </div>
    </li>
  );
}
