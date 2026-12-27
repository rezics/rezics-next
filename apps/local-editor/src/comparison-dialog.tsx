import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { EditorDialog } from './editor-dialog.tsx';
import type { FileComparison } from './local-session.ts';
import { comparisonLimit, type ManuscriptChange, type Passage } from './manuscript-changes.ts';

type Result = ManuscriptChange[] | 'unavailable' | 'limited' | 'timeout' | 'failed';

function useChanges({ edits, conflict: { externalSource: external } }: FileComparison) {
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    if (external === null) return setResult('unavailable');
    if (edits === external) return setResult([]);
    if (Math.max(edits.length, external.length) > comparisonLimit) return setResult('limited');

    let worker: Worker | undefined;
    const timer = setTimeout(() => finish('timeout'), 4000);
    function finish(value: Result) {
      clearTimeout(timer);
      worker?.terminate();
      setResult(value);
    }
    try {
      worker = new Worker(new URL('./comparison.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<ManuscriptChange[] | null>) => finish(data ?? 'limited');
      worker.onerror = worker.onmessageerror = () => finish('failed');
      worker.postMessage({ edits, external });
    } catch {
      finish('failed');
    }
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [edits, external]);
  return result;
}

function status(result: Result | undefined, label: string) {
  switch (result) {
    case undefined:
      return 'Finding changes…';
    case 'limited':
      return 'This comparison is too large for change navigation. Read both full versions below.';
    case 'timeout':
      return 'Finding changes took too long. Read both full versions below.';
    case 'failed':
      return 'Couldn’t locate changes. Read both full versions below.';
    case 'unavailable':
      return `The ${label.toLowerCase()} couldn’t be read as Markdown. You can still save your edits separately.`;
    default:
      return result.length ? 'Full text of both versions' : 'The two versions have identical text.';
  }
}

function location(part: Passage, length: number) {
  if (!part.count) return part.from === length ? 'End of file' : `Before line ${part.line}`;
  return part.count === 1 ? `Line ${part.line}` : `Lines ${part.line}–${part.line + part.count - 1}`;
}

function visibleSpacing(text: string) {
  return text.replace(/\r\n|\r|\n|\t| |\uFEFF/g, (match) => {
    if (match === ' ') return '·';
    if (match === '\t') return '→';
    if (match === '\uFEFF') return '[BOM]';
    return (match === '\r\n' ? '[CRLF]' : match === '\r' ? '[CR]' : '[LF]') + '\n';
  });
}

function difference(text: string, other: string) {
  if (!text) return <em>No text here</em>;
  if (!text.trim() || text.replace(/\s/g, '') === other.replace(/\s/g, '')) return visibleSpacing(text);
  if (!other) return text;
  const a = Array.from(text);
  const b = Array.from(other);
  let start = 0;
  let end = 0;
  const limit = Math.min(a.length, b.length);
  while (start < limit && a[start] === b[start]) start++;
  while (end < limit - start && a.at(-end - 1) === b.at(-end - 1)) end++;
  return (
    <>
      {a.slice(0, start).join('')}
      <mark>{a.slice(start, a.length - end).join('')}</mark>
      {a.slice(a.length - end).join('')}
    </>
  );
}

function PassageView({ label, source, part, other }: { label: string; source: string; part: Passage; other: string }) {
  const pane = useRef<HTMLPreElement>(null);
  const selection = useRef<HTMLSpanElement>(null);
  const line = location(part, source.length);
  useLayoutEffect(() => {
    const body = pane.current!;
    const selected = selection.current!;
    function reveal() {
      const mark = selected.querySelector('mark');
      const target = mark && selected.offsetHeight > body.clientHeight ? mark : selected;
      const above = Math.min(body.clientHeight / 3, (body.clientHeight - target.offsetHeight) / 2);
      body.scrollTop = target.offsetTop - Math.max(8, above);
    }
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(body);
    return () => resize.disconnect();
  }, [part]);

  return (
    <section aria-label={label}>
      <h3>
        {label} <span>{line}</span>
      </h3>
      <pre ref={pane} tabIndex={0} aria-label={label + ', ' + line}>
        {source.slice(Math.max(part.contextFrom, part.from - 800), part.from)}
        <span ref={selection} className="changed-passage" data-gap={!part.count}>
          {difference(source.slice(part.from, part.to), other)}
        </span>
        {source.slice(part.to, Math.min(part.contextTo, part.to + 800))}
      </pre>
    </section>
  );
}

// Page the raw strings directly. Even an input with millions of empty lines
// or one giant paragraph never requires an unbounded layout or a line index.
const pageSize = 32_768;
function boundary(text: string, page: number) {
  const offset = Math.min(page * pageSize, text.length);
  if (
    offset < text.length &&
    (/[\uDC00-\uDFFF]/.test(text[offset]!) || (text[offset] === '\n' && text[offset - 1] === '\r'))
  ) {
    return offset - 1;
  }
  return offset;
}

function WholeText({ label, source }: { label: string; source: string | null }) {
  const [page, setPage] = useState(0);
  const count = Math.ceil((source?.length ?? 0) / pageSize);
  return (
    <section aria-label={label}>
      <h3>{label}</h3>
      {source === null ? (
        <p>Text unavailable</p>
      ) : source === '' ? (
        <p>Empty file</p>
      ) : (
        <pre key={page} tabIndex={0} aria-label={label}>
          {source.slice(boundary(source, page), boundary(source, page + 1))}
        </pre>
      )}
      {count > 1 && (
        <div className="text-pages">
          <button
            type="button"
            aria-disabled={!page}
            aria-label={'Previous page of ' + label}
            onClick={() => setPage(Math.max(0, page - 1))}
          >
            ←
          </button>
          <span role="status">
            Page {page + 1} of {count}
          </span>
          <button
            type="button"
            aria-disabled={page + 1 === count}
            aria-label={'Next page of ' + label}
            onClick={() => setPage(Math.min(count - 1, page + 1))}
          >
            →
          </button>
        </div>
      )}
    </section>
  );
}

export function ComparisonDialog({
  comparison,
  onCancel,
  onSource,
  onSave,
}: {
  comparison: FileComparison;
  onCancel: () => void;
  onSource: (line: number) => void;
  onSave: () => void;
}) {
  const {
    edits,
    conflict: { externalSource: external, recoveryName },
  } = comparison;
  const label = recoveryName ? 'Recovery copy' : 'File on disk';
  const result = useChanges(comparison);
  const [position, setPosition] = useState(0);
  const [whole, setWhole] = useState(false);
  const changes = Array.isArray(result) ? result : [];
  const change = changes[position];
  const selected = !whole && change;
  const description = !change
    ? ''
    : !change.edits.count
      ? 'Insertion'
      : !change.external.count
        ? 'Deletion'
        : 'Replacement';

  function move(by: number) {
    setPosition((current) => Math.max(0, Math.min(changes.length - 1, current + by)));
  }

  function navigate(event: KeyboardEvent) {
    if (!selected || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
      return;
    if (event.key === 'ArrowRight') move(1);
    else if (event.key === 'ArrowLeft') move(-1);
    else return;
    event.preventDefault();
  }

  return (
    <EditorDialog title="Compare file versions" wide onCancel={onCancel}>
      <div className="comparison-body" onKeyDown={navigate}>
        {recoveryName && (
          <p className="comparison-note">
            Recovery copy beside your manuscript at <code>{recoveryName}</code>. The selected file may already contain
            the submitted text.
          </p>
        )}
        {selected ? (
          <div className="change-controls">
            <p role="status" aria-atomic="true">
              <strong>{description}</strong> · {position + 1} of {changes.length}
              <span className="sr-only">
                . Your edits, {location(selected.edits, edits.length)}. {label},{' '}
                {location(selected.external, external!.length)}.
              </span>
            </p>
            <button
              type="button"
              aria-label="Previous change"
              aria-keyshortcuts="ArrowLeft"
              aria-disabled={!position}
              onClick={() => move(-1)}
            >
              ← Previous
            </button>
            <button
              type="button"
              aria-label="Next change"
              aria-keyshortcuts="ArrowRight"
              aria-disabled={position === changes.length - 1}
              onClick={() => move(1)}
            >
              Next →
            </button>
          </div>
        ) : (
          <p className="comparison-note" role="status">
            {status(result, label)}
          </p>
        )}
        {result !== undefined && (
          <div className="comparison">
            {selected && external !== null ? (
              <>
                <PassageView
                  label="Your edits"
                  source={edits}
                  part={selected.edits}
                  other={external.slice(selected.external.from, selected.external.to)}
                />
                <PassageView
                  label={label}
                  source={external}
                  part={selected.external}
                  other={edits.slice(selected.edits.from, selected.edits.to)}
                />
              </>
            ) : (
              <>
                <WholeText label="Your edits" source={edits} />
                <WholeText label={label} source={external} />
              </>
            )}
          </div>
        )}
        <div className="dialog-actions">
          {change && (
            <button type="button" className="comparison-switch" onClick={() => setWhole(!whole)}>
              {whole ? 'Show changes' : 'Full text'}
            </button>
          )}
          {selected && (
            <button type="button" onClick={() => onSource(selected.edits.line)}>
              Go to Source
            </button>
          )}
          <button autoFocus type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="primary" type="button" onClick={onSave}>
            Save a Copy…
          </button>
        </div>
      </div>
    </EditorDialog>
  );
}
