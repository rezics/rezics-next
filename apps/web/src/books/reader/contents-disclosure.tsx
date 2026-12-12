import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, ChevronUp, LoaderCircle } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';

export const contentsPreviewSize = 8;

/** Keep the first control mounted when the last batch replaces Show more with Show less. */
export function ContentsDisclosure({
  locale,
  onMore,
  onLess,
  pending = false,
  controls,
  slot = 'contents-disclosure',
}: {
  locale: string;
  onMore?: (() => void) | undefined;
  onLess?: (() => void) | undefined;
  pending?: boolean;
  controls?: string | undefined;
  slot?: string;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const collapsing = useRef(false);
  useLayoutEffect(() => {
    if (!collapsing.current) return;
    collapsing.current = false;
    first.current?.focus({ preventScroll: true });
    first.current?.scrollIntoView?.({ block: 'nearest' });
  });
  if (!onMore && !onLess) return null;
  const options = { locale: locale as never };
  const button = (more: boolean, primary: boolean) => (
    <Button
      ref={primary ? first : undefined}
      type="button"
      size="sm"
      variant="ghost"
      className="ui-control-sm h-auto min-w-0 gap-1.5 rounded-full px-3 py-2 text-sm font-medium whitespace-normal text-muted-foreground hover:text-foreground"
      aria-controls={controls}
      aria-disabled={pending || undefined}
      onClick={() => {
        if (pending) return;
        if (more) onMore?.();
        else {
          collapsing.current = true;
          onLess?.();
        }
      }}
    >
      {more ? m.disclosure_show_more({}, options) : m.disclosure_show_less({}, options)}
      {more && pending ? (
        <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      ) : more ? (
        <ChevronDown aria-hidden className="size-4 shrink-0" />
      ) : (
        <ChevronUp aria-hidden className="size-4 shrink-0" />
      )}
    </Button>
  );
  return (
    <div data-slot={slot} aria-busy={pending} className="flex min-w-0 items-center justify-center gap-2 py-1.5">
      <span aria-hidden className="h-px flex-1 bg-linear-to-r from-transparent to-border rtl:rotate-180" />
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-1">
        {button(!!onMore, true)}
        {onMore && onLess && button(false, false)}
      </div>
      <span aria-hidden className="h-px flex-1 bg-linear-to-l from-transparent to-border rtl:rotate-180" />
    </div>
  );
}
