import { BulkUpdatesVisible } from '../../bulk-updates';
import { albumTracksChoice, matchesReadingType } from './collection-reading-view';
import type { CollectionCapability } from '@rezics/definitions';
import { printedChapterPosition } from '../../../books/reader/chapter-number';
import { ReadingStep } from '../plan/reading';
import { readingTarget } from '../reading-schedule';
import { NextReading, ReadingAssignment } from './reading-schedule';
import { MusicPlayback, PlayRecording, recordingTrack } from '../../../features/catalogue/music-playback';
import { VideoListPoster } from '../../../video/summary';
import { ResourceDetails } from '../../../resource-details';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { CoverGrid } from '@rezics/ui/cover-card';
import { MemberReadingDetail, MemberReadingItem } from '@rezics/ui/list-presentation';
import { collectionPagePositions, type CollectionPageOrder } from './collection-page-order';
import { CollectionMemberFinder } from './collection-member-finder';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ArrowRight, Check, X } from 'lucide-react';
import { ResourceMoreActions } from '../../../report/content-actions';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { memberHref, memberLabel, memberType } from '../collection-resource';
import { ResourceVisual } from '../collection-resource-visual';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { collectionSharedMemberAddress } from '../../../subject/collection-return';
import { collectionComparisonHref, type CollectionComparisonDefinitions } from '../collection-comparison/model';
import { useCollectionComparisonReturn } from '../collection-comparison/return';
import {
  CollectionMemberNote,
  CollectionMemberOccurrenceDetails,
  CollectionMemberSummary,
  collectionPositionScopeMessage,
  type CollectionMemberShare,
  type CollectionReadMember,
} from './collection-member-details';
import { CollectionMemberViewerDetails } from './collection-member-row';
import { collectionMemberRatio, type CollectionListPresentations } from '../collection-presentation';
import {
  collectionPositionScopeFromAddress,
  collectionReadingPageKey,
  type CollectionPositionScope,
} from './collection-public-reading/position';
import { completedBookPositions, type CollectionViewerProjection } from './collection-viewer/model';

/** Native disclosures keep command owners mounted, including drafts and uncertain original intents. */
export function CollectionReadingTools({ actions }: { actions: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!actions) return null;
  return (
    <div className="min-w-0 space-y-2 border-t border-border pt-3" data-collection-reading-tools>
      <NativeDisclosure
        label={m.collection_reading_bulk_actions()}
        data-collection-reading-disclosure="actions"
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <BulkUpdatesVisible value={open}>
          <div className="min-w-0 space-y-4">{actions}</div>
        </BulkUpdatesVisible>
      </NativeDisclosure>
    </div>
  );
}

/** Share only the canonical collection address, independent of the private result window. */
export function CollectionReadActions({
  id,
  current,
  shareTitle,
  details,
}: {
  details: ReactNode;
  id: string;
  current: () => boolean;
  shareTitle?: string | undefined;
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
          shareTitle={shareTitle}
          triggerRef={triggerRef}
          extraEntries={entries}
        />
      )}
    >
      {details}
    </ResourceDetails>
  );
}

/** Only a canonical public occurrence address can open the surrounding reading order. */
export function CollectionContextLink({ entryHref }: { entryHref: string }) {
  const address = entryHref.split('#')[0]!;
  return (
    <a
      href={address + (address.includes('?') ? '&' : '?') + 'view=context'}
      className={buttonVariants({
        variant: 'link',
        className: 'ui-control max-w-full py-1.5 text-start whitespace-normal wrap-anywhere has-[>svg]:px-0',
      })}
    >
      {m.collection_reading_find_in_collection()}
      <ArrowRight aria-hidden className="rtl:rotate-180" />
    </a>
  );
}

