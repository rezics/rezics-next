import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useState, type MouseEvent } from 'react';
import { CopyEditionPicker } from '../copy-edition-picker';
import { m } from '../../paraglide/messages.js';
import { actionClass } from '../private-export/controls';
import { EvidenceDetails } from '../archive-progress-recovery/review';
import { sectionLabel } from '../archive-entry-recovery/presentation';
import {
  RECOVERY_SELECTED_OCCURRENCES,
  RECOVERY_ID,
  type RecoveryCollection,
  type RecoveryCollectionsPage,
  type RecoveryOccurrence,
  type RecoveryOccurrencesPage,
  type RecoveryReview,
  type RecoveryPresentationChoice,
  type RecoveryPresentationEvidence,
} from './contract';
import { RecoveryPresentationChoices } from './presentation';
import { canSelectOccurrence, selectionLimitReached, type OccurrenceSelection } from './selection';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';

function Coverage({ page }: { page: RecoveryCollectionsPage }) {
  return (
    <section className="grid gap-3" aria-labelledby="recovery-coverage-title">
      <h2 id="recovery-coverage-title" className="text-lg font-semibold">
        {m.library_archive_recovery_coverage_title()}
      </h2>
      <p>{m.library_archive_recovery_coverage_scope()}</p>
      {page.manifest ? (
        <p className="text-sm">{m.library_archive_recovery_manifest_rows({ rows: page.manifest.rows })}</p>
      ) : null}
      <ul className="divide-y border-y">
        {page.coverage.map((item) => (
          <li
            key={item.section}
            className="grid min-w-0 gap-x-6 gap-y-1 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          >
            <span className="font-medium">{sectionLabel(item.section)}</span>
            <span>
              {item.capture === 'empty'
                ? m.library_archive_recovery_coverage_empty()
                : item.treatment === 'retained-unsupported'
                  ? m.library_archive_recovery_coverage_unsupported({ rows: item.rows })
                  : m.library_archive_recovery_coverage_requires_mapping({ rows: item.rows })}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{m.library_archive_recovery_omissions()}</p>
      <EvidenceDetails value={{ manifest: page.manifest, coverage: page.coverage }} />
    </section>
  );
}

function CollectionOption({
  collection,
  disabled,
  onChoose,
}: {
  collection: RecoveryCollection;
  disabled: boolean;
  onChoose: (collection: RecoveryCollection) => void;
}) {
  return (
    <li className="grid min-w-0 gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="grid min-w-0 gap-2">
        <h3 className="h-auto break-words font-semibold">
          {collection.title || m.library_archive_recovery_untitled()}
        </h3>
        {collection.description ? <p className="h-auto break-words text-sm">{collection.description}</p> : null}
        <p className="text-sm text-muted-foreground">
          {m.library_archive_recovery_collection_members({ count: collection.memberCount })}
          {' · '}
          {collection.orderComplete
            ? m.library_archive_recovery_order_available()
            : m.library_archive_recovery_order_incomplete()}
        </p>
        <p className="text-sm">
          {collection.eligible
            ? m.library_archive_recovery_private_collection()
            : m.library_archive_recovery_collection_unsupported()}
        </p>
        <EvidenceDetails value={collection} />
      </div>
      <Button
        type="button"
        variant="outline"
        className={actionClass}
        disabled={disabled || !collection.eligible}
        onClick={() => onChoose(collection)}
      >
        {m.library_archive_recovery_choose_collection()}
      </Button>
    </li>
  );
}

export function ArchiveCollectionChooser({
  page,
  busy,
  canPrevious,
  onChoose,
  onFirst,
  onPrevious,
  onNext,
}: {
  page: RecoveryCollectionsPage;
  busy: boolean;
  canPrevious: boolean;
  onChoose: (collection: RecoveryCollection) => void;
  onFirst: (event: MouseEvent<HTMLButtonElement>) => void;
  onPrevious: (event: MouseEvent<HTMLButtonElement>) => void;
  onNext: (cursor: string, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.5fr)]">
      <Coverage page={page} />
      <section className="grid gap-4" aria-labelledby="recovery-collections-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-1">
            <h2 id="recovery-collections-title" tabIndex={-1} className="text-lg font-semibold">
              {m.library_archive_recovery_collections_title()}
            </h2>
            <p className="text-sm text-muted-foreground">{m.library_archive_recovery_collection_window()}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canPrevious ? (
              <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onPrevious}>
                {m.library_window_previous()}
              </Button>
            ) : null}
            <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onFirst}>
              {m.library_archive_recovery_first_page()}
            </Button>
            {page.next ? (
              <Button
                variant="outline"
                className={actionClass}
                type="button"
                disabled={busy}
                onClick={(event) => onNext(page.next!, event)}
              >
                {m.library_archive_recovery_next_page()}
              </Button>
            ) : null}
          </div>
        </div>
        {page.collections.length ? (
          <ul role="list" className="divide-y divide-border">
            {page.collections.map((collection) => (
              <CollectionOption key={collection.id} collection={collection} disabled={busy} onChoose={onChoose} />
            ))}
          </ul>
        ) : (
          <p role="status" className="text-muted-foreground">
            {page.sourceRecordCount === 0
              ? m.library_archive_recovery_no_collections()
              : m.library_archive_recovery_no_collection_window()}
          </p>
        )}
      </section>
    </div>
  );
}

