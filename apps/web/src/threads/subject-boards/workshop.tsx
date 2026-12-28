import { useRef, useState } from 'react';
import { boardItemLimit, isSubjectBoard, type SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { CopyPlus, Plus, Redo2, Settings2, Undo2 } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../authoring-departure';
import { BoardLayout } from './layout';
import { boardNames } from './model';
import { AddItems } from './picker';
import { Preview } from './preview';
import { styleChange } from './preview-model';
import { usePreviews, type PreviewUploader } from './preview-scope';
import { actionSize, Settings, useBoardUpload } from './settings';

export const panel = 'max-h-[90dvh] overflow-auto overscroll-contain rounded-2xl p-4 sm:max-w-xl sm:p-5';

export function useRankDeparture(unsaved: boolean | (() => boolean), pending = false) {
  return useAuthoringDeparture(unsaved, pending, 'rank', undefined, undefined, undefined, {
    title: m.board_preview_discard(),
    unsaved: m.rank_leave(),
    pending: m.thread_authoring_leave_pending(),
  });
}

/** One bounded history for both the Post dialog and the full-page board. */
export function useBoardEditor(initial: SubjectBoard, upload?: PreviewUploader) {
  const [board, setBoard] = useState(initial);
  const [selected, select] = useState<readonly string[]>([]);
  const [error, setError] = useState(false);
  const undo = useRef<SubjectBoard[]>([]);
  const redo = useRef<SubjectBoard[]>([]);
  const files = useBoardUpload(upload);
  const latest = useRef(board);
  latest.current = board;
  function change(next: SubjectBoard) {
    if (next === latest.current) return;
    undo.current.push(latest.current);
    if (undo.current.length > 50) undo.current.shift();
    redo.current = [];
    setBoard(next);
    setError(false);
  }
  function history(from: SubjectBoard[], to: SubjectBoard[]) {
    const next = from.pop();
    if (!next) return;
    to.push(board);
    setBoard(next);
    select([]);
    setError(false);
  }
  const valid = isSubjectBoard(board);

  return {
    board,
    selected,
    select,
    valid,
    files,
    change,
    latest,
    error,
    setError,
    undo: undo.current.length ? () => history(undo.current, redo.current) : undefined,
    redo: redo.current.length ? () => history(redo.current, undo.current) : undefined,
  };
}
type Editor = ReturnType<typeof useBoardEditor>;

export function BoardHistory({ editor: { undo, redo } }: { editor: Editor }) {
  return (
    <>
      <Button
        className="ui-touch-target"
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={m.editor_undo()}
        disabled={!undo}
        onClick={undo}
      >
        <Undo2 />
      </Button>
      <Button
        className="ui-touch-target"
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={m.editor_redo()}
        disabled={!redo}
        onClick={redo}
      >
        <Redo2 />
      </Button>
    </>
  );
}

export function BoardFields({
  editor,
  remove,
  standalone = false,
}: {
  editor: Editor;
  remove?: (() => boolean) | undefined;
  standalone?: boolean;
}) {
  const { board, selected, select, valid, files, change, latest, error, setError } = editor;
  const [adding, add] = useState<number | null>(null);
  const layout = useRef<HTMLDivElement>(null);
  const addedKey = useRef<string | undefined>(undefined);
  const [settings, configure] = useState<'all' | 'selected' | null>(null);
  const ids = board.items.flatMap((i) => (i.subjectId ? [i.subjectId] : []));
  const records = usePreviews(ids);
  const keys = new Set(selected);
  const selection = board.items.filter((item) => keys.has(item.key));
  const single = selection.length === 1 ? selection[0] : undefined;
  const full = board.items.length >= boardItemLimit;
  const all = settings === 'all';
  const sample = all ? board.items[0] : selection[0];
  const base = all ? board.style : (sample?.style ?? {});

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b pb-2">
        {!standalone || !selection.length ? (
          <>
            <Button
              type="button"
              size="sm"
              className={actionSize}
              variant={standalone ? 'default' : 'outline'}
              disabled={full}
              onClick={() => add(board.kind === 'ranking' ? 0 : -1)}
            >
              <Plus aria-hidden />
              {standalone ? m.rank_add_records() : m.board_preview_items()}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              title={m.board_preview_defaults()}
              className={standalone ? 'ui-control-sm max-sm:size-11 max-sm:p-0' : actionSize}
              onClick={() => configure('all')}
            >
              <Settings2 aria-hidden />
              <span className={standalone ? 'max-sm:sr-only' : undefined}>{m.board_preview_defaults()}</span>
            </Button>
          </>
        ) : null}
        {selection.length ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className={actionSize}
            onClick={() => configure('selected')}
          >
            {m.board_preview_selection({ count: selection.length })}
          </Button>
        ) : null}
        {single && !full ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            title={m.curation_puck_duplicate()}
            className={standalone ? 'ui-control-sm max-sm:size-11 max-sm:p-0' : actionSize}
            onClick={() => {
              const duplicate = { ...single, key: crypto.randomUUID() };
              change({ ...board, items: [...board.items, duplicate] });
              select([duplicate.key]);
            }}
          >
            <CopyPlus aria-hidden />
            <span className={standalone ? 'max-sm:sr-only' : undefined}>{m.curation_puck_duplicate()}</span>
          </Button>
        ) : null}
        {standalone ? (
          <div className="ms-auto flex">
            <BoardHistory editor={editor} />
          </div>
        ) : null}
        {remove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={actionSize + ' ms-auto text-destructive'}
            onClick={() => {
              if (!remove()) setError(true);
            }}
          >
            {m.library_remove()}
          </Button>
        ) : null}
      </div>
      {error || !valid ? <p role="alert">{m.authored_preview_unavailable()}</p> : null}
      {ids.some(records.error) ? (
        <Button className="ui-control" type="button" variant="outline" onClick={() => records.retry()}>
          {m.document_image_retry()}
        </Button>
      ) : null}
      {files.busy ? (
        <span role="status">{m.editor_uploading()}</span>
      ) : files.failed ? (
        <span role="alert">{m.board_preview_upload_failed()}</span>
      ) : null}

      <div ref={layout} className={standalone ? 'min-w-0' : 'min-h-0 overflow-auto overscroll-contain p-1'}>
        <BoardLayout
          standalone={standalone}
          board={board}
          onChange={change}
          selected={selected}
          onSelect={select}
          onAdd={add}
          onImage={
            !files.enabled || files.busy
              ? undefined
              : (target, file) =>
                  void files.attach(file, (upload) => {
                    const current = latest.current;
                    if (!current.items.some((i) => i.key === target.key && i.style === target.style)) return;
                    change({
                      ...current,
                      items: current.items.map((i) =>
                        i.key === target.key
                          ? {
                              ...i,
                              style: styleChange(i.style ?? {}, {
                                artworkStatement: undefined,
                                upload,
                                x: undefined,
                                y: undefined,
                                zoom: undefined,
                                ...((i.style?.mode ?? current.style.mode) === 'text' ? { mode: 'tile' } : {}),
                              }),
                            }
                          : i,
                      ),
                    });
                  })
          }
          itemName={(i) => i.label || records.get(i.subjectId)?.title || ''}
          renderItem={(entry) => (
            <Preview
              entry={entry}
              record={records.get(entry.subjectId)}
              placement={board.kind}
              defaults={board.style}
              localImage={files.image(entry.style?.upload)}
            />
          )}
        />
      </div>
      {adding !== null ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !files.busy) add(null);
          }}
        >
          <DialogContent
            showCloseButton={!files.busy}
            className={panel}
            finalFocus={() => {
              const key = addedKey.current;
              addedKey.current = undefined;
              if (!key) return;
              const item = layout.current?.querySelector<HTMLButtonElement>(
                '[data-board-key="' + CSS.escape(key) + '"] > button[aria-pressed]',
              );
              item?.scrollIntoView({ block: 'center' });
              return item ?? undefined;
            }}
          >
            <DialogTitle className="pe-8">{m.board_preview_items()}</DialogTitle>
            <AddItems
              files={files}
              cell={adding}
              remaining={boardItemLimit - board.items.length}
              onAdd={(items) => {
                if (board !== latest.current || board.items.length + items.length > boardItemLimit) {
                  setError(true);
                  add(null);
                  return;
                }
                addedKey.current = items[0]?.key;
                change({ ...board, items: [...board.items, ...items] });
                add(null);
                select([]);
              }}
            />
          </DialogContent>
        </Dialog>
      ) : null}
      {settings ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !files.busy && valid) configure(null);
          }}
        >
          <DialogContent showCloseButton={!files.busy && valid} className={panel}>
            <DialogTitle className="pe-8">
              {all ? m.board_preview_defaults() : m.board_preview_selection({ count: selection.length })}
            </DialogTitle>
            <Settings
              files={files}
              style={base}
              entry={sample}
              placement={board.kind}
              defaults={all ? {} : board.style}
              record={records.get(sample?.subjectId)}
              {...(all ? { gap: board.gap, onGap: (gap: number) => change({ ...board, gap }) } : {})}
              changeEntry={
                !all && single
                  ? (entry) =>
                      change({ ...board, items: board.items.map((i) => (i === single ? { ...i, ...entry } : i)) })
                  : undefined
              }
              reset={() =>
                change(
                  all
                    ? { ...board, style: {}, gap: 8 }
                    : {
                        ...board,
                        items: board.items.map((i) =>
                          keys.has(i.key)
                            ? { ...i, style: !i.subjectId && i.style?.upload ? { upload: i.style.upload } : {} }
                            : i,
                        ),
                      },
                )
              }
              patch={(patch) =>
                change(
                  all
                    ? { ...board, style: styleChange(board.style, patch) }
                    : {
                        ...board,
                        items: board.items.map((i) =>
                          keys.has(i.key) && (i.subjectId || !('role' in patch))
                            ? { ...i, style: styleChange(i.style ?? {}, patch) }
                            : i,
                        ),
                      },
                )
              }
            />
            {!valid ? <p role="alert">{m.board_preview_required()}</p> : null}
            <Button
              className="ui-control"
              type="button"
              disabled={!valid || files.busy}
              onClick={() => configure(null)}
            >
              {m.library_selection_review_close()}
            </Button>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
