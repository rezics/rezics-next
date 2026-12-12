import { createFileRoute, notFound } from '@tanstack/react-router';
import { realmPlace } from '../../community/realm-community/discussion-address';
import { participationSearch } from '../../insights/participation/address';
import { ParticipationPage } from '../../insights/participation/page';
import { privateRoute } from '../../insights/route';

export const Route = createFileRoute('/insights/participation/$realmId')({
  ...privateRoute,
  // Periods and cursors change the visible rows within this manager's admitted Realm.
  staticData: { ...privateRoute.staticData, readingWindowSearch: /^(days|window|cursor)$/ },
  validateSearch: participationSearch,
  component: function RealmParticipation() {
    const { realmId } = Route.useParams();
    const { days, window, cursor, from } = Route.useSearch();
    const navigate = Route.useNavigate();
    if (!realmPlace(realmId)) throw notFound();
    return (
      <ParticipationPage
        realmId={realmId}
        filters={{ days: days ?? '7', window: window ?? 'current', ...(from ? { from } : {}) }}
        cursor={cursor ?? null}
        onFilter={(filters) =>
          void navigate({
            search: {
              days: filters.days,
              ...(filters.from ? { from: filters.from } : {}),
              ...(filters.window === 'previous' ? { window: filters.window } : {}),
              ...(cursor ? { cursor } : {}),
            },
            resetScroll: false,
          })
        }
      />
    );
  },
});
