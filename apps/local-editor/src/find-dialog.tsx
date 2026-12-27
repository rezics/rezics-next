import type { EditorView } from '@codemirror/view';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EditorDialog } from './editor-dialog.tsx';
import { PassageSearch, queryLimit } from './passage-search.ts';
import { useManuscriptList } from './manuscript-list.ts';

const pageSize = 20;

function Passage({ search, from }: { search: PassageSearch; from: number }) {
  const { doc, query } = search;
  const line = doc.lineAt(from);
  const to = from + query.length;
  const before = doc.sliceString(Math.max(line.from, from - 48), from);
  const after = doc.sliceString(to, Math.min(to + 64, line.to));
  return (
    <>
      <span>
        Line {line.number} · Col {from - line.from + 1}
      </span>
      <bdi>
        {from - before.length > line.from && '…'}
        {before.replace(/^[\uDC00-\uDFFF]/, '')}
        <mark>{doc.sliceString(from, to)}</mark>
        {after.replace(/[\uD800-\uDBFF]$/, '')}
        {to + after.length < line.to && '…'}
      </bdi>
    </>
  );
}

export function FindDialog({
  view,
  onCancel,
  onJump,
}: {
  view: EditorView;
  onCancel: () => void;
  onJump: (from: number, to: number) => void;
}) {
  const { doc, selection } = view.state;
  const { from, to } = selection.main;
  const [query, setQuery] = useState(() => {
    const selected = to - from <= queryLimit ? doc.sliceString(from, to) : '';
    return selected.includes('\n') ? '' : selected;
  });
  const [matchCase, setMatchCase] = useState(false);
  const [result, setResult] = useState<PassageSearch | null>();
  const [active, setActive] = useState(0);
  const [retry, setRetry] = useState(0);
  const ready = result?.doc === doc && result.query === query ? result : undefined;
  const total = ready?.total ?? 0;
  const start = Math.floor(active / pageSize) * pageSize;
  const offsets = useMemo(() => ready?.page(start, pageSize) ?? [], [ready, start]);
  const { search, list, move, navigate } = useManuscriptList({
    active,
    total,
    pageSize,
    results: offsets,
    choose: setActive,
    onEnter: () => jump(offsets[active - start]!),
  });

  useLayoutEffect(() => search.current?.select(), [search]);

  useEffect(() => {
    if (!query || query.length > queryLimit) return;
    let index: PassageSearch | undefined;
    function scan() {
      try {
        index ??= new PassageSearch(doc, query, matchCase);
        if (!index.scan(from)) {
          timer = setTimeout(scan, 0);
          return;
        }
        setActive(index.first ?? 0);
        setResult(index);
      } catch {
        setResult(null);
      }
    }
    let timer = setTimeout(scan, doc.length > 256_000 ? 120 : 0);
    return () => clearTimeout(timer);
  }, [doc, from, query, matchCase, retry]);

  function jump(offset: number) {
    if (view.state.doc === ready?.doc && !view.composing && !view.state.readOnly) onJump(offset, offset + query.length);
  }

  function status() {
    if (!query) return 'Search the whole Markdown source, including unsaved edits.';
    if (query.length > queryLimit) return 'Search for up to 256 characters at a time.';
    if (result === null)
      return (
        <>
          Couldn’t search this draft.{' '}
          <button
            type="button"
            onClick={() => {
              setResult(undefined);
              setRetry(retry + 1);
            }}
          >
            Retry
          </button>
        </>
      );
    if (!ready) return 'Searching…';
    if (!total) return 'No matches in this draft.';
    return (
      <>
        Match {active + 1} of {total} · Enter to open in Source
      </>
    );
  }

  return (
    <EditorDialog title="Find in manuscript" onCancel={onCancel} wide>
      <div className="find-body" onKeyDown={navigate}>
        <div className="find-tools">
          <input
            ref={search}
            autoFocus
            role="searchbox"
            aria-label="Find in manuscript"
            placeholder="Find words in your draft"
            value={query}
            onChange={(event) => {
              setResult(undefined);
              setQuery(event.target.value);
            }}
          />
          <button
            type="button"
            aria-pressed={matchCase}
            onClick={() => {
              setResult(undefined);
              setMatchCase(!matchCase);
              search.current?.focus();
            }}
          >
            Match case
          </button>
        </div>
        <p role="status">{status()}</p>
        <ol className="passage-list" ref={list} start={start + 1} aria-label="Matches">
          {ready &&
            offsets.map((offset, index) => (
              <li key={offset}>
                <button
                  type="button"
                  tabIndex={active === start + index ? 0 : -1}
                  aria-current={active === start + index || undefined}
                  onClick={() => jump(offset)}
                >
                  <Passage search={ready} from={offset} />
                </button>
              </li>
            ))}
        </ol>
        <div className="dialog-actions">
          {total > pageSize && (
            <>
              <button type="button" disabled={!start} onClick={() => move(start - pageSize)}>
                Previous
              </button>
              <button
                className="next-page"
                type="button"
                disabled={start + pageSize >= total}
                onClick={() => move(start + pageSize)}
              >
                Next
              </button>
            </>
          )}
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" disabled={!total} onClick={() => jump(offsets[active - start]!)}>
            Go to Source
          </button>
        </div>
      </div>
    </EditorDialog>
  );
}