export function Workshop({
  initial,
  fromRank = false,
  upload,
  save,
  cancel,
  remove,
}: {
  initial: SubjectBoard;
  fromRank?: boolean;
  upload: PreviewUploader;
  save: (board: SubjectBoard) => boolean;
  cancel: () => void;
  remove?: (() => boolean) | undefined;
}) {
  const editor = useBoardEditor(initial, upload);
  const { board, valid, files, setError } = editor;
  const [dismiss, setDismiss] = useState(false);
  // The ordinary discussion draft cannot protect the offered board until Apply has inserted it.
  useRankDeparture(fromRank && (board !== initial || initial.items.length > 0), files.busy);
  function close() {
    if (fromRank || board !== initial) setDismiss(true);
    else cancel();
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !files.busy) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[94dvh] min-w-0 flex-col gap-2 rounded-2xl p-3 sm:max-w-5xl sm:p-5"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="me-auto">{boardNames()[board.kind]}</DialogTitle>
          <BoardHistory editor={editor} />
          <Button type="button" size="sm" variant="ghost" className={actionSize} onClick={close}>
            {m.action_cancel()}
          </Button>
          <Button
            type="button"
            size="sm"
            className={actionSize}
            disabled={files.busy || !valid}
            onClick={() => {
              if (!save(board)) setError(true);
              else for (const item of board.items) files.retain(item.style?.upload);
            }}
          >
            {m.editor_apply()}
          </Button>
        </div>
        {fromRank ? <p className="text-sm text-muted-foreground">{m.rank_insert_help()}</p> : null}
        <BoardFields editor={editor} remove={remove} />
        {dismiss ? (
          <Dialog open onOpenChange={(open) => setDismiss(open)}>
            <DialogContent className={panel}>
              <DialogTitle className="pe-8">{m.board_preview_discard()}</DialogTitle>
              <div className="flex justify-end gap-2">
                <Button className="ui-control" type="button" variant="outline" onClick={() => setDismiss(false)}>
                  {m.action_cancel()}
                </Button>
                <Button className="ui-control" type="button" variant="destructive" onClick={cancel}>
                  {m.board_preview_leave()}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
