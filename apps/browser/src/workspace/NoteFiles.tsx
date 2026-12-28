import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AccountLibrary } from './account-library';
import { errorText, type Workspace } from './library';
import { downloadNotes, noteFileLimit, readNoteFile, restoreNotes, reviewNotes, textFileIssue } from './note-files';
import { noteDisplay, noteMatch, openNote, type ResearchNote } from './note-library';

type FileReview = ReturnType<typeof reviewNotes>;

function FileList({
  notes,
  selected,
  select,
  review,
}: {
  notes: (ResearchNote | FileReview[number])[];
  selected: Set<number>;
  select: (indices: Set<number>) => void;
  review: boolean;
}) {
  const [query, search] = useState('');
  const [start, setStart] = useState(0);
  const needle = review ? '' : query.trim().toLowerCase();
  const visible = notes.flatMap((note, index) => {
    if (review && !selected.has(index)) return [];
    const { title, detail } = noteDisplay(note);
    const match = needle && noteMatch(note, needle);
    if (needle && !match && !title.toLowerCase().includes(needle)) return [];
    return [{ note, index, title, detail: match || detail }];
  });
  const page = review ? visible : visible.slice(start, start + noteFileLimit);
  const paged = visible.length > noteFileLimit;
  const single = review && selected.size === 1;

  return (
    <>
      {!review && notes.length > 6 && (
        <Input
          type="search"
          autoComplete="off"
          aria-label="Find notes by title or text"
          placeholder="Find notes by title or text"
          value={query}
          onChange={(event) => {
            search(event.target.value);
            setStart(0);
          }}
        />
      )}
      {!review && (
        <div className="actions justify-between">
          <strong role="status">
            {selected.size} of {notes.length} selected
          </strong>
          <Button
            variant="ghost"
            size="sm"
            disabled={!page.length && !selected.size}
            onClick={() => select(new Set(selected.size ? [] : page.map(({ index }) => index)))}
          >
            {selected.size ? 'Clear selection' : paged ? 'Select page' : needle ? 'Select matches' : 'Select all'}
          </Button>
        </div>
      )}
      {!review && paged && (
        <div className="actions justify-between">
          <Button size="sm" variant="outline" disabled={!start} onClick={() => setStart(start - noteFileLimit)}>
            Previous
          </Button>
          <small>
            {start + 1}–{start + page.length} of {visible.length}
          </small>
          <Button
            size="sm"
            variant="outline"
            disabled={start + page.length >= visible.length}
            onClick={() => setStart(start + noteFileLimit)}
          >
            Next
          </Button>
        </div>
      )}
      <div key={review ? 'review' : start} className="source-links min-h-24 min-w-0 divide-y px-1">
        {page.map(({ note, index, title, detail }) => {
          const checked = selected.has(index);
          const read = 'Read full text of note ' + (index + 1);
          const label = (
            <span className="min-w-0">
              <span className="text-muted-foreground tabular-nums">{index + 1}. </span>
              <bdi>{single && !note.name ? 'Untitled' : title}</bdi>
              {'references' in note && note.references.length > 0 && (
                <small>
                  {' '}
                  · {note.references.length} {note.references.length === 1 ? 'link' : 'links'} excluded
                </small>
              )}
              {!single && (
                <small className="block" dir="auto">
                  {detail}
                </small>
              )}
              {'duplicate' in note && note.duplicate && <strong className="block text-xs">{note.duplicate}</strong>}
            </span>
          );
          return (
            <div key={index} className="py-1">
              <div className="flex items-center gap-2">
                {review ? (
                  <div className="min-w-0 flex-1 py-2 font-medium">{label}</div>
                ) : (
                  <Label className="grid min-w-0 flex-1 leading-snug">
                    <Checkbox
                      checked={checked}
                      disabled={!checked && selected.size >= noteFileLimit}
                      onCheckedChange={(next) => {
                        const updated = new Set(selected);
                        if (next) updated.add(index);
                        else updated.delete(index);
                        select(updated);
                      }}
                    />
                    {label}
                  </Label>
                )}
                {note.body && !single && (
                  <Popover>
                    <PopoverTrigger
                      render={<Button variant="ghost" size="icon-sm" className="ui-touch-target" aria-label={read} />}
                    >
                      <ChevronDown />
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      aria-label={read}
                      className="max-h-[min(60dvh,var(--available-height))] w-96 max-w-[calc(100vw-2rem)] overflow-auto overscroll-contain"
                    >
                      <div className="whitespace-pre-wrap [overflow-wrap:anywhere] select-text" dir="auto">
                        {note.body}
                      </div>
                    </PopoverContent>
                  </Popover>
                )}
              </div>
              {single && note.body && (
                <div className="mb-2 bg-muted p-2 whitespace-pre-wrap select-text" dir="auto">
                  {note.body}
                </div>
              )}
            </div>
          );
        })}
        {!visible.length && <p>No notes match this search.</p>}
      </div>
    </>
  );
}

