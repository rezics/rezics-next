import { readingTarget } from '../reading-schedule';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { ReadingScheduleEditor } from './reading-schedule-editor';
import { memberHref, memberLabel, memberTitle } from '../collection-resource';
import { ResourceVisual } from '../collection-resource-visual';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import type { CollectionComparisonDefinitions } from '../collection-comparison/model';
import { collectionPageMoveAnchor } from '../reader/collection-page-order';
import { collectionTextIssue } from './collection-text-input';
import { CollectionTextInputHelp, collectionTextInputAttributes } from './collection-text-input-field';
import { ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { ListRow, ListRowControl } from '@rezics/ui/list-row';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon, GripVerticalIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { pageText } from '../../../features/pages/shared';
import { libraryTitleValue } from '../../title';
import { CollectionMemberDetails, CollectionMemberNoteSaved } from '../reader/collection-member-row';
import { CollectionMemberNote, CollectionMemberSummary } from '../reader/collection-member-details';
import { CollectionNoteReader } from '../reader/collection-note-reader';
import { SubjectCover } from '../../subject-row';
import { collectionMemberRatio } from '../collection-presentation';
import type { CollectionListPresentations } from '../collection-presentation';
import type { CollectionMember } from '../../reads';
import type { LibrarySubject } from '../../subject-summary';
export { applyCollectionMemberEditPlan, buildCollectionMemberEditPlan } from './collection-member-edit-plan';
export type { CollectionMemberEditOperation } from './collection-member-edit-plan';

export const fieldClass = 'w-full min-w-0';

/** Secondary draft controls; the page keeps membership and command authority. */
export function CollectionMetadataEditor({
  title,
  description,
  disabled,
  textSubmitted = false,
  curated = false,
  initiallyOpen = false,
  onTitleChange,
  onDescriptionChange,
  onSubmit,
  children,
}: {
  title: string;
  description: string;
  disabled: boolean;
  textSubmitted?: boolean;
  curated?: boolean;
  initiallyOpen?: boolean;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  const [detailsOpen, setDetailsOpen] = useState(initiallyOpen);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const detailsSummaryRef = useRef<HTMLElement>(null);
  const previousDetailsOpen = useRef(initiallyOpen);
  const field = curated ? 'summary' : 'description';
  const invalidText =
    textSubmitted && (!!collectionTextIssue('title', title) || !!collectionTextIssue(field, description));
  useEffect(() => {
    if (invalidText) setDetailsOpen(true);
  }, [invalidText]);
  useEffect(() => {
    if (
      previousDetailsOpen.current &&
      !detailsOpen &&
      detailsSummaryRef.current?.isConnected &&
      !detailsRef.current?.contains(document.activeElement)
    )
      detailsSummaryRef.current.focus();
    previousDetailsOpen.current = detailsOpen;
  }, [detailsOpen]);
  return (
    <form method="post" noValidate id="collection-edit-form" className="min-w-0" onSubmit={onSubmit}>
      <details
        ref={detailsRef}
        data-collection-details
        open={detailsOpen || invalidText}
        onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
      >
        <LibraryDisclosureSummary
          id="collection-edit-details-trigger"
          ref={detailsSummaryRef}
          aria-controls="collection-edit-fields"
          className="scroll-mt-24 rounded-lg font-semibold"
        >
          {m.library_collection_details()}
        </LibraryDisclosureSummary>
        <div id="collection-edit-fields" className="min-w-0 space-y-5 py-4">
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="collection-edit-title">{m.library_collection_title()}</FieldLabel>
            <Input
              id="collection-edit-title"
              disabled={disabled}
              onChange={(event) => onTitleChange(event.target.value)}
              required
              {...collectionTextInputAttributes({
                id: 'collection-edit-title',
                field: 'title',
                value: title,
                submitted: textSubmitted,
              })}
              value={title}
            />
            <CollectionTextInputHelp id="collection-edit-title" field="title" value={title} submitted={textSubmitted} />
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor="collection-edit-description">
              {curated ? m.subject_short_description() : m.library_collection_description()}
            </FieldLabel>
            <Textarea
              id="collection-edit-description"
              disabled={disabled}
              {...collectionTextInputAttributes({
                id: 'collection-edit-description',
                field,
                value: description,
                submitted: textSubmitted,
              })}
              className={curated ? 'min-h-20' : 'min-h-28'}
              onChange={(event) => onDescriptionChange(event.target.value)}
              rows={curated ? 2 : 4}
              value={description}
            />
            <CollectionTextInputHelp
              id="collection-edit-description"
              field={field}
              value={description}
              submitted={textSubmitted}
            />
          </Field>
          {children}
        </div>
      </details>
    </form>
  );
}

const dragType = 'application/x-rezics-collection-member';
/** Shared read-only ListRows for dynamic results, which have no curated member ids or notes. */
export function CollectionSubjectList({
  subjects,
  onCopy,
  typeRatios,
  listPresentations,
  comparisonDefinitions,
}: {
  typeRatios?: Readonly<Record<string, string>> | undefined;
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  subjects: readonly (LibrarySubject | null)[];
  onCopy?: (subject: LibrarySubject) => void | Promise<void>;
}) {
  return (
    <ul className="min-w-0 divide-y divide-border" data-collection-members>
      {subjects.map((subject, index) => {
        const localizedTitle = subject ? pageText(libraryTitleValue(subject.label), getLocale()) : null;
        const title = localizedTitle?.text ?? m.library_subject_unavailable();
        const href = subject ? subjectHref({ id: subject.id, label: title }, getLocale()) : null;
        const actionsLabel = `${m.library_collection_actions()}: ${m.library_member_occurrence({ title, position: index + 1 })}`;
        return (
          <ListRow key={subject?.id ?? `unavailable-${index}`} className="flex min-w-0 items-start gap-4 py-2">
            <div
              data-content-item-slot="visual"
              className="w-[72px] shrink-0 sm:w-24 [&_button]:relative [&_button]:z-10"
            >
              <SubjectCover
                subject={subject}
                ratio={collectionMemberRatio(subject, typeRatios, listPresentations)}
                size="fill"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <ContentItemHeading
                level={3}
                lang={localizedTitle?.lang}
                className="line-clamp-2 font-medium leading-snug"
              >
                {href ? (
                  <ContentItemTitleLink
                    href={href.href}
                    lang={localizedTitle?.lang}
                    data-slot="list-row-link"
                    className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {title}
                  </ContentItemTitleLink>
                ) : (
                  title
                )}
              </ContentItemHeading>
              <ListRowControl data-content-item-slot="metadata">
                <CollectionMemberDetails
                  member={{ subject }}
                  listPresentations={listPresentations}
                  comparisonDefinitions={comparisonDefinitions}
                />
              </ListRowControl>
            </div>
            {subject && onCopy ? (
              <ListRowControl data-content-item-slot="actions">
                <Menu
                  title={actionsLabel}
                  trigger={
                    <Button
                      className="ui-touch-target"
                      type="button"
                      aria-label={actionsLabel}
                      title={actionsLabel}
                      size="icon"
                      variant="ghost"
                    >
                      <EllipsisIcon aria-hidden="true" />
                    </Button>
                  }
                  entries={[{ type: 'item', label: m.library_collection_copy(), onSelect: () => onCopy(subject) }]}
                />
              </ListRowControl>
            ) : null}
          </ListRow>
        );
      })}
    </ul>
  );
}

/** Preview the same move-after anchor that the draft and its save review will use. */
function PagePositionEditor({
  members,
  index,
  firstPage,
  busy,
  onMove,
  onClose,
}: {
  members: readonly CollectionMember[];
  index: number;
  firstPage: boolean;
  busy: boolean;
  onMove: (after: string | null) => void;
  onClose: () => void;
}) {
  const member = members[index]!;
  const input = useRef<HTMLInputElement>(null);
  const [position, setPosition] = useState(index + 1);
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const after = collectionPageMoveAnchor(members, member.id, position, firstPage);
  const anchor = after ? members.find((row) => row.id === after) : undefined;
  const preview =
    after === null
      ? m.collection_review_start()
      : anchor
        ? m.collection_review_after_anchor({
            anchor: m.library_member_occurrence({
              title: memberTitle(anchor),
              position: position - 1,
            }),
          })
        : null;
  return (
    <form
      method="post"
      className="min-w-0 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || after === undefined) return;
        onMove(after);
        onClose();
      }}
    >
      <Field className="min-w-0 gap-1">
        <FieldLabel htmlFor={`position-${member.id}`}>
          {m.rw_collections_position()} ({firstPage ? 1 : 2}–{members.length})
        </FieldLabel>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Input
            className="w-20 tabular-nums"
            id={`position-${member.id}`}
            ref={input}
            type="number"
            inputMode="numeric"
            min={firstPage ? 1 : 2}
            max={members.length}
            required
            defaultValue={index + 1}
            onChange={(event) => setPosition(event.currentTarget.valueAsNumber)}
            disabled={busy}
          />
          <Button
            size="sm"
            type="submit"
            variant="outline"
            className="ui-control-sm"
            disabled={busy || after === undefined}
          >
            {m.rw_collections_move()}
          </Button>
          <Button size="sm" type="button" variant="ghost" className="ui-control-sm" onClick={onClose}>
            {m.library_collection_cancel()}
          </Button>
        </div>
      </Field>
      <p role="status" className="text-sm wrap-anywhere">
        {preview && (
          <>
            <span className="text-muted-foreground">{m.collection_choice_local_draft()} · </span>
            {preview}
          </>
        )}
      </p>
    </form>
  );
}

