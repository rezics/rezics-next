import { ArrowRightIcon } from 'lucide-react';
import type { MouseEventHandler } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { LibraryKinds, libraryKindLink } from '../workspace/library-kinds';
import { diaryReturnContext } from './private-diary/address';
import { insightsHref } from './statistics/reading-insights/address';
import { LibrarySections, useLibraryProgressNavigation } from '../workspace/sections';

type Report = 'insights' | 'goals';
type ActivityPage = 'progress' | 'history' | 'logs' | Report;

function reportHref(report: Report, year: number | undefined, locale: string) {
  if (year === undefined) return `/${locale}/library/${report}`;
  return report === 'insights' ? insightsHref(year, locale) : `/${locale}/library/goals?year=${year}`;
}

export function ActivityNavigation({
  active,
  year,
  currentHref,
  onClickCapture,
}: {
  active: ActivityPage;
  year?: number | undefined;
  currentHref?: string | undefined;
  onClickCapture?: MouseEventHandler<HTMLDivElement>;
}) {
  const locale = getLocale();
  const progressAvailable = useLibraryProgressNavigation();
  const root = `/${locale}/library`;
  const report = active === 'insights' || active === 'goals';
  const current = currentHref ?? (report ? reportHref(active, year, locale) : `${root}/${active}`);
  const history =
    active === 'history'
      ? current
      : `/${locale}` +
        diaryReturnContext({
          year: report ? year : undefined,
          returnTo: active === 'logs' ? `${root}/logs` : current,
        });
  const link = (selected: boolean, label: string, href: string) => (
    <a className={libraryKindLink} aria-current={selected ? 'page' : undefined} href={selected ? current : href}>
      {label}
    </a>
  );
  return (
    <div className="min-w-0" onClickCapture={onClickCapture}>
      <LibrarySections
        active="activity"
        locale={locale}
        progressAvailable={progressAvailable}
        currentHref={progressAvailable || report || active === 'logs' ? current : undefined}
      />
      <LibraryKinds label={m.library_workspace_activity()}>
        {progressAvailable ? link(active === 'progress', m.library_progress_heading(), `${root}/progress`) : null}
        {progressAvailable ? link(active === 'history', m.library_activity_history(), history) : null}
        {link(active === 'logs', m.library_activity_logs(), `${root}/logs`)}
        {link(report, m.library_activity_statistics(), reportHref('insights', year, locale))}
      </LibraryKinds>
    </div>
  );
}

/** The sibling report follows the committed year even if one of the two reads failed. */
export function StatisticsHeading({
  active,
  year,
  current,
}: {
  active: Report;
  year: number | undefined;
  current?: (() => boolean) | undefined;
}) {
  const insights = active === 'insights';
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-5">
      <PageHeading>{insights ? m.library_insights_title() : m.library_yearly_goal_title()}</PageHeading>
      <a
        className="ui-control inline-flex items-center gap-1.5 text-sm font-medium text-destination underline-offset-4 hover:underline"
        href={reportHref(insights ? 'goals' : 'insights', year, getLocale())}
        onClick={(event) => {
          if (current && !current()) event.preventDefault();
        }}
      >
        {insights ? m.library_yearly_goal_title() : m.library_insights_title()}
        <ArrowRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
      </a>
    </div>
  );
}
