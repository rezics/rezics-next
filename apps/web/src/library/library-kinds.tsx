import type { ReactNode } from 'react';

export const libraryKindLink =
  'ui-control inline-flex max-w-full items-center rounded-none border-b-2 border-transparent px-0 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground';

export function LibraryKinds({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="mb-3 flex flex-wrap gap-x-4 border-b border-border">
      {children}
    </nav>
  );
}
