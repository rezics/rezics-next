import { createFileRoute } from '@tanstack/react-router';
import { publicationAddress } from '../../features/catalogue/definition-publication/actions';
import { DefinitionPublicationSession } from '../../features/catalogue/definition-publication/session';
import { candidateSession } from '../../subject/candidate-lifetime';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/catalogue/definitions_/publish')({
  staticData: { publicCache: false },
  validateSearch: publicationAddress,
  head: ({ match }) =>
    pageHead({ title: m.definition_publication_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: candidateSession(PublicationRoute),
});

function PublicationRoute() {
  return <DefinitionPublicationSession address={Route.useSearch()} locale={getLocale()} />;
}
