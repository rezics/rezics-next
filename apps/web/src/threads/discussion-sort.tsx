import { cn } from '@rezics/ui/utils';
import { ListToolbar } from '@rezics/ui/toolbar';
import { SortSelector } from '@rezics/ui/sort-selector';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';

const orders = ['new', 'hot', 'active', 'oldest'] as const;
export type DiscussionOrder = (typeof orders)[number];

export function DiscussionSort({
  order,
  children,
}: {
  order: DiscussionOrder;
  children: (option: DiscussionOrder, label: string) => ReactNode;
}) {
  const labels = {
    new: m.board_sort_new(),
    hot: m.board_sort_hot(),
    active: m.discussion_sort_active(),
    oldest: m.board_sort_oldest(),
  };
  return (
    <SortSelector label={m.board_sort_label()} current={labels[order]}>
      {orders.map((option) => children(option, labels[option]))}
    </SortSelector>
  );
}

/** Both boards keep the route links and the disclosure forms in the same reading order. */
export function DiscussionToolbar({
  filters,
  sort,
  children,
  className,
}: {
  filters: ReactNode;
  sort: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ListToolbar
      label={m.board_directory_discussion()}
      className={cn(
        'gap-x-3 empty:hidden [&:has(>details[open])>nav]:hidden [&>details[open]]:order-last [&>details[open]]:basis-full',
        className,
      )}
      filters={filters}
      sort={sort}
      actions={children}
    />
  );
}
