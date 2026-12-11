import type { View } from '@rezics/composition';
import { viewIsPublic, type AccountProfile } from '../../features/pages/account-profile-reading';
import type { ViewTab } from '../../features/pages/views';

type ProfileNavigation = {
  profile: AccountProfile;
  offered: readonly ViewTab[];
  defined: readonly string[] | undefined;
  active: View;
  search: boolean;
  collections: boolean;
};

/** Presentation only. Direct visits still use the full native view set and publication checks. */
export function profileNavigation({ profile, offered, defined, active, search, collections }: ProfileNavigation) {
  const available = offered.filter(
    ({ view }) =>
      (!defined || defined.includes(view)) && viewIsPublic(profile, view) && (view !== 'collections' || collections),
  );
  // A complete preview can still lead to a distinct search task. It supplies no search total.
  const activity = (['posts', 'discussion'] as const).flatMap((view): ViewTab[] => {
    const tab = available.find((candidate) => candidate.view === view);
    if (tab) return [tab];
    return search && profile.publicViews.posts && defined?.includes(view) ? [{ view }] : [];
  });
  const peers: ViewTab[] =
    activity.length && (active === 'overview' || activity.some(({ view }) => view === active))
      ? [{ view: 'overview' }, ...activity]
      : [];
  const links = available.filter(({ view }) => view !== 'overview' && view !== 'posts' && view !== 'discussion');
  if (!peers.length) links.unshift(...activity);
  return { peers, links };
}
