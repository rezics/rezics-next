import { createFileRoute } from '@tanstack/react-router';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { RankPage } from '../threads/subject-boards/rank-page';

export const Route = createFileRoute('/rank')({
  gcTime: 0,
  head: ({ match }) => pageHead({ title: 'Rank', robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: RankPage,
});
