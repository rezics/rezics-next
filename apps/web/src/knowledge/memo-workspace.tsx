import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { documentText, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import type { ReplyEditorMode } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Check, History, Link2, LockKeyhole, Plus, Trash2 } from 'lucide-react';
import { DocumentBody } from '../document-body';
import { PreferredRichTextEditor } from '../editor/preferred-rich-text-editor';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { searchSubjectChoices } from '../subject/choice-search';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { knowledgeEditorLabels } from './editor-labels';
import { knowledgeControl } from './workspace';
import { memoDate, MemoHistory, MemoLinks, MemoRows } from './memo-list';
import type {
  MemoChange,
  MemoDetail,
  MemoIntent,
  MemoOutcome,
  MemoQuery,
  MemoReceipt,
  MemoResult,
  MemoState,
  MemoSummary,
} from './memo';

export type MemoOperations = {
  current(): boolean;
  can(operation: 'create' | 'read' | 'list' | 'revise' | 'history' | 'trash' | 'restore'): boolean;
  read(request: MemoQuery): Promise<MemoResult>;
  prepare(): Promise<
    { state: 'ready'; binding: Omit<MemoIntent['binding'], 'idempotencyKey'> } | { state: 'retired' | 'unavailable' }
  >;
  write(intent: MemoIntent): Promise<MemoOutcome>;
};

type Review = { memoId: string; receipt?: MemoReceipt; conflict?: boolean };
type Progress =
  | { state: 'idle' | 'saving' | 'rejected' | 'saved' | 'trashed' | 'unavailable' | 'missing' }
  | { state: 'uncertain'; intent: MemoIntent }
  | { state: 'reading' | 'failed'; review: Review }
  | { state: 'conflict'; current: MemoDetail };

