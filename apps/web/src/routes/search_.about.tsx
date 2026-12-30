import { createFileRoute } from '@tanstack/react-router';
import { MusicVisit } from '../music/visit';
import { m } from '../paraglide/messages.js';

import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/search_/about')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.search_about_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <MusicVisit mode="about" />,
});
