import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { excerpt, highlightError, location, noteLimit, type Highlight } from './highlights';

export function selectedWords(body: HTMLElement, offset: number): Highlight | undefined {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (!body.contains(range.commonAncestorContainer)) return;
  // Range.toString includes the preceding text across inline highlights, even for a reverse selection.
  const before = range.cloneRange();
  before.selectNodeContents(body);
  before.setEnd(range.startContainer, range.startOffset);
  const words = range.toString();
  if (!words.trim()) return;
  const start = offset + before.toString().length;
  return { start, end: start + words.length, note: '' };
}

export function LinePicker({
  part,
  offset,
  savingPlace,
  busy,
  error,
  choose,
  cancel,
}: {
  part: string;
  offset: number;
  savingPlace: boolean;
  busy: boolean;
  error: string;
  choose: (value: Highlight) => void;
  cancel: () => void;
}) {
  return (
    <section
      className="stack"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy) cancel();
      }}
    >
      <div className="row justify-between">
        <h1>{savingPlace ? 'Save reading place' : 'Choose a line'}</h1>
        <Button disabled={busy} autoFocus className="ui-control-sm" size="sm" variant="outline" onClick={cancel}>
          Cancel
        </Button>
      </div>
      {savingPlace ? (
        <p>Choose where to resume in Read later. Or go back and select exact words first.</p>
      ) : (
        <p>For a shorter highlight, go back, select words in the saved copy and choose Highlight.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div>
        {Array.from(part.matchAll(/[^\r\n]+/g), (match) => {
          const start = offset + match.index;
          return (
            match[0].trim() && (
              <div key={start} className="listing">
                <Button
                  disabled={busy}
                  className="entry"
                  variant="ghost"
                  dir="auto"
                  onClick={() => choose({ start, end: start + match[0].length, note: '' })}
                >
                  <span>
                    <small>Character {Array.from(part.slice(0, match.index)).length + 1}</small>
                    {match[0]}
                  </span>
                </Button>
              </div>
            )
          );
        })}
      </div>
    </section>
  );
}

export function UnfinishedHighlight({
  text,
  parts,
  highlightDraft,
  resume,
  back,
  label,
}: {
  text: string;
  parts: string[];
  highlightDraft: Highlight;
  resume: () => void;
  back: () => void;
  label: string;
}) {
  return (
    <section className="stack">
      <h1>Unfinished highlight</h1>
      <p>Finish or discard the draft in this clip before editing another highlight.</p>
      <small>{location(parts, highlightDraft.start).label}</small>
      <blockquote className="clip-passage">{excerpt(text, highlightDraft)}</blockquote>
      <div className="row">
        <Button size="sm" className="ui-control-sm" autoFocus onClick={resume}>
          Resume highlight draft
        </Button>
        <Button size="sm" className="ui-control-sm" variant="outline" onClick={back}>
          {label}
        </Button>
      </div>
    </section>
  );
}

