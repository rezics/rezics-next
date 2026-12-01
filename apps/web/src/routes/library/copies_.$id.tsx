import { createFileRoute } from '@tanstack/react-router';
import { ExactCopyCurrent } from '../../library/copy-exact';
import { loansAddress, loansReadQuery } from '../../library/loans-query';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/library/copies_/$id')({
  beforeLoad: requireSignedIn,
  validateSearch: (search: Record<string, unknown>) => ({
    ...(search.loanFilter === undefined ? {} : { loanFilter: search.loanFilter }),
    ...(search.loanDirection === undefined ? {} : { loanDirection: search.loanDirection }),
    ...(search.loanDueThrough === undefined ? {} : { loanDueThrough: search.loanDueThrough }),
    ...(search.loanCursor === undefined ? {} : { loanCursor: search.loanCursor }),
  }),
  head: ({ match }) =>
    pageHead({ title: m.library_copy_exact_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ExactCopyRoute,
});

function ExactCopyRoute() {
  const { id } = Route.useParams();
  const { loanFilter, loanDirection, loanDueThrough, loanCursor } = Route.useSearch();
  const locale = getLocale();
  const returnAddress = loansAddress(
    { filter: loanFilter, direction: loanDirection, dueThrough: loanDueThrough, cursor: loanCursor },
    locale,
  );
  return (
    <ExactCopyCurrent
      key={JSON.stringify([id, locale])}
      id={id}
      locale={locale}
      loanSearch={loanFilter !== undefined && !returnAddress.issue ? loansReadQuery(returnAddress) : undefined}
    />
  );
}
