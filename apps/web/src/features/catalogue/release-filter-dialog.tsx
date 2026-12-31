import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ListFilter } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

export function ReleaseFilterTrigger({
  ref,
  locale,
  open,
  onOpen,
  count,
  compact,
}: {
  ref: Ref<HTMLButtonElement>;
  locale: string;
  open: boolean;
  onOpen(): void;
  count: number;
  compact?: boolean;
}) {
  const o = { locale: locale as Locale };
  return (
    <Button
      ref={ref}
      type="button"
      variant="secondary"
      className={'ui-control shrink-0 rounded-md px-2.5' + (compact ? ' @3xl:hidden' : '')}
      aria-label={m.search_filters({}, o)}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={onOpen}
    >
      <ListFilter aria-hidden />
      {m.library_shelf_filters({}, o)}
      {count > 0 && <span className="rounded-full bg-foreground px-1.5 text-xs text-background">{count}</span>}
    </Button>
  );
}

/** Both finders stage changes here. Only Apply commits them to the owner's list. */
export function ReleaseFilterDialog({
  locale,
  open,
  description,
  finalFocus,
  close,
  clear,
  apply,
  valid = true,
  children,
}: {
  locale: string;
  open: boolean;
  description: ReactNode;
  finalFocus(): HTMLElement | false;
  close(): void;
  clear(): void;
  apply(): void;
  valid?: boolean;
  children: ReactNode;
}) {
  const o = { locale: locale as Locale };
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={m.search_filters({}, o)}
      description={description}
      closeLabel={m.search_close_filters({}, o)}
      finalFocus={finalFocus}
    >
      <form
        data-release-filters=""
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          apply();
          close();
        }}
      >
        {children}
        <div className="sticky -bottom-4 z-10 grid grid-cols-2 gap-3 border-t bg-popover py-4">
          <Button
            variant="outline"
            type="button"
            className="ui-control h-auto max-w-full whitespace-normal"
            onClick={clear}
          >
            {m.favorites_filter_clear({}, o)}
          </Button>
          <Button className="ui-control h-auto max-w-full whitespace-normal" type="submit" disabled={!valid}>
            {m.search_apply({}, o)}
          </Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
