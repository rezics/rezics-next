import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import type { BookmarkSource } from './checkpoint-group';
import type { ReaderPassagePosition } from './checkpoint-position';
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
  source,
  heading,
  passage,
  saved,
  locale,
  busy,
  open,
  remove,
  retained,
  elsewhere,
  changes,
}: {
  name: string;
  source?: BookmarkSource;
  heading?: string;
  passage?:
    | { position: ReaderPassagePosition; target: Parameters<ReaderPassagePosition['passageText']>[0] }
    | undefined;
  saved: boolean;
  locale: Locale;
  busy: boolean;
  open: () => void;
  remove: () => void;
  retained?: boolean;
  elsewhere?: boolean;
  changes?: ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const row = useRef<HTMLLIElement>(null);
  const afterRemove = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (saved) revealReadingTool(row.current);
  }, [saved]);
  const [excerpt, setExcerpt] = useState<string | null>(null);
  const position = passage?.position;
  const target = passage?.target;
  useLayoutEffect(() => {
    // Only mounted rows may read a spoiler-safe preview from the active chapter.
    setExcerpt(position && target ? position.passageText(target) : null);
  }, [position, target]);
  const sourceLabel =
    source === 'account'
      ? m.book_reader_bookmarks_account({}, { locale })
      : source === 'device'
        ? m.book_reader_bookmarks_device({}, { locale })
        : undefined;
  const chapter = elsewhere
    ? source === 'account'
      ? m.arc_passage_elsewhere({}, { locale })
      : m.book_reader_checkpoint_other_chapter({}, { locale })
    : heading;
  const edition = retained ? m.book_reader_quotation_retained({}, { locale }) : undefined;
  const description = [sourceLabel, chapter, edition].filter(Boolean).join(' · ');
  const label = m.book_reader_bookmarks_remove({ name }, { locale });

  return (
    <li ref={row} data-source={source} className="min-w-0 py-0.5">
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
          className="ui-control-sm h-auto min-h-11 min-w-0 flex-1 flex-col items-stretch gap-1 rounded-md px-2 py-2 text-start whitespace-normal"
          aria-label={name}
          aria-description={description || undefined}
          disabled={busy}
          onClick={open}
        >
          <span className="flex min-w-0 items-baseline justify-between gap-2">
            <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
            {sourceLabel && <span className="shrink-0 text-xs font-normal text-muted-foreground">{sourceLabel}</span>}
          </span>
          {(chapter || excerpt) && (
            <span className="line-clamp-2 text-xs leading-relaxed font-normal text-muted-foreground wrap-anywhere">
              <bdi>{chapter}</bdi>
              {excerpt && (
                <>
                  {' '}
                  · <bdi>{excerpt}</bdi>
                </>
              )}
            </span>
          )}
          {edition && <span className="text-xs text-muted-foreground">{edition}</span>}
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
                className="ui-touch-target size-11 shrink-0 text-muted-foreground"
                aria-label={label}
                aria-description={description || undefined}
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
            {description && <p className="text-sm text-muted-foreground wrap-anywhere">{description}</p>}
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
      {changes}
    </li>
  );
}
