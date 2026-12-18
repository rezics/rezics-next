import type { MouseEvent as ReactMouseEvent, ReactNode, Ref } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { RefreshCwIcon } from 'lucide-react';
import { PersonalToolReturn, personalToolLink } from '../personal-tool-return';
import { PageHeading } from '../../shell/page-heading';
import { followingKinds, type FollowingKind } from '../following-kind-navigation/address';
import { FollowingDirectoryLinks } from '../following-kind-navigation/directory';
import { followingHeading, followingKindLabel } from '../following-kind-navigation/labels';
import type { FollowingMovement, FollowingWindow } from '../following-kind-navigation/window-history';

const filterClass = 'ui-control';

/** Presentation frame for the admitted directory and its one current selection. */
export function FollowingWorkspace({
  articleRef,
  headingRef,
  kind,
  kindChangeDisabled,
  onMove,
  onRefresh,
  refreshDisabled,
  windowStatus,
  directory,
  windowNavigation,
  inspection,
  locale,
  showLinks,
}: {
  articleRef: Ref<HTMLElement>;
  headingRef: Ref<HTMLHeadingElement>;
  kind: FollowingKind;
  kindChangeDisabled: boolean;
  onMove?: (event: ReactMouseEvent<HTMLAnchorElement>, target: FollowingWindow, movement: FollowingMovement) => void;
  onRefresh?: (() => void) | undefined;
  refreshDisabled: boolean;
  windowStatus: ReactNode;
  directory: ReactNode;
  windowNavigation: ReactNode;
  inspection: ReactNode;
  locale: string;
  showLinks: boolean;
}) {
  return (
    <article ref={articleRef} className="mx-auto min-w-0 max-w-5xl text-foreground wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <PersonalToolReturn locale={locale} />
        {showLinks ? (
          <div className="flex flex-wrap gap-x-4">
            <Link className={personalToolLink} to="/feeds">
              {m.feeds_title()}
            </Link>
            <a className={personalToolLink} href={`/${locale}/library/follow-counts`}>
              {m.library_follow_counts_heading()}
            </a>
          </div>
        ) : null}
      </div>
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 pt-1 pb-4">
        <PageHeading ref={headingRef} tabIndex={-1}>
          {followingHeading(kind)}
        </PageHeading>
        {showLinks ? <FollowingDirectoryLinks kind={kind} locale={locale} /> : null}
        {onRefresh ? (
          <Button className={filterClass} variant="ghost" disabled={refreshDisabled} onClick={onRefresh}>
            <RefreshCwIcon aria-hidden="true" />
            {m.following_reading_refresh()}
          </Button>
        ) : null}
      </header>
      <nav aria-label={m.following_kind_label()} className="flex min-w-0 flex-wrap gap-1 border-b pb-3">
        {followingKinds.map((value) => {
          const label = followingKindLabel(value);
          const variant = kind === value ? 'secondary' : 'ghost';
          return kindChangeDisabled ? (
            <Button
              key={value}
              variant={variant}
              className={filterClass}
              disabled
              aria-current={kind === value ? 'page' : undefined}
            >
              {label}
            </Button>
          ) : (
            <Link
              key={value}
              to="/library/following"
              activeOptions={{ exact: true }}
              search={value === 'all' ? {} : { kind: value }}
              aria-current={kind === value ? 'page' : undefined}
              className={buttonVariants({ variant, className: filterClass })}
              onClick={(event) => onMove?.(event, { cursor: null, kind: value }, 'kind')}
            >
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-2 py-3 text-sm empty:hidden">{windowStatus}</div>
      <div className={inspection ? 'grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21rem] xl:gap-8' : ''}>
        {inspection ? (
          <aside className="min-w-0 border-b py-4 xl:sticky xl:top-[calc(var(--shell-header-height,4rem)+1rem)] xl:col-start-2 xl:row-start-1 xl:border-b-0 xl:border-s xl:ps-6">
            {inspection}
          </aside>
        ) : null}
        <div className="min-w-0 space-y-4 xl:col-start-1 xl:row-start-1">
          {directory}
          {windowNavigation}
        </div>
      </div>
    </article>
  );
}
