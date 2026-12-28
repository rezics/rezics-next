import { useLayoutEffect, useRef, useState } from 'react';
import { NotebookPenIcon } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@rezics/ui/shadcn/combobox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { useReadingSync, useSyncText } from './reading-sync';
import { comparisonLabels, ComparisonReference } from './comparison-reference';
import { PassageNoteTransfer } from './passage-note-transfer';
import { passageId } from './study-deck';
import type { PassageKey } from './passage-directory-read';
import { observationLimit } from './comparison-notes';
import { noteLimit } from './stored-notes';
import {
  checkNote,
  noteKey,
  noteTarget,
  passageNoteLimit,
  passageNotes,
  passageNotesSync,
  type NotePlace,
  type NoteRequest,
  type PassageNote,
} from './passage-notes';

type Props = {
  reader: string | null;
  enabled: boolean;
  disabled: boolean;
  request: NoteRequest;
  denied: () => void;
  bookmarkName: (target: PassageKey) => string | undefined;
  reportFull: string | undefined;
  addExcerpt: (place: NotePlace, excerpt: string, opener: HTMLElement | null) => void;
  read: (place: NotePlace) => Promise<boolean>;
};
type Check = Awaited<ReturnType<typeof checkNote>>;
type Failure = 'stale' | 'full' | 'conflict' | 'unavailable';

