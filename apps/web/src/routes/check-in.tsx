import { createFileRoute } from '@tanstack/react-router';
import { CheckInCurrent } from '../features/check-in/current';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/check-in')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  head: ({ match }) =>
    pageHead({ title: m.checkin_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: CheckInCurrent,
});
