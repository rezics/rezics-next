import { useManuscriptList } from './manuscript-list.ts';
import type { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import type { Heading, OutlineIndex } from './outline-index.ts';
import { fullPreview } from './markdown-buffer.ts';

export type OutlineControls = { follow: (line: number) => void; focus: () => void };

const pageSize = 40;

function preceding(headings: Heading[], line: number) {
  let low = 0;
  let high = headings.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (headings[middle]!.line <= line) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export function ManuscriptOutline({
  ref,
  view,
  open,
  onClose,
  onJump,
}: {
  ref: Ref<OutlineControls>;
  view: EditorView;
  open: boolean;
  onClose: () => void;
  onJump: (heading: Heading, levels: string) => void;
}) {
  const doc = view.state.doc;
  const help = useId();
  const [result, setResult] = useState<{ doc: Text; index: OutlineIndex | null }>();
  const [query, setQuery] = useState('');
  const [depth, setDepth] = useState(6);
  const [line, setLine] = useState(1);
  const [chosen, setChosen] = useState<number>();
  const indexing = useRef(false);
  const updating = result?.doc !== doc;
  const index = result?.index;

  useEffect(() => {
    if (!updating) return;
    if (!open) {
      indexing.current = false;
      setResult(undefined);
      return;
    }
    let worker: Worker | undefined;
    function failed() {
      setResult({ doc, index: null });
    }
    const delay = setTimeout(
      () => {
        try {
          worker = new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = (event: MessageEvent<OutlineIndex>) => setResult({ doc, index: event.data });
          worker.onerror = failed;
          worker.postMessage({ source: doc.toString(), fullPreview: fullPreview(doc) });
        } catch {
          failed();
        }
      },
      indexing.current ? 250 : 0,
    );
    indexing.current = true;
    return () => {
      clearTimeout(delay);
      worker?.terminate();
    };
  }, [open, doc, updating, result]);

  const matches = useMemo(() => {
    if (!index || !open) return [];
    const needle = query.trim().toLowerCase();
    if (!needle && depth === 6) return index.headings;
    return index.headings.filter((item) => item.level <= depth && item.title.toLowerCase().includes(needle));
  }, [index, open, query, depth]);

  const current = index?.headings[preceding(index.headings, line)];
  const active = Math.min(matches.length - 1, chosen ?? Math.max(0, preceding(matches, line)));
  const start = Math.floor(Math.max(active, 0) / pageSize) * pageSize;
  const end = Math.min(matches.length, start + pageSize);

  const { search, list, move, navigate } = useManuscriptList({
    active,
    total: updating ? 0 : matches.length,
    pageSize,
    results: matches,
    choose: setChosen,
    onClose,
    onEnter: () => jump(matches[active]!),
  });

  useImperativeHandle(
    ref,
    () => ({
      focus: () => search.current?.select(),
      follow: (next) => {
        if (open) {
          setLine(next);
          setChosen(undefined);
        }
      },
    }),
    [open],
  );

  useLayoutEffect(() => {
    if (!open) return;
    setLine(view.state.doc.lineAt(view.state.selection.main.head).number);
    setChosen(undefined);
    search.current?.select();
  }, [open, view]);

  if (!open) return null;

  function jump(heading: Heading) {
    if (!index || updating || view.state.doc !== doc || view.composing || view.state.readOnly) return;
    onJump(heading, index.previewLevels);
  }

  return (
    <nav className="manuscript-outline" aria-label="Manuscript outline" onKeyDown={navigate}>
      <div className="outline-tools">
        <h2>Outline</h2>
        <button type="button" aria-label="Close outline" title="Close (Esc)" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="outline-filters">
        <span className="sr-only" id={help}>
          Use the arrow keys to browse headings, Enter to jump and Escape to close.
        </span>
        <input
          ref={search}
          type="search"
          aria-label="Find a heading"
          aria-describedby={help}
          placeholder="Find a heading"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(0);
          }}
        />
        <select
          aria-label="Show heading levels"
          value={depth}
          onChange={(event) => {
            setDepth(Number(event.target.value));
            setChosen(0);
          }}
        >
          <option value={6}>All levels</option>
          <option value={1}>H1 only</option>
          {[2, 3, 4, 5].map((level) => (
            <option key={level} value={level}>
              H1–H{level}
            </option>
          ))}
        </select>
      </div>
      {matches.length ? (
        <>
          <ol ref={list} className="outline-list" start={start + 1} aria-busy={updating}>
            {matches.slice(start, end).map((item, position) => (
              <li key={item.line}>
                <button
                  type="button"
                  disabled={updating}
                  aria-current={!updating && item === current ? 'location' : undefined}
                  data-level={item.level}
                  tabIndex={start + position === active ? 0 : -1}
                  style={{ paddingInlineStart: 8 + (item.level - 1) * 10 }}
                  onClick={() => jump(item)}
                >
                  <span>H{item.level}</span>
                  <bdi>
                    {item.title.length > 240 ? item.title.slice(0, 240) + '…' : item.title || 'Untitled heading'}
                  </bdi>
                  <span>Line {item.line}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="outline-pages">
            {start > 0 && (
              <button disabled={updating} type="button" onClick={() => move(start - pageSize)}>
                Previous
              </button>
            )}
            <span role="status">
              {updating
                ? 'Updating…'
                : matches.length > pageSize
                  ? `${start + 1}–${end} of ${matches.length}`
                  : `${matches.length} heading${matches.length === 1 ? '' : 's'}`}
            </span>
            {end < matches.length && (
              <button disabled={updating} type="button" onClick={() => move(end)}>
                Next
              </button>
            )}
          </div>
        </>
      ) : (
        <p role="status">
          {updating || index === undefined ? (
            'Updating outline…'
          ) : index === null ? (
            <>
              Couldn’t read headings.{' '}
              <button type="button" onClick={() => setResult(undefined)}>
                Retry
              </button>
            </>
          ) : index.headings.length ? (
            <>
              No matching headings.{' '}
              <button
                type="button"
                onClick={() => {
                  setDepth(6);
                  setQuery('');
                  setChosen(undefined);
                  search.current?.focus();
                }}
              >
                Show all headings
              </button>
            </>
          ) : (
            <>
              No headings yet. In Source, start a line with <code># Chapter</code> or <code>## Scene</code>.
            </>
          )}
        </p>
      )}
    </nav>
  );
}
