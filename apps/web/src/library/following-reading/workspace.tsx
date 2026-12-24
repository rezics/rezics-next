import { type MouseEvent as ReactMouseEvent, type ReactNode, type Ref } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { EyeIcon, RefreshCwIcon, Rss } from 'lucide-react';
import { LibraryKinds, libraryKindLink } from '../library-kinds';
import { recordHref } from '../record-links';
import { PersonalToolReturn, personalToolLink } from '../personal-tool-return';
import { PageHeading } from '../../shell/page-heading';
import { followingKinds, type FollowingKind } from '../following-kind-navigation/address';
import { FollowingDirectoryLinks } from '../following-kind-navigation/directory';
import { followingKindLabel } from '../following-kind-navigation/labels';
import type { FollowingMovement, FollowingWindow } from '../following-kind-navigation/window-history';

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
  showDirectory,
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
  showDirectory: boolean;
}) {
  return (
    <article ref={articleRef} className="mx-auto min-w-0 max-w-5xl text-foreground wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <PersonalToolReturn locale={locale} />
        <div className="flex flex-wrap items-center gap-2">
          {showLinks ? (
            <Link className={personalToolLink} to="/feeds">
              <Rss className="size-4" aria-hidden />
              {m.feeds_title()}
            </Link>
          ) : null}
          {onRefresh ? (
            <Button
              className="ui-control text-muted-foreground"
              variant="ghost"
              disabled={refreshDisabled}
              title={m.following_reading_refresh()}
              onClick={onRefresh}
            >
              <RefreshCwIcon aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">{m.following_reading_refresh()}</span>
            </Button>
          ) : null}
        </div>
      </div>
      <header className="flex min-w-0 flex-wrap items-center gap-2 pt-1 pb-3">
        <PageHeading className="me-auto" ref={headingRef} tabIndex={-1}>
          {m.library_following_heading()}
        </PageHeading>
        {showLinks && !kindChangeDisabled ? (
          <a
            href={recordHref(locale, { kind: 'following', audience: 'all' })}
            className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          >
            <EyeIcon aria-hidden="true" />
            {m.saved_manage_audience()}
          </a>
        ) : null}
      </header>
      <LibraryKinds label={m.following_kind_label()}>
        {followingKinds.map((value) => {
          const label = followingKindLabel(value);
          return kindChangeDisabled ? (
            <Button
              key={value}
              variant="ghost"
              className={libraryKindLink}
              disabled
              aria-current={kind === value ? 'page' : undefined}
            >
              {label}
            </Button>
          ) : (
            <Link
              key={value}
              to="/library/following"
              preload={false}
              activeOptions={{ exact: true }}
              search={value === 'all' ? {} : { kind: value }}
              aria-current={kind === value ? 'page' : undefined}
              className={libraryKindLink}
              onClick={(event) => onMove?.(event, { cursor: null, kind: value }, 'kind')}
            >
              {label}
            </Link>
          );
        })}
      </LibraryKinds>

      <div className="space-y-2 pb-3 text-sm empty:hidden">{windowStatus}</div>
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
      {showLinks && (
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-2 text-muted-foreground">
          {showDirectory ? <FollowingDirectoryLinks kind={kind} locale={locale} /> : null}
          <a className={personalToolLink} href={`/${locale}/library/follow-counts`}>
            {m.library_follow_counts_heading()}
          </a>
        </footer>
      )}
    </article>
  );
}