function noteLabel(row: RecoveryOccurrence): string {
  if (!row.notePresent) return m.library_archive_recovery_note_missing();
  if (!row.noteValid) return m.library_archive_recovery_note_invalid();
  if (row.noteState === 'cleared') return m.library_archive_recovery_note_cleared();
  if (row.noteState === 'empty') return m.library_archive_recovery_note_empty();
  return m.library_archive_recovery_note_value();
}

function OccurrenceRow({
  row,
  selected,
  disabled,
  limitReached,
  index,
  onToggle,
}: {
  row: RecoveryOccurrence;
  selected: boolean;
  disabled: boolean;
  limitReached: boolean;
  index: number;
  onToggle: (row: RecoveryOccurrence) => void;
}) {
  const unavailable = !canSelectOccurrence(row);
  return (
    <li className="grid min-w-0 gap-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)]">
      <label className="flex items-center gap-3 sm:items-start sm:pt-1">
        <NativeCheckbox
          className="shrink-0"
          checked={selected}
          disabled={disabled || unavailable || (!selected && limitReached)}
          onChange={() => onToggle(row)}
          aria-label={m.library_archive_recovery_select_occurrence({ occurrence: index + 1 })}
        />
        <span className="font-medium">{m.library_archive_recovery_occurrence_number({ occurrence: index + 1 })}</span>
      </label>
      <div className="grid min-w-0 gap-2">
        <p className="text-sm">
          {row.sourceSubjectId
            ? m.library_archive_present_title_unavailable()
            : m.library_archive_recovery_subject_missing()}
        </p>
        <p className="h-auto whitespace-pre-wrap break-words text-sm">
          <span className="font-medium">{noteLabel(row)}: </span>
          {row.note ?? m.library_archive_recovery_note_none()}
        </p>
        <p className="text-sm text-muted-foreground">
          {row.orderState === 'supported'
            ? m.library_archive_recovery_native_order()
            : m.library_archive_recovery_order_unsupported()}
        </p>
        {unavailable ? (
          <p className="text-sm text-destructive">{m.library_archive_recovery_note_cannot_preserve()}</p>
        ) : null}
        <EvidenceDetails value={row} />
      </div>
    </li>
  );
}

