import { useId, type ReactNode } from 'react';

export function ImportComparison({ children }: { children: ReactNode }) {
  return <div className="grid min-w-0 gap-4 md:grid-cols-2">{children}</div>;
}

export function ImportComparisonSide({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="min-w-0 space-y-2 border-t pt-3 [overflow-wrap:anywhere]" aria-labelledby={id}>
      <h3 id={id} className="font-semibold">
        {heading}
      </h3>
      {children}
    </section>
  );
}
