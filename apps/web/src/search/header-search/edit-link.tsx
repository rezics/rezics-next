import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';

export const headerSearchEditEvent = 'rezics:edit-search-query';
export const headerSearchEntry = 'header-search-entry';
export type HeaderSearchEdit = {
  query: string;
  selection?: { start: number; end: number } | undefined;
  apply?: ((query: string, syntax?: 'advanced') => void) | undefined;
  source: HTMLElement;
};

export function HeaderSearchEditLink({
  children,
  query,
  selection,
  apply,
}: Omit<HeaderSearchEdit, 'source'> & { children: ReactNode }) {
  return (
    <a
      className={buttonVariants({ variant: 'outline' })}
      href={`#${headerSearchEntry}`}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const dispatched = new CustomEvent<HeaderSearchEdit>(headerSearchEditEvent, {
          cancelable: true,
          detail: { query, selection, apply, source: event.currentTarget },
        });
        if (!event.currentTarget.ownerDocument.dispatchEvent(dispatched)) event.preventDefault();
      }}
    >
      {children}
    </a>
  );
}
