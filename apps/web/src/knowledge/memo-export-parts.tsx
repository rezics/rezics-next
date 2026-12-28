import { useLayoutEffect, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { memoCapturedAt } from './memo';
import { ChosenMemos } from './chosen-memos';
import type { MemoExportFormat, MemoSelection } from './memo-export';
import { memoPortableLimit } from './memo-portable-format';
import { knowledgeControl, KnowledgeDetails } from './workspace';

// Bound the in-memory selection independently of the much smaller file and read limits.
export const selectionLimit = 100;
export type ExportPart = {
  number: string;
  items: MemoSelection[];
  state?: 'previewed' | 'attention';
  requested?: Partial<Record<MemoExportFormat, string>>;
  copied?: Partial<Record<MemoExportFormat, string>>;
};

/** Keep a single preview editable. Once a file is requested, new picks start a separate part. */
export function addToParts(parts: ExportPart[], additions: MemoSelection[]): ExportPart[] {
  const next = [...parts];
  const last = next.at(-1);
  let offset = 0;
  if (
    last &&
    (!last.state || (parts.length === 1 && !last.requested && !last.copied)) &&
    !last.number.includes('.') &&
    last.items.length < memoPortableLimit
  ) {
    const extra = additions.slice(0, memoPortableLimit - last.items.length);
    next[next.length - 1] = { number: last.number, items: [...last.items, ...extra] };
    offset = extra.length;
  }
  let number = Number.parseInt(last?.number ?? '0', 10);
  while (offset < additions.length) {
    next.push({
      number: String(++number),
      items: additions.slice(offset, offset + memoPortableLimit),
    });
    offset += memoPortableLimit;
  }
  return next;
}

export function removeFromParts(parts: ExportPart[], removed: Set<string>): ExportPart[] {
  const remaining = parts.flatMap((part) => {
    const items = part.items.filter(({ memoId }) => !removed.has(memoId));
    if (items.length === part.items.length) return [part];
    return items.length ? [{ number: part.number, items }] : [];
  });
  if (parts.some((part) => part.state || part.number.includes('.'))) return remaining;
  return addToParts(
    [],
    remaining.flatMap((part) => part.items),
  );
}

export function splitPart(parts: ExportPart[], part: ExportPart): ExportPart[] {
  const half = Math.ceil(part.items.length / 2);
  // Subdivide the label too. Later files keep their existing name, status and position.
  const first = { number: part.number + '.1', items: part.items.slice(0, half) };
  const second = { number: part.number + '.2', items: part.items.slice(half) };
  return parts.flatMap((item) => (item === part ? [first, second] : [item]));
}

export function ExportParts({
  parts,
  locale,
  last,
  preview,
}: {
  parts: ExportPart[];
  locale: string;
  last: string | undefined;
  preview: (part: ExportPart) => void;
}) {
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const next = parts.find((item) => !item.requested && !item.copied);
  const anchor = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    anchor.current?.focus({ preventScroll: true });
    anchor.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground">{m.notes_export_visit()}</p>
      <ol className="divide-y divide-border">
        {parts.map((part) => {
          const times = part.items.map((item) => Date.parse(memoCapturedAt(item)));
          const range = dates.formatRange(Math.min(...times), Math.max(...times));
          const label = m.notes_export_part({ n: part.number, count: part.items.length });
          return (
            <li key={part.number} className="min-w-0 space-y-1 py-2 [&>details]:border-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold">{label}</h3>
                  <p className="text-muted-foreground">
                    {part.state === 'attention'
                      ? m.notes_export_attention()
                      : part.state === 'previewed'
                        ? m.notes_export_previewed()
                        : m.notes_export_pending()}
                  </p>
                </div>
                <Button
                  ref={last === part.number ? anchor : undefined}
                  variant={part === next ? 'default' : 'outline'}
                  className={knowledgeControl + ' scroll-mt-20'}
                  onClick={() => preview(part)}
                >
                  {m.rw_knowledge_preview()}
                  <span className="sr-only"> {label}</span>
                </Button>
              </div>
              {Object.values(part.requested ?? {}).map((file) => (
                <p key={file} className="text-xs">
                  {m.notes_export_requested()} · <bdi>{file}</bdi>
                </p>
              ))}
              {Object.values(part.copied ?? {}).map((file) => (
                <p key={file} className="text-xs">
                  {m.thread_portable_copied()} · <bdi>{file}</bdi>
                </p>
              ))}
              <KnowledgeDetails
                label={
                  <>
                    <span className="sr-only">{m.notes_export_selection()} · </span>
                    {range}
                  </>
                }
              >
                <ChosenMemos chosen={part.items} locale={locale} />
              </KnowledgeDetails>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
