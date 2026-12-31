import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The frame owns the identity. A routed list supplies only its current count and admitted commands. */
type Slots = {
  label: string;
  actions: ReactNode;
  count: HTMLSpanElement | null;
  controls: HTMLDivElement | null;
  tools: HTMLDivElement | null;
  setCount(node: HTMLSpanElement | null): void;
  setControls(node: HTMLDivElement | null): void;
  setTools(node: HTMLDivElement | null): void;
};

export const SubjectListHeading = createContext<Slots | null>(null);

export function SubjectListFrame({
  label,
  actions,
  children,
}: Pick<Slots, 'label' | 'actions'> & { children: ReactNode }) {
  const [count, setCount] = useState<HTMLSpanElement | null>(null);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  return (
    <SubjectListHeading value={{ label, actions, count, controls, tools, setCount, setControls, setTools }}>
      {children}
    </SubjectListHeading>
  );
}

export function SubjectListSlot({ at, children }: { at: 'count' | 'controls' | 'tools'; children: ReactNode }) {
  const frame = useContext(SubjectListHeading);
  if (!frame) return children;
  const target = frame[at];
  return target ? createPortal(children, target) : null;
}
