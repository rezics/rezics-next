import { createContext, type MouseEventHandler } from 'react';

export type ReadAction = { href: string; resume: boolean; onClick?: MouseEventHandler<HTMLAnchorElement> };
export const BookReadActionContext = createContext<ReadAction | null>(null);
