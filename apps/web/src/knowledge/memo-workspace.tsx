import { ResourceDetailsDialog } from '../resource-details';
import { firstPageCopy } from './first-page-copy';
import { findSnapshotPassages, type EditorEditPosition, type EditorEditPositionRestorer } from '@rezics/editor';
import type { MemoHit } from './memo-match';
import { useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { documentChecklist, documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import {
  Pause,
  Check,
  CopyPlus,
  Ellipsis,
  History,
  Link2,
  LockKeyhole,
  Plus,
  Trash2,
  List,
  NotebookPen,
  RotateCcw,
} from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { ProductHeading } from '../shell/page-heading';
import { useShellContextNavigationSelection } from '../shell/contextual-navigation';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import { productName } from '../shell/product-navigation';
import { getLocale } from '../paraglide/runtime.js';
import { MemoNavigation, memoSections, type MemoDestination, type MemoSection } from './memo-navigation';
import { MemoTasks } from './memo-tasks';
import { DeviceMemos } from './memo-device-import';
import { useMemoViewList, sameCriteria } from './memo-view-list';
import { MemoViewButton, MemoViewLinks } from './memo-views';
import { MemoPortability } from './memo-portability';
import { MemoHelp, MemoLabels, MemoOrganizationEditor, organize, pendingTag } from './memo-organization';
import { day, journalDay } from './memo-days';
import { firstMemos, type MemoPlace, type memoReturn } from './memo-return';
import { useMemoWriting } from './memo-passage';
import { MemoConflict } from './memo-conflict';
import { MemoTagBatch } from './memo-tag-batch';
import { roundCopy } from './memo-round-copy';
import { MemoTemplates, TemplatePicker } from './memo-templates';
import { MemoWeekReview } from './memo-week-review';
import { PausedDraft, usePausedMemo, type PausedMemo } from './memo-pause';
import { MemoDraftCopy } from './memo-draft-copy';
import { PasteConnectClips } from './connect-insert';
import { ReportPassages } from './report-passages';
import { MemoComposer } from './memo-composer';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { searchSubjectChoices } from '../subject/choice-search';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { knowledgeActionLink, knowledgeControl, memoShortcut } from './workspace';
import { DraftAnswerSource } from '../conversations/draft-answer-return';
import { MemoCaptureTimes, MemoHistory, MemoLinks, MemoRows, type MemoTopicVisit } from './memo-list';
import { RelatedMemos, type LinkVisit } from './memo-relations';
import type {
  MemoChange,
  MemoDetail,
  MemoIntent,
  MemoOutcome,
  MemoQuery,
  MemoRelationChange,
  MemoReceipt,
  MemoResult,
  MemoState,
  MemoSummary,
} from './memo';

export type MemoOperations = {
  current(): boolean;
  can(operation: 'create' | 'read' | 'list' | 'revise' | 'history' | 'trash' | 'restore' | 'search'): boolean;
  read(request: MemoQuery, signal?: AbortSignal): Promise<MemoResult>;
  prepare(): Promise<
    { state: 'ready'; binding: Omit<MemoIntent['binding'], 'idempotencyKey'> } | { state: 'retired' | 'unavailable' }
  >;
  write(intent: MemoIntent): Promise<MemoOutcome>;
};

type Review = {
  memoId: string;
  links?: LinkVisit;
  continuing?: MemoReceipt;
  hit?: MemoHit;
  receipt?: MemoReceipt;
  conflict?: boolean;
  created?: boolean;
};
type Progress =
  | { state: 'idle' | 'saving' | 'rejected' | 'saved' | 'trashed' | 'unavailable' | 'missing' }
  | { state: 'uncertain'; intent: MemoIntent }
  | { state: 'reading' | 'failed'; review: Review }
  | { state: 'conflict'; current: MemoDetail; acknowledged: boolean };

function LinkSubject({ add, disabled }: { add: (id: string) => void; disabled: boolean }) {
  const [selected, setSelected] = useState<EntityPickerSubject[]>([]);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        className={knowledgeControl}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setSelected([]);
          setOpen(true);
        }}
      >
        <Link2 aria-hidden />
        {m.knowledge_memo_link()}
      </Button>
      <ResourceDetailsDialog label={m.knowledge_memo_link()} triggerRef={button} open={open} onOpenChange={setOpen}>
        {open && (
          <div className="grid gap-2 pb-2">
            <EntityPicker
              inlineResults
              label={m.knowledge_memo_lookup()}
              placeholder={m.knowledge_memo_lookup()}
              src={coverSrc}
              value={selected}
              search={searchSubjectChoices}
              disabled={disabled}
              onValueChange={setSelected}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className={knowledgeControl}
                disabled={disabled || !selected.length}
                onClick={() => {
                  if (selected[0]) {
                    setOpen(false);
                    add(selected[0].id);
                  }
                }}
              >
                {m.editor_link()}
              </Button>
              <Button
                className={knowledgeControl}
                variant="ghost"
                onClick={() => {
                  setOpen(false);
                  setSelected([]);
                }}
              >
                {m.editor_cancel()}
              </Button>
            </div>
          </div>
        )}
      </ResourceDetailsDialog>
    </>
  );
}

export type MemoStart = 'journal' | 'templates' | 'tasks';

