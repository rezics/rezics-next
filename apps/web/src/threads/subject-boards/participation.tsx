import type { SubjectBoard } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Redo2, Undo2 } from 'lucide-react';
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../authoring-departure';
import { DraftComparison } from './compare';
import { BoardLayout } from './layout';
import { boardNames, reuseBoard } from './model';
import { Preview } from './preview';
import { usePreviews } from './preview-scope';

/** Keep this answer out of the page's list of published boards and the live editor until explicitly added. */
export function PersonalRanking({
  original,
  add,
  opener,
  close,
}: {
  original: SubjectBoard;
  add: (draft: SubjectBoard) => boolean;
  opener: RefObject<HTMLButtonElement | null>;
  close: () => void;
}) {
  const [initial] = useState(() => reuseBoard(original, true));
  const [draft, setDraft] = useState(initial);
  const [selected, select] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    toggle.current?.focus({ preventScroll: true });
  }, [review]);
  const [open, setOpen] = useState(true);
  const added = useRef(false);
  const undo = useRef<SubjectBoard[]>([]);
  const redo = useRef<SubjectBoard[]>([]);
  const leave = useAuthoringDeparture(draft !== initial, false, 'ranking', () => setOpen(false), undefined, undefined, {
    title: m.thread_authoring_leave_title(),
    unsaved: m.thread_authoring_leave_unsaved(),
    pending: m.thread_authoring_leave_pending(),
    discardTitle: m.board_preview_discard(),
    discardAction: m.board_preview_leave(),
  });
  const ids = draft.items.flatMap((item) => (item.subjectId ? [item.subjectId] : []));
  const records = usePreviews(ids);

  function change(next: SubjectBoard) {
    undo.current.push(draft);
    if (undo.current.length > 50) undo.current.shift();
    redo.current = [];
    setDraft(next);
  }
  function step(from: SubjectBoard[], to: SubjectBoard[]) {
    const previous = from.pop();
    if (!previous) return;
    to.push(draft);
    select([]);
    setDraft(previous);
  }
  function apply() {
    if (added.current) return;
    if (!add(draft)) return setFailed(true);
    added.current = true;
    leave.release();
    setOpen(false);
  }

  return (
    <ResponsiveDialog
      open={open}
      title={original.title.trim() || boardNames()[original.kind]}
      description={m.board_rerank_private()}
      closeLabel={m.post_sections_close()}
      className="sm:max-w-3xl"
      finalFocus={() => (added.current ? false : (opener.current ?? false))}
      onOpenChange={(next) => {
        if (!next) leave.requestDiscard(() => setOpen(false));
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <div className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {review ? (
            <>
              <Button
                ref={toggle}
                type="button"
                className="ui-control"
                variant="outline"
                onClick={() => {
                  setFailed(false);
                  setReview(false);
                }}
              >
                {m.board_rerank_edit()}
              </Button>
              <Button type="button" className="ui-control ms-auto" onClick={apply}>
                {m.board_rerank_add()}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-touch-target"
                aria-label={m.editor_undo()}
                disabled={!undo.current.length}
                onClick={() => step(undo.current, redo.current)}
              >
                <Undo2 aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-touch-target"
                aria-label={m.editor_redo()}
                disabled={!redo.current.length}
                onClick={() => step(redo.current, undo.current)}
              >
                <Redo2 aria-hidden />
              </Button>
              <Button ref={toggle} type="button" className="ui-control ms-auto" onClick={() => setReview(true)}>
                {m.board_rerank_compare()}
              </Button>
            </>
          )}
        </div>
        {failed ? (
          <p role="alert" className="text-sm">
            {m.board_rerank_failed()}
          </p>
        ) : null}
        {review ? (
          <DraftComparison original={original} draft={draft} />
        ) : (
          <>
            {ids.some(records.error) ? (
              <Button
                className="ui-control justify-self-start"
                type="button"
                variant="outline"
                onClick={() => records.retry()}
              >
                {m.document_image_retry()}
              </Button>
            ) : null}
            <div className="max-h-[52dvh] min-w-0 overflow-auto overscroll-contain">
              <BoardLayout
                board={draft}
                onChange={change}
                placementOnly
                selected={selected}
                onSelect={select}
                itemName={(item) => item.label || records.get(item.subjectId)?.title || ''}
                renderItem={(entry) => (
                  <Preview
                    entry={entry}
                    record={records.get(entry.subjectId)}
                    placement={draft.kind}
                    defaults={draft.style}
                  />
                )}
              />
            </div>
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