function LinkSubject({ add, disabled }: { add: (id: string) => void; disabled: boolean }) {
  const [selected, setSelected] = useState<EntityPickerSubject[]>([]);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className={open ? 'min-w-0 basis-full space-y-2' : 'min-w-0'}>
      <Button
        ref={button}
        variant="ghost"
        className={knowledgeControl}
        disabled={disabled}
        aria-expanded={open}
        onClick={() => {
          setSelected([]);
          setOpen(!open);
        }}
      >
        <Link2 aria-hidden />
        {m.knowledge_memo_link()}
      </Button>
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
                if (selected[0]) add(selected[0].id);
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
                button.current?.focus();
              }}
            >
              {m.editor_cancel()}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function MemoWorkspace({ operations, locale }: { operations: MemoOperations; locale: string }) {
  const [head, setHead] = useState<MemoDetail>();
  const [draft, setDraft] = useState(() => fromPlainText(''));
  const body = useRef(draft);
  const base = useRef(draft);
  const pending = useRef(false);
  const [changing, setChanging] = useState(false);
  const [editor, setEditor] = useState(0);
  const [mode, setMode] = useState<ReplyEditorMode>('quick');
  const [progress, setProgress] = useState<Progress>({ state: 'idle' });
  const [history, setHistory] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [list, setList] = useState<MemoState>('active');
  const [refresh, setRefresh] = useState(0);
  const [timeline, setTimeline] = useState(0);
  const focus = useRef<HTMLDivElement>(null);
  const locked = useRef(false);
  const generation = useRef(0);
  const [lifecycle, setLifecycle] = useState(false);
  const labels = useMemo(knowledgeEditorLabels, [locale]);
  const valid = useMemo(() => Boolean(documentText(draft).trim()), [draft]);
  const dirty = changing || (draft !== base.current && (!!head || valid));
  const unresolved = progress.state === 'saving' || progress.state === 'uncertain';
  const checking = progress.state === 'reading' || progress.state === 'failed';
  const blocked = unresolved || checking || progress.state === 'conflict' || progress.state === 'missing';
  const writable = operations.can(head ? 'revise' : 'create');
  const canSave = writable && valid && dirty && !changing && !blocked;
  const showing = !!head || operations.can('create');
  const current = (visit: number) => visit === generation.current && operations.current();
  const retire = () => {
    generation.current++;
  };
  useLayoutEffect(() => retire, []);
  const { requestNavigation } = useAuthoringDeparture(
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

  function moveFocus() {
    const start = focus.current;
    start?.focus({ preventScroll: true });
    start?.scrollIntoView({ block: 'nearest' });
  }

  function replaceBody(value: DocumentSnapshot) {
    body.current = value;
    base.current = value;
    pending.current = false;
    setChanging(false);
    setDraft(value);
    setEditor((id) => id + 1);
    setMode('quick');
  }

  function reset() {
    retire();
    locked.current = false;
    setLifecycle(false);
    setHead(undefined);
    setHistory(false);
    setConfirm(false);
    replaceBody(fromPlainText(''));
    setProgress({ state: 'idle' });
    moveFocus();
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
      setProgress({ state: 'failed', review });
      return;
    }
    const fresh = result.detail;
    if (
      review.conflict ||
      (review.receipt &&
        (review.receipt.versionId !== fresh.versionId || review.receipt.revisionId !== fresh.revisionId))
    ) {
      setProgress({ state: 'conflict', current: fresh });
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
    setHead(fresh);
    setProgress({ state: review.receipt ? 'saved' : 'idle' });
  }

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
    if (change.kind === 'create') setTimeline((n) => n + 1);
    else setRefresh((n) => n + 1);
    if (change.kind === 'trash') {
      reset();
      setProgress({ state: 'trashed' });
      return;
    }
    if (change.kind === 'create' || change.kind === 'revise') base.current = change.body;
    setList('active');
    if (!operations.can('read')) {
      reset();
      setProgress({ state: 'saved' });
      return;
    }
    await read({ memoId: result.receipt.memoId, receipt: result.receipt });
  }

  function save() {
    if (pending.current || blocked || !writable || body.current === base.current || !documentText(body.current).trim())
      return;
    void submit(
      head
        ? { kind: 'revise', memoId: head.memoId, expectedVersionId: head.versionId, body: body.current }
        : { kind: 'create', body: body.current },
    );
  }
  function link(link: { add: string } | { remove: number }) {
    if (!head || dirty || pending.current || !operations.can('revise')) return;
    void submit({ kind: 'link', memoId: head.memoId, expectedVersionId: head.versionId, link });
  }
  function open(row: MemoSummary) {
    requestNavigation(() => {
      reset();
      if (row.deletedAt) void submit({ kind: 'restore', memoId: row.memoId, expectedVersionId: row.versionId });
      else void read({ memoId: row.memoId });
    });
  }
  const actions = head && !blocked && !dirty;
  const readOnly = !writable || lifecycle || (unresolved && !operations.can('read'));
  const waiting = checking && !progress.review.conflict && (!progress.review.receipt || (!head && !valid && !dirty));
  return (
    <>
      <div ref={focus} tabIndex={-1} className="min-w-0 scroll-mt-20 space-y-3 focus:outline-none">
        {(head ||
          waiting ||
          progress.state === 'missing' ||
          (checking && progress.review.receipt) ||
          progress.state === 'conflict') && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {head && (
              <time dateTime={head.createdAt} className="text-sm text-muted-foreground">
                {memoDate(head.createdAt, locale)}
              </time>
            )}
            <Button variant="outline" className={knowledgeControl} onClick={() => requestNavigation(reset)}>
              <Plus aria-hidden />
              {operations.can('create') ? m.knowledge_memo_new() : m.knowledge_memo_recent()}
            </Button>
          </div>
        )}
        {showing && !waiting && (
          <div className="min-w-0 space-y-1">
            <PreferredRichTextEditor
              key={editor}
              compact
              value={draft}
              labels={labels}
              label={m.knowledge_memo_body()}
              placeholder={m.knowledge_note_placeholder()}
              lang={locale}
              replyControls={{
                mode,
                onModeChange: setMode,
                fullEditor: m.thread_reply_full_editor(),
                quickReply: m.knowledge_memo_compact(),
              }}
              onSnapshotPending={() => {
                pending.current = true;
                setChanging(true);
                setConfirm(false);
              }}
              onSnapshotError={() => {
                pending.current = true;
                setChanging(true);
                setConfirm(false);
              }}
              onChange={(value) => {
                body.current = value;
                pending.current = false;
                setDraft(value);
                setChanging(false);
              }}
              onSave={save}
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
                  <Button className={knowledgeControl} disabled={!canSave} onClick={save}>
                    {m.knowledge_memo_save()}
                  </Button>
                </>
              }
            />
            {readOnly && (
              <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <LockKeyhole aria-hidden className="size-4" />
                {m.knowledge_memo_private()}
              </p>
            )}
          </div>
        )}
        {progress.state === 'saving' && <p role="status">{m.knowledge_private_saving()}</p>}
        {(progress.state === 'saved' || (checking && progress.review.receipt)) && dirty && (
          <p role="status" className="text-sm text-muted-foreground">
            {m.knowledge_private_new_edits()}
          </p>
        )}
        {progress.state === 'saved' && (!showing || readOnly) && (
          <p role="status">{m.knowledge_private_readback_confirmed()}</p>
        )}
        {progress.state === 'trashed' && <p role="status">{m.knowledge_memo_trashed()}</p>}
        {progress.state === 'unavailable' && <p role="alert">{m.knowledge_private_unavailable()}</p>}
        {progress.state === 'rejected' && <p role="alert">{m.knowledge_memo_rejected()}</p>}
        {progress.state === 'missing' && <p role="alert">{m.knowledge_memo_missing()}</p>}
        {progress.state === 'uncertain' && (
          <div className="space-y-2">
            <p role="alert">{lifecycle ? m.knowledge_lifecycle_uncertain() : m.knowledge_private_save_unconfirmed()}</p>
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
        {progress.state === 'conflict' && (
          <section className="space-y-3 border-t border-border pt-3">
            <p role="alert">{m.knowledge_private_conflict()}</p>
            <h2 className="font-semibold">
              {m.knowledge_private_native_version()} · {memoDate(progress.current.savedAt, locale)}
            </h2>
            <DocumentBody document={progress.current.body} locale={locale} />
            <MemoLinks detail={progress.current} locale={locale} />
            <p className="text-sm">{m.knowledge_private_draft_retained()}</p>
            <div className="flex flex-wrap gap-2">
              {operations.can('revise') && (
                <Button
                  className={knowledgeControl}
                  onClick={() => {
                    base.current = progress.current.body;
                    setHead(progress.current);
                    setProgress({ state: 'idle' });
                  }}
                >
                  {m.knowledge_memo_keep()}
                </Button>
              )}
              <Button
                className={knowledgeControl}
                variant="outline"
                onClick={() =>
                  requestNavigation(() => {
                    replaceBody(progress.current.body);
                    setHead(progress.current);
                    setProgress({ state: 'idle' });
                  })
                }
              >
                {m.knowledge_memo_use_saved()}
              </Button>
            </div>
          </section>
        )}
        {head && !blocked && (
          <div className="space-y-1 border-t border-border pt-1" key={head.versionId}>
            <MemoLinks
              detail={head}
              locale={locale}
              remove={actions && writable ? (remove) => link({ remove }) : undefined}
            />
            <div className="flex flex-wrap items-start gap-1">
              {writable && head.links.length < 16 && <LinkSubject add={(add) => link({ add })} disabled={dirty} />}
              {operations.can('history') && (
                <Button
                  className={knowledgeControl}
                  variant="ghost"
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
                  onClick={() => setConfirm(!confirm)}
                >
                  <Trash2 aria-hidden />
                  {m.knowledge_memo_move()}
                </Button>
              )}
            </div>
            {confirm && actions && (
              <div className="space-y-2 py-2">
                <p>{m.knowledge_memo_confirm()}</p>
                <Button
                  variant="destructive"
                  className={knowledgeControl}
                  onClick={() => void submit({ kind: 'trash', memoId: head.memoId, expectedVersionId: head.versionId })}
                >
                  {m.knowledge_lifecycle_trash_confirm()}
                </Button>
                <Button variant="ghost" className={knowledgeControl} onClick={() => setConfirm(false)}>
                  {m.editor_cancel()}
                </Button>
              </div>
            )}
            {history && <MemoHistory memoId={head.memoId} operations={operations} locale={locale} />}
          </div>
        )}
      </div>
      {operations.can('list') && (
        <MemoRows
          key={list + timeline}
          revision={refresh}
          locale={locale}
          operations={operations}
          list={{ kind: list }}
          select={(row) => {
            if ('memoId' in row) open(row);
          }}
          disabled={unresolved || progress.state === 'reading'}
          toggle={() => setList(list === 'active' ? 'trashed' : 'active')}
        />
      )}
    </>
  );
}
