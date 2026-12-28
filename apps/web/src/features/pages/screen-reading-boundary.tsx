import type { ReactNode } from 'react';
import { ScreenReadingBinding } from './screen-reading-binding';
import { CandidateValue } from './scalar-value';

/** Fully bound Screen reading adapter for correction routes and isolated readers. */
export function ScreenReadingBoundary({ children }: { children: ReactNode }) {
  return <ScreenReadingBinding PageValue={CandidateValue}>{children}</ScreenReadingBinding>;
}
