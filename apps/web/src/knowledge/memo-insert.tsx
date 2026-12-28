import { revisionAudience } from './revision-audience';
import type { DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeft, Check, NotebookPen } from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { KnowledgeAuthoringDestination } from './authoring';
import { KnowledgeDestinationReview } from './authoring-controls';
import { RevisionLocation, type RevisionTarget } from './revision-destination';
import type { MemoCapture, MemoReceipt } from './memo';
import type { useMemoPassage } from './memo-passage';
import type { MemoPosition } from './memo-return';
import { MemoCaptureTimes, memoDate, MemoRows } from './memo-list';
import { savedMemoText, selectedMemoBody } from './memo-selection';
import type { NotebookMemoReader } from './memo-source';
import { useWritingReview } from './note-autosave';
import { knowledgeControl } from './workspace';

type Props = {
  reviewing?: (value: boolean) => void;
  locale: string;
  reader: NotebookMemoReader;
  passage?: ReturnType<typeof useMemoPassage>;

  lastMemoId?: string | undefined;
  checkDestination?: (() => Promise<'shared' | 'location' | 'failed' | undefined>) | undefined;

  draft?: DocumentSnapshot;
  disabled?: boolean;
  insert: (body: DocumentSnapshot, receipt: MemoReceipt) => void | 'draft' | 'large';
  retire: () => void;
} & (
  | { target: RevisionTarget; destination?: never; detail?: never; subjectIds?: never }
  | {
      target?: never;
      destination: KnowledgeAuthoringDestination;
      detail?: string | undefined;
      subjectIds: readonly string[];
    }
);

