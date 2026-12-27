import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileInput,
  Highlighter,
  ArrowDown,
  Copy,
} from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Check } from '../controls';
import { useConversations } from '../conversation-services';
import { readingParts, type SavedClip } from './saved';
import { HighlightCopy } from './highlight-copy';
import { HighlightEditor, LinePicker, selectedWords } from './highlight-editor';
import { excerpt, location, savedText, type Highlight } from './highlights';
import { useCapture } from './services';
import { passageFile, readPassage } from './reading';

export function PassageInput({ open }: { open: (item: SavedClip) => void }) {
  const { selectPassage } = useCapture();
  const file = useRef<HTMLInputElement>(null);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);

  async function preview(chosen: File) {
    wait(true);
    fail('');
    try {
      const item = await readPassage(chosen);
      if (file.current) open(item);
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Could not read the file.');
    } finally {
      wait(false);
    }
  }

  return (
    <>
      <input
        ref={file}
        hidden
        type="file"
        accept=".json"
        onChange={(e) => {
          const chosen = selectPassage(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
          if (chosen) void preview(chosen);
        }}
      />
      <Button
        size="sm"
        variant="outline"
        className="ui-control-sm clip-import"
        title="Open passage file"
        aria-label="Open passage file"
        disabled={busy}
        onClick={() => {
          const sample = selectPassage();
          if (sample) void preview(sample);
          else file.current?.click();
        }}
      >
        <FileInput aria-hidden />{' '}
        <span>
          Open <span className="clip-file-kind">passage </span>file
        </span>
      </Button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function Transfer({ item }: { item: SavedClip }) {
  const { download } = useConversations();
  const [include, allow] = useState(false);
  const [error, fail] = useState(false);
  const output = passageFile(item);
  return (
    <NativeDisclosure
      label="Read on another device"
      onToggle={(e) => {
        if (!e.currentTarget.open) allow(false);
      }}
    >
      <div className="stack">
        <p>Anyone with this file can read it. Highlights, annotations, tags and surrounding text stay here.</p>
        <label className="field">
          Passage file preview
          <Textarea readOnly rows={6} value={output} />
        </label>
        <Check checked={include} set={allow}>
          Include the full address, citation, passage and reading position (part {item.reading!.part + 1})
        </Check>
        <Button
          className="ui-control-sm"
          size="sm"
          variant="outline"
          disabled={!include}
          onClick={() => {
            try {
              fail(false);
              download('passage.json', new Blob([output], { type: 'application/json' }));
            } catch {
              fail(true);
            }
          }}
        >
          <Download aria-hidden /> Save passage file
        </Button>
        {error && <p role="alert">Could not download. Try again.</p>}
        <small>
          Move the file privately. In Connect, open the file under Saved → Read later. Copies are independent. Delete
          the file separately.
        </small>
      </div>
    </NativeDisclosure>
  );
}

export function ClipSource({ item }: { item: SavedClip }) {
  return (
    <div className="clip-source">
      <h1 dir="auto">{item.title.trim() || 'Untitled clip'}</h1>
      <small>{[item.site.trim(), item.author, item.published].filter(Boolean).join(' · ')}</small>
      <a href={item.url} dir="ltr" target="_blank" rel="noreferrer noopener">
        {item.url} <ArrowUpRight aria-label="Open source" />
      </a>
    </div>
  );
}

export function Reader({
  item,
  webOrigin,
  initialStart,
  saveMarks,
  busy,
  error,
  back,
  backLabel,
  edit,
  move,
}: {
  item: SavedClip;
  webOrigin: string;
  initialStart?: number;
  saveMarks: (marks: Highlight[]) => Promise<boolean>;
  busy: boolean;
  error: string;
  back: () => void;
  backLabel: string;
  edit: () => void;
  move: (reading: SavedClip['reading']) => Promise<boolean>;
}) {
  const text = savedText(item);
  const parts = useMemo(() => readingParts(text), [text]);
  const marks = item.highlights ?? [];
  const [place, go] = useState(() => ({
    part: initialStart === undefined ? (item.reading?.part ?? 0) : location(parts, initialStart).part,
    start: initialStart,
  }));
  const { part, start } = place;
  const [draft, editMark] = useState<Highlight>();
  const [picking, pick] = useState(false);
  const [copying, review] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const activeRow = useRef<HTMLButtonElement>(null);
  const selected = marks.find((mark) => mark.start === start);
  const offset = parts.slice(0, part).reduce((sum, part) => sum + part.length, 0);
  const end = offset + parts[part]!.length;
  useLayoutEffect(() => {
    if (copying || picking || draft) {
      window.scrollTo(0, 0);
      return;
    }
    if (current.current) {
      // Keep the matching note visible in a scrolling desktop margin without moving the phone list.
      if (list.current && activeRow.current && list.current.scrollHeight > list.current.clientHeight) {
        list.current.scrollTop = activeRow.current.offsetTop - list.current.clientHeight / 3;
      }
      current.current.focus({ preventScroll: true });
      current.current.scrollIntoView({ block: 'center' });
    } else {
      window.scrollTo(0, 0);
      copy.current?.focus({ preventScroll: true });
    }
  }, [place, copying, picking, draft]);

  async function turn(part: number) {
    if (!item.reading || (await move({ ...item.reading, part }))) go({ part, start: undefined });
  }

  function choose(range: Highlight) {
    pick(false);
    editMark(marks.find((saved) => saved.start === range.start && saved.end === range.end) ?? range);
  }

  if (copying) return <HighlightCopy item={item} parts={parts} webOrigin={webOrigin} back={() => review(false)} />;
  if (draft)
    return (
      <HighlightEditor
        initial={draft}
        marks={marks}
        parts={parts}
        text={text}
        error={error}
        busy={busy}
        save={async (next, start) => {
          if (await saveMarks(next)) {
            editMark(undefined);
            go({ part, start });
          }
        }}
        cancel={() => editMark(undefined)}
      />
    );
  if (picking) return <LinePicker part={parts[part]!} offset={offset} cancel={() => pick(false)} choose={choose} />;

  let at = offset;
  const content = marks
    .filter((mark) => mark.start >= offset && mark.start < end)
    .map((mark) => {
      const before = text.slice(at, mark.start);
      at = mark.end;
      return (
        <span key={mark.start}>
          {before}
          <button
            type="button"
            className="clip-inline"
            ref={mark === selected ? current : undefined}
            aria-current={mark === selected || undefined}
            title={mark.note || 'Edit highlight'}
            aria-label={'Edit highlight · ' + location(parts, mark.start).label + ' · ' + excerpt(text, mark)}
            disabled={busy}
            onClick={() => {
              if (!selectedWords(body.current!, offset)) {
                go({ part, start: mark.start });
                editMark(mark);
              }
            }}
          >
            <mark>{excerpt(text, mark)}</mark>
          </button>
        </span>
      );
    });

  return (
    <div className="stack clip-reader">
      <header className="clip-status">
        <div className="row justify-between">
          <Button className="ui-control-sm" size="sm" variant="ghost" disabled={busy} onClick={back}>
            <ArrowLeft aria-hidden /> {backLabel}
          </Button>
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={busy}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const mark = selectedWords(body.current!, offset);
              if (mark) choose(mark);
              else pick(true);
            }}
          >
            <Highlighter className="clip-marker-icon" aria-hidden /> Highlight
          </Button>
          <Button className="ui-control-sm" size="sm" variant="ghost" disabled={busy} onClick={edit}>
            Clip details
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
      </header>
      <ClipSource item={item} />
      <div className="clip-desk">
        <div className="stack">
          <article className="clip-copy" ref={copy} tabIndex={-1}>
            <div className="row justify-between">
              <small dir="ltr">
                {parts.length > 1 && (
                  <>
                    <span role="status">
                      Part {part + 1} of {parts.length}
                    </span>{' '}
                    ·{' '}
                  </>
                )}
                Saved {item.quote ? 'passage' : 'text'} · {new Date(item.captured).toLocaleString()}
              </small>
              {!!marks.length && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ui-control-sm clip-jump"
                  onClick={() => {
                    list.current?.focus();
                    list.current?.scrollIntoView({ block: 'start' });
                  }}
                >
                  {marks.length} {marks.length === 1 ? 'highlight' : 'highlights'} <ArrowDown aria-hidden />
                </Button>
              )}
            </div>
            <div className="clip-words" ref={body} dir="auto">
              {content}
              {text.slice(at, end)}
            </div>
          </article>
          {parts.length > 1 && (
            <div>
              <div className="row justify-between">
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="outline"
                  disabled={busy || !part}
                  onClick={() => void turn(part - 1)}
                >
                  <ChevronLeft aria-hidden /> Previous
                </Button>
                <Button
                  className="ui-control-sm"
                  size="sm"
                  disabled={busy || part + 1 === parts.length}
                  onClick={() => void turn(part + 1)}
                >
                  Next <ChevronRight aria-hidden />
                </Button>
              </div>
              {item.reading && <small className="mt-2">Read later resumes at part {item.reading.part + 1}.</small>}
            </div>
          )}
        </div>
        <aside className="clip-marks" ref={list} tabIndex={-1} aria-label="Highlights in this clip">
          <h2>Highlights{marks.length ? ' · ' + marks.length : ''}</h2>
          {!marks.length && <p>Select words and choose Highlight, or choose Highlight first to pick a line.</p>}
          {!!marks.length && (
            <Button
              size="sm"
              variant="outline"
              className="ui-control-sm mb-2"
              disabled={busy}
              onClick={() => review(true)}
            >
              <Copy aria-hidden /> Copy highlights
            </Button>
          )}
          {marks.map((mark) => (
            <div key={mark.start} className="listing">
              <Button
                variant="ghost"
                className="entry"
                disabled={busy}
                ref={selected === mark ? activeRow : undefined}
                aria-current={selected === mark || undefined}
                onClick={() => go({ part: location(parts, mark.start).part, start: mark.start })}
              >
                <span>
                  <small>{location(parts, mark.start).label}</small>
                  <span className="clip-mark-preview" dir="auto">
                    {excerpt(text, mark)}
                  </span>
                  {mark.note && (
                    <span className="clip-line-note" dir="auto">
                      {mark.note}
                    </span>
                  )}
                </span>
              </Button>
            </div>
          ))}
        </aside>
      </div>
      {item.quote && item.reading && <Transfer item={item} key={part} />}
      {item.reading && (
        <div className="clip-remove">
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void move(undefined)}
          >
            Remove from Read later
          </Button>
          <small>Clears your place. Keeps the clip, highlights and notes in All clips.</small>
        </div>
      )}
    </div>
  );
}
