import { createFileRoute } from '@tanstack/react-router';
import { candidateSession } from '../../subject/candidate-lifetime';
import { createSubjectSearch } from '../../features/catalogue/create-subject-search';
import { CreateSubjectSession } from '../../features/catalogue/create-subject-session';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/catalogue/new')({
  validateSearch: createSubjectSearch,
  head: ({ match }) =>
    pageHead({ title: m.catalogue_create_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: candidateSession(NewSubjectPage),
});

function NewSubjectPage() {
  return <CreateSubjectSession search={Route.useSearch()} />;
}
