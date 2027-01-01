import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { EventSearchPage } from '../search/events/page';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/search_/events')({
  staticData: { publicCache: false },
  ssr: false,
  staleTime: 0,
  gcTime: 0,
  validateSearch: v.objectWithRest({}, v.unknown()),
  head: ({ match }) =>
    pageHead({ title: m.event_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <EventSearchPage locale={getLocale()} />,
});
