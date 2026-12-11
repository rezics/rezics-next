import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';

/** Shared responsive frames for the creator Offer journey. */
export function CreatorOfferWorkspace({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-6xl min-w-0 space-y-5 wrap-anywhere">{children}</div>;
}

export function CreatorOfferWorkspacePanel({
  children,
  className = '',
  role,
  ariaLabelledby,
}: {
  children: ReactNode;
  className?: string;
  role?: 'alert' | 'status';
  ariaLabelledby?: string;
}) {
  return (
    <div role={role} aria-labelledby={ariaLabelledby} className={`min-w-0 [overflow-wrap:anywhere] ${className}`}>
      {children}
    </div>
  );
}

export function CreatorOfferWorkspaceDisclosure({
  title,
  children,
  className = '',
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={`min-w-0 ${className}`}>
      <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center sm:min-h-9 break-words text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {title}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-4 py-4 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}
