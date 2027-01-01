import { useDeviceVersion } from '../device-changes';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useConversations } from '../conversation-services';
import { recordDetails, type SavedCursor, type Summary } from '../library-store';
import type { ClipCursor, Entry, SavedClip } from './saved';
import { ClipSummary } from './list';
import { useCapture } from './services';

type Page<Row, Cursor> = { entries: Row[]; next?: Cursor };

function useResults<Row, Cursor>(
  changes: number,
  active: boolean,
  read: (after: Cursor | undefined, signal: AbortSignal) => Promise<Page<Row, Cursor>>,
) {
  const [path, go] = useState<Cursor[]>([]);
  const [page, show] = useState<Page<Row, Cursor>>();
  const [error, fail] = useState(false);
  const [firstCount, count] = useState(0);
  const load = useEffectEvent(read);
  useEffect(() => {
    if (!active) return;
    const control = new AbortController();
    fail(false);
    const timer = setTimeout(
      () =>
        load(path.at(-1), control.signal).then(
          (result) => {
            if (control.signal.aborted) return;
            if (!path.length) count(result.entries.length);
            show(result);
          },
          () => {
            if (!control.signal.aborted) fail(true);
          },
        ),
      path.length ? 0 : 180,
    );
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [path, changes, active]);

  function move(next: Cursor[]) {
    fail(false);
    show(undefined);
    go(next);
  }
  return { path, page, error, firstCount, move };
}

function Results<Row, Cursor>({
  title,
  grouped,
  results: { path, page, error, firstCount, move },
  children,
}: {
  title: string;
  grouped: boolean;
  results: ReturnType<typeof useResults<Row, Cursor>>;
  children: (rows: Row[]) => ReactNode;
}) {
  const next = page?.next;
  const paged = !!path.length || !!next || (!page && !!firstCount);
  const status = useRef<HTMLElement>(null);
  return (
    <section className="stack" aria-label={title}>
      {(!grouped || paged) && (
        <div className="row justify-between">
          <strong role="status" ref={status} tabIndex={-1}>
            {!grouped && title}
            {paged && (grouped ? 'Page ' : ' · Page ') + (path.length + 1)}
          </strong>
          {paged && (
            <div className="row">
              <Button
                className="ui-touch-target"
                variant="outline"
                size="icon-sm"
                aria-label={'Previous ' + title.toLowerCase()}
                focusableWhenDisabled
                disabled={!path.length}
                onClick={() => move(path.slice(0, -1))}
              >
                <ChevronLeft />
              </Button>
              <Button
                className="ui-touch-target"
                variant="outline"
                size="icon-sm"
                aria-label={'Next ' + title.toLowerCase()}
                focusableWhenDisabled
                disabled={!next}
                onClick={() => next && move([...path, next])}
              >
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      )}
      {error ? (
        <div className="row">
          <p role="alert">Could not read saved {title.toLowerCase()}.</p>
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            onClick={() => {
              status.current?.focus();
              move([...path]);
            }}
          >
            Try again
          </Button>
        </div>
      ) : !page ? (
        <p role="status">Reading…</p>
      ) : page.entries.length ? (
        children(page.entries)
      ) : (
        <p className="clip-subtle">{path.length ? 'No more matches.' : 'No matches.'}</p>
      )}
    </section>
  );
}

function RelatedClip({ item }: { item: Entry }) {
  const { getClip } = useCapture();
  const [clip, select] = useState<SavedClip>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  async function toggle() {
    if (clip) {
      select(undefined);
      return;
    }
    fail(false);
    wait(true);
    try {
      const copy = await getClip(item.id);
      if (copy.id !== item.id || copy.revision !== item.revision) throw new Error();
      select(copy);
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <article className="stack">
      <div className="listing">
        <Button
          className="entry"
          variant="ghost"
          focusableWhenDisabled
          disabled={busy}
          aria-busy={busy}
          aria-expanded={!!clip}
          onClick={() => void toggle()}
        >
          <ClipSummary item={item} />
          <ChevronDown aria-hidden className={clip ? 'rotate-180' : undefined} />
        </Button>
      </div>
      {error && <p role="alert">This clip may have changed or been removed. Try opening the current copy.</p>}
      {clip && (
        <>
          <a href={clip.url} target="_blank" rel="noreferrer">
            {clip.site} ↗
          </a>
          {clip.markdown && (
            <pre tabIndex={0} className="raw box">
              {clip.markdown}
            </pre>
          )}
          {clip.note && (
            <div>
              <strong>Private annotation</strong>
              <pre className="raw">{clip.note}</pre>
            </div>
          )}
        </>
      )}
    </article>
  );
}

export function Related({ term, active }: { term: string; active: boolean }) {
  const { searchSaved, observeSaved } = useConversations();
  const { listClips } = useCapture();
  const chats = useResults<Summary, SavedCursor>(
    useDeviceVersion('conversations', observeSaved),
    active,
    (after, signal) => searchSaved(term, after, signal),
  );
  const clips = useResults<Entry, ClipCursor>(useDeviceVersion('clips'), active, (after, signal) =>
    listClips(term, after, undefined, signal),
  );
  const [view, choose] = useState<'chats' | 'clips'>('chats');
  const switchable = !!chats.firstCount && !!clips.firstCount && chats.firstCount + clips.firstCount > 5;
  return (
    <>
      <h3>On this device</h3>
      {switchable && (
        <div className="row" role="group" aria-label="On this device">
          <Button
            className="ui-control flex-1"
            variant="ghost"
            aria-pressed={view === 'chats'}
            aria-label="Saved conversations"
            onClick={() => choose('chats')}
          >
            Conversations
          </Button>
          <Button
            className="ui-control flex-1"
            variant="ghost"
            aria-pressed={view === 'clips'}
            aria-label="Saved clips and notes"
            onClick={() => choose('clips')}
          >
            Clips and notes
          </Button>
        </div>
      )}
      {(!switchable || view === 'chats') && (
        <Results grouped={switchable} title="Conversations" results={chats}>
          {(rows) =>
            rows.map((item) => (
              <a key={item.id} href={'./index.html?workspace#saved=' + item.id} target="_blank" rel="noreferrer">
                <strong dir="auto">{item.title}</strong>&nbsp;↗<small>{recordDetails(item)}</small>
              </a>
            ))
          }
        </Results>
      )}
      {(!switchable || view === 'clips') && (
        <Results grouped={switchable} title="Clips and notes" results={clips}>
          {(rows) => rows.map((item) => <RelatedClip key={item.id + ':' + item.revision} item={item} />)}
        </Results>
      )}
    </>
  );
}
