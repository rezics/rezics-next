import { createContext, useContext } from 'react';

/** Optional story input. It is scoped to a particular fixture subject and has no native producer. */
export type SoftwareDemoPresentation = {
  subject: string;
  developer: string;
  installation: { href: string; manual: string; filename: string };
};

export const SoftwareDemoContext = createContext<SoftwareDemoPresentation | null>(null);

export function useSoftwareDemo(subject: string) {
  const demo = useContext(SoftwareDemoContext);
  return demo?.subject === subject ? demo : null;
}
