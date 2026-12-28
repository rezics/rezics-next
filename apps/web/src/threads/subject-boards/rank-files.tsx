import type { SubjectBoard } from '@rezics/document';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { FolderOpen, Trash2, Upload } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { boardNames } from './editor-input';
import { importBoardFile } from './model';
import type { Answer } from './challenge-answer';
import { libraryCopy } from './rank-library-copy';
import { RankLibrary, changeBoard } from './rank-sync';
import { readSavedBoard, savedBoards, savedBoardLimit, type BoardAccount, type SavedBoard } from './rank-storage';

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
  onDelete?: ((row: SavedBoard) => void) | undefined;
};

export function SavedBoards({ close, ...props }: Choices & { close: () => void }) {
  const [busy, setBusy] = useState(false);
  const library = useContext(RankLibrary);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className={panel} showCloseButton={!busy}>
        <DialogTitle className="pe-7">{m.rank_saved_boards()}</DialogTitle>
        {!library ? <DialogDescription>{m.rank_device_help()}</DialogDescription> : null}
        {props.onCompare ? <p className="text-sm">{m.rank_snapshot_picker()}</p> : null}
        <SavedBoardChoices {...props} busy={busy} setBusy={setBusy} />
      </DialogContent>
    </Dialog>
  );
}

type Picker = Choices & { busy?: boolean; setBusy?: (busy: boolean) => void };

export function SavedBoardChoices(props: Picker) {
  const library = useContext(RankLibrary);
  const [browser, setBrowser] = useState(false);
  const account = browser ? undefined : library?.account;
  const copy = libraryCopy();
  const Help = props.onOpen ? DialogDescription : 'p';
  return (
    <>
      {library ? (
        <>
          <div role="group" aria-label={m.rank_saved_boards()} className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              disabled={props.busy}
              aria-pressed={!browser}
              variant={browser ? 'outline' : 'default'}
              onClick={() => setBrowser(false)}
            >
              {copy.mine}
            </Button>
            <Button
              type="button"
              className="ui-control"
              disabled={props.busy}
              aria-pressed={browser}
              variant={browser ? 'default' : 'outline'}
              onClick={() => setBrowser(true)}
            >
              {copy.browser}
            </Button>
          </div>
          <Help className="text-sm text-muted-foreground">
            {browser ? m.rank_device_help() + (props.onOpen ? ' ' + copy.bring : '') : copy.about}
          </Help>
        </>
      ) : null}
      <BoardRows key={account ? account.owner + '/' + library?.revision : 'browser'} account={account} {...props} />
    </>
  );
}

