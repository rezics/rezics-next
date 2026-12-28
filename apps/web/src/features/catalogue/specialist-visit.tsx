import { CorrectionFieldVisit } from './correction-field-return';
import type { ReactNode } from 'react';
import { useLocation } from '@tanstack/react-router';
import { VisitAddress } from './specialist-visit-address';

/** Only the route knows the canonical public address, including its validated return intent. */
export function SpecialistVisit({ children }: { children: ReactNode }) {
  const address = useLocation({ select: (location) => location.publicHref });
  return (
    <VisitAddress.Provider value={address}>
      <CorrectionFieldVisit>{children}</CorrectionFieldVisit>
    </VisitAddress.Provider>
  );
}
