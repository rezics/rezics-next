import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Slot = { element: HTMLDivElement | null; setElement: (node: HTMLDivElement | null) => void };
const ReadingToolsContext = createContext<Slot | null>(null);

/** Only the open menu's mount point crosses the shell boundary. The visit owns the tools and their data. */
export function ReadingToolsProvider({ children }: { children: ReactNode }) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  return <ReadingToolsContext value={{ element, setElement }}>{children}</ReadingToolsContext>;
}

export function ReadingToolsSlot() {
  const slot = useContext(ReadingToolsContext);
  return slot ? <div ref={slot.setElement} className="empty:hidden" /> : null;
}

export function ReadingTools({ children }: { children: ReactNode }) {
  const slot = useContext(ReadingToolsContext);
  return slot?.element ? createPortal(children, slot.element) : null;
}
