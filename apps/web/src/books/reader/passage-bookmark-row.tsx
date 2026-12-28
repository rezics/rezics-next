import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, Trash2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { revealReadingTool } from './reader-workspace';
import type { Locale } from '../../paraglide/runtime.js';

/** A tap beside Open must not immediately delete a named place. */
export function PassageBookmarkRow({
  name,
  saved,
  locale,
  busy,
  open,
  remove,
  retained,
  elsewhere,
}: {
  name: string;
  saved: boolean;
  locale: Locale;
  busy: boolean;
  open: () => void;
  remove: () => void;
  retained?: boolean;
  elsewhere?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const row = useRef<HTMLLIElement>(null);
  const afterRemove = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (saved) revealReadingTool(row.current);
  }, [saved]);
  const label = m.book_reader_bookmarks_remove({ name }, { locale });

  return (
    <li ref={row} className="min-w-0 py-0.5">
      {saved && (
        <p role="status" className="text-sm font-medium wrap-anywhere">
          {m.book_reader_bookmark_saved({ name }, { locale })}
        </p>
      )}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ui-control-sm min-w-0 grow flex-wrap justify-start text-start text-primary"
          disabled={busy}
          onClick={open}
        >
          <bdi className="min-w-0 whitespace-normal wrap-anywhere">{name}</bdi>
          {elsewhere ? (
            <BookOpen aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
          )}
          {retained && (
            <span className="text-xs text-muted-foreground">{m.book_reader_quotation_retained({}, { locale })}</span>
          )}
        </Button>
        <AlertDialog
          open={confirming}
          onOpenChange={(open) => {
            if (open) afterRemove.current = null;
            setConfirming(open);
          }}
        >
          <AlertDialogTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-touch-target shrink-0 text-muted-foreground"
                aria-label={label}
                disabled={busy}
              />
            }
          >
            <Trash2 aria-hidden="true" className="size-4" />
          </AlertDialogTrigger>
          <AlertDialogContent
            className="max-h-[85dvh] overflow-y-auto"
            initialFocus={cancel}
            finalFocus={() => {
              revealReadingTool(afterRemove.current);
              return afterRemove.current ?? true;
            }}
          >
            <AlertDialogTitle className="wrap-anywhere">{label}</AlertDialogTitle>
            <AlertDialogFooter>
              <AlertDialogCancel ref={cancel} className="ui-control">
                {m.action_cancel({}, { locale })}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                className="ui-control"
                disabled={busy}
                onClick={() => {
                  afterRemove.current = row.current?.closest('details')?.querySelector('summary') ?? null;
                  setConfirming(false);
                  remove();
                }}
              >
                {m.library_remove({}, { locale })}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </li>
  );
}
