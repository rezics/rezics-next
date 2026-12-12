import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@rezics/ui/shadcn/select';
import { Loader2Icon } from 'lucide-react';
import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { LibraryStateChoice } from '../profiles';
import type { SubjectSlotEntry, SubjectLibraryMutationResponse, LibraryEntryStateWrite } from '../subject-slot';
import type { SlotLifetime } from '../subject-library-current-origin';
import type { SubjectReference } from '../subject-ref';

const unknownStateValue = '__library_unknown_received_state__';
const reviewCurrentValue = '__library_review_received_state__';
const removeStateValue = '__library_remove_received_state__';

export const bookActionClassName =
  'relative h-11 min-h-11 w-full min-w-0 justify-center rounded-full border-2 py-0 ps-3 pe-12 text-center after:pointer-events-none after:absolute after:inset-y-0 after:end-11 after:border-s after:border-current/20 [&>svg:last-child]:pointer-events-none [&>svg:last-child]:absolute [&>svg:last-child]:end-3.5 [&>svg:last-child]:text-current';

export type EntryStateBasis = {
  subjectId: string;
  state: string;
  revision: number;
  incarnationId: string | null | undefined;
} | null;

export type ReviewedEntryState = {
  subjectId: string;
  subjectLabel: string;
  state: LibraryEntryStateWrite;
  stateLabel: string;
  stateLabelLanguage: string;
  basis: EntryStateBasis;
  originKey: string;
  lifetime: SlotLifetime;
};

export type EntryStateConflictIntent = {
  state: string;
  stateLabel: string;
  stateLabelLanguage: string;
  originKey: string;
  hasAcceptedBasis: boolean;
  acceptedEntry?: SubjectSlotEntry | null;
};

type Draft =
  | {
      kind: 'state';
      state: LibraryEntryStateWrite;
      label: string;
      language: string;
      basis: EntryStateBasis;
      originKey: string;
      lifetime: SlotLifetime;
      subject: SubjectReference;
    }
  | {
      kind: 'keep-current';
      state: string;
      label: string;
      language: string;
      basis: Exclude<EntryStateBasis, null>;
      originKey: string;
      lifetime: SlotLifetime;
      subject: SubjectReference;
    };

export function captureEntryStateBasis(entry: SubjectSlotEntry | null): EntryStateBasis {
  if (!entry) return null;
  return {
    subjectId: entry.subjectId,
    state: entry.state,
    revision: entry.revision,
    incarnationId: entry.incarnationId,
  };
}

export function entryStateBasisMatches(basis: EntryStateBasis, entry: SubjectSlotEntry | null): boolean {
  if (basis === null) return entry === null;
  return (
    entry !== null &&
    basis.subjectId === entry.subjectId &&
    basis.state === entry.state &&
    basis.revision === entry.revision &&
    basis.incarnationId === entry.incarnationId
  );
}

type Props = {
  subject: SubjectReference;
  entry: SubjectSlotEntry | null;
  receivedLabel: string;
  stateOptions: readonly LibraryStateChoice[];
  canRemove: boolean;
  bookLayout?: boolean;
  readAction?: ReactNode;
  originKey: string;
  lifetime: SlotLifetime;
  disabled: boolean;
  busy: boolean;
  uncertain: boolean;
  conflict: EntryStateConflictIntent | null;
  onSave: (review: ReviewedEntryState) => Promise<SubjectLibraryMutationResponse | undefined>;
  onRemove: () => void;
  onDismissConflict: () => void;
};

type SelectChoice = { value: string; label: string; disabled?: boolean };

