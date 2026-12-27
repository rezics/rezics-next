import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { PassageNavigation } from './passage-navigation.tsx';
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
        <PassageNavigation
          previous={'Previous page of ' + label}
          next={'Next page of ' + label}
          onPrevious={page > 0 ? () => setPage(page - 1) : undefined}
          onNext={page + 1 < count ? () => setPage(page + 1) : undefined}
        >
          Page {page + 1} of {count}
        </PassageNavigation>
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
  const cancel = useRef<HTMLButtonElement>(null);
  const jumping = useRef(false);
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        className="flex h-[min(40rem,calc(100dvh-1rem))] max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-2 p-4 sm:max-w-[min(68rem,calc(100%-2rem))] sm:gap-4 sm:p-6"
        showCloseButton={false}
        initialFocus={cancel}
        finalFocus={() => !jumping.current}
        onKeyDown={navigate}
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <DialogTitle className="leading-tight font-semibold">Compare file versions</DialogTitle>
          {change && (
            <Button
              variant="secondary"
              size="sm"
              className="ui-control-sm min-[34rem]:order-last"
              onClick={() => setWhole(!whole)}
            >
              {whole ? 'Show changes' : 'Full text'}
            </Button>
          )}
          {selected && (
            <div className="order-last basis-full min-[34rem]:order-none min-[34rem]:flex-1">
              <PassageNavigation
                previous="Previous change"
                next="Next change"
                arrowKeys
                onPrevious={position ? () => move(-1) : undefined}
                onNext={position + 1 < changes.length ? () => move(1) : undefined}
              >
                <strong className="text-sm text-foreground">{description}</strong> · {position + 1} of {changes.length}
                <span className="sr-only">
                  . Your edits, {location(selected.edits, edits.length)}. {label},{' '}
                  {location(selected.external, external!.length)}.
                </span>
              </PassageNavigation>
            </div>
          )}
        </div>
        {recoveryName && (
          <p className="min-h-12 overflow-auto text-muted-foreground">
            Recovery copy beside your manuscript at <code>{recoveryName}</code>. The selected file may already contain
            the submitted text.
          </p>
        )}
        {!selected && (
          <p className={whole ? 'sr-only' : 'text-muted-foreground'} role="status">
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
        <DialogFooter className="flex-row flex-wrap justify-end gap-1 border-t pt-2 sm:gap-2 sm:pt-4">
          {selected && (
            <Button
              className="ui-control-sm me-auto"
              variant="ghost"
              size="sm"
              onClick={() => {
                jumping.current = true;
                onSource(selected.edits.line);
              }}
            >
              Go to Source
            </Button>
          )}
          <Button ref={cancel} className="ui-control-sm" variant="outline" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button className="ui-control-sm" size="sm" onClick={onSave}>
            Save a Copy…
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
