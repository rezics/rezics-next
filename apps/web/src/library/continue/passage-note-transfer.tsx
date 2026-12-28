import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeftIcon, DownloadIcon } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { useSyncText } from './reading-sync';
import { ComparisonReference } from './comparison-reference';
import {
  checkLimit,
  checkPositions,
  noteChoices,
  passageNoteFile,
  readPassageNoteFile,
  selectionCurrent,
  type NoteChoice,
} from './passage-note-file';
import { noteTarget, passageNotes, type NoteRequest, type PassageNote, type PassageNoteRecord } from './passage-notes';
import { noteLimit } from './stored-notes';

type Props = {
  reader: string;
  rows: PassageNote[];
  disabled: boolean;
  request: NoteRequest;
  denied: () => void;
  refresh: (rows: PassageNote[]) => void;
  show: (item: PassageNoteRecord, trigger: HTMLElement | null) => void;
};
type Incoming = { name: string; notes: PassageNoteRecord[] };
const control = 'ui-control-sm max-w-full whitespace-normal';

export function PassageNoteTransfer({
  open,
  setOpen,
  ...props
}: Props & {
  open: boolean;
  setOpen: (value: boolean) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const next = useRef<PassageNoteRecord | null>(null);
  const title = m.library_passage_file_title();
  return (
    <>
      <Button
        ref={trigger}
        variant="ghost"
        size="sm"
        className={control}
        disabled={props.disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <ArrowRightLeftIcon aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={m.library_pair_transfer_private()}
        className="sm:max-w-2xl"
        closeLabel={m.library_destination_close()}
        finalFocus={() => (next.current ? false : (trigger.current ?? false))}
        onOpenChangeComplete={(visible) => {
          if (!visible && next.current) {
            props.show(next.current, trigger.current);
            next.current = null;
          }
        }}
      >
        {open && (
          <Transfer
            {...props}
            show={(item) => {
              next.current = item;
              setOpen(false);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function checkedLabel(position: NoteChoice['position']) {
  if (!position) return;
  if (position === 'mismatch') return m.library_passage_file_mismatch();
  if (position === 'changed') return m.library_report_changed();
  if (position === 'missing') return m.library_passage_missing();
  if (position === 'withheld') return m.library_passage_notebook_target_unavailable();
  if (typeof position === 'string') return m.library_passage_error();
  return (
    <>
      <bdi>{position.title}</bdi> · {m.library_pair_position()} {position.index} / {position.total}
    </>
  );
}

// Two matching bookmark labels and block IDs can still refer to different bodies.
function AddressDifference({ note, other }: { note: PassageNoteRecord; other: PassageNoteRecord }) {
  const a = note.address;
  const b = other.address;
  const body = (address: typeof a) => ('targetDocumentId' in address ? address.targetDocumentId : address.targetPostId);
  const isDocument = (address: typeof a) => 'targetDocumentId' in address;
  const fields = [
    [m.studio_book_history_occurrence(), a.occurrenceId, b.occurrenceId],
    [m.library_copy_compare_revision(), a.targetRevisionId, b.targetRevisionId],
    ['SHA-256', a.targetSha256, b.targetSha256],
  ] as const;
  return (
    <div className="text-xs text-muted-foreground">
      {a.bodyLanguage !== b.bodyLanguage && <p>{a.bodyLanguage ?? '—'}</p>}
      {(body(a) !== body(b) || isDocument(a) !== isDocument(b)) && (
        <p>
          {isDocument(a) ? m.tpl_gallery_document() : m.exact_revision_post()} ·{' '}
          {shortenIdentifier(body(a), [body(a), body(b)])}
        </p>
      )}
      {fields.map(
        ([label, value, peer]) =>
          value !== peer && (
            <p key={label}>
              {label} · <bdi>{shortenIdentifier(value, [value, peer])}</bdi>
            </p>
          ),
      )}
    </div>
  );
}

function Transfer({ reader, rows, disabled, request, denied, refresh, show }: Props) {
  const sync = useSyncText(reader, 'passage-notes');
  const [file, setFile] = useState<Incoming>();
  const [selection, setSelection] = useState(new Set<string>());
  const [review, setReview] = useState<NoteChoice[]>();
  const [saved, setSaved] = useState<NoteChoice[]>();
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const task = useRef<AbortController | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  const busy = working || disabled;
  const choices = useMemo(() => noteChoices(rows, file?.notes), [rows, file]);
  const visible = saved ?? review ?? choices;
  const selected = visible.filter((row) => selection.has(row.key) && typeof row.position !== 'string');
  const replace = selected.filter((row) => row.local).length;
  const add = selected.length - replace;
  const excess = rows.length + add - noteLimit;
  const selectable = choices.some((row) => row.position !== 'mismatch');
  const newNotes = choices.filter((row) => !row.local);
  const peers = useMemo(
    () => visible.flatMap(({ entry, local }) => (local ? [noteTarget(entry), noteTarget(local)] : [noteTarget(entry)])),
    [visible],
  );

  useLayoutEffect(() => () => task.current?.abort(), []);
  useLayoutEffect(() => {
    if (working) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [review, file, saved, working, notice]);

  function reset(incoming?: Incoming) {
    setFile(incoming);
    setSelection(new Set());
    setNotice('');
    setSaved(undefined);
    setReview(undefined);
  }

  async function run(action: File | 'check' | 'import' | 'download') {
    if (busy || task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    setWorking(true);
    setNotice('');
    try {
      const access = await request({ kind: 'list' }, signal);
      if (signal.aborted) return;
      if (access?.state === 'denied') return denied();
      if (access?.state !== 'listed') return setNotice(m.library_passage_error());

      const current = await passageNotes(reader, signal);
      if (signal.aborted) return;
      if (current.state !== 'ready') return setNotice(m.library_passage_note_storage());
      if (typeof action !== 'string') {
        const notes = await readPassageNoteFile(action, reader);
        if (signal.aborted) return;
        if (!notes) return setNotice(m.study_transfer_account());
        refresh(current.rows);
        return reset({ name: action.name, notes });
      }
      if (!selected.length) return;
      if (!selectionCurrent(current.rows, selected)) {
        refresh(current.rows);
        reset(file);
        return setNotice(m.library_passage_file_stale());
      }
      if (action === 'download') {
        downloadLocalBlob(
          passageNoteFile(
            reader,
            selected.map((row) => row.entry),
          ),
          'rezics-passage-notes.json',
        );
        return setNotice(m.library_export_check_downloads());
      }

      // No note text crosses this boundary. Check only the positions the reader chose.
      const checked = await checkPositions(selected, request, signal);
      if (signal.aborted || !checked) return;
      if (checked === 'denied') return denied();
      const valid = checked.filter((row) => typeof row.position === 'object');
      if (action === 'check' || valid.length !== checked.length) {
        setReview(checked);
        setSelection(new Set(valid.map((row) => row.key)));
        if (valid.length !== checked.length) setNotice(m.library_passage_file_skipped());
        return;
      }

      const writes = valid.map(({ entry, local }) => ({ ...entry, version: local?.version }));
      const result = await passageNotes(reader, signal, writes);
      if (signal.aborted) return;
      if (result.state === 'ready') {
        refresh(result.rows);
        return setSaved(valid);
      }
      if (result.state !== 'unavailable') {
        const latest = await passageNotes(reader, signal);
        if (signal.aborted) return;
        if (latest.state === 'ready') {
          refresh(latest.rows);
          reset(file);
          return setNotice(m.library_passage_file_stale());
        }
      }
      setNotice(m.library_passage_note_storage());
    } catch {
      if (!signal.aborted)
        setNotice(
          typeof action !== 'string'
            ? m.library_passage_file_invalid()
            : action === 'download'
              ? m.library_export_save_failed()
              : m.library_passage_error(),
        );
    } finally {
      if (!signal.aborted) {
        task.current = null;
        setWorking(false);
      }
    }
  }

  if (
    typeof File === 'undefined' ||
    typeof File.prototype.arrayBuffer !== 'function' ||
    typeof URL.createObjectURL !== 'function' ||
    !('download' in document.createElement('a'))
  )
    return <p>{m.library_pair_transfer_browser()}</p>;

  return (
    <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
      <div ref={heading} tabIndex={-1} className="scroll-mt-36 space-y-2 outline-none">
        <p role="status" className="empty:hidden">
          {working ? m.library_passage_loading() : notice}
        </p>
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 role="status" className="font-semibold">
              {m.library_passage_file_saved({ count: saved.length })}
            </h3>
            <Button variant="outline" size="sm" className={control} onClick={() => reset(file)}>
              {m.library_passage_file_review_file()}
            </Button>
          </div>
        ) : file ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <bdi className="min-w-0 font-semibold">{file.name}</bdi>
              {!review && (
                <Button className={control} size="sm" variant="outline" disabled={busy} onClick={() => reset()}>
                  {m.study_transfer_another()}
                </Button>
              )}
            </div>
            {!review && (
              <>
                <p>
                  {m.study_transfer_compare({
                    added: newNotes.length,
                    different: choices.length - newNotes.length,
                    identical: file.notes.length - choices.length,
                  })}
                </p>
                {selectable && (
                  <p>
                    {m.library_passage_file_check_help({ limit: checkLimit })} {sync?.changes}
                  </p>
                )}
              </>
            )}
          </>
        ) : review ? (
          <p className="font-semibold">{m.library_passage_file_leaving()}</p>
        ) : (
          <>
            <ImportFileField
              label={m.library_passage_file_input()}
              accept=".json,application/json"
              disabled={busy}
              onChange={(event) => {
                const upload = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (upload) void run(upload);
              }}
            />
            {!!choices.length && (
              <h3 className="border-t pt-3 font-semibold">
                {m.library_passage_note_title()} · {choices.length}
              </h3>
            )}
          </>
        )}
        {!review && choices.length > 1 && (selection.size > 0 || !file || newNotes.length > 0) && (
          <Button
            className={control}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              setSelection(
                new Set(selection.size ? [] : (file ? newNotes.slice(0, checkLimit) : choices).map((row) => row.key)),
              )
            }
          >
            {selection.size
              ? m.library_selection_clear()
              : file
                ? m.library_passage_file_pick_new({ count: Math.min(newNotes.length, checkLimit) })
                : m.library_passage_file_all()}
          </Button>
        )}
      </div>
      <div className="divide-y">
        {visible.map(({ entry, key, position, local, number }) => {
          const blocked = typeof position === 'string';
          const label =
            !file || saved
              ? m.library_passage_note_view()
              : local
                ? m.study_transfer_replace()
                : m.library_passage_file_add();
          const locked = !!file && !review && selection.size >= checkLimit && !selection.has(key);
          return (
            <div key={key} className="scroll-mb-32 space-y-2 py-3">
              <div className="flex flex-wrap items-start gap-x-2">
                {saved ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className={control}
                    aria-label={label + ' · ' + number}
                    onClick={(event) => show(entry, event.currentTarget)}
                  >
                    {label}
                  </Button>
                ) : (
                  !blocked && (
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
                      <Checkbox
                        className="ms-1 scroll-mb-60"
                        disabled={busy || locked}
                        checked={selection.has(key)}
                        onCheckedChange={(value) => {
                          const next = new Set(selection);
                          if (value) next.add(key);
                          else next.delete(key);
                          setSelection(next);
                        }}
                      />
                      {label} · {number}
                    </label>
                  )
                )}
                {position !== 'mismatch' && (
                  <span className="my-auto min-w-0 flex-[1_1_10rem]">
                    <ComparisonReference target={noteTarget(entry)} peers={peers} />
                  </span>
                )}
              </div>
              {position && <p className="font-medium">{checkedLabel(position)}</p>}
              {local && file && !saved ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[local, entry].map((note, i) => (
                    <div key={i} className="min-w-0 space-y-1">
                      <p className="text-xs text-muted-foreground">
                        {i ? m.study_transfer_incoming() : m.study_transfer_local()}
                      </p>
                      {position === 'mismatch' && (
                        <>
                          <ComparisonReference target={noteTarget(note)} peers={peers} />
                          <AddressDifference note={note} other={i ? local : entry} />
                        </>
                      )}
                      <p dir="auto" className="select-text whitespace-pre-wrap">
                        {note.text}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p dir="auto" className="select-text whitespace-pre-wrap">
                  {entry.text}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {!saved && selectable && (
        <div className="sticky -bottom-4 space-y-1 border-t bg-popover pt-2 pb-4 sm:-bottom-6 sm:pb-6">
          {file && <p role="status">{m.study_transfer_plan({ add, replace, kept: rows.length - replace })}</p>}
          {file && excess > 0 && <p role="alert">{m.library_passage_file_limit({ excess, limit: noteLimit })}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {review && (
              <Button
                className={control}
                size="sm"
                disabled={busy}
                variant="outline"
                onClick={() => {
                  setReview(undefined);
                  setNotice('');
                }}
              >
                {m.library_consolidation_edit()}
              </Button>
            )}
            <Button
              className="ui-control ms-auto max-w-full whitespace-normal"
              disabled={busy || !selected.length || (!!file && excess > 0)}
              onClick={() => {
                if (file) void run(review ? 'import' : 'check');
                else if (review) void run('download');
                else {
                  setReview(selected);
                  setNotice('');
                }
              }}
            >
              {!file && review && <DownloadIcon aria-hidden />}
              {file
                ? review
                  ? m.library_passage_file_import({ count: selected.length })
                  : m.library_passage_file_check({ count: selected.length })
                : review
                  ? m.library_passage_file_download({ count: selected.length })
                  : m.library_passage_file_review()}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