export function MemoWorkspace({
  entry,
  accountId,
  operations,
  locale,
  returning,
  capture,
  start,
  notebooks,
  canDevelop,
}: {
  operations: MemoOperations;
  locale: string;
  returning: ReturnType<typeof memoReturn>;
  accountId: string;
  entry?: string | undefined;
  capture: boolean;
  start: MemoStart | undefined;
  notebooks: ReactNode;
  canDevelop: boolean;
}) {
  const visitPlace = useRef<{ place: MemoPlace; restored: boolean } | null>(null);
  if (!visitPlace.current) {
    const previous = capture ? undefined : returning.previous();
    visitPlace.current = {
      restored: !!previous,
      place: previous ?? {
        active: start === 'journal' ? journalDay(firstMemos(), day(new Date().toISOString())) : firstMemos(),
        trashed: firstMemos(),
        list: 'active',
        tasks: start === 'tasks',
      },
    };
  }
  const { place, restored } = visitPlace.current;
  const [choosing, setChoosing] = useState(start === 'templates' && !restored);
  const [resume, setResume] = useState(place.memoId);
  const [organization, setOrganization] = useState(() => organize());
  const timelineRef = useRef<HTMLDivElement>(null);
  const [undo, setUndo] = useState<MemoReceipt>();
  const [copied, setCopied] = useState<PausedMemo['copied']>(false);
  const [blank, setBlank] = useState<MemoHit['passage']>();
  const [recovered, setRecovered] = useState(false);
  const listAvailable = operations.can('list');
  const workspace = listAvailable && !capture;
  const compactTools = workspace && operations.can('create');
  const toolsId = useId();
  const [toolsOpen, setToolsOpen] = useState(false);
  const savedViews = useMemoViewList(workspace && operations.can('search'));
  const [head, setHead] = useState<MemoDetail>();
  const [topic, setTopic] = useState<MemoTopicVisit & { unavailable: () => void }>();
  const [linked, setLinked] = useState<LinkVisit>();
  const [hit, setHit] = useState<MemoHit>();
  const [draft, setDraft] = useState(() => fromPlainText(''));
  const body = useRef(draft);
  const base = useRef(draft);
  const position = useRef<EditorEditPosition | undefined>(undefined);
  const [restorePosition, setRestorePosition] = useState<EditorEditPosition>();
  const pending = useRef(false);
  const saveWhenReady = useRef(false);
  const [changing, setChanging] = useState(false);
  const [editor, setEditor] = useState(0);
  const [progress, setProgress] = useState<Progress>({ state: 'idle' });
  const historyButton = useRef<HTMLButtonElement>(null);
  const trashButton = useRef<HTMLButtonElement>(null);
  const [history, setHistory] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [list, setList] = useState<MemoState>(place.list);
  const [tasks, setTasks] = useState(!!place.tasks && operations.can('read') && operations.can('search'));
  // Switching sections can unmount the list while the writer looks up a detail.
  const [taskEntry, setTaskEntry] = useState('');
  const [taskPending, setTaskPending] = useState(false);
  const taskDraft = !!taskEntry.trim();
  const [browse, setBrowse] = useState(place.active);
  const selectSection = useShellContextNavigationSelection(operations);
  const [refresh, setRefresh] = useState(0);
  const [timeline, setTimeline] = useState(0);
  // Both a list refresh and a new timeline can change tag membership. Restart only the suggestions.
  const tagRevision = refresh + timeline;
  const workspaceHeader = useRef<HTMLElement>(null);
  const focus = useRef<HTMLDivElement>(null);
  const locked = useRef(false);
  const generation = useRef(0);
  const [lifecycle, setLifecycle] = useState(false);
  const { valid, hasBlank } = useMemo(() => {
    const text = documentText(draft);
    return { valid: !!text.trim(), hasBlank: copied === 'form' && text.includes('___') };
  }, [draft, copied]);
  const textDirty = changing || (draft !== base.current && (!!head || valid));
  // A prefix typed to find a tag must never become one on Save or Ctrl+Enter.
  const tagReader = operations.can('search') ? operations : undefined;
  const tag = tagReader && organization.input.trim() ? null : pendingTag(organization);
  const labelsChanged = JSON.stringify(organization.tags) !== JSON.stringify(head?.tags ?? []);
  const tagsChanged = !!organization.input.trim() || labelsChanged;
  const pinChanged = organization.pinned !== (head?.pinned ?? false);
  const unresolved = progress.state === 'saving' || progress.state === 'uncertain';
  const checking = progress.state === 'reading' || progress.state === 'failed';
  const organizationSaved =
    (checking && !!progress.review.receipt) || (progress.state === 'conflict' && progress.acknowledged);
  const dirty = textDirty || (!organizationSaved && (tagsChanged || pinChanged));
  const blocked = unresolved || checking || progress.state === 'conflict' || progress.state === 'missing';
  // A failed lookup left the editor empty. A failed read after a write still owns its receipt.
  const emptyLookup =
    !head && !dirty && (progress.state === 'missing' || (progress.state === 'failed' && !progress.review.receipt));
  const switchBlocked = changing || (blocked && !emptyLookup);
  const writable = operations.can(head ? 'revise' : 'create');
  const canSave = writable && valid && tag !== null && dirty && !changing && !blocked;
  const showing = !!head || operations.can('create');
  const current = (visit: number) => visit === generation.current && operations.current();
  const retire = () => {
    generation.current++;
    saveWhenReady.current = false;
  };
  useLayoutEffect(() => {
    if (choosing) return;
    if (!capture) returning.forget();
    return () => {
      retire();
      if (!capture || place.memoId) returning.remember(place);
    };
  }, [capture, returning, place, choosing]);
  useLayoutEffect(() => {
    if (start !== 'journal' || restored) return;
    const heading = timelineRef.current?.querySelector('h2');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'nearest' });
  }, [start, restored]);
  const { requestNavigation: navigate } = useAuthoringDeparture(
    () => pending.current || dirty || unresolved,
    unresolved,
    JSON.stringify([editor, dirty, unresolved]),
    undefined,
    retire,
    undefined,
    {
      title: m.knowledge_note_leave_title(),
      unsaved: m.knowledge_note_leave_unsaved(),
      pending: m.knowledge_note_leave_pending(),
    },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
  );

  const { paused, setPaused, requestNavigation, requestDiscard, local } = usePausedMemo(navigate);
  useAuthoringDeparture(
    () => taskPending || (taskDraft && !local.current),
    taskPending,
    JSON.stringify([taskDraft, taskPending]),
    undefined,
    undefined,
    undefined,
    {
      title: m.knowledge_note_leave_title(),
      unsaved: m.knowledge_note_leave_unsaved(),
      pending: m.knowledge_note_leave_pending(),
    },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
    () => {}, // Local memo selection keeps the checklist draft in this workspace.
  );
  const [missed, setMissed] = useState(false);
  const reveal = useMemo(
    () => (restore: EditorEditPositionRestorer | null) => {
      if (!restore) return;
      if (restorePosition) {
        const frame = requestAnimationFrame(() => {
          if (operations.current() && !pending.current && position.current === restorePosition)
            restore(restorePosition);
          setRestorePosition(undefined);
        });
        return () => cancelAnimationFrame(frame);
      }
      if (blank && !head) {
        const frame = requestAnimationFrame(() => {
          if (operations.current() && !pending.current) restore(blank);
          setBlank(undefined);
        });
        return () => cancelAnimationFrame(frame);
      }
      if (!hit || !head) return;
      const frame = requestAnimationFrame(() => {
        if (!operations.current() || pending.current || body.current !== head.body) return;
        if (hit.versionId !== head.versionId || hit.revisionId !== head.revisionId) {
          setMissed(true);
          setHit(undefined);
          setRefresh((n) => n + 1);
        } else if (restore(hit.passage)) {
          setMissed(false);
          setHit(undefined);
        } else setMissed(true);
      });
      return () => cancelAnimationFrame(frame);
    },
    [operations, hit, head, blank, restorePosition],
  );

  function moveFocus() {
    const start = focus.current;
    start?.focus({ preventScroll: true });
    workspaceHeader.current?.scrollIntoView({ block: 'start' });
  }

  function showList() {
    const container = timelineRef.current;
    const target = container?.querySelector<HTMLElement>('[aria-current=true]') ?? container?.querySelector('h2');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }

  // A Subject search borrows the timeline without replacing its return coordinate or the editor.
  function findTopic(next?: MemoTopicVisit) {
    if (!operations.current() || taskPending) return;
    function unavailable() {
      if (!next) return;
      const { memoId, versionId, slot, proof } = next.query;
      setHead((saved) => {
        if (saved?.memoId !== memoId || saved.versionId !== versionId || saved.links[slot]?.search?.proof !== proof)
          return saved;
        return { ...saved, links: saved.links.map((link, index) => (index === slot ? null : link)) };
      });
    }
    setTopic(next && { ...next, unavailable });
    setTimeline((n) => n + 1);
    requestAnimationFrame(() => {
      const heading = timelineRef.current?.querySelector('h2');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
    });
  }

  function showState(next: MemoState) {
    place.list = next;
    setList(next);
  }

  function switchSection(next: MemoDestination) {
    if (!operations.current() || taskPending) return;
    place.tasks = next === 'tasks';
    setTasks(place.tasks);
    setTopic(undefined);
    showState(next === 'trash' ? 'trashed' : 'active');
    if (next !== 'trash' && next !== 'tasks') {
      const active =
        next === 'journal'
          ? journalDay(place.active, day(new Date().toISOString()))
          : firstMemos(next === 'pinned' ? { pinned: true } : next === 'recent' ? {} : next);
      place.active = active;
      setBrowse(active);
    }
    if (next !== 'tasks') setTimeline((n) => n + 1);
    selectSection(true, () => timelineRef.current?.querySelector('h2'));
  }

  // A new capture can land before the cursor, including inside a window that search skipped.
  function includeNewCaptures() {
    if (place.active.beforeJournal) {
      setRefresh((n) => n + 1);
      return;
    }
    place.active = firstMemos(place.active.filters);
    setTimeline((n) => n + 1);
  }

  function replaceBody(value: DocumentSnapshot) {
    position.current = undefined;
    setRestorePosition(undefined);
    body.current = value;
    base.current = value;
    pending.current = false;
    saveWhenReady.current = false;
    setChanging(false);
    setDraft(value);
    setEditor((id) => id + 1);
  }

  function reset(copy?: DocumentSnapshot) {
    setBlank(undefined);
    setLinked(undefined);
    retire();
    locked.current = false;
    setLifecycle(false);
    setHead(undefined);
    setHit(undefined);
    setMissed(false);
    setOrganization(organize());
    setRecovered(false);
    setUndo(undefined);
    setHistory(false);
    setConfirm(false);
    setCopied(!!copy);
    replaceBody(copy ?? fromPlainText(''));
    if (copy) base.current = fromPlainText('');
    setProgress({ state: 'idle' });
    moveFocus();
  }

  function focusEditor() {
    requestAnimationFrame(() => focus.current?.querySelector<HTMLElement>('.ProseMirror')?.focus());
  }

  function currentDraft(): PausedMemo {
    return {
      // Keep the edit baseline, never a resolved Subject or a retry intent.
      head: head && { ...head, links: [] },
      body: body.current,
      position: position.current,
      organization,
      copied,
      recovered,
    };
  }

  function switchDraft() {
    if (pending.current || locked.current || switchBlocked || !operations.current()) return;
    if (dirty ? !writable : !paused) return;
    setPaused(dirty ? currentDraft() : undefined);
    reset(paused?.body);
    if (!paused) return;
    const original = paused.head;
    base.current = original?.body ?? fromPlainText('');
    position.current = paused.position;
    setRestorePosition(paused.position);
    setOrganization(paused.organization);
    setCopied(paused.copied);
    setRecovered(paused.recovered);
    if (original) {
      setHead(original);
      const { memoId, revisionId, versionId } = original;
      place.memoId = memoId;
      setResume(memoId);
      void read({ memoId, continuing: { memoId, revisionId, versionId } });
    }
    focusEditor();
  }

  function startMemo() {
    requestNavigation(() => {
      reset();
      focusEditor();
    });
  }

  async function read(review: Review) {
    if (locked.current || !operations.current()) return;
    locked.current = true;
    const visit = generation.current;
    setProgress({ state: 'reading', review });
    const result = await operations.read({ kind: 'read', memoId: review.memoId });
    if (!current(visit)) return;
    locked.current = false;
    if (result.state !== 'detail') {
      if (result.state === 'missing' && !review.receipt) {
        if (place.memoId === review.memoId) {
          delete place.memoId;
          setResume(undefined);
        }
        setRefresh((n) => n + 1);
        setProgress({ state: 'missing' });
        return;
      }
      setProgress({ state: 'failed', review });
      return;
    }
    const fresh = result.detail;
    // Follow a corrected display title only for the same original and destination.
    setTopic((current) => {
      if (!current) return current;
      const link = fresh.links.find(
        (entry) => entry?.search?.original === current.original && entry.id === current.terminal,
      );
      return link && link.title !== current.title ? { ...current, title: link.title } : current;
    });
    if (review.continuing) {
      const { versionId, revisionId } = review.continuing;
      if (fresh.versionId !== versionId || fresh.revisionId !== revisionId) {
        setProgress({ state: 'conflict', current: fresh, acknowledged: false });
      } else {
        // Keep the resumed snapshot and any subsequent typing. Only refresh resolved links.
        setHead(fresh);
        setLinked(review.links);
        setProgress({ state: 'idle' });
      }
      return;
    }
    // The saved day can differ from the retry day after a lost acknowledgement at midnight.
    if (review.created && place.active.beforeJournal) {
      place.active = journalDay(place.active, day(fresh.createdAt));
      setTimeline((n) => n + 1);
    }
    if (
      review.conflict ||
      (review.receipt &&
        (review.receipt.versionId !== fresh.versionId || review.receipt.revisionId !== fresh.revisionId))
    ) {
      setProgress({ state: 'conflict', current: fresh, acknowledged: !!review.receipt });
      return;
    }
    // A response to the earlier snapshot must never replace more recent typing.
    if (!review.receipt || (!pending.current && body.current === base.current)) {
      if (!review.receipt || !documentText(body.current).trim()) replaceBody(fresh.body);
      else {
        base.current = fresh.body;
        body.current = fresh.body;
        setDraft(fresh.body);
      }
    } else base.current = fresh.body;
    place.memoId = fresh.memoId;
    setResume(fresh.memoId);
    setOrganization(organize(fresh));
    setHead(fresh);
    setLinked(review.links);
    setHit(review.hit);
    setCopied(false);
    setRecovered(false);
    setProgress({ state: review.receipt ? 'saved' : 'idle' });
  }

  function reopen(memoId: string) {
    if (!operations.can('read') || dirty || paused || pending.current || locked.current) return;
    setChoosing(false);
    void read({ memoId });
  }

  // Reopen the current saved version. A previous visit may already have revised the memo.
  const onArrival = useEffectEvent(reopen);
  useLayoutEffect(() => {
    if (!place.openEntry) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const { openEntry, memoId } = place;
      delete place.openEntry;
      if (openEntry === entry && memoId) onArrival(memoId);
    });
    return () => {
      active = false;
    };
  }, [entry, place]);
  const writeInNotebook = useMemoWriting(locale, operations.current, reopen);

  async function submit(change: MemoChange, retry?: MemoIntent) {
    if (locked.current || !operations.current() || (!retry && blocked && change.kind !== 'restore')) return;
    locked.current = true;
    const visit = generation.current;
    const moving = change.kind === 'trash' || change.kind === 'restore';
    setLifecycle(moving);
    setProgress({ state: 'saving' });
    setConfirm(false);
    setHistory(false);
    let intent = retry;
    if (!intent) {
      const prepared = await operations.prepare();
      if (!current(visit)) return;
      if (prepared.state !== 'ready') {
        locked.current = false;
        setLifecycle(false);
        setProgress({ state: 'unavailable' });
        return;
      }
      intent = { change, binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() } };
    }
    const result = await operations.write(intent);
    if (!current(visit)) return;
    locked.current = false;
    // A later refusal does not resolve a lost response to the original command.
    if (result.state === 'uncertain' || (retry && result.state !== 'acknowledged' && result.state !== 'retired')) {
      setProgress({ state: 'uncertain', intent });
      return;
    }
    setLifecycle(false);
    if (result.state === 'retired') return;
    // A peer can change while the source is untouched. Recheck the source before offering another choice.
    if (
      change.kind === 'relation' &&
      head &&
      (result.state === 'conflict' || result.state === 'rejected' || result.state === 'missing')
    ) {
      await read({
        memoId: change.memoId,
        continuing: { memoId: head.memoId, versionId: head.versionId, revisionId: head.revisionId },
        links: result.state === 'conflict' ? 'changed' : 'refused',
      });
      return;
    }
    if (result.state === 'conflict' && change.kind !== 'create') {
      setRefresh((n) => n + 1);
      if (change.kind === 'restore') setProgress({ state: 'missing' });
      else await read({ memoId: change.memoId, conflict: true });
      return;
    }
    if (result.state !== 'acknowledged') {
      if (moving || result.state === 'missing') setRefresh((n) => n + 1);
      setProgress({
        state: result.state === 'missing' ? 'missing' : result.state === 'unavailable' ? 'unavailable' : 'rejected',
      });
      return;
    }
    // Edits and link changes keep their capture position, including on a continuation page.
    const created = change.kind === 'create';
    if (created || change.kind === 'restore') {
      // A journal creation follows its acknowledged day after readback.
      if (!created || !place.active.beforeJournal || !operations.can('read')) includeNewCaptures();
    } else setRefresh((n) => n + 1);
    if (change.kind === 'trash') {
      reset();
      delete place.memoId;
      setResume(undefined);
      setUndo(result.receipt);
      setProgress({ state: 'trashed' });
      return;
    }
    if ((change.kind === 'create' || change.kind === 'revise') && change.body) base.current = change.body;
    place.memoId = result.receipt.memoId;
    setResume(result.receipt.memoId);
    showState('active');
    if (!operations.can('read')) {
      reset();
      setProgress({ state: 'saved' });
      return;
    }
    await read({
      memoId: result.receipt.memoId,
      receipt: result.receipt,
      created,
      ...(change.kind === 'relation' && {
        links: 'add' in change.relation ? ('added' as const) : ('removed' as const),
      }),
    });
  }

  function save() {
    if (pending.current || blocked || !writable || tag === null || !documentText(body.current).trim()) return;
    const changed = body.current !== base.current;
    if (!changed && !tagsChanged && !pinChanged) return;
    const fields = {
      ...(pinChanged ? { pinned: organization.pinned } : {}),
      ...(tagsChanged ? { tags: tag ? [...organization.tags, tag] : organization.tags } : {}),
    };
    void submit(
      head
        ? {
            kind: 'revise',
            memoId: head.memoId,
            expectedVersionId: head.versionId,
            ...(changed ? { body: body.current } : {}),
            ...fields,
          }
        : { kind: 'create', body: body.current, ...fields },
    );
  }
  function link(link: { add: string } | { remove: number }) {
    if (!head || dirty || pending.current || !operations.can('revise')) return;
    void submit({ kind: 'link', memoId: head.memoId, expectedVersionId: head.versionId, link });
  }
  function connectMemo(relation: MemoRelationChange) {
    if (!head || dirty || pending.current || locked.current || !operations.current() || !operations.can('revise'))
      return;
    setLinked(undefined);
    void submit({ kind: 'relation', memoId: head.memoId, expectedVersionId: head.versionId, relation });
  }
  function open(row: MemoSummary, hit?: MemoHit) {
    requestNavigation(() => {
      reset();
      if (row.deletedAt) void submit({ kind: 'restore', memoId: row.memoId, expectedVersionId: row.versionId });
      else void read({ memoId: row.memoId, ...(hit ? { hit } : {}) });
    });
  }

  // Keep even a draft with only blank paragraphs or formatting when replacing the editor.
  const pauseForClip = dirty || draft !== base.current;
  const clipBlocked = switchBlocked || taskPending || lifecycle || (pauseForClip && !writable);

  function startClipMemo(value: DocumentSnapshot) {
    if (
      clipBlocked ||
      pending.current ||
      locked.current ||
      body.current !== draft ||
      (pauseForClip && paused) ||
      !operations.current() ||
      !operations.can('create')
    )
      return 'draft' as const;
    if (pauseForClip) setPaused(currentDraft());
    reset(value);
    setCopied(false);
    focusEditor();
  }

  function insertTemplate(value: DocumentSnapshot, tags: string[], starter = false) {
    if (pending.current || dirty || locked.current || blocked || body.current !== base.current || !operations.current())
      return false;
    reset(value);
    const round = !starter && documentChecklist(value.doc).total > 0;
    setBlank(round ? undefined : findSnapshotPassages(value, '___', 0, 1).passages[0]);
    setCopied(round ? 'round' : 'form');
    setOrganization({ ...organize(), tags });
    setChoosing(false);
    focusEditor();
    return true;
  }
  if (choosing) {
    return (
      <section className="mx-auto max-w-2xl space-y-3">
        <ProductHeading product="notes" />
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <h2 className="text-xl font-semibold">{m.notes_form_title()}</h2>
          <Link to="/knowledge" search={{}} preload={false} className={knowledgeActionLink}>
            {m.editor_workbench_close()}
          </Link>
        </div>
        <TemplatePicker
          operations={operations}
          locale={locale}
          head={undefined}
          disabled={false}
          insert={insertTemplate}
        />
      </section>
    );
  }
  const actions = head && !blocked && !dirty;
  const offerCopy = blocked || progress.state === 'unavailable' || progress.state === 'rejected';
  const openCopy = dirty && writable && !changing;
  const pausedCopy = paused && operations.can(paused.head ? 'revise' : 'create') ? paused : undefined;
  const readOnly =
    taskPending ||
    !writable ||
    lifecycle ||
    (unresolved && !operations.can('read')) ||
    ((unresolved || checking) && !operations.can('revise'));
  const waiting =
    checking &&
    !progress.review.continuing &&
    !progress.review.conflict &&
    (!progress.review.receipt || (!head && !valid && !dirty));
  const showDraftActions =
    head ||
    copied ||
    waiting ||
    progress.state === 'missing' ||
    (checking && progress.review.receipt) ||
    progress.state === 'conflict';
  const inTasks = tasks && !topic;
  const mode: MemoSection = topic
    ? 'results'
    : inTasks
      ? 'tasks'
      : list === 'trashed'
        ? 'trash'
        : browse.beforeJournal
          ? 'journal'
          : browse.filters.pinned && Object.keys(browse.filters).length === 1
            ? 'pinned'
            : Object.keys(browse.filters).length
              ? 'results'
              : 'recent';
  const allowViews = !topic && !inTasks && list === 'active' && !browse.beforeJournal;
  const criteria = allowViews && Object.keys(browse.filters).length ? browse.filters : undefined;
  const selectedView = criteria && savedViews?.views.find((view) => sameCriteria(view.filters, criteria));
  return (
    <>
      {workspace && (
        <MemoNavigation
          operations={operations}
          section={selectedView ? 'results' : mode}
          taskDraft={taskDraft}
          destinations={notebooks}
          choose={switchSection}
          locked={taskPending}
          revision={tagRevision}
          views={
            savedViews && (
              <MemoViewLinks list={savedViews} filters={criteria} choose={switchSection} locked={taskPending} />
            )
          }
        />
      )}
      <header ref={workspaceHeader} className="@container scroll-mt-28 border-b border-border pb-2 lg:scroll-mt-20">
        <ProductHeading product="notes" />
        <div className="flex flex-wrap items-start gap-x-1 @4xl:items-center">
          {workspace ? (
            <>
              <WorkspaceSectionButton
                label={productName('notes', getLocale())}
                current={selectedView?.name ?? memoSections()[mode]}
              />
              {operations.can('create') && !showDraftActions && !dirty && (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control max-md:hidden"
                  onClick={focusEditor}
                  disabled={blocked}
                >
                  <Plus aria-hidden />
                  {m.knowledge_memo_new()}
                </Button>
              )}
            </>
          ) : (
            notebooks
          )}
          {!capture && operations.can('create') && (
            <MemoTemplates
              operations={operations}
              locale={locale}
              head={head}
              disabled={dirty || blocked || body.current !== base.current}
              editor={() => focus.current?.querySelector<HTMLElement>('.ProseMirror') ?? false}
              insert={insertTemplate}
            />
          )}
          {operations.can('create') && (
            <PasteConnectClips
              locale={locale}
              memo={{
                shortcut: !capture,
                state: pauseForClip ? (paused ? 'full' : 'pause') : 'new',
                editor: () => focus.current?.querySelector<HTMLElement>('.ProseMirror') ?? false,
              }}
              disabled={clipBlocked}
              insert={startClipMemo}
            />
          )}
          {compactTools && (
            <Button
              type="button"
              variant="ghost"
              className={`${memoShortcut} @4xl:hidden`}
              aria-expanded={toolsOpen}
              aria-controls={toolsId}
              onClick={() => setToolsOpen(!toolsOpen)}
            >
              <Ellipsis aria-hidden />
              {m.notes_workspace_tools()}
            </Button>
          )}
          <div
            id={toolsId}
            className={`flex flex-wrap items-center gap-x-1 @max-sm:[&>button]:px-1.5 ${compactTools ? (toolsOpen ? '@max-4xl:basis-full' : '@max-4xl:hidden') : ''}`}
          >
            {!capture && listAvailable && operations.can('read') && operations.can('revise') && (
              <MemoTagBatch
                locale={locale}
                operations={operations}
                disabled={blocked || taskPending}
                openId={head?.memoId}
                initial={() => place.active}
                refresh={() => setRefresh((n) => n + 1)}
                find={(tag) => {
                  switchSection({ tag });
                }}
                results={() => timelineRef.current?.querySelector('h2') ?? false}
              />
            )}
            {!capture && operations.can('create') && (
              <DeviceMemos
                operations={operations}
                accountId={accountId}
                locale={locale}
                disabled={dirty || blocked || taskPending}
                onImported={() => {
                  if (operations.current()) includeNewCaptures();
                }}
              />
            )}
            <MemoPortability
              operations={operations}
              locale={locale}
              head={head}
              disabled={dirty || blocked}
              onImported={() => {
                if (operations.current()) includeNewCaptures();
              }}
            />
            <MemoHelp
              writable={operations.can('create')}
              searchable={listAvailable && operations.can('search')}
              canDevelop={canDevelop}
              trash={listAvailable && operations.can('restore')}
            />
          </div>
        </div>
      </header>
      <div
        className={
          listAvailable
            ? 'grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(20rem,2fr)_minmax(0,3fr)] lg:gap-7'
            : 'mx-auto max-w-3xl'
        }
      >
        <div
          ref={focus}
          tabIndex={-1}
          className={
            'min-w-0 scroll-mt-24 space-y-3 focus:outline-none lg:col-start-2 lg:row-start-1' +
            (inTasks && !head && !waiting ? ' max-lg:order-2' : '')
          }
        >
          {paused && (
            <PausedDraft
              edit={!!paused.head}
              swap={dirty}
              disabled={switchBlocked}
              resume={switchDraft}
              discard={() => requestDiscard()}
            />
          )}
          {!head && copied && !blocked && (
            <p className="text-sm text-muted-foreground" role="status">
              {copied === 'round' ? roundCopy().draft : copied === 'form' ? m.notes_form_draft() : m.notes_daily_hint()}
            </p>
          )}
          {!head && !paused && !blocked && resume && !copied && operations.can('read') && (
            <Button
              variant="ghost"
              className={knowledgeControl}
              onClick={() =>
                requestNavigation(() => {
                  reset();
                  void read({ memoId: resume });
                })
              }
            >
              <RotateCcw aria-hidden />
              {m.notes_workspace_resume()}
            </Button>
          )}
          {showDraftActions && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              {listAvailable && (
                <Button variant="ghost" className={knowledgeControl + ' lg:hidden'} onClick={showList}>
                  <List aria-hidden />
                  {topic ? m.notes_topic_title() : m.notes_workspace_list()}
                </Button>
              )}
              {head && (
                <div className="text-sm text-muted-foreground max-sm:order-last max-sm:basis-full">
                  <MemoCaptureTimes memo={head} locale={locale} />
                </div>
              )}
              {head && !dirty && !blocked && !lifecycle && (
                <DraftAnswerSource memo={head} operations={operations} accountId={accountId} />
              )}
              {!head && hasBlank && !blocked && (
                <Button
                  variant="outline"
                  className={knowledgeControl}
                  disabled={changing}
                  onClick={() => {
                    if (pending.current || !operations.current()) return;
                    setBlank(findSnapshotPassages(body.current, '___', 0, 1).passages[0]);
                  }}
                >
                  {m.notes_form_fill()}
                </Button>
              )}
              {head && operations.can('create') && !blocked && (
                <Button
                  variant="ghost"
                  className={knowledgeControl}
                  disabled={dirty}
                  onClick={() => {
                    if (pending.current || !operations.current()) return;
                    reset(head.body);
                    focusEditor();
                  }}
                >
                  <CopyPlus aria-hidden />
                  {m.notes_daily_copy()}
                </Button>
              )}
              <Button variant="outline" className={knowledgeControl} onClick={startMemo}>
                <Plus aria-hidden />
                {operations.can('create') ? m.knowledge_memo_new() : m.knowledge_memo_recent()}
              </Button>
            </div>
          )}
          {showing && !waiting && (head || progress.state !== 'missing') && (
            <div className="min-w-0 space-y-1">
              {missed && (
                <p role="status" className="text-sm">
                  {m.notes_find_missed()}
                </p>
              )}
              {head && !capture && list === 'active' && !blocked && !dirty && !paused && operations.can('read') && (
                <ReportPassages
                  key={head.versionId}
                  body={head.body}
                  viewer={accountId}
                  current={() =>
                    !pending.current &&
                    !locked.current &&
                    body.current === base.current &&
                    operations.current() &&
                    operations.can('read')
                  }
                  leaving={(origin) => {
                    place.openEntry = origin;
                  }}
                />
              )}
              <MemoComposer
                key={editor}
                handoff={
                  valid && writable && !blocked && !changing
                    ? {
                        baseVersion: head?.versionId ?? null,
                        draft: textDirty,
                        current: () =>
                          !pending.current &&
                          !locked.current &&
                          body.current === draft &&
                          operations.current() &&
                          operations.can(head ? 'revise' : 'create'),
                      }
                    : null
                }
                editPositionRef={reveal}
                onEditPosition={(value) => {
                  position.current = value;
                }}
                locale={locale}
                value={draft}
                onShortcut={() => {
                  if (pending.current && writable && !blocked) saveWhenReady.current = true;
                  else save();
                }}
                onSnapshotPending={() => {
                  // A later keystroke belongs to a new draft, beyond the shortcut's requested snapshot.
                  saveWhenReady.current = false;
                  pending.current = true;
                  setHit(undefined);
                  setMissed(false);
                  setChanging(true);
                  setConfirm(false);
                }}
                onSnapshotError={() => {
                  pending.current = true;
                  saveWhenReady.current = false;
                  setChanging(true);
                  setConfirm(false);
                }}
                onChange={(value) => {
                  body.current = value;
                  pending.current = false;
                  setDraft(value);
                  setChanging(false);
                  if (saveWhenReady.current) {
                    saveWhenReady.current = false;
                    save();
                  }
                }}
                readOnly={readOnly}
                actions={
                  <>
                    {progress.state === 'saved' && !dirty ? (
                      <span role="status" className="inline-flex items-center gap-1 px-2 text-sm">
                        <Check aria-hidden className="size-4" />
                        {m.knowledge_private_readback_confirmed()}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2 text-sm text-muted-foreground">
                        <LockKeyhole aria-hidden className="size-4" />
                        {m.knowledge_memo_private()}
                      </span>
                    )}
                    <Button
                      className={knowledgeControl + ' aria-disabled:cursor-default aria-disabled:opacity-50'}
                      disabled={!canSave}
                      focusableWhenDisabled
                      onClick={save}
                    >
                      {m.knowledge_memo_save()}
                    </Button>
                  </>
                }
              />
              {listAvailable && head && (
                <div className="sr-only focus-within:not-sr-only max-lg:hidden">
                  <Button type="button" variant="outline" className={knowledgeControl} onClick={showList}>
                    <List aria-hidden />
                    {topic ? m.notes_topic_title() : m.notes_workspace_list()}
                  </Button>
                </div>
              )}
              {!readOnly ? (
                <MemoOrganizationEditor
                  key={`tags-${editor}-${head?.versionId ?? 'new'}`}
                  pause={
                    !paused &&
                    dirty &&
                    !blocked && (
                      <Button
                        className={knowledgeControl + ' ms-auto'}
                        variant="ghost"
                        disabled={changing}
                        onClick={switchDraft}
                      >
                        <Pause aria-hidden />
                        {m.notes_pause_action()}
                      </Button>
                    )
                  }
                  value={organization}
                  reader={tagReader}
                  revision={tagRevision}
                  changed={tagsChanged || pinChanged}
                  disabled={blocked}
                  update={(next) => {
                    setConfirm(false);
                    setOrganization(next);
                  }}
                />
              ) : (
                head && <MemoLabels value={head} />
              )}
              {!paused && !readOnly && dirty && !blocked && (
                <p className="px-2 text-sm text-muted-foreground">{m.notes_pause_limit()}</p>
              )}
              {!paused && !head && !valid && !dirty && !readOnly && progress.state === 'idle' && (
                <p className="hidden px-2 text-sm text-muted-foreground lg:block">{m.notes_workspace_help_save()}</p>
              )}
              {readOnly && (
                <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <LockKeyhole aria-hidden className="size-4" />
                  {m.knowledge_memo_private()}
                </p>
              )}
            </div>
          )}
          {recovered && !blocked && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.notes_workspace_revision_help()}
            </p>
          )}
          {progress.state === 'saving' && <p role="status">{m.knowledge_private_saving()}</p>}
          {((progress.state === 'saved' && dirty) || (checking && progress.review.receipt && textDirty)) && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.knowledge_private_new_edits()}
            </p>
          )}
          {progress.state === 'saved' && (!showing || readOnly) && (
            <p role="status">{m.knowledge_private_readback_confirmed()}</p>
          )}
          {progress.state === 'trashed' && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="status">{m.knowledge_memo_trashed()}</p>
              {undo && operations.can('restore') && (
                <Button
                  className={knowledgeControl}
                  variant="outline"
                  onClick={() =>
                    requestNavigation(() => {
                      reset();
                      void submit({ kind: 'restore', memoId: undo.memoId, expectedVersionId: undo.versionId });
                    })
                  }
                >
                  <RotateCcw aria-hidden />
                  {m.knowledge_memo_restore()}
                </Button>
              )}
            </div>
          )}
          {progress.state === 'unavailable' && <p role="alert">{m.knowledge_private_unavailable()}</p>}
          {progress.state === 'rejected' && <p role="alert">{m.knowledge_memo_rejected()}</p>}
          {progress.state === 'missing' && (
            <div className="space-y-2">
              <p role="alert">{m.knowledge_memo_missing()}</p>
              {head && dirty && operations.can('create') && (
                <>
                  <p className="text-sm text-muted-foreground">{m.notes_workspace_detach_help()}</p>
                  <Button
                    type="button"
                    className={knowledgeControl}
                    disabled={changing}
                    onClick={() => {
                      if (pending.current || !operations.current()) return;
                      delete place.memoId;
                      setResume(undefined);
                      base.current = fromPlainText('');
                      setHead(undefined);
                      setRecovered(false);
                      setProgress({ state: 'idle' });
                      moveFocus();
                    }}
                  >
                    {m.notes_workspace_detach()}
                  </Button>
                </>
              )}
            </div>
          )}
          {progress.state === 'uncertain' && (
            <div className="space-y-2">
              <p role="alert">
                {lifecycle
                  ? m.knowledge_lifecycle_uncertain()
                  : progress.intent.change.kind === 'relation'
                    ? m.notes_links_uncertain()
                    : m.knowledge_private_save_unconfirmed()}
              </p>
              <Button className={knowledgeControl} onClick={() => void submit(progress.intent.change, progress.intent)}>
                {m.knowledge_private_retry_exact()}
              </Button>
            </div>
          )}
          {progress.state === 'reading' && (
            <p role="status">
              {progress.review.receipt ? m.knowledge_private_saved_receipt() : m.knowledge_private_readback()}
            </p>
          )}
          {progress.state === 'failed' && (
            <div className="space-y-2">
              <p role="alert">
                {progress.review.receipt
                  ? m.knowledge_private_readback_failed()
                  : progress.review.conflict
                    ? m.knowledge_private_conflict()
                    : m.knowledge_memo_missing()}
              </p>
              <Button className={knowledgeControl} onClick={() => void read(progress.review)}>
                {m.knowledge_private_reread()}
              </Button>
            </div>
          )}
          {offerCopy && (openCopy || pausedCopy) && (
            <div
              key={editor}
              role="group"
              aria-label={m.notes_visitor_keep()}
              className="flex flex-wrap items-center gap-2"
            >
              <span className="text-sm font-medium">{m.notes_visitor_keep()}</span>
              {openCopy && (
                <MemoDraftCopy
                  side="open"
                  body={draft}
                  organization={organization}
                  current={() => operations.current() && !pending.current && body.current === draft}
                />
              )}
              {pausedCopy && (
                <MemoDraftCopy
                  side="paused"
                  body={pausedCopy.body}
                  organization={pausedCopy.organization}
                  current={operations.current}
                />
              )}
            </div>
          )}
          {progress.state === 'conflict' && (
            <MemoConflict
              key={progress.current.versionId}
              base={head}
              mine={{ body: draft, pinned: organization.pinned, tags: organization.tags }}
              saved={progress.current}
              acknowledged={progress.acknowledged}
              editable={dirty && operations.can('revise')}
              busy={changing}
              locale={locale}
              apply={(next) => {
                if (
                  pending.current ||
                  locked.current ||
                  !operations.current() ||
                  !operations.can('revise') ||
                  body.current !== draft
                )
                  return;
                if (next.body !== draft) replaceBody(next.body);
                base.current = progress.current.body;
                setOrganization({ pinned: next.pinned, tags: next.tags, input: organization.input });
                setHead(progress.current);
                setProgress({ state: 'idle' });
                moveFocus();
              }}
              keep={() => {
                if (pending.current || locked.current || !operations.current() || !operations.can('revise')) return;
                if (!textDirty) replaceBody(progress.current.body);
                else base.current = progress.current.body;
                setOrganization({
                  pinned: !progress.acknowledged && pinChanged ? organization.pinned : progress.current.pinned,
                  tags: !progress.acknowledged && labelsChanged ? organization.tags : progress.current.tags,
                  input: progress.acknowledged ? '' : organization.input,
                });
                setHead(progress.current);
                setProgress({ state: 'idle' });
                moveFocus();
              }}
              useSaved={() =>
                requestNavigation(() => {
                  replaceBody(progress.current.body);
                  setOrganization(organize(progress.current));
                  setHead(progress.current);
                  setProgress({ state: 'idle' });
                  moveFocus();
                })
              }
            />
          )}
          {head && !blocked && (
            <div className="space-y-1 border-t border-border pt-1" key={head.versionId}>
              <MemoLinks
                find={
                  listAvailable && !taskPending && operations.can('read') && operations.can('search')
                    ? findTopic
                    : undefined
                }
                detail={head}
                locale={locale}
                remove={actions && writable ? (remove) => link({ remove }) : undefined}
              />
              <div className="flex flex-wrap items-start gap-1">
                {operations.can('read') && operations.can('search') && (
                  <RelatedMemos
                    operations={operations}
                    head={head}
                    locale={locale}
                    visit={linked}
                    show={setLinked}
                    dirty={dirty}
                    change={connectMemo}
                    follow={(row) => {
                      setLinked(undefined);
                      open(row);
                    }}
                    reload={() => {
                      if (!dirty && !pending.current && !locked.current) {
                        setLinked(undefined);
                        void read({ memoId: head.memoId, links: 'browse' });
                      }
                    }}
                  />
                )}
                {writable && head.links.length < 16 && <LinkSubject add={(add) => link({ add })} disabled={dirty} />}
                {operations.can('history') && (
                  <Button
                    className={knowledgeControl}
                    variant="ghost"
                    ref={historyButton}
                    aria-haspopup="dialog"
                    aria-expanded={history}
                    onClick={() => setHistory(!history)}
                  >
                    <History aria-hidden />
                    {m.knowledge_history_heading()}
                  </Button>
                )}
                {operations.can('trash') && (
                  <Button
                    className={knowledgeControl}
                    variant="ghost"
                    disabled={dirty}
                    ref={trashButton}
                    aria-haspopup="dialog"
                    aria-expanded={confirm}
                    onClick={() => setConfirm(true)}
                  >
                    <Trash2 aria-hidden />
                    {m.knowledge_memo_move()}
                  </Button>
                )}
              </div>
              <ResourceDetailsDialog
                label={m.knowledge_memo_move()}
                triggerRef={trashButton}
                open={!!actions && confirm}
                onOpenChange={setConfirm}
              >
                {confirm && actions && (
                  <div className="space-y-2 py-2">
                    <p>{m.knowledge_memo_confirm()}</p>
                    <Button
                      variant="destructive"
                      className={knowledgeControl}
                      onClick={() =>
                        void submit({ kind: 'trash', memoId: head.memoId, expectedVersionId: head.versionId })
                      }
                    >
                      {m.knowledge_lifecycle_trash_confirm()}
                    </Button>
                    <Button variant="ghost" className={knowledgeControl} onClick={() => setConfirm(false)}>
                      {m.editor_cancel()}
                    </Button>
                  </div>
                )}
              </ResourceDetailsDialog>
              <ResourceDetailsDialog
                label={m.knowledge_history_heading()}
                triggerRef={historyButton}
                open={history}
                onOpenChange={setHistory}
              >
                {history && (
                  <MemoHistory
                    memoId={head.memoId}
                    currentRevisionId={head.revisionId}
                    operations={operations}
                    locale={locale}
                    recover={
                      writable && !dirty
                        ? (old) => {
                            if (pending.current || old.memoId !== head.memoId || !operations.current()) return;
                            replaceBody(old.body);
                            base.current = head.body;
                            setHistory(false);
                            setRecovered(true);
                            setProgress({ state: 'idle' });
                            moveFocus();
                          }
                        : undefined
                    }
                  />
                )}
              </ResourceDetailsDialog>
              {canDevelop && (
                <div className="space-y-1 border-t border-border pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    disabled={dirty || !!paused}
                    onClick={() => {
                      if (!pending.current && !locked.current && body.current === base.current) writeInNotebook(head);
                    }}
                  >
                    <NotebookPen aria-hidden className="size-4" />
                    {m.notes_workspace_develop()}
                  </Button>
                  <p className="text-sm text-muted-foreground">
                    {dirty || paused ? m.notes_workspace_develop_unsaved() : firstPageCopy().develop}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
        {listAvailable && (
          <div
            ref={timelineRef}
            className="min-w-0 lg:sticky lg:top-20 lg:col-start-1 lg:row-start-1 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:border-e lg:border-border lg:pe-4"
          >
            {inTasks ? (
              <MemoTasks
                operations={operations}
                locale={locale}
                revision={refresh + timeline}
                protectedIds={[dirty ? head?.memoId : undefined, paused?.head?.memoId]}
                blocked={switchBlocked || dirty}
                open={open}
                entry={taskEntry}
                changeEntry={setTaskEntry}
                onPending={setTaskPending}
                onSaved={(receipt, created) => {
                  if (created && !place.active.beforeJournal) place.active = firstMemos(place.active.filters);
                  if (
                    receipt.memoId === head?.memoId &&
                    !dirty &&
                    !pending.current &&
                    body.current === base.current &&
                    !blocked
                  )
                    void read({ memoId: receipt.memoId });
                }}
              />
            ) : (
              <MemoRows
                onBrowse={(next) => {
                  if (!topic && list === 'active') setBrowse(next);
                }}
                viewName={selectedView?.name}
                viewButton={
                  allowViews &&
                  savedViews && (
                    <MemoViewButton
                      key={savedViews.access.key}
                      list={savedViews}
                      filters={criteria}
                      choose={switchSection}
                    />
                  )
                }
                topic={topic}
                initial={
                  topic
                    ? firstMemos(list === 'active' && !place.active.beforeJournal ? place.active.filters : {})
                    : place[list]
                }
                taskBlocked={dirty || switchBlocked}
                reviewWeek={
                  operations.can('read') && operations.can('create')
                    ? (date, onTasks) => (
                        <MemoWeekReview
                          onTasks={onTasks}
                          date={date}
                          locale={locale}
                          operations={operations}
                          busy={blocked || dirty || body.current !== base.current}
                          editor={() => focus.current?.querySelector<HTMLElement>('.ProseMirror') ?? false}
                          onDraft={(value) => {
                            if (
                              pending.current ||
                              dirty ||
                              locked.current ||
                              blocked ||
                              body.current !== base.current ||
                              !operations.current()
                            )
                              return false;
                            reset(value);
                            focusEditor();
                            return true;
                          }}
                        />
                      )
                    : undefined
                }
                writeToday={operations.can('create') && !blocked ? (head ? startMemo : focusEditor) : undefined}
                remember={(position) => {
                  if (!topic) place[list] = position;
                }}
                openId={head?.memoId}
                key={topic ? 'topic' + timeline : list === 'active' ? list + timeline : list}
                revision={refresh}
                onRefresh={() => setRefresh((n) => n + 1)}
                locale={locale}
                operations={operations}
                list={{ kind: topic ? 'active' : list }}
                select={(row, hit) => {
                  if ('memoId' in row) open(row, hit);
                }}
                disabled={unresolved || progress.state === 'reading'}
                toggle={() => (topic ? findTopic() : showState(list === 'active' ? 'trashed' : 'active'))}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
