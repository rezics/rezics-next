import { createContext, type MouseEvent } from 'react';

export type CollectionNavigation = {
  open: (event: MouseEvent<HTMLAnchorElement>, viewer: string) => void;
  restore: (region: HTMLElement, viewer: string) => void;
};

export const RecordReviewNavigation = createContext<CollectionNavigation | null>(null);
