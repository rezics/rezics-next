import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ButtonGroup } from '@rezics/ui/shadcn/button-group';
import { cn } from '@rezics/ui/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@rezics/ui/shadcn/select';
import {
  BookCheckIcon,
  ChevronDownIcon,
  GlobeIcon,
  LockKeyholeIcon,
  Loader2Icon,
  Pencil,
  SettingsIcon,
} from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { getLocale } from '../../paraglide/runtime.js';
import { RecordAudienceField, audienceLabel, useRecordDefault, type RecordAudience } from '../record-audience';
import { libraryEntryTitle, viewingSubject } from '../entry-title';
import type { LibraryStateChoice } from '../profiles';
import type { SubjectSlotEntry, SubjectLibraryMutationResponse } from '../subject-slot-contract';
import type { LibraryEntryStateWrite } from '../shelf/entries-read';
import type { SlotLifetime } from '../subject-library-current-origin';
import type { SubjectReference } from '../subject-ref';

/** A guest gets a dialog button in the same place as the member’s status selector. */
export function SubjectEntryTrigger({
  bookLayout,
  withReader,
  guest,
  ...select
}: ComponentProps<typeof SelectTrigger> & {
  bookLayout: boolean;
  withReader?: boolean;
  guest?: { returnTo: string; target: string; type?: string; editionFacts?: string[] | undefined };
}) {
  const className = bookLayout
    ? cn(
        'min-h-11 w-full min-w-0 justify-center px-2 py-2 text-center whitespace-normal wrap-anywhere data-[size=default]:h-auto',
        withReader
          ? 'border-transparent bg-transparent text-foreground hover:bg-input/50 data-placeholder:text-foreground'
          : 'border-primary bg-primary text-primary-foreground hover:bg-primary/85 data-placeholder:text-primary-foreground dark:hover:bg-primary/85 [&>svg:last-child]:text-current',
      )
    : 'max-w-full whitespace-normal wrap-anywhere data-[size=default]:h-auto data-[size=default]:min-h-9';
  const action = bookLayout ? 'state' : undefined;
  if (guest)
    return (
      <AccountActionDialog
        returnTo={guest.returnTo}
        action={{
          label: guest.editionFacts ? m.library_edition_guest_title() : m.library_subject_sign_in(),
          target: guest.target,
          detail: guest.editionFacts && (
            <>
              <span className="block text-balance">{guest.editionFacts.join(' · ')}</span>
              <span className="mt-3 block">{m.library_edition_guest_hint()}</span>
            </>
          ),
        }}
        trigger={
          <Button
            type="button"
            variant={bookLayout ? (withReader ? 'ghost' : 'default') : 'outline'}
            className={cn(className, 'h-auto font-normal')}
            data-book-action={action}
            data-library-sign-in="entry"
          >
            <span className="min-w-0">
              {viewingSubject(guest.type ?? '') ? m.video_viewing_status() : m.library_subject_add()}
            </span>
            <ChevronDownIcon className="size-4 shrink-0" aria-hidden />
          </Button>
        }
      />
    );
  return <SelectTrigger {...select} data-book-action={action} className={className} />;
}

const unknownStateValue = '__library_unknown_received_state__';
const visibilityValue = '__library_status_visibility__';
const readingValue = '__library_finish_reading__';
const manageValue = '__library_manage_entry__';

export type EntryStateBasis = {
  subjectId: string;
  state: string;
  revision: number;
  incarnationId: string | null | undefined;
} | null;

export type ReviewedEntryState = {
  audience: RecordAudience;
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
  audience?: RecordAudience;
  state: string;
  stateLabel: string;
  stateLabelLanguage: string;
  originKey: string;
  hasAcceptedBasis: boolean;
  acceptedEntry?: SubjectSlotEntry | null;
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
  targetScope?: string | undefined;
  entry: SubjectSlotEntry | null;
  receivedLabel: string;
  stateOptions: readonly LibraryStateChoice[];
  mode?: 'quick' | 'manage' | 'save';
  locale?: string;
  bookLayout?: boolean;
  withReader?: boolean;
  progressAction?: ReactNode;
  pickerKey?: string;
  originKey: string;
  lifetime: SlotLifetime;
  disabled: boolean;
  busy: boolean;
  uncertain: boolean;
  conflict: EntryStateConflictIntent | null;
  onSave: (review: ReviewedEntryState) => Promise<SubjectLibraryMutationResponse | undefined>;
  onManage?: () => void;
  onReading?: ((trigger: HTMLElement | null) => void) | undefined;
  privacy?: ((current: () => boolean, close: () => void) => ReactNode) | undefined;
  onDismissConflict: () => void;
};

