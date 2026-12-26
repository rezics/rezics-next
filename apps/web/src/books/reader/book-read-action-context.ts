import { createContext, type MouseEventHandler } from 'react';

export type ReadAction =
  | { kind: 'read' | 'resume'; href: string; onClick?: never }
  | { kind: 'contents'; href: string; onClick: MouseEventHandler<HTMLAnchorElement> };
export const BookReadActionContext = createContext<ReadAction | null>(null);
