import type { ReactNode } from 'react';

/** Responsive regions for source context, the selected occurrence, its plan, and its outcome. */
export function ProgressWorkspace({
  sourceContext,
  occurrenceBrowser,
  plan,
  operation,
  restoredSession,
  archiveActions,
}: {
  sourceContext: ReactNode;
  occurrenceBrowser: ReactNode;
  plan: ReactNode;
  operation: ReactNode;
  restoredSession: ReactNode;
  archiveActions: ReactNode;
}) {
  return (
    <div
      className={
        plan || operation
          ? 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]'
          : 'grid min-w-0 max-w-3xl gap-4'
      }
    >
      <div className="min-w-0 space-y-4">
        {sourceContext}
        {occurrenceBrowser}
      </div>
      {plan || operation || restoredSession ? (
        <div className="min-w-0 space-y-4 border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          {plan}
          {operation}
          {restoredSession}
        </div>
      ) : null}
      {archiveActions ? <div className="min-w-0 lg:col-span-full">{archiveActions}</div> : null}
    </div>
  );
}
