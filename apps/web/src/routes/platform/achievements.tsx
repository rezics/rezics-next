import { createFileRoute } from '@tanstack/react-router';
import { LiveAchievementsPage } from '../../features/achievement-live/pages';
import { PlatformReturn } from '../../platform/return-link';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/platform/achievements')({
  beforeLoad: requireSignedIn,
  staticData: { publicCache: false },
  head: ({ match }) =>
    pageHead({ title: 'Manage achievements', robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-3">
      <PlatformReturn to="home" />
      <LiveAchievementsPage operator />
    </div>
  ),
});
