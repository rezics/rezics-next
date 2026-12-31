import { PaginationContent, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { PageButton, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { EditorState } from './recovery';

type Props = {
  position: EditorState['position'];
  hasNext: boolean;
  footer: boolean;
  busy: boolean;
  disabled: boolean;
  onMove: (target: number, control: HTMLButtonElement) => void;
};

/** Positions along the admitted path. Only the current response can offer a forward step. */
export function GrantPages({ position, footer, hasNext, busy, disabled, onMove }: Props) {
  const { number, previous } = position;
  if (number === 1 && !hasNext) return null;
  const format = new Intl.NumberFormat(getLocale());
  const firstRetained = number - previous;
  const pages = Array.from({ length: previous + 1 + Number(hasNext) }, (_, index) => firstRetained + index);
  if (firstRetained > 1) pages.unshift(1);
  return (
    <PageNavigation
      aria-label={footer ? `${m.access_page_navigation()} · ${m.rwshelfspot_page_links()}` : m.access_page_navigation()}
      className="gap-x-3 border-b py-1"
    >
      <span className="text-sm text-muted-foreground">{m.access_page_navigation()}</span>
      <PaginationContent className="flex-wrap justify-center">
        {pages.map((page) => {
          const value = format.format(page);
          const label = m.search_window_current({ number: value });
          const direction =
            page > number
              ? m.access_next_page()
              : page === 1
                ? m.access_first_page()
                : page === number - 1
                  ? m.access_previous_page()
                  : label;
          return (
            <PaginationItem key={page} className="flex items-center">
              {page === firstRetained && firstRetained > 2 && (
                <span aria-hidden className="px-2 text-muted-foreground">
                  …
                </span>
              )}
              {page === number ? (
                <PagePosition>{label}</PagePosition>
              ) : (
                <PageButton
                  direction={page > number ? 'next' : page === number - 1 ? 'previous' : undefined}
                  aria-label={direction === label ? label : `${label} · ${direction}`}
                  title={label}
                  disabled={disabled}
                  aria-disabled={busy || disabled}
                  onClick={(event) => onMove(page, event.currentTarget)}
                >
                  {value}
                </PageButton>
              )}
            </PaginationItem>
          );
        })}
      </PaginationContent>
    </PageNavigation>
  );
}
