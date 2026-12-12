import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { LiveAchievementNoticeProofPage } from '../features/achievement-live/notice-proof';
import { LiveAchievementsPage } from '../features/achievement-live/pages';
import { achievementNoticeProofSearch, isAchievementNoticeProofTarget } from '../features/achievements/contracts';
import { m } from '../paraglide/messages.js';
import { preparePrivatePage } from '../kernel/client';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/achievements')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: achievementNoticeProofSearch,
  staticData: { publicCache: false },
  head: ({ match }) =>
    pageHead({ title: m.rwearned_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: AchievementRoute,
});

function AchievementRoute() {
  const search = Route.useSearch();
  const showingProof = search.proofId !== undefined;
  const previous = useRef(showingProof);
  useEffect(() => {
    if (previous.current && !showingProof && document.activeElement === document.body)
      document.getElementById('main-content')?.focus({ preventScroll: true });
    previous.current = showingProof;
  }, [showingProof]);

  if (!showingProof) return <LiveAchievementsPage />;
  return <LiveAchievementNoticeProofPage target={isAchievementNoticeProofTarget(search) ? search : null} />;
}
