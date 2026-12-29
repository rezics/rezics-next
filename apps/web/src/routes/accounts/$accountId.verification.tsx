import { referenceId } from '../../subject/pasted-reference';
import { createFileRoute } from '@tanstack/react-router';
import { AccountVerificationJourney } from '../../account-verification/journeys';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/accounts/$accountId/verification')({
  beforeLoad: requireSignedIn,
  validateSearch: (query: Record<string, unknown>): { claimSubject?: string; claim?: 'pen_name' } => ({
    ...(typeof query.claimSubject === 'string' && referenceId.test(query.claimSubject)
      ? { claimSubject: query.claimSubject }
      : {}),
    ...(query.claim === 'pen_name' ? { claim: 'pen_name' } : {}),
  }),
  head: ({ match }) =>
    pageHead({ title: m.agentclaim_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: AccountVerificationRoute,
});
function AccountVerificationRoute() {
  const { claimSubject, claim } = Route.useSearch();
  return (
    <AccountVerificationJourney
      accountId={Route.useParams().accountId}
      initialSubject={claimSubject}
      requestPenName={claim === 'pen_name'}
    />
  );
}
