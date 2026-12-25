import { readerContent, type HistoryView, type ReaderController, type ReaderScreen } from '@rezics/narrata/reader';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ChevronRight, History } from 'lucide-react';
import { useRef, useState } from 'react';
import type { NarrataReaderCopy } from './reader-copy';

function visitTitle(screen: ReaderScreen, entry: HistoryView, copy: NarrataReaderCopy) {
  const artifact = screen.artifacts?.[entry.id];
  if (!entry.title || (screen.artifacts && !artifact)) return copy.visited;
  const title = readerContent(screen, { content: entry.title }, artifact);
  if (title?.status !== 'ok' || !('text' in title.payload) || !title.payload.text.trim()) return copy.visited;
  return (
    <bdi lang={(artifact && screen.contexts?.[artifact]?.languages?.[0]) || screen.context.languages?.[0]}>
      {title.payload.text}
    </bdi>
  );
}

function Visits({
  screen,
  copy,
  checkout,
}: {
  screen: ReaderScreen;
  copy: NarrataReaderCopy;
  checkout: (id: string) => void;
}) {
  const { history, cursor } = screen.book.view;
  // Depth and title can both repeat across branches. Numbers identify rows in this list only.
  const positions = new Map(history.map((entry, index) => [entry.id, index + 1]));
  return (
    <ol className="min-w-0 divide-y text-sm">
      {history.map((entry, index) => {
        const previous = entry.parent && positions.get(entry.parent);
        const parent = previous ? history[previous - 1] : undefined;
        const current = entry.id === cursor;
        const label = (
          <>
            <span className="self-start text-muted-foreground tabular-nums">{index + 1}.</span>
            <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
              <span className="font-medium">{visitTitle(screen, entry, copy)}</span>
              {parent ? (
                <span className="text-muted-foreground">
                  {copy.from} {previous} · {visitTitle(screen, parent, copy)}
                </span>
              ) : null}
              {entry.finished ? <span>{copy.ending}</span> : null}
            </span>
          </>
        );
        return (
          <li key={entry.id}>
            {current ? (
              <div aria-current="step" className="flex items-center gap-3 rounded-lg bg-muted p-3 leading-snug">
                {label}
                <span className="max-w-24 font-medium wrap-anywhere">{copy.here}</span>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="ui-control h-auto w-full justify-start gap-3 rounded-lg p-3 text-start leading-snug font-normal whitespace-normal"
                onClick={() => checkout(entry.id)}
              >
                {label}
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              </Button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function ReadingHistory({
  controller,
  screen,
  copy,
  disabled,
}: {
  controller: ReaderController;
  screen: ReaderScreen;
  copy: NarrataReaderCopy;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const moveAfterClose = useRef<(() => void) | null>(null);
  const { history, cursor } = screen.book.view;
  const parent = history.find((entry) => entry.id === cursor)?.parent;
  const checkout = (id: string) => {
    if (disabled || controller.getSnapshot().screen !== screen) return;
    void controller.checkout(id);
  };
  if (history.length < 2) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      {parent && history.some((entry) => entry.id === parent) ? (
        <Button
          variant="outline"
          type="button"
          className="ui-control"
          disabled={disabled}
          onClick={() => checkout(parent)}
        >
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          {copy.messages.previous}
        </Button>
      ) : null}
      <Button
        ref={opener}
        variant="outline"
        type="button"
        className="ui-control"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => {
          moveAfterClose.current = null;
          setOpen(true);
        }}
      >
        <History aria-hidden="true" className="size-4 shrink-0" />
        {copy.visits}
        <span aria-hidden="true" className="text-muted-foreground tabular-nums">
          {history.length}
        </span>
      </Button>
      <ResponsiveDialog
        open={open && !disabled}
        onOpenChange={setOpen}
        title={copy.visits}
        description={copy.reopen}
        closeLabel={copy.close}
        finalFocus={() => !moveAfterClose.current && (opener.current ?? false)}
        onOpenChangeComplete={(expanded) => {
          // Allow the SDK to focus the new heading only after the modal releases focus.
          if (expanded || !moveAfterClose.current) return;
          const run = moveAfterClose.current;
          moveAfterClose.current = null;
          run();
        }}
      >
        {open && !disabled ? (
          <Visits
            screen={screen}
            copy={copy}
            checkout={(id) => {
              moveAfterClose.current = () => checkout(id);
              setOpen(false);
            }}
          />
        ) : null}
      </ResponsiveDialog>
    </div>
  );
}