export function CollectionMemberList({
  members,
  draftPreview = false,
  editing,
  firstPage,
  busy = false,
  canMove = true,
  canRemove = true,
  selectable = true,
  canEditNote = true,
  textSubmitted = false,
  selectedIds = new Set(),
  savedNoteIds = new Set(),
  onSelectionChange,
  onMove,
  onBoundaryMove,
  boundaryBlocked = false,
  onNoteChange,
  onRemove,
  onCopy,
  renderApplications,
  openApplications,
  typeRatios,
  listPresentations,
  comparisonDefinitions,
}: {
  typeRatios?: Readonly<Record<string, string>> | undefined;
  listPresentations?: CollectionListPresentations | undefined;
  comparisonDefinitions?: CollectionComparisonDefinitions | undefined;
  members: readonly CollectionMember[];
  editing: boolean;
  draftPreview?: boolean;
  firstPage: boolean;
  busy?: boolean;
  canMove?: boolean;
  canRemove?: boolean;
  selectable?: boolean;
  canEditNote?: boolean;
  textSubmitted?: boolean;
  selectedIds?: ReadonlySet<string>;
  savedNoteIds?: ReadonlySet<string>;
  onSelectionChange?: (memberId: string, selected: boolean) => void;
  onMove?: (memberId: string, after: string | null) => void;
  onBoundaryMove?: ((memberId: string, placement: 'start' | 'end') => void) | undefined;
  boundaryBlocked?: boolean;
  onNoteChange?: (memberId: string, note: string) => void;
  onRemove?: (memberId: string) => void;
  onCopy?: (memberId: string) => void | Promise<void>;
  openApplications?: ((memberId: string) => void) | undefined;
  renderApplications?:
    | ((memberId: string, context: string, menu: () => HTMLButtonElement | false) => ReactNode)
    | undefined;
  children?: ReactNode;
}) {
  const [placement, setPlacement] = useState<{ id: string; opener: HTMLButtonElement }>();
  const restore = useRef<HTMLButtonElement | null>(null);
  const actionTriggers = useRef(new Map<string, HTMLButtonElement>());
  useLayoutEffect(() => {
    if (!placement && restore.current) {
      const target = restore.current;
      restore.current = null;
      if (target.isConnected) {
        const row = target.closest('[data-member]');
        const control = target.disabled ? row?.querySelector<HTMLButtonElement>('[data-member-position]') : target;
        control?.focus({ preventScroll: true });
        row?.scrollIntoView?.({ block: 'center' });
      }
    }
  }, [placement, members]);
  function closePlacement() {
    restore.current = placement?.opener ?? null;
    setPlacement(undefined);
  }
  return (
    <ul className="@container/rows min-w-0 divide-y divide-border" data-collection-members aria-busy={busy}>
      {members.map((member, index) => {
        const localizedTitle = memberLabel(member);
        const title = memberTitle(member);
        const href = memberHref(member, getLocale());
        const actionContext = m.library_member_occurrence({ title, position: index + 1 });
        const editNote = editing && canEditNote && href && !readingTarget(member.note);
        const previewNote = draftPreview && href && member.note?.trim() ? member.note : null;
        const actionLabel = (action: string) => `${action}: ${actionContext}`;
        const noteId = `collection-member-note-${member.id}`;
        const rowRatio = collectionMemberRatio(member.subject, typeRatios, listPresentations);
        const applications =
          editing && member.subject
            ? renderApplications?.(member.id, actionContext, () => actionTriggers.current.get(member.id) ?? false)
            : null;
        const landscape = rowRatio === '16:9' || rowRatio === '4:3';
        const columns = editing
          ? landscape
            ? 'grid-cols-[auto_minmax(0,25%)_minmax(0,1fr)] @min-[44rem]/rows:grid-cols-[auto_120px_minmax(0,1fr)_auto]'
            : 'grid-cols-[auto_64px_minmax(0,1fr)] @min-[44rem]/rows:grid-cols-[auto_64px_minmax(0,1fr)_auto]'
          : landscape
            ? 'grid-cols-[128px_minmax(0,1fr)] sm:grid-cols-[192px_minmax(0,1fr)]'
            : 'grid-cols-[72px_minmax(0,1fr)] sm:grid-cols-[96px_minmax(0,1fr)]';
        const moveUpAfter = index === 1 && firstPage ? null : index >= 2 ? members[index - 2]!.id : undefined;
        const movable = canMove && !!onMove && (firstPage || index !== 0) && members.length > (firstPage ? 1 : 2);
        const nextAfter = index < members.length - 1 ? members[index + 1]!.id : undefined;
        function step(button: HTMLButtonElement, after: string | null | undefined) {
          if (after === undefined || !onMove) return;
          restore.current = button;
          setPlacement(undefined);
          onMove(member.id, after);
        }
        const beginDrag = (event: DragEvent<HTMLElement>) => {
          event.dataTransfer.setData(dragType, member.id);
          event.dataTransfer.effectAllowed = 'move';
        };
        return (
          <ListRow
            key={member.id}
            className={`grid min-w-0 items-start gap-x-3 gap-y-2 ${columns} ${editing ? 'scroll-my-32 gap-y-1 py-3 transition-colors focus:outline-2 focus:outline-ring sm:px-2' : 'py-2'} ${editing && selectedIds.has(member.id) ? 'bg-primary/5 ring-1 ring-inset ring-primary/50' : ''}`}
            data-member={member.id}
            tabIndex={editing ? -1 : undefined}
            aria-label={editing || draftPreview ? actionContext : undefined}
            data-member-selected={editing && selectedIds.has(member.id) ? '' : undefined}
            onDragOver={editing && !busy && movable ? (event) => event.preventDefault() : undefined}
            onDrop={
              editing && !busy && movable && onMove
                ? (event) => {
                    event.preventDefault();
                    const movedId = event.dataTransfer.getData(dragType);
                    const from = members.findIndex((item) => item.id === movedId);
                    if (!movedId || from < 0 || movedId === member.id) return;
                    const placeAfter = collectionPageMoveAnchor(members, movedId, index + 1, firstPage);
                    if (placeAfter !== undefined) {
                      setPlacement(undefined);
                      onMove(movedId, placeAfter);
                    }
                  }
                : undefined
            }
          >
            {editing ? (
              <ListRowControl data-content-item-slot="trailing" className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="ui-touch-target text-sm font-semibold tabular-nums"
                  aria-label={actionLabel(m.rw_collections_move())}
                  data-member-position
                  title={actionLabel(m.rw_collections_move())}
                  aria-haspopup="dialog"
                  aria-expanded={placement?.id === member.id}
                  disabled={busy || !movable}
                  onClick={(event) => {
                    if (placement?.id === member.id) closePlacement();
                    else setPlacement({ id: member.id, opener: event.currentTarget });
                  }}
                >
                  <span className="sr-only">{m.collection_workbench_page_position({ position: index + 1 })}</span>
                  <span aria-hidden="true">{new Intl.NumberFormat(getLocale()).format(index + 1)}</span>
                </Button>
                {movable ? (
                  <span
                    aria-hidden="true"
                    className="hidden size-7 cursor-grab items-center justify-center text-muted-foreground sm:inline-flex pointer-coarse:hidden"
                    data-drag-handle
                    draggable={!busy}
                    onDragStart={beginDrag}
                  >
                    <GripVerticalIcon aria-hidden="true" />
                  </span>
                ) : null}
                {selectable ? (
                  <Checkbox
                    checked={selectedIds.has(member.id)}
                    disabled={busy || !onSelectionChange}
                    aria-label={m.library_collection_select_member({ title: actionContext })}
                    onCheckedChange={(checked) => onSelectionChange?.(member.id, checked === true)}
                  />
                ) : null}
              </ListRowControl>
            ) : null}
            <div
              data-content-item-slot="visual"
              className={`min-w-0 [&_button]:relative [&_button]:z-10 ${previewNote ? 'sm:row-span-2' : ''}`}
            >
              {member.resource ? (
                <ResourceVisual resource={member.resource} />
              ) : (
                <SubjectCover subject={member.subject} ratio={rowRatio} size="fill" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <ContentItemHeading
                level={3}
                lang={localizedTitle?.lang}
                className={`${editing || draftPreview ? 'break-words [overflow-wrap:anywhere]' : 'line-clamp-2'} font-medium leading-snug`}
              >
                {draftPreview && (
                  <span className="me-2 text-sm text-muted-foreground">
                    {m.library_collection_position_on_page({ position: index + 1 })}
                  </span>
                )}
                {href && !draftPreview ? (
                  <ContentItemTitleLink
                    href={href}
                    lang={localizedTitle?.lang}
                    data-slot="list-row-link"
                    className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {title}
                  </ContentItemTitleLink>
                ) : (
                  title
                )}
              </ContentItemHeading>
              <ListRowControl data-content-item-slot="metadata">
                {editing || draftPreview ? (
                  <CollectionMemberSummary
                    member={member}
                    showNote={canEditNote && !draftPreview && !editNote}
                    listPresentations={listPresentations}
                    comparisonDefinitions={comparisonDefinitions}
                  />
                ) : (
                  <CollectionMemberDetails
                    member={member}
                    listPresentations={listPresentations}
                    comparisonDefinitions={comparisonDefinitions}
                  />
                )}
                {editNote ? (
                  <details
                    className="group/note min-w-0"
                    data-collection-note-editor
                    open={textSubmitted && !!collectionTextIssue('note', member.note) ? true : undefined}
                  >
                    <LibraryDisclosureSummary
                      className="flex h-auto w-full min-w-0 items-center gap-2 text-sm text-primary"
                      aria-label={actionLabel(m.library_member_note())}
                    >
                      <span className="max-w-[40%] shrink-0">{m.library_member_note()}</span>
                      {member.note?.trim() ? (
                        <span
                          data-collection-note-available
                          className="line-clamp-2 min-w-0 border-s-2 ps-2 text-start font-normal whitespace-normal text-foreground group-open/note:hidden wrap-anywhere"
                        >
                          {member.note}
                        </span>
                      ) : null}
                    </LibraryDisclosureSummary>
                    <Field className="min-w-0 gap-1">
                      <Textarea
                        id={noteId}
                        aria-label={actionLabel(m.library_member_note())}
                        className="min-h-16"
                        disabled={busy || !canEditNote}
                        {...collectionTextInputAttributes({
                          id: noteId,
                          field: 'note',
                          value: member.note,
                          submitted: textSubmitted,
                        })}
                        value={member.note ?? ''}
                        onChange={(event) => onNoteChange?.(member.id, event.target.value)}
                      />
                      <CollectionTextInputHelp id={noteId} field="note" value={member.note} submitted={textSubmitted} />
                    </Field>
                  </details>
                ) : null}
              </ListRowControl>
            </div>
            {editing && placement?.id === member.id && movable ? (
              <Dialog
                open
                onOpenChange={(open) => {
                  if (!open) closePlacement();
                }}
              >
                <DialogContent
                  className="max-h-[85dvh] min-w-0 overflow-y-auto wrap-anywhere"
                  initialFocus={() => document.getElementById('position-' + member.id)}
                  finalFocus={false}
                >
                  <DialogTitle>{m.rw_collections_move()}</DialogTitle>
                  <DialogDescription>{actionContext}</DialogDescription>
                  <PagePositionEditor
                    members={members}
                    index={index}
                    firstPage={firstPage}
                    busy={busy}
                    onMove={(after) => onMove?.(member.id, after)}
                    onClose={closePlacement}
                  />
                </DialogContent>
              </Dialog>
            ) : null}
            {previewNote ? (
              <div className="col-span-full min-w-0 sm:col-start-2">
                <CollectionMemberNote note={previewNote} />
              </div>
            ) : !draftPreview && (!editing || !canEditNote) && href && member.note ? (
              <CollectionNoteReader
                note={member.note}
                occurrence={actionContext}
                className={editing ? 'col-span-full' : 'col-start-2'}
              />
            ) : null}
            <ListRowControl
              data-content-item-slot="actions"
              className={`flex min-w-0 flex-wrap items-center gap-1 ${editing ? 'col-span-full @min-[44rem]/rows:col-start-4 @min-[44rem]/rows:row-start-1' : 'col-start-2'}`}
            >
              {editing && canEditNote && href && onNoteChange && (
                <ReadingScheduleEditor
                  anchor={member.id}
                  members={members}
                  occurrence={actionContext}
                  note={member.note}
                  disabled={busy}
                  onChange={(value) => onNoteChange(member.id, value)}
                />
              )}
              {savedNoteIds.has(member.id) ? <CollectionMemberNoteSaved memberId={member.id} /> : null}
              {href && (onCopy || (member.subject && openApplications) || (editing && onBoundaryMove)) ? (
                <Menu
                  title={actionLabel(m.library_collection_actions())}
                  trigger={
                    <Button
                      className="ui-touch-target"
                      type="button"
                      ref={(button) => {
                        if (button) actionTriggers.current.set(member.id, button);
                        else actionTriggers.current.delete(member.id);
                      }}
                      aria-label={actionLabel(m.library_collection_actions())}
                      aria-description={editing && onBoundaryMove ? m.library_collection_boundary_help() : undefined}
                      title={actionLabel(m.library_collection_actions())}
                      size="icon"
                      variant="ghost"
                    >
                      <EllipsisIcon aria-hidden="true" />
                    </Button>
                  }
                  entries={[
                    ...(onCopy
                      ? [
                          {
                            type: 'item' as const,
                            label: m.library_collection_copy(),
                            onSelect: () => onCopy(member.id),
                          },
                        ]
                      : []),
                    ...(member.subject && openApplications
                      ? [
                          {
                            type: 'item' as const,
                            label: m.collection_applications(),
                            disabled: busy,
                            onSelect: () => openApplications(member.id),
                          },
                        ]
                      : []),
                    ...(editing && onBoundaryMove
                      ? [
                          {
                            type: 'item' as const,
                            label: m.library_collection_boundary_start(),
                            disabled: busy || boundaryBlocked,
                            onSelect: () => onBoundaryMove(member.id, 'start'),
                          },
                          {
                            type: 'item' as const,
                            label: m.library_collection_boundary_end(),
                            disabled: busy || boundaryBlocked,
                            onSelect: () => onBoundaryMove(member.id, 'end'),
                          },
                        ]
                      : []),
                  ]}
                />
              ) : null}
              {editing ? (
                <div className="ms-auto flex items-center gap-2">
                  {canMove ? (
                    <>
                      {' '}
                      <Button
                        className="ui-touch-target"
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={actionLabel(m.library_member_move_up())}
                        title={actionLabel(m.library_member_move_up())}
                        disabled={busy || !movable || moveUpAfter === undefined}
                        onClick={(event) => step(event.currentTarget, moveUpAfter)}
                      >
                        <ArrowUpIcon aria-hidden="true" />
                      </Button>
                      <Button
                        className="ui-touch-target"
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={actionLabel(m.library_member_move_down())}
                        title={actionLabel(m.library_member_move_down())}
                        disabled={busy || !movable || nextAfter === undefined}
                        onClick={(event) => step(event.currentTarget, nextAfter)}
                      >
                        <ArrowDownIcon aria-hidden="true" />
                      </Button>
                    </>
                  ) : null}
                  {canRemove ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="ui-touch-target ms-2"
                      aria-label={actionLabel(m.library_member_remove())}
                      title={actionLabel(m.library_member_remove())}
                      disabled={busy}
                      onClick={() => onRemove?.(member.id)}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  ) : null}{' '}
                </div>
              ) : null}
            </ListRowControl>
            {applications}
          </ListRow>
        );
      })}
    </ul>
  );
}

export { CollectionPresentationFields } from './collection-presentation-review/review';
