import { ArrowRight, ChevronLeft, ChevronRight, Ellipsis, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Input } from '../shadcn/input';
import { Popover, PopoverContent, PopoverTrigger } from '../shadcn/popover';
import { closeLabel } from './close-label';
import { useLocale } from './locale';
import { pageNavigationLabels } from './page-navigation-messages';
import { Pagination } from '../shadcn/pagination';
import { cn } from '../utils';

export { pageNavigationLabels };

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

type Destination =
  | { hrefForPage: (page: number) => string; onPageChange?: never; disabled?: never }
  | { hrefForPage?: (page: number) => string; onPageChange: (page: number) => void; disabled?: boolean };

export type IndexedPageNavigationProps = Destination & {
  /** First reachable page of a retained window. */
  from?: number;
  page: number;
  /** Last independently reachable page, even when the result count is higher. */
  pages: number;
  labels: { navigation: string; previous?: string; next?: string; page?: (page: number) => string };
  locale?: string;
  className?: string;
  continuation?: ReactNode;
  pageKeys?: boolean;
};

// Keep both ends, the current page and its neighbours. Never hide just one page behind a gap.
export function numberedDestinations(page: number, pages: number, from = 1) {
  if (pages - from < 5) return Array.from({ length: pages - from + 1 }, (_, i) => i + from);
  const start = Math.max(from, Math.min(page - 1, pages - 2));
  const end = start + 2;
  return [
    ...(start > from + 2 ? [from, null] : Array.from({ length: start - from }, (_, i) => i + from)),
    start,
    start + 1,
    end,
    ...(end < pages - 2 ? [null, pages] : Array.from({ length: pages - end }, (_, i) => end + i + 1)),
  ];
}

export const numberedPageClass = 'rounded-full px-1';

export function NumberedPagePosition({ page, label }: { page: number; label: string }) {
  return (
    <PagePosition
      role="status"
      tabIndex={-1}
      aria-label={label}
      className="min-w-9 rounded-full bg-foreground px-1 font-semibold text-background max-[21rem]:min-h-8 max-[21rem]:min-w-8 max-[21rem]:px-0.5"
    >
      {page}
    </PagePosition>
  );
}

type Gap = (first: number, last: number) => ReactNode;