/** Read presentation is separate from the occurrence editor and performs no enrichment reads. */
export function CollectionReadMembers<Member extends CollectionReadMember>({
  members,
  capabilities = [],
  layout = 'list',
  order = 'original',
  pageReady = true,
  exactOccurrence = false,
  clubEntry = false,
  find,
  presentationLabel,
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
  typeSelection,
  viewerProjection,
  collection,
  shareMembers,
  editItem,
  savedItem,
  onCopy,
}: {
  members: readonly Member[];
  capabilities?: readonly CollectionCapability[] | undefined;
  layout?: 'grid' | 'list';
  order?: CollectionPageOrder;
  pageReady?: boolean;
  exactOccurrence?: boolean;
  clubEntry?: boolean;
  presentationLabel?: string | undefined;
  find?:
    | {
        kind: 'subject' | 'member';
        id: string;
        next: string | null;
        navigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
      }
    | undefined;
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
  onReferenceNavigate?: ((anchor: HTMLAnchorElement) => void) | undefined;
  typeSelection?: { type: string; change: (type: string) => void };
  viewerProjection?: CollectionViewerProjection;
  collection?: { builtinKind?: string | null };
  shareMembers?: CollectionMemberShare | undefined;
  editItem?: ((id: string) => void) | undefined;
  savedItem?: { id: string; viewPublic?: (() => void) | undefined } | undefined;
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
    !!shareMembers && !exactOccurrence,
  );
  const missingEntryHref =
    missingOccurrence && pageReady && shareMembers && !exactOccurrence
      ? collectionSharedMemberAddress(shareMembers.pageHref, missingOccurrence)
      : undefined;
  const detailId = useId();
  const finishedFilterId = useId();
  const [selection, setSelection] = useState<{
    key: string;
    pageKey: string;
    members: readonly Member[];
    source: object | undefined;
    locale: string;
    layout: 'list' | 'grid';
    hideFinished: boolean;
    opener: HTMLButtonElement;
  }>();
  const selectionCurrent =
    selection &&
    selection.pageKey === pageKey &&
    selection.members === members &&
    selection.source === returnSource &&
    selection.locale === locale &&
    selection.layout === layout &&
    selection.hideFinished === hideFinished &&
    pageReady;
  const selectedIndex = selectionCurrent
    ? members.findIndex(
        (member, index) => (member.id ? `occurrence:${member.id}` : `display-only:${index}`) === selection.key,
      )
    : -1;
  const [reveal, setReveal] = useState<{ members: readonly Member[]; pageKey: string }>();
  const titles = reveal?.members === members && reveal.pageKey === pageKey;
  // Use the same presentation for covers, search, opened details, slugs and reference copying.
  // Keep the original window as the owner of navigation, editing and permission checks.
  const presented = members.map((member) => {
    if (titles || !member.subject || !member.destination) return member;
    const position = member.destination.state === 'available' ? member.destination.position : null;
    const label =
      printedChapterPosition(position ?? undefined) !== undefined
        ? m.atlas_reader_chapter({ chapter: position! })
        : m.book_reader_chapter();
    const visible = { ...member, subject: { ...member.subject, label, cover: null } };
    delete visible.facts;
    delete visible.subject.description;
    return visible;
  });
  const selected = selectedIndex >= 0 ? presented[selectedIndex] : undefined;
  useLayoutEffect(() => {
    if (!selectionCurrent || !selection) return;
    // Keep the opener and the start of the inspection together above the phone navigation.
    if (selection.opener.getBoundingClientRect().bottom > window.innerHeight * 0.6)
      selection.opener.scrollIntoView?.({ block: 'center' });
  }, [selection, selectionCurrent]);
  useEffect(() => {
    if (!selectionCurrent) {
      // Replacement retires only focus still owned by the previous inspection.
      if (selection && selection.opener.ownerDocument.activeElement === selection.opener) selection.opener.blur();
      setSelection(undefined);
    }
  }, [selectionCurrent]);

  const types = new Map<string, string>();
  if (!exactOccurrence)
    for (const member of members) {
      const type = memberType(member);
      if (type) types.set(type.id, type.label);
    }
  // Combine distinct music Types only when this narrows the page and adds a choice.
  if (
    capabilities.includes('album') &&
    types.size > 2 &&
    types.has('schema:MusicRecording') &&
    types.has('schema:MusicComposition')
  )
    types.set(albumTracksChoice, m.music_release_occurrences());
  const [typeChoice, setTypeChoice] = useState<{
    pageKey: string;
    members: readonly Member[];
    source: object | undefined;
    type: string;
  }>();
  const localType =
    pageReady && typeChoice?.pageKey === pageKey && typeChoice.members === members && typeChoice.source === returnSource
      ? typeChoice.type
      : '';
  useEffect(() => {
    if (!localType) setTypeChoice(undefined);
  }, [localType]);
  const selectedType = typeSelection?.type ?? localType;
  const pageType = types.size > 1 && types.has(selectedType) ? selectedType : '';
  function chooseType(value: string) {
    const type = types.has(value) ? value : '';
    if (typeSelection) typeSelection.change(type);
    else setTypeChoice(type ? { pageKey, members, source: returnSource, type } : undefined);
    setSelection(undefined);
  }
  const homogeneous =
    presentationKind &&
    presentationLabel &&
    members.every(({ subject, resource }) => !resource && (!subject || subject.type === presentationKind));
  const labels = presented.map((member) => memberLabel(member, locale));
  const available = collectionPagePositions(
    labels.map((label) => label?.text),
    order,
    locale,
  ).filter((index) => !hideFinished || !completedPositions.has(index));
  const pageTypes = [
    { value: 'all', label: m.library_subject_chooser_all_types(), count: available.length },
    ...Array.from(types, ([value, label]) => ({
      value,
      label,
      count: available.filter((index) => matchesReadingType(members[index]!, value)).length,
    })),
  ];
  const positions = pageType ? available.filter((index) => matchesReadingType(members[index]!, pageType)) : available;
  const visibleMemberCount = positions.length;
  const showPositionScope = positionScope !== 'first' || order !== 'original' || hideFinished || !!pageType;
  const matches = find
    ? positions.filter((index) => {
        const member = members[index]!;
        return (
          (member.subject || member.resource) &&
          (find.kind === 'member'
            ? member.id === find.id
            : member.subject?.id === find.id || (!member.id && member.subjectId === find.id))
        );
      })
    : [];
  // Dynamic rows have a subject address but no durable occurrence ID. Locate them in the rendered order.
  const findRow = (position: number) =>
    region.current?.querySelectorAll<HTMLElement>('[data-collection-occurrence-availability]')[position];
  const unique = matches.length === 1 ? matches[0] : undefined;
  const foundPosition =
    unique !== undefined && (find?.kind === 'member' || !members[unique]?.id) ? positions.indexOf(unique) : -1;
  useEffect(() => {
    if (foundPosition < 0 || !pageReady) return;
    const document = region.current?.ownerDocument;
    const row = findRow(foundPosition);
    if (!document || !row || document.activeElement !== document.body) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'center' });
  }, [find?.id, foundPosition, pageReady, pageKey]);

  const titleAt = (index: number) =>
    labels[index]?.text || (members[index]!.subject ? m.subject_value_unlabelled() : m.library_subject_unavailable());
  const tracks = pageReady
    ? positions.flatMap((index) => {
        const { subject, id } = members[index]!;
        return recordingTrack(subject, id, labels[index]?.text);
      })
    : [];
  const starts =
    pageReady && !exactOccurrence && (capabilities.includes('series') || capabilities.includes('reading'))
      ? positions.filter((index) => members[index]?.id && (members[index]?.subject || members[index]?.resource))
      : [];
  const firstEntry = capabilities.includes('series') ? starts[0] : undefined;
  const nextReading = capabilities.includes('reading')
    ? starts.find((index) => !completedPositions.has(index) && !members[index]!.readingChoice)
    : undefined;
  function startAt(index: number, label: string) {
    // A shared occurrence opens the public sequence. A filtered or private window keeps its own order.
    const href =
      shareMembers && !pageType && !hideFinished && order === 'original'
        ? collectionSharedMemberAddress(shareMembers.pageHref, members[index]!.id!)
        : undefined;
    const content = (
      <>
        {label}
        <span className="sr-only"> · {titleAt(index)}</span>
        <ArrowRight aria-hidden />
      </>
    );
    return href ? (
      <a className={buttonVariants({ variant: 'outline' })} href={href}>
        {content}
      </a>
    ) : (
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          const row = findRow(positions.indexOf(index));
          row?.focus({ preventScroll: true });
          row?.scrollIntoView({ block: 'center' });
        }}
      >
        {content}
      </Button>
    );
  }
  const targets = positions.map((index) => {
    const member = members[index]!;
    return member.id && (member.subject || member.resource) ? readingTarget(member.note) : undefined;
  });
  const items = positions.map((index, position) => {
    const target = targets[position];
    const member = presented[index]!;
    const subject = member.subject;
    const occurrenceHref = memberReturnHref?.(member) ?? currentHref;
    // Render-only keys never create native occurrence identity for a filtered projection.
    const key = member.id ? `occurrence:${member.id}` : `display-only:${index}`;
    const titleValue = labels[index];
    const title = titleAt(index);
    const occurrenceLabel = exactOccurrence ? title : m.library_member_occurrence({ title, position: index + 1 });
    const presentation = subject && listPresentations?.[subject.type];
    const sharedNote = exactOccurrence && (subject || member.resource) && member.note?.trim() ? member.note : null;
    const entry =
      shareMembers && member.id ? collectionSharedMemberAddress(shareMembers.pageHref, member.id) : undefined;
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
          {editItem && selected.id && (selected.subject || selected.resource) ? (
            <Button type="button" variant="outline" className="ui-control" onClick={() => editItem(selected.id!)}>
              {m.collection_reading_edit_item()}
            </Button>
          ) : null}
          <CollectionMemberOccurrenceDetails
            member={selected}
            currentHref={occurrenceHref}
            listPresentations={listPresentations}
            comparisonDefinitions={comparisonDefinitions}
            share={shareMembers}
            onCopy={onCopy}
            showNote={!exactOccurrence && !target}
            onReferenceNavigate={(anchor) => {
              admitReferenceReturn(anchor);
              onReferenceNavigate?.(anchor);
            }}
          />
        </MemberReadingDetail>
      ) : null;
    return (
      <MemberReadingItem
        key={key}
        layout={layout}
        standalone={visibleMemberCount === 1}
        {...(subject
          ? {
              href: collectionComparisonHref(subject.id, title, locale, occurrenceHref, member.id),
              cover: {
                subject: { id: subject.id, title, types: [subject.type] },
                cover: subject.cover,
                emptyVisual:
                  subject.type === 'rezics:VideoWork' && !subject.cover ? (
                    <VideoListPoster subjectId={subject.id} />
                  ) : undefined,
                src: coverSrc,
                ratio: collectionMemberRatio(subject, typeRatios, listPresentations),
                ...(presentation ? { listPresentation: presentation } : {}),
              },
            }
          : member.resource
            ? {
                href: memberHref(member, locale)!,
                visual: <ResourceVisual resource={member.resource} />,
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
            showType={!homogeneous}
            showPostTime={!member.note?.trim()}
            listPresentations={listPresentations}
            comparisonDefinitions={comparisonDefinitions}
            showNote={!exactOccurrence && !target}
          />
        }
        evidence={
          <>
            <ReadingStep member={member} />
            {target && !exactOccurrence && <ReadingAssignment key={pageKey} target={target} entry={entry} />}
            {member.id && <PlayRecording occurrence={member.id} />}
            {savedItem && savedItem.id === member.id ? (
              <div className="flex flex-wrap items-center gap-x-3 text-sm font-medium">
                <span role="status" className="inline-flex items-center gap-1">
                  <Check className="size-4" aria-hidden="true" />
                  {m.collection_reading_saved()}
                </span>
                {savedItem.viewPublic && (
                  <Button
                    type="button"
                    variant="link"
                    className="ui-control px-0 underline"
                    onClick={savedItem.viewPublic}
                  >
                    {m.collection_reading_public_order()}
                  </Button>
                )}
              </div>
            ) : null}
            {viewerProjection?.state === 'current' ? (
              <CollectionMemberViewerDetails
                member={member}
                projection={viewerProjection}
                liked={collection?.builtinKind === 'liked'}
              />
            ) : null}
          </>
        }
        note={
          sharedNote &&
          (target ? (
            <ReadingAssignment key={pageKey} target={target} entry={clubEntry ? null : entry} />
          ) : (
            <CollectionMemberNote note={sharedNote} heading="h3" />
          ))
        }
        detail={inspection}
        detailId={detailId}
        expanded={Boolean(selected && selection?.key === key)}
        inspectLabel={m.collection_reading_inspect()}
        onClose={() => setSelection(undefined)}
        onInspect={(opener) =>
          setSelection({ key, pageKey, members, source: returnSource, locale, layout, hideFinished, opener })
        }
      />
    );
  });

  const onReadNavigate = (event: MouseEvent<HTMLElement>) => {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (
      anchor &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey &&
      event.button === 0 &&
      (new URL(anchor.href).searchParams.has('via') || anchor.closest('[data-collection-member-id]'))
    ) {
      // The compact item owns the exact occurrence anchor independently of its opened detail.
      admitReferenceReturn(anchor);
      onReferenceNavigate?.(anchor);
    }
  };

  if (!visibleMemberCount && !missingOccurrence && !completedPositions.size && !find) return null;

  return (
    <section
      ref={region}
      aria-label={m.library_collection_members()}
      data-slot="collection-reading-region"
      className="min-w-0 space-y-2 [&_[data-collection-occurrence-availability]:not(:only-child):focus]:bg-accent/60"
    >
      {members.some((member) => member.destination) && (
        <label className="ui-touch-target flex w-fit items-center gap-2 text-sm">
          <Checkbox
            checked={titles}
            onCheckedChange={(value) => setReveal(value === true ? { members, pageKey } : undefined)}
          />
          {m.manga_after_titles()}
        </label>
      )}
      {find && (
        <div data-collection-find className="flex min-w-0 items-center gap-2 border-b pb-2 text-sm">
          <div className="min-w-0 flex-1">
            <p role="status" className="font-medium wrap-anywhere">
              {matches.length
                ? m.library_subject_chooser_matches({ title: titleAt(matches[0]!) })
                : m.library_subject_chooser_not_here()}
            </p>
            <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
              {matches.map((index) => (
                <Button
                  key={members[index]!.id ?? index}
                  variant="link"
                  type="button"
                  size="sm"
                  className="ui-control px-1 underline"
                  onClick={() => {
                    const row = findRow(positions.indexOf(index));
                    if (!row) return;
                    row.focus({ preventScroll: true });
                    row.scrollIntoView({ block: 'center' });
                  }}
                >
                  {m.library_collection_position_on_page({ position: index + 1 })}
                </Button>
              ))}
              {find.next && (!matches.length || find.kind === 'subject') && (
                <a
                  className={buttonVariants({ variant: 'link', className: 'ui-control px-1' })}
                  href={find.next}
                  onClick={find.navigate}
                >
                  {m.library_subject_chooser_next()} <ArrowRight aria-hidden />
                </a>
              )}
            </div>
          </div>
          <a
            href={currentHref?.split('#')[0]}
            onClick={find.navigate}
            aria-label={m.header_search_clear()}
            className={buttonVariants({ variant: 'ghost', className: 'size-11' })}
          >
            <X aria-hidden />
          </a>
        </div>
      )}
      {completedPositions.size > 0 && viewerProjection?.state === 'current' ? (
        <div className="flex w-fit items-center gap-3 text-sm">
          <Checkbox
            id={finishedFilterId}
            aria-labelledby={`${finishedFilterId}-label`}
            checked={hideFinished}
            onCheckedChange={(checked) => {
              setFinishedFilter(checked ? { pageKey, source: returnSource, rows: viewerProjection.rows } : undefined);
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
        <div className="flex min-w-0 flex-wrap items-center gap-x-4">
          <p role="status" data-collection-return="missing-occurrence" className="text-sm text-muted-foreground">
            {m.library_collection_return_missing_occurrence()}
          </p>
          {missingEntryHref && <CollectionContextLink entryHref={missingEntryHref} />}
        </div>
      ) : null}
      {(visibleMemberCount > 0 || !!pageType) && !exactOccurrence && positionScope ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 has-[>.sr-only:only-child]:contents">
          <p
            data-slot="collection-reading-position-scope"
            className={showPositionScope ? 'text-xs leading-relaxed text-muted-foreground sm:order-last' : 'sr-only'}
          >
            {collectionPositionScopeMessage(positionScope)}
          </p>
          {!showPositionScope && types.size > 1 && (
            <span aria-hidden className="order-last hidden text-xs text-muted-foreground sm:inline">
              {m.library_subject_chooser_types()}
            </span>
          )}
          {types.size > 1 && types.size <= 4 && (
            <div
              role="group"
              aria-label={m.library_subject_chooser_types()}
              className="flex max-w-full flex-wrap items-center gap-1"
            >
              {pageTypes.map(({ value, label, count }) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={(pageType || 'all') === value ? 'default' : 'ghost'}
                  className="ui-control-sm max-w-full gap-1 whitespace-normal wrap-anywhere px-2"
                  data-page-type={value}
                  aria-pressed={(pageType || 'all') === value}
                  onClick={() => chooseType(value)}
                >
                  {value === 'all' ? m.library_state_all() : label}{' '}
                  <span className="tabular-nums opacity-75">{count}</span>
                </Button>
              ))}
            </div>
          )}
          {types.size > 4 && (
            <Select
              value={pageType || 'all'}
              items={pageTypes}
              onValueChange={(value) => {
                if (!value) return;
                chooseType(value);
              }}
            >
              <SelectTrigger
                aria-label={m.library_subject_chooser_types()}
                className="min-w-0 max-w-full whitespace-normal"
              >
                <SelectValue className="min-w-0 wrap-anywhere" />
              </SelectTrigger>
              <SelectContent align="end" alignItemWithTrigger={false}>
                <SelectGroup>
                  {pageTypes.map(({ value, label, count }) => (
                    <SelectItem key={value} value={value}>
                      {label} · {count}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
          {visibleMemberCount > 1 && (
            <CollectionMemberFinder
              reading
              key={JSON.stringify([pageKey, layout, order, hideFinished, pageType, locale])}
              listPresentations={listPresentations}
              comparisonDefinitions={comparisonDefinitions}
              items={positions.map((index) => {
                const member = presented[index]!;
                return {
                  position: index + 1,
                  title: titleAt(index),
                  member,
                };
              })}
              target={findRow}
            />
          )}
        </div>
      ) : null}
      {pageReady && targets.length > 1 && targets.some(Boolean) && (
        <NextReading
          targets={targets}
          jump={(position) => {
            const row = findRow(position);
            row?.focus({ preventScroll: true });
            row?.scrollIntoView({ block: 'center' });
          }}
        />
      )}
      {(firstEntry !== undefined || nextReading !== undefined) && (
        <div className="flex flex-wrap gap-2">
          {firstEntry !== undefined && startAt(firstEntry, m.collection_capability_start())}
          {nextReading !== undefined && nextReading !== firstEntry && startAt(nextReading, m.library_books_next())}
        </div>
      )}
      <MusicPlayback
        source={returnSource ?? members}
        locale={locale}
        tracks={tracks}
        playlist={capabilities.includes('playlist')}
      >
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
      </MusicPlayback>
    </section>
  );
}
