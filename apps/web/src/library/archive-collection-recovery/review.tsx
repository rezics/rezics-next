import { archivedResourceLabel } from './resource';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { entityPickerDistinction, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { CopyEditionPicker } from '../copy-edition-picker';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { actionClass } from '../private-export/controls';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { EvidenceDetails } from '../archive-progress-recovery/review';
import { sectionLabel } from '../archive-entry-recovery/presentation';
import {
  RECOVERY_SELECTED_OCCURRENCES,
  type RecoveryCollection,
  type RecoveryCollectionsPage,
  type RecoveryOccurrence,
  type RecoveryOccurrencesPage,
  type RecoveryReview,
  type RecoveryPresentationEvidence,
} from './contract';
import { RecoveryPresentationChoices, RecoverySealedPresentation } from './presentation';
import { reviewOccurrences, canSelectOccurrence, selectionLimitReached, type OccurrenceSelection } from './selection';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';

function Coverage({ page }: { page: RecoveryCollectionsPage }) {
  return (
    <details className="min-w-0 space-y-3 border-t pt-3">
      <LibraryDisclosureSummary className="font-medium">
        {m.library_archive_recovery_coverage_title()}
      </LibraryDisclosureSummary>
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
    </details>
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
    <div className="grid min-w-0 gap-4">
      <section className="grid gap-4" aria-labelledby="recovery-collections-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="recovery-collections-title" tabIndex={-1} className="text-lg font-semibold">
            {m.library_archive_recovery_collections_title()}
          </h2>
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
      <Coverage page={page} />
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

function selectionCount(selected: OccurrenceSelection) {
  return m.library_archive_recovery_selection_count({
    count: selected.size.toLocaleString(getLocale()),
    maximum: RECOVERY_SELECTED_OCCURRENCES.toLocaleString(getLocale()),
  });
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
        <p className="text-sm">{archivedResourceLabel(row.sourceTarget)}</p>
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
        <p className="text-sm text-muted-foreground">{selectionCount(selected)}</p>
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

type MatchGroup = ReturnType<typeof reviewOccurrences>['ordered'];

function groupLabel(rows: MatchGroup) {
  if (rows.length === 1) return m.library_archive_recovery_occurrence_number({ occurrence: rows[0]!.number });
  if (rows.length > 4) return m.library_archive_recovery_mapping_count({ count: rows.length });
  return m.library_archive_recovery_mapping_positions({
    positions: new Intl.ListFormat(getLocale()).format(rows.map(({ number }) => String(number))),
  });
}

function NoteExcerpts({ rows, current }: { rows: MatchGroup; current: number }) {
  const visible = rows.filter(({ number }, index) => index < 2 || number === current);
  const more = rows.filter(({ number }, index) => index >= 2 && number !== current);
  function excerpt({ row, number }: MatchGroup[number]) {
    return (
      <li key={number} className="line-clamp-2 text-sm wrap-anywhere">
        {rows.length > 1 && <span className="font-medium tabular-nums">{number} · </span>}
        <bdi>{row.note?.trim() || noteLabel(row)}</bdi>
      </li>
    );
  }
  return (
    <>
      <ul className="space-y-1">{visible.map(excerpt)}</ul>
      {more.length > 0 && (
        <details>
          <LibraryDisclosureSummary>{m.library_subject_chooser_more({ count: more.length })}</LibraryDisclosureSummary>
          <ul className="space-y-1">{more.map(excerpt)}</ul>
        </details>
      )}
    </>
  );
}

function matchText(
  target: EntityPickerSubject | undefined,
  mapping: RecoveryReview['mappings'][number] | undefined,
  sealed: boolean,
) {
  if (mapping || sealed) {
    if (mapping?.state === 'canonical-changed') return m.library_archive_recovery_mapping_changed();
    if (mapping?.state !== 'mapped') return m.library_archive_recovery_mapping_unresolved();
    if (!target || mapping.currentSubjectId !== target.id) return m.library_archive_present_title_unavailable();
  }
  if (!target) return null;
  const reference = entityPickerDistinction(target)?.preview?.text;
  const label = [target.title, target.typeLabel, target.year, reference].filter(Boolean).join(' · ');
  return sealed ? m.library_archive_recovery_mapping_current({ id: label }) : label;
}

export function ArchiveRecoveryReview({
  collection,
  selected,
  targets,
  presentationKind,
  presentationEvidence,
  review,
  busy,
  onEdit,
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
  onEdit: (sourceSubjectId: string) => void;
  onTarget: (sourceSubjectId: string, target: EntityPickerSubject | null) => void;
  onPresentationKind: (kind: string | null) => void;
  onSubmit: () => void;
  onApply: () => void;
}) {
  const { ordered, groups } = reviewOccurrences(selected);
  const [approval, setApproval] = useState<RecoveryReview['review']>(null);
  const seal = review?.review ?? null;
  const unavailable = new Set(seal?.unavailableOccurrenceIds);
  const confirmed = seal !== null && approval === seal;
  const mappings = new Map(
    (seal?.mappings ?? review?.mappings ?? []).map((mapping) => [mapping.sourceSubjectId, mapping]),
  );
  const [editing, setEditing] = useState<{ source: string; number: number } | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const submitted = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  function submit(event: MouseEvent<HTMLButtonElement>) {
    submitted.current = event.currentTarget;
    onSubmit();
  }
  useLayoutEffect(() => {
    if (!review && editing) {
      picker.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
      picker.current?.scrollIntoView?.({ block: 'center' });
      return;
    }
    const button = submitted.current;
    if (!review || !button) return;
    submitted.current = null;
    const doc = button.ownerDocument;
    if (doc.activeElement === button || doc.activeElement === doc.body) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [review, editing]);
  return (
    <section className="grid gap-6" aria-labelledby="recovery-review-title">
      <div className="grid gap-3">
        <h2 id="recovery-review-title" ref={heading} tabIndex={-1} className="scroll-mt-20 text-lg font-semibold">
          {m.library_archive_recovery_review_title()}
        </h2>
        {review && !seal && (
          <p className="font-medium" role="status">
            {m.rw_portability_preview_only()}
          </p>
        )}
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
          {collection.description ? (
            <div className="grid gap-1 sm:col-span-2">
              <dt className="font-medium">{m.library_archive_recovery_description_label()}</dt>
              <dd className="whitespace-pre-wrap break-words">{collection.description}</dd>
            </div>
          ) : null}
          <div className="grid gap-1">
            <dt className="font-medium">{m.library_archive_recovery_selected_label()}</dt>
            <dd>{selectionCount(selected)}</dd>
            <dd className="text-sm text-muted-foreground">
              {m.library_archive_recovery_collection_members({ count: collection.memberCount })}
            </dd>
          </div>
          <div className="grid gap-1">
            <dt className="font-medium">{m.library_archive_recovery_order_label()}</dt>
            <dd>
              {review
                ? review.completeOrder
                  ? m.library_archive_recovery_order_complete()
                  : m.library_archive_recovery_order_partial()
                : collection.orderComplete
                  ? m.library_archive_recovery_order_native_review()
                  : m.library_archive_recovery_order_incomplete()}
            </dd>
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

      {!review && groups.size > 0 && (
        <section className="grid gap-3 border-t pt-4" aria-labelledby="recovery-mappings-title">
          <h3 id="recovery-mappings-title" className="font-semibold">
            {m.library_archive_recovery_mappings_title()}
          </h3>
          <p className="text-sm text-muted-foreground">{m.library_archive_recovery_mappings_help()}</p>
          <div className="divide-y">
            {[...groups].map(([source, rows]) => {
              const label = groupLabel(rows);
              const active = editing?.source === source;
              const current = active ? editing.number : rows[0]!.number;
              const searchLabel =
                rows.length > 4 ? m.library_archive_recovery_occurrence_number({ occurrence: current }) : label;
              return (
                <div
                  key={source}
                  className="grid min-w-0 items-start gap-2 py-3 sm:grid-cols-2 sm:gap-6"
                  ref={active ? picker : null}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="font-medium">{label}</h4>
                      <EvidenceDetails value={{ sourceSubjectId: source }} />
                    </div>
                    <NoteExcerpts rows={rows} current={current} />
                  </div>
                  <CopyEditionPicker
                    label={m.library_copy_edition() + ' · ' + searchLabel}
                    value={targets.get(source) ?? null}
                    disabled={busy}
                    onChange={(target) => onTarget(source, target)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="grid gap-3" aria-labelledby="recovery-selected-occurrences-title">
        <h3 id="recovery-selected-occurrences-title" className="font-semibold">
          {m.library_archive_recovery_notes_title()}
        </h3>
        {!groups.size && <p role="status">{m.library_archive_recovery_no_mappings()}</p>}
        <ImportBatchList ordered className={ordered.length > 4 ? 'max-h-[70dvh] overflow-auto' : undefined}>
          {ordered.map(({ row, number, source }) => {
            const position = m.library_archive_recovery_occurrence_number({ occurrence: number });
            const target = source ? targets.get(source) : undefined;
            const group = source ? groups.get(source) : undefined;
            const mapping = source ? mappings.get(source) : undefined;
            const match = source ? matchText(target, mapping, !!seal) : null;
            const action = target
              ? m.library_archive_recovery_mapping_edit()
              : m.library_archive_recovery_mapping_choose();
            return (
              <ImportBatchItem
                key={row.sourceOccurrenceId}
                headingLevel={4}
                title={position + ' · ' + archivedResourceLabel(row.sourceTarget)}
              >
                <div className="grid min-w-0 items-start gap-x-6 gap-y-1 sm:grid-cols-2">
                  <div className="min-w-0">
                    <p id={'recovery-note-' + number} className="whitespace-pre-wrap text-sm">
                      <span className="font-medium">{noteLabel(row)}: </span>
                      {row.note ?? m.library_archive_recovery_note_none()}
                    </p>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      {row.orderState === 'supported'
                        ? m.library_archive_recovery_native_order()
                        : m.library_archive_recovery_order_unsupported()}
                      <EvidenceDetails value={row} />
                    </div>
                  </div>
                  {unavailable.has(row.sourceOccurrenceId) && (
                    <p className="text-sm font-medium">{m.library_subject_unavailable()}</p>
                  )}
                  {source && group && (review || match) && (
                    <div className="grid min-w-0 gap-1">
                      <div id={'recovery-match-' + number}>
                        {match && <p className="font-medium">{match}</p>}
                        {group.length > 1 && <p className="text-sm text-muted-foreground">{groupLabel(group)}</p>}
                      </div>
                      {review && (
                        <Button
                          type="button"
                          className={actionClass + ' justify-self-start'}
                          variant="outline"
                          disabled={busy}
                          aria-label={action + ' · ' + position}
                          aria-describedby={`recovery-note-${number} recovery-match-${number}`}
                          onClick={() => {
                            setEditing({ source, number });
                            setApproval(null);
                            onEdit(source);
                          }}
                        >
                          {action}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </ImportBatchItem>
            );
          })}
        </ImportBatchList>
      </section>

      {review ? (
        <div className="grid min-w-0 gap-3 border-t pt-5">
          <h3 className="font-semibold">{m.library_archive_recovery_native_review_title()}</h3>
          {review.review ? <RecoverySealedPresentation choice={review.review.presentation} /> : null}
          <p>
            {review.completeMembership
              ? m.library_archive_recovery_membership_complete()
              : m.library_archive_recovery_membership_partial()}
          </p>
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
          {seal && (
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
          )}
        </div>
      ) : null}
      {!seal && (
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          disabled={busy || !selected.size}
          onClick={submit}
        >
          {m.library_archive_recovery_review_action()}
        </Button>
      )}
    </section>
  );
}
