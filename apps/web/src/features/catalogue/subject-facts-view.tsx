import {
  ArtworkProposal,
  ArtworkStatementPreview,
  ArtworkCredit,
  artworkStatementLabel,
} from '../../subject/artwork-editor';
import {
  canSaveCounts,
  countConflict,
  countIsCurrent,
  editCountStatement,
  isBookCount,
  maintainedCount,
  type CountReceipt,
} from './book-counts';
import { sendCountDrafts } from './book-count-submission';
import type { CountSuggestion } from './book-count-estimate';
import { secondaryIntroduction } from '../../subject/about-selection';
import { isPostPlacement } from '@rezics/definitions/about-post';
import { useReplyCitation, type ReplySource } from './reply-citation';
import { EditionChapterCheck, SerialBasis, verifyEditionSerial } from './edition-chapter-check';
import { isLocale } from '../../paraglide/runtime.js';
import { editorRequest } from './editor-request';
import { csrfHeaders } from '../../session/browser-state';
import { EditionCorrectionIdentity } from './edition-correction-identity';
import { useCorrectionFieldReturn, useCorrectionFieldTarget } from './correction-field-return';
import { CorrectionEntry } from './correction-entry';
import { correctionFieldId } from './correction-field-address';
import { LANGUAGE_PROPERTY } from '../../subject/language';
import { useCatalogueOutcomeFocus } from './catalogue-return-focus';
import { chapterProposalReturn } from './chapter-proposal-visit';
import { creditLabel } from './work-roles';
import { roleFirst } from './role-options';
import { SubjectEditHeading, SubjectFieldIndex } from './subject-edit-layout';
import { AnchoredDisclosure } from '../anchored-disclosure';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Link } from '@tanstack/react-router';
import { QueryClientContext } from '@tanstack/react-query';
import { SubjectChangesLink } from './subject-changes-link';
import { SubjectTermsEntry } from './subject-terms-entry';
import { factChoices, FactDistinction } from './fact-choices';
import { watchDestinations } from './watch-evidence';
import { StatementSummary } from './statement-summary';
import { StatementReferenceGroups } from './statement-reference-groups';
import {
  catalogueEditor,
  useEditorLifetime,
  useEditorWorkspaceLifetime,
  useCurrentReadingVisible,
  useCurrentReadingActive,
} from './editor-lifetime';
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ComponentProps, MouseEvent, ReactNode, RefObject, Ref } from 'react';
import {
  AuthoringDepartureBoundary,
  useAuthoringDeparture,
  type AuthoringLocation,
} from '../../threads/authoring-departure';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../../paraglide/messages.js';
import { FactRow, FactRows, FactValue } from '../pages/fact-rows';
import { pageText } from '../pages/shared';
import { subjectHref } from '../../subject/subject-href';
import { CandidateReview } from '../../subject/candidate-review';
import {
  candidateContext,
  type CandidateFailure,
  type NativeOperationAvailability,
  type CandidateTransport,
} from '../../subject/candidates';
import {
  currentEditionDateDraft,
  editionDateComparison,
  restoreEditionDateDraft,
} from '../../subject/correction-resubmission';
import { confirmedContributionOperation } from './contribution-lifecycle';
import { DefinitionGuideLink } from './definition-guide-view';
import { AuthoredFieldEntry } from './authored-field-entry';
import { EditorFailure, PartValue, StatementFields, StatementViolationLinks } from './statement-editor-view';
import { correctionInspectionAvailability, correctionProposalAvailability, type EditorRead } from './statement-editor';
import { presentStatementViolations, type StatementFeedback } from './statement-validation-presentation';
import {
  applyReuse,
  captureReuse,
  citesUrl,
  cloneReferenceGroup,
  type ReuseCapture,
  type ReuseRefusal,
  type ReuseSource,
} from './reference-reuse';
import { ReferenceReusePanel } from './reference-reuse-view';
import { FactReviewIdentity, FactReviewPath, FactsChangedReview, FactsResultBoard } from './subject-facts-review';
import {
  advanceChangedSetReview,
  changedSetFingerprint,
  factChanged,
  factGroups,
  factHolder,
  factLimit,
  factLocked,
  factWritable,
  includedChanges,
  projectChangedSet,
  sealFacts,
  sendFacts,
  stageFact,
  type ChangedSetReview,
  type FactDraft,
  type FactsCurrent,
  type FactsTransport,
} from './subject-facts';

// Profile-guided editors share the existing field controls, partial outcomes and exact review.
export { ExactReview };
export { SelectedFacts };
export type { CountSuggestion };

const factActionClassName = 'ui-control';

type ReviewAddress = {
  property: string;
  candidate: string;
  context?: string;
  returnHref?: string;
  returnLabel?: string;
  returnUnavailable?: boolean;
  session?: string | undefined;
};
/** Refresh preserves an explicit source only while that exact statement remains selected. */
export function reconcileFactSource(source: string, selected: readonly { id: string }[]): string {
  return selected.some((statement) => statement.id === source) ? source : '';
}

export type FactsProfile = {
  properties: (read: FactsCurrent) => string[];
  title: string;
  intro: string;
  empty: string;
  path: string;
  /** Optional installed profile address, including its validated local visit query. */
  editorHref?: string | undefined;
  /** Optional public Subject address for the current profile presentation. */
  publicHref?: string | undefined;
  /** Optional review address projection for profiles with a bounded visit origin. */
  reviewHref?: ((property: string, candidate: string) => string) | undefined;
  onReviewIntent?: (() => void) | undefined;
};
export { FactField };
function ExactReview({
  address,
  id,
  locale,
  review,
  onClose,
  onRepair,
}: {
  address: ReviewAddress;
  id: string;
  locale: string;
  review: (property: string, session?: string, context?: string) => CandidateTransport;
  onClose?: () => void;
  onRepair?: ComponentProps<typeof CandidateReview>['onRepair'];
}) {
  const transport = useMemo(
    () => review(address.property, address.session, address.context),
    [review, address.property, address.session, address.context],
  );
  return (
    <CandidateReview
      id={id}
      locale={locale}
      initialProperty={address.property}
      exactCandidate={address.candidate}
      {...(address.context === candidateContext ? {} : { context: address.context })}
      {...(address.returnHref ? { returnHref: address.returnHref } : {})}
      {...(address.returnLabel ? { returnLabel: address.returnLabel } : {})}
      {...(address.returnUnavailable !== undefined ? { returnUnavailable: address.returnUnavailable } : {})}
      transport={transport}
      {...(onClose ? { onClose } : {})}
      onRepair={onRepair}
    />
  );
}

/** Every public selected assertion stays distinct, including qualifiers and statement-level citations. */
function SelectedFacts({
  property,
  read,
  locale,
  comparing,
  editImage,
  choices = factChoices(read, property, locale),
}: {
  property: string;
  read: FactsCurrent;
  locale: string;
  choices?: ReturnType<typeof factChoices>;
  comparing?: boolean;
  editImage?: (statement: string, index: number) => ReactNode;
}) {
  const o = { locale: locale as never };
  const selected = read.public.subject.statements[property] ?? [];
  const watches = watchDestinations(read.public.subject.statements['rezics:watchUrl']);
  if (property === 'schema:image' && selected.length) {
    return (
      <section className="col-span-full min-w-0 space-y-2">
        {comparing && (
          <ContentItemHeading level={4} className="text-sm font-semibold text-muted-foreground">
            {m.candidate_current({}, o)}
          </ContentItemHeading>
        )}
        <ol className="grid min-w-0 grid-cols-3 gap-3">
          {selected.map((statement, index) => (
            <li key={statement.id} className="min-w-0 space-y-1">
              <ArtworkStatementPreview statement={statement} locale={locale} variant="tile" />
              {editImage && <div className="flex justify-center">{editImage(statement.id, index)}</div>}
            </li>
          ))}
        </ol>
        <details className="text-sm">
          <NativeDisclosureSummary className="min-h-10">{m.subject_sources({}, o)}</NativeDisclosureSummary>
          <ol className="grid gap-5 sm:grid-cols-3">
            {selected.map((statement, index) => (
              <li key={statement.id} className="min-w-0">
                <StatementSummary
                  statement={statement}
                  read={read}
                  locale={locale}
                  primary={
                    <div className="space-y-2">
                      <p className="font-medium">{m.facts_selected_value({ number: index + 1 }, o)}</p>
                      <ArtworkCredit statement={statement.id} locale={locale} />
                    </div>
                  }
                />
              </li>
            ))}
          </ol>
        </details>
      </section>
    );
  }
  return (
    <section className="min-w-0 space-y-3 [overflow-wrap:anywhere] [&_a]:min-h-11 [&_a]:inline-flex [&_a]:max-w-full [&_a]:items-center [&_a]:whitespace-normal [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring">
      <ContentItemHeading level={4} className={comparing ? 'text-sm font-semibold text-muted-foreground' : 'sr-only'}>
        {m.candidate_current({}, o)}
      </ContentItemHeading>
      {!selected.length && <p className="text-sm text-muted-foreground">{m.facts_no_value({}, o)}</p>}
      <ol className="min-w-0 space-y-3 divide-y divide-border">
        {selected.map((statement) => (
          <li key={statement.id} className="min-w-0 not-first:pt-3">
            <ContentItemFrame as="div" className="min-w-0 space-y-1">
              <div className="min-w-0 text-base leading-relaxed md:pt-1">
                <PartValue part={statement} read={read} locale={locale} watches={watches} />{' '}
                <FactDistinction choice={choices.get(statement.id)} locale={locale} />
                {!comparing && maintainedCount(read, property, statement.id) && (
                  <p className="text-sm text-muted-foreground">{m.book_count_automatic({}, o)}</p>
                )}
              </div>
              {!!statement.qualifiers.length && (
                <FactRows>
                  {roleFirst(statement.qualifiers).map((part, index) => {
                    const friendly = creditLabel(part.property.id, locale);
                    const label = friendly
                      ? { text: friendly, lang: locale }
                      : pageText(read.release.properties[part.property.id]?.labels, locale);
                    return (
                      <FactRow
                        key={index}
                        label={label.text || m.subject_value_unlabelled({}, o)}
                        labelLang={label.lang}
                      >
                        <FactValue>
                          <PartValue part={part} read={read} locale={locale} watches={watches} />
                        </FactValue>
                      </FactRow>
                    );
                  })}
                </FactRows>
              )}
              {!!statement.references.length && (
                <details className="text-sm">
                  <NativeDisclosureSummary className="min-h-10">
                    {m.subject_sources({}, o)} ({statement.references.length})
                  </NativeDisclosureSummary>
                  <StatementReferenceGroups
                    references={statement.references}
                    locale={locale}
                    label={(id) => pageText(read.release.properties[id]?.labels, locale)}
                    value={(part) => <PartValue part={part} read={read} locale={locale} watches={watches} />}
                  />
                </details>
              )}
            </ContentItemFrame>
          </li>
        ))}
      </ol>
    </section>
  );
}

