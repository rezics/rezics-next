import { createFileRoute } from '@tanstack/react-router';
import { productHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { RankPage } from '../threads/subject-boards/rank-page';

export const Route = createFileRoute('/rank')({
  gcTime: 0,
  head: ({ match }) => productHead('rank', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  component: RankPage,
});
