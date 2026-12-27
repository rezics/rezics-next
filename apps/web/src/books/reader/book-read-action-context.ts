import { createContext, type MouseEventHandler } from 'react';
import type { SavedChapterLabel } from './subject-contents-model';

export type ReadAction =
  | { kind: 'resume'; href: string; saved: SavedChapterLabel }
  | { kind: 'read'; href: string; onClick?: MouseEventHandler<HTMLAnchorElement> }
  | { kind: 'contents'; href: string; onClick: MouseEventHandler<HTMLAnchorElement> };
export const BookReadActionContext = createContext<ReadAction | null>(null);
