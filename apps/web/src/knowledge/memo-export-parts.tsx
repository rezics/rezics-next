import { useLayoutEffect, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { ChosenMemos } from './chosen-memos';
import type { MemoExportFormat, MemoSelection } from './memo-export';
import { memoPortableLimit } from './memo-portable-format';
import { knowledgeControl, KnowledgeDetails } from './workspace';

// Bound the in-memory selection independently of the much smaller file and read limits.
export const selectionLimit = 100;
export type ExportPart = {
  number: number;
  items: MemoSelection[];
  state?: 'previewed' | 'attention';
  requested?: Partial<Record<MemoExportFormat, string>>;
  copied?: Partial<Record<MemoExportFormat, string>>;
};

/** Only extend a part that has yet to be checked. Never move a memo out of a reviewed file. */
export function addToParts(parts: ExportPart[], additions: MemoSelection[]): ExportPart[] {
  const next = [...parts];
  const last = next.at(-1);
  let offset = 0;
  if (last && !last.state && last.items.length < memoPortableLimit) {
    const extra = additions.slice(0, memoPortableLimit - last.items.length);
    next[next.length - 1] = { ...last, items: [...last.items, ...extra] };
    offset = extra.length;
  }
  while (offset < additions.length) {
    next.push({
      number: Math.max(0, ...next.map((item) => item.number)) + 1,
      items: additions.slice(offset, offset + memoPortableLimit),
    });
    offset += memoPortableLimit;
  }
  return next;
}

export function removeFromParts(parts: ExportPart[], removed: Set<string>): ExportPart[] {
  return parts.flatMap((part) => {
    const items = part.items.filter(({ memoId }) => !removed.has(memoId));
    if (items.length === part.items.length) return [part];
    return items.length ? [{ number: part.number, items }] : [];
  });
}

export function splitPart(parts: ExportPart[], part: ExportPart): ExportPart[] {
  const half = Math.ceil(part.items.length / 2);
  const first = { number: part.number, items: part.items.slice(0, half) };
  const second = { number: Math.max(...parts.map((item) => item.number)) + 1, items: part.items.slice(half) };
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
  last: number | undefined;
  preview: (part: ExportPart) => void;
}) {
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
          const label = m.notes_export_part({ n: part.number, count: part.items.length });
          return (
            <li key={part.number} className="min-w-0 py-2">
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
                  variant={part.requested || part.copied ? 'outline' : 'default'}
                  className={knowledgeControl + ' scroll-mt-20'}
                  onClick={() => preview(part)}
                >
                  {m.rw_knowledge_preview()}
                  <span className="sr-only"> {label}</span>
                </Button>
              </div>
              {Object.values(part.requested ?? {}).map((file) => (
                <p key={file}>
                  {m.notes_export_requested()} · <bdi>{file}</bdi>
                </p>
              ))}
              {Object.values(part.copied ?? {}).map((file) => (
                <p key={file}>
                  {m.thread_portable_copied()} · <bdi>{file}</bdi>
                </p>
              ))}
              <KnowledgeDetails label={m.notes_export_selection()}>
                <ChosenMemos chosen={part.items} locale={locale} />
              </KnowledgeDetails>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
