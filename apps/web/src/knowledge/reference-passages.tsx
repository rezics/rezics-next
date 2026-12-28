import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { passageLabel } from '../passage-label';
import { visitReferenceNodes } from './reference-model';
import { inspectedPassage } from './reference-paste';
import { knowledgeControl } from './workspace';

export function savedPassages(body: DocumentSnapshot, anchor: string | undefined) {
  const items: { id: string; number: number; text: string }[] = [];
  let found = false;
  visitReferenceNodes(body.doc, (node) => {
    const id = node.attrs?.id;
    if (typeof id !== 'string') return;
    if (id === anchor) found = true;
    const text = inspectedPassage(body, node).trim();
    if (text && id.length <= 256) items.push({ id, number: items.length + 1, text });
  });
  return { items, missing: !!anchor && !found };
}

const windowSize = 6;

/** Search the entire admitted revision. Only mount one page of choices at a time. */
export function ReferencePassages({
  passages,
  anchor,
  sameRevision,
  locale,
  choose,
  showContext = false,
}: {
  passages: ReturnType<typeof savedPassages>;
  anchor?: string | undefined;
  sameRevision: boolean;
  locale: string;
  choose: (id: string, text: string, event: MouseEvent<HTMLButtonElement>) => void;
  showContext?: boolean;
}) {
  const options = { locale: locale as never };
  const [query, setQuery] = useState('');
  const [start, setStart] = useState(0);
  const id = useId();
  const list = useRef<HTMLOListElement>(null);
  // Keep the neighbor from the unfiltered revision, even across a page boundary.
  const neighbors = useMemo(() => {
    const cues = new Map<string, string>();
    if (!showContext) return cues;
    const labels = passages.items.map(({ text }) => passageLabel(text));
    const first = new Map<string, number>();
    function remember(index: number) {
      const neighbor = index === 0 ? 1 : index - 1;
      cues.set(passages.items[index]!.id, neighbor + 1 + '. ' + labels[neighbor]);
    }
    labels.forEach((label, index) => {
      const previous = first.get(label);
      if (previous === undefined) first.set(label, index);
      else {
        remember(previous);
        remember(index);
      }
    });
    return cues;
  }, [passages, showContext]);
  const needle = query.trim().toLocaleLowerCase(locale);
  const rows = needle
    ? passages.items.filter(({ text }) => text.toLocaleLowerCase(locale).includes(needle))
    : passages.items;
  const changePage = (offset: number) => {
    setStart(offset);
    list.current?.focus();
    list.current?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <div className="min-w-0 space-y-2">
      {passages.missing && (
        <p role="status" className="text-sm font-medium">
          {m.knowledge_backlinks_missing({}, options)}
        </p>
      )}
      {passages.items.length > windowSize && (
        <>
          <Label htmlFor={id}>{m.knowledge_backlinks_filter({}, options)}</Label>
          <Input
            id={id}
            type="search"
            autoComplete="off"
            value={query}
            maxLength={256}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setStart(0);
            }}
          />
        </>
      )}
      {!rows.length && (
        <p role="status" className="text-sm text-muted-foreground">
          {needle ? m.knowledge_backlinks_none({}, options) : m.knowledge_backlinks_empty_preview({}, options)}
        </p>
      )}
      <ol
        ref={list}
        tabIndex={-1}
        aria-label={m.knowledge_block_citation_choose({}, options)}
        className="divide-y divide-border"
      >
        {rows.slice(start, start + windowSize).map(({ id, number, text }) => (
          <li key={id}>
            <Button
              type="button"
              variant="ghost"
              disabled={sameRevision && anchor === id}
              className={`${knowledgeControl} h-auto w-full justify-start whitespace-normal px-1 py-2`}
              onClick={(event) => choose(id, text, event)}
            >
              <span className="self-start tabular-nums text-muted-foreground">{number}.</span>
              <span className="min-w-0 text-start [overflow-wrap:anywhere]">
                {anchor === id && <strong className="block">{m.knowledge_backlinks_match({}, options)}</strong>}
                <bdi>{passageLabel(text)}</bdi>
                {neighbors.has(id) && (
                  <span className="block text-xs leading-relaxed text-muted-foreground">
                    <bdi>{neighbors.get(id)}</bdi>
                  </span>
                )}
              </span>
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {start > 0 && (
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            onClick={() => changePage(start - windowSize)}
          >
            {m.knowledge_backlinks_previous({}, options)}
          </Button>
        )}
        {start + windowSize < rows.length && (
          <Button
            type="button"
            variant="outline"
            className={knowledgeControl}
            onClick={() => changePage(start + windowSize)}
          >
            {m.knowledge_navigation_more({}, options)}
          </Button>
        )}
      </div>
    </div>
  );
}
