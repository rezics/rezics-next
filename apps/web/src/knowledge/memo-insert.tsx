import type { DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeft, NotebookPen } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { KnowledgeAuthoringDestination } from './authoring';
import { KnowledgeDestinationReview } from './authoring-controls';
import type { MemoSummary } from './memo';
import { MemoCaptureTimes, memoDate, MemoRows } from './memo-list';
import { savedMemoText, selectedMemoBody } from './memo-selection';
import type { NotebookMemoReader } from './memo-source';
import { knowledgeControl } from './workspace';

type Props = {
  locale: string;
  reader: NotebookMemoReader;
  destination: KnowledgeAuthoringDestination;
  detail?: string | undefined;
  subjectIds: readonly string[];
  insert: (body: DocumentSnapshot) => void;
  retire: () => void;
};

export function InsertSavedMemo(props: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant="outline"
        className={knowledgeControl}
        aria-haspopup="dialog"
        onClick={() => {
          if (props.reader.current()) setOpen(true);
        }}
      >
        <NotebookPen aria-hidden />
        {m.knowledge_memo_insert_open()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.knowledge_memo_insert_open()}
        description={m.knowledge_memo_insert_scope()}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-xl"
        finalFocus={() => opener.current ?? false}
      >
        {open && <SavedMemoReview {...props} />}
      </ResponsiveDialog>
    </>
  );
}

function SavedMemoReview({ reader, locale, destination, detail, subjectIds, insert, retire }: Props) {
  const [row, setRow] = useState<MemoSummary>();
  const [revision, setRevision] = useState(0);
  const [text, setText] = useState('');
  const [selection, setSelection] = useState('');
  const [error, setError] = useState<'stale' | 'unsupported' | 'failed' | 'large'>();
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const source = useRef<HTMLTextAreaElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const returning = useRef(false);

  useLayoutEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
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
    setBusy(false);
    setError(undefined);
    setText('');
    setSelection('');
    setRow(undefined);
  }

  // Both reads select the active head. A historical revision can still exist after the memo changes.
  async function inspect(selected: MemoSummary, confirming = false) {
    if (busy || !reader.current()) return;
    const ticket = ++sequence.current;
    setBusy(true);
    setError(undefined);
    setRow(selected);
    const response = await reader
      .read({ kind: 'read', memoId: selected.memoId, resolveLinks: false })
      .catch(() => ({ state: 'unavailable' as const }));
    if (ticket !== sequence.current || !reader.current()) return;
    setBusy(false);
    if (response.state === 'retired') return retire();
    if (response.state !== 'detail') {
      if (response.state === 'unavailable') return setError('failed');
      setText('');
      setSelection('');
      return setError('stale');
    }
    const saved = savedMemoText(selected, response.detail);
    if (saved.state !== 'ready' || (confirming && text !== saved.text)) {
      setText('');
      setSelection('');
      return setError(saved.state === 'unsupported' ? 'unsupported' : 'stale');
    }
    if (!confirming) return setText(saved.text);
    const body = selectedMemoBody(selection);
    if (!body) return setError('large');
    insert(body);
  }

  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div ref={list} tabIndex={-1} hidden={!!row}>
        <MemoRows
          list={{ kind: 'active' }}
          operations={reader}
          locale={locale}
          revision={revision}
          select={(item) => {
            if ('memoId' in item) void inspect(item);
          }}
        />
      </div>
      {row && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <Button ref={back} type="button" variant="ghost" className={knowledgeControl} onClick={chooseAgain}>
              <ArrowLeft aria-hidden />
              {m.knowledge_memo_insert_back()}
            </Button>
            <div className="text-sm text-muted-foreground">
              {row.originalCapturedAt && <MemoCaptureTimes memo={row} locale={locale} />}
              <time dateTime={row.savedAt}>{m.notes_export_saved({ date: memoDate(row.savedAt, locale) })}</time>
            </div>
          </div>
          {text && (
            <>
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
              <KnowledgeDestinationReview
                locale={locale}
                destination={destination}
                detail={detail}
                subjectIds={subjectIds}
                showSubject
              />
              <p className="text-sm">{m.knowledge_memo_insert_access()}</p>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium">
              {error === 'stale'
                ? m.knowledge_memo_stale()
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
              {m.knowledge_memo_insert_confirm()}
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
