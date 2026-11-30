import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const WorkLibraryHeaderContext = createContext(false);
export const WorkHeaderAliases = createContext<ReactNode>(null);
export const WorkLibraryOptionsContainer = createContext<HTMLElement | null>(null);

/** Keep the state selector in the header and place its related tools in the work's shared overflow. */
export function SubjectLibraryOptions({ children }: { children: ReactNode }) {
  const workHeader = useContext(WorkLibraryHeaderContext);
  const container = useContext(WorkLibraryOptionsContainer);
  if (!workHeader) return children;
  return container ? createPortal(children, container) : null;
}