export function usePassageNotes({
  reader,
  enabled,
  disabled,
  request,
  denied,
  read,
  bookmarkName,
  reportFull,
  addExcerpt,
}: Props) {
  const [rows, setRows] = useState<PassageNote[]>([]);
  const [place, setPlace] = useState<NotePlace>();
  const [check, setCheck] = useState<Check>();
  const [failure, setFailure] = useState<Failure>();
  const [draft, setDraft] = useState<string>();
  const [selecting, setSelecting] = useState(false);
  const [confirm, setConfirm] = useState<'delete' | 'discard'>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [transferring, setTransferring] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const finder = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const saved = place && failure !== 'stale' ? rows.find((row) => noteKey(row) === noteKey(place)) : undefined;
  const editing = draft !== undefined;
  const exact = typeof check === 'object';
  const peers = rows.map(noteTarget);
  const sync = useSyncText(reader, 'passage-notes');
  const control = useReadingSync(reader, passageNotesSync, !enabled || transferring || !!place || busy, () =>
    setRevision((n) => n + 1),
  );

  useLayoutEffect(() => {
    setRows([]);
    close();
    if (!enabled || !reader) {
      setTransferring(false);
      return;
    }
    const controller = new AbortController();
    void passageNotes(reader, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.state === 'ready') setRows(result.rows);
      else setFailure(result.state);
    });
    return () => {
      controller.abort();
      operation.current?.abort();
    };
  }, [enabled, reader, revision]);

  useLayoutEffect(() => {
    if (!place || busy || selecting) return;
    const frame = requestAnimationFrame(() => {
      const target = panel.current?.querySelector<HTMLElement>(confirm ? 'button' : 'textarea') ?? panel.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [place, busy, editing, confirm, selecting]);

  // A growing field and the phone keyboard can both move the caret below the sheet.
  useLayoutEffect(() => {
    if (!editing || confirm) return;
    const reveal = () => panel.current?.querySelector('textarea:focus')?.scrollIntoView({ block: 'nearest' });
    const resize = new ResizeObserver(reveal);
    if (panel.current) resize.observe(panel.current);
    window.visualViewport?.addEventListener('resize', reveal);
    return () => {
      resize.disconnect();
      window.visualViewport?.removeEventListener('resize', reveal);
    };
  }, [editing, confirm]);

  function close() {
    operation.current?.abort();
    setPlace(undefined);
    setSelecting(false);
    setBusy(false);
    setDraft(undefined);
    setConfirm(undefined);
    setFailure(undefined);
    setCheck(undefined);
  }

  function dismiss() {
    if (busy && check) return;
    if (confirm) return setConfirm(undefined);
    if (editing && draft !== (saved?.text ?? '')) return setConfirm('discard');
    close();
  }

  async function show(target: NotePlace, trigger: HTMLElement | null) {
    if (!reader || disabled || !enabled) return;
    opener.current = trigger;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    const { signal } = controller;
    setPlace(target);
    setSelecting(false);
    setBusy(true);
    setCheck(undefined);
    setFailure(undefined);
    setDraft(undefined);
    setConfirm(undefined);
    const local = await passageNotes(reader, signal);
    if (signal.aborted) return;
    if (local.state !== 'ready') {
      setBusy(false);
      return setFailure(local.state);
    }
    const row = local.rows.find((item) => noteKey(item) === noteKey(target));
    setRows(local.rows);
    // Always use the original pin, even if a newly inspected bookmark has moved.
    const pin = row ?? target;
    setPlace(pin);
    const next = await checkNote(pin, request, signal);
    if (signal.aborted) return;
    if (next === 'denied') return denied();
    setBusy(false);
    setCheck(next);
    if (!row && typeof next === 'object') {
      if (local.rows.length >= noteLimit) setFailure('full');
      else setDraft('');
    }
  }

  async function commit(action: 'save' | 'delete' | 'read' | 'excerpt', excerpt = '') {
    const signal = operation.current?.signal;
    if (!place || !reader || !signal || signal.aborted || busy) return;
    setBusy(true);
    setFailure(undefined);
    // As in the directory, a new focus or action cancels a pending jump.
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
    };
    if (action === 'read') {
      window.addEventListener('blur', cancel);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('focusin', cancel);
    }
    try {
      if (action === 'delete') {
        const access = await request({ kind: 'list' }, signal);
        if (signal.aborted) return;
        if (access?.state === 'denied') return denied();
        if (access?.state !== 'listed') return setCheck('unavailable');
      } else {
        const next = await checkNote(place, request, signal);
        if (signal.aborted) return;
        if (next === 'denied') return denied();
        setCheck(next);
        if (typeof next === 'string') return setSelecting(false);
        if (action === 'excerpt') {
          if (!saved || !selecting || reportFull || !excerpt.trim() || excerpt.length > observationLimit) return;
          // Read after the directory check so a concurrent edit during that request also wins.
          const local = await passageNotes(reader, signal);
          if (signal.aborted) return;
          if (local.state !== 'ready') return setFailure(local.state);
          const current = local.rows.find((row) => noteKey(row) === noteKey(saved));
          if (current?.version !== saved.version || current.text !== saved.text) {
            setRows(local.rows);
            setPlace({ id: saved.id, address: saved.address });
            setSelecting(false);
            return setFailure('stale');
          }
          addExcerpt({ id: saved.id, address: saved.address }, excerpt, opener.current);
          opener.current = null;
          return close();
        }
        if (action === 'read') {
          if (!cancelled && !(await read(place)) && !signal.aborted) setCheck('unavailable');
          return;
        }
      }
      const { id, address } = place;
      const result = await passageNotes(reader, signal, {
        id,
        address,
        version: saved?.version,
        text: action === 'delete' ? null : (draft ?? ''),
      });
      if (signal.aborted) return;
      if (result.state !== 'ready') return setFailure(result.state);
      setRows(result.rows);
      if (action === 'delete') return close();
      setDraft(undefined);
    } finally {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', cancel);
      if (!signal.aborted) setBusy(false);
    }
  }

  function status() {
    if (busy) return m.library_passage_loading();
    if (failure === 'stale') return m.library_report_excerpt_stale();
    if (failure === 'conflict') return sync?.conflict ?? m.library_passage_note_conflict();
    if (failure === 'full') return m.library_passage_note_full({ limit: noteLimit });
    if (failure) return m.library_passage_note_storage();
    if (check === 'missing') return m.library_passage_missing();
    if (check === 'withheld') return m.library_passage_notebook_target_unavailable();
    if (check === 'changed') return m.library_report_changed();
    if (check === 'unavailable') return m.library_passage_error();
    if (saved && !editing && !selecting) return m.library_passage_note_saved();
  }

  const find = m.library_passage_note_find();
  const title = m.library_passage_note_title();
  const storage = m.library_passage_note_storage();
  const lookup = enabled && reader && (
    <div className="flex max-w-3xl flex-wrap items-center gap-2 text-sm">
      {rows.length ? (
        <>
          <span className="flex items-center gap-2 font-medium">
            <NotebookPenIcon className="size-4" aria-hidden />
            {title} · {rows.length}
          </span>
          <Combobox
            items={rows}
            value={null}
            disabled={disabled}
            itemToStringLabel={(item: PassageNote) =>
              [item.text, ...comparisonLabels(noteTarget(item), peers)].join(' ')
            }
            onValueChange={(item: PassageNote | null) => {
              if (item) void show(item, finder.current);
            }}
          >
            <ComboboxInput
              ref={finder}
              aria-label={find}
              placeholder={find}
              className="min-w-0 flex-[1_1_14rem] bg-background max-sm:basis-full"
            />
            <ComboboxContent>
              <ComboboxEmpty>{m.search_no_results()}</ComboboxEmpty>
              <ComboboxList aria-label={find}>
                {(item: PassageNote) => (
                  <ComboboxItem key={item.version} value={item}>
                    <span className="grid min-w-0 gap-1 wrap-anywhere">
                      <bdi className="line-clamp-2">{item.text}</bdi>
                      <ComparisonReference target={noteTarget(item)} peers={peers} />
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </>
      ) : (
        !place &&
        failure && (
          <div role="status" className="text-sm">
            {storage}{' '}
            <Button size="sm" variant="outline" className="ui-control-sm" onClick={() => setRevision((x) => x + 1)}>
              {m.library_progress_retry()}
            </Button>
          </div>
        )
      )}
      <PassageNoteTransfer
        open={transferring}
        setOpen={setTransferring}
        reader={reader}
        rows={rows}
        disabled={disabled}
        request={request}
        denied={denied}
        refresh={(current) => {
          setRows(current);
          setFailure(undefined);
        }}
        show={show}
      />
      {control}
    </div>
  );
  const has = (target: PassageKey) => rows.some((row) => noteKey(row) === passageId(target));
  const action = (pin: NotePlace) =>
    enabled && (
      <Button
        className="ui-control-sm scroll-my-24"
        variant="outline"
        size="sm"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={(event) => void show(pin, event.currentTarget)}
      >
        <NotebookPenIcon aria-hidden />
        {has(noteTarget(pin)) ? m.library_passage_note_view() : m.library_passage_note_write()}
      </Button>
    );
  const dialog = (
    <ResponsiveDialog
      open={!!place && enabled}
      title={selecting ? m.library_report_excerpt() : title}
      description={selecting ? m.library_report_excerpt_scope() : (sync?.note ?? m.library_passage_note_scope())}
      closeLabel={m.library_destination_close()}
      onOpenChange={(value) => {
        if (!value) dismiss();
      }}
      onOpenChangeComplete={(open) => {
        // The first save inserts a finder above the returning bookmark.
        if (!open)
          requestAnimationFrame(() => {
            if (opener.current === document.activeElement) opener.current?.scrollIntoView({ block: 'nearest' });
          });
      }}
      finalFocus={() =>
        !opener.current
          ? false
          : opener.current.isConnected
            ? opener.current
            : (document.querySelector<HTMLButtonElement>('#account-bookmarks h2 button') ?? false)
      }
    >
      {place && (
        <div ref={panel} tabIndex={-1} className="space-y-3 text-sm wrap-anywhere outline-none">
          <div className="space-y-1">
            {exact && (
              <p className="font-semibold">
                <bdi>{check.title}</bdi>
                {place.address.bodyLanguage && ' · ' + place.address.bodyLanguage} · {m.library_pair_position()}{' '}
                {check.index} / {check.total}
              </p>
            )}
            <ComparisonReference target={noteTarget(place)} peers={peers} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="empty:hidden">
              {status()}
            </p>
            {saved &&
              exact &&
              !editing &&
              !confirm &&
              !selecting &&
              (reportFull ? (
                <p>{reportFull}</p>
              ) : (
                <Button
                  className="ui-control-sm"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setSelecting(true)}
                >
                  {m.library_report_excerpt()}
                </Button>
              ))}
          </div>
          {selecting && saved ? (
            <Excerpt
              label={bookmarkName(noteTarget(saved)) ?? m.library_passage_note_view()}
              text={saved.text}
              busy={busy}
              cancel={() => setSelecting(false)}
              approve={(words) => void commit('excerpt', words)}
            />
          ) : editing ? (
            <label className="block space-y-2">
              <span className="flex justify-between gap-2 font-medium">
                {m.library_passage_note_view()}
                <span aria-hidden className="text-xs text-muted-foreground tabular-nums">
                  {draft.length}/{passageNoteLimit}
                </span>
              </span>
              <Textarea
                dir="auto"
                className="min-h-28 max-h-[36dvh] scroll-mb-16 bg-background"
                spellCheck={false}
                autoComplete="off"
                maxLength={passageNoteLimit}
                value={draft}
                readOnly={busy || !!confirm}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
          ) : (
            saved &&
            check && (
              <p dir="auto" className="text-base whitespace-pre-wrap">
                {saved.text}
              </p>
            )
          )}
          {confirm && (
            <p role="alert">
              {confirm === 'delete'
                ? (sync?.remove ?? m.library_passage_note_delete())
                : m.library_passage_note_discard()}
            </p>
          )}
          {!selecting && (
            <div className="flex flex-wrap gap-2">
              {confirm ? (
                <>
                  <Button
                    className="ui-control"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setConfirm(undefined)}
                  >
                    {m.action_cancel()}
                  </Button>
                  <Button
                    className="ui-control"
                    variant="destructive"
                    disabled={busy || (confirm === 'delete' && failure === 'conflict')}
                    onClick={() => (confirm === 'delete' ? void commit('delete') : close())}
                  >
                    {confirm === 'delete' ? m.library_copy_delete() : m.library_annotation_confirm_discard()}
                  </Button>
                </>
              ) : editing ? (
                <>
                  <Button
                    className="ui-control"
                    disabled={busy || !draft.trim() || failure === 'conflict' || failure === 'full'}
                    onClick={() => void commit('save')}
                  >
                    {m.library_copy_save()}
                  </Button>
                  <Button className="ui-control" variant="outline" disabled={busy} onClick={dismiss}>
                    {m.action_cancel()}
                  </Button>
                </>
              ) : (
                <>
                  {saved && exact && (
                    <>
                      <Button className="ui-control" disabled={busy} onClick={() => setDraft(saved.text)}>
                        {m.library_collection_edit()}
                      </Button>
                      <Button
                        className="ui-control"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void commit('read')}
                      >
                        {m.library_pair_open()}
                      </Button>
                    </>
                  )}
                  {!busy && (!exact || failure === 'stale') && (
                    <Button className="ui-control" variant="outline" onClick={() => void show(place, opener.current)}>
                      {m.library_progress_retry()}
                    </Button>
                  )}
                  {saved && check && (
                    <Button
                      className="ui-control ms-auto"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setConfirm('delete')}
                    >
                      {m.library_copy_delete()}
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </ResponsiveDialog>
  );
  return { lookup, action, has, dialog };
}

type ExcerptProps = {
  label: string;
  text: string;
  busy: boolean;
  cancel: () => void;
  approve: (words: string) => void;
};

function Excerpt({ label, text, busy, cancel, approve }: ExcerptProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [review, setReview] = useState(false);
  const [range, setRange] = useState({ start: 0, end: 0 });
  // Textarea offsets count CRLF as one newline, including in imported notes.
  const value = text.replace(/\r\n?/g, '\n');
  const words = value.slice(range.start, range.end);
  const tooLong = words.length > observationLimit;
  const valid = !tooLong && !!words.trim();

  useLayoutEffect(() => {
    const node = review ? preview.current : field.current;
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: 'nearest' });
  }, [review]);

  // Chromium removes keyboard caret navigation from readonly fields. Keep native
  // range movement and prevent edits before they reach the controlled value.
  useLayoutEffect(() => {
    const node = field.current;
    const preventEdit = (event: Event) => event.preventDefault();
    node?.addEventListener('beforeinput', preventEdit);
    return () => node?.removeEventListener('beforeinput', preventEdit);
  }, []);

  function select(node: HTMLTextAreaElement) {
    setRange({ start: node.selectionStart, end: node.selectionEnd });
  }

  function sentence(node: HTMLTextAreaElement) {
    // Leave a native drag or keyboard selection exactly as the reader made it.
    if (node.selectionStart !== node.selectionEnd) return;
    const part = new Intl.Segmenter(undefined, { granularity: 'sentence' })
      .segment(value)
      .containing(Math.min(node.selectionStart, value.length - 1));
    if (!part) return;
    const start = part.index + part.segment.length - part.segment.trimStart().length;
    node.setSelectionRange(start, start + part.segment.trim().length);
    select(node);
  }

  return (
    <>
      <div hidden={review} className="space-y-2">
        <label className="grid gap-2">
          <span>{m.library_report_excerpt_pick()}</span>
          <Textarea
            dir="auto"
            ref={field}
            value={value}
            aria-readonly="true"
            inputMode="none"
            onChange={(event) => {
              // Some input methods can dispatch a non-cancelable edit.
              event.currentTarget.value = value;
              select(event.currentTarget);
            }}
            spellCheck={false}
            autoComplete="off"
            className="max-h-[34dvh] min-h-28 select-text bg-background"
            onSelect={(event) => select(event.currentTarget)}
            onClick={(event) => {
              if (event.detail) sentence(event.currentTarget);
            }}
          />
        </label>
        <p role="status" className="flex flex-wrap justify-between gap-2 tabular-nums">
          <span>{tooLong && m.library_report_excerpt_shorten()}</span>
          {words.length} / {observationLimit}
        </p>
      </div>
      {review && (
        <div ref={preview} tabIndex={-1} className="space-y-2 outline-none">
          <p className="text-xs text-muted-foreground tabular-nums">
            <bdi>{label}</bdi> · {range.start + 1}–{range.end} / {value.length}
          </p>
          <p dir="auto" className="rounded-lg bg-muted/50 p-3 text-base whitespace-pre-wrap">
            {words}
          </p>
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <Button
          className="ui-control"
          variant="outline"
          disabled={busy}
          onClick={() => (review ? setReview(false) : cancel())}
        >
          {review ? m.library_report_excerpt_adjust() : m.action_cancel()}
        </Button>
        <Button
          className="ui-control"
          disabled={busy || !valid}
          onClick={() => (review ? approve(words) : setReview(true))}
        >
          {review ? m.library_report_add() : m.library_passage_file_review()}
        </Button>
      </div>
    </>
  );
}
