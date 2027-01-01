import { useDeviceVersion } from '../device-changes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Changes, PlaceHighlight, type Choice } from './copy-passage';
import { Check } from '../controls';
import { useCapture } from './services';
import { Reference } from './choice';
import { excerpt, location, readingParts, savedText, type Highlight } from './highlights';
import type { ClipCursor, SavedClip } from './saved';
import { copies, type Copy } from './snapshots';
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
            {item.originalTitle && item.originalTitle !== item.title && (
              <small dir="auto">Captured as {item.originalTitle}</small>
            )}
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
  const changes = useDeviceVersion('clips');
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
  }, [port, target, marked, history, source, changes]);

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
      if (!other || other.revision !== row.revision) throw Error('Source changed or deleted. Choose a current copy.');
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
                onClick={() => turn([...history])}
              >
                Retry loading copies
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
