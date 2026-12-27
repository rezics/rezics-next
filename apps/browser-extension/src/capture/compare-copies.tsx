import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Check } from '../controls';
import { useCapture } from './services';
import { Reference } from './choice';
import { excerpt, location, readingParts, savedText, type Highlight } from './highlights';
import type { ClipCursor, SavedClip } from './saved';
import { carry, copies, differences, occurrences, type Change, type Copy, type Transfer } from './snapshots';
import './compare-copies.css';

function Identity({ item }: { item: Copy }) {
  return (
    <span className="copy-id block">
      <strong dir="auto">{item.title}</strong>
      <small>
        {new Date(item.captured).toLocaleString()} · {item.mode}
      </small>
    </span>
  );
}

function Steps({ noun, page, count, go }: { noun: string; page: number; count: number; go: (page: number) => void }) {
  return (
    <div className="row justify-between">
      <Button
        size="icon-sm"
        className="ui-touch-target"
        variant="outline"
        aria-label={'Previous ' + noun}
        disabled={!page}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft />
      </Button>
      <span role="status">
        {noun} {page + 1} of {count}
      </span>
      <Button
        size="icon-sm"
        className="ui-touch-target"
        variant="outline"
        aria-label={'Next ' + noun}
        disabled={page + 1 >= count}
        onClick={() => go(page + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

function Context({ text, range }: { text: string; range: Change }) {
  const { start, end } = range;
  return (
    <span className="copy-context block" dir="auto">
      {start > 74 && '…'}
      {text.slice(Math.max(0, start - 74), start)}
      {start === end ? (
        <span className="copy-gap" aria-label="No words here">
          ∣
        </span>
      ) : (
        <mark>{text.slice(start, end)}</mark>
      )}
      {text.slice(end, end + 74)}
      {end + 74 < text.length && '…'}
    </span>
  );
}

function Difference({ text, range, side }: { text: string; range: Change; side: string }) {
  const parts = useMemo(() => readingParts(text.slice(range.start, range.end)), [text, range]);
  const [page, go] = useState(0);
  const start = range.start + parts.slice(0, page).reduce((sum, s) => sum + s.length, 0);
  return (
    <div className="stack">
      <small>
        {side} · {range.start === range.end ? 'No text here' : location(readingParts(text), start).label}
      </small>
      <Context text={text} range={{ start, end: start + parts[page]!.length }} />
      {parts.length > 1 && <Steps noun="Section" page={page} count={parts.length} go={go} />}
    </div>
  );
}

function Changes({ source, target }: { source: SavedClip; target: SavedClip }) {
  const a = savedText(source),
    b = savedText(target);
  const changes = useMemo(() => differences(a, b), [a, b]);
  const [page, go] = useState(0);
  const change = changes[page];
  if (!change) return <p>The saved words are identical. Each copy keeps its own annotations.</p>;
  return (
    <div className="stack">
      <Steps noun="Difference" page={page} count={changes.length} go={go} />
      <div className="copy-pair" key={page}>
        <Difference side="From" text={a} range={change[0]} />
        <Difference side="To" text={b} range={change[1]} />
      </div>
    </div>
  );
}

type Choice = Transfer['choice'];

function PlaceHighlight({
  source,
  target,
  mark,
  submit,
  busy,
}: {
  source: SavedClip;
  target: SavedClip;
  mark: Highlight;
  submit: (choice: Choice) => void;
  busy: boolean;
}) {
  const body = savedText(target);
  const original = excerpt(savedText(source), mark);
  const [words, setWords] = useState(original);
  const [note, include] = useState(false);
  const [page, go] = useState(0);
  const [start, choose] = useState<number>();
  const starts = useMemo(() => occurrences(body, words), [body, words]);
  const parts = useMemo(() => readingParts(body), [body]);
  const choice: Choice | undefined =
    start === undefined ? undefined : { kind: 'highlight', original: mark.start, start, words, note };
  let warning = '';
  if (choice) {
    try {
      carry({ source, target, choice }, source, target);
    } catch (error) {
      warning = (error as Error).message;
    }
  }
  function reset() {
    choose(undefined);
    include(false);
  }
  return (
    <fieldset disabled={busy} className="stack">
      <div className="copy-pair">
        <div className="stack">
          <small>From · {location(readingParts(savedText(source)), mark.start).label}</small>
          <Context text={savedText(source)} range={mark} />
          {mark.note && (
            <div>
              <small>Private highlight note</small>
              <div className="whitespace-pre-wrap" dir="auto">
                {mark.note}
              </div>
            </div>
          )}
        </div>
        <div className="stack">
          <label className="field">
            Words in the destination
            <Textarea
              dir="auto"
              rows={2}
              value={words}
              maxLength={1200}
              onChange={(event) => {
                setWords(event.currentTarget.value);
                reset();
                go(0);
              }}
            />
          </label>
          {!starts.length ? (
            <p role="status">
              No exact match. Enter the corrected wording or leave the highlight on its original copy.
            </p>
          ) : (
            <p role="status">
              {starts.length === 1 ? 'One exact match.' : starts.length + ' exact matches.'} Choose the intended
              passage.
            </p>
          )}
          {starts.slice(page * 4, page * 4 + 4).map((at, index) => (
            <div className="listing" key={at}>
              <Button
                className="entry"
                variant="ghost"
                aria-pressed={start === at}
                onClick={() => {
                  include(false);
                  choose(start === at ? undefined : at);
                }}
              >
                <span className="min-w-0">
                  <small>
                    Match {page * 4 + index + 1} · {location(parts, at).label}
                  </small>
                  <Context text={body} range={{ start: at, end: at + words.length }} />
                </span>
              </Button>
            </div>
          ))}
          {starts.length > 4 && (
            <Steps
              noun="Match page"
              page={page}
              count={Math.ceil(starts.length / 4)}
              go={(n) => {
                reset();
                go(n);
              }}
            />
          )}
        </div>
      </div>
      {warning ? (
        <p role="alert">{warning}</p>
      ) : (
        choice && (
          <div className="stack copy-action">
            <strong>To · {location(parts, choice.start).label}</strong>
            {words !== original && <p>The wording changed. The original highlight stays on its saved copy.</p>}
            {mark.note && (
              <Check checked={note} set={include}>
                Include the private highlight note
              </Check>
            )}
            <Button className="ui-control-sm" size="sm" onClick={() => submit(choice)}>
              {note ? 'Copy highlight and note' : 'Copy highlight only'}
            </Button>
          </div>
        )
      )}
    </fieldset>
  );
}

function Pair({
  source,
  target,
  submit,
  busy,
}: {
  source: SavedClip;
  target: SavedClip;
  submit: (choice: Choice) => void;
  busy: boolean;
}) {
  const [selected, select] = useState<Highlight | 'annotation'>();
  const marks = source.highlights ?? [];
  const parts = useMemo(() => readingParts(savedText(source)), [source]);
  return (
    <>
      <div className="copy-pair">
        {([source, target] as const).map((item, index) => (
          <div key={item.id}>
            <small>{index ? 'To · Open copy' : 'From · Selected copy'}</small>
            <Identity item={item} />
            <small>{[item.site, item.author, item.published].filter(Boolean).join(' · ')}</small>
            <Reference id={item.id} label="Clip" peers={[source.id, target.id]} />
          </div>
        ))}
      </div>
      {selected ? (
        <>
          <Button
            autoFocus
            className="ui-control-sm self-start"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => select(undefined)}
          >
            <ArrowLeft aria-hidden /> Back to differences
          </Button>
          {selected === 'annotation' ? (
            <div className="stack">
              <h2>Private clip annotation</h2>
              <pre dir="auto" className="raw box">
                {source.note}
              </pre>
              {target.note ? (
                <p>The destination already has an annotation. Both notes stay in place.</p>
              ) : (
                <Button
                  className="ui-control-sm"
                  size="sm"
                  disabled={busy}
                  onClick={() => submit({ kind: 'annotation' })}
                >
                  Copy private annotation
                </Button>
              )}
            </div>
          ) : (
            <PlaceHighlight source={source} target={target} mark={selected} busy={busy} submit={submit} />
          )}
        </>
      ) : (
        <>
          <Changes source={source} target={target} />
          <section className="copy-action">
            <h2>Bring into the open copy</h2>
            <p>Both copies stay on this device. Only what you choose is copied.</p>
            {source.note.trim() && (
              <Button className="ui-control-sm mt-3" size="sm" variant="outline" onClick={() => select('annotation')}>
                Review private annotation
              </Button>
            )}
            {!marks.length && <p>No saved highlights in this source.</p>}
            {target.highlightDraft && !!marks.length && (
              <p>Finish the draft in the open copy before adding a highlight.</p>
            )}
            {marks.map((mark) => (
              <div key={mark.start} className="listing">
                <Button
                  className="entry"
                  variant="ghost"
                  disabled={!!target.highlightDraft}
                  onClick={() => select(mark)}
                >
                  <span className="min-w-0" dir="auto">
                    {excerpt(savedText(source), mark)}
                    <small>
                      {location(parts, mark.start).label}
                      {mark.note && ' · Private note'}
                    </small>
                  </span>
                  <ArrowRight aria-hidden />
                </Button>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}

export function CompareCopies({
  target,
  close,
  done,
}: {
  target: SavedClip;
  close: () => void;
  done: (item: SavedClip, start?: number) => void;
}) {
  const port = useCapture();
  const [marked, filter] = useState(false);
  const [history, turn] = useState<ClipCursor[]>([]);
  const [result, show] = useState<Awaited<ReturnType<typeof copies>>>();
  const [source, select] = useState<SavedClip>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [version, refresh] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (source) return;
    const controller = new AbortController();
    show(undefined);
    fail('');
    void copies(port, target, marked, history.at(-1), controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) show(rows);
      },
      (e) => {
        if (!controller.signal.aborted) fail(e.message);
      },
    );
    return () => controller.abort();
  }, [port, target, marked, history, source, version]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [history, source]);
  async function open(row: Copy) {
    wait(true);
    fail('');
    try {
      const pair = await port.readSelection([row.id, target.id]);
      const other = pair.get(row.id);
      if (!other || other.revision !== row.revision) throw Error('Source changed or deleted. Refresh copies.');
      if (pair.get(target.id)?.revision !== target.revision)
        throw Error('Destination changed or deleted. Reopen it from Saved.');
      select(other);
    } catch (error) {
      fail((error as Error).message);
    } finally {
      wait(false);
    }
  }
  async function submit(choice: Choice) {
    if (!source) return;
    wait(true);
    fail('');
    try {
      const next = await port.copyAnnotation({ source, target, choice });
      done(next, choice.kind === 'highlight' ? choice.start : undefined);
    } catch (error) {
      fail((error as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="stack clip-comparison">
      <header className="clip-status">
        <div className="row justify-between">
          <Button
            variant="ghost"
            className="ui-control-sm"
            size="sm"
            disabled={busy}
            onClick={() => {
              fail('');
              if (source) select(undefined);
              else close();
            }}
          >
            <ArrowLeft aria-hidden />
            {source ? 'Other copies' : 'Clip details'}
          </Button>
          {source && (
            <Button variant="ghost" size="sm" className="ui-control-sm" disabled={busy} onClick={close}>
              Keep both
            </Button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </header>
      <div>
        <h1 ref={heading} tabIndex={-1}>
          Compare saved copies
        </h1>
        <small dir="ltr">{target.url}</small>
      </div>
      {source ? (
        <Pair source={source} target={target} busy={busy} submit={submit} />
      ) : (
        <>
          <div>
            <small>Open copy · Destination</small>
            <Identity item={target} />
          </div>
          <div className="stack">
            <h2>Choose a source</h2>
            <Check
              checked={marked}
              disabled={busy}
              set={(value) => {
                filter(value);
                turn([]);
              }}
            >
              With highlights or an annotation
            </Check>
            {error && (
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                disabled={busy}
                onClick={() => refresh(version + 1)}
              >
                Refresh copies
              </Button>
            )}
            {!result && !error && <p role="status">Looking for local copies…</p>}
            {result && !result.rows.length && (
              <p role="status">
                {history.length
                  ? 'No more copies.'
                  : marked
                    ? 'No other marked copies at this address.'
                    : 'No other saved text at this address. Save a passage or article from this page to compare it here.'}
              </p>
            )}
            <div>
              {result?.rows.map((row) => (
                <div className="listing" key={row.id}>
                  <Button className="entry" variant="ghost" disabled={busy} onClick={() => void open(row)}>
                    <span className="min-w-0">
                      <Identity item={row} />
                      <span dir="auto">{row.sample}</span>
                      <small>
                        {row.count} {row.count === 1 ? 'highlight' : 'highlights'}
                        {row.annotated && ' · Annotation'}
                      </small>
                    </span>
                    <ArrowRight aria-hidden />
                  </Button>
                </div>
              ))}
            </div>
            {(!!history.length || result?.next) && (
              <div className="row justify-between">
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="outline"
                  disabled={busy || !history.length}
                  onClick={() => turn(history.slice(0, -1))}
                >
                  Previous
                </Button>
                <span>Page {history.length + 1}</span>
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="outline"
                  disabled={busy || !result?.next}
                  onClick={() => turn([...history, result!.next!])}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
