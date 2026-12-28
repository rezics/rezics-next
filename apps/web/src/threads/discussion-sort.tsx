import { cn } from '@rezics/ui/utils';
import { ListToolbar } from '@rezics/ui/toolbar';
import { SortSelector } from '@rezics/ui/sort-selector';
import { createContext, type ReactNode } from 'react';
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

/** SelectionSearch also appears on its own row in a discussion editor or a Subject feed. */
export const InDiscussionToolbar = createContext(false);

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
      className={cn('gap-x-3 empty:hidden', className)}
      filters={filters}
      sort={sort}
      actions={<InDiscussionToolbar.Provider value>{children}</InDiscussionToolbar.Provider>}
    />
  );
}
