import type { ReactNode } from 'react';

/** Arrange rule editing, its command, and the read-only meaning review as one workspace. */
export function CollectionRuleWorkspace({
  context,
  editing,
  meaningReview,
  commandActions,
  references,
}: {
  context: ReactNode;
  editing: ReactNode;
  meaningReview: ReactNode;
  commandActions: ReactNode;
  references: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-4">
      {context}
      <div className="flex min-w-0 flex-col gap-4 lg:grid lg:items-start lg:grid-cols-[minmax(0,1.1fr)_minmax(18rem,0.9fr)]">
        <div className="min-w-0 space-y-4 [&_:is(input,button,textarea)]:scroll-mb-[calc(10rem+var(--bottom-nav-height,0px))] lg:col-start-1 lg:row-start-1">
          {editing}
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">{meaningReview}</div>
        <div
          data-collection-rule-commands
          className="sticky bottom-[var(--bottom-nav-height,0px)] z-10 min-w-0 has-[[role=alert]]:static has-[[role=status]]:static lg:static lg:col-start-1 lg:row-start-2"
        >
          {commandActions}
        </div>
      </div>
      {references}
    </div>
  );
}
