import type { SubjectBoard } from '@rezics/document';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { FolderOpen, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { boardNames, importBoardFile } from './model';
import type { Answer } from './challenge-answer';
import { deviceBoards, savedBoardLimit, type SavedBoard } from './rank-storage';

const panel = 'max-h-[88dvh] overflow-auto overscroll-contain sm:max-w-lg';

export function BoardFile({
  onOpen,
  answers = false,
  compact = false,
  label = m.rank_open_file(),
  validate,
}: {
  onOpen: (board: SubjectBoard, filename: string, answer: Answer | undefined) => void;
  answers?: boolean;
  compact?: boolean;
  label?: string;
  validate?: (board: SubjectBoard) => string | undefined;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        type="file"
        accept=".json,application/json"
        hidden
        ref={input}
        onChange={async (event) => {
          const node = event.currentTarget;
          const file = node.files?.[0];
          node.value = '';
          if (!file) return;
          setBusy(true);
          setError(undefined);
          try {
            const { board, answer } = await importBoardFile(file, answers);
            if (!node.isConnected) return;
            const issue = validate?.(board);
            if (issue) setError(issue);
            else onOpen(board, file.name, answer);
          } catch {
            if (node.isConnected) setError(m.rank_file_error());
          } finally {
            if (node.isConnected) setBusy(false);
          }
        }}
      />
      <Button
        type="button"
        variant="outline"
        className={compact ? 'ui-control max-sm:size-11 max-sm:p-0' : 'ui-control'}
        title={label}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <Upload aria-hidden />
        <span className={compact ? 'max-sm:sr-only' : undefined}>{label}</span>
      </Button>
      {error ? (
        <p className="basis-full text-sm" role="alert" ref={(node) => node?.scrollIntoView({ block: 'nearest' })}>
          {error}
        </p>
      ) : null}
    </>
  );
}

export type SnapshotChoice = { row: SavedBoard; reference: string };
type Choices = {
  onOpen?: ((saved: SavedBoard) => void) | undefined;
  onCompare?: ((choice: SnapshotChoice) => void) | undefined;
  onDelete?: ((id: string) => void) | undefined;
};

export function SavedBoards({ close, ...props }: Choices & { close: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className={panel} showCloseButton={!busy}>
        <DialogTitle className="pe-7">{m.rank_saved_boards()}</DialogTitle>
        <DialogDescription>{m.rank_device_help()}</DialogDescription>
        {props.onCompare ? <p className="text-sm">{m.rank_snapshot_picker()}</p> : null}
        <SavedBoardChoices {...props} busy={busy} setBusy={setBusy} />
      </DialogContent>
    </Dialog>
  );
}

export function SavedBoardChoices({
  onOpen,
  onDelete,
  onCompare,
  busy = false,
  setBusy,
}: Choices & { busy?: boolean; setBusy?: (busy: boolean) => void }) {
  const [rows, setRows] = useState<SavedBoard[]>();
  const [confirm, setConfirm] = useState<SavedBoard>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void deviceBoards().then((result) => {
      if (!active) return;
      if (result.kind === 'ready') setRows(result.rows);
      else setError(m.rank_storage_error());
    });
    return () => {
      active = false;
    };
  }, []);
  async function remove(row: SavedBoard) {
    setBusy?.(true);
    const result = await deviceBoards({ kind: 'delete', previous: row });
    if (result.kind === 'ready') {
      onDelete?.(row.id);
      setRows(result.rows);
      setError('');
    } else setError(result.kind === 'changed' ? m.rank_conflict() : m.rank_storage_error());
    setBusy?.(false);
    setConfirm(undefined);
  }
  return (
    <>
      {error ? <p role="alert">{error}</p> : null}
      {!rows && !error ? <p role="status">{m.candidate_loading()}</p> : null}
      {rows && !rows.length ? <p role="status">{m.rank_empty()}</p> : null}
      {rows?.length ? (
        <ul className="min-w-0 divide-y">
          {rows.map((row) => {
            const title = row.board.title.trim() || boardNames()[row.board.kind];
            const when = new Date(row.updated).toLocaleString(getLocale(), {
              dateStyle: 'medium',
              timeStyle: 'medium',
            });
            const reference = shortenIdentifier(
              row.version,
              rows.map((r) => r.version),
              6,
            );
            const description = (
              <>
                <span className="block font-medium wrap-anywhere" dir="auto">
                  {title}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {boardNames()[row.board.kind]} · {m.rank_count({ count: row.board.items.length })} · {when}
                  {onCompare ? (
                    <>
                      {' '}
                      · <bdi>{reference}</bdi>
                    </>
                  ) : null}
                </span>
                <span className="line-clamp-2 text-sm wrap-anywhere">
                  {row.board.items
                    .map((item) => item.label)
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(' · ')}
                </span>
              </>
            );
            return (
              <li key={row.id} className="flex min-w-0 flex-wrap items-center gap-2 py-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 rounded-lg p-2 text-start hover:bg-muted focus-visible:ring-2"
                  disabled={busy}
                  onClick={() => (onOpen ? onOpen(row) : onCompare?.({ row, reference }))}
                >
                  {description}
                </button>
                {onCompare && onOpen ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control-sm"
                    disabled={busy}
                    onClick={() => onCompare({ row, reference })}
                  >
                    {m.board_compare_action()}
                    <span className="sr-only">
                      {title} · {reference}
                    </span>
                  </Button>
                ) : null}
                {onDelete ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="ui-touch-target"
                    size="icon"
                    disabled={busy}
                    aria-label={m.library_remove() + ' ' + title}
                    onClick={() => setConfirm(row)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
                {confirm === row ? (
                  <div className="flex basis-full flex-wrap items-center justify-end gap-2">
                    <p className="me-auto text-sm">{m.rank_remove_confirm()}</p>
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      disabled={busy}
                      onClick={() => setConfirm(undefined)}
                    >
                      {m.action_cancel()}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      className="ui-control"
                      disabled={busy}
                      onClick={() => void remove(row)}
                    >
                      {m.library_remove()}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}

export function SaveBoard({
  board,
  previous,
  close,
  saved,
}: {
  board: SubjectBoard;
  previous: SavedBoard | undefined;
  close: () => void;
  saved: (row: SavedBoard) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(board.title);
  async function save(replace: boolean) {
    if (busy) return;
    setBusy(true);
    const next = name === board.title ? board : { ...board, title: name };
    const result = await deviceBoards({ kind: 'save', board: next, previous: replace ? previous : undefined });
    setBusy(false);
    if (result.kind === 'ready') saved({ ...result.rows[0]!, board: next });
    else
      setError(
        result.kind === 'full'
          ? m.rank_full({ count: savedBoardLimit })
          : result.kind === 'changed'
            ? m.rank_conflict()
            : m.rank_storage_error(),
      );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className={panel} showCloseButton={!busy}>
        <DialogTitle className="pe-7">{m.rank_save_device()}</DialogTitle>
        <DialogDescription>{m.rank_device_help()}</DialogDescription>
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          {m.board_layout_title()}
          <Input
            maxLength={160}
            value={name}
            placeholder={boardNames()[board.kind]}
            disabled={busy}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </label>
        {error ? <p role="alert">{error}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          {previous ? (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={busy}
              onClick={() => void save(false)}
            >
              {m.rank_save_copy()}
            </Button>
          ) : null}
          <Button type="button" className="ui-control" disabled={busy} onClick={() => void save(!!previous)}>
            <FolderOpen aria-hidden />
            {previous ? m.rank_update() : m.rank_save_device()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