export function HighlightEditor({
  initial,
  context,
  pending,
  saveDraft,
  saveSeparate,
  text,
  parts,
  marks,
  save,
  cancel,
  busy,
  error,
}: {
  initial: Highlight;
  context?: { before: string; after: string };
  pending?: Highlight;
  saveDraft?: (draft?: Highlight) => Promise<void>;
  saveSeparate?: (marks: Highlight[]) => void;
  text: string;
  parts: string[];
  marks: Highlight[];
  save: (next: Highlight[], start?: number) => void;
  cancel: () => void;
  busy: boolean;
  error: string;
}) {
  const [note, set] = useState(pending?.note ?? initial.note);
  const [write, wait] = useState<'saving' | 'leaving'>();
  const writing = !!write;
  const [failure, fail] = useState('');
  const original = marks.find((mark) => mark.start === initial.start && mark.end === initial.end);
  const changed = note !== (pending?.note ?? original?.note ?? '');
  const [confirm, ask] = useState(false);
  const [discard, askDiscard] = useState(false);
  const remove = useRef<HTMLButtonElement>(null);
  function keep() {
    ask(false);
    requestAnimationFrame(() => remove.current?.focus());
  }
  const editing = !!original;
  const others = marks.filter((mark) => mark !== original);
  const next = [...others, { ...initial, note: note.trim() }].sort((a, b) => a.start - b.start);
  const warning = highlightError(text, next);

  async function store(value?: Highlight, leave = false) {
    if (!saveDraft) return;
    wait(leave ? 'leaving' : 'saving');
    fail('');
    try {
      await saveDraft(value);
      if (leave) cancel();
    } catch (problem) {
      fail(problem instanceof Error ? problem.message : 'Could not keep the draft. Copy your note before leaving.');
    } finally {
      wait(undefined);
    }
  }

  // Cancel the pending checkpoint synchronously before a save, discard or navigation can supersede it.
  useLayoutEffect(() => {
    if (!saveDraft || !changed || warning || busy || writing || failure || error || confirm) return;
    const timer = window.setTimeout(() => void store({ ...initial, note }), 650);
    return () => window.clearTimeout(timer);
  });

  function leave() {
    if (!saveDraft && changed) return askDiscard(true);
    if (changed && !warning && !failure && !error) void store({ ...initial, note }, true);
    else cancel();
  }
  return (
    <fieldset
      disabled={busy || write === 'leaving'}
      className="stack clip-highlight-editor"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || busy || writing) return;
        if (discard) askDiscard(false);
        else if (confirm) keep();
        else if (!failure && !error) leave();
      }}
    >
      <div>
        <h1>{editing ? 'Edit highlight' : 'New highlight'}</h1>
        <small>{location(parts, initial.start).label}</small>
      </div>
      <blockquote className="clip-passage rounded-e-xl" dir="auto" tabIndex={0}>
        {context ? (
          <>
            {context.before}
            <mark>{excerpt(text, initial)}</mark>
            {context.after}
          </>
        ) : (
          excerpt(text, initial)
        )}
      </blockquote>
      {warning ? (
        <p role="alert">{warning}</p>
      ) : (
        <>
          <label className="field">
            Private note (optional)
            <Textarea
              autoFocus
              dir="auto"
              rows={4}
              maxLength={noteLimit}
              value={note}
              onChange={(event) => {
                ask(false);
                askDiscard(false);
                fail('');
                set(event.currentTarget.value);
              }}
            />
          </label>
          <small>
            {saveDraft ? 'Visible to anyone using this browser profile.' : 'Saved notes follow this account.'}{' '}
            {note.length} / {noteLimit}
          </small>
          <small role="status">
            {!saveDraft
              ? 'Finish this highlight to keep your changes. Drafts stay in this view.'
              : writing
                ? 'Keeping draft…'
                : changed || failure
                  ? 'Draft not saved yet.'
                  : pending
                    ? 'Draft saved on this device.'
                    : 'Draft notes save on this device after a pause.'}
          </small>
          {(failure || error) && <p role="alert">{failure || error}</p>}
        </>
      )}
      {confirm && <p role="alert">Remove this highlight and its note? The saved text stays intact.</p>}
      {discard && <p role="alert">Discard your unsaved note?</p>}
      <fieldset disabled={writing} className="row">
        {discard ? (
          <>
            <Button autoFocus size="sm" variant="outline" className="ui-control-sm" onClick={() => askDiscard(false)}>
              Keep editing
            </Button>
            <Button size="sm" variant="destructive" className="ui-control-sm" onClick={cancel}>
              Discard changes
            </Button>
          </>
        ) : confirm ? (
          <>
            <Button key="keep" autoFocus size="sm" variant="outline" className="ui-control-sm" onClick={keep}>
              Keep highlight
            </Button>
            <Button size="sm" variant="destructive" className="ui-control-sm" onClick={() => save(others)}>
              Remove
            </Button>
          </>
        ) : (
          <>
            {!warning && (
              <Button
                size="sm"
                className="ui-control-sm"
                onClick={() => (saveSeparate ? saveSeparate(next) : save(next, initial.start))}
              >
                {saveSeparate ? 'Save clip separately' : editing ? 'Save changes' : 'Save highlight'}
              </Button>
            )}
            <Button autoFocus={!!warning} size="sm" variant="outline" className="ui-control-sm" onClick={leave}>
              {!saveDraft
                ? 'Cancel'
                : failure || error
                  ? 'Leave without changes'
                  : pending || changed
                    ? 'Keep draft'
                    : 'Cancel'}
            </Button>
            {pending && (
              <Button size="sm" variant="ghost" className="ui-control-sm" onClick={() => void store(undefined, true)}>
                Discard draft
              </Button>
            )}
            {editing && !saveSeparate && (
              <Button ref={remove} size="sm" variant="ghost" className="ui-control-sm" onClick={() => ask(true)}>
                Remove highlight
              </Button>
            )}
          </>
        )}
      </fieldset>
    </fieldset>
  );
}
