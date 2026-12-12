import type { ReactNode, Ref } from 'react';
import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import type { CollectionPageOrder } from './collection-page-order';
import { LayoutSelect } from '@rezics/ui/layout-select';
import { useRouter } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import type { CollectionLayout } from './collection-presentation';

export function CollectionReadingToolbar({
  value,
  href,
  onValueChange,
  order,
  toolbarRef,
  children,
}: {
  toolbarRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
  order?: { value: CollectionPageOrder; change: (next: CollectionPageOrder) => void } | undefined;
  value: CollectionLayout;
  href: (layout: CollectionLayout) => string;
  onValueChange?: ((layout: CollectionLayout) => void) | undefined;
}) {
  const router = useRouter({ warn: false });
  const options = [
    { value: 'list', label: m.library_layout_list() },
    { value: 'grid', label: m.library_layout_grid() },
  ] as const;
  const orders = [
    { value: 'original', label: m.rw_collections_original() },
    { value: 'title', label: m.rw_collections_title() },
    { value: 'title-desc', label: m.rw_collections_title_desc() },
  ] as const;
  return (
    <div
      ref={toolbarRef}
      data-slot="collection-toolbar"
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-3 border-y border-border py-3"
    >
      {children}
      {order ? (
        <div className="ms-auto flex min-w-0 max-w-full items-center gap-2">
          <span
            className={cn(
              'min-w-0 text-sm text-muted-foreground wrap-anywhere',
              order.value === 'original' && 'hidden md:block',
            )}
          >
            {m.rw_collections_page_order()}
          </span>
          <Select
            value={order.value}
            items={orders}
            onValueChange={(value) => {
              const next = orders.find((item) => item.value === value);
              if (next) order.change(next.value);
            }}
          >
            <SelectTrigger
              aria-label={m.rw_collections_page_order()}
              className="min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-9"
            >
              <SelectValue className="min-w-0 wrap-anywhere" />
            </SelectTrigger>
            <SelectContent align="end" alignItemWithTrigger={false}>
              <SelectGroup>
                {orders.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className={cn('min-w-0 max-w-full', !order && 'ms-auto')}>
        <LayoutSelect
          label={m.library_layout()}
          value={value}
          options={options}
          onValueChange={(layout) => {
            if (onValueChange) return onValueChange(layout);
            const target = href(layout);
            if (router) void router.navigate({ href: target });
            else window.location.assign(target);
          }}
        />
        <noscript>
          <nav aria-label={m.library_layout()} data-slot="collection-layout" className="flex min-w-0 flex-wrap gap-3">
            {options.map((option) => (
              <a
                key={option.value}
                href={href(option.value)}
                aria-current={value === option.value ? 'page' : undefined}
                className={cn(
                  buttonVariants({ variant: 'link' }),
                  'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]',
                )}
              >
                {option.label}
              </a>
            ))}
          </nav>
        </noscript>
      </div>
    </div>
  );
}
