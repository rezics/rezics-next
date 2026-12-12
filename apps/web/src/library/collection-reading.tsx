import { ResourceDetails } from '../resource-details';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { CoverGrid } from '@rezics/ui/cover-card';
import { MemberReadingDetail, MemberReadingItem } from '@rezics/ui/list-presentation';
import { collectionPagePositions, type CollectionPageOrder } from './collection-page-order';
import { CollectionMemberFinder } from './collection-member-finder';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ResourceMoreActions } from '../report/content-actions';
import { Share2Icon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { pageText } from '../features/pages/shared';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { collectionComparisonHref, type CollectionComparisonDefinitions } from './collection-comparison/model';
import { useCollectionComparisonReturn } from './collection-comparison/return';
import {
  CollectionMemberNote,
  CollectionMemberOccurrenceDetails,
  CollectionMemberSummary,
  collectionPositionScopeMessage,
  type CollectionMemberShare,
  type CollectionReadMember,
} from './collection-member-details';
import { CollectionMemberViewerDetails } from './collection-member-row';
import { collectionMemberRatio, type CollectionListPresentations } from './collection-presentation';
import {
  collectionPositionScopeFromAddress,
  collectionReadingPageKey,
  type CollectionPositionScope,
} from './collection-public-reading/position';
import { completedBookPositions, type CollectionViewerProjection } from './collection-viewer/model';
import { libraryTitleValue } from './title';

/** Native disclosures keep command owners mounted, including drafts and uncertain original intents. */
export function CollectionReadingTools({ actions }: { actions: ReactNode }) {
  if (!actions) return null;
  return (
    <div className="min-w-0 space-y-2 border-t border-border pt-3" data-collection-reading-tools>
      <NativeDisclosure label={m.collection_reading_bulk_actions()} data-collection-reading-disclosure="actions">
        <div className="min-w-0 space-y-4">{actions}</div>
      </NativeDisclosure>
    </div>
  );
}

/** A dynamic result page has its own share action and visit-bound failure handling. */
export function CollectionReadActions({
  id,
  current,
  onShare,
  details,
}: {
  details: ReactNode;
  id: string;
  current: () => boolean;
  onShare: () => void | Promise<void>;
}) {
  return (
    <ResourceDetails
      label={m.collection_reading_view_details()}
      renderMenu={(entries, triggerRef) => (
        <ResourceMoreActions
          target={{ kind: 'collection', id }}
          labels={{ moreActions: m.library_collection_actions(), report: m.report_action() }}
          canonicalHref={`/${getLocale()}/collections/${encodeURIComponent(id)}`}
          sourceIsCurrent={current}
          showCopyLink={false}
          triggerRef={triggerRef}
          extraEntries={[
            ...entries,
            {
              type: 'item',
              icon: <Share2Icon />,
              label: m.library_collection_share(),
              onSelect: () => {
                if (current()) void onShare();
              },
            },
          ]}
        />
      )}
    >
      {details}
    </ResourceDetails>
  );
}

/** Read presentation is separate from the occurrence editor and performs no enrichment reads. */
export function CollectionReadMembers<Member extends CollectionReadMember>({
  members,
  layout = 'list',
  order = 'original',
  pageReady = true,
  exactOccurrence = false,
  pageKey: suppliedPageKey,
  positionScope: suppliedPositionScope,
  presentationKind,
  typeRatios,
  listPresentations,
  comparisonDefinitions,
  currentHref,
  memberReturnHref,
  returnSource,
  admitInitialReturn,
  onReferenceNavigate,
  viewerProjection,
  collection,
  shareMembers,
  onCopy,
}: {
  members: readonly Member[];
  layout?: 'grid' | 'list';
  order?: CollectionPageOrder;
  pageReady?: boolean;
  exactOccurrence?: boolean;
  pageKey?: string;
  positionScope?: CollectionPositionScope | null;
  presentationKind?: string | null | undefined;
  typeRatios?: Readonly<Record<string, string>> | undefined;
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  currentHref?: string | undefined;
  memberReturnHref?: (member: Member) => string | undefined;
  returnSource?: object | undefined;
  admitInitialReturn?: boolean | undefined;
  onReferenceNavigate?: (() => void) | undefined;
  viewerProjection?: CollectionViewerProjection;
  collection?: { builtinKind?: string | null };
  shareMembers?: CollectionMemberShare | undefined;
  onCopy: (member: Member) => void | Promise<void>;
}) {
  const locale = getLocale();
  const region = useRef<HTMLElement>(null);
  const pageKey = suppliedPageKey ?? collectionReadingPageKey(currentHref, currentHref ?? '/', 0, members);
  const positionScope =
    suppliedPositionScope === undefined ? collectionPositionScopeFromAddress(currentHref) : suppliedPositionScope;
  const completedPositions = completedBookPositions(pageReady ? viewerProjection : undefined, members);
  const [finishedFilter, setFinishedFilter] = useState<{
    pageKey: string;
    source: object | undefined;
    rows: Extract<CollectionViewerProjection, { state: 'current' }>['rows'];
  }>();
  const hideFinished =
    pageReady &&
    viewerProjection?.state === 'current' &&
    finishedFilter !== undefined &&
    finishedFilter.pageKey === pageKey &&
    finishedFilter.source === returnSource &&
    finishedFilter.rows === viewerProjection.rows;
  useEffect(() => {
    if (!hideFinished) setFinishedFilter(undefined);
  }, [hideFinished]);
  const { admitReferenceReturn, missingOccurrence } = useCollectionComparisonReturn(
    members,
    currentHref,
    returnSource,
    admitInitialReturn,
    pageReady,
  );
  const detailId = useId();
  const finishedFilterId = useId();
  const [selection, setSelection] = useState<{
    key: string;
    pageKey: string;
    members: readonly Member[];
    source: object | undefined;
    locale: string;
    layout: 'list' | 'grid';
    opener: HTMLButtonElement;
  }>();
  const selectionCurrent =
    selection &&
    selection.pageKey === pageKey &&
    selection.members === members &&
    selection.source === returnSource &&
    selection.locale === locale &&
    selection.layout === layout &&
    pageReady;
  const selectedIndex = selectionCurrent
    ? members.findIndex(
        (member, index) => (member.id ? `occurrence:${member.id}` : `display-only:${index}`) === selection.key,
      )
    : -1;
  const selected = selectedIndex >= 0 ? members[selectedIndex] : undefined;
  useEffect(() => {
    if (!selectionCurrent) {
      // Replacement retires only focus still owned by the previous inspection.
      if (selection && selection.opener.ownerDocument.activeElement === selection.opener) selection.opener.blur();
      setSelection(undefined);
    }
  }, [selectionCurrent]);

  const visibleMemberCount = members.length - (hideFinished ? completedPositions.size : 0);
  const labels = members.map(({ subject }) =>
    subject?.label ? pageText(libraryTitleValue(subject.label), locale) : undefined,
  );
  const positions = collectionPagePositions(
    labels.map((label) => label?.text),
    order,
    locale,
  ).filter((index) => !hideFinished || !completedPositions.has(index));
  const titleAt = (index: number) =>
    labels[index]?.text || (members[index]!.subject ? m.subject_value_unlabelled() : m.library_subject_unavailable());
  const items = positions.map((index) => {
    const member = members[index]!;
    const subject = member.subject;
    const occurrenceHref = memberReturnHref?.(member) ?? currentHref;
    // Render-only keys never create native occurrence identity for a filtered projection.
    const key = member.id ? `occurrence:${member.id}` : `display-only:${index}`;
    const titleValue = labels[index];
    const title = titleAt(index);
    const occurrenceLabel = exactOccurrence ? title : m.library_member_occurrence({ title, position: index + 1 });
    const presentation = subject && listPresentations?.[subject.type];
    const sharedNote = exactOccurrence && subject && member.note?.trim() ? member.note : null;
    const inspection =
      selected && selectionCurrent && selection.key === key ? (
        <MemberReadingDetail
          key={`${pageKey}:${key}`}
          id={detailId}
          title={occurrenceLabel}
          closeLabel={m.collection_reading_close()}
          opener={selection.opener}
          onClose={() => setSelection(undefined)}
        >
          <CollectionMemberOccurrenceDetails
            member={selected}
            currentHref={occurrenceHref}
            listPresentations={listPresentations}
            comparisonDefinitions={comparisonDefinitions}
            share={shareMembers}
            onCopy={onCopy}
            showNote={!exactOccurrence}
            onReferenceNavigate={(anchor) => {
              admitReferenceReturn(anchor);
              onReferenceNavigate?.();
            }}
          />
        </MemberReadingDetail>
      ) : null;
    return (
      <MemberReadingItem
        key={key}
        layout={layout}
        {...(subject
          ? {
              href: collectionComparisonHref(subject.id, title, locale, occurrenceHref, member.id),
              cover: {
                subject: { id: subject.id, title, types: [subject.type] },
                cover: subject.cover,
                src: coverSrc,
                ratio: collectionMemberRatio(subject, typeRatios, listPresentations),
                ...(presentation ? { listPresentation: presentation } : {}),
              },
            }
          : {})}
        title={title}
        {...(titleValue?.lang ? { titleLang: titleValue.lang } : {})}
        {...(member.id ? { occurrenceId: member.id } : {})}
        occurrenceLabel={occurrenceLabel}
        position={exactOccurrence ? null : m.library_collection_position_on_page({ position: index + 1 })}
        metadata={
          <CollectionMemberSummary
            member={member}
            listPresentations={listPresentations}
            comparisonDefinitions={comparisonDefinitions}
            showNote={!exactOccurrence}
          />
        }
        evidence={
          viewerProjection?.state === 'current' ? (
            <CollectionMemberViewerDetails
              member={member}
              projection={viewerProjection}
              liked={collection?.builtinKind === 'liked'}
            />
          ) : null
        }
        detail={
          sharedNote ? (
            <>
              <CollectionMemberNote note={sharedNote} heading="h3" />
              {inspection}
            </>
          ) : (
            inspection
          )
        }
        detailId={detailId}
        expanded={Boolean(selected && selection?.key === key)}
        inspectLabel={m.collection_reading_inspect()}
        onClose={() => setSelection(undefined)}
        onInspect={(opener) => setSelection({ key, pageKey, members, source: returnSource, locale, layout, opener })}
      />
    );
  });

  const onReadNavigate = (event: MouseEvent<HTMLElement>) => {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (anchor && new URL(anchor.href).searchParams.has('via')) {
      // The compact item owns the exact occurrence anchor independently of its opened detail.
      admitReferenceReturn(anchor);
      onReferenceNavigate?.();
    }
  };

  if (!visibleMemberCount && !missingOccurrence && !completedPositions.size) return null;

  return (
    <section
      ref={region}
      aria-label={m.library_collection_members()}
      data-slot="collection-reading-region"
      className="min-w-0 space-y-2"
    >
      {completedPositions.size > 0 && viewerProjection?.state === 'current' ? (
        <div className="flex w-fit items-center gap-3 text-sm">
          <Checkbox
            id={finishedFilterId}
            aria-labelledby={`${finishedFilterId}-label`}
            checked={hideFinished}
            onCheckedChange={(checked) => {
              setFinishedFilter(checked ? { pageKey, source: returnSource, rows: viewerProjection.rows } : undefined);
              if (checked && completedPositions.has(selectedIndex)) setSelection(undefined);
            }}
          />
          <label
            id={`${finishedFilterId}-label`}
            htmlFor={finishedFilterId}
            className="flex min-h-10 cursor-pointer items-center"
          >
            {m.library_collection_hide_finished_books()}
          </label>
        </div>
      ) : null}
      {hideFinished && !visibleMemberCount ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.library_collection_all_finished_hidden()}
        </p>
      ) : null}
      {missingOccurrence ? (
        <p role="status" data-collection-return="missing-occurrence" className="text-sm text-muted-foreground">
          {m.library_collection_return_missing_occurrence()}
        </p>
      ) : null}
      {visibleMemberCount && !exactOccurrence && positionScope ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p data-slot="collection-reading-position-scope" className="text-xs leading-relaxed text-muted-foreground">
            {collectionPositionScopeMessage(positionScope)}
          </p>
          {visibleMemberCount > 1 && (
            <CollectionMemberFinder
              key={JSON.stringify([pageKey, layout, order, hideFinished, locale])}
              items={positions.map((index) => ({ position: index + 1, title: titleAt(index) }))}
              target={(index) =>
                region.current?.querySelectorAll<HTMLElement>('[data-collection-occurrence-availability]')[index]
              }
            />
          )}
        </div>
      ) : null}
      {visibleMemberCount === 0 ? null : layout === 'grid' ? (
        <div
          role="list"
          className="min-w-0"
          data-collection-members
          data-collection-layout={layout}
          onClickCapture={onReadNavigate}
        >
          <CoverGrid
            ratio={collectionMemberRatio(
              presentationKind ? { type: presentationKind } : null,
              typeRatios,
              listPresentations,
            )}
          >
            {items}
          </CoverGrid>
        </div>
      ) : (
        <ul
          className="min-w-0 divide-y divide-border [&_[data-slot=list-row]]:max-w-none [&_[data-slot=member-list-row-cover]]:max-w-[28vw] sm:[&_[data-slot=member-list-row-cover]]:max-w-none"
          data-collection-members
          data-collection-layout={layout}
          onClickCapture={onReadNavigate}
        >
          {items}
        </ul>
      )}
      {!selected && <div id={detailId} hidden />}
    </section>
  );
}
