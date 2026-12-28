import type { DocumentNode } from '@rezics/document';
import { revisionAudience } from './revision-audience';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Download, FileClock, FileUp } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { applyWriting, captureWriting, readWriting, reviewWriting, type WritingFile } from './draft-file';
import type { KnowledgePrivateHead } from './private-knowledge';
import { useWritingReview } from './note-autosave';
import { knowledgeControl } from './workspace';

type Writing = Pick<KnowledgePrivateHead, 'title' | 'body'>;
type Props = {
  reviewing?: (value: boolean) => void;
  head: KnowledgePrivateHead;
  draft: Parameters<typeof captureWriting>[1];
  locale: string;
  clean: boolean;
  disabled?: boolean;
  requireUnshared: boolean;
  check: (file: WritingFile, current: () => boolean) => Promise<Writing | 'invalid' | 'changed' | 'unavailable'>;
  apply: (writing: Writing, first: string | undefined, guarded: boolean) => boolean;
};
type Review = { file: WritingFile; rows: ReturnType<typeof reviewWriting> };

// Only admitted text is shown. No document components, links or resource lookups in file review.
function Passage({ parts, run }: { parts: DocumentNode[]; run: number }) {
  return parts.map((part, index) => {
    const has = (type: string) => part.marks?.some((mark) => mark.type === type);
    let words: React.ReactNode = part.text;
    if (has('bold')) words = <strong>{words}</strong>;
    if (has('italic')) words = <em>{words}</em>;
    if (has('code')) words = <code>{words}</code>;
    return (
      <span
        key={index}
        className={index === run ? 'bg-muted underline decoration-dotted underline-offset-4' : undefined}
      >
        {words}
      </span>
    );
  });
}