export function ArchiveOccurrenceChooser({
  page,
  selected,
  busy,
  onToggle,
  onTogglePage,
  onReview,
  showReviewAction = true,
  onPage,
  onFirst,
  canPrevious,
  onPrevious,
  onCollections,
}: {
  page: RecoveryOccurrencesPage;
  selected: OccurrenceSelection;
  busy: boolean;
  onToggle: (row: RecoveryOccurrence) => void;
  onTogglePage: (rows: readonly RecoveryOccurrence[]) => void;
  onReview?: () => void;
  showReviewAction?: boolean;
  onPage: (cursor: string, event: MouseEvent<HTMLButtonElement>) => void;
  onFirst: (event: MouseEvent<HTMLButtonElement>) => void;
  canPrevious: boolean;
  onPrevious: (event: MouseEvent<HTMLButtonElement>) => void;
  onCollections: () => void;
}) {
  const rows = page.occurrences;
  return (
    <section className="grid gap-4" aria-labelledby="recovery-occurrences-title">
      <div className="grid gap-2">
        <h2 id="recovery-occurrences-title" tabIndex={-1} className="text-lg font-semibold">
          {m.library_archive_recovery_occurrences_title()}
        </h2>
        <p className="text-sm text-muted-foreground">
          {m.library_archive_recovery_selection_count({ count: selected.size, maximum: RECOVERY_SELECTED_OCCURRENCES })}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onCollections}>
          {m.library_archive_recovery_back_collections()}
        </Button>
        <Button
          variant="outline"
          className={actionClass}
          type="button"
          disabled={busy || !rows.some(canSelectOccurrence)}
          onClick={() => onTogglePage(rows)}
        >
          {m.library_archive_recovery_select_page()}
        </Button>
        <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onFirst}>
          {m.library_archive_recovery_first_page()}
        </Button>
        {canPrevious ? (
          <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onPrevious}>
            {m.library_window_previous()}
          </Button>
        ) : null}
        {showReviewAction && onReview ? (
          <Button
            variant="outline"
            className={actionClass}
            type="button"
            disabled={busy || !selected.size}
            onClick={onReview}
          >
            {m.library_archive_recovery_open_review()}
          </Button>
        ) : null}
        {page.next ? (
          <Button
            variant="outline"
            className={actionClass}
            type="button"
            disabled={busy}
            onClick={(event) => onPage(page.next!, event)}
          >
            {m.library_archive_recovery_next_page()}
          </Button>
        ) : null}
      </div>
      {rows.length ? (
        <ol role="list" className="divide-y divide-border" aria-label={m.library_archive_recovery_occurrences_title()}>
          {rows.map((row, index) => (
            <OccurrenceRow
              key={row.sourceOccurrenceId}
              row={row}
              index={index}
              selected={selected.has(row.sourceOccurrenceId)}
              disabled={busy}
              limitReached={selectionLimitReached(selected)}
              onToggle={onToggle}
            />
          ))}
        </ol>
      ) : (
        <p role="status" className="text-muted-foreground">
          {m.library_archive_recovery_empty_occurrences()}
        </p>
      )}
    </section>
  );
}

function subjectSources(selected: OccurrenceSelection): string[] {
  return [
    ...new Set(
      [...selected.values()].flatMap((row) =>
        row.sourceSubjectId && RECOVERY_ID.test(row.sourceSubjectId) ? [row.sourceSubjectId] : [],
      ),
    ),
  ].sort();
}

function presentationSourceText(source: RecoveryPresentationChoice['source']): string {
  switch (source) {
    case 'mixed':
      return m.library_archive_recovery_presentation_source_mixed();
    case 'archived':
      return m.library_archive_recovery_presentation_source_archived();
    case 'alternative':
      return m.library_archive_recovery_presentation_source_alternative();
    case null:
      return m.library_archive_recovery_presentation_source_unreviewed();
  }
}

function SealedPresentationChoice({ choice }: { choice: RecoveryPresentationChoice }) {
  return (
    <section className="grid min-w-0 gap-3" data-recovery-presentation="sealed">
      <h4 className="font-semibold">{m.library_archive_recovery_presentation_sealed()}</h4>
      <dl className="grid min-w-0 gap-2 text-sm sm:grid-cols-2">
        <div className="grid min-w-0 gap-1">
          <dt className="font-medium">{m.library_archive_recovery_presentation_kind()}</dt>
          <dd className="h-auto [overflow-wrap:anywhere]">{choice.kind ?? m.library_collection_mixed_label()}</dd>
        </div>
        <div className="grid min-w-0 gap-1">
          <dt className="font-medium">{m.library_archive_recovery_presentation_source()}</dt>
          <dd>{presentationSourceText(choice.source)}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">{m.library_archive_recovery_presentation_sealed_help()}</p>
      <EvidenceDetails value={choice} title={m.library_archive_progress_exact()} />
    </section>
  );
}

