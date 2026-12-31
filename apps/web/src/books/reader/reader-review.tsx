import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NotebookPen, Undo2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useReadingMemo, type ReadingSection } from '../../knowledge/report-memo';
import { m } from '../../paraglide/messages.js';
import { browserPublicOrigin } from '../../shell/origin';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import type { ReaderAccess } from './native-reader-selection';
import { readerLinks, type ReaderAnswer, type ReaderSelection } from './reader-selection';
import type { BookChapterPage } from './source';

type Props = {
  answer: ReaderAnswer;
  label: string;
  href: string;
  page: BookChapterPage;
  selection: ReaderSelection;
  viewer: string | null;
  dismiss: RefObject<(() => void) | null>;
  close: () => void;
  check: (signal: AbortSignal) => Promise<ReaderAccess>;
  changed: () => void;
  again: () => void;
};

const control = 'ui-touch-target h-auto min-h-10 whitespace-normal';

export function ReaderReview({
  answer,
  selection,
  label,
  href,
  page,
  viewer,
  dismiss,
  close,
  check,
  changed,
  again,
}: Props) {
  const [links, setLinks] = useState<ReadingSection['links']>();
  const [draft, edit] = useState<{ title: string; comment: string }>();
  const [notice, report] = useState('');
  const [busy, wait] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const proposal = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const saved = useRef<HTMLParagraphElement>(null);
  const title = draft?.title ?? '';
  const comment = draft?.comment ?? '';
  const memo = useReadingMemo(viewer, title, links && [{ links, comment }], undefined);
  const locked = busy || !!memo?.retry;
  const dirty = !!draft && !memo?.saved;
  const { requestDiscard } = useAuthoringDeparture(dirty, locked, 'reader-memo', close);
  useLayoutEffect(() => {
    dismiss.current = dirty
      ? () => {
          if (!operation.current) requestDiscard(close);
        }
      : null;
    return () => {
      dismiss.current = null;
    };
  }, [dirty, requestDiscard, close, dismiss]);
  useLayoutEffect(() => () => operation.current?.abort(), []);
  const editing = !!draft;
  useLayoutEffect(() => {
    if (memo?.saved) saved.current?.focus();
    else if (editing) editor.current?.focus();
  }, [editing, memo?.saved]);

  async function begin() {
    if (operation.current || !memo) return;
    if (!selection.range()) return changed();
    const controller = new AbortController();
    operation.current = controller;
    report('');
    try {
      const next = await readerLinks(
        selection,
        answer,
        new URL(href, browserPublicOrigin()).href,
        page.title + ' · ' + label,
      );
      if (controller.signal.aborted) return;
      if (!selection.range()) return changed();
      setLinks(next);
      edit({ title: page.title.length <= 160 ? page.title : label, comment: answer.answer });
    } catch {
      if (!controller.signal.aborted) report(m.knowledge_private_unavailable());
    } finally {
      operation.current = null;
    }
  }

  async function save() {
    if (operation.current || !memo || !title.trim() || !comment.trim() || !links) return;
    const controller = new AbortController();
    operation.current = controller;
    wait(true);
    report('');
    try {
      const result = await check(controller.signal);
      if (controller.signal.aborted) return;
      if (result === 'withheld') return changed();
      if (result === 'unavailable') return report(m.ai_handoff_reader_interrupted());
      const message = await memo.save(controller.signal, () => !!selection.range());
      if (controller.signal.aborted) return;
      if (!selection.range()) return changed();
      report(message);
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) wait(false);
    }
  }

  if (memo?.saved)
    return (
      <div className="grid justify-items-start gap-2">
        <p role="status" ref={saved} tabIndex={-1}>
          {m.notes_import_saved()} · <bdi>{title}</bdi>
        </p>
        {memo.open && (
          <Button className={control} onClick={() => void memo.open?.()}>
            {m.library_report_memo_open()}
          </Button>
        )}
      </div>
    );

  return (
    <div className="grid min-w-0 gap-3" aria-busy={busy}>
      {draft ? (
        <>
          <label className="grid min-w-0 gap-1 font-medium">
            {m.library_report_memo_title()}
            <Input
              value={title}
              maxLength={160}
              autoComplete="off"
              dir="auto"
              readOnly={locked}
              onChange={(event) => edit({ ...draft, title: event.target.value })}
            />
          </label>
          <label className="grid min-w-0 gap-1 font-medium">
            {m.ai_handoff_reader_draft()}
            <Textarea
              ref={editor}
              className="max-h-48 min-h-24 font-normal"
              value={comment}
              maxLength={1200}
              autoComplete="off"
              dir="auto"
              readOnly={locked}
              onChange={(event) => edit({ ...draft, comment: event.target.value })}
            />
          </label>
          <p className="text-muted-foreground">{m.ai_handoff_reader_save()}</p>
          {!memo && <p role="alert">{m.knowledge_private_unavailable()}</p>}
        </>
      ) : (
        <div className="grid gap-1.5">
          <h3 className="font-medium">{m.ai_handoff_reader_answer()}</h3>
          <p dir="auto" className="leading-relaxed">
            {answer.answer}
          </p>
        </div>
      )}
      {notice && <p role="alert">{notice}</p>}
      <div className="flex flex-wrap gap-2">
        {draft ? (
          <>
            {memo && (
              <Button
                className={control}
                disabled={busy || !title.trim() || !comment.trim()}
                onClick={() => void save()}
              >
                {memo.retry ? m.knowledge_private_retry_save() : m.library_report_memo_save()}
              </Button>
            )}
            {!locked && (
              <Button
                className={control}
                variant="outline"
                onClick={() => {
                  report('');
                  edit(undefined);
                  requestAnimationFrame(() => proposal.current?.focus());
                }}
              >
                <Undo2 aria-hidden />
                {m.editor_undo()}
              </Button>
            )}
          </>
        ) : (
          <>
            {memo && (
              <Button className={control} ref={proposal} onClick={() => void begin()}>
                <NotebookPen aria-hidden />
                {m.ai_handoff_reader_use()}
              </Button>
            )}
            <Button className={control} variant="outline" onClick={again}>
              {m.ai_handoff_again()}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
