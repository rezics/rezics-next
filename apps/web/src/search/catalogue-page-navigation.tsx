import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRightIcon } from 'lucide-react';
import { PageButton, PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { Input } from '@rezics/ui/shadcn/input';
import { PaginationEllipsis } from '@rezics/ui/shadcn/pagination';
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
    ...(start === 3 ? [2] : []),
    ...Array.from({ length: middle }, (_, i) => start + i),
    ...(start + middle === pages - 1 ? [pages - 1] : []),
    pages,
  ];
}

function PageJump({ page, pages, disabled, hrefForPage, onPageChange }: Props) {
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
    if (target === page) return;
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
        <PageButton aria-label={label} disabled={disabled} onClick={jump}>
          <ArrowRightIcon className="size-4 rtl:rotate-180" aria-hidden />
        </PageButton>
      </div>
      {invalid && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {m.catalogue_page_range({ pages: String(pages) })}
        </p>
      )}
    </div>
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
    nav.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true });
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

  function item(target: number, direction?: 'previous' | 'next', wideOnly = false) {
    const label = direction ? labels[direction] : labels.page(target);
    if (target === page)
      return (
        <PagePosition key={target} tabIndex={-1} aria-label={label} className="min-w-7 px-1 font-medium @sm/pages:px-2">
          <span aria-hidden className="@xs/pages:hidden">
            {page}
          </span>
          <span className="@max-xs/pages:sr-only">{label}</span>
        </PagePosition>
      );
    const shared = {
      direction,
      'aria-label': label,
      title: label,
      compact: true,
      className: cn('px-1', wideOnly && '@max-lg/pages:hidden'),
    };
    const children = direction ? label : target;
    if (!hrefForPage)
      return (
        <PageButton key={direction ?? target} {...shared} disabled={disabled} onClick={() => onPageChange(target)}>
          {children}
        </PageButton>
      );
    return (
      <PageLink
        key={direction ?? target}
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
          if (!disabled) onPageChange(target);
        }}
      >
        {children}
      </PageLink>
    );
  }
  // Both breakpoints share the same controls so a keyboard return always targets the visible position.
  const narrow = pageNumbers(page, pages, 5);
  const wide = pageNumbers(page, pages, 7);
  return (
    <PageNavigation
      ref={navigation}
      aria-label={labels.navigation}
      aria-busy={disabled || undefined}
      className={cn('@container/pages gap-x-5', className)}
    >
      <div className="flex max-w-full flex-wrap items-center justify-center @sm/pages:gap-1">
        {page > 1 && item(page - 1, 'previous')}
        {wide.map((number, index) => {
          const compactIndex = narrow.indexOf(number);
          const gap = index > 0 && wide[index - 1]! < number - 1;
          const compactGap = compactIndex > 0 && narrow[compactIndex - 1]! < number - 1;
          return (
            <Fragment key={number}>
              {(gap || compactGap) && (
                <PaginationEllipsis
                  className={cn(
                    'w-4 text-muted-foreground',
                    !gap && '@lg/pages:hidden',
                    !compactGap && '@max-lg/pages:hidden',
                  )}
                />
              )}
              {item(number, undefined, compactIndex < 0)}
            </Fragment>
          );
        })}
        {page < pages && item(page + 1, 'next')}
      </div>
      {pages > 5 && <PageJump key={`${page}/${pages}`} {...props} />}
    </PageNavigation>
  );
}