function LibraryStateSelect({
  bookLayout,
  withReader = false,
  progressAction,
  disabled,
  busy,
  entry,
  receivedLabel,
  draft,
  stateOptions,
  manageLabel,
  reading,
  privacy,
  targetScope,
  placeholder,
  audience,
  onChoose,
  control,
}: {
  bookLayout: boolean;
  withReader?: boolean;
  progressAction?: ReactNode;
  disabled: boolean;
  busy: boolean;
  entry: SubjectSlotEntry | null;
  receivedLabel: string;
  draft: ReviewedEntryState | null;
  stateOptions: readonly LibraryStateChoice[];
  manageLabel: string | undefined;
  reading?: boolean;
  privacy?: boolean;
  targetScope?: string | undefined;
  placeholder?: string | undefined;
  audience?: RecordAudience | undefined;
  onChoose: (value: string, audience?: RecordAudience) => void;
  control: Ref<HTMLButtonElement>;
}) {
  const [open, setOpen] = useState(false);
  // Keep the audience shown when the quick menu opened, even if defaults finish loading meanwhile.
  const [openedAudience, setOpenedAudience] = useState(audience);
  const shownAudience = open ? openedAudience : audience;
  function show(next: boolean) {
    if (next) setOpenedAudience(audience);
    setOpen(next);
  }
  const secondary = useSecondaryAction(() => {
    if (!open) onChoose(visibilityValue, audience);
  }, disabled || !audience);
  const selectedState = draft?.state ?? entry?.state;
  const knownState = stateOptions.find(({ id }) => id === selectedState);
  const value = selectedState ? (knownState ? selectedState : unknownStateValue) : null;
  const choices = [
    ...(value === unknownStateValue ? [{ value: unknownStateValue, label: receivedLabel }] : []),
    ...stateOptions.map(({ id, label }) => ({ value: id, label: label.text })),
  ];

  const Group = bookLayout ? ButtonGroup : 'div';
  return (
    <Group
      aria-label={progressAction ? m.library_label_table_status_progress() : undefined}
      className={cn('min-w-0', bookLayout ? '@container w-full' : 'max-w-full')}
    >
      <Select
        disabled={disabled}
        items={choices}
        open={open}
        onOpenChange={show}
        onValueChange={(next, details) => {
          // Closed-trigger typeahead can also change a Select value. Only commit an activated option.
          if (next && details.reason === 'item-press') onChoose(next, shownAudience);
        }}
        value={value}
      >
        <SubjectEntryTrigger
          bookLayout={bookLayout}
          withReader={withReader}
          ref={control}
          {...(audience && secondary)}
          aria-keyshortcuts={audience ? 'Shift+F10' : undefined}
          // The default mouse-down opening lets a held press release on a state option.
          onMouseDown={(event) => {
            if (audience) event.preventBaseUIHandler();
          }}
          onClick={(event) => {
            if (!audience || disabled) return;
            event.preventBaseUIHandler();
            show(!open);
          }}
          aria-busy={busy ? true : undefined}
          aria-label={m.library_subject_entry()}
          aria-description={targetScope}
          data-entry-state-trigger
        >
          {busy && <Loader2Icon aria-hidden className="animate-spin motion-reduce:animate-none" />}
          <SelectValue
            data-library-entry-state={bookLayout && entry && !draft ? '' : undefined}
            className={
              bookLayout ? 'min-w-0 flex-initial max-w-[calc(100%-1.5rem)] justify-center text-center' : undefined
            }
            placeholder={placeholder ?? m.library_subject_add()}
          />
        </SubjectEntryTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          className={cn(
            'w-max min-w-(--anchor-width) max-w-(--available-width)',
            audience && 'p-1 [&_[data-slot=select-item]]:min-h-11',
          )}
        >
          {shownAudience && (
            <>
              <SelectItem
                value={visibilityValue}
                className="sticky top-0 z-10 rounded-lg bg-popover pe-3 text-muted-foreground"
              >
                {shownAudience === 'public' ? <GlobeIcon aria-hidden /> : <LockKeyholeIcon aria-hidden />}
                <span className="min-w-0 whitespace-normal wrap-anywhere">
                  {privacy ? m.reading_finish_review() : m.library_subject_entry_visibility()}
                </span>
                <span className="ms-auto min-w-0 whitespace-normal wrap-anywhere font-medium text-foreground">
                  {privacy && !entry
                    ? m.library_entry_review_absent()
                    : (privacy ? m.library_subject_entry() + ' · ' : '') + audienceLabel(shownAudience)}
                </span>
                <Pencil aria-hidden />
              </SelectItem>
              <SelectSeparator />
            </>
          )}
          {choices.map((choice) => (
            <SelectItem
              key={choice.value}
              disabled={choice.value === unknownStateValue}
              value={choice.value}
              aria-description={
                shownAudience ? m.library_subject_entry_visibility() + ' · ' + audienceLabel(shownAudience) : undefined
              }
            >
              <span className="min-w-0 whitespace-normal wrap-anywhere">{choice.label}</span>
            </SelectItem>
          ))}
          {reading && (
            <>
              <SelectSeparator />
              <SelectItem value={readingValue}>
                <BookCheckIcon aria-hidden />
                <span className="min-w-0 whitespace-normal wrap-anywhere">{m.reading_finish_action()}</span>
              </SelectItem>
            </>
          )}
          {manageLabel ? (
            <>
              <SelectSeparator />
              <SelectItem value={manageValue}>
                <SettingsIcon aria-hidden className="mt-0.5" />
                <span className="min-w-0 whitespace-normal wrap-anywhere">{manageLabel}</span>
              </SelectItem>
            </>
          ) : null}
        </SelectContent>
      </Select>
      {progressAction}
    </Group>
  );
}