export function NoteFiles({
  space,
  personal,
  importing,
  close,
  onImport,
}: {
  space: Workspace;
  personal?: AccountLibrary;
  importing: boolean;
  close: () => void;
  onImport: () => void;
}) {
  const [trigger] = useState(() => document.activeElement);
  const [open, setOpen] = useState(true);
  const [snapshot] = useState(() =>
    personal ? { ...space, name: 'your REZICS account', notes: personal.notes } : space,
  );
  const [saved] = useState(() => (importing ? [] : (snapshot.notes ?? []).toSorted((a, b) => b.updated - a.updated)));
  const [file, setFile] = useState<{ name: string; plain: boolean; notes: FileReview }>();
  const [copyId, setCopyId] = useState<string>();
  const incoming = file?.notes;
  const [selected, select] = useState(new Set<number>());
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const [result, setResult] = useState('');
  const pending = useRef<AbortController | undefined>(undefined);
  const step = useRef<HTMLParagraphElement>(null);
  useEffect(() => () => pending.current?.abort(), []);

  function dismiss() {
    pending.current?.abort();
    setOpen(false);
  }

  function changeStep(next: boolean) {
    setReview(next);
    report('');
    setResult('');
    step.current?.focus();
  }

  const notes = importing ? (incoming ?? []) : saved;
  const matches = incoming?.filter((note) => note.duplicate).length ?? 0;
  const copies = incoming?.filter((note, index) => selected.has(index) && note.duplicate).length ?? 0;
  const single = review && !importing && selected.size === 1 ? saved.find((_, i) => selected.has(i)) : undefined;
  const issue = single && textFileIssue(single.body);

  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    report('');
    setBusy(true);
    try {
      const { plain, entries } = await readNoteFile(file);
      const rows = reviewNotes(space, entries);
      setFile({ name: file.name, plain, notes: rows });
      step.current?.focus();
      select(new Set(rows.flatMap((note, index) => (note.duplicate ? [] : [index]))));
    } catch (error) {
      report(errorText(error));
      input.value = '';
    } finally {
      setBusy(false);
    }
  }

  async function confirm(backup = false) {
    if (pending.current || !selected.size) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    report('');
    setResult('');
    try {
      if (incoming) {
        setCopyId(await restoreNotes(snapshot, incoming, selected, controller.signal));
        setResult('Imported ' + count + '. Skipped ' + (incoming.length - selected.size) + '.');
        onImport();
        step.current?.focus();
      } else {
        const filename = await downloadNotes(
          snapshot,
          saved.filter((_, i) => selected.has(i)),
          backup,
          controller.signal,
          personal?.account,
        );
        setResult(
          single && !backup
            ? 'Check Downloads for ' +
                filename +
                '. In Web Notes, sign in and choose Import & export → Import files (up to 1 MiB and 10,000 lines).'
            : (backup ? 'Backup' : 'Text file') + ' requested for ' + count + '. Check Downloads for progress.',
        );
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = errorText(error);
      report(
        importing && /quota/i.test(message)
          ? 'This browser profile is full. Go back and select fewer notes or free up space.'
          : message,
      );
    } finally {
      pending.current = undefined;
      setBusy(false);
    }
  }

  const done = !!result && importing;
  const action = importing ? 'Import' : 'Export';
  const count = selected.size + (selected.size === 1 ? ' note' : ' notes');
  return (
    <ResponsiveDialog
      title={done ? 'Import complete' : review ? 'Review ' + count : action + ' notes'}
      description={null}
      closeLabel={review && !importing ? (result ? 'Done' : 'Cancel') : 'Close'}
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
      finalFocus={() => trigger instanceof HTMLElement && trigger}
    >
      <div className="workspace-form flex max-h-[calc(85dvh-7.5rem)] flex-col gap-3 md:max-h-[calc(100dvh-10rem)] [&>*:not(.source-links)]:shrink-0">
        <p ref={step} tabIndex={-1} className="outline-none">
          {done ? 'Saved in ' : importing ? 'Add independent notes to ' : 'Saved notes from '}
          <bdi className="font-semibold text-foreground">{snapshot.name}</bdi>
          {done
            ? '. Open a note to edit it or add links.'
            : importing
              ? '. Existing notes stay unchanged.'
              : '. Unsaved edits and linked resources stay here.'}
        </p>
        {!importing && !review && <p>Select one note for Web Notes or several to read together.</p>}
        {importing && !file && (
          <Label className="grid min-w-0 gap-2">
            UTF-8 text (.txt) or Browser backup (.json)
            <Input
              type="file"
              accept=".txt,.json"
              disabled={busy}
              onChange={(event) => void choose(event.currentTarget)}
            />
          </Label>
        )}
        {importing && !file && (
          <p>Choose a file up to 2 MiB. A .txt file becomes one untitled note, including blank lines and dividers.</p>
        )}
        {!done && file && (
          <div className="actions">
            <bdi className="min-w-0 flex-1 truncate font-medium">{file.name}</bdi>
            {!review && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFile(undefined);
                  select(new Set());
                  step.current?.focus();
                }}
              >
                Change file
              </Button>
            )}
          </div>
        )}
        {!done && !review && matches > 0 && (
          <p>
            {matches} {matches === 1 ? 'entry matches' : 'entries match'} earlier imports or existing notes. Select a
            match to make another copy.
          </p>
        )}
        {!done && review && copies > 0 && (
          <strong>
            This will add {copies} extra {copies === 1 ? 'copy' : 'copies'} of previously imported or matching notes.
          </strong>
        )}
        {!review && notes.length > noteFileLimit && <p>Choose up to {noteFileLimit} notes per file.</p>}
        {!done && notes.length > 0 && <FileList notes={notes} selected={selected} select={select} review={review} />}
        {!done && review && file && (
          <p>
            {file.plain
              ? 'The whole file becomes one untitled note. You can edit the copy without changing the file.'
              : 'Only titles and text will be added. Use Add links in each note to choose references.'}
          </p>
        )}
        {review && !importing && !result && (
          <p>
            {single
              ? issue || 'Save .txt keeps just the body for Web Notes. Save backup keeps the title too.'
              : 'Save text combines titles and writing in one file. Use a JSON backup to keep notes separate.'}{' '}
            Check for private details. Files are unencrypted.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {busy && !review && <p role="status">Reading file…</p>}
        {result && <p role="status">{result}</p>}
        <footer className="actions">
          {(!review || importing) && (
            <Button variant="ghost" className="ui-control" onClick={dismiss}>
              {done ? 'Done' : 'Cancel'}
            </Button>
          )}
          {done && copyId && (
            <Button
              className="ui-control"
              onClick={async () => {
                try {
                  await openNote(snapshot.id, copyId);
                  dismiss();
                } catch (error) {
                  report(errorText(error));
                }
              }}
            >
              Open copy
            </Button>
          )}
          {!review && !!notes.length && (
            <Button className="ui-control" disabled={!selected.size || busy} onClick={() => changeStep(true)}>
              Review selection
            </Button>
          )}
          {review && !done && (
            <>
              <Button variant="ghost" className="ui-control" disabled={busy} onClick={() => changeStep(false)}>
                Back
              </Button>
              {importing ? (
                <Button className="ui-control" disabled={busy} onClick={() => void confirm()}>
                  {busy ? 'Importing…' : 'Import ' + selected.size}
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    className="ui-control"
                    disabled={busy || !!issue}
                    onClick={() => void confirm()}
                  >
                    {single ? 'Save .txt' : 'Save text'}
                  </Button>
                  <Button className="ui-control" disabled={busy} onClick={() => void confirm(true)}>
                    Save backup
                  </Button>
                </>
              )}
            </>
          )}
        </footer>
      </div>
    </ResponsiveDialog>
  );
}
