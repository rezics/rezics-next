'use client';

import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@rezics/ui/shadcn/command';
import type { Node } from '@tiptap/pm/model';
import type { Selection } from '@tiptap/pm/state';
import { ArrowDownToLine, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { behaviorControlLabels, type BehaviorControlLabels } from './editor-behavior-labels.ts';
import { focusCommandSearch, observeCommandActiveDescendants } from './editor-command-aria.ts';
import { editorCommandLabel, type RichTextEditorLabels } from './editor-labels.ts';

export type MoveTarget = { doc: Node; selection: Selection; first: number; last: number };
const pageSize = 20;

function watchOptions(root: HTMLDivElement | null) {
  return root ? observeCommandActiveDescendants(root) : undefined;
}

function blockText(node: Node, labels: RichTextEditorLabels): string {
  const text = node.textBetween(0, node.content.size, ' ', ' ').trim();
  if (text) return text;
  switch (node.type.name) {
    case 'image':
      return node.attrs.alt || labels.image;
    case 'extensionBlock':
      return node.attrs.fallback || editorCommandLabel(labels, 'embeddedComponent');
    case 'media':
      return node.attrs.caption || editorCommandLabel(labels, 'mediaUnavailable');
    case 'heading':
      return 'H' + node.attrs.level;
    case 'horizontalRule':
      return labels.horizontalRule;
    case 'table':
    case 'paragraph':
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
    case 'codeBlock':
      return labels[node.type.name];
    case 'blockquote':
      return labels.quote;
    default:
      return '—';
  }
}

function excerpt(text: string, match = 0) {
  const start = Math.max(0, match - 16);
  return (start ? '…' : '') + text.slice(start, start + 90) + (text.length > start + 90 ? '…' : '');
}

export function MoveBlocksDialog({
  target,
  labels,
  onMove,
  onClose,
}: {
  target: MoveTarget;
  labels: RichTextEditorLabels;
  onMove: (before: number) => void;
  onClose: () => void;
}) {
  const { doc, first, last } = target;
  const t = (key: keyof BehaviorControlLabels) => labels[key] ?? behaviorControlLabels[key];
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [active, setActive] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const destinations = useMemo(() => {
    const choices: { number: number; pos: number; text: string }[] = [];
    doc.forEach((node, pos, index) => {
      // The gaps at both edges of the source reproduce the original order.
      if (index < first || index > last + 1) choices.push({ number: index + 1, pos, text: blockText(node, labels) });
    });
    return choices;
  }, [doc, first, last, labels]);
  const needle = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      needle
        ? destinations.filter(
            ({ number, text }) =>
              String(number) === needle || '#' + number === needle || text.toLowerCase().includes(needle),
          )
        : destinations,
    [destinations, needle],
  );
  const start = page * pageSize;
  const visible = matches.slice(start, start + pageSize);
  const selected = visible.some(({ number }) => String(number) === active) ? active : String(visible[0]?.number ?? '');
  const canEnd = last < doc.childCount - 1;
  const source = first === last ? String(first + 1) : `${first + 1}–${last + 1}`;
  function go(next: number) {
    setActive('');
    setPage(next);
    input.current?.focus({ preventScroll: true });
  }
  return (
    <ResponsiveDialog
      open
      title={t('moveBlocksTo')}
      description={
        <span className="line-clamp-2 break-words">
          <bdi>#{source}</bdi> · <bdi>{excerpt(blockText(doc.child(first), labels))}</bdi>
          {last !== first ? (
            <>
              {' '}
              … <bdi>{excerpt(blockText(doc.child(last), labels))}</bdi>
            </>
          ) : null}
        </span>
      }
      closeLabel={labels.cancel}
      finalFocus={() => false}
      onOpenChangeComplete={(open) => {
        if (open) focusCommandSearch(input.current);
      }}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {destinations.length ? (
        <Command
          ref={watchOptions}
          label={t('moveBefore')}
          shouldFilter={false}
          value={selected}
          onValueChange={setActive}
          className="min-w-0 rounded-xl"
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDownCapture={(event) => {
            if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) event.stopPropagation();
          }}
        >
          <CommandInput
            ref={input}
            aria-label={t('moveBlockSearch')}
            placeholder={t('moveBlockSearch')}
            value={query}
            onValueChange={(value) => {
              setActive('');
              setQuery(value);
              setPage(0);
            }}
          />
          <CommandList key={start} className="max-h-[min(40dvh,20rem)] overscroll-contain">
            {matches.length ? (
              <CommandGroup heading={t('moveBefore')}>
                {visible.map(({ number, text, pos }) => (
                  <CommandItem
                    key={number}
                    value={String(number)}
                    className="ui-touch-target min-h-9 min-w-0 [&>svg]:hidden"
                    onSelect={() => {
                      if (!composing.current) onMove(pos);
                    }}
                  >
                    <bdi className="shrink-0 text-xs tabular-nums text-muted-foreground">#{number}</bdi>
                    <bdi className="line-clamp-2 min-w-0 break-words">
                      {excerpt(text, text.toLowerCase().indexOf(needle))}
                    </bdi>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : (
              <div role="option" aria-disabled="true" className="p-4 text-center text-sm">
                {labels.slashEmpty}
              </div>
            )}
          </CommandList>
        </Command>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {canEnd ? (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              if (!composing.current) onMove(doc.content.size);
            }}
          >
            <ArrowDownToLine aria-hidden="true" />
            {t('moveToEnd')}
          </Button>
        ) : null}
        {matches.length > pageSize ? (
          <div className="ms-auto flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={t('movePreviousPage')}
              disabled={!page}
              onClick={() => go(page - 1)}
            >
              <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
            </Button>
            <span className="text-xs tabular-nums" role="status">
              {start + 1}–{Math.min(start + pageSize, matches.length)} / {matches.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={t('moveNextPage')}
              disabled={start + pageSize >= matches.length}
              onClick={() => go(page + 1)}
            >
              <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          </div>
        ) : null}
      </div>
    </ResponsiveDialog>
  );
}