function ReceivedValue({ entry, label }: { entry: EntryStateBasis; label: string }) {
  return <span data-entry-state-received-value>{entry ? label : m.library_entry_review_absent()}</span>;
}

function ConflictReview({
  conflict,
  entry,
  receivedLabel,
  canReview,
  onReview,
}: {
  conflict: EntryStateConflictIntent;
  entry: EntryStateBasis;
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
      <dl className="grid min-w-0 gap-x-4 gap-y-2 sm:grid-cols-[max-content_minmax(0,1fr)]">
        <dt className="font-medium text-muted-foreground">{m.library_entry_review_received()}</dt>
        <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">
          <ReceivedValue entry={entry} label={receivedLabel} />
        </dd>
        <dt className="font-medium text-muted-foreground">{m.library_entry_review_proposed()}</dt>
        <dd className="h-auto m-0 min-w-0 whitespace-normal break-words [overflow-wrap:anywhere]">
          {conflict.stateLabel} {conflict.audience && audienceLabel(conflict.audience)}
        </dd>
      </dl>
      {canReview ? (
        <Button type="button" variant="outline" className="ui-control mt-3" onClick={onReview}>
          {m.library_entry_review_conflict_review()}
        </Button>
      ) : null}
    </div>
  );
}

/** Retire private choices and outstanding focus requests when the viewer, read, or destination changes. */
export function SubjectEntryStateReview(props: Props) {
  return <EntryStateEditor key={`${props.mode ?? 'quick'}:${props.pickerKey ?? props.originKey}`} {...props} />;
}

