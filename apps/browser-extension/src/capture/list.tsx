import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowRight, RefreshCw, Search } from 'lucide-react';
import { clipPageSize, type Entry, type SavedClip } from './saved';
import { useCapture } from './services';

const labels = { selection: 'Passage', article: 'Article', citation: 'Citation', template: 'Template' };

export function ClipSummary({ item }: { item: Entry }) {
  return (
    <span className="clip-summary min-w-0">
      <strong dir="auto">{item.title.trim() || 'Untitled clip'}</strong>
      <small>
        {item.site} · {labels[item.mode]} · {new Date(item.captured).toLocaleDateString()}
      </small>
      {item.passage && (
        <span className="clip-excerpt" dir="auto">
          “{item.passage}”
        </span>
      )}
      {item.subjectHint && <small>Subject · {item.subjectHint}</small>}
      {item.tags && <small>{item.tags}</small>}
      {item.matchedNote && <small>Match in private annotation</small>}
    </span>
  );
}

type Props = {
  editing: boolean;
  open: (item: SavedClip) => void;
  returnId?: string;
};

export function Saved({ open, editing, returnId }: Props) {
  const { listClips, getClip } = useCapture();
  const [query, setQuery] = useState('');
  const [version, refresh] = useState(0);
  const [start, setStart] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof listClips>>>();
  const [error, fail] = useState('');
  const [loading, wait] = useState(true);
  const [opening, select] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const focus = useRef<'return' | 'page' | undefined>(returnId ? 'return' : undefined);

  useEffect(() => {
    if (editing) {
      focus.current = 'return';
      setResult(undefined);
      wait(true);
      return;
    }
    let active = true;
    fail('');
    wait(true);
    const timer = setTimeout(
      () => {
        void listClips(query, start)
          .then((next) => {
            if (!active) return;
            setResult(next);
          })
          .catch((error) => {
            if (active) fail(error.message);
          })
          .finally(() => {
            if (active) wait(false);
          });
      },
      query && !focus.current ? 150 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [editing, listClips, query, start, version, returnId]);

  useLayoutEffect(() => {
    if (!focus.current || loading || editing || !result) return;
    const row =
      (focus.current === 'page' ? results.current?.querySelector('button') : target.current) ?? search.current;
    row?.focus();
    row?.scrollIntoView({ block: focus.current === 'page' ? 'start' : 'nearest' });
    focus.current = undefined;
  }, [editing, loading, result]);

  function turn(offset: number) {
    focus.current = 'page';
    setStart(offset);
    wait(true);
  }

  useEffect(() => {
    if (!opening) return;
    let active = true;
    void getClip(opening).then(
      (value) => {
        if (!active) return;
        select('');
        open(value);
        window.scrollTo({ top: 0 });
      },
      (error) => {
        if (!active) return;
        select('');
        fail(error.message);
      },
    );
    return () => {
      active = false;
    };
  }, [opening, getClip, open]);

  return (
    <section className="stack">
      <div className="row justify-between">
        <h1>On this device</h1>
        <Button size="icon-sm" variant="ghost" aria-label="Refresh saved clips" onClick={() => refresh(version + 1)}>
          <RefreshCw />
        </Button>
      </div>
      <div className="search">
        <Search size={16} aria-hidden />
        <Input
          ref={search}
          type="search"
          aria-label="Search saved clips"
          placeholder="Clips, notes, tags or Subjects"
          value={query}
          onChange={(e) => {
            select('');
            focus.current = undefined;
            setQuery(e.currentTarget.value);
            setStart(0);
          }}
        />
      </div>
      {error && <p role="alert">{error}</p>}
      {loading && (
        <p role="status" className={result ? 'sr-only' : undefined}>
          Loading clips…
        </p>
      )}
      {result && !loading && !error && !result.entries.length && (
        <p role="status">
          {start
            ? 'No more saved clips.'
            : query.trim()
              ? 'No saved clips match. Try another title, note or tag.'
              : 'Choose New clip to save a passage, article or citation here.'}
        </p>
      )}
      {result && !editing && (
        <div ref={results} aria-busy={loading}>
          {result.entries.map((item) => (
            <div key={item.id} className="listing">
              <Button
                variant="ghost"
                className="entry"
                ref={returnId === item.id ? target : undefined}
                disabled={!!opening || loading || !!error}
                onClick={() => select(item.id)}
              >
                <ClipSummary item={item} />
                <ArrowRight aria-hidden />
              </Button>
            </div>
          ))}
        </div>
      )}
      {(start > 0 || result?.more) && (
        <div className="row justify-between">
          <Button variant="outline" size="sm" disabled={!start || loading} onClick={() => turn(start - clipPageSize)}>
            Previous
          </Button>
          <span>Page {start / clipPageSize + 1}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!result?.more || loading}
            onClick={() => turn(start + clipPageSize)}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );
}
