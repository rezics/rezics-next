import { useState, type FormEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { insightsDiaryHref, insightsHref, insightsSearch } from './address';
import { useInsightsReading, type InsightsReader, type InsightsState } from './current';
import { InsightsWorkspace } from './insights-workspace';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { monthName } from '../reported-months';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import {
  AllTimePanel,
  AssessmentsPanel,
  InsightsPanel,
  ProfilesPanel,
  ProgressPanel,
  YearPanel,
  insightLink,
} from './panels';

const control = 'h-auto min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]';

export function ReadingInsightsView({
  year,
  state,
  onRefresh,
  canRefresh = true,
  refreshing = false,
  current = () => true,
  onYear,
}: {
  year: number | undefined;
  state: InsightsState;
  onRefresh: () => void;
  canRefresh?: boolean;
  refreshing?: boolean;
  current?: () => boolean;
  onYear: (year: number) => void;
}) {
  const locale = getLocale();
  useLoadingFeedback(refreshing);
  const [draft, setDraft] = useState(year === undefined ? '' : String(year));
  const [invalid, setInvalid] = useState(false);
  const value = state.kind === 'ready' && state.value.year === year && current() ? state.value : null;
  function selectYear(event: FormEvent) {
    event.preventDefault();
    const selected = insightsSearch({ year: draft }).year;
    setInvalid(typeof selected !== 'number');
    if (typeof selected === 'number') {
      if (selected === year) {
        if (canRefresh && !refreshing && state.kind !== 'loading') onRefresh();
      } else onYear(selected);
    }
  }
  const notice =
    state.kind === 'invalid'
      ? m.library_insights_invalid_year()
      : state.kind === 'signed-out' || state.kind === 'retired'
        ? m.library_insights_signed_out()
        : state.kind === 'denied'
          ? m.library_insights_denied()
          : state.kind === 'closed'
            ? m.platform_closed_heading()
            : state.kind === 'unavailable'
              ? m.library_insights_unavailable()
              : state.kind === 'loading'
                ? m.library_insights_loading()
                : m.library_insights_changed();
  const intro = (
    <div className="min-w-0">
      <a href={`/${locale}/library`} className={insightLink}>
        {m.nav_library()}
      </a>
      <PageHeading>{m.library_insights_title()}</PageHeading>
    </div>
  );
  const actions = (
    <div className="min-w-0 space-y-2">
      <form
        action={`/${locale}/library/insights`}
        method="get"
        onSubmit={selectYear}
        className="flex flex-wrap items-end gap-2"
      >
        <div className="space-y-1">
          <label htmlFor="insights-year" className="block text-sm font-medium">
            {m.library_insights_year()}
          </label>
          <Input
            id="insights-year"
            name="year"
            inputMode="numeric"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-invalid={invalid || state.kind === 'invalid'}
            aria-describedby={invalid || state.kind === 'invalid' ? 'insights-year-error' : undefined}
            className="min-h-11 w-24"
          />
        </div>
        <Button type="submit" className={control}>
          {m.library_insights_open_year()}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className={control}
          aria-disabled={refreshing}
          onClick={() => {
            if (!refreshing) onRefresh();
          }}
          disabled={!canRefresh || state.kind === 'loading' || year === undefined}
        >
          {m.library_insights_refresh()}
        </Button>
      </form>
      {invalid || state.kind === 'invalid' ? (
        <p id="insights-year-error" role="alert">
          {m.library_insights_invalid_year()}
        </p>
      ) : null}
    </div>
  );
  const status = value ? (
    <p role="status" className="text-sm text-muted-foreground">
      {refreshing ? m.library_insights_loading() : m.library_insights_independent()}
    </p>
  ) : (
    <div role="status" className="space-y-3">
      <p>{notice}</p>
      {state.kind === 'changed' && !canRefresh && year !== undefined ? (
        <a className={insightLink} href={insightsHref(year, locale)}>
          {m.library_insights_open_year()}
        </a>
      ) : null}
      {state.kind === 'signed-out' || state.kind === 'retired' ? (
        <a
          className={insightLink}
          href={`/auth/sign-in?return_to=${encodeURIComponent(year === undefined ? `/${locale}/library/insights` : insightsHref(year, locale))}`}
        >
          {m.account_sign_in()}
        </a>
      ) : null}
    </div>
  );
  return (
    <InsightsWorkspace
      intro={intro}
      actions={actions}
      status={status}
      allTime={
        value ? (
          <InsightsPanel id="insights-all-time" title={m.library_insights_all_time()} value={value.panels.allTime}>
            {(panel) => <AllTimePanel value={panel} />}
          </InsightsPanel>
        ) : null
      }
      reportedYear={
        value ? (
          <InsightsPanel
            id="insights-year-panel"
            title={m.library_insights_reported_year({ year: value.year })}
            value={value.panels.reportedYear}
            failedContent={
              value.panels.reportedYear.status === 'failed' ? (
                <nav aria-label={m.library_insights_diary()} className="flex flex-wrap gap-x-4">
                  <a
                    href={insightsDiaryHref(value.actions.diary, locale)}
                    className={insightLink}
                    onClick={(event) => {
                      if (!current()) event.preventDefault();
                    }}
                  >
                    {m.library_insights_diary()}
                  </a>
                  {[
                    ...value.actions.months.map((action) => ({ action, label: monthName(action.month) })),
                    { action: value.actions.unallocatedMonth, label: m.library_insights_unallocated() },
                  ].map(({ action, label }) => (
                    <a
                      key={label}
                      className={insightLink}
                      href={insightsDiaryHref(action, locale)}
                      onClick={(event) => {
                        if (!current()) event.preventDefault();
                      }}
                    >
                      {label}
                    </a>
                  ))}
                </nav>
              ) : null
            }
          >
            {(panel) => <YearPanel value={panel} actions={value.actions} current={current} />}
          </InsightsPanel>
        ) : null
      }
      currentProgress={
        value ? (
          <InsightsPanel
            id="insights-progress"
            title={m.library_insights_current_progress()}
            value={value.panels.currentProgress}
          >
            {(panel) => <ProgressPanel value={panel} current={current} />}
          </InsightsPanel>
        ) : null
      }
      profiles={
        value ? (
          <InsightsPanel id="insights-profiles" title={m.library_insights_profiles()} value={value.panels.profiles}>
            {(panel) => <ProfilesPanel value={panel} />}
          </InsightsPanel>
        ) : null
      }
      assessments={
        value ? (
          <InsightsPanel
            id="insights-assessments"
            title={m.library_insights_assessments()}
            value={value.panels.assessments}
          >
            {(panel) => <AssessmentsPanel value={panel} />}
          </InsightsPanel>
        ) : null
      }
    />
  );
}

function CurrentInsightsPage({
  year,
  onYear,
  reader,
}: {
  year: number | undefined;
  onYear: (year: number) => void;
  reader?: InsightsReader;
}) {
  const reading = useInsightsReading(year, reader);
  return (
    <ReadingInsightsView
      key={year}
      year={year}
      state={reading.result}
      canRefresh={reading.canRefresh}
      refreshing={reading.refreshing}
      current={reading.current}
      onRefresh={reading.refresh}
      onYear={onYear}
    />
  );
}

export function ReadingInsightsPage(props: {
  year: number | undefined;
  onYear: (year: number) => void;
  reader?: InsightsReader;
}) {
  return <CurrentInsightsPage key={`${getLocale()}:${props.year}`} {...props} />;
}
