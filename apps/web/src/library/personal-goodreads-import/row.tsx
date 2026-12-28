import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ArrowUpRightIcon } from 'lucide-react';
import { ImportTarget, useCatalogueTarget } from '../personal-list-import/catalogue-target';
import { ImportDetails } from '../personal-list-import/presentation';
import { SubjectCover, rowRatio } from '../subject-row';
import { useId, type ReactNode } from 'react';
import { ImportAction as Button } from '../../features/import-review/controls';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChoiceField } from '@rezics/ui/choice-field';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import type { Decision, Draft, Evidence } from './decisions';
import { savedIntent } from './resume';
import type { SavedChoice } from './progress-file';
import type { GoodreadsCandidate, GoodreadsRow } from './native';

type EditionName = { label: string; preview?: ReturnType<typeof identifierPreview> };

export type GoodreadsChoice = {
  rowToken: string;
  targetId: string;
  state: string;
  edition: EditionName;
  stateLabel: string;
};

type Edition = { targetId: string; edition: EditionName; state: string };
export type GoodreadsDisposition = { kind: 'skipped' } | ({ kind: 'retained' | 'applied'; stateId: string } & Edition);

export function ReviewedEdition({ item }: { item: Edition }) {
  return (
    <div className="min-w-0 space-y-1">
      <ImportTarget target={item.targetId} edition={item.edition.label} editionPreview={item.edition.preview} />
      <p className="text-sm">
        {m.library_goodreads_state()} · {item.state}
      </p>
      <ImportDetails>
        <dl>
          <IdentifierDetail label={m.content_edition_id()} value={item.targetId} />
        </dl>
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

function editionTitle(item: GoodreadsCandidate) {
  return item.label.trim() && item.label !== item.id ? item.label : m.subject_value_unlabelled();
}

function existingStateLabel(item: GoodreadsCandidate) {
  return item.states.find((state) => state.id === item.existingState)?.label ?? item.existingState;
}

export function EditionOption({
  item,
  name,
  edition,
  checked,
  disabled,
  onChange,
}: {
  item: GoodreadsCandidate;
  name: string;
  edition: EditionName;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  const { root, subject } = useCatalogueTarget(item.id);
  const existing = existingStateLabel(item);
  const status = existing ? m.library_goodreads_existing({ state: existing }) : null;
  const label = [edition.label, status, edition.preview?.text].filter(Boolean).join(' · ');
  return (
    <div
      ref={root}
      className="flex min-w-0 items-center gap-2 rounded-md border px-3 has-checked:border-primary has-checked:bg-muted/40"
    >
      <div className="min-w-0 flex-1 py-3">
        <label className="flex min-w-0 cursor-pointer items-center gap-3">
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
            <bdi className="font-medium">{edition.label}</bdi>
            {status ? <span className="text-sm text-muted-foreground">{status}</span> : null}
          </span>
        </label>
        {edition.preview && (
          <div className="ms-7 mt-1">
            <ResourceIdentifier value={item.id} label={m.content_edition_id()} preview={edition.preview} />
          </div>
        )}
      </div>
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

export function SourceEvidence({ item }: { item: Evidence }) {
  return (
    <div className="space-y-1 text-sm text-muted-foreground">
      {item.author && (
        <p>
          <bdi>{item.author}</bdi>
        </p>
      )}
      {item.isbn && <p>{m.library_goodreads_isbn({ value: item.isbn })}</p>}
      {item.isbn13 && (
        <p>
          ISBN-13 <bdi>{item.isbn13}</bdi>
        </p>
      )}
      {item.exclusiveShelf && <p>{m.library_goodreads_shelf({ shelf: item.exclusiveShelf })}</p>}
      {item.basis === 'title' && (item.isbn || item.isbn13) && (
        <p className="font-medium text-foreground">{m.library_goodreads_fallback()}</p>
      )}
    </div>
  );
}

export function GoodreadsReviewRow({
  row,
  busy,
  decision,
  saved,
  full,
  onLocate,
  feedback,
  dateReview,
  shelves,
  onEdit,
  onChoose,
  onDisposition,
}: {
  row: GoodreadsRow;
  busy: boolean;
  decision: Decision | undefined;
  saved: SavedChoice | undefined;
  full: boolean;
  onLocate: (ordinal: number) => void;
  feedback: ReactNode;
  dateReview?: ReactNode;
  shelves?: string[] | undefined;
  onEdit: (draft: Draft) => void;
  onChoose: (choice: GoodreadsChoice) => void;
  onDisposition: (value: GoodreadsDisposition | null) => void;
}) {
  const reviewed = decision?.kind === 'reviewed';
  const draft = decision?.kind === 'draft' || decision?.kind === 'reviewed' ? decision : undefined;
  const disposition = decision && decision.kind !== 'reviewed' && decision.kind !== 'draft' ? decision : undefined;
  const targetId = draft?.targetId ?? (decision?.kind === 'applied' ? decision.targetId : '');
  const stateId = draft?.stateId ?? '';
  const id = useId();
  const rowToken = row.rowToken;
  const candidate = row.candidates.find((item) => item.id === targetId);
  const state = candidate?.states.find((item) => item.id === stateId);
  const existingState = candidate?.existingState ?? null;
  const existingLabel = candidate ? existingStateLabel(candidate) : null;
  const ties = identityPeers(
    row.candidates,
    (item) => item.id,
    (item) => [editionTitle(item), existingStateLabel(item)],
  );
  function editionName(item: GoodreadsCandidate): EditionName {
    const label = editionTitle(item);
    const peers = ties.get(item.id);
    return peers || label === m.subject_value_unlabelled()
      ? { label, preview: identifierPreview(item.id, peers ?? []) }
      : { label };
  }
  const action = saved?.action;
  const previous =
    action && action.kind !== 'skip' ? row.candidates.find((item) => item.id === action.targetId) : undefined;
  const reusable =
    action?.kind === 'match' &&
    previous &&
    rowToken &&
    previous.existingState === null &&
    (!action.stateId || previous.states.some((item) => item.id === action.stateId));
  const canKeep = action?.kind === 'keep' && previous && previous.existingState === action.stateId;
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
      data-source-row={row.ordinal}
      aria-labelledby={`${id}-title`}
    >
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-medium tabular-nums text-muted-foreground">
          {m.rwimportjump_position({ position: row.ordinal + 1 })}
        </p>
        <h3 tabIndex={-1} id={`${id}-title`} className="scroll-mt-24 font-semibold">
          {row.title || m.library_goodreads_untitled()}
        </h3>
        <SourceEvidence item={row} />
        {shelves &&
          (shelves.join(' · ').length > 96 || shelves.length > 4 ? (
            <NativeDisclosure label={m.library_goodreads_shelves()}>
              <ul className="text-sm whitespace-pre-wrap">
                {shelves.map((name) => (
                  <li key={name}>
                    <bdi>{name}</bdi>
                  </li>
                ))}
              </ul>
            </NativeDisclosure>
          ) : (
            <p className="text-sm whitespace-pre-wrap">
              {m.library_goodreads_shelves()} · <bdi>{shelves.join(' · ')}</bdi>
            </p>
          ))}
        {saved && action && !decision && (
          <div className="mt-3 space-y-1 border-l-2 border-primary pl-3 text-sm">
            <p className="text-muted-foreground">{m.library_goodreads_previous({ position: saved.ordinal + 1 })}</p>
            <p className="font-medium">{savedIntent(saved, previous)}</p>
            {action.kind !== 'skip' && (
              <>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                  {previous && editionTitle(previous) !== row.title && <bdi>{editionTitle(previous)}</bdi>}
                  <ResourceIdentifier
                    value={action.targetId}
                    label={m.content_edition_id()}
                    peers={row.candidates.map((item) => item.id)}
                  />
                </div>
                {reusable ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      onEdit({
                        kind: 'draft',
                        targetId: action.targetId,
                        stateId: action.stateId,
                        recheck: false,
                      })
                    }
                  >
                    {m.library_goodreads_use_draft()}
                  </Button>
                ) : canKeep && previous ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      onDisposition({
                        kind: 'retained',
                        targetId: previous.id,
                        edition: editionName(previous),
                        stateId: action.stateId,
                        state: existingStateLabel(previous)!,
                      })
                    }
                  >
                    {m.library_goodreads_keep_existing()}
                  </Button>
                ) : (
                  <p>{m.library_goodreads_changed()}</p>
                )}
              </>
            )}
          </div>
        )}
        {row.duplicateOf !== null && (
          <Button
            type="button"
            variant="link"
            disabled={busy}
            className="ui-control px-0"
            onClick={() => onLocate(row.duplicateOf!)}
          >
            {m.library_goodreads_original({ position: row.duplicateOf + 1 })}
          </Button>
        )}
        {decision?.kind === 'draft' && decision.recheck && (
          <p role="status" className="text-sm font-medium">
            {m.library_goodreads_recheck()}
          </p>
        )}
        {matchNotice && !disposition ? <p className="pt-1 text-sm font-medium">{matchNotice}</p> : null}
      </div>
      <div className="min-w-0 space-y-3">
        {disposition ? (
          <div className="space-y-2">
            {disposition.kind !== 'skipped' ? <ReviewedEdition item={disposition} /> : null}
            <p role="status">{dispositionLabel(disposition)}</p>
            {disposition.kind === 'applied' && (
              <p className="text-sm font-medium">
                {existingLabel ? m.library_goodreads_existing({ state: existingLabel }) : m.library_goodreads_changed()}
              </p>
            )}
            {dateReview}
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
                      edition={editionName(item)}
                      checked={item.id === targetId}
                      disabled={busy}
                      onChange={() => {
                        onEdit({ kind: 'draft', targetId: item.id, stateId: '', recheck: false });
                      }}
                    />
                  ))}
                </fieldset>
                {candidate && rowToken && existingState === null ? (
                  <div className="grid min-w-0 gap-1 text-sm">
                    <label htmlFor={id + '-state'}>{m.library_goodreads_state()}</label>
                    <ChoiceField
                      id={id + '-state'}
                      disabled={busy}
                      value={state?.id ?? ''}
                      onValueChange={(value) => {
                        onEdit({ kind: 'draft', targetId, stateId: value, recheck: false });
                      }}
                      items={[
                        { value: '', label: m.library_goodreads_choose_state(), disabled: true },
                        ...candidate.states.map((item) => ({ value: item.id, label: item.label })),
                      ]}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
            {full && !reviewed && state && !existingState && <p className="text-sm">{m.library_goodreads_full()}</p>}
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
                      stateId: existingState!,
                      targetId: candidate.id,
                      edition: editionName(candidate),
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
                  disabled={busy || reviewed || full}
                  onClick={() =>
                    onChoose({
                      rowToken,
                      targetId: candidate.id,
                      state: state.id,
                      edition: editionName(candidate),
                      stateLabel: state.label,
                    })
                  }
                >
                  {reviewed ? m.library_goodreads_reviewed() : m.library_goodreads_review_choice()}
                </Button>
              ) : null}
              {reviewed && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onEdit({ kind: 'draft', targetId, stateId, recheck: false })}
                >
                  {m.library_goodreads_undo_choice()}
                </Button>
              )}
              <Button type="button" variant="ghost" disabled={busy} onClick={() => onDisposition({ kind: 'skipped' })}>
                {!decision && action?.kind === 'skip' ? m.library_goodreads_skip_again() : m.library_goodreads_skip()}
              </Button>
            </div>
          </>
        )}
      </div>
    </li>
  );
}
