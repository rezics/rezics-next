import { useRef, useState } from 'react';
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
  choose,
  cancel,
}: {
  part: string;
  offset: number;
  choose: (value: Highlight) => void;
  cancel: () => void;
}) {
  return (
    <section
      className="stack"
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancel();
      }}
    >
      <div className="row justify-between">
        <h1>Choose a line</h1>
        <Button autoFocus className="ui-control-sm" size="sm" variant="outline" onClick={cancel}>
          Cancel
        </Button>
      </div>
      <p>For a shorter highlight, go back, select words in the saved copy and choose Highlight.</p>
      <div>
        {Array.from(part.matchAll(/[^\r\n]+/g), (match) => {
          const start = offset + match.index;
          return (
            match[0].trim() && (
              <div key={start} className="listing">
                <Button
                  className="entry"
                  variant="ghost"
                  dir="auto"
                  onClick={() => choose({ start, end: start + match[0].length, note: '' })}
                >
                  {match[0]}
                </Button>
              </div>
            )
          );
        })}
      </div>
    </section>
  );
}

export function HighlightEditor({
  initial,
  text,
  parts,
  marks,
  save,
  cancel,
  busy,
  error,
}: {
  initial: Highlight;
  text: string;
  parts: string[];
  marks: Highlight[];
  save: (next: Highlight[], start?: number) => void;
  cancel: () => void;
  busy: boolean;
  error: string;
}) {
  const [note, set] = useState(initial.note);
  const [confirm, ask] = useState(false);
  const remove = useRef<HTMLButtonElement>(null);
  function keep() {
    ask(false);
    requestAnimationFrame(() => remove.current?.focus());
  }
  const editing = marks.includes(initial);
  const others = marks.filter((mark) => mark !== initial);
  const next = [...others, { ...initial, note: note.trim() }].sort((a, b) => a.start - b.start);
  const warning = highlightError(text, next);
  return (
    <fieldset
      disabled={busy}
      className="stack clip-highlight-editor"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || busy) return;
        if (confirm) keep();
        else cancel();
      }}
    >
      <div>
        <h1>{editing ? 'Edit highlight' : 'New highlight'}</h1>
        <small>{location(parts, initial.start).label}</small>
      </div>
      <blockquote className="clip-passage rounded-e-xl" dir="auto" tabIndex={0}>
        {excerpt(text, initial)}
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
                set(event.currentTarget.value);
              }}
            />
          </label>
          <small>
            Visible to anyone using this browser profile. {note.length} / {noteLimit}
          </small>
          {error && <p role="alert">{error}</p>}
        </>
      )}
      {confirm && <p role="alert">Remove this highlight and its note? The saved text stays intact.</p>}
      <div className="row">
        {confirm ? (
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
              <Button size="sm" className="ui-control-sm" onClick={() => save(next, initial.start)}>
                {editing ? 'Save changes' : 'Save highlight'}
              </Button>
            )}
            <Button autoFocus={!!warning} size="sm" variant="outline" className="ui-control-sm" onClick={cancel}>
              Cancel
            </Button>
            {editing && (
              <Button ref={remove} size="sm" variant="ghost" className="ui-control-sm" onClick={() => ask(true)}>
                Remove highlight
              </Button>
            )}
          </>
        )}
      </div>
    </fieldset>
  );
}
