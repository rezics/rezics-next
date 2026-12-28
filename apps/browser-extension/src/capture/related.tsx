import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useConversations } from '../conversation-services';
import { recordDetails, type SavedCursor, type Summary } from '../library-store';
import type { ClipCursor, Entry, SavedClip } from './saved';
import { ClipSummary } from './list';
import { useCapture } from './services';

type Page<Row, Cursor> = { entries: Row[]; next?: Cursor };

function useResults<Row, Cursor>(read: (after: Cursor | undefined, signal: AbortSignal) => Promise<Page<Row, Cursor>>) {
  const [path, go] = useState<Cursor[]>([]);
  const [page, show] = useState<Page<Row, Cursor>>();
  const [error, fail] = useState(false);
  const [firstCount, count] = useState(0);
  const load = useEffectEvent(read);
  useEffect(() => {
    const control = new AbortController();
    load(path.at(-1), control.signal).then(
      (result) => {
        if (control.signal.aborted) return;
        if (!path.length) count(result.entries.length);
        show(result);
      },
      () => {
        if (!control.signal.aborted) fail(true);
      },
    );
    return () => control.abort();
  }, [path]);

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

function Clips({ rows }: { rows: Entry[] }) {
  const { getClip } = useCapture();
  const [clip, select] = useState<SavedClip>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  async function read(item: Entry) {
    fail('');
    select(undefined);
    if (clip?.id === item.id) return;
    wait(true);
    try {
      const copy = await getClip(item.id);
      if (copy.revision !== item.revision) throw new Error();
      select(copy);
    } catch {
      fail('This clip may have changed or been removed. Search this device again.');
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {rows.map((item) => (
        <article className="stack" key={item.id}>
          <div className="listing">
            <Button
              className="entry"
              variant="ghost"
              disabled={busy}
              onClick={() => void read(item)}
              aria-expanded={clip?.id === item.id}
            >
              <ClipSummary item={item} />
              <ChevronDown aria-hidden className={clip?.id === item.id ? 'rotate-180' : undefined} />
            </Button>
          </div>
          {clip?.id === item.id && (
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
      ))}
    </>
  );
}

function DeviceResults({ term }: { term: string }) {
  const { searchSaved } = useConversations();
  const { listClips } = useCapture();
  const chats = useResults<Summary, SavedCursor>((after, signal) => searchSaved(term, after, signal));
  const clips = useResults<Entry, ClipCursor>((after, signal) => listClips(term, after, undefined, signal));
  const [view, choose] = useState<'chats' | 'clips'>('chats');
  const switchable = !!chats.firstCount && !!clips.firstCount && chats.firstCount + clips.firstCount > 5;
  return (
    <>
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
          {(rows) => <Clips rows={rows} />}
        </Results>
      )}
    </>
  );
}

export function Related({ term }: { term: string }) {
  const [attempt, search] = useState(0);
  return (
    <section className="stack">
      <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => search(attempt + 1)}>
        Search this device
      </Button>
      {!!attempt && <DeviceResults key={attempt} term={term} />}
    </section>
  );
}
