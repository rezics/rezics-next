import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Pagination } from '../shadcn/pagination';
import { cn } from '../utils';

/** Keep native address links distinct from in-place commands. A position is text, never a self-link. */
export function PageNavigation({ className, ...props }: ComponentProps<'nav'>) {
  return (
    <Pagination
      className={cn('min-w-0 flex-wrap items-center justify-center gap-1 py-2 text-sm tabular-nums', className)}
      {...props}
    />
  );
}

type Direction = 'previous' | 'next';
type Action = { direction?: Direction | undefined; compact?: boolean | undefined };

function Label({ direction, compact, children }: Action & { children: ReactNode }) {
  if (!direction) return children;
  const icon = 'size-4 shrink-0 rtl:rotate-180';
  return (
    <>
      {direction === 'previous' && <ChevronLeft aria-hidden className={icon} />}
      <span className={compact ? 'sr-only' : 'min-w-0 wrap-anywhere'}>{children}</span>
      {direction === 'next' && <ChevronRight aria-hidden className={icon} />}
    </>
  );
}

export const pageActionClass =
  'ui-touch-target inline-flex min-h-9 min-w-9 max-w-full items-center justify-center gap-1 rounded-md px-2 py-1 text-center text-sm leading-5 font-medium whitespace-normal tabular-nums wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default disabled:text-muted-foreground/70 disabled:hover:bg-transparent aria-disabled:cursor-default aria-disabled:text-muted-foreground/70 aria-disabled:hover:bg-transparent';

export function PageLink({
  direction,
  compact,
  className,
  children,
  ...props
}: Action & ComponentProps<'a'> & { href: string }) {
  return (
    <a rel={direction === 'previous' ? 'prev' : direction} className={cn(pageActionClass, className)} {...props}>
      <Label direction={direction} compact={compact}>
        {children}
      </Label>
    </a>
  );
}

export function PageButton({ direction, compact, className, children, ...props }: Action & ComponentProps<'button'>) {
  return (
    <button type="button" className={cn(pageActionClass, className)} {...props}>
      <Label direction={direction} compact={compact}>
        {children}
      </Label>
    </button>
  );
}

export function PagePosition({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      aria-current="page"
      className={cn(
        'inline-flex min-h-9 min-w-0 max-w-full items-center justify-center px-2 text-center text-sm text-muted-foreground tabular-nums wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        className,
      )}
      {...props}
    />
  );
}