/** One editor for both gaps. Only offer a contiguous interval of reachable positions. */
export function PageJump({
  from,
  to,
  page,
  locale: language,
  disabled,
  onJump,
  children,
}: {
  from: number;
  to: number;
  page: number;
  locale?: string | undefined;
  disabled?: boolean | undefined;
  onJump: (target: number, trigger: HTMLButtonElement) => void;
  children: (gap: Gap) => ReactNode;
}) {
  const fallback = useLocale().locale;
  const locale = language ?? fallback;
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const moving = useRef(false);
  const errorId = useId();
  const copy = pageNavigationLabels(locale);

  function jump() {
    if (disabled || !trigger.current) return;
    const raw = input.current?.value.trim() ?? '';
    const target = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(target) || target < from || target > to) {
      setInvalid(true);
      input.current?.focus();
      input.current?.select();
      return;
    }
    moving.current = target !== page;
    setOpen(false);
    if (moving.current) onJump(target, trigger.current);
  }

  const gap: Gap = (first, last) => {
    const range = `${first}–${last}`;
    return (
      <PopoverTrigger
        key={range}
        type="button"
        className={cn(pageActionClass, numberedPageClass, 'aria-expanded:bg-muted')}
        aria-label={copy.jump}
        aria-description={range}
        title={copy.jump}
        disabled={disabled}
      >
        <Ellipsis aria-hidden className="size-5" />
      </PopoverTrigger>
    );
  };
  return (
    <Popover
      open={open && !disabled}
      onOpenChange={(next, event) => {
        if (next && event.trigger instanceof HTMLButtonElement) trigger.current = event.trigger;
        moving.current = false;
        setInvalid(false);
        setOpen(next);
      }}
    >
      {children(gap)}
      <PopoverContent
        side="top"
        aria-label={copy.jump}
        initialFocus={input}
        finalFocus={() => !moving.current}
        className="w-fit max-w-[calc(100vw-2rem)] gap-1 p-2"
      >
        <div className="flex items-center gap-1">
          <label className="flex min-w-0 items-center gap-2 ps-1">
            {copy.jump}
            <Input
              ref={input}
              inputMode="numeric"
              enterKeyHint="go"
              autoComplete="off"
              className="ui-touch-target w-20 shrink-0 px-2 text-center tabular-nums"
              placeholder={`${from}–${to}`}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={() => setInvalid(false)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  jump();
                }
              }}
            />
          </label>
          <PageButton
            className="bg-foreground text-background hover:bg-foreground/90"
            aria-label={copy.jump}
            onClick={jump}
          >
            <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
          </PageButton>
          <PageButton aria-label={closeLabel(locale)} onClick={() => setOpen(false)}>
            <X className="size-4" aria-hidden />
          </PageButton>
        </div>
        {invalid && (
          <p id={errorId} role="alert" className="px-1 text-sm text-destructive">
            {copy.range(from, to)}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Use only with an exact, independently addressable range. Private selections never need an address. */
export function IndexedPageNavigation(owner: IndexedPageNavigationProps) {
  const { from = 1, page, pages, labels, className, disabled, continuation, hrefForPage, onPageChange } = owner;
  const locale = useLocale().locale;
  const navigation = useRef<HTMLElement>(null);
  const requested = useRef<number | null>(null);
  // An in-memory page can settle after its trigger was disabled or removed. Respect focus moved by the owner.
  useLayoutEffect(() => {
    if (disabled || requested.current === null) return;
    const target = requested.current;
    requested.current = null;
    const nav = navigation.current;
    if (!nav || page !== target || nav.ownerDocument.activeElement !== nav.ownerDocument.body) return;
    nav.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true });
  }, [page, disabled]);
  if (pages <= from && !continuation) return null;
  function choose(target: number) {
    if (!owner.onPageChange) window.location.assign(owner.hrefForPage(target));
    else {
      requested.current = target;
      owner.onPageChange(target);
    }
  }
  const name = labels.page ?? pageNavigationLabels(owner.locale ?? locale).page;
  const numbers = numberedDestinations(page, pages, from);
  const items = (gap: Gap) =>
    numbers.map((target, index) => {
      if (target === null) return gap(numbers[index - 1]! + 1, numbers[index + 1]! - 1);
      const label = name(target);
      if (target === page) return <NumberedPagePosition key={target} page={page} label={label} />;
      const direction = target === page - 1 ? 'prev' : target === page + 1 ? 'next' : undefined;
      const hint = direction === 'prev' ? labels.previous : direction === 'next' ? labels.next : undefined;
      const action = { 'aria-label': label, title: hint ?? label, className: numberedPageClass };
      if (!hrefForPage)
        return (
          <PageButton key={target} {...action} disabled={disabled} onClick={() => choose(target)}>
            {target}
          </PageButton>
        );
      return (
        <PageLink
          key={target}
          {...action}
          rel={direction}
          href={hrefForPage(target)}
          aria-disabled={disabled || undefined}
          onClick={(event) => {
            if (
              !onPageChange ||
              event.defaultPrevented ||
              event.button ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            if (!disabled) choose(target);
          }}
        >
          {target}
        </PageLink>
      );
    });
  return (
    <PageNavigation
      ref={navigation}
      aria-label={labels.navigation}
      onKeyDown={(event) => {
        if (
          !owner.pageKeys ||
          disabled ||
          event.defaultPrevented ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        const target = event.key === 'PageDown' ? page + 1 : event.key === 'PageUp' ? page - 1 : undefined;
        if (!target || target < from || target > pages) return;
        event.preventDefault();
        choose(target);
      }}
      aria-busy={disabled || undefined}
      className={cn('gap-0', className)}
    >
      {numbers.includes(null) ? (
        <PageJump
          key={`${from}/${page}/${pages}/${!!disabled}`}
          from={from}
          to={pages}
          page={page}
          locale={owner.locale ?? locale}
          disabled={disabled}
          onJump={choose}
        >
          {items}
        </PageJump>
      ) : (
        items(() => null)
      )}
      {continuation}
    </PageNavigation>
  );
}

/** Private lists with an exact row count and a zero-based offset. Keep range summaries next to the numbers. */
export function OffsetPageNavigation({
  label,
  offset,
  size,
  total,
  onOffsetChange,
  disabled = false,
  showRange = true,
  pageKeys = false,
  locale,
}: {
  label: string;
  offset: number;
  size: number;
  total: number;
  onOffsetChange: (offset: number) => void;
  disabled?: boolean;
  showRange?: boolean;
  pageKeys?: boolean;
  locale?: string;
}) {
  if (total <= size) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-3 py-1">
      {showRange && (
        <span className="text-sm text-muted-foreground tabular-nums">
          {offset + 1}–{Math.min(offset + size, total)} / {total}
        </span>
      )}
      <IndexedPageNavigation
        className="mx-0 w-auto py-0"
        labels={{ navigation: label }}
        {...(locale ? { locale } : {})}
        pageKeys={pageKeys}
        page={1 + Math.floor(offset / size)}
        pages={Math.ceil(total / size)}
        onPageChange={(target) => onOffsetChange((target - 1) * size)}
        disabled={disabled}
      />
    </div>
  );
}
