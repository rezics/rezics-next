import { ProfileAchievementBadges } from '../../features/achievement-live/projections';
import { AccountPageApplication } from '../../features/pages/account-page-application';
import { pageProfile } from '../../features/pages/account-profile-reading';
import type { AccountProfilePort } from '../../features/pages/account-profile-port';
import { useOperationAdmission } from '../../kernel/exposure';
import { accountProfilePageBinding } from './page-binding';
import type { QueryKey } from '@tanstack/react-query';
import type { ComponentProps } from 'react';
import { SubjectPage } from '../../features/pages/subject';
import { ContributionActionsPageScope } from './contribution-actions/host';
import { ProfileReadingResponse, ProfileReadingStatus } from './reader-presentation/view';
import type { ProfileReading } from './reader-presentation/adapter';
import { PublicAccountLinks } from './view';
import { ContributionWindowRouteScope, type ContributionWindowRoute } from './contribution-windows/route';
import { AccountStaffLinks } from '../staff-navigation/links';
import { ResourceMoreActions } from '../../report/content-actions';
import { accountHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';

/** Keep the native composition, Content activity and Library readers on the production account path. */
export function PublicProfilePage({
  publicRealms,
  reading,
  cursor = null,
  contributionWindowRoute,
  sourceQueryKey,
  profile = accountProfilePageBinding,
  ...props
}: ComponentProps<typeof SubjectPage> & {
  publicRealms: boolean;
  cursor?: string | null;
  sourceQueryKey?: QueryKey | undefined;
  reading?: ProfileReading;
  contributionWindowRoute?: ContributionWindowRoute;
  /** Ordinary routes and stories install Threads/Report engines through this binding. */
  profile?: AccountProfilePort;
}) {
  const isContributionView = props.view === 'posts' || props.view === 'reviews' || props.view === 'discussion';
  const handle = props.page.account?.handle;
  const searchAdmission = useOperationAdmission('search.profile_contributions');
  const publicProfile = pageProfile(props.page);
  const profileReport =
    handle &&
    publicProfile?.handle === handle &&
    publicProfile.reportProfileVersion &&
    !publicProfile.movedTo &&
    props.verification ? (
      <ResourceMoreActions
        target={{ kind: 'account', id: publicProfile.id }}
        profileVersion={publicProfile.reportProfileVersion}
        canonicalHref={accountHref(props.locale, handle)}
        verification={props.verification}
        labels={{
          moreActions: m.report_profile_more(),
          report: m.report_profile_action(),
        }}
      />
    ) : null;
  // The anonymous preview can fit on the overview while the admitted reader still needs its Search entry.
  const searchTabs =
    searchAdmission === 'available' &&
    publicProfile?.publicViews.posts &&
    props.page.account?.id === publicProfile.id &&
    publicProfile.handle === handle
      ? (['posts', 'discussion'] as const)
          .filter((view) => props.page.views?.includes(view) && !props.tabs?.some((tab) => tab.view === view))
          .map((view) => ({ view }))
      : [];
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
    <AccountPageApplication profile={profile}>
      <ContributionWindowRouteScope route={windowRoute}>
        <ContributionActionsPageScope
          page={props.page}
          cursor={cursor}
          view={props.view ?? 'overview'}
          verification={props.verification}
          sourceQueryKey={sourceQueryKey}
        >
          <ProfileReadingResponse value={reading?.response ?? 'public'}>
            <SubjectPage
              {...props}
              accountActions={
                <>
                  {props.accountActions}
                  {profileReport}
                </>
              }
              {...(searchTabs.length ? { tabs: [...(props.tabs ?? []), ...searchTabs] } : {})}
              {...(reading ? { reader: reading.reader } : {})}
              curation={
                <>
                  {reading && <ProfileReadingStatus reading={reading} locale={props.locale} />}
                  {props.page.account && (
                    <PublicAccountLinks
                      handle={props.page.account.handle}
                      locale={props.locale}
                      realms={publicRealms}
                    />
                  )}
                  {props.page.account && (!props.view || props.view === 'overview') ? (
                    <>
                      <ProfileAchievementBadges accountId={props.page.account.id} />
                      <AccountStaffLinks accountId={props.page.account.id} />
                    </>
                  ) : null}
                </>
              }
            />
          </ProfileReadingResponse>
        </ContributionActionsPageScope>
      </ContributionWindowRouteScope>
    </AccountPageApplication>
  );
}