export function InsertSavedMemo(props: Props) {
  const [open, setOpen] = useState(false);
  useWritingReview(open, props.reviewing);
  const [addedId, setAddedId] = useState<string>();
  const added = !!addedId && props.draft?.doc.content?.at(-1)?.attrs?.id === addedId;
  const [position, remember] = useState<MemoPosition>();
  const opener = useRef<HTMLButtonElement>(null);
  // The editor can temporarily disable the opener while it applies the append.
  const returnAfterAppend = useRef(false);
  useLayoutEffect(() => {
    if (!returnAfterAppend.current || open || props.disabled) return;
    const frame = requestAnimationFrame(() => {
      returnAfterAppend.current = false;
      if (document.activeElement === document.body) opener.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, props.disabled]);
  const title = props.draft
    ? m.knowledge_memo_append_open()
    : props.passage
      ? m.notes_workspace_develop_review()
      : m.knowledge_memo_insert_open();
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant={props.passage ? 'default' : 'outline'}
        title={title}
        className={props.target ? knowledgeControl + ' min-w-11' : knowledgeControl}
        aria-haspopup="dialog"
        disabled={props.disabled}
        onClick={() => {
          if (!props.reader.current()) return;
          setAddedId(undefined);
          setOpen(true);
        }}
      >
        {added ? <Check aria-hidden /> : <NotebookPen aria-hidden />}
        <span className={props.target ? 'max-sm:sr-only' : undefined}>{title}</span>
      </Button>
      {props.draft && (
        <span role="status" className="sr-only text-sm text-muted-foreground md:not-sr-only">
          {added ? m.knowledge_memo_append_added() : ''}
        </span>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={props.draft ? m.knowledge_memo_append_scope() : m.knowledge_memo_insert_scope()}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-xl"
        finalFocus={() => opener.current ?? false}
      >
        {open && (
          <SavedMemoReview
            {...props}
            position={position}
            remember={remember}
            appended={(passage) => {
              returnAfterAppend.current = true;
              setOpen(false);
              const id = passage.doc.content?.at(-1)?.attrs?.id;
              if (typeof id === 'string') setAddedId(id);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function SavedMemoReview({
  reader,
  passage,
  locale,
  destination,
  detail,
  subjectIds,
  insert,
  retire,
  lastMemoId,
  draft,
  target,
  checkDestination,
  position,
  remember,
  appended,
}: Props & {
  position: MemoPosition | undefined;
  remember: (position: MemoPosition) => void;
  appended: (passage: DocumentSnapshot) => void;
}) {
  const [browse, setBrowse] = useState(!passage);
  const [row, setRow] = useState<MemoReceipt | undefined>(passage?.receipt);
  const [stamp, setStamp] = useState<MemoCapture & { savedAt: string }>();
  const [revision, setRevision] = useState(0);
  const [text, setText] = useState('');
  const [selection, setSelection] = useState('');
  const [error, setError] = useState<'stale' | 'unsupported' | 'failed' | 'large' | 'draft' | 'shared' | 'location'>();
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const source = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const returning = useRef(false);

  const openSource = useEffectEvent(() => {
    if (passage) void inspect(passage.receipt);
  });
  useLayoutEffect(() => {
    const ticket = sequence.current;
    if (passage)
      queueMicrotask(() => {
        if (ticket === sequence.current) openSource();
      });
    return () => {
      sequence.current++;
    };
  }, [passage]);
  useLayoutEffect(() => {
    if (row) {
      back.current?.focus();
      back.current?.scrollIntoView({ block: 'nearest' });
    } else if (returning.current) {
      list.current?.focus();
      returning.current = false;
    }
  }, [row]);

  function chooseAgain() {
    sequence.current++;
    if (error === 'stale') setRevision((n) => n + 1);
    returning.current = true;
    setBrowse(true);
    setBusy(false);
    setStamp(undefined);
    setError(undefined);
    setText('');
    setSelection('');
    setRow(undefined);
  }

  // Both reads select the active head. A historical revision can still exist after the memo changes.
  async function inspect(selected: MemoReceipt, confirming = false) {
    const admitted = () => reader.current() && (!passage || passage.at() === 'notebook');
    if (busy || !admitted()) return;
    const ticket = ++sequence.current;
    setBusy(true);
    setError(undefined);
    setRow(selected);
    if (confirming && checkDestination) {
      const issue = await checkDestination().catch(() => 'failed' as const);
      if (ticket !== sequence.current || !admitted()) return;
      if (issue) {
        setBusy(false);
        return setError(issue);
      }
    }
    const response = await reader
      .read({ kind: 'read', memoId: selected.memoId, resolveLinks: false })
      .catch(() => ({ state: 'unavailable' as const }));
    if (ticket !== sequence.current || !admitted()) return;
    setBusy(false);
    if (response.state === 'retired') return retire();
    if (response.state !== 'detail') {
      setStamp(undefined);
      setText('');
      setSelection('');
      return setError(response.state === 'unavailable' ? 'failed' : 'stale');
    }
    const saved = savedMemoText(selected, response.detail);
    if (saved.state !== 'ready' || (confirming && text !== saved.text)) {
      setStamp(undefined);
      setText('');
      setSelection('');
      return setError(saved.state === 'unsupported' ? 'unsupported' : 'stale');
    }
    if (!confirming) {
      const { createdAt, originalCapturedAt, savedAt } = response.detail;
      setStamp({ createdAt, originalCapturedAt, savedAt });
      return setText(saved.text);
    }
    const body = selectedMemoBody(selection);
    if (!body) return setError('large');
    const result = insert(body, selected);
    if (result) return setError(result);
    if (draft) appended(body);
  }

  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div ref={list} tabIndex={-1} hidden={!!row}>
        {browse && (
          <MemoRows
            list={{ kind: 'active' }}
            operations={reader}
            locale={locale}
            revision={revision}
            {...(position && { initial: position })}
            remember={remember}
            select={(item) => {
              if ('memoId' in item) void inspect(item);
            }}
          />
        )}
      </div>
      {row && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <Button ref={back} type="button" variant="ghost" className={knowledgeControl} onClick={chooseAgain}>
              <ArrowLeft aria-hidden />
              {browse ? m.knowledge_memo_insert_back() : m.notes_workspace_develop_other()}
            </Button>
            {stamp && (
              <div className="text-sm text-muted-foreground">
                {stamp.originalCapturedAt ? (
                  <MemoCaptureTimes memo={stamp} locale={locale} />
                ) : stamp.createdAt !== stamp.savedAt ? (
                  <time className="block" dateTime={stamp.createdAt}>
                    {m.notes_export_created({ date: memoDate(stamp.createdAt, locale) })}
                  </time>
                ) : null}
                <time dateTime={stamp.savedAt}>{m.notes_export_saved({ date: memoDate(stamp.savedAt, locale) })}</time>
              </div>
            )}
          </div>
          {text && (
            <>
              {row.memoId === lastMemoId && (
                <p className="text-sm text-muted-foreground">{m.knowledge_memo_append_same()}</p>
              )}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="text-sm font-medium">{m.knowledge_memo_insert_select()}</span>
                  <Button
                    type="button"
                    variant="link"
                    className={knowledgeControl}
                    disabled={busy}
                    onClick={() => {
                      source.current?.setSelectionRange(0, text.length);
                      setSelection(text);
                      setError(undefined);
                    }}
                  >
                    {m.knowledge_memo_insert_all()}
                  </Button>
                </div>
                <Textarea
                  ref={source}
                  dir="auto"
                  readOnly
                  disabled={busy}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={m.knowledge_memo_body()}
                  className="max-h-[28dvh] min-h-24 resize-y overflow-y-auto leading-relaxed"
                  value={text}
                  onKeyDown={(event) => {
                    // In a read-only textarea Chromium can move the caret out of the source on Ctrl+Home.
                    if (
                      (!event.ctrlKey && !event.metaKey) ||
                      event.shiftKey ||
                      (event.key !== 'Home' && event.key !== 'End')
                    )
                      return;
                    event.preventDefault();
                    const field = event.currentTarget;
                    const edge = event.key === 'Home' ? 0 : text.length;
                    field.setSelectionRange(edge, edge);
                    field.scrollTop = edge ? field.scrollHeight : 0;
                    setSelection('');
                    setError(undefined);
                  }}
                  onSelect={({ currentTarget }) => {
                    if (busy) return;
                    setSelection(text.slice(currentTarget.selectionStart, currentTarget.selectionEnd));
                    setError(undefined);
                  }}
                />
              </div>
              {selection && (
                <div className="space-y-1 border-s-2 border-primary ps-3">
                  <h3 className="text-sm font-medium text-muted-foreground">{m.knowledge_memo_insert_preview()}</h3>
                  <p
                    tabIndex={0}
                    dir="auto"
                    className="max-h-[20dvh] overflow-auto whitespace-break-spaces leading-relaxed"
                  >
                    {selection}
                  </p>
                </div>
              )}
              {target ? (
                <RevisionLocation target={target} locale={locale} />
              ) : (
                <KnowledgeDestinationReview
                  locale={locale}
                  destination={destination}
                  detail={detail}
                  subjectIds={subjectIds}
                  showSubject
                />
              )}
              <p className="text-sm">
                {target
                  ? revisionAudience(locale).guard
                  : checkDestination
                    ? m.knowledge_memo_append_access()
                    : m.knowledge_memo_insert_access()}
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium">
              {error === 'shared'
                ? m.knowledge_folder_shared()
                : error === 'location'
                  ? target
                    ? m.knowledge_private_conflict()
                    : m.knowledge_private_structure_changed()
                  : error === 'draft'
                    ? m.knowledge_memo_append_changed()
                    : error === 'stale'
                      ? m.notes_workspace_develop_stale()
                      : error === 'unsupported'
                        ? m.knowledge_memo_insert_unsupported()
                        : error === 'large'
                          ? m.knowledge_memo_insert_large()
                          : m.knowledge_private_unavailable()}
            </p>
          )}
          {busy && (
            <p role="status" className="text-sm">
              {m.knowledge_navigation_preparing()}
            </p>
          )}
          {text ? (
            <Button
              type="button"
              className={knowledgeControl}
              disabled={busy || !selection.trim() || error === 'large'}
              onClick={() => void inspect(row, true)}
            >
              {draft ? m.knowledge_memo_append_confirm() : m.knowledge_memo_insert_confirm()}
            </Button>
          ) : (
            error === 'failed' && (
              <Button type="button" className={knowledgeControl} onClick={() => void inspect(row)}>
                {m.knowledge_navigation_retry()}
              </Button>
            )
          )}
        </>
      )}
    </div>
  );
}
