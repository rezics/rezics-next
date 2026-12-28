import { CopyPlatform, copyPlatformPeers } from '../copy-platform';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { CopyItem } from '../copies-read';
import type { CopyProfile } from '../copies-profiles';
import { displayLibraryTitle } from '../title';
import { subjectHref } from '../../subject/subject-href';
import { withSubjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { CopyReadingContextView } from '../copy-reading-context/view';
import { InventoryLoan, type useInventoryLoans } from '../copy-inventory-loans';
import { CopyInventoryHistory } from './history';
import { CopyTextReader, dateText } from './text-reader';
import type { CopyInventorySelection, RetiredCopy } from './selection';
import { copyConditionDisplayText, kindAdmitsCondition } from '../copy-condition';
import { copyPurchaseLabel } from '../copy-purchase';
import type { CopyConditionDisplay } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';

const control = 'ui-control';

/** Differences describe these supplied observations only; they make no claim about other holdings. */
function Fact({ label, children, different = false }: { label: string; children: ReactNode; different?: boolean }) {
  if (children === null && !different) return null;
  return (
    <div className="min-w-0 border-t border-border py-3">
      <dt className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        {label}
        {different ? (
          <span className="text-xs font-medium text-muted-foreground">{m.library_copy_compare_different()}</span>
        ) : null}
      </dt>
      <dd className="min-w-0 space-y-1 pt-1 text-sm [overflow-wrap:anywhere]">
        {children ?? <span className="text-muted-foreground">{m.library_copy_compare_not_recorded()}</span>}
      </dd>
    </div>
  );
}

function HistoricalLabel({ value, language }: { value: string | undefined; language: string | undefined }) {
  return value ? (
    <span lang={language}>{value}</span>
  ) : (
    <span className="text-muted-foreground">{m.library_copy_compare_label_missing()}</span>
  );
}

/** Each card is one exact native row, even when every readable title is equal. */
function ReceivedCopy({
  copy,
  position,
  selected,
  platformPeers,
  editorOpen,
  loanFor,
  returnTo,
  onEdit,
  onRemove,
}: {
  copy: CopyItem;
  position: number;
  selected: CopyItem[];
  platformPeers: readonly string[] | undefined;
  editorOpen: boolean;
  loanFor?: ReturnType<typeof useInventoryLoans>['forCopy'] | undefined;
  returnTo: string | undefined;
  onEdit: (trigger: HTMLButtonElement) => void;
  onRemove: () => void;
}) {
  const heading = useId();
  const locale = getLocale();
  const positionLabel = m.library_copy_compare_page_position({ position });
  const title = copy.subject ? displayLibraryTitle(copy.subject.label, locale) : null;
  const href = copy.subject
    ? withSubjectVisitReturn(
        subjectHref({ id: copy.subject.id, label: title!.text }, locale).href,
        returnTo ?? '',
        locale,
      )
    : null;
  const different = (
    field:
      | 'platformId'
      | 'externalItemId'
      | 'platformAccount'
      | 'location'
      | 'source'
      | 'purchase'
      | 'note'
      | 'acquiredOn'
      | 'disposedOn',
  ) => selected.some((other) => other[field] !== copy[field]);
  const conditionKey = (value: CopyConditionDisplay | undefined) =>
    !value || value.state === 'not_recorded'
      ? 'not_recorded'
      : value.state === 'recorded'
        ? `recorded:${value.id}`
        : value.state;
  const condition = (field: 'mediaCondition' | 'packagingCondition', label: string) => {
    if (!selected.some((row) => row[field] && row[field].state !== 'not_recorded')) return null;
    const value = copy[field];
    const different = !!value && selected.some((row) => row[field] && conditionKey(row[field]) !== conditionKey(value));
    return (
      <Fact label={label} different={different}>
        {value ? copyConditionDisplayText(value) : m.library_copy_condition_unchecked()}
      </Fact>
    );
  };
  // A missing historical label stays separate from the raw identifier and its historical meaning.
  const differentKind = selected.some(
    (other) =>
      other.kind !== copy.kind ||
      other.kindLabel !== copy.kindLabel ||
      other.kindLabelLanguage !== copy.kindLabelLanguage ||
      other.meaning !== copy.meaning,
  );
  const differentStatus = selected.some(
    (other) =>
      other.status !== copy.status ||
      other.statusLabel !== copy.statusLabel ||
      other.statusLabelLanguage !== copy.statusLabelLanguage ||
      other.meaning !== copy.meaning,
  );
  return (
    <article
      aria-labelledby={heading}
      data-copy-comparison-id={copy.id}
      className="grid min-w-0 content-start border-t border-border pt-4 lg:row-span-3 lg:grid-rows-subgrid"
    >
      <header className="min-w-0 space-y-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <p className="text-sm font-medium text-muted-foreground">{positionLabel}</p>
          <ResourceDetails
            label={m.library_copy_compare_identifiers()}
            triggerLabel={m.library_copy_compare_identifiers() + ' · ' + positionLabel}
            className="text-sm"
          >
            <dl className="space-y-2 pt-2">
              <IdentifierDetail label={m.library_copy_compare_id()} value={copy.id} />
              {copy.platformId && <IdentifierDetail label={m.library_copy_platform()} value={copy.platformId} />}
              <div>
                <dt className="text-muted-foreground">{m.library_copy_compare_revision()}</dt>
                <dd>
                  <code>{copy.revision}</code>
                </dd>
              </div>
            </dl>
          </ResourceDetails>
        </div>
        <h3 id={heading} lang={title?.lang} className="h-auto font-semibold [overflow-wrap:anywhere]">
          {href ? (
            <a href={href} className="text-primary underline underline-offset-4">
              {title!.text}
            </a>
          ) : (
            m.library_subject_unavailable()
          )}
        </h3>
        <InventoryLoan loan={loanFor?.(copy.id)} />
        {copy.subject?.typeLabel ? <p className="text-sm">{copy.subject.typeLabel}</p> : null}
      </header>
      <dl className="min-w-0">
        <Fact label={m.library_copy_compare_context()}>
          <CopyReadingContextView context={copy.readingContext} returnTo={returnTo} locale={locale} />
        </Fact>
        <Fact label={m.library_copy_kind()} different={differentKind}>
          <HistoricalLabel value={copy.kindLabel} language={copy.kindLabelLanguage} />
        </Fact>
        <Fact label={m.library_copy_status()} different={differentStatus}>
          <HistoricalLabel value={copy.statusLabel} language={copy.statusLabelLanguage} />
          <CopyInventoryHistory copy={copy} />
        </Fact>
        <Fact label={m.library_copy_platform()} different={different('platformId')}>
          {copy.platformId ? (
            <CopyPlatform platformId={copy.platformId} platformLabel={copy.platformLabel} peers={platformPeers} />
          ) : null}
        </Fact>
        <Fact label={m.library_copy_item_id()} different={different('externalItemId')}>
          {copy.externalItemId ? (
            <ResourceIdentifier full value={copy.externalItemId} label={m.library_copy_item_id()} />
          ) : null}
        </Fact>
        <Fact label={m.library_copy_platform_account()} different={different('platformAccount')}>
          {copy.platformAccount ?? null}
        </Fact>
        <Fact label={m.library_copy_location()} different={different('location')}>
          {copy.location === null ? null : (
            <CopyTextReader
              value={copy.location}
              expandLabel={m.library_copy_note_reader_expand_location()}
              collapseLabel={m.library_copy_note_reader_collapse_location()}
            />
          )}
        </Fact>
        <Fact label={m.library_copy_source()} different={different('source')}>
          {copy.source === null ? null : (
            <CopyTextReader
              value={copy.source}
              expandLabel={m.library_copy_note_reader_expand_source()}
              collapseLabel={m.library_copy_note_reader_collapse_source()}
            />
          )}
        </Fact>
        <Fact label={m.library_copy_purchase()} different={different('purchase')}>
          {copy.purchase ? copyPurchaseLabel(copy.purchase) : null}
        </Fact>
        <Fact label={m.library_copy_acquired()} different={different('acquiredOn')}>
          {copy.acquiredOn === null ? null : <time dateTime={copy.acquiredOn}>{dateText(copy.acquiredOn)}</time>}
        </Fact>
        <Fact label={m.library_copy_disposed()} different={different('disposedOn')}>
          {copy.disposedOn === null ? null : <time dateTime={copy.disposedOn}>{dateText(copy.disposedOn)}</time>}
        </Fact>
        <Fact label={m.library_copy_note()} different={different('note')}>
          {copy.note === null ? null : (
            <CopyTextReader
              value={copy.note}
              expandLabel={m.library_copy_note_reader_expand_note()}
              collapseLabel={m.library_copy_note_reader_collapse_note()}
            />
          )}
        </Fact>
        {condition('mediaCondition', m.library_copy_condition_media())}
        {condition('packagingCondition', m.library_copy_condition_packaging())}
      </dl>
      <footer className="min-w-0 space-y-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="outline"
          className="ui-control w-full"
          onClick={(event) => onEdit(event.currentTarget)}
          disabled={editorOpen}
          aria-label={m.library_copy_compare_edit_named({
            position,
            title: title?.text ?? m.library_subject_unavailable(),
          })}
        >
          {m.library_copy_compare_edit()}
        </Button>
        <Button type="button" variant="outline" className="ui-control w-full" onClick={onRemove}>
          {m.library_copy_compare_remove()}
        </Button>
      </footer>
    </article>
  );
}

/** Retirement preserves identity and the observed revision, never an old private title or note. */
function RetiredObservation({
  observation,
  copies,
  selection,
  regionId,
}: {
  observation: RetiredCopy;
  copies: CopyItem[];
  selection: CopyInventorySelection;
  regionId: string;
}) {
  const current = copies.find((copy) => copy.id === observation.id);
  return (
    <div className="min-w-0 space-y-2 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <p className="font-medium">
          {current
            ? m.library_copy_compare_changed_position({ position: copies.indexOf(current) + 1 })
            : m.library_copy_compare_missing_record()}
        </p>
        <ResourceDetails label={m.library_copy_compare_previous_identity()} className="text-sm">
          <dl className="space-y-2 py-2">
            <IdentifierDetail label={m.library_copy_compare_id()} value={observation.id} />
            <div>
              <dt className="font-medium">{m.library_copy_compare_previous_revision()}</dt>
              <dd>
                <code>{observation.revision}</code>
              </dd>
            </div>
            {current ? (
              <div>
                <dt className="font-medium">{m.library_copy_compare_current_revision()}</dt>
                <dd>
                  <code>{current.revision}</code>
                </dd>
              </div>
            ) : null}
          </dl>
        </ResourceDetails>
      </div>
      {current ? (
        <Button
          type="button"
          variant="outline"
          className={control}
          onClick={() => selection.returnToRow(current, `${regionId}-select-${current.id}`)}
        >
          {m.library_copy_compare_find_row()}
        </Button>
      ) : null}
    </div>
  );
}

/** A reading region, deliberately independent of the editor shell and all native writers. */
export function CopyInventoryReview({
  id,
  selection,
  copies,
  profile,
  returnTo,
  editorOpen,
  loanFor,
  onEdit,
  onReturnToEditor,
}: {
  id: string;
  selection: CopyInventorySelection;
  copies: CopyItem[];
  profile?: CopyProfile | undefined;
  returnTo: string | undefined;
  editorOpen: boolean;
  loanFor?: ReturnType<typeof useInventoryLoans>['forCopy'] | undefined;
  onEdit: (row: CopyItem, trigger: HTMLButtonElement | null) => void;
  onReturnToEditor: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (selection.open && !wasOpen.current) heading.current?.focus();
    wasOpen.current = selection.open;
  }, [selection.open]);
  const focusHeading = () => heading.current?.focus();
  const platforms = copyPlatformPeers(selection.copies);
  const graded = selection.copies.some(
    (row) =>
      (row.mediaCondition && row.mediaCondition.state !== 'not_recorded') ||
      (row.packagingCondition && row.packagingCondition.state !== 'not_recorded'),
  );
  const checkCondition = selection.copies.some((copy) => {
    if (copy.mediaCondition || copy.packagingCondition) return false;
    const kind = profile?.kinds.find((entry) => entry.id === copy.kind);
    return kind ? kindAdmitsCondition(kind.condition) : graded;
  });
  const compact = !selection.open && !selection.count && !selection.retired.length;
  // Wide screens align records side by side. Narrow screens show one complete record at a time.
  const columns =
    selection.count === 4
      ? 'lg:grid-cols-4'
      : selection.count === 3
        ? 'lg:grid-cols-3'
        : selection.count === 2
          ? 'lg:grid-cols-2'
          : 'lg:grid-cols-1';
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={compact ? 'sr-only focus-within:not-sr-only' : 'min-w-0 space-y-4 border-t border-border pt-2'}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2
            id={`${id}-title`}
            ref={heading}
            tabIndex={-1}
            className={
              compact
                ? 'sr-only focus:not-sr-only'
                : 'rounded-md font-semibold focus-visible:outline-2 focus-visible:outline-ring'
            }
          >
            {m.library_copy_compare_heading()}
          </h2>
          <p role="status" aria-atomic="true" className={compact ? 'sr-only' : 'text-sm text-muted-foreground'}>
            {m.library_copy_compare_count({ count: selection.count })}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className={control}
            hidden={compact}
            onClick={selection.open ? selection.close : selection.show}
            aria-expanded={selection.open}
            aria-controls={`${id}-body`}
          >
            {selection.open ? m.library_copy_compare_close() : m.library_copy_compare_open()}
          </Button>
          <Button
            type="button"
            variant="outline"
            className={control}
            hidden={!selection.count && !selection.retired.length}
            onClick={() => {
              selection.reset();
              focusHeading();
            }}
          >
            {m.library_copy_compare_reset()}
          </Button>
        </div>
      </div>
      {selection.retired.length ? (
        <div role="status" className="space-y-2 text-sm">
          <p>{m.library_copy_compare_reselect()}</p>
          {selection.retired.some((item) => item.reason === 'changed') ? (
            <p>{m.library_copy_compare_changed()}</p>
          ) : null}
          {selection.retired.some((item) => item.reason === 'missing') ? (
            <p>{m.library_copy_compare_missing()}</p>
          ) : null}
          {selection.retired.map((observation) => (
            <RetiredObservation
              key={`${observation.id}:${observation.revision}`}
              observation={observation}
              copies={copies}
              selection={selection}
              regionId={id}
            />
          ))}
          <Button type="button" variant="outline" className={control} onClick={selection.dismissRetired}>
            {m.library_copy_compare_dismiss()}
          </Button>
        </div>
      ) : null}
      {selection.count === 4 ? <p className="text-sm">{m.library_copy_compare_limit()}</p> : null}
      <div id={`${id}-body`} hidden={!selection.open} className="min-w-0 space-y-4">
        {checkCondition ? (
          <p className="text-sm text-muted-foreground">{m.library_copy_compare_condition_help()}</p>
        ) : null}
        {editorOpen ? (
          <div className="space-y-2 text-sm">
            <p>{m.library_copy_compare_editor_open()}</p>
            <Button type="button" variant="outline" className={control} onClick={onReturnToEditor}>
              {m.library_copy_compare_return_editor()}
            </Button>
          </div>
        ) : null}
        {!selection.count ? (
          <p className="text-sm">{m.library_copy_compare_empty()}</p>
        ) : (
          <div className={`grid min-w-0 grid-cols-1 gap-4 ${columns}`}>
            {selection.copies.map((copy) => (
              <ReceivedCopy
                key={`${copy.id}:${copy.revision}`}
                copy={copy}
                position={copies.indexOf(copy) + 1}
                selected={selection.copies}
                platformPeers={copy.platformId ? platforms.get(copy.platformId) : undefined}
                editorOpen={editorOpen}
                loanFor={loanFor}
                returnTo={returnTo}
                onRemove={() => {
                  selection.remove(copy);
                  focusHeading();
                }}
                onEdit={(trigger) => {
                  if (!editorOpen) selection.handoff(copy, (row) => onEdit(row, trigger));
                }}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