// One captured-instance discard decision serves admitted fields and retained private assertions.
function FactDiscard({
  read,
  draft,
  busy,
  label,
  locale,
  row,
  onDiscard,
}: {
  read: FactsCurrent;
  draft: FactDraft;
  busy: boolean;
  label: string;
  locale: string;
  row: RefObject<HTMLElement | null>;
  onDiscard: (draft: FactDraft) => void;
}) {
  const o = { locale: locale as never };
  const locked = factLocked(draft);
  const discardTrigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  type Decision = { draft: FactDraft; read: FactsCurrent; active: () => boolean };
  const [pending, setPending] = useState<Decision | null>(null);
  const active = useCurrentReadingActive();
  const visible = useCurrentReadingVisible();
  const latest = useRef({ draft, read, busy, visible, onDiscard, decision: null as Decision | null });
  latest.current = { ...latest.current, draft, read, busy, visible, onDiscard };
  const confirming =
    !!pending &&
    latest.current.decision === pending &&
    pending.draft === draft &&
    pending.read === read &&
    pending.active() &&
    active() &&
    visible;
  if (pending && latest.current.decision === pending && !confirming) {
    latest.current.decision = null;
    setPending(null);
  }
  useLayoutEffect(() => {
    if (confirming && !busy) cancel.current?.focus();
  }, [confirming, busy]);
  useLayoutEffect(
    () => () => {
      latest.current.decision = null;
    },
    [],
  );
  function retire(decision: Decision, apply?: () => void) {
    if (latest.current.decision !== decision) return false;
    latest.current.decision = null;
    flushSync(() => {
      apply?.();
      setPending(null);
    });
    return true;
  }
  function cancelDiscard() {
    const now = latest.current;
    if (!pending || now.decision !== pending) return;
    if (
      !pending.active() ||
      !active() ||
      !now.visible ||
      now.read !== pending.read ||
      now.draft !== pending.draft ||
      !row.current?.isConnected
    ) {
      retire(pending);
      return;
    }
    if (now.busy || !retire(pending)) return;
    discardTrigger.current?.focus();
  }
  function discard() {
    const now = latest.current;
    if (!pending || now.decision !== pending) return;
    if (
      !pending.active() ||
      !active() ||
      !now.visible ||
      now.read !== pending.read ||
      now.draft !== pending.draft ||
      !row.current?.isConnected
    ) {
      retire(pending);
      return;
    }
    if (now.busy || now.draft.command || factLocked(now.draft)) return;
    const form = row.current.closest('form');
    if (!retire(pending, () => now.onDiscard?.(pending.draft))) return;
    const selector =
      'select:not(:disabled), button:not(:disabled):not([hidden]), input:not(:disabled):not([type="hidden"])';
    (row.current?.querySelector<HTMLElement>(selector) ?? form?.querySelector<HTMLElement>(selector))?.focus();
  }
  return (
    <div className="space-y-2">
      <Button
        ref={discardTrigger}
        type="button"
        variant="outline"
        hidden={confirming}
        disabled={busy || locked || !!draft.command}
        className={factActionClassName}
        onClick={() => {
          const now = latest.current;
          if (
            !now.decision &&
            active() &&
            now.visible &&
            !now.busy &&
            now.read === read &&
            now.draft === draft &&
            !!row.current?.isConnected &&
            !draft.command &&
            !factLocked(draft)
          ) {
            const decision = { draft, read, active };
            now.decision = decision;
            setPending(decision);
          }
        }}
      >
        {m.album_remove_draft({ field: label }, o)}
      </Button>
      {confirming && (
        <div
          role="group"
          aria-label={m.candidate_confirm_title({ action: m.album_remove_draft({ field: label }, o) }, o)}
          className="space-y-2"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelDiscard();
            }
          }}
        >
          <p>{m.candidate_confirm_title({ action: m.album_remove_draft({ field: label }, o) }, o)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              ref={cancel}
              type="button"
              variant="outline"
              disabled={busy}
              onClick={cancelDiscard}
            >
              {m.candidate_cancel({}, o)}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="destructive"
              disabled={busy || locked || !!draft.command}
              onClick={discard}
            >
              {m.album_remove_draft({ field: label }, o)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function FactField({
  serialOutcome,
  replyUrl,
  readReports,
  guestTarget,
  fieldId,
  summaryId,
  reviewPath,
  property,
  read,
  locale,
  draft,
  busy,
  canStage,
  onStage,
  onChange,
  onDiscard,
  href,
  editorHref,
  reviewHref,
  onReview,
  onReuse,
  focusReference,
  inspectionAvailability,
}: {
  serialOutcome: RefObject<HTMLDivElement | null> | undefined;
  replyUrl?: string | undefined;
  readReports?: FactsTransport['readReports'];
  guestTarget?: ((property: string, source: string | null) => string) | undefined;
  fieldId?: string | undefined;
  summaryId?: string | undefined;
  reviewPath?: ((draft: FactDraft) => ReactNode) | undefined;
  property: string;
  read: FactsCurrent;
  locale: string;
  draft?: FactDraft | undefined;
  busy: boolean;
  canStage: boolean;
  onStage: (source: string | null) => void;
  onChange: (draft: FactDraft, original: FactDraft) => void;
  onDiscard?: ((draft: FactDraft) => void) | undefined;
  href: string;
  editorHref?: string | undefined;
  reviewHref?: FactsProfile['reviewHref'];
  onReview: (address: ReviewAddress) => void;
  onReuse?: ((index: number, keyboard: boolean) => void) | undefined;
  focusReference?: { index: number; nonce: number } | undefined;
  inspectionAvailability?: NativeOperationAvailability | undefined;
}) {
  const o = { locale: locale as never };
  const visible = useCurrentReadingVisible();
  const active = useCurrentReadingActive();
  const definition = read.release.properties[property]!;
  const label = pageText(definition.labels, locale).text || m.subject_value_unlabelled({}, o);
  const selected = read.public.subject.statements[property] ?? [];
  const selection = JSON.stringify(selected.map((statement) => statement.id));
  const [choice, setChoice] = useState({
    source: selected.length === 1 ? selected[0]!.id : '',
    automatic: selected.length === 1,
    unavailable: false,
    selection,
  });
  const { source, unavailable: sourceUnavailable } = choice;
  if (choice.selection !== selection) {
    const next = reconcileFactSource(choice.source, selected);
    setChoice({
      source: choice.automatic && selected.length > 1 ? '' : next,
      automatic: false,
      unavailable: choice.unavailable || (!!choice.source && !next),
      selection,
    });
  }
  const sourceId = useId();
  const recoveryId = useId();
  const includeId = useId();
  const feedbackId = useId();
  // A withdrawn correction must never fall through to staging an additional assertion.
  const sourceSelected = selected.some((statement) => statement.id === source);
  const canEdit = canStage && !busy && (sourceSelected || (!selected.length && !sourceUnavailable));
  const choices = factChoices(read, property, locale);
  const sourceIndex = draft?.source ? selected.findIndex((item) => item.id === draft.source) : -1;
  const locked = !!draft && factLocked(draft);
  const conflict = draft && !locked && countConflict(read, draft);
  const canCheckSerial = !!serialOutcome && !conflict && canSaveCounts(read);
  const offerKeep =
    draft?.countChange &&
    maintainedCount(read, property, draft.source) &&
    (draft.countChange === 'keep' || !factChanged(draft));
  const invalidResult = draft?.result?.ok === false && draft.result.reason === 'invalid' ? draft.result : undefined;
  // Result and statement travel in the same draft; editing any part clears this positional feedback.
  const feedback: StatementFeedback | undefined =
    draft && invalidResult?.errors?.length
      ? {
          id: feedbackId,
          errors: presentStatementViolations(invalidResult.errors, draft.statement, read.release, locale, feedbackId),
        }
      : undefined;
  const row = useRef<HTMLElement>(null);
  const returning = useCorrectionFieldReturn(row, property, visible && !guestTarget);
  const privateHeadingId = useId();
  const latestOpening = useRef({ read, property, locale, href, editorHref, draft, visible });
  latestOpening.current = { read, property, locale, href, editorHref, draft, visible };
  function stage(event: MouseEvent<HTMLButtonElement>, source: string | null) {
    const opener = event.currentTarget;
    const document = opener.ownerDocument;
    const originalRow = row.current;
    if (!active() || !visible || draft || busy || !canStage || !originalRow?.isConnected || opener.disabled) return;
    const keyboard = event.detail === 0;
    if (keyboard && document.activeElement !== opener) {
      onStage(source);
      return;
    }
    // Admission is synchronous in all consumers. Keep focus intent inside that same
    // transaction: a refusal must not attach itself to a later draft or reading.
    let moved = false;
    const cancel = () => {
      moved = true;
    };
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    try {
      flushSync(() => onStage(source));
    } finally {
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
    }
    const now = latestOpening.current;
    const focused = document.activeElement;
    if (
      moved ||
      !active() ||
      !now.visible ||
      now.read !== read ||
      now.property !== property ||
      now.locale !== locale ||
      now.href !== href ||
      now.editorHref !== editorHref ||
      row.current !== originalRow ||
      !originalRow.isConnected ||
      !now.draft ||
      now.draft.property !== property ||
      now.draft.source !== source ||
      now.draft.command ||
      now.draft.result ||
      opener.isConnected ||
      (focused && focused !== document.body && focused !== document.documentElement)
    )
      return;
    const heading = document.getElementById(privateHeadingId);
    if (heading?.isConnected && originalRow.contains(heading) && !heading.closest('[hidden]')) {
      if (keyboard) heading.focus({ preventScroll: true });
      heading.scrollIntoView?.({ block: 'start' });
    }
  }
  if (!visible) return null;
  const artwork = property === 'schema:image' && !!selected.length;
  const inlineEdit =
    !draft && !sourceUnavailable && (!selected.length || (choice.automatic && !definition.multivalued));
  const newField = !!fieldId && !!draft && !draft.source && !sourceUnavailable && !selected.length;
  const editButton =
    guestTarget && canEdit ? (
      <CorrectionEntry
        returnTo={guestTarget(property, sourceSelected ? source : null)}
        label={m.facts_edit_field({}, o)}
        className={factActionClassName}
      />
    ) : (
      <Button
        type="button"
        variant="outline"
        className={factActionClassName}
        disabled={!canEdit}
        onClick={(event) => {
          if (canEdit) stage(event, sourceSelected ? source : null);
        }}
      >
        {m.facts_edit_field({}, o)}
      </Button>
    );
  return (
    <section
      ref={row}
      id={correctionFieldId(property)}
      tabIndex={returning ? -1 : undefined}
      aria-label={label}
      className="min-w-0 scroll-mt-24 [overflow-wrap:anywhere]"
    >
      <ContentItemFrame
        as="div"
        className={
          artwork
            ? 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-border py-3'
            : fieldId
              ? 'grid min-w-0 gap-y-2 border-b border-border py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.2fr)] md:items-start md:gap-x-5'
              : 'min-w-0 space-y-2 border-b py-3'
        }
      >
        <div
          className={
            fieldId
              ? 'flex min-w-0 flex-wrap items-center justify-between gap-2 md:contents'
              : 'flex min-w-0 flex-wrap items-center justify-between gap-2'
          }
        >
          <ContentItemHeading
            id={fieldId}
            tabIndex={fieldId ? -1 : undefined}
            lang={pageText(definition.labels, locale).lang}
            level={3}
            className="scroll-mt-24 py-1 text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            {artwork ? m.thread_inspection_images_unit({}, o) : label}
          </ContentItemHeading>
          {inlineEdit &&
            (fieldId ? (
              <div className="min-w-0 md:col-start-3 md:row-start-1 md:justify-self-end">{editButton}</div>
            ) : (
              editButton
            ))}
        </div>
        {!newField && (
          <SelectedFacts
            property={property}
            read={read}
            locale={locale}
            comparing={!!draft}
            choices={choices}
            {...(artwork &&
              !draft && {
                editImage: (statement: string, index: number) =>
                  guestTarget ? (
                    <CorrectionEntry
                      returnTo={guestTarget(property, statement)}
                      label={m.facts_edit_field({}, o)}
                      className={factActionClassName}
                    />
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className={factActionClassName}
                      disabled={!canStage || busy}
                      aria-label={[
                        m.facts_edit_field({}, o),
                        artworkStatementLabel(selected[index]!, locale),
                        m.facts_selected_value({ number: index + 1 }, o),
                      ].join(' · ')}
                      onClick={(event) => stage(event, statement)}
                    >
                      {m.library_collection_edit({}, o)}
                    </Button>
                  ),
              })}
          />
        )}
        {inlineEdit ? null : !draft ? (
          <div
            className={
              artwork
                ? 'col-start-2 row-start-1 flex max-w-56 flex-wrap gap-2 justify-end'
                : fieldId
                  ? 'flex min-w-0 flex-wrap gap-2 md:col-start-3 md:row-start-1 md:justify-end'
                  : 'flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end md:col-start-2'
            }
          >
            {sourceUnavailable && (
              <p id={recoveryId} role="status" className="w-full text-sm text-muted-foreground">
                {m.facts_source_unavailable({}, o)}
              </p>
            )}
            {!artwork && !!selected.length && !choice.automatic && (
              <Field className="w-full min-w-0 sm:min-w-48 sm:flex-1">
                <FieldLabel className="min-w-0 flex-wrap [overflow-wrap:anywhere]" htmlFor={sourceId}>
                  {m.facts_choose_value({}, o)}
                </FieldLabel>
                <Select
                  disabled={busy || !canStage}
                  value={source === '' ? null : source}
                  onValueChange={(nextSelectValue) => {
                    if (!active()) return;
                    const next = nextSelectValue ?? '';
                    setChoice({
                      source: next,
                      automatic: false,
                      selection,
                      unavailable: sourceUnavailable && !selected.some((statement) => statement.id === next),
                    });
                  }}
                >
                  <SelectTrigger
                    id={sourceId}
                    className="min-h-11 w-full min-w-0 whitespace-normal wrap-anywhere data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none"
                    aria-label={m.facts_choose_value({}, o)}
                    aria-describedby={sourceUnavailable ? recoveryId : undefined}
                    aria-invalid={sourceUnavailable}
                  >
                    <SelectValue>{choices.get(source)?.label ?? m.correction_choose({}, o)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                      {selected.map((statement) => (
                        <SelectItem key={statement.id} value={statement.id}>
                          {choices.get(statement.id)?.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
            <div
              className={
                fieldId
                  ? 'flex min-w-0 flex-wrap gap-2 md:justify-end'
                  : 'flex min-w-0 flex-col flex-wrap gap-2 sm:flex-row'
              }
            >
              {!artwork && editButton}
              {(!!selected.length || sourceUnavailable) &&
                definition.multivalued &&
                (guestTarget ? (
                  <CorrectionEntry
                    returnTo={guestTarget(property, null)}
                    label={m.facts_add_value({}, o)}
                    className={factActionClassName}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className={factActionClassName}
                    disabled={busy || !canStage}
                    onClick={(event) => stage(event, null)}
                  >
                    {m.facts_add_value({}, o)}
                  </Button>
                ))}
            </div>
          </div>
        ) : (
          <div className="col-span-full min-w-0 space-y-4 border-t pt-4">
            <ContentItemHeading
              id={privateHeadingId}
              data-fact-holder={factHolder(draft)}
              tabIndex={-1}
              level={4}
              className="scroll-mt-24 text-base font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
            >
              {draft.result?.ok ? label : draft.countChange ? m.book_count_draft({}, o) : m.facts_private({}, o)}
              {!draft.countChange && draft.source && (sourceIndex < 0 || selected.length > 1) && (
                <>
                  {' '}
                  ·{' '}
                  {sourceIndex < 0
                    ? m.correction_stale({}, o)
                    : artwork
                      ? [m.facts_review_current({}, o), artworkStatementLabel(selected[sourceIndex]!, locale)].join(
                          ' · ',
                        )
                      : [m.facts_review_current({}, o), choices.get(draft.source)?.label].join(' · ')}
                </>
              )}
            </ContentItemHeading>
            {fieldId && !draft.result?.ok && <FactReviewIdentity read={read} locale={locale} />}
            {!draft.result?.ok && (
              <fieldset disabled={busy || locked} className="space-y-5">
                {offerKeep && (
                  <Field orientation="horizontal" className="min-w-0">
                    <Checkbox
                      id={includeId}
                      checked={draft.countChange === 'keep'}
                      disabled={busy || locked}
                      onCheckedChange={(keep) =>
                        onChange(
                          {
                            ...draft,
                            countChange: keep === true ? 'keep' : 'set',
                            included: true,
                            command: undefined,
                            result: undefined,
                          },
                          draft,
                        )
                      }
                    />
                    <FieldLabel className="min-h-11 items-center whitespace-normal" htmlFor={includeId}>
                      {m.book_count_keep({}, o)}
                    </FieldLabel>
                  </Field>
                )}
                {draft.countChange === 'clear' ? (
                  <p>{m.book_count_removal({}, o)}</p>
                ) : (
                  <StatementFields
                    countCheck={
                      serialOutcome &&
                      draft.countChange === 'set' &&
                      !locked &&
                      isLocale(locale) &&
                      (draft.serial || canCheckSerial) && (
                        <EditionChapterCheck
                          key={factHolder(draft)}
                          outcome={serialOutcome}
                          edition={read.public.subject.id}
                          allowed={canCheckSerial}
                          locale={locale}
                          draft={draft}
                          change={(next) => {
                            onChange(next, draft);
                            // After access loss, restoring the typed value removes the comparison controls.
                            if (!canCheckSerial) document.getElementById(privateHeadingId)?.focus();
                          }}
                        />
                      )
                    }
                    directCount={!!draft.countChange}
                    localDraft={!!draft.countChange}
                    heading={newField ? 'parent' : 'h4'}
                    draft={draft.statement}
                    replyUrl={replyUrl}
                    readReports={readReports}
                    current={{ ...read, source: selected.find((item) => item.id === draft.source) ?? null }}
                    locale={locale}
                    feedback={feedback}
                    change={(statement) =>
                      onChange(
                        draft.countChange
                          ? editCountStatement(draft, statement)
                          : { ...draft, statement, command: undefined, result: undefined },
                        draft,
                      )
                    }
                    guideReturn={`${href}/edit`}
                    {...(editorHref ? { guideReturn: editorHref } : {})}
                    reuse={onReuse && factWritable(draft) ? { disabled: busy || locked, onReuse } : undefined}
                    focusReference={focusReference}
                  />
                )}
                {draft.countChange && draft.source && (
                  <Button
                    type="button"
                    variant="outline"
                    className={factActionClassName}
                    onClick={() =>
                      onChange(
                        {
                          ...draft,
                          countChange: draft.countChange === 'clear' ? 'set' : 'clear',
                          command: undefined,
                          result: undefined,
                        },
                        draft,
                      )
                    }
                  >
                    {draft.countChange === 'clear' ? m.editor_undo({}, o) : m.book_count_clear({}, o)}
                  </Button>
                )}
                {conflict && (
                  <div role="alert" className="space-y-2">
                    <p>{m.book_count_conflict({}, o)}</p>
                    {selected.length <= 1 && (draft.countChange !== 'clear' || selected.length > 0) && (
                      <Button
                        type="button"
                        variant="outline"
                        className={factActionClassName}
                        onClick={() => {
                          const latest = stageFact(read, property, selected[0]?.id ?? null);
                          if (latest)
                            onChange(
                              {
                                ...draft,
                                source: latest.source,
                                baseline: latest.baseline,
                                ...(draft.countChange === 'keep' && {
                                  statement: latest.statement,
                                  countChange: 'set' as const,
                                }),
                                countSources: undefined,
                                command: undefined,
                                result: undefined,
                              },
                              draft,
                            );
                        }}
                      >
                        {m.book_count_recompare({}, o)}
                      </Button>
                    )}
                  </div>
                )}
              </fieldset>
            )}
            {!draft.result?.ok && !offerKeep && (
              <Field orientation="horizontal" className="min-w-0">
                <Checkbox
                  id={includeId}
                  className="size-11 after:inset-0 [&_svg]:size-5"
                  checked={draft.included}
                  disabled={busy || locked}
                  onCheckedChange={(included) => onChange({ ...draft, included: included === true }, draft)}
                />
                <FieldLabel
                  className="min-h-11 min-w-0 items-center whitespace-normal [overflow-wrap:anywhere]"
                  htmlFor={includeId}
                >
                  {m.facts_include({}, o)}
                </FieldLabel>
              </Field>
            )}
            {!draft.countChange && !factChanged(draft) && (
              <p className="text-sm text-muted-foreground">{m.facts_unchanged({}, o)}</p>
            )}
            {onDiscard && !draft.result?.ok && (
              <FactDiscard
                read={read}
                draft={draft}
                busy={busy}
                label={label}
                locale={locale}
                row={row}
                onDiscard={onDiscard}
              />
            )}
            {summaryId && !reviewPath && !draft.result?.ok && factChanged(draft) && (
              <a
                href={`#${summaryId}`}
                className="inline-flex ui-touch-target min-h-9 items-center text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {m.facts_review_title({}, o)}
              </a>
            )}
            {draft.result && !conflict && (
              <ContentItemFrame as="div" className="min-w-0 space-y-3 border-s-2 border-border ps-4" role="status">
                {draft.result.ok ? (
                  <>
                    <p className="font-semibold">{m.correction_proposed({}, o)}</p>
                    {inspectionAvailability === 'allowed' ? (
                      <a
                        data-fact-receipt={property}
                        href={
                          reviewHref?.(property, draft.result.candidate) ??
                          `${editorHref ?? `${href}/edit`}?${new URLSearchParams({ reviewProperty: property, candidate: draft.result.candidate })}`
                        }
                        className={buttonVariants({
                          variant: 'outline',
                          className: 'ui-control',
                        })}
                        onClick={(event) => {
                          if (
                            event.button === 0 &&
                            !event.metaKey &&
                            !event.ctrlKey &&
                            !event.shiftKey &&
                            !event.altKey
                          ) {
                            event.preventDefault();
                            if (draft.result?.ok)
                              onReview({ property, candidate: draft.result.candidate, session: draft.result.session });
                          }
                        }}
                      >
                        {m.correction_review({}, o)}
                      </a>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {inspectionAvailability === 'denied'
                          ? m.candidate_denied({}, o)
                          : m.candidate_actions_unavailable({}, o)}
                      </p>
                    )}
                    {property === 'schema:image' && (
                      <div className="flex flex-wrap items-baseline gap-2 text-sm">
                        <a
                          className="ui-control inline-flex items-center font-medium underline underline-offset-4"
                          href={href + '/edit?' + new URLSearchParams({ property })}
                          target="_blank"
                          rel="noopener"
                        >
                          {m.facts_add_value({}, o)}
                        </a>
                        <span className="text-muted-foreground">{m.guide_new_tab({}, o)}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {draft.result.reason === 'uncertain' ? (
                      <p>{m.facts_uncertain({}, o)}</p>
                    ) : conflict || (draft.countChange && invalidResult && feedback?.errors.length) ? null : (
                      <EditorFailure reason={draft.result.reason} locale={locale} />
                    )}
                    {draft.result.reason === 'invalid' && (
                      <>
                        <p>
                          {m.correction_invalid_part({}, o)} {label}
                        </p>
                        {feedback && <StatementViolationLinks feedback={feedback} locale={locale} active={active} />}
                      </>
                    )}
                  </>
                )}
              </ContentItemFrame>
            )}
            {!draft.result?.ok && reviewPath?.(draft)}
          </div>
        )}
      </ContentItemFrame>
    </section>
  );
}

/** Withdrawn metadata cannot authorize an editor or public reading; only the contributor's holder survives. */
export function ExcludedFact({
  draft,
  read,
  locale,
  label,
  busy,
  onDiscard,
}: {
  draft: FactDraft;
  read: FactsCurrent;
  locale: string;
  label: ReturnType<typeof pageText> | undefined;
  busy: boolean;
  onDiscard: (draft: FactDraft) => void;
}) {
  const row = useRef<HTMLElement>(null);
  const o = { locale: locale as never };
  const title = label?.text || draft.property;
  return (
    <section
      ref={row}
      aria-label={title}
      className="min-w-0 space-y-3 border-y border-border py-4 [overflow-wrap:anywhere]"
    >
      <ContentItemHeading level={2} lang={label?.lang} className="font-semibold">
        {title}
      </ContentItemHeading>
      <p>{m.facts_private({}, o)}</p>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-sm">
        {JSON.stringify(draft.statement, null, 2)}
      </pre>
      {draft.result &&
        (draft.result.ok ? (
          <p role="status">{m.correction_proposed({}, o)}</p>
        ) : (
          <EditorFailure reason={draft.result.reason} locale={locale} />
        ))}
      <FactDiscard
        read={read}
        draft={draft}
        busy={busy}
        label={title}
        locale={locale}
        row={row}
        onDiscard={onDiscard}
      />
    </section>
  );
}

export const SubjectFacts = catalogueEditor(SubjectFactsWorkspace);

// A same-route address change can replace this workspace with a single-field editor.
const factWorkspaceAddress = (location: AuthoringLocation) => JSON.stringify([location.pathname, location.search]);

/** Public inspection shares the same evidence and field index without a submit surface. */
function FactWorkspaceBody({
  children,
  form,
  submit,
}: {
  children: ReactNode;
  form: RefObject<HTMLFormElement | null>;
  submit: (() => Promise<void>) | undefined;
}) {
  const className = 'min-w-0 space-y-6';
  if (!submit) return <div className={className}>{children}</div>;
  return (
    <form
      ref={form}
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {children}
    </form>
  );
}

function SubjectFactsWorkspace(props: Parameters<typeof SubjectFactsLive>[0]) {
  if (props.profile && props.profile.path !== 'identifiers' && props.profile.path !== 'release')
    return <SubjectFactsLive {...props} />;
  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationContext={factWorkspaceAddress}>
      <SubjectFactsLive {...props} />
    </AuthoringDepartureBoundary>
  );
}

function SubjectFactsLive({
  replySource,
  countSuggestion,
  guestTarget,
  initial,
  locale,
  transport,
  review,
  initialReview,
  onlyProperty,
  readRepairAuthority,
  profile,
  profileHeadingRef,
  profileIntro,
  profileRelations,
  embedded = false,
  onReload,
}: {
  initial: EditorRead;
  guestTarget?: ((property: string, source: string | null) => string) | undefined;
  locale: string;
  transport: FactsTransport;
  review: (property: string, session?: string, context?: string) => CandidateTransport;
  initialReview?: ReviewAddress | undefined;
  replySource?: ReplySource | undefined;
  countSuggestion?: CountSuggestion | undefined;
  /** A Changes handoff names a property, never a historical assertion to copy. */
  onlyProperty?: string | undefined;
  readRepairAuthority?: NonNullable<ComponentProps<typeof CandidateReview>['lifecycle']>['read'];
  profile?: FactsProfile | undefined;
  profileHeadingRef?: Ref<HTMLHeadingElement> | undefined;
  profileIntro?: ReactNode;
  profileRelations?: ReactNode;
  embedded?: boolean;
  /** A whole-profile owner refreshes identity and facts under the same read authority. */
  onReload?: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const lifetime = useEditorLifetime();
  const workspace = useEditorWorkspaceLifetime();
  const ownsDrafts = !profile || profile.path === 'identifiers' || profile.path === 'release';
  const indexed = ownsDrafts || profile?.path === 'people';
  const reviewTarget = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const visible = useCurrentReadingVisible();
  const o = { locale: locale as never };
  const [read, setRead] = useState(initial);
  const [previousInitial, setPreviousInitial] = useState(initial);
  // A refreshed session read retains the workspace's sealed commands and drafts.
  if (previousInitial !== initial) {
    setPreviousInitial(initial);
    setRead(initial);
  }
  const [suggestion] = useState(countSuggestion);
  const [drafts, setDrafts] = useState<FactDraft[]>(() => (suggestion ? [suggestion.draft] : []));
  const [sourceChanged, setSourceChanged] = useState(false);
  const comparison =
    suggestion && drafts.some((draft) => draft.holder === suggestion.draft.holder) ? suggestion : undefined;
  const [receipts, setReceipts] = useState<CountReceipt[]>([]);
  const [busy, setBusy] = useState(false);
  const feedback = useCatalogueOutcomeFocus(busy);
  const [repairFailure, setRepairFailure] = useState<CandidateFailure['reason']>();
  const [reviewing, setReviewing] = useState(initialReview);
  const [changedReview, setChangedReview] = useState<ChangedSetReview>({ status: 'closed' });
  const [reuse, setReuse] = useState<{
    source: ReuseSource;
    selected: string[];
    capture: ReuseCapture;
    applied: { holder: string; property: string; index: number }[];
    refused: { holder: string; property: string; reason: ReuseRefusal }[];
    trigger: HTMLButtonElement | null;
  } | null>(null);
  const [focusCopy, setFocusCopy] = useState<{ holder: string; index: number; nonce: number } | null>(null);
  const running = useRef(false);
  const repaired = useRef<{ holder: string; comparison: string } | undefined>(undefined);
  const wasVisible = useRef(visible);
  if (wasVisible.current !== visible) {
    wasVisible.current = visible;
    running.current = false;
    setBusy(false);
    if (!visible)
      setDrafts((previous) =>
        previous.map((draft) =>
          draft.command && !draft.result ? { ...draft, result: { ok: false, reason: 'uncertain' } } : draft,
        ),
      );
  }
  const current = read.ok ? read : null;
  const subject = current?.public.subject;
  const citation = useReplyCitation(replySource, subject?.id, locale);
  const client = useContext(QueryClientContext);
  const chapterReturn =
    subject?.type === 'schema:Chapter' && reviewing && !reviewing.returnHref && !reviewing.returnUnavailable
      ? chapterProposalReturn(client, subject.id, locale, reviewing)
      : undefined;
  const label = pageText(subject?.labels, locale).text || m.subject_value_unlabelled({}, o);
  const href = profile?.publicHref ?? (subject ? subjectHref({ id: subject.id, label }, locale).href : '');
  const admittedGroups = current ? factGroups(current) : { text: [], time: [], quantity: [] };
  // This journey only proposes sourced facts. Counts have an independent, immediate save operation.
  if (current && replySource) {
    for (const group of Object.keys(admittedGroups) as (keyof typeof admittedGroups)[])
      admittedGroups[group] = admittedGroups[group].filter(
        (property) =>
          !isBookCount(current, property) &&
          !isPostPlacement(property) &&
          current.release.properties[property]?.datatype !== 'media' &&
          !current.release.properties[property]?.disclosure,
      );
  }
  const sectionId = useId();
  const editorHref = profile ? (profile.editorHref ?? `${href}/${profile.path}`) : undefined;
  if (current && (profile || onlyProperty)) {
    const scope = new Set(profile ? profile.properties(current) : [onlyProperty]);
    for (const group of Object.keys(admittedGroups) as (keyof typeof admittedGroups)[])
      admittedGroups[group] = admittedGroups[group].filter((property) => scope.has(property));
  }
  if ((profile?.path === 'identifiers' || profile?.path === 'release') && subject) {
    // Lead with the record a visitor came to verify. Draft edits never reorder rows.
    const priority = (key: string) => (!subject.statements[key]?.length ? 2 : key === LANGUAGE_PROPERTY ? 1 : 0);
    admittedGroups.text.sort((a, b) => priority(a) - priority(b));
  }
  // Prefer the facts a reader came to correct. Drafts never change the order of the public reading.
  const fields = [...admittedGroups.time, ...admittedGroups.quantity, ...admittedGroups.text];
  const stated = fields.filter((key) => subject?.statements[key]?.length);
  const separate =
    stated.length > 0 &&
    fields.length > stated.length &&
    profile?.path !== 'identifiers' &&
    profile?.path !== 'release';
  const groups = {
    stated: separate ? stated : [],
    other: separate ? fields.filter((key) => !subject?.statements[key]?.length) : [],
    text: separate ? [] : admittedGroups.text,
    time: separate ? [] : admittedGroups.time,
    quantity: separate ? [] : admittedGroups.quantity,
  };
  const admitted = new Set(fields);
  const targetField = useCorrectionFieldTarget();
  // Preserve a chosen field through draft removal and a formerly stated field through refresh.
  // Read failures, excluded drafts and direct review links have their own presentation.
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const hasPicker =
    indexed && !onlyProperty && profile?.path !== 'identifiers' && profile?.path !== 'release' && fields.length >= 3;
  const pinned = hasPicker
    ? fields.filter(
        (property) =>
          subject?.statements[property]?.length ||
          reviewing?.property === property ||
          correctionFieldId(property) === targetField ||
          drafts.some((draft) => draft.property === property),
      )
    : [];
  const shown = new Set([...revealed, ...pinned]);
  if (shown.size > revealed.size) setRevealed(shown);
  const optional = new Set(hasPicker ? fields.filter((property) => !shown.has(property)) : []);
  const excluded = drafts.filter((draft) => !admitted.has(draft.property));
  const staleDraft = !!excluded.length;
  const draftLabels = useRef(new Map<string, ReturnType<typeof pageText>>());
  const discardState = useRef({ current, busy, admitted, drafts });
  discardState.current = { current, busy, admitted, drafts };
  function editable() {
    const now = discardState.current;
    return (
      !guestTarget && lifetime.active() && !!now.current && now.current === current && !now.busy && !running.current
    );
  }
  function discard(original: FactDraft) {
    if (!editable()) return;
    setDrafts((previous) => previous.filter((item) => item !== original || !!item.command || factLocked(item)));
  }
  const direct = !replySource && !guestTarget && !!current && canSaveCounts(current);
  // All three entry points share this editor and its original reader, including the generic Subject route.
  const saveCounts: NonNullable<FactsTransport['saveCounts']> =
    transport.saveCounts ??
    (async (command) => {
      const { submitBookCounts } = await import('./subject-facts-actions');
      if (!lifetime.active() || !lifetime.live() || command.id !== current?.public.subject.id)
        return { results: command.changes.map(() => ({ ok: false, reason: 'denied' }) as const) };
      return submitBookCounts({ data: editorRequest(command, lifetime), headers: csrfHeaders() });
    });
  const directField = (property: string) => direct && !!current && isBookCount(current, property);
  function stage(property: string, source: string | null) {
    if (!current || !editable() || !admitted.has(property) || staleDraft) return;
    const draft = stageFact(current, property, source);
    if (!draft) return;
    if (directField(property)) {
      draft.countChange = 'set';
      if (countConflict(current, draft)) return;
      setReceipts((previous) => previous.filter((receipt) => receipt.property !== property));
    }
    draftLabels.current.set(property, pageText(current.release.properties[property]!.labels, locale));
    setDrafts((previous) =>
      previous.length < factLimit && !previous.some((item) => item.property === property)
        ? [...previous, draft]
        : previous,
    );
  }
  const changed = includedChanges(drafts);
  const serialDraft = changed.find((draft) => draft.serial && draft.countChange === 'set');
  const serial = serialDraft?.serial;
  const staleSerial = serial?.stale && !serialDraft?.command;
  const fingerprint = changedSetFingerprint(drafts);
  const proposalAvailability = correctionProposalAvailability(current?.actions);
  const inspectionAvailability = correctionInspectionAvailability(current?.actions);
  const countBlocked =
    (!!comparison && sourceChanged) ||
    staleSerial ||
    changed.some(
      (draft) =>
        draft.countChange &&
        (!directField(draft.property) || (!draft.command && current && countConflict(current, draft))),
    );
  const canSubmit =
    !countBlocked && (proposalAvailability === 'allowed' || changed.every((draft) => draft.countChange));
  // Live edits update the open comparison. A new reading replaces the selection it was based on.
  // Repaired Edition dates have their own exact comparison immediately before sealing.
  const [comparisonRead, setComparisonRead] = useState(read);
  const changedReading = comparisonRead !== read;
  if (changedReading) setComparisonRead(read);
  const needsReview =
    changedReading && changed.some((draft) => !draft.command && factHolder(draft) !== repaired.current?.holder);
  // A source handoff needs an explicit comparison before it can become a command.
  const explicitReview = !!(comparison || serial || citation);
  const changedCitationDraft =
    !!citation && changedReview.status === 'current' && changedReview.fingerprint !== fingerprint;
  const nextReview =
    explicitReview && changedReview.status === 'closed' && !needsReview
      ? changedReview
      : advanceChangedSetReview(changedReview, fingerprint, needsReview || changedCitationDraft);
  if (
    nextReview.status !== changedReview.status ||
    (nextReview.status !== 'closed' &&
      changedReview.status !== 'closed' &&
      nextReview.fingerprint !== changedReview.fingerprint)
  )
    setChangedReview(nextReview);
  // Receipted retries must keep the original command and identity, even after the source disappears.
  const checkCitation = citation && changed.some((draft) => !draft.command && citesUrl(draft.statement, citation.url));
  const unsealed = changed.some((draft) => !draft.command);
  const preparedRetries = changed.filter((draft) => !!draft.command && !draft.result?.ok);
  const success = drafts.filter((draft) => draft.result?.ok).length;
  const afterSubmission = success > 0 && !changed.length;
  const citationFailure = checkCitation && (citation?.state === 'failed' || citation?.state === 'lost');
  // Inclusion controls the next batch, never ownership of an unfinished assertion.
  // Observing these drafts must not validate, seal or send a proposal.
  const unresolved = () =>
    drafts.some(
      (draft) =>
        !!draft.command &&
        (!draft.result || (!draft.result.ok && ['uncertain', 'unavailable'].includes(draft.result.reason))),
    );
  useAuthoringDeparture(
    () =>
      ownsDrafts &&
      workspace.active() &&
      (unresolved() || drafts.some((draft) => !draft.result?.ok && factChanged(draft))),
    unresolved,
    String(workspace.generation),
    undefined,
    () => {
      if (!ownsDrafts) return;
      workspace.retire();
      running.current = false;
      setBusy(false);
      setDrafts([]);
      setReviewing(undefined);
      setChangedReview({ status: 'closed' });
      setReuse(null);
    },
    undefined,
    undefined,
    factWorkspaceAddress,
  );
  function change(next: FactDraft, original: FactDraft) {
    if (!editable()) return;
    // Using or dropping a serial changes the basis of the edit. Require a new review.
    if (next.serial !== original.serial || (next.serial && next.included !== original.included))
      setChangedReview({ status: 'closed' });
    else if (
      next.countChange &&
      (next.source !== original.source ||
        (next.countChange !== original.countChange && changedReview.status !== 'closed'))
    )
      setChangedReview({ status: 'stale', fingerprint });
    if (next.countChange === 'set' && next.statement.value.type !== 'value' && next.statement !== original.statement)
      next = { ...next, statement: { ...next.statement, value: { type: 'value', content: '' } } };
    setDrafts((previous) =>
      editable() && discardState.current.admitted.has(original.property)
        ? previous.map((item) => (item === original && !factLocked(item) ? next : item))
        : previous,
    );
  }
  function openHolder(holder: string, index?: number) {
    if (index != null) setFocusCopy({ holder, index, nonce: Date.now() });
    const heading = Array.from(form.current?.querySelectorAll<HTMLElement>('[data-fact-holder]') ?? []).find(
      (element) => element.dataset.factHolder === holder,
    );
    heading?.focus();
    heading?.scrollIntoView?.({ block: 'center' });
  }
  function jumpTo(holder: string) {
    if (!lifetime.active()) return;
    setChangedReview(advanceChangedSetReview(changedReview, fingerprint, true));
    openHolder(holder);
  }
  function openResult(draft: FactDraft) {
    if (!editable() || staleDraft || discardState.current.drafts !== drafts) return;
    if (factLocked(draft)) openHolder(factHolder(draft));
    else jumpTo(factHolder(draft));
  }
  function reviewIncluded() {
    if (!editable() || !changed.length) return;
    if (comparison && sourceChanged) {
      feedback.outcome.current?.focus();
      return;
    }
    flushSync(() => setChangedReview({ status: 'current', fingerprint }));
    if (!lifetime.active()) return;
    const review = form.current?.querySelector<HTMLElement>('[data-fact-review]');
    review?.focus();
    if (explicitReview) review?.scrollIntoView({ block: 'start' });
  }
  function returnToReview(draft: FactDraft) {
    if (!editable() || !form.current || discardState.current.drafts !== drafts) return;
    const holder = factHolder(draft);
    const comparisons = form.current.querySelectorAll<HTMLElement>('[data-fact-comparison]');
    // A reverted or excluded draft no longer has a comparison. Return to the remaining batch.
    const target =
      Array.from(comparisons).find((item) => item.dataset.factComparison === holder) ??
      form.current.querySelector<HTMLElement>('[data-fact-review]') ??
      form.current.querySelector<HTMLElement>('[data-fact-summary]');
    target?.focus();
    target?.scrollIntoView?.({ block: 'start' });
  }
  function reviewPath(draft: FactDraft) {
    if (!current || (!changed.length && !factChanged(draft) && !draft.result)) return null;
    if (explicitReview && changedReview.status !== 'current') return null;
    return (
      <FactReviewPath
        draft={draft}
        drafts={drafts}
        read={current}
        locale={locale}
        busy={busy}
        onJump={openResult}
        comparing={
          !draft.result && (comparison ? !sourceChanged : changedReview.status === 'current') && changed.includes(draft)
        }
        onReturn={comparison && changed.includes(draft) ? reviewIncluded : returnToReview}
      />
    );
  }
  const repair: NonNullable<ComponentProps<typeof CandidateReview>['onRepair']> = async (
    original,
    work,
    session,
    trigger,
  ) => {
    const property = original.statement.property.id;
    if (
      !editable() ||
      !work.live() ||
      !subject ||
      !readRepairAuthority ||
      reviewing?.candidate !== original.id ||
      reviewing.property !== property ||
      (reviewing.context ?? candidateContext) !== candidateContext ||
      drafts.length >= factLimit ||
      drafts.some((draft) => draft.property === property)
    )
      return;
    const id = subject.id;
    const active = () => lifetime.active() && work.live();
    running.current = true;
    setBusy(true);
    setRepairFailure(undefined);
    try {
      const [fresh, reviewRead] = await Promise.all([
        transport.read(),
        review(property, session, candidateContext).read(property, undefined, session, work),
      ]);
      if (!active()) return;
      if (!fresh.ok) {
        setRead(fresh);
        return;
      }
      if (!reviewRead.ok) {
        setRead(reviewRead);
        return;
      }
      const candidate = reviewRead.page?.candidates.find((item) => item.id === original.id);
      const draft =
        candidate && reviewRead.public.subject.id === id && restoreEditionDateDraft(id, fresh, original, candidate);
      if (!draft) {
        setRepairFailure('stale');
        return;
      }
      const proof = await readRepairAuthority(
        { id, candidate: original.id, property, ...(reviewRead.session ? { session: reviewRead.session } : {}) },
        work,
      );
      if (!active()) return;
      if (proof.subject !== 'available' || proof.candidate !== 'available') {
        setRead({ ok: false, reason: 'unavailable' });
        return;
      }
      if (confirmedContributionOperation(proof) !== 'delete') {
        setRepairFailure('denied');
        return;
      }
      if (discardState.current.current !== current) {
        setRepairFailure('stale');
        return;
      }
      const focus = document.activeElement === trigger;
      draftLabels.current.set(property, pageText(fresh.release.properties[property]!.labels, locale));
      repaired.current = { holder: factHolder(draft), comparison: editionDateComparison(fresh, draft) };
      flushSync(() => {
        setRead(fresh);
        setDrafts((previous) =>
          previous.length < factLimit && !previous.some((item) => item.property === property)
            ? [...previous, draft]
            : previous,
        );
        setChangedReview({ status: 'stale', fingerprint });
      });
      if (focus) openHolder(factHolder(draft));
    } catch {
      if (active()) setRepairFailure('unavailable');
    } finally {
      if (lifetime.active()) {
        running.current = false;
        setBusy(false);
      }
    }
  };
  async function refreshRepairBeforeSubmit(current: FactsCurrent, draft: FactDraft): Promise<FactsCurrent | null> {
    const origin = repaired.current;
    if (!origin || origin.holder !== factHolder(draft)) return null;
    const fresh = await transport.read().catch((): EditorRead => ({ ok: false, reason: 'unavailable' }));
    if (!lifetime.active() || discardState.current.current !== current || repaired.current !== origin) return null;
    if (!fresh.ok) {
      setRead(fresh);
      setChangedReview({ status: 'stale', fingerprint });
      return null;
    }
    const baseline = currentEditionDateDraft(current.public.subject.id, fresh);
    if (!baseline) {
      setChangedReview({ status: 'stale', fingerprint });
      setRepairFailure('stale');
      return null;
    }
    setRepairFailure(undefined);
    const comparison = editionDateComparison(fresh, baseline);
    if (comparison !== origin.comparison) {
      repaired.current = { ...origin, comparison };
      setRead(fresh);
      setDrafts((previous) =>
        previous.map((item) =>
          item === draft ? { ...item, source: baseline.source, baseline: baseline.baseline } : item,
        ),
      );
      setChangedReview({ status: 'stale', fingerprint });
      return null;
    }
    return fresh;
  }
  async function submit() {
    if (!lifetime.active()) return;
    if (!current || !editable() || discardState.current.drafts !== drafts || !changed.length) return;
    if (staleDraft || countBlocked) return;
    if (unsealed && canSubmit && (citationFailure || changedReview.status !== 'current')) return;
    if (unsealed && !canSubmit && !preparedRetries.length) return;
    running.current = true;
    feedback.expectResult(lifetime.active);
    setBusy(true);
    try {
      if (checkCitation && citation && canSubmit) {
        const valid = await citation.verify();
        if (
          !lifetime.active() ||
          !lifetime.live() ||
          !running.current ||
          discardState.current.current !== current ||
          discardState.current.drafts !== drafts
        )
          return;
        if (!valid) return;
      }
      if (comparison) {
        const valid = await comparison.verify(current).catch(() => false);
        if (
          !lifetime.active() ||
          !lifetime.live() ||
          !running.current ||
          discardState.current.current !== current ||
          discardState.current.drafts !== drafts
        )
          return;
        if (!valid) {
          setSourceChanged(true);
          return;
        }
      }
      const repairedDraft =
        proposalAvailability === 'allowed'
          ? changed.find((item) => !item.command && factHolder(item) === repaired.current?.holder)
          : undefined;
      const basis = repairedDraft ? await refreshRepairBeforeSubmit(current, repairedDraft) : current;
      if (!basis || !lifetime.active()) return;
      if (serial && serialDraft && (canSubmit || serialDraft.command)) {
        const valid =
          basis.public.subject.type === 'bf:Instance' &&
          basis.public.subject.id === serial.source.edition &&
          (await verifyEditionSerial(serial.source, lifetime.reader, locale).catch(() => false));
        if (
          !lifetime.active() ||
          !lifetime.live() ||
          !running.current ||
          discardState.current.current !== current ||
          discardState.current.drafts !== drafts
        )
          return;
        if (!valid) {
          if (!serialDraft.command) setChangedReview({ status: 'closed' });
          setDrafts((previous) =>
            previous.map((draft) => (draft === serialDraft ? { ...draft, serial: { ...serial, stale: true } } : draft)),
          );
          return;
        }
      }
      const sealed =
        unsealed && !canSubmit ? preparedRetries : sealFacts(basis.public.subject.id, basis.release, drafts);
      if (canSubmit) setDrafts(sealed);
      const counts = sendCountDrafts(basis, sealed, saveCounts);
      await sendFacts(
        sealed,
        (command) => {
          if (!lifetime.active()) throw new Error('Retired catalogue editor');
          return transport.propose(command);
        },
        (property, result) =>
          lifetime.active() &&
          setDrafts((previous) =>
            previous.map((draft) => (draft.property === property ? { ...draft, result } : draft)),
          ),
      );
      const outcome = await counts;
      if (!lifetime.active() || !outcome) return;
      setDrafts(outcome.apply);
      setReceipts((previous) => [...previous, ...outcome.receipts]);
      if (outcome.read && discardState.current.current === current) {
        setRead(outcome.read);
        transport.observeCounts?.(outcome.read);
      }
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }
  async function reload() {
    if (!lifetime.active()) return;
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const next = await transport.read();
      if (!lifetime.active()) return;
      setRead(next);
    } catch {
      if (!lifetime.active()) return;
      setRead({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }
  const showSubmission = drafts.some((draft) => !draft.result?.ok);
  const groupLabels = {
    stated: m.facts_current_values({}, o),
    other: m.facts_other_fields({}, o),
    text: m.facts_text({}, o),
    time: m.facts_dates({}, o),
    quantity: m.facts_quantities({}, o),
  };
  const groupKeys = Object.keys(groups) as (keyof typeof groups)[];
  const sections = groupKeys
    .map((group) => ({
      group,
      members: groups[group]
        .map((property, index) => ({ property, index }))
        .filter(({ property }) => !optional.has(property)),
    }))
    .filter(({ members }) => members.length > 0);
  const indexFields =
    current && indexed
      ? groupKeys.flatMap((group) =>
          groups[group].map((property, index) => {
            const field = pageText(current.release.properties[property]?.labels, locale);
            return {
              id: `${sectionId}-${group}-${index}`,
              property,
              label: field.text || m.subject_value_unlabelled({}, o),
              lang: field.lang,
            };
          }),
        )
      : [];
  // Promote an unfilled About post for works and series. Item pages keep it in the ordinary field chooser.
  if (subject && !secondaryIntroduction(subject.type)) {
    const promoted = (key: string) => Number(optional.has(key) && isPostPlacement(key));
    indexFields.sort((a, b) => promoted(b.property) - promoted(a.property));
  }
  const canAdd =
    !guestTarget && !busy && !staleDraft && drafts.length < factLimit && (direct || proposalAvailability === 'allowed');
  if (!visible || !workspace.active()) return null;
  const reviewFirst = !embedded && !profile && !!reviewing;
  const editorIntro = (
    <>
      <div className="relative flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="text-muted-foreground">{m.correction_global({}, o)}</span>
        {subject && !embedded && (
          <AnchoredDisclosure
            label={m.rw_works_scope({}, o)}
            summaryClassName="inline-flex min-h-10 items-center gap-1 underline underline-offset-4"
          >
            <p className="max-w-prose text-muted-foreground">
              {direct ? m.book_count_intro({}, o) : (profile?.intro ?? m.facts_intro({}, o))}
            </p>
            <DefinitionGuideLink
              locale={locale}
              address={{
                type: subject.type,
                returnTo:
                  editorHref ??
                  `${href}/edit${onlyProperty ? `?${new URLSearchParams({ property: onlyProperty })}` : ''}`,
              }}
            />
          </AnchoredDisclosure>
        )}
      </div>
      {profileIntro}
      {!citationFailure && !(afterSubmission && citation?.link) && citation?.notice(false)}
      {comparison && !sourceChanged && (changedReview.status === 'closed' || !changed.length) && comparison.note}
      {!guestTarget && proposalAvailability === 'unavailable' && (
        <p role="status">{m.correction_actions_unavailable({}, o)}</p>
      )}
      {!direct && proposalAvailability === 'denied' && <p role="status">{m.correction_denied({}, o)}</p>}
    </>
  );
  const editor = (
    <article
      className="mx-auto w-full min-w-0 max-w-4xl space-y-6 p-4 sm:p-6 [overflow-wrap:anywhere]"
      aria-busy={busy}
    >
      {!embedded && (
        <SubjectEditHeading
          title={
            reviewFirst
              ? m.candidate_review({}, o)
              : onlyProperty === 'schema:image'
                ? m.editor_media_image_properties({}, o)
                : (profile?.title ?? m.facts_title({}, o))
          }
          headingRef={profileHeadingRef}
          identity={
            subject
              ? {
                  id: subject.id,
                  typeId: subject.type,
                  summary: current?.public.summary,
                  href: chapterReturn ?? href,
                  label,
                  lang: pageText(subject.labels, locale).lang,
                  type: pageText(current?.release.types[subject.type]?.labels, locale).text,
                }
              : undefined
          }
        >
          {current && <EditionCorrectionIdentity reading={current.public} locale={locale} />}
          {!reviewFirst && editorIntro}
        </SubjectEditHeading>
      )}
      {!read.ok && (
        <>
          <EditorFailure reason={read.reason} locale={locale} />
          {!!receipts.length && <p role="status">{m.book_count_unconfirmed({}, o)}</p>}
          {reviewFirst &&
            reviewing?.returnHref?.startsWith('/') &&
            !reviewing.returnHref.startsWith('//') &&
            !reviewing.returnHref.includes('\\') &&
            reviewing.returnLabel && (
              <Link className="inline-flex ui-control items-center underline" to={reviewing.returnHref as never}>
                {reviewing.returnLabel}
              </Link>
            )}
        </>
      )}
      {current && (
        <>
          {reviewing && (!profile || admitted.has(reviewing.property)) && (
            <div
              ref={reviewTarget}
              tabIndex={-1}
              className="min-w-0 scroll-mt-24 border-b border-border pb-6 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {embedded && (
                <div className="mb-2 text-sm">
                  <FactReviewIdentity read={current} locale={locale} />
                </div>
              )}
              {repairFailure && <EditorFailure reason={repairFailure} locale={locale} />}
              <ExactReview
                key={JSON.stringify([reviewing.property, reviewing.candidate, reviewing.context])}
                id={subject!.id}
                locale={locale}
                address={
                  chapterReturn
                    ? { ...reviewing, returnHref: chapterReturn, returnLabel: m.book_reader_back_to_chapter({}, o) }
                    : reviewing
                }
                review={review}
                onRepair={
                  !profile &&
                  readRepairAuthority &&
                  proposalAvailability === 'allowed' &&
                  drafts.length < factLimit &&
                  !drafts.some((draft) => draft.property === reviewing.property)
                    ? repair
                    : undefined
                }
              />
            </div>
          )}
          {reviewFirst && (
            <div className="min-w-0 space-y-2">
              <ContentItemHeading level={2} className="text-xl font-semibold">
                {m.facts_title({}, o)}
              </ContentItemHeading>
              {editorIntro}
            </div>
          )}
          <div className="relative flex min-w-0 flex-wrap items-start justify-between gap-x-6 border-y border-border/70">
            {indexed && (
              <SubjectFieldIndex
                locale={locale}
                label={m.candidate_choose_field({}, o)}
                fields={indexFields.filter(({ property }) => !optional.has(property))}
              />
            )}
            {optional.size > 0 && (
              <SubjectFieldIndex
                locale={locale}
                label={canAdd ? m.facts_add_field({}, o) : m.facts_other_fields({}, o)}
                fields={indexFields.filter(({ property }) => optional.has(property))}
                onChoose={(property) => {
                  if (!lifetime.active() || !optional.has(property)) return;
                  setRevealed((previous) => new Set([...previous, property]));
                  if (canAdd && (directField(property) || proposalAvailability === 'allowed')) stage(property, null);
                }}
              />
            )}
            <AnchoredDisclosure
              label={m.facts_other_editors({}, o)}
              summaryClassName="min-h-11 content-center focus-visible:outline-2 focus-visible:outline-ring"
            >
              <nav
                aria-label={m.facts_other_editors({}, o)}
                className="flex min-w-0 flex-wrap gap-2 pb-3 [&_a]:h-auto [&_a]:min-h-11 [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:break-words"
              >
                <SubjectTermsEntry
                  id={current.public.subject.id}
                  label={label}
                  locale={locale}
                  publicHref={profile?.publicHref}
                  className={buttonVariants({ className: 'ui-control', variant: 'outline' })}
                />
                <a
                  className={buttonVariants({ className: 'ui-control', variant: 'outline' })}
                  href={`${href}/relation-edit`}
                >
                  {m.relation_title({}, o)}
                </a>
                {current.release.types[subject!.type]?.properties.some(
                  (id) => current.release.properties[id]?.datatype === 'document',
                ) && <AuthoredFieldEntry id={subject!.id} title={label} locale={locale} />}
                {embedded && editorHref && (
                  <DefinitionGuideLink
                    locale={locale}
                    address={{ type: current.public.subject.type, returnTo: editorHref }}
                  />
                )}
                {embedded && (
                  <a className={buttonVariants({ className: 'ui-control', variant: 'ghost' })} href={href}>
                    {m.candidate_view_public({}, o)}
                  </a>
                )}
              </nav>
            </AnchoredDisclosure>
          </div>
          {embedded && !direct && profile?.path === 'release' && proposalAvailability !== 'allowed' && (
            <p role="status">
              {proposalAvailability === 'denied'
                ? m.credit_correction_denied({}, o)
                : m.correction_actions_unavailable({}, o)}
            </p>
          )}
          {!admitted.size && <p>{profile?.empty ?? m.facts_empty({}, o)}</p>}
          {staleDraft && <EditorFailure reason="stale" locale={locale} />}
          <FactWorkspaceBody form={form} submit={guestTarget ? undefined : submit}>
            {excluded.map((draft) => (
              <ExcludedFact
                key={draft.property}
                draft={draft}
                read={current}
                locale={locale}
                label={draftLabels.current.get(draft.property)}
                busy={busy}
                onDiscard={discard}
              />
            ))}
            <fieldset disabled={staleDraft} className="min-w-0 space-y-6">
              {!separate && sections.length > 1 && (
                <nav aria-label={m.thread_inspect_sections({}, o)} className="flex flex-wrap gap-x-4 gap-y-1">
                  {sections.map(({ group }) => (
                    <a
                      key={group}
                      href={`#${sectionId}-${group}`}
                      className="inline-flex ui-touch-target min-h-9 items-center text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {groupLabels[group]}
                    </a>
                  ))}
                </nav>
              )}
              {sections.map(({ group, members }) => (
                <section key={group} className={indexed ? 'min-w-0' : 'space-y-4'}>
                  <ContentItemHeading
                    id={`${sectionId}-${group}`}
                    tabIndex={-1}
                    level={2}
                    className={
                      sections.length === 1 && (profile?.path === 'identifiers' || onlyProperty === 'schema:image')
                        ? 'sr-only'
                        : 'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] border-b border-border pb-2 text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring'
                    }
                  >
                    {groupLabels[group]}
                  </ContentItemHeading>
                  {members.map(({ property, index }) => (
                    <FactField
                      serialOutcome={
                        !comparison &&
                        !guestTarget &&
                        subject?.type === 'bf:Instance' &&
                        property === 'rezics:chapterCount'
                          ? feedback.outcome
                          : undefined
                      }
                      replyUrl={citation?.state === 'ready' ? citation.url : undefined}
                      readReports={transport.readReports}
                      guestTarget={guestTarget}
                      key={
                        directField(property)
                          ? JSON.stringify([property, subject?.statements[property]?.[0]?.id])
                          : property
                      }
                      fieldId={indexed ? `${sectionId}-${group}-${index}` : undefined}
                      summaryId={indexed ? `${sectionId}-summary` : undefined}
                      reviewPath={indexed && !staleDraft ? reviewPath : undefined}
                      property={property}
                      read={current}
                      locale={locale}
                      href={href}
                      editorHref={editorHref}
                      busy={busy}
                      inspectionAvailability={inspectionAvailability}
                      canStage={
                        drafts.length < factLimit &&
                        (directField(property)
                          ? (subject?.statements[property]?.length ?? 0) <= 1
                          : profile?.path !== 'release' || proposalAvailability === 'allowed')
                      }
                      draft={drafts.find((draft) => draft.property === property)}
                      onChange={change}
                      onDiscard={discard}
                      reviewHref={profile?.reviewHref}
                      onReview={(address) => {
                        if (lifetime.active()) {
                          flushSync(() => {
                            profile?.onReviewIntent?.();
                            setReviewing(address);
                          });
                          if (lifetime.active()) {
                            reviewTarget.current?.focus({ preventScroll: true });
                            reviewTarget.current?.scrollIntoView?.({ block: 'start' });
                          }
                        }
                      }}
                      onReuse={(index) => {
                        if (!lifetime.active() || !editable()) return;
                        const draft = drafts.find((item) => item.property === property);
                        const group = draft?.statement.references[index];
                        if (!draft || !group) return;
                        const source = {
                          holder: factHolder(draft),
                          property: draft.property,
                          groupIndex: index,
                          snapshot: cloneReferenceGroup(group),
                        };
                        setReuse({
                          source,
                          selected: [],
                          capture: captureReuse(source, drafts),
                          applied: [],
                          refused: [],
                          trigger: document.activeElement instanceof HTMLButtonElement ? document.activeElement : null,
                        });
                      }}
                      focusReference={
                        focusCopy && drafts.find((item) => item.property === property)
                          ? factHolder(drafts.find((item) => item.property === property)!) === focusCopy.holder
                            ? focusCopy
                            : undefined
                          : undefined
                      }
                      onStage={(source) => stage(property, source)}
                    />
                  ))}
                </section>
              ))}
              <div
                id={`${sectionId}-summary`}
                data-fact-summary
                tabIndex={-1}
                className="min-w-0 scroll-mt-24 space-y-5 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {changedReview.status !== 'closed' && changed.length > 0 && (
                  <FactsChangedReview
                    items={projectChangedSet(drafts)}
                    read={current}
                    locale={locale}
                    countSource={
                      serial && !serial.stale && direct && isLocale(locale) ? (
                        <SerialBasis source={serial.source} locale={locale} />
                      ) : (
                        comparison && !sourceChanged && comparison.note
                      )
                    }
                    stale={changedReview.status === 'stale' && !(comparison && sourceChanged)}
                    onJump={jumpTo}
                    returnTargets={indexed}
                  />
                )}
                <div
                  ref={staleSerial ? undefined : feedback.outcome}
                  tabIndex={-1}
                  className="empty:hidden scroll-my-24 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {citationFailure && citation?.notice(true)}
                  {comparison && sourceChanged && comparison.stale}
                  {serial?.stale && serialDraft?.command && <p role="alert">{m.book_count_serial_stale({}, o)}</p>}
                  {receipts.map((receipt) => (
                    <p key={receipt.property} role="status">
                      {pageText(current.release.properties[receipt.property]?.labels, locale).text}
                      {' · '}
                      {countIsCurrent(current, receipt) ? (
                        <>
                          {receipt.candidate === null
                            ? m.book_count_cleared({}, o)
                            : receipt.endedMaintenance === 'keep'
                              ? m.book_count_kept({}, o)
                              : m.book_count_saved({}, o)}
                          {receipt.endedMaintenance && <> {m.book_count_stopped({}, o)}</>}
                        </>
                      ) : current.public.subject.revision > receipt.revision ? (
                        m.book_count_replaced({}, o)
                      ) : (
                        m.book_count_unconfirmed({}, o)
                      )}
                    </p>
                  ))}
                  <FactsResultBoard
                    drafts={drafts}
                    read={current}
                    locale={locale}
                    busy={busy}
                    onJump={indexed && !staleDraft ? openResult : undefined}
                  />
                </div>
                {(showSubmission || success > 0 || busy) && (
                  <ContentItemFrame as="div" className="min-w-0 space-y-3 border-t border-border pt-5">
                    {showSubmission && !comparison && (
                      <ContentItemHeading level={2} className="text-lg font-semibold">
                        {m.facts_selection({ count: changed.length, limit: factLimit }, o)}
                      </ContentItemHeading>
                    )}
                    {!comparison && !serial && changed.length > 0 && changedReview.status === 'closed' && (
                      <p className="text-sm text-muted-foreground">{m.facts_separate_results({}, o)}</p>
                    )}
                    {!!success && (
                      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                        <p role="status">{m.facts_results({ count: success }, o)}</p>
                        {afterSubmission && citation?.link}
                        {!profile && subject && <SubjectChangesLink id={subject.id} title={label} locale={locale} />}
                      </div>
                    )}
                    {busy && <p role="status">{m.correction_saving({}, o)}</p>}
                    {showSubmission && (
                      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
                        {!staleSerial && (!explicitReview || changedReview.status !== 'current') && (
                          <Button
                            type="button"
                            variant={explicitReview || changedReview.status === 'stale' ? 'default' : 'outline'}
                            className={factActionClassName}
                            disabled={busy || !changed.length || (!!comparison && sourceChanged)}
                            onClick={reviewIncluded}
                          >
                            {m.facts_review({}, o)}
                          </Button>
                        )}
                        <Button
                          type="submit"
                          className={factActionClassName}
                          disabled={
                            busy ||
                            !changed.length ||
                            countBlocked ||
                            (unsealed && canSubmit && (citationFailure || changedReview.status !== 'current')) ||
                            (unsealed && !canSubmit && !preparedRetries.length)
                          }
                        >
                          {changed.length > 0 && changed.every((draft) => draft.countChange)
                            ? m.book_count_save({}, o)
                            : m.facts_submit({}, o)}
                        </Button>
                      </div>
                    )}
                  </ContentItemFrame>
                )}
              </div>
            </fieldset>
          </FactWorkspaceBody>
          {reuse && (
            <ReferenceReusePanel
              source={reuse.source}
              drafts={drafts}
              selected={reuse.selected}
              read={current}
              locale={locale}
              capture={reuse.capture}
              applied={reuse.applied}
              refused={reuse.refused}
              onSelected={(selected) => lifetime.active() && setReuse({ ...reuse, selected, applied: [], refused: [] })}
              onRefresh={() => {
                if (!lifetime.active()) return;
                const origin = drafts.find((draft) => factHolder(draft) === reuse.source.holder);
                const group = origin?.statement.references[reuse.source.groupIndex];
                if (!origin || !group) return;
                const source = { ...reuse.source, snapshot: cloneReferenceGroup(group) };
                setReuse({
                  ...reuse,
                  source,
                  capture: captureReuse(source, drafts),
                  applied: [],
                  refused: [],
                });
              }}
              onApply={() => {
                if (!lifetime.active() || !editable()) return;
                const result = applyReuse(drafts, reuse.source, reuse.selected, current.release);
                setDrafts(result.drafts);
                setReuse({ ...reuse, applied: result.applied, refused: result.refused });
                setChangedReview({ status: 'stale', fingerprint: changedSetFingerprint(result.drafts) });
                const first = result.applied[0];
                if (first) openHolder(first.holder, first.index);
              }}
              onCancel={() => {
                const trigger = reuse.trigger;
                setReuse(null);
                if (lifetime.active() && trigger?.isConnected) trigger.focus();
              }}
              onOpen={(holder, index) => lifetime.active() && openHolder(holder, index)}
            />
          )}
          {profileRelations}
        </>
      )}
      <Button
        type="button"
        variant="outline"
        className={factActionClassName}
        disabled={busy && !onReload}
        onClick={(event) => (onReload ? onReload(event) : void reload())}
      >
        {m.correction_reload({}, o)}
      </Button>
    </article>
  );
  const images = subject?.statements['schema:image'];
  const hasArtwork =
    admitted.has('schema:image') && (images?.length || drafts.some((draft) => draft.property === 'schema:image'));
  return (
    <ArtworkProposal
      subject={hasArtwork ? subject?.id : undefined}
      locale={locale}
      selection={JSON.stringify(images?.map((item) => item.id))}
    >
      {editor}
    </ArtworkProposal>
  );
}
