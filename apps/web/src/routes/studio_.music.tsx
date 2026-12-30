import { createFileRoute } from '@tanstack/react-router';
import { MusicVisit } from '../music/visit';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/studio_/music')({
  beforeLoad: requireSignedIn,
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.studio_music_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <MusicVisit mode="studio" />,
});
