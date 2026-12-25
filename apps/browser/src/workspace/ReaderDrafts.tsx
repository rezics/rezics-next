import { createContext, useEffect, useState, type ReactNode } from 'react';
import type { Workspace } from './store';

// Scope to one mounted page or panel. Never carry page text, answers, model
// choices or approvals across a Reader unmount, even in the same workspace.
export type Source = { id: number; url: string } | undefined;
export type Draft = { questions: string[]; selected: Source[] };
export const Drafts = createContext<Map<string, Draft> | null>(null);

export function ReaderDrafts({ spaces, children }: { spaces: Workspace[]; children: ReactNode }) {
  const [drafts] = useState(() => new Map<string, Draft>());
  useEffect(() => {
    for (const id of drafts.keys()) {
      if (!spaces.some((space) => space.id === id)) drafts.delete(id);
    }
  }, [drafts, spaces]);
  return <Drafts.Provider value={drafts}>{children}</Drafts.Provider>;
}
