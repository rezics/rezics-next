import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { candidateSession } from '../../subject/candidate-lifetime';
import { publicationEditorSearch } from '../../features/catalogue/publication-editor-address';
import { PublicationEditorSession } from '../../features/catalogue/publication-editor-session';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/catalogue/publication')({
  validateSearch: publicationEditorSearch,
  search: { middlewares: [stripSearchParams({ work: '' })] },
  head: ({ match }) =>
    pageHead({ title: m.publication_add(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: candidateSession(PublicationRoute),
});

function PublicationRoute() {
  const { work, isbn } = Route.useSearch();
  return <PublicationEditorSession work={work} isbn={isbn} />;
}
