import { LibraryDisclosureSummary } from './disclosure-summary';
import type { MouseEventHandler, ReactNode, RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';

/** Stable presentation shell for the mounted progress directory and its start workspace. */
export function ProgressIndexWorkspace({
  currentWork,
  historyReturn,
  discovery,
  loadingStatus,
  returnRecovery,
  sessionsHeading,
  sessionContent,
  windowControls,
  startContent,
  startOpen,
  onClickCapture,
}: {
  currentWork?: ReactNode;
  historyReturn: string | undefined;
  discovery: ReactNode;
  loadingStatus?: ReactNode;
  returnRecovery?: ReactNode;
  sessionsHeading: RefObject<HTMLHeadingElement | null>;
  sessionContent: ReactNode;
  windowControls?: ReactNode;
  startContent: ReactNode;
  startOpen: boolean;
  onClickCapture?: MouseEventHandler<HTMLElement>;
}) {
  const locale = getLocale();
  const path =
    'inline-flex min-h-11 max-w-full items-center text-sm font-medium text-primary underline-offset-4 hover:underline';
  return (
    <article
      className="@container/progress mx-auto min-w-0 max-w-6xl space-y-4 text-foreground [overflow-wrap:anywhere]"
      onClickCapture={onClickCapture}
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-6">
        <PageHeading>{m.library_progress_heading()}</PageHeading>
        <nav aria-label={m.library_nav_sidebar_label()} className="flex flex-wrap gap-x-5">
          <a className={path} href={`/${locale}/library/continue`}>
            {m.library_continue()}
          </a>
          <a
            className={path}
            href={`/${locale}/library/history?returnTo=${encodeURIComponent(historyReturn ?? `/${locale}/library/progress`)}`}
          >
            {m.library_diary_nav()}
          </a>
          <a className={path} href={`/${locale}/library/insights`}>
            {m.library_insights_title()}
          </a>
        </nav>
      </header>
      {currentWork}
      <div className="grid min-w-0 items-start gap-x-8 gap-y-4 border-t pt-4 @min-[52rem]/progress:grid-cols-[minmax(0,1fr)_auto]">
        <section aria-labelledby="progress-discovery-heading" className="min-w-0 space-y-2">
          <h2 id="progress-discovery-heading" className="sr-only">
            {m.library_progress_discovery_search()}
          </h2>
          {discovery}
        </section>
        {startContent ? (
          <section
            aria-labelledby="start-progress-heading"
            className="min-w-0 @min-[52rem]/progress:col-start-2 @min-[52rem]/progress:row-span-2 @min-[52rem]/progress:border-s @min-[52rem]/progress:ps-6"
          >
            <details
              data-progress-start=""
              open={startOpen || undefined}
              className="min-w-0 @min-[52rem]/progress:max-w-sm @min-[52rem]/progress:open:w-[21rem]"
            >
              <LibraryDisclosureSummary
                id="start-progress-heading"
                className="rounded-md py-2 font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {m.library_progress_start_heading()}
              </LibraryDisclosureSummary>
              <div className="min-w-0 space-y-5 pt-3">{startContent}</div>
            </details>
          </section>
        ) : null}
        <section
          aria-labelledby="progress-index-sessions-heading"
          className="min-w-0 space-y-3 border-t pt-4 @min-[52rem]/progress:col-start-1"
        >
          <h2
            id="progress-index-sessions-heading"
            ref={sessionsHeading}
            tabIndex={-1}
            className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {m.library_progress_index_list_heading()}
          </h2>
          {loadingStatus}
          {returnRecovery}
          {sessionContent}
          {windowControls}
        </section>
      </div>
    </article>
  );
}
