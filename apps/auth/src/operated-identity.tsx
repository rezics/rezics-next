import type { ReactNode } from 'react';

export function OperatedIdentity({ label, id, children }: { label: string; id?: string; children?: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {children}
        {id && (
          <code className="block select-all" dir="ltr">
            {id}
          </code>
        )}
      </dd>
    </div>
  );
}
