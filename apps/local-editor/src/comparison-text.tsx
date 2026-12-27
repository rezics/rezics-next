import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PassageNavigation } from './passage-navigation.tsx';
import type { Decision } from './reviewed-draft.ts';
import type { Passage } from './manuscript-changes.ts';

export function location(part: Passage, length: number) {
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

export function PassageView({
  label,
  source,
  part,
  other,
  action,
}: {
  label: string;
  source: string;
  part: Passage;
  other: string;
  action?: ReactNode;
}) {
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
      <div className="flex items-center justify-between gap-1">
        <h3>
          {label} <span>{line}</span>
        </h3>
        {action}
      </div>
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

export function WholeText({ label, source, decision }: { label: string; source: string | null; decision?: Decision }) {
  const count = Math.ceil((source?.length ?? 0) / pageSize);
  const [page, setPage] = useState(() =>
    decision ? Math.max(0, Math.min(count - 1, Math.floor(decision.from / pageSize))) : 0,
  );
  const mark = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const selected = mark.current;
    if (!selected) return;
    const pane = selected.parentElement!;
    pane.scrollTop = selected.offsetTop - pane.clientHeight / 3;
  }, [page]);

  function passage(text: string) {
    const from = boundary(text, page);
    const to = boundary(text, page + 1);
    if (!decision || decision.to < from || decision.from > to) return text.slice(from, to);
    const start = Math.max(decision.from, from);
    const end = Math.min(decision.to, to);
    return (
      <>
        {text.slice(from, start)}
        <mark className="bg-destination/15 text-foreground empty:border-s-2 empty:border-destination" ref={mark}>
          {text.slice(start, end)}
        </mark>
        {text.slice(end, to)}
      </>
    );
  }
  return (
    <section aria-label={label}>
      <h3>{label}</h3>
      {source === null ? (
        <p>Text unavailable</p>
      ) : source === '' ? (
        <p>Empty file</p>
      ) : (
        <pre key={page} tabIndex={0} aria-label={label}>
          {passage(source)}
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
