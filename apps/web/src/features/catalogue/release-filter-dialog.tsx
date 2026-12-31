import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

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
        <div className="sticky -bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 border-t bg-popover py-3">
          <Button
            variant="ghost"
            type="button"
            className="ui-control h-auto max-w-full px-1 text-muted-foreground whitespace-normal"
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
