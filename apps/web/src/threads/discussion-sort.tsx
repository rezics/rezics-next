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
    active: m.board_sort_active(),
    oldest: m.board_sort_oldest(),
  };
  return (
    <SortSelector label={m.board_sort_label()} current={labels[order]}>
      {orders.map((option) => children(option, labels[option]))}
    </SortSelector>
  );
}