function EntryStateEditor({
  subject,
  targetScope,
  entry,
  receivedLabel,
  stateOptions,
  mode = 'quick',
  locale,
  bookLayout = false,
  withReader = false,
  progressAction,
  originKey,
  lifetime,
  disabled,
  busy,
  uncertain,
  conflict,
  onSave,
  onManage,
  onReading,
  privacy,
  onDismissConflict,
}: Props) {
  const firstEdition = mode === 'save' && subject.type === 'bf:Instance' && !entry;
  const preference = useRecordDefault('state');
  const [firstAudience, setFirstAudience] = useState<RecordAudience | null>(null);
  if (entry && firstAudience !== null) setFirstAudience(null);
  const savedAudience = entry ? (entry.audience ?? 'private') : (firstAudience ?? preference);
  const [editingVisibility, setEditingVisibility] = useState(false);
  const headingId = useId();
  const [draft, setDraft] = useState<ReviewedEntryState | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingFlight = useRef<ReviewedEntryState | null>(null);
  const control = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const focus = useRef<'review' | 'control' | 'return' | null>(null);

  const basis = captureEntryStateBasis(entry);
  const currentConflict = conflict?.originKey === originKey ? conflict : null;
  const conflictAccepted =
    currentConflict?.hasAcceptedBasis &&
    entryStateBasisMatches(captureEntryStateBasis(currentConflict.acceptedEntry ?? null), entry);
  const locked = disabled || busy || saving || uncertain || (!!currentConflict && !conflictAccepted);
  const current = () =>
    !locked &&
    !savingFlight.current &&
    (!entry || entry.subjectId === subject.id) &&
    lifetime.current('library_entry.get', 'library_entry.put');

  function supported(choice: Pick<ReviewedEntryState, 'state' | 'stateLabel' | 'stateLabelLanguage'>) {
    return stateOptions.some(
      ({ id, label }) =>
        id === choice.state && label.text === choice.stateLabel && label.lang === choice.stateLabelLanguage,
    );
  }

  function matches(choice: ReviewedEntryState) {
    return (
      choice.originKey === originKey &&
      choice.lifetime === lifetime &&
      choice.subjectId === subject.id &&
      choice.subjectLabel === subject.label &&
      (choice.state !== entry?.state || choice.audience !== savedAudience) &&
      entryStateBasisMatches(choice.basis, entry) &&
      supported(choice)
    );
  }

  if (draft && !matches(draft)) {
    setDraft(null);
    setReviewing(false);
  }
  if (savingFlight.current && savingFlight.current.lifetime !== lifetime) {
    savingFlight.current = null;
    focus.current = null;
    setSaving(false);
  }

  // After a successful recheck the retry button is gone. Keep an existing focus, including the arrival heading.
  useLayoutEffect(() => {
    if (firstEdition && !locked && document.activeElement === document.body)
      control.current?.focus({ preventScroll: true });
  }, [firstEdition, locked]);

  useLayoutEffect(() => {
    if (!focus.current || busy || saving) return;
    const target = focus.current;
    focus.current = null;
    if (!lifetime.current('library_entry.get', 'library_entry.put')) return;
    if (target === 'review') heading.current?.focus();
    else if (target === 'control' || document.activeElement === document.body) control.current?.focus();
  }, [draft, reviewing, lifetime, busy, saving]);

  async function save(choice: ReviewedEntryState) {
    if (!current() || !matches(choice)) return;
    savingFlight.current = choice;
    setSaving(true);
    try {
      const response = await onSave(choice);
      if (savingFlight.current !== choice) return;
      // The slot owns the exact command and its retry once a write is uncertain.
      if (editingVisibility || !response || ['saved', 'conflict', 'closed', 'unavailable'].includes(response.result)) {
        closeEditor();
        setReviewing(false);
        focus.current = 'return';
      }
    } finally {
      if (savingFlight.current === choice) {
        savingFlight.current = null;
        setSaving(false);
      }
    }
  }

  function choose(value: string, audience: RecordAudience = draft?.audience ?? savedAudience) {
    if (!current()) return;
    if (value === readingValue) {
      onReading?.(control.current);
      return;
    }
    if (mode === 'quick' && value === visibilityValue) {
      if (!entry) setFirstAudience(audience);
      setEditingVisibility(true);
      return;
    }
    if (mode === 'quick' && value === manageValue) {
      onManage?.();
      return;
    }
    const option = stateOptions.find(({ id }) => id === value);
    if (!option) return;
    if (option.id === entry?.state && audience === savedAudience) {
      if (draft) {
        if (editingVisibility) setDraft(null);
        else discard();
      }
      return;
    }
    const choice: ReviewedEntryState = {
      audience,
      subjectId: subject.id,
      subjectLabel: subject.label,
      state: option.id,
      stateLabel: option.label.text,
      stateLabelLanguage: option.label.lang,
      basis,
      originKey,
      lifetime,
    };
    if (mode === 'quick' && !editingVisibility) {
      if (audience === 'private') {
        void save(choice);
        return;
      }
      setEditingVisibility(true);
    }
    setDraft(choice);
    setReviewing(mode === 'save');
    if (mode === 'save' && !reviewing) focus.current = 'review';
    else if (currentConflict) focus.current = 'control';
    if (currentConflict) onDismissConflict();
  }

  function closeEditor() {
    setEditingVisibility(false);
    setFirstAudience(null);
    setDraft(null);
  }

  function discard() {
    setDraft(null);
    setReviewing(false);
    focus.current = 'control';
  }

  const audienceField = (
    <RecordAudienceField
      {...((bookLayout || editingVisibility) && mode === 'quick'
        ? { label: m.library_subject_entry_visibility() }
        : {})}
      value={draft?.audience ?? savedAudience}
      disabled={locked}
      onChange={(value) => {
        if (!current()) return;
        if (!entry && !draft) {
          setFirstAudience(value);
          return;
        }
        const state = draft?.state ?? entry?.state;
        if (state) choose(state, value);
      }}
    />
  );
  const discardButton = draft && (
    <Button type="button" variant="outline" className="ui-control" disabled={saving || busy} onClick={discard}>
      {m.library_entry_review_discard()}
    </Button>
  );
  const saveButton = (mode !== 'quick' || editingVisibility) && (
    <Button type="button" className="ui-control" disabled={!draft || locked} onClick={() => draft && void save(draft)}>
      {busy || saving ? <Loader2Icon aria-hidden className="animate-spin motion-reduce:animate-none" /> : null}
      {(draft?.audience ?? savedAudience) === 'public'
        ? m.library_subject_entry_save_public()
        : firstEdition
          ? m.library_edition_confirm()
          : mode === 'save'
            ? m.library_entry_review_save()
            : m.library_entry_management_save()}
    </Button>
  );

  return (
    <div
      data-library-entry
      className={cn('flex min-w-0 max-w-full flex-wrap items-start gap-2', bookLayout && 'w-full')}
    >
      {draft && reviewing ? (
        <section
          aria-labelledby={headingId}
          data-entry-state-review-card
          className="min-w-0 max-w-2xl basis-full [overflow-wrap:anywhere]"
        >
          <h3 ref={heading} id={headingId} tabIndex={-1} className="m-0 text-base font-semibold">
            {m.library_entry_review_heading()}
          </h3>
          <dl className="my-2 divide-y border-y text-sm">
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-1">
              <dt className="text-muted-foreground">{m.library_entry_review_received()}</dt>
              <dd className="m-0 min-w-0">
                {firstEdition ? (
                  m.library_edition_absent()
                ) : (
                  <ReceivedValue entry={draft.basis} label={receivedLabel} />
                )}
              </dd>
            </div>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-1">
              <dt className="text-muted-foreground">{m.library_entry_review_proposed()}</dt>
              <dd className="m-0 min-w-0">
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control h-auto max-w-full whitespace-normal"
                  disabled={locked}
                  onClick={() => {
                    if (!current()) return;
                    setReviewing(false);
                    focus.current = 'control';
                  }}
                >
                  <span lang={draft.stateLabelLanguage}>{draft.stateLabel}</span>
                  <Pencil aria-hidden />
                  <span className="sr-only">{m.library_entry_review_edit()}</span>
                </Button>
              </dd>
            </div>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-1">
              <dt className="text-muted-foreground">{m.library_record_visibility()}</dt>
              <dd className="m-0 min-w-0">{audienceField}</dd>
            </div>
          </dl>
          {firstEdition && draft.state === 'in_progress' && (
            <p className="text-sm text-muted-foreground">{m.library_edition_follow_hint()}</p>
          )}
          <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2">
            {saveButton}
            {discardButton}
          </div>
        </section>
      ) : (
        <>
          {firstEdition && !draft && <p className="text-sm text-muted-foreground">{m.library_edition_review_hint()}</p>}
          <LibraryStateSelect
            targetScope={targetScope}
            placeholder={
              firstEdition
                ? m.library_goodreads_choose_state()
                : viewingSubject(subject.type)
                  ? m.video_viewing_status()
                  : undefined
            }
            bookLayout={bookLayout && mode !== 'manage'}
            withReader={withReader}
            progressAction={progressAction}
            reading={!!onReading && !draft && !conflict}
            privacy={!!privacy}
            disabled={locked}
            busy={mode === 'quick' && (busy || saving)}
            entry={entry}
            receivedLabel={receivedLabel}
            draft={mode === 'quick' ? null : draft}
            audience={mode === 'quick' ? savedAudience : undefined}
            stateOptions={stateOptions}
            manageLabel={
              mode === 'quick' && onManage ? libraryEntryTitle(subject.type, locale ?? getLocale()) : undefined
            }
            onChoose={choose}
            control={control}
          />
          {mode === 'quick' ? (
            <ResponsiveDialog
              open={editingVisibility}
              onOpenChange={(open) => {
                if (!open) closeEditor();
              }}
              title={privacy ? m.reading_finish_review() : m.library_subject_entry()}
              description={[subject.label, targetScope].filter(Boolean).join(' · ')}
              closeLabel={m.library_entry_reading_close()}
              finalFocus={() => control.current ?? false}
              className={privacy ? 'sm:max-w-lg' : 'sm:max-w-sm'}
            >
              {editingVisibility && (
                <div className="grid gap-4 pb-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {m.library_subject_entry()}
                    <LibraryStateSelect
                      bookLayout={false}
                      disabled={locked}
                      busy={busy || saving}
                      entry={entry}
                      receivedLabel={receivedLabel}
                      draft={draft}
                      stateOptions={stateOptions}
                      manageLabel={undefined}
                      onChoose={choose}
                      control={null}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {m.library_subject_entry_visibility()}
                    {audienceField}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      disabled={saving || busy}
                      onClick={closeEditor}
                    >
                      {m.action_cancel()}
                    </Button>
                    {saveButton}
                  </div>
                  {privacy?.(current, closeEditor)}
                </div>
              )}
            </ResponsiveDialog>
          ) : mode === 'manage' ? (
            audienceField
          ) : null}
          {mode === 'manage' ? (
            <>
              {saveButton}
              {discardButton}
            </>
          ) : mode === 'save' && draft ? (
            <div className="flex min-w-0 max-w-2xl basis-full flex-wrap items-center gap-2" data-entry-state-editing>
              <p className="m-0 min-w-0 text-sm wrap-anywhere">
                <span className="font-medium">{m.library_entry_review_proposed()}: </span>
                {draft.stateLabel}
              </p>
              <Button
                type="button"
                className="ui-control"
                disabled={locked}
                onClick={() => {
                  if (!current() || !matches(draft)) return;
                  setReviewing(true);
                  focus.current = 'review';
                }}
              >
                {m.library_entry_review_review_choice()}
              </Button>
              {discardButton}
            </div>
          ) : null}
        </>
      )}
      {mode !== 'quick' && !draft && currentConflict && conflictAccepted ? (
        <ConflictReview
          conflict={currentConflict}
          entry={basis}
          receivedLabel={receivedLabel}
          canReview={
            !locked &&
            (currentConflict.state !== entry?.state || (currentConflict.audience ?? savedAudience) !== savedAudience) &&
            supported(currentConflict)
          }
          onReview={() => choose(currentConflict.state, currentConflict.audience)}
        />
      ) : null}
    </div>
  );
}
