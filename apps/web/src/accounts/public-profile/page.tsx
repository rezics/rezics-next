import { ProfileAchievementBadges } from '../../features/achievement-live/profile-badges';
import type { ProfileCheck } from '../../features/pages/account-list-progress';
import { AccountPageApplication } from '../../features/pages/account-page-application';
import { pageProfile } from '../../features/pages/account-profile-reading';
import type { AccountProfilePort } from '../../features/pages/account-profile-port';
import { recordHref } from '../../library/record-links';
import { useOperation, useOperationAdmission } from '../../kernel/exposure';
import { accountProfilePageBinding } from './page-binding';
import type { QueryKey } from '@tanstack/react-query';
import type { ComponentProps } from 'react';
import { SubjectPage } from '../../features/pages/subject';
import { ContributionActionsPageScope } from './contribution-actions/host';
import { ProfileReadingResponse, ProfileReadingStatus } from './reader-presentation/view';
import type { ProfileReading } from './reader-presentation/adapter';
import { AuthorBooksLink, BookDirectory, literaryOrigin, WorkReturn } from './book-directory';
import { profileAuthor } from './book-credits';
import type { BookCredits } from './book-credits-read';
import { profileNavigation } from './navigation';
import { AuthorSearch } from './activity-search/field';
import { CopyLink } from '../../media/copy-link';
import { isCanonicalPublicHandle } from './handle';
import { PublicAccountLinks } from './view';
import { ContributionWindowRouteScope, type ContributionWindowRoute } from './contribution-windows/route';
import { AccountStaffLinks } from '../staff-navigation/links';
import { ResourceMoreActions } from '../../report/content-actions';
import { accountHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';

/** Keep the native composition, Content activity and Library readers on the production account path. */
export function PublicProfilePage({
  publicRealms,
  listCheck,
  overviewSearch = false,
  bookVisit,
  overviewViews,
  reading,
  cursor = null,
  contributionWindowRoute,
  sourceQueryKey,
  profile = accountProfilePageBinding,
  ...props
}: ComponentProps<typeof SubjectPage> & {
  publicRealms: boolean;
  listCheck?: ProfileCheck;
  overviewSearch?: boolean;
  bookVisit?: { search: string; credits: BookCredits | undefined; revision?: number };
  overviewViews?: readonly string[] | undefined;
  cursor?: string | null;
  sourceQueryKey?: QueryKey | undefined;
  reading?: ProfileReading;
  contributionWindowRoute?: ContributionWindowRoute;
  /** Ordinary routes and stories install Threads/Report engines through this binding. */
  profile?: AccountProfilePort;
}) {
  const isContributionView = props.view === 'posts' || props.view === 'reviews' || props.view === 'discussion';
  const handle = props.page.account?.handle;
  const search = useOperationAdmission('search.profile_contributions') === 'available';
  const collections = useOperation('account.collections');
  const resolved = pageProfile(props.page);
  const publicProfile = handle && resolved?.handle === handle && !resolved.movedTo ? resolved : undefined;
  const active = props.view ?? 'overview';
  const params = bookVisit && active === 'overview' ? new URLSearchParams(bookVisit.search) : undefined;
  const author = params && profileAuthor(props.page);
  const via = params && literaryOrigin(params, props.locale);
  if (author && bookVisit?.credits && params)
    return (
      <BookDirectory
        key={bookVisit.search}
        author={author}
        locale={props.locale}
        via={via}
        credits={bookVisit.credits}
        revision={bookVisit.revision}
        cursor={params.get('bookCursor')}
      />
    );
  const navigation = publicProfile
    ? profileNavigation({
        profile: publicProfile,
        offered: props.tabs ?? [],
        defined: overviewViews ?? props.page.views,
        active,
        search,
        collections,
      })
    : { peers: [], links: [] };
  const searchable = overviewSearch && active === 'overview' && search && publicProfile?.publicViews.posts;
  const posts = searchable && navigation.peers.some(({ view }) => view === 'posts');
  const discussion = searchable && navigation.peers.some(({ view }) => view === 'discussion');
  const profileReport =
    handle && publicProfile ? (
      <ResourceMoreActions
        target={{ kind: 'account', id: publicProfile.id }}
        {...(publicProfile.reportProfileVersion ? { profileVersion: publicProfile.reportProfileVersion } : {})}
        canonicalHref={accountHref(props.locale, handle)}
        verification={props.verification}
        labels={{
          moreActions: m.report_profile_more(),
          report: m.report_profile_action(),
          target: `@${handle}`,
        }}
      />
    ) : null;
  const windowRoute = isContributionView
    ? (contributionWindowRoute ?? {
        pathname:
          props.base && props.view
            ? `${props.base}/${props.view}`
            : `/${encodeURIComponent(props.locale)}/@${encodeURIComponent(handle ?? '')}/${props.view}`,
        search: '',
        hash: '',
        retry: () => {},
      })
    : null;
  return (
    <AccountPageApplication profile={profile} check={listCheck}>
      {params && (params.get('viewUnavailable') === '1' || params.has('booksBy') || params.has('bookCursor')) && (
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          {m.public_account_view_unavailable()}
        </p>
      )}
      {via && <WorkReturn via={via} />}
      <ContributionWindowRouteScope route={windowRoute}>
        <ContributionActionsPageScope
          page={props.page}
          cursor={cursor}
          view={active}
          verification={props.verification}
          sourceQueryKey={sourceQueryKey}
        >
          <ProfileReadingResponse value={reading?.response ?? 'public'}>
            <SubjectPage
              {...props}
              accountReading={
                <>
                  {reading && <ProfileReadingStatus key={reading.visit} reading={reading} locale={props.locale} />}
                  {handle && publicProfile && (posts || discussion) && (
                    <AuthorSearch
                      key={JSON.stringify([publicProfile.id, handle, posts, discussion])}
                      handle={handle}
                      locale={props.locale}
                      posts={!!posts}
                      discussion={!!discussion}
                    />
                  )}
                </>
              }
              accountActions={
                <>
                  {props.accountActions}
                  {author && <AuthorBooksLink author={author} via={via} locale={props.locale} />}
                  {publicProfile && isCanonicalPublicHandle(handle) && active === 'overview' && (
                    <CopyLink
                      key={JSON.stringify([publicProfile.id, handle, props.locale])}
                      href={accountHref(props.locale, handle)}
                      label={m.profile_showcase_copy()}
                    />
                  )}
                  {profileReport}
                </>
              }
              tabs={navigation.peers}
              {...(props.tabLabels
                ? { tabLabels: { ...props.tabLabels, views: m.settings_public_activity_heading() } }
                : {})}
              {...(reading ? { reader: reading.reader } : {})}
              curation={
                <>
                  {publicProfile && handle && (
                    <PublicAccountLinks
                      handle={handle}
                      locale={props.locale}
                      realms={publicRealms && publicProfile.publicViews.realms}
                      links={navigation.links}
                      labels={props.tabLabels?.names}
                      active={active}
                    />
                  )}
                  {publicProfile && publicProfile.publicViews.collections && collections && (
                    <a
                      className="ui-control inline-flex items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                      href={recordHref(props.locale, {
                        kind: 'tracked',
                        audience: 'public',
                        accountId: publicProfile.id,
                      })}
                    >
                      {m.library_public_records()}
                    </a>
                  )}
                  {publicProfile && active === 'overview' && <ProfileAchievementBadges accountId={publicProfile.id} />}
                  {publicProfile && active === 'overview' && (
                    <div className="border-t border-border pt-4 text-sm empty:hidden" data-slot="profile-staff">
                      <AccountStaffLinks accountId={publicProfile.id} />
                    </div>
                  )}
                </>
              }
            />
          </ProfileReadingResponse>
        </ContributionActionsPageScope>
      </ContributionWindowRouteScope>
    </AccountPageApplication>
  );
}
