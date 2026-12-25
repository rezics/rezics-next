import type { ReactNode } from 'react';

/** Responsive regions for source context, the selected occurrence, its plan, and its outcome. */
export function ProgressWorkspace({
  sourceContext,
  occurrenceBrowser,
  plan,
  operation,
  outcomeFirst,
  archiveActions,
}: {
  sourceContext: ReactNode;
  occurrenceBrowser: ReactNode;
  plan: ReactNode;
  operation: ReactNode;
  outcomeFirst: boolean;
  archiveActions: ReactNode;
}) {
  const source =
    sourceContext || occurrenceBrowser ? (
      <div key="source" className="min-w-0 space-y-4">
        {sourceContext}
        {occurrenceBrowser}
      </div>
    ) : null;
  const work =
    plan || operation ? (
      <div key="work" className="min-w-0 space-y-4">
        {outcomeFirst ? operation : null}
        {plan}
        {!outcomeFirst ? operation : null}
      </div>
    ) : null;
  return (
    <div
      className={
        work && source
          ? outcomeFirst
            ? 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]'
            : 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]'
          : 'grid min-w-0 max-w-3xl gap-4'
      }
    >
      {outcomeFirst ? [work, source] : [source, work]}
      {archiveActions ? <div className="min-w-0 lg:col-span-full">{archiveActions}</div> : null}
    </div>
  );
}
