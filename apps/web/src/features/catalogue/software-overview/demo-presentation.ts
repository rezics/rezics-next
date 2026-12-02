import { createContext, useContext } from 'react';

/** Optional story input. It is scoped to a particular fixture subject and has no native producer. */
export type SoftwareDemoPresentation = {
  subject: string;
  developer: string;
  subtitle: string;
  installation: { href: string; manual: string; filename: string };
  metrics: readonly {
    icon: 'size' | 'price' | 'risk' | 'support' | 'age' | 'downloads';
    value: string;
    label: string;
    detail: string;
  }[];
  release: { title: string; notes: readonly string[] };
  links: readonly { label: string; href: string }[];
  tags: readonly { label: string; href: string }[];
  architectures: readonly string[];
};

export const SoftwareDemoContext = createContext<SoftwareDemoPresentation | null>(null);

export function useSoftwareDemo(subject: string) {
  const demo = useContext(SoftwareDemoContext);
  return demo?.subject === subject ? demo : null;
}
