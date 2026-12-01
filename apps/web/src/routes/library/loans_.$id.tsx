import { createFileRoute } from '@tanstack/react-router';
import { ExactLoanCurrent } from '../../library/loan-exact';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/library/loans_/$id')({
  beforeLoad: requireSignedIn,
  head: ({ match }) =>
    pageHead({ title: m.library_loan_exact_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ExactLoanRoute,
});

function ExactLoanRoute() {
  const { id } = Route.useParams();
  const locale = getLocale();
  return <ExactLoanCurrent key={JSON.stringify([id, locale])} id={id} locale={locale} />;
}
