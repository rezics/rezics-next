import { useId, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Trash2 } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

/** A tap beside Open must not immediately delete a named place. */
export function PassageBookmarkRow({
  name,
  locale,
  busy,
  open,
  remove,
  retained,
  elsewhere,
}: {
  name: string;
  locale: Locale;
  busy: boolean;
  open: () => void;
  remove: () => void;
  retained?: boolean;
  elsewhere?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const confirmation = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const group = confirmation.current;
    const panel = group?.closest('details');
    if (!confirming || !panel) return;
    const bar = panel.closest<HTMLElement>('[data-slot="reading-position"]');
    if (bar && group)
      bar.scrollTop += Math.max(0, group.getBoundingClientRect().bottom - bar.getBoundingClientRect().bottom + 8);
    const reset = () => setConfirming(false);
    panel.addEventListener('toggle', reset);
    return () => panel.removeEventListener('toggle', reset);
  }, [confirming]);
  const label = m.book_reader_bookmarks_remove({ name }, { locale });
  function cancel() {
    setConfirming(false);
    trigger.current?.focus();
  }
  return (
    <li
      className="min-w-0 py-0.5"
      onKeyDown={(event) => {
        if (confirming && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          cancel();
        }
      }}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ui-control-sm min-w-0 grow flex-wrap justify-start text-start"
          disabled={busy}
          onClick={open}
        >
          <bdi className="min-w-0 whitespace-normal wrap-anywhere">{name}</bdi>
          {elsewhere && <BookOpen aria-hidden="true" className="size-4 shrink-0" />}
          {retained && (
            <span className="text-xs text-muted-foreground">{m.book_reader_quotation_retained({}, { locale })}</span>
          )}
        </Button>
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target shrink-0 text-muted-foreground"
          aria-label={label}
          aria-expanded={confirming}
          disabled={busy}
          onClick={() => setConfirming(!confirming)}
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </Button>
      </div>
      {confirming && (
        <div
          ref={confirmation}
          role="group"
          aria-labelledby={id}
          className="flex min-w-0 flex-wrap items-center justify-end gap-x-2 ps-2"
        >
          <span id={id} className="min-w-0 grow basis-full wrap-anywhere sm:basis-auto">
            {label}
          </span>
          <Button type="button" size="sm" variant="ghost" className="ui-control-sm" disabled={busy} onClick={cancel}>
            {m.action_cancel({}, { locale })}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            className="ui-control-sm"
            disabled={busy}
            onClick={(event) => {
              if (event.detail === 0) trigger.current?.closest('details')?.querySelector('summary')?.focus();
              remove();
            }}
          >
            {m.library_remove({}, { locale })}
          </Button>
        </div>
      )}
    </li>
  );
}