export function ArchiveRecoveryReview({
  collection,
  selected,
  targets,
  presentationKind,
  presentationEvidence,
  review,
  busy,
  onTarget,
  onPresentationKind,
  onSubmit,
  onApply,
}: {
  collection: RecoveryCollection;
  selected: OccurrenceSelection;
  targets: ReadonlyMap<string, EntityPickerSubject>;
  presentationKind: string | null;
  presentationEvidence: RecoveryPresentationEvidence | null;
  review: RecoveryReview | null;
  busy: boolean;
  onTarget: (sourceSubjectId: string, target: EntityPickerSubject | null) => void;
  onPresentationKind: (kind: string | null) => void;
  onSubmit: () => void;
  onApply: () => void;
}) {
  const sources = subjectSources(selected);
  const [approval, setApproval] = useState<RecoveryReview['review']>(null);
  const seal = review?.review ?? null;
  const confirmed = seal !== null && approval === seal;
  return (
    <section className="grid gap-6" aria-labelledby="recovery-review-title">
      <div className="grid gap-3">
        <h2 id="recovery-review-title" className="text-lg font-semibold">
          {m.library_archive_recovery_review_title()}
        </h2>
        <p>{m.library_archive_recovery_review_help()}</p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1">
            <dt className="font-medium">{m.library_archive_recovery_destination()}</dt>
            <dd>{m.library_archive_recovery_new_private_destination()}</dd>
          </div>
          <div className="grid gap-1">
            <dt className="font-medium">{m.library_archive_recovery_title_label()}</dt>
            <dd className="h-auto break-words">{collection.title || m.library_archive_recovery_untitled()}</dd>
          </div>
          <div className="grid gap-1 sm:col-span-2">
            <dt className="font-medium">{m.library_archive_recovery_description_label()}</dt>
            <dd className="h-auto whitespace-pre-wrap break-words">
              {collection.description || m.library_archive_recovery_no_description()}
            </dd>
          </div>
          <div className="grid gap-1">
            <dt className="font-medium">{m.library_archive_recovery_selected_label()}</dt>
            <dd>
              {m.library_archive_recovery_selection_count({
                count: selected.size,
                maximum: RECOVERY_SELECTED_OCCURRENCES,
              })}
            </dd>
          </div>
          <div className="grid gap-1">
            <dt className="font-medium">{m.library_archive_recovery_order_label()}</dt>
            <dd>{m.library_archive_recovery_order_native_review()}</dd>
          </div>
        </dl>
      </div>

      {!review ? (
        <RecoveryPresentationChoices
          kind={presentationKind}
          evidence={presentationEvidence}
          disabled={busy}
          onChange={onPresentationKind}
        />
      ) : null}

      <section className="grid gap-3 border-t border-border pt-4" aria-labelledby="recovery-mappings-title">
        <h3 id="recovery-mappings-title" className="font-semibold">
          {m.library_archive_recovery_mappings_title()}
        </h3>
        <p className="text-sm text-muted-foreground">{m.library_archive_recovery_mappings_help()}</p>
        {sources.length ? (
          sources.map((sourceSubjectId, index) => (
            <div key={sourceSubjectId} className="grid min-w-0 gap-2">
              <p className="font-medium">{m.library_archive_present_item({ number: index + 1 })}</p>
              <EvidenceDetails value={{ sourceSubjectId }} />
              <CopyEditionPicker
                value={targets.get(sourceSubjectId) ?? null}
                disabled={busy || Boolean(review)}
                onChange={(target) => onTarget(sourceSubjectId, target)}
              />
            </div>
          ))
        ) : (
          <p role="status">{m.library_archive_recovery_no_mappings()}</p>
        )}
      </section>

      <section className="grid gap-3 border-t border-border pt-4" aria-labelledby="recovery-selected-occurrences-title">
        <h3 id="recovery-selected-occurrences-title" className="font-semibold">
          {m.library_archive_recovery_notes_title()}
        </h3>
        <ImportBatchList ordered className="max-h-[30rem] overflow-auto">
          {[...selected.values()].map((row, index) => (
            <ImportBatchItem
              key={row.sourceOccurrenceId}
              headingLevel={4}
              title={
                <>
                  {m.library_archive_recovery_occurrence_number({ occurrence: index + 1 })} ·{' '}
                  {(row.sourceSubjectId && targets.get(row.sourceSubjectId)?.title) ||
                    m.library_archive_present_title_unavailable()}
                </>
              }
            >
              <p className="h-auto whitespace-pre-wrap break-words text-sm">
                <span className="font-medium">{noteLabel(row)}: </span>
                {row.note ?? m.library_archive_recovery_note_none()}
              </p>
              <p className="text-xs text-muted-foreground">
                {row.orderState === 'supported'
                  ? m.library_archive_recovery_native_order()
                  : m.library_archive_recovery_order_unsupported()}
              </p>
              <EvidenceDetails value={row} />
            </ImportBatchItem>
          ))}
        </ImportBatchList>
      </section>

      {review ? (
        <div className="grid min-w-0 gap-3 border-t pt-5">
          <h3 className="font-semibold">{m.library_archive_recovery_native_review_title()}</h3>
          {review.review ? <SealedPresentationChoice choice={review.review.presentation} /> : null}
          <p>
            {review.completeMembership
              ? m.library_archive_recovery_membership_complete()
              : m.library_archive_recovery_membership_partial()}
          </p>
          <p>
            {review.completeOrder
              ? m.library_archive_recovery_order_complete()
              : m.library_archive_recovery_order_partial()}
          </p>
          {review.mappings.map((mapping) => (
            <p key={mapping.sourceSubjectId} className="break-all text-sm">
              {mapping.state === 'mapped'
                ? m.library_archive_recovery_mapping_current({
                    id:
                      targets.get(mapping.sourceSubjectId)?.id === mapping.currentSubjectId
                        ? targets.get(mapping.sourceSubjectId)!.title
                        : m.library_archive_present_title_unavailable(),
                  })
                : mapping.state === 'canonical-changed'
                  ? m.library_archive_recovery_mapping_changed()
                  : m.library_archive_recovery_mapping_unresolved()}
            </p>
          ))}
          <p>
            {review.pin.state === 'unsupported'
              ? m.library_archive_recovery_pin_unsupported()
              : m.library_archive_recovery_pin_state({
                  state:
                    review.pin.state === 'applied'
                      ? m.library_archive_recovery_effect_applied()
                      : review.pin.state === 'pending'
                        ? m.library_archive_recovery_effect_pending()
                        : review.pin.state === 'none'
                          ? m.library_archive_recovery_effect_not_applicable()
                          : m.library_archive_present_unknown(),
                })}
          </p>
          <p>{m.library_archive_recovery_destination_private()}</p>
          <p>{m.library_archive_recovery_note_choice_help()}</p>
          <EvidenceDetails value={review} title={m.library_archive_progress_exact()} />
          {seal ? (
            <>
              <label className="flex min-h-11 items-start gap-3 py-2">
                <NativeCheckbox
                  className="mt-1 shrink-0"
                  checked={confirmed}
                  disabled={busy}
                  onChange={(event) => setApproval(event.currentTarget.checked ? seal : null)}
                />
                <span>{m.library_archive_recovery_confirm_private()}</span>
              </label>
              <Button
                type="button"
                className={actionClass + ' justify-self-start'}
                disabled={busy || !confirmed}
                onClick={() => {
                  if (!confirmed || busy) return;
                  setApproval(null);
                  onApply();
                }}
              >
                {busy ? m.library_archive_recovery_applying() : m.library_archive_recovery_apply_action()}
              </Button>
            </>
          ) : (
            <div className="space-y-2">
              <p role="status">{m.rw_portability_preview_only()}</p>
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={busy || !selected.size}
                onClick={onSubmit}
              >
                {m.library_archive_recovery_review_action()}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          disabled={busy || !selected.size}
          onClick={onSubmit}
        >
          {m.library_archive_recovery_review_action()}
        </Button>
      )}
    </section>
  );
}
