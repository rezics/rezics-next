import { useLayoutEffect, useRef, type ReactNode } from 'react';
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
  fileName,
  source,
  part,
  other,
  action,
}: {
  label: string;
  fileName?: string;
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
        <h3 className={fileName ? 'min-w-0 flex-1' : undefined}>
          {label}
          {fileName && <bdi title={fileName}>{fileName}</bdi>}
          <span>{line}</span>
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
