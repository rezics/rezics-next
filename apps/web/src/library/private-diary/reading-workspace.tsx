import type { ReactNode } from 'react';

/** Places period context beside the timeline on wide screens and before it on phones. */
export function ReadingWorkspace({
  periodContext,
  timeline,
  recovery,
  windowNavigation,
}: {
  periodContext: ReactNode;
  timeline: ReactNode;
  recovery: ReactNode;
  windowNavigation: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-x-8 gap-y-5 @min-[50rem]/diary:grid-cols-[minmax(0,0.95fr)_minmax(0,1.75fr)] @min-[50rem]/diary:items-start">
      <div
        data-reading-workspace-slot="period-context"
        className="min-w-0 space-y-1 @min-[50rem]/diary:border-e @min-[50rem]/diary:pe-6"
      >
        {periodContext}
      </div>
      <div className="min-w-0 space-y-5">
        <div data-reading-workspace-slot="timeline" className="min-w-0 empty:hidden">
          {timeline}
        </div>
        <div data-reading-workspace-slot="recovery" className="min-w-0 empty:hidden">
          {recovery}
        </div>
        <div data-reading-workspace-slot="window-navigation" className="min-w-0 empty:hidden">
          {windowNavigation}
        </div>
      </div>
    </div>
  );
}
