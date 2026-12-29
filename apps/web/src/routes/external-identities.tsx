import { createFileRoute } from '@tanstack/react-router';
import { ExternalIdentities } from '../accounts/external-identities/page';
import { m } from '../paraglide/messages.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/external-identities')({
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.external_identities_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ExternalIdentities,
});