export function DraftRecovery(props: Props) {
  const options = { locale: props.locale as never };
  const [open, setOpen] = useState(false);
  useWritingReview(open, props.reviewing);
  const opener = useRef<HTMLButtonElement>(null);
  const applied = useRef(false);
  const title = m.noterescue_open({}, options);
  return (
    <>
      <Button
        ref={opener}
        disabled={props.disabled}
        type="button"
        variant="link"
        className={knowledgeControl + ' px-0'}
        aria-haspopup="dialog"
        onClick={() => {
          applied.current = false;
          setOpen(true);
        }}
      >
        <FileClock aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={props.clean ? m.noterescue_choose({}, options) : m.noterescue_private({}, options)}
        closeLabel={m.editor_workbench_close({}, options)}
        className="sm:max-w-2xl"
        finalFocus={() => (applied.current ? false : (opener.current ?? false))}
      >
        {open && (
          <WritingReview
            {...props}
            finish={() => {
              applied.current = true;
              setOpen(false);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function WritingReview({
  head,
  draft,
  clean,
  requireUnshared,
  locale,
  check,
  apply,
  finish,
}: Props & { finish: () => void }) {
  const options = { locale: locale as never };
  const capture = useMemo(
    () => (clean ? null : captureWriting(head, draft, requireUnshared, 'recovery')),
    [clean, head, draft, requireUnshared],
  );
  const contexts = useMemo(() => {
    if (!capture?.file) return;
    return new Map(draft.body.doc.content!.map((block) => [block.attrs?.id, block.content]));
  }, [capture, draft]);
  const [review, setReview] = useState<Review>();
  const [selected, setSelected] = useState(new Set<string>());
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ticket = useRef(0);
  const page = 6;
  useLayoutEffect(
    () => () => {
      ticket.current++;
    },
    [draft, head, clean],
  );
  useLayoutEffect(() => {
    if (review || offset) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [offset, review]);

  function download() {
    if (!capture?.file) return;
    try {
      downloadLocalBlob(new Blob([capture.json], { type: 'application/json' }), 'note-writing-' + Date.now() + '.json');
      setMessage(m.noterescue_requested({}, options));
    } catch {
      setMessage(m.noterescue_blocked({}, options));
    }
  }

  async function verify(input: File | Review) {
    const id = ++ticket.current;
    const current = () => id === ticket.current;
    const applying = 'rows' in input;
    setBusy(true);
    setMessage('');
    if (!applying) setReview(undefined);
    try {
      const file = applying ? input.file : await readWriting(input, head);
      if (!current()) return;
      if (!file) return setMessage(m.noterescue_invalid({}, options));
      const base = await check(file, current);
      if (!current()) return;
      if (typeof base === 'string') {
        if (base !== 'unavailable') setReview(undefined);
        return setMessage(
          base === 'changed'
            ? m.noterescue_changed({}, options)
            : base === 'invalid'
              ? m.noterescue_invalid({}, options)
              : m.noterescue_failed({}, options),
        );
      }
      if (!applying) {
        const rows = reviewWriting(file, base, head);
        setSelected(new Set(rows.filter((row) => row.available && !row.same && !row.conflict).map((row) => row.id)));
        setOffset(0);
        setReview({ file, rows });
        return;
      }
      const writing = applyWriting(file, head, selected, base);
      if (writing && apply(writing, file.edits.find(([key]) => key && selected.has(key))?.[0], !!file.requireUnshared))
        finish();
      else setMessage(m.noterescue_failed({}, options));
    } catch {
      if (current()) setMessage(applying ? m.noterescue_failed({}, options) : m.noterescue_invalid({}, options));
    } finally {
      if (current()) setBusy(false);
    }
  }

  const file = review?.file ?? capture?.file;
  const edits = file?.edits ?? [];
  const visible = edits.slice(offset, offset + page);
  const peers = file ? [file.revisionId, head.revisionId] : [];
  return (
    <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      <div>
        <h3 ref={heading} tabIndex={-1} className="text-base font-medium">
          {head.title}
        </h3>
        <p className="text-muted-foreground">
          {m.revisiondesk_current({}, options)} · {shortenIdentifier(head.revisionId, peers)}
          {file && file.revisionId !== head.revisionId && (
            <>
              {' '}
              / {m.noterescue_base({}, options)} · {shortenIdentifier(file.revisionId, peers)}
            </>
          )}
        </p>
      </div>
      {(requireUnshared || file?.requireUnshared) && <p>{revisionAudience(locale).guard}</p>}
      {capture && (
        <>
          <p>{m.noterescue_scope({}, options)}</p>
          {(!file || capture.partial) && (
            <p role="alert" className="font-medium">
              {file ? m.noterescue_partial({}, options) : m.noterescue_empty({}, options)}
            </p>
          )}
        </>
      )}
      {review && <p>{m.noterescue_review({}, options)}</p>}
      {visible.some(([, text], i) => Array.isArray(text) && (!review || review.rows[offset + i]?.marked)) && (
        <p className="text-muted-foreground">{m.markedrecovery_context({}, options)}</p>
      )}
      {file && (
        <div className="divide-y border-y">
          {visible.map(([id, text], i) => {
            const row = review?.rows[offset + i];
            const marked = row?.marked;
            const proposed = marked?.proposed ?? contexts?.get(id);
            const label = !id
              ? m.knowledge_private_document_title({}, options)
              : row?.position === undefined
                ? m.noterescue_text({ position: offset + i + 1 }, options)
                : row.insert
                  ? row.position === 0
                    ? m.noterescue_first({}, options)
                    : m.noterescue_after({ position: row.position }, options)
                  : m.noterescue_block({ position: row.position }, options);
            return (
              <div key={id} className="space-y-1 py-2">
                {row?.available && !row.same ? (
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 font-medium max-sm:min-h-11">
                    <Checkbox
                      checked={selected.has(id)}
                      disabled={busy}
                      onCheckedChange={(checked) => {
                        const next = new Set(selected);
                        if (checked) next.add(id);
                        else next.delete(id);
                        setSelected(next);
                      }}
                    />
                    {label}
                    {row.conflict && (
                      <span className="text-muted-foreground">{m.noterescue_conflict({}, options)}</span>
                    )}
                  </label>
                ) : (
                  <p className="font-medium">
                    {label}
                    {row && <> · {row.same ? m.noterescue_same({}, options) : m.noterescue_missing({}, options)}</>}
                  </p>
                )}
                {Array.isArray(text) && row && (!marked || row.conflict) && (
                  <p className="text-sm text-muted-foreground">
                    {!marked ? m.markedrecovery_missing({}, options) : m.markedrecovery_conflict({}, options)}
                  </p>
                )}
                <div className="grid min-w-0 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
                  {row && !row.same && (row.saved !== undefined || marked) && (
                    <div className="min-w-0">
                      <p className="text-muted-foreground">{m.revisiondesk_current({}, options)}</p>
                      <p dir="auto" className="whitespace-pre-wrap text-base">
                        {marked ? <Passage parts={marked.current} run={marked.run} /> : row.saved || '—'}
                      </p>
                    </div>
                  )}
                  {(!Array.isArray(text) || proposed) && (
                    <div className="min-w-0">
                      {row && <p className="text-muted-foreground">{m.noterescue_file({}, options)}</p>}
                      <p dir="auto" className="whitespace-pre-wrap text-base">
                        {Array.isArray(text) ? <Passage parts={proposed!} run={text[0]} /> : text || '—'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {edits.length > page && (
        <div className="flex flex-wrap items-center justify-between">
          <Button type="button" variant="outline" disabled={!offset} onClick={() => setOffset(offset - page)}>
            {m.knowledge_backlinks_previous({}, options)}
          </Button>
          {offset + 1}–{Math.min(offset + page, edits.length)} / {edits.length}
          <Button
            type="button"
            variant="outline"
            disabled={offset + page >= edits.length}
            onClick={() => setOffset(offset + page)}
          >
            {m.knowledge_handover_next({}, options)}
          </Button>
        </div>
      )}
      {message && (
        <p role="status" className="font-medium">
          {message}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {clean && (
          <>
            <input
              type="file"
              hidden
              ref={picker}
              accept=".json,application/json"
              onChange={(event) => {
                const input = event.target.files?.[0];
                event.target.value = '';
                if (input) void verify(input);
              }}
            />
            <Button
              type="button"
              variant={review ? 'outline' : 'default'}
              className={knowledgeControl}
              disabled={busy}
              onClick={() => picker.current?.click()}
            >
              <FileUp aria-hidden />
              {m.noterescue_pick({}, options)}
            </Button>
          </>
        )}
        {review && (
          <Button
            type="button"
            className={knowledgeControl}
            disabled={busy || !selected.size}
            onClick={() => void verify(review)}
          >
            {m.noterescue_apply({ count: selected.size }, options)}
          </Button>
        )}
        {busy && <p role="status">{m.noterescue_check({}, options)}</p>}
        {capture?.file && (
          <Button type="button" className={knowledgeControl} onClick={download}>
            <Download aria-hidden />
            {m.noterescue_download({ count: edits.length }, options)}
          </Button>
        )}
      </div>
      {capture?.file && (
        <details>
          <NativeDisclosureSummary className="cursor-pointer py-2 underline">
            {m.noterescue_manual({}, options)}
          </NativeDisclosureSummary>
          <Textarea
            readOnly
            aria-label={m.noterescue_file({}, options)}
            value={capture.json}
            onFocus={(event) => event.target.select()}
          />
        </details>
      )}
    </div>
  );
}