function LibraryStateSelect({
  bookLayout,
  readAction,
  disabled,
  busy,
  entry,
  receivedLabel,
  draft,
  stateOptions,
  canRemove,
  onChoose,
  onRemove,
  onReviewCurrent,
  control,
}: {
  bookLayout: boolean;
  readAction?: ReactNode;
  disabled: boolean;
  busy: boolean;
  entry: SubjectSlotEntry | null;
  receivedLabel: string;
  draft: Draft | null;
  stateOptions: readonly LibraryStateChoice[];
  canRemove: boolean;
  onChoose: (value: string) => void;
  onRemove: () => void;
  onReviewCurrent?: () => void;
  control: (node: HTMLDivElement | null) => void;
}) {
  const selectedState = draft?.state ?? entry?.state ?? '';
  const knownState = stateOptions.some(({ id }) => id === selectedState);
  const unknownLabel = draft?.label ?? receivedLabel;
  const choices: SelectChoice[] = [
    ...(!knownState && entry && selectedState
      ? [{ value: unknownStateValue, label: unknownLabel, disabled: true }]
      : []),
    ...stateOptions.map(({ id, label }) => ({ value: id, label: label.text })),
    ...(onReviewCurrent ? [{ value: reviewCurrentValue, label: m.library_entry_review_keep_current() }] : []),
    ...(entry && canRemove ? [{ value: removeStateValue, label: m.library_subject_remove() }] : []),
  ];
  const value = selectedState ? (knownState ? selectedState : unknownStateValue) : null;

  return (
    <div
      ref={control}
      data-entry-state-control
      className={cn('min-w-0 max-w-full', bookLayout && 'w-full', readAction && 'flex')}
    >
      {readAction}
      <Select
        disabled={disabled}
        items={choices.map(({ value: choice, label }) => ({ value: choice, label }))}
        onValueChange={(next) => {
          if (next === reviewCurrentValue) onReviewCurrent?.();
          else if (next === removeStateValue) onRemove();
          else onChoose(next ?? '');
        }}
        value={value}
      >
        <SelectTrigger
          aria-busy={busy ? true : undefined}
          aria-label={m.library_subject_entry()}
          title={readAction ? (selectedState ? unknownLabel : m.library_subject_add()) : undefined}
          data-entry-state-trigger
          data-book-action={bookLayout ? 'state' : undefined}
          className={
            bookLayout
              ? cn(
                  readAction
                    ? 'min-h-11 w-11 shrink-0 justify-center self-stretch rounded-s-none rounded-e-full border-transparent border-s-primary-foreground/20 p-0 [&>svg:last-child]:text-current'
                    : cn(bookActionClassName, 'border-primary'),
                  'bg-primary text-primary-foreground hover:bg-primary/85 data-placeholder:text-primary-foreground dark:hover:bg-primary/85',
                  readAction ? 'data-[size=default]:h-auto' : 'data-[size=default]:h-11',
                )
              : 'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]'
          }
        >
          {busy && !readAction ? <Loader2Icon aria-hidden className="animate-spin motion-reduce:animate-none" /> : null}
          <SelectValue
            className={readAction ? 'sr-only' : bookLayout ? 'justify-center text-center' : undefined}
            placeholder={m.library_subject_add()}
          />
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          align={readAction ? 'end' : 'center'}
          className={readAction ? 'w-max max-w-(--available-width)' : undefined}
        >
          {choices.map((choice) => (
            <Fragment key={choice.value}>
              {choice.value === reviewCurrentValue || (!onReviewCurrent && choice.value === removeStateValue) ? (
                <SelectSeparator />
              ) : null}
              <SelectItem disabled={choice.disabled} value={choice.value}>
                {choice.label}
              </SelectItem>
            </Fragment>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ReceivedValue({ entry, label }: { entry: Pick<SubjectSlotEntry, 'subjectId'> | null; label: string }) {
  return <span data-entry-state-received-value>{entry ? label : m.library_entry_review_absent()}</span>;
}

function ReviewValues({ draft, receivedLabel }: { draft: Draft; receivedLabel: string }) {
  return (
    <dl className="grid min-w-0 gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
      <dt className="font-medium text-muted-foreground">{m.library_entry_review_subject()}</dt>
      <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">
        {draft.subject.label}
      </dd>
      <dt className="font-medium text-muted-foreground">{m.library_entry_review_reference()}</dt>
      <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">
        <code>{draft.subject.id}</code>
      </dd>
      <dt className="font-medium text-muted-foreground">{m.library_entry_review_received()}</dt>
      <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">
        <ReceivedValue entry={draft.basis ? { subjectId: draft.basis.subjectId } : null} label={receivedLabel} />
      </dd>
      <dt className="font-medium text-muted-foreground">{m.library_entry_review_proposed()}</dt>
      <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">{draft.label}</dd>
    </dl>
  );
}

function ConflictReview({
  conflict,
  entry,
  receivedLabel,
  canReview,
  onReview,
}: {
  conflict: EntryStateConflictIntent;
  entry: SubjectSlotEntry | null;
  receivedLabel: string;
  canReview: boolean;
  onReview: () => void;
}) {
  return (
    <div
      data-entry-state-conflict
      role="status"
      className="h-auto min-w-0 max-w-2xl basis-full rounded-md border border-border p-3 text-sm [overflow-wrap:anywhere]"
    >
      <p className="m-0 font-medium">{m.library_conflict()}</p>
      {conflict.hasAcceptedBasis ? (
        <dl className="mt-2 grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-[max-content_minmax(0,1fr)]">
          <dt className="font-medium text-muted-foreground">{m.library_entry_review_received()}</dt>
          <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">
            <ReceivedValue entry={entry} label={receivedLabel} />
          </dd>
          <dt className="font-medium text-muted-foreground">{m.library_entry_review_proposed()}</dt>
          <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">
            {conflict.stateLabel}
          </dd>
        </dl>
      ) : (
        <p className="mt-2 mb-0">{m.library_entry_review_conflict_unavailable()}</p>
      )}
      {canReview ? (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-7 mt-3 max-w-full whitespace-normal"
          onClick={onReview}
        >
          {m.library_entry_review_conflict_review()}
        </Button>
      ) : null}
    </div>
  );
}

/** A private, unsent state choice and its final confirmation inside the existing Subject Library slot. */
export function SubjectEntryStateReview({
  subject,
  entry,
  receivedLabel,
  stateOptions,
  canRemove,
  bookLayout = false,
  readAction,
  originKey,
  lifetime,
  disabled,
  busy,
  uncertain,
  conflict,
  onSave,
  onRemove,
  onDismissConflict,
}: Props) {
  const headingId = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [stage, setStage] = useState<'edit' | 'review' | null>(null);
  const [notice, setNotice] = useState<'no-change' | null>(null);
  const [saving, setSaving] = useState(false);
  const [source, setSource] = useState(originKey);
  const savingFlight = useRef(false);
  const restoreControlFocus = useRef(false);
  const focusReviewHeading = useRef(false);
  const control = useRef<HTMLDivElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const currentSource = useRef(originKey);
  const currentLifetime = useRef(lifetime);
  const currentBasis = captureEntryStateBasis(entry);
  currentSource.current = originKey;
  currentLifetime.current = lifetime;

  if (source !== originKey) {
    setSource(originKey);
    setDraft(null);
    setStage(null);
    setNotice(null);
    setSaving(false);
    savingFlight.current = false;
    restoreControlFocus.current = false;
    focusReviewHeading.current = false;
  }
  if (
    draft &&
    (draft.originKey !== originKey || draft.lifetime !== lifetime || !entryStateBasisMatches(draft.basis, entry))
  ) {
    setDraft(null);
    setStage(null);
    setNotice(null);
    setSaving(false);
    savingFlight.current = false;
    restoreControlFocus.current = false;
    focusReviewHeading.current = false;
  }

  useLayoutEffect(() => {
    if (focusReviewHeading.current && draft && stage === 'review') {
      focusReviewHeading.current = false;
      heading.current?.focus();
      return;
    }
    if (!restoreControlFocus.current || (draft !== null && stage !== 'edit') || (draft === null && stage !== null))
      return;
    restoreControlFocus.current = false;
    if (lifetime.current('library_entry.get', 'library_entry.put'))
      control.current?.querySelector<HTMLButtonElement>('[data-entry-state-trigger]')?.focus();
  }, [draft, stage, lifetime]);

  const current = () =>
    !disabled &&
    !busy &&
    !uncertain &&
    lifetime.current('library_entry.get', 'library_entry.put') &&
    entryStateBasisMatches(currentBasis, entry);

  function captureChoice(choice: Extract<Draft, { kind: 'state' }>['state'], label: string, language: string) {
    if (
      !current() ||
      !stateOptions.some(
        (option) => option.id === choice && option.label.text === label && option.label.lang === language,
      )
    )
      return;
    setNotice(null);
    setDraft({
      kind: 'state',
      state: choice,
      label,
      language,
      basis: currentBasis,
      originKey,
      lifetime,
      subject,
    });
    setStage('review');
    focusReviewHeading.current = true;
    onDismissConflict();
  }

  function choose(value: string) {
    if (value === removeStateValue) {
      onRemove();
      return;
    }
    const option = stateOptions.find(({ id }) => id === value);
    if (!option) return;
    captureChoice(value as LibraryEntryStateWrite, option.label.text, option.label.lang);
  }

  function keepCurrent() {
    if (!entry || !current()) return;
    setNotice(null);
    setDraft({
      kind: 'keep-current',
      state: entry.state,
      label: receivedLabel,
      language: '',
      basis: currentBasis as Exclude<EntryStateBasis, null>,
      originKey,
      lifetime,
      subject,
    });
    setStage('review');
    focusReviewHeading.current = true;
    onDismissConflict();
  }

  function editChoice() {
    if (!draft || !current()) return;
    setStage('edit');
    restoreControlFocus.current = true;
  }

  function discardChoice() {
    setDraft(null);
    setStage(null);
    setNotice(null);
    restoreControlFocus.current = true;
    onDismissConflict();
  }

  async function saveChoice() {
    if (!draft || stage !== 'review' || savingFlight.current || !current()) return;
    if (draft.kind === 'keep-current' || (entry && draft.state === entry.state)) {
      setDraft(null);
      setStage(null);
      setNotice('no-change');
      restoreControlFocus.current = true;
      onDismissConflict();
      return;
    }
    const choice = stateOptions.find(
      ({ id, label }) => id === draft.state && label.text === draft.label && label.lang === draft.language,
    );
    if (!choice) {
      discardChoice();
      return;
    }
    savingFlight.current = true;
    setSaving(true);
    restoreControlFocus.current = true;
    try {
      await onSave({
        subjectId: subject.id,
        subjectLabel: subject.label,
        state: draft.state,
        stateLabel: draft.label,
        stateLabelLanguage: draft.language,
        basis: draft.basis,
        originKey: draft.originKey,
        lifetime: draft.lifetime,
      });
      if (draft.originKey === currentSource.current && draft.lifetime === currentLifetime.current) {
        setDraft(null);
        setStage(null);
      }
    } finally {
      if (draft.originKey === currentSource.current && draft.lifetime === currentLifetime.current) {
        savingFlight.current = false;
        setSaving(false);
      }
    }
  }

  function reviewConflictAgain() {
    if (
      !conflict ||
      !conflict.hasAcceptedBasis ||
      conflict.originKey !== originKey ||
      !entryStateBasisMatches(captureEntryStateBasis(conflict.acceptedEntry ?? null), entry)
    )
      return;
    const choice = stateOptions.find(({ id }) => id === conflict.state);
    if (!choice || choice.label.text !== conflict.stateLabel || choice.label.lang !== conflict.stateLabelLanguage)
      return;
    captureChoice(choice.id as LibraryEntryStateWrite, choice.label.text, choice.label.lang);
  }

  const conflictCurrent =
    conflict?.originKey === originKey &&
    conflict.hasAcceptedBasis &&
    entryStateBasisMatches(captureEntryStateBasis(conflict.acceptedEntry ?? null), entry);
  const conflictChoice =
    conflict &&
    stateOptions.find(
      ({ id, label }) =>
        id === conflict.state && label.text === conflict.stateLabel && label.lang === conflict.stateLabelLanguage,
    );
  const canReviewConflict =
    !!conflict &&
    !!conflictCurrent &&
    !!conflictChoice &&
    !disabled &&
    !busy &&
    !uncertain &&
    lifetime.current('library_entry.get', 'library_entry.put');

  return (
    <div
      data-library-entry
      data-entry-state-review
      className={cn('flex min-w-0 max-w-full flex-wrap items-start gap-2', bookLayout && 'w-full')}
    >
      {draft && stage === 'review' ? (
        <section
          aria-labelledby={headingId}
          data-entry-state-review-card
          className="h-auto min-w-0 max-w-2xl basis-full rounded-md bg-muted/40 p-3 [overflow-wrap:anywhere]"
        >
          <h3 ref={heading} id={headingId} tabIndex={-1} className="m-0 text-sm font-semibold">
            {m.library_entry_review_heading()}
          </h3>
          <ReviewValues draft={draft} receivedLabel={receivedLabel} />
          {draft.kind === 'keep-current' || (entry && draft.state === entry.state) ? (
            <p data-entry-state-no-change className="mt-3 mb-0 text-sm" role="status" aria-live="polite">
              {m.library_entry_review_no_change_prompt()}
            </p>
          ) : null}
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="default"
              className="h-auto min-h-7 max-w-full whitespace-normal"
              disabled={
                disabled || busy || uncertain || saving || !lifetime.current('library_entry.get', 'library_entry.put')
              }
              onClick={() => void saveChoice()}
            >
              {saving || busy ? <Loader2Icon aria-hidden className="animate-spin motion-reduce:animate-none" /> : null}
              {draft.kind === 'keep-current' || (entry && draft.state === entry.state)
                ? m.library_entry_review_no_change_confirm()
                : m.library_entry_review_save()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-7 max-w-full whitespace-normal"
              disabled={disabled || busy || uncertain || saving}
              onClick={editChoice}
            >
              {m.library_entry_review_edit()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-7 max-w-full whitespace-normal"
              disabled={saving}
              onClick={discardChoice}
            >
              {m.library_entry_review_discard()}
            </Button>
          </div>
        </section>
      ) : null}

      {!draft || stage === 'edit' ? (
        <>
          <LibraryStateSelect
            bookLayout={bookLayout}
            readAction={readAction}
            disabled={disabled || busy || uncertain || saving}
            busy={busy || saving}
            entry={entry}
            receivedLabel={receivedLabel}
            draft={draft}
            stateOptions={stateOptions}
            canRemove={canRemove}
            onChoose={choose}
            onRemove={onRemove}
            {...(bookLayout && !draft && entry && !uncertain ? { onReviewCurrent: keepCurrent } : {})}
            control={(node) => (control.current = node)}
          />
          {draft && stage === 'edit' ? (
            <div className="flex min-w-0 max-w-2xl basis-full flex-wrap items-center gap-2" data-entry-state-editing>
              <p className="h-auto m-0 min-w-0 break-words text-sm [overflow-wrap:anywhere]">
                <span className="font-medium">{m.library_entry_review_proposed()}: </span>
                {draft.label}
              </p>
              <Button
                type="button"
                variant="default"
                className="h-auto min-h-7 max-w-full whitespace-normal"
                disabled={disabled || busy || uncertain || saving}
                onClick={() => {
                  if (
                    draft.originKey !== originKey ||
                    draft.lifetime !== lifetime ||
                    !entryStateBasisMatches(draft.basis, entry)
                  )
                    return discardChoice();
                  setStage('review');
                  focusReviewHeading.current = true;
                }}
              >
                {m.library_entry_review_review_choice()}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-7 max-w-full whitespace-normal"
                disabled={saving}
                onClick={discardChoice}
              >
                {m.library_entry_review_discard()}
              </Button>
            </div>
          ) : null}
          {!bookLayout && !draft && entry && !uncertain ? (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-7 max-w-full whitespace-normal"
              disabled={disabled || busy || saving}
              onClick={keepCurrent}
            >
              {m.library_entry_review_keep_current()}
            </Button>
          ) : null}
        </>
      ) : null}

      {notice === 'no-change' ? (
        <p data-entry-state-no-change-result className="m-0 basis-full text-sm" role="status" aria-live="polite">
          {m.library_entry_review_no_change_result()}
        </p>
      ) : null}

      {!draft && conflict && conflict.originKey === originKey ? (
        <ConflictReview
          conflict={conflict}
          entry={conflict.hasAcceptedBasis && conflictCurrent ? entry : null}
          receivedLabel={receivedLabel}
          canReview={canReviewConflict}
          onReview={reviewConflictAgain}
        />
      ) : null}
    </div>
  );
}
