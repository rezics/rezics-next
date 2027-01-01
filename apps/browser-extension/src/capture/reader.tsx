import { clipTime } from './clip-time';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileInput,
  Highlighter,
  Bookmark,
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
import { HighlightEditor, LinePicker, selectedWords, UnfinishedHighlight } from './highlight-editor';
import { excerpt, location, savedText, type Highlight } from './highlights';
import { useCapture } from './services';
import { inbox, stateNames } from './inbox-labels';
import { useReadingSize } from './reading-size';
import { placeLabel, progress } from './position';
import { passageFile, queuePlace, readPassage } from './reading';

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
        <FileInput aria-hidden /> <span>Open passage file</span>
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
          Include the full address, citation, passage and part number only (part {item.reading!.part + 1})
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
      {item.url && (
        <a href={item.url} dir="ltr" target="_blank" rel="noreferrer noopener">
          {item.url} <ArrowUpRight aria-label="Open source" />
        </a>
      )}
    </div>
  );
}

export function Reader({
  item,
  webOrigin,
  initialStart,
  changed,
  refresh,
  saveMarks,
  saveSeparate,
  saveDraft,
  busy,
  error,
  back,
  backLabel,
  edit,
  move,
  finish,
}: {
  item: SavedClip;
  webOrigin: string;
  initialStart?: number;
  changed?: SavedClip;
  refresh?: (item: SavedClip) => void;
  saveMarks: (marks: Highlight[]) => Promise<boolean>;
  saveSeparate?: (marks: Highlight[]) => Promise<boolean>;
  saveDraft?: (highlightDraft?: Highlight) => Promise<void>;
  busy: boolean;
  error: string;
  back: () => void;
  backLabel: string;
  edit: () => void;
  finish?: () => void;
  move: (reading: SavedClip['reading']) => Promise<boolean>;
}) {
  const text = savedText(item);
  const { reading, highlightDraft } = item;
  const typography = useReadingSize();
  const parts = useMemo(() => readingParts(text), [text]);
  const marks = item.highlights ?? [];
  const [place, go] = useState(() => ({
    part: initialStart === undefined ? (item.reading?.part ?? 0) : location(parts, initialStart).part,
    start: initialStart,
  }));
  const { part, start } = place;
  const [draft, editMark] = useState<Highlight>();
  const [picking, pick] = useState<'place' | 'highlight'>();
  const highlightButton = useRef<HTMLButtonElement>(null);
  const placeButton = useRef<HTMLButtonElement>(null);
  const returnView = useRef<{ top: number; place: typeof place; trigger: typeof highlightButton } | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const [copying, review] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const activeRow = useRef<HTMLButtonElement>(null);
  const away = reading && (start !== undefined || reading.part !== part);
  const selected = marks.find((mark) => mark.start === start);
  const offset = parts.slice(0, part).reduce((sum, part) => sum + part.length, 0);
  const end = offset + parts[part]!.length;
  const adopt = useEffectEvent((next: SavedClip) => {
    if (next.revision > item.revision) refresh?.(next);
  });
  // The text for an ID is immutable. Keep the viewport, and never replace
  // the marks beneath a pending highlight, export or bookmark choice.
  useEffect(() => {
    if (changed && !busy && !picking && !draft && !copying) adopt(changed);
  }, [changed, busy, picking, draft, copying]);
  useLayoutEffect(() => {
    if (copying || picking || draft) {
      window.scrollTo(0, 0);
      return;
    }
    const previous = returnView.current;
    returnView.current = null;
    // Cancelling a picker keeps the reader's viewport. A saved position or mark sets a new place.
    if (previous?.place === place) {
      previous.trigger.current?.focus({ preventScroll: true });
      window.scrollTo(0, previous.top);
      return;
    }
    if (current.current) {
      // Keep the matching note visible in a scrolling desktop margin without moving the phone list.
      if (list.current && activeRow.current && list.current.scrollHeight > list.current.clientHeight) {
        list.current.scrollTop = activeRow.current.offsetTop - list.current.clientHeight / 3;
      }
      current.current.focus({ preventScroll: true });
      current.current.scrollIntoView({ block: 'center' });
    } else if (anchor.current) {
      anchor.current.focus({ preventScroll: true });
      anchor.current.scrollIntoView({ block: 'center' });
    } else {
      window.scrollTo(0, 0);
      copy.current?.focus({ preventScroll: true });
    }
  }, [place, copying, picking, draft]);

  async function turn(part: number) {
    const first = parts[part]!.search(/\S/u);
    if (!reading || (await move({ ...reading, part, start: !part && first >= 0 ? first : undefined })))
      go({ part, start: undefined });
  }

  async function bookmark(range: Highlight) {
    let point = range.start + excerpt(text, range).search(/\S/u);
    if (point > offset && /[\uDC00-\uDFFF]/.test(text[point]!) && /[\uD800-\uDBFF]/.test(text[point - 1]!)) point--;
    if (await move({ added: reading?.added ?? queuePlace().added, part, start: point })) {
      pick(undefined);
      window.getSelection()?.removeAllRanges();
      go({ part, start: undefined });
    }
  }

  function choose(range: Highlight) {
    pick(undefined);
    editMark(marks.find((saved) => saved.start === range.start && saved.end === range.end) ?? range);
  }

  if (copying && refresh)
    return (
      <HighlightCopy
        item={item}
        parts={parts}
        webOrigin={webOrigin}
        back={() => review(false)}
        leave={back}
        backLabel={backLabel}
        refresh={(next) => {
          if (
            start !== undefined &&
            !next.highlights?.some((mark) => mark.start === start && mark.end === selected?.end)
          )
            go({ part, start: undefined });
          refresh(next);
        }}
      />
    );
  if (draft && highlightDraft && (draft.start !== highlightDraft.start || draft.end !== highlightDraft.end))
    return (
      <UnfinishedHighlight
        text={text}
        parts={parts}
        highlightDraft={highlightDraft}
        resume={() => choose(highlightDraft)}
        back={() => editMark(undefined)}
        label="Back to reading"
      />
    );
  if (draft)
    return (
      <HighlightEditor
        initial={draft}
        saveSeparate={
          saveSeparate
            ? async (next) => {
                if (await saveSeparate(next)) {
                  editMark(undefined);
                  go({ part: location(parts, draft.start).part, start: draft.start });
                }
              }
            : undefined
        }
        pending={highlightDraft}
        saveDraft={saveDraft}
        marks={marks}
        parts={parts}
        text={text}
        error={error}
        busy={busy}
        save={async (next, start) => {
          if (await saveMarks(next)) {
            editMark(undefined);
            go({ part: location(parts, draft.start).part, start });
          }
        }}
        cancel={() => editMark(undefined)}
      />
    );
  if (picking)
    return (
      <LinePicker
        part={parts[part]!}
        offset={offset}
        savingPlace={picking === 'place'}
        busy={busy}
        error={error}
        cancel={() => pick(undefined)}
        choose={picking === 'place' ? bookmark : choose}
      />
    );

  // Keep the saved string intact for selection, including a place inside an existing highlight.
  function words(from: number, to: number) {
    const point = reading?.start;
    if (point === undefined || point < from || point >= to) return text.slice(from, to);
    const token = text.slice(point, to).match(/^\S{1,24}/u)?.[0];
    if (!token) return text.slice(from, to);
    const until = point + token.length;
    return (
      <>
        {text.slice(from, point)}
        <span ref={anchor} className="clip-place" aria-current="location" tabIndex={-1} title="Saved place">
          {text.slice(point, until)}
        </span>
        {text.slice(until, to)}
      </>
    );
  }

  let at = offset;
  const content = marks
    .filter((mark) => mark.start >= offset && mark.start < end)
    .map((mark) => {
      const before = words(at, mark.start);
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
                choose(mark);
              }
            }}
          >
            <mark>{words(mark.start, mark.end)}</mark>
          </button>
        </span>
      );
    });

  return (
    <div className="stack clip-reader">
      <header className="clip-status" data-extra={!!highlightDraft || !!away}>
        <div className="row justify-between">
          <Button className="ui-control-sm" size="sm" variant="ghost" disabled={busy} onClick={back}>
            <ArrowLeft aria-hidden /> <span className="clip-back-label">{backLabel}</span>
          </Button>
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={busy}
            ref={highlightButton}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              returnView.current = { top: window.scrollY, place, trigger: highlightButton };
              const mark = selectedWords(body.current!, offset);
              if (mark) choose(mark);
              else pick('highlight');
            }}
          >
            <Highlighter className="clip-marker-icon" aria-hidden /> Highlight
          </Button>
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={busy}
            ref={placeButton}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const range = selectedWords(body.current!, offset);
              if (range) void bookmark(range);
              else {
                returnView.current = { top: window.scrollY, place, trigger: placeButton };
                pick('place');
              }
            }}
          >
            <Bookmark aria-hidden className="clip-marker-icon" /> {reading ? 'Save place' : 'Read later'}
          </Button>
          {typography.toggle}
        </div>
        {reading && away && (
          <div className="row mt-1">
            <Button
              className="ui-control-sm"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => go({ part: reading.part, start: undefined })}
            >
              <Bookmark aria-hidden /> Saved place
            </Button>
            <small role="status">{placeLabel(reading, parts)}</small>
          </div>
        )}

        {highlightDraft && (
          <div className="row mt-1">
            <Button
              className="ui-control-sm"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => choose(highlightDraft)}
            >
              Resume highlight draft
            </Button>
            <small>{location(parts, highlightDraft.start).label}</small>
          </div>
        )}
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
                Saved {item.quote ? 'passage' : 'text'} · {clipTime(item.captured)}
                {reading && (
                  <span className="block">
                    {inbox.added} · {clipTime(reading.added)}
                  </span>
                )}
              </small>
              <div className="row">
                <Button className="ui-control-sm" size="sm" variant="ghost" disabled={busy} onClick={edit}>
                  Clip details
                </Button>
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
            </div>
            <div className="clip-words" ref={body} dir="auto" style={{ fontSize: typography.size }}>
              {content}
              {words(at, end)}
            </div>
          </article>
          {parts.length > 1 && (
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
          )}
          {reading && (
            <div className="row justify-between">
              <small role="status">
                {stateNames[progress(reading)]} · {placeLabel(reading, parts)}
              </small>
              <div className="row">
                {finish && (
                  <Button size="sm" className="ui-control-sm" disabled={busy} onClick={finish}>
                    {inbox.done}
                  </Button>
                )}
                {!reading.finished && (
                  <Button
                    size="sm"
                    className="ui-control-sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void move({ ...reading, finished: true })}
                  >
                    {inbox.finish}
                  </Button>
                )}
                {progress(reading) !== 'Unread' && (
                  <Button
                    size="sm"
                    className="ui-control-sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={async () => {
                      if (await move({ added: reading.added, part: 0 })) go({ part: 0, start: undefined });
                    }}
                  >
                    Mark unread &amp; restart
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
        <aside className="clip-marks" ref={list} tabIndex={-1} aria-label="Highlights in this clip">
          <h2>Highlights{marks.length ? ' · ' + marks.length : ''}</h2>
          {!marks.length && <p>Select words and choose Highlight, or choose Highlight first to pick a line.</p>}
          {!!item.url && !!marks.length && (
            <Button
              size="sm"
              variant="outline"
              className="ui-control-sm mb-2"
              disabled={busy}
              ref={copyButton}
              onClick={() => {
                returnView.current = { top: window.scrollY, place, trigger: copyButton };
                review(true);
              }}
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
      {item.quote && item.reading && <Transfer item={item} key={item.revision} />}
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
