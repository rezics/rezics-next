import { createContext, type ReactNode } from 'react';
import type { RelationHistorySelection } from './subject-history';

export const RelationHistorySlot = createContext<((selection: RelationHistorySelection) => ReactNode) | undefined>(
  undefined,
);
