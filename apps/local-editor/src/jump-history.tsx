import type { Text } from '@codemirror/state';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, ArrowRight, Eye, Pencil, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useManuscriptList } from './manuscript-list.ts';
import type { ManuscriptNavigation, Place } from './manuscript-navigation.ts';

// Derive labels only while the dialog is open. Take a short window even
// when a writer selected an entire chapter or pasted one very long line.
function describe(doc: Text, { selection, preview }: Place) {
  const at = preview?.heading ?? preview?.at ?? selection.main.from;
  const line = doc.lineAt(at);
  const end = preview ? at : Math.min(selection.main.to, at + 64);
  const from = Math.max(line.from, at - 24);
  const context = preview && line.number < doc.lines ? doc.line(line.number + 1).to : line.to;
  const to = Math.min(Math.max(context, end), end + 80);
  const before = doc.sliceString(from, at).replace(/^[\uDC00-\uDFFF]/, '');
  const marked = doc.sliceString(at, end).replace(/[\uD800-\uDBFF]$/, '');
  const after = doc
    .sliceString(at + marked.length, to)
    .replace(/[\uD800-\uDBFF]$/, '')
    .replace(/\n/g, ' ');
  const mode = preview ? 'Preview' : 'Source';
  const location = 'Line ' + line.number + (at > line.from ? ' · Col ' + (at - line.from + 1) : '');
  const text = before + marked + after;
  return { before, marked, after, mode, location, search: (mode + ' ' + location + ' ' + text).toLowerCase() };
}

export function JumpHistory({
  doc,
  navigation,
  onJump,
  onCancel,
}: {
  doc: Text;
  navigation: ManuscriptNavigation;
  onJump: (direction: 'back' | 'forward', steps: number) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const jumping = useRef(false);
  const stops = useMemo(
    () => navigation.stops().map(({ direction, steps, place }) => ({ direction, steps, ...describe(doc, place) })),
    [doc, navigation],
  );
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return stops.filter((stop) => stop.search.includes(needle));
  }, [query, stops]);
  function jump(index: number) {
    const stop = matches[index];
    if (!stop) return;
    jumping.current = true;
    onJump(stop.direction, stop.steps);
  }
  const { list, search, navigate } = useManuscriptList({
    total: matches.length,
    active,
    choose: setActive,
    results: matches,
    pageSize: 5,
    onEnter: () => jump(active),
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        className="flex max-h-[min(34rem,calc(100dvh-1rem))] max-w-[calc(100%-1rem)] flex-col gap-2 p-4 pt-2 sm:max-w-xl"
        showCloseButton={false}
        initialFocus={search}
        finalFocus={() => !jumping.current}
        onKeyDown={navigate}
      >
        <div className="flex shrink-0 items-center justify-between">
          <DialogTitle>Jump history</DialogTitle>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target"
            aria-label="Close"
            title="Close (Esc)"
            onClick={onCancel}
          >
            <X aria-hidden />
          </Button>
        </div>
        {stops.length ? (
          <>
            <Input
              ref={search}
              className="shrink-0"
              type="search"
              aria-label="Filter jump history"
              placeholder="Filter by words, line or view"
              value={query}
              maxLength={128}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
            />
            {matches.length ? (
              <ol ref={list} className="min-h-0 overflow-auto overscroll-contain">
                {matches.map(({ direction, steps, mode, location, before, marked, after }, index) => {
                  const Arrow = direction === 'back' ? ArrowLeft : ArrowRight;
                  const View = mode === 'Preview' ? Eye : Pencil;
                  return (
                    <li key={direction + steps}>
                      <Button
                        variant="ghost"
                        className="ui-control grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-start font-normal ring-inset aria-current:bg-muted"
                        tabIndex={active === index ? 0 : -1}
                        aria-current={active === index || undefined}
                        onFocus={() => setActive(index)}
                        onClick={() => jump(index)}
                      >
                        <span className="row-span-2 flex items-center gap-1 text-muted-foreground tabular-nums">
                          <Arrow aria-hidden />
                          <span className="sr-only">{direction}</span>
                          {steps}
                        </span>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <View aria-hidden className="size-3.5" />
                          {mode}
                          <span className="ms-auto tabular-nums">{location}</span>
                        </span>
                        <bdi className="block truncate">
                          {before}
                          {marked && <mark className="bg-destination/20 font-semibold text-foreground">{marked}</mark>}
                          {after || (!marked && !before && 'Blank line')}
                        </bdi>
                      </Button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p role="status" className="py-3 text-muted-foreground">
                No matching places. Try fewer words.
              </p>
            )}
            <p className="shrink-0 text-xs text-muted-foreground" role="status">
              {matches.length} of {stops.length} · ↑ ↓ to choose · Enter to jump
            </p>
          </>
        ) : (
          <p className="text-muted-foreground">Jump with Find or Outline to return to this place later.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