function BoardRows({
  account,
  onOpen,
  onDelete,
  onCompare,
  busy = false,
  setBusy,
}: Picker & { account: BoardAccount | undefined }) {
  const [rows, setRows] = useState<SavedBoard[]>();
  const [confirm, setConfirm] = useState<SavedBoard>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const empty = useRef<HTMLParagraphElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void savedBoards(account).then((result) => {
      if (!active) return;
      if (result.kind === 'ready') setRows(result.rows);
      else setError(m.rank_storage_error());
    });
    return () => {
      active = false;
    };
  }, [account]);

  async function open(row: SavedBoard, button: HTMLButtonElement) {
    if (!onOpen) return;
    if (!account) return onOpen(row);
    setBusy?.(true);
    const active = () => button.isConnected && account.current();
    const current = await readSavedBoard(row.id, active, account).catch(() => null);
    setBusy?.(false);
    if (!button.isConnected) return;
    if (!current || current.version !== row.version || !active()) {
      setError(current ? m.rank_snapshot_changed() : m.rank_snapshot_unavailable());
      return;
    }
    onOpen(current);
  }

  async function remove(row: SavedBoard) {
    setBusy?.(true);
    const result = await changeBoard(account, { kind: 'delete', previous: row });
    if (result.kind === 'ready') {
      onDelete?.(row);
      setRows(result.rows);
      setError('');
    } else setError(result.kind === 'changed' ? m.rank_snapshot_changed() : m.rank_storage_error());
    setBusy?.(false);
    setConfirm(undefined);
  }
  return (
    <>
      {error ? <p role="alert">{error}</p> : null}
      {!rows && !error ? <p role="status">{m.candidate_loading()}</p> : null}
      {rows && !rows.length ? (
        <p ref={empty} tabIndex={-1} role="status">
          {account ? libraryCopy().empty : m.rank_empty()}
        </p>
      ) : null}
      {rows?.length ? (
        <ul ref={list} className="min-w-0 divide-y">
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
                  onClick={(event) => (onOpen ? void open(row, event.currentTarget) : onCompare?.({ row, reference }))}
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
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      setConfirm(row);
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <Dialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(undefined);
        }}
      >
        <DialogContent
          className={panel}
          showCloseButton={!busy}
          finalFocus={() =>
            trigger.current?.isConnected
              ? trigger.current
              : (list.current?.querySelector('button') ?? empty.current ?? false)
          }
        >
          <DialogTitle className="pe-8">{account ? libraryCopy().remove : m.rank_remove_confirm()}</DialogTitle>
          {confirm && (
            <DialogDescription>
              <bdi>{confirm.board.title.trim() || boardNames()[confirm.board.kind]}</bdi> ·{' '}
              {shortenIdentifier(confirm.version)}
            </DialogDescription>
          )}
          <div className="flex flex-wrap justify-end gap-2">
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
              onClick={() => confirm && void remove(confirm)}
            >
              {m.library_remove()}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function SaveBoard({
  board,
  previous,
  changed,
  close,
  saved,
}: {
  board: SubjectBoard;
  previous: SavedBoard | undefined;
  changed: boolean;
  close: () => void;
  saved: (row: SavedBoard) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(board.title);
  const account = useContext(RankLibrary)?.account;
  const copy = libraryCopy();
  const owned = !!previous?.owner;
  const [conflict, setConflict] = useState(false);
  const copyOnly = owned && (changed || conflict);
  async function save(replace: boolean, target?: BoardAccount) {
    if (busy || (owned && previous?.owner !== target?.owner)) return;
    setBusy(true);
    const next = name === board.title ? board : { ...board, title: name };
    const result = await changeBoard(target, { kind: 'save', board: next, previous: replace ? previous : undefined });
    setBusy(false);
    if (result.kind === 'ready') saved({ ...result.rows[0]!, board: next });
    else if (result.kind === 'full') setError(target ? copy.full : m.rank_full({ count: savedBoardLimit }));
    else if (result.kind === 'changed') {
      setConflict(true);
      setError(target ? copy.changed : m.rank_conflict());
    } else setError(m.rank_storage_error());
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className={panel} showCloseButton={!busy}>
        <DialogTitle className="pe-7">{account ? m.library_copy_save() : m.rank_save_device()}</DialogTitle>
        <DialogDescription>{account ? copy.about : m.rank_device_help()}</DialogDescription>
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
        {error || changed ? <p role="alert">{error || copy.changed}</p> : null}
        {account ? (
          <div className="grid gap-2">
            <p className="text-sm">{copy.include}</p>
            <div className="flex flex-wrap justify-end gap-2">
              {owned && !copyOnly ? (
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void save(false, account)}
                >
                  {m.rank_save_copy()}
                </Button>
              ) : null}
              <Button
                type="button"
                className="ui-control h-auto min-h-9 whitespace-normal"
                disabled={busy}
                onClick={() => void save(owned && !copyOnly, account)}
              >
                {copyOnly ? m.rank_save_copy() : owned ? m.rank_update() : copy.save}
              </Button>
            </div>
          </div>
        ) : null}
        {!owned ? (
          <div className={account ? 'grid gap-2 border-t pt-4' : undefined}>
            {account ? <p className="text-sm text-muted-foreground">{m.rank_device_help()}</p> : null}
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
              <Button
                type="button"
                className="ui-control h-auto min-h-9 whitespace-normal"
                variant={account ? 'outline' : 'default'}
                disabled={busy}
                onClick={() => void save(!!previous)}
              >
                <FolderOpen aria-hidden />
                {previous ? m.rank_update() : m.rank_save_device()}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
