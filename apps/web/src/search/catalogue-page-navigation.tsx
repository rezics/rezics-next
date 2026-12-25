import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Popover, PopoverTrigger, PopoverContent } from '@rezics/ui/shadcn/popover';
import { Input } from '@rezics/ui/shadcn/input';
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem } from '@rezics/ui/shadcn/pagination';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';

type Destination =
  | { hrefForPage: (page: number) => string; onPageChange?: never; disabled?: never }
  | { hrefForPage?: (page: number) => string; onPageChange: (page: number) => void; disabled?: boolean };

type Props = Destination & {
  page: number;
  pages: number;
  labels: { navigation: string; previous: string; next: string; page: (page: number) => string };
  className?: string;
};

// Keep the ends and an unbroken neighbourhood. Never replace a single page with a gap.
function pageNumbers(page: number, pages: number, slots: number) {
  if (pages <= slots) return Array.from({ length: pages }, (_, i) => i + 1);
  const middle = slots - 4;
  const start = Math.max(3, Math.min(page - Math.floor(middle / 2), pages - middle - 1));
  return [
    1,
    start === 3 ? 2 : null,
    ...Array.from({ length: middle }, (_, i) => start + i),
    start + middle === pages - 1 ? pages - 1 : null,
    pages,
  ];
}

function PageJump({ pages, disabled, hrefForPage, onPageChange, close }: Props & { close?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const label = m.catalogue_page_jump();
  function jump() {
    const value = input.current?.value.trim() ?? '';
    const target = Number(value);
    if (disabled) return;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(target) || target < 1 || target > pages) {
      setInvalid(true);
      input.current?.focus();
      input.current?.select();
      return;
    }
    setInvalid(false);
    close?.();
    if (onPageChange) onPageChange(target);
    else window.location.assign(hrefForPage(target));
  }
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 text-sm">
        <label className="flex min-w-0 items-center gap-2">
          {label}
          <Input
            ref={input}
            inputMode="numeric"
            enterKeyHint="go"
            autoComplete="off"
            className="ui-touch-target w-20 px-2 text-center tabular-nums"
            placeholder={`1–${pages}`}
            disabled={disabled}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            onChange={() => setInvalid(false)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                jump();
              }
            }}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="ui-touch-target"
          aria-label={label}
          disabled={disabled}
          onClick={jump}
        >
          <ArrowRightIcon aria-hidden />
        </Button>
      </div>
      {invalid && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {m.catalogue_page_range({ pages: String(pages) })}
        </p>
      )}
    </div>
  );
}

const pageSize = 'h-11 w-auto min-w-9 px-1 @xs:min-w-11 md:h-9 md:min-w-9 md:px-2 tabular-nums';

function PageGap(props: Props) {
  const [open, setOpen] = useState(false);
  const label = m.catalogue_page_jump();
  return (
    <Popover open={open && !props.disabled} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(buttonVariants({ variant: 'secondary', size: 'icon' }), pageSize)}
        aria-label={label}
        title={label}
        disabled={props.disabled}
      >
        <PaginationEllipsis className="size-5" />
      </PopoverTrigger>
      <PopoverContent side="top" aria-label={label} initialFocus className="w-fit max-w-[calc(100vw-2rem)]">
        <PageJump {...props} close={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** Indexed pages only. Routed lists can retain addresses while handling ordinary jumps in place. */
export function CataloguePageNavigation(owner: Props) {
  const navigation = useRef<HTMLElement>(null);
  const requested = useRef<number | null>(null);
  // An in-memory page can settle after its trigger was disabled or removed.
  // Respect focus if the reader or owner has already moved it elsewhere.
  useLayoutEffect(() => {
    if (owner.disabled || requested.current === null) return;
    const target = requested.current;
    requested.current = null;
    const nav = navigation.current;
    if (!nav || owner.page !== target || nav.ownerDocument.activeElement !== nav.ownerDocument.body) return;
    Array.from(nav.querySelectorAll<HTMLElement>('[aria-current="page"]'))
      .find((control) => control.getClientRects().length > 0)
      ?.focus({ preventScroll: true });
  }, [owner.page, owner.disabled]);
  const props: Props = owner.onPageChange
    ? {
        ...owner,
        onPageChange: (target) => {
          requested.current = target;
          owner.onPageChange?.(target);
        },
      }
    : owner;
  const { page, pages, labels, className, hrefForPage, onPageChange, disabled } = props;
  if (pages < 2) return null;

  function item(target: number, direction?: 'previous' | 'next') {
    const current = target === page;
    const label = direction ? labels[direction] : labels.page(target);
    const Icon = direction === 'previous' ? ChevronLeftIcon : ChevronRightIcon;
    const content = direction ? <Icon aria-hidden /> : target;
    const shared = {
      'aria-current': current ? ('page' as const) : undefined,
      'aria-label': label,
      title: label,
      className: cn(
        buttonVariants({ variant: current ? 'default' : direction ? 'outline' : 'ghost', size: 'icon' }),
        pageSize,
        current && 'text-primary-foreground!',
      ),
    };
    return (
      <PaginationItem key={direction ?? target}>
        {hrefForPage ? (
          <a
            {...shared}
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
              if (!disabled && !current) onPageChange(target);
            }}
          >
            {content}
          </a>
        ) : (
          <button {...shared} type="button" disabled={disabled} onClick={() => onPageChange(target)}>
            {content}
          </button>
        )}
      </PaginationItem>
    );
  }
  function strip(slots: number, visibility?: string) {
    return (
      <PaginationContent role="list" className={cn('flex-wrap justify-center gap-0 @sm:gap-1', visibility)}>
        {page > 1 && item(page - 1, 'previous')}
        {pageNumbers(page, pages, slots).map((number, index) =>
          number === null ? (
            <PaginationItem key={`gap-${index}`}>
              {slots === 5 ? (
                <PageGap key={`${page}/${pages}/${disabled}`} {...props} />
              ) : (
                <PaginationEllipsis className="w-4" />
              )}
            </PaginationItem>
          ) : (
            item(number)
          ),
        )}
        {page < pages && item(page + 1, 'next')}
      </PaginationContent>
    );
  }
  return (
    <Pagination
      ref={navigation}
      aria-label={labels.navigation}
      className={cn('@container flex-wrap items-center gap-x-5 gap-y-1', className)}
    >
      {strip(5, pages > 5 ? '@2xl:hidden' : undefined)}
      {pages > 5 && strip(7, 'hidden @2xl:flex')}
      {pages > 5 && (
        <div className="hidden @2xl:block">
          <PageJump key={`${page}/${pages}`} {...props} />
        </div>
      )}
    </Pagination>
  );
}
