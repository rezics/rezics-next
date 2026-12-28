import type { ReactNode } from 'react';
import { m } from '../../../../paraglide/messages.js';

export function InsightsWorkspace({
  navigation,
  intro,
  actions,
  status,
  portrait,
  allTime,
  reportedYear,
  currentProgress,
  profiles,
  assessments,
}: {
  navigation: ReactNode;
  intro: ReactNode;
  actions: ReactNode;
  status: ReactNode;
  portrait?: ReactNode;
  allTime: ReactNode;
  reportedYear: ReactNode;
  currentProgress: ReactNode;
  profiles: ReactNode;
  assessments: ReactNode;
}) {
  return (
    <article className="@container/insights mx-auto min-w-0 max-w-6xl space-y-4 text-foreground [overflow-wrap:anywhere]">
      {navigation}
      <header className="space-y-3 border-b pb-5">
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
          {intro}
          <section aria-label={m.library_insights_year()}>{actions}</section>
        </div>
        {status}
      </header>
      {portrait}
      {reportedYear ? (
        <>
          <div className="grid min-w-0 items-start gap-7 @min-[58rem]/insights:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            {reportedYear}
            <div className="min-w-0 border-t pt-5 @min-[58rem]/insights:border-t-0 @min-[58rem]/insights:pt-0 @min-[58rem]/insights:border-s @min-[58rem]/insights:ps-6">
              {profiles}
            </div>
          </div>
          <div className="min-w-0 divide-y border-t">
            {allTime}
            {currentProgress}
            {assessments}
          </div>
        </>
      ) : null}
    </article>
  );
}
