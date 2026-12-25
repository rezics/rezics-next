import { useLocation } from '@tanstack/react-router';
import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode, type RefObject } from 'react';
import { correctionFieldFragment, correctionFieldId } from './correction-field-address';

const FieldVisit = createContext<{ id: string; pending: boolean } | undefined>(undefined);

/** Wait for the public field to mount. Initial focus is optional and never opens an editor. */
export function CorrectionFieldVisit({ children }: { children: ReactNode }) {
  const address = useLocation({ select: (location) => location.publicHref });
  const visit = useMemo(() => {
    const start = address.indexOf('#');
    if (start < 1 || address.slice(0, start).includes('?')) return;
    const id = correctionFieldFragment(address.slice(start));
    return id ? { id, pending: true } : undefined;
  }, [address]);
  useLayoutEffect(() => {
    if (!visit) return;
    const cancel = () => {
      visit.pending = false;
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('wheel', cancel, true);
    return () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('wheel', cancel, true);
    };
  }, [visit]);
  return <FieldVisit.Provider value={visit}>{children}</FieldVisit.Provider>;
}

export function useCorrectionFieldReturn(row: RefObject<HTMLElement | null>, property: string, visible: boolean) {
  const visit = useContext(FieldVisit);
  const target = visible && visit?.id === correctionFieldId(property) ? visit : undefined;
  useLayoutEffect(() => {
    const section = row.current;
    if (!target?.pending || !section) return;
    const frame = requestAnimationFrame(() => {
      if (!target.pending || !section.isConnected || section.closest('[hidden], [inert]')) return;
      target.pending = false;
      const document = section.ownerDocument;
      const active = document.activeElement;
      if (active && active !== document.body && active.tagName !== 'MAIN' && active !== section) return;
      section.focus({ preventScroll: true });
      section.scrollIntoView?.({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [row, target]);
  return !!target;
}
