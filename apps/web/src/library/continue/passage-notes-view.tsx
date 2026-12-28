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
import { comparisonLabels, ComparisonReference } from './comparison-reference';
import { PassageNoteTransfer } from './passage-note-transfer';
import { passageId } from './study-deck';
import type { PassageKey } from './passage-directory-read';
import { noteLimit } from './stored-notes';
import {
  checkNote,
  noteKey,
  noteTarget,
  passageNoteLimit,
  passageNotes,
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
  read: (place: NotePlace) => Promise<boolean>;
};
type Check = Awaited<ReturnType<typeof checkNote>>;
type Failure = 'full' | 'conflict' | 'unavailable';

export function usePassageNotes({ reader, enabled, disabled, request, denied, read }: Props) {
  const [rows, setRows] = useState<PassageNote[]>([]);
  const [place, setPlace] = useState<NotePlace>();
  const [check, setCheck] = useState<Check>();
  const [failure, setFailure] = useState<Failure>();
  const [draft, setDraft] = useState<string>();
  const [confirm, setConfirm] = useState<'delete' | 'discard'>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const operation = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const finder = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const saved = place && rows.find((row) => noteKey(row) === noteKey(place));
  const editing = draft !== undefined;
  const exact = typeof check === 'object';
  const peers = rows.map(noteTarget);

  useLayoutEffect(() => {
    setRows([]);
    close();
    if (!enabled || !reader) return;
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
    if (!place || busy) return;
    const frame = requestAnimationFrame(() => {
      const target = panel.current?.querySelector<HTMLElement>(confirm ? 'button' : 'textarea') ?? panel.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [place, busy, editing, confirm]);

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

  async function commit(action: 'save' | 'delete' | 'read') {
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
        if (typeof next === 'string') return;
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
    if (failure === 'conflict') return m.library_passage_note_conflict();
    if (failure === 'full') return m.library_passage_note_full({ limit: noteLimit });
    if (failure) return m.library_passage_note_storage();
    if (check === 'missing') return m.library_passage_missing();
    if (check === 'withheld') return m.library_passage_notebook_target_unavailable();
    if (check === 'changed') return m.library_report_changed();
    if (check === 'unavailable') return m.library_passage_error();
    if (saved && !editing) return m.library_passage_note_saved();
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
      title={title}
      description={m.library_passage_note_scope()}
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
        opener.current?.isConnected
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
          <p role="status" className="empty:hidden">
            {status()}
          </p>
          {editing ? (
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
              {confirm === 'delete' ? m.library_passage_note_delete() : m.library_passage_note_discard()}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {confirm ? (
              <>
                <Button className="ui-control" variant="outline" disabled={busy} onClick={() => setConfirm(undefined)}>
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
                {!busy && !exact && (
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
        </div>
      )}
    </ResponsiveDialog>
  );
  return { lookup, action, has, dialog };
}
