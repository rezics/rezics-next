import { createFileRoute, notFound } from '@tanstack/react-router';
import { KnowledgeChapterSubject } from '../../knowledge/chapter-subject';
import { knowledgeCreationSearch, knowledgeCreationIntent } from '../../knowledge/create-intent';
import { KnowledgeHome } from '../../knowledge/memo-route';
import { KnowledgePrivatePage } from '../../knowledge/private-page';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/knowledge/new')({
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  validateSearch(search: Record<string, unknown>) {
    const validated = knowledgeCreationSearch(search);
    if (!validated) throw notFound();
    return validated;
  },
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => knowledgeCreationIntent(deps),
  head: ({ match }) =>
    pageHead(
      { title: m.knowledge_private_create_kind(), robots: 'noindex, nofollow' },
      pageHeadContext(match.pathname),
    ),
  component: KnowledgePrivateNewRoute,
});

function KnowledgePrivateNewRoute() {
  const address = Route.useLoaderData();
  if (address.kind === 'memo') return <KnowledgeHome capture />;
  if (address.kind === 'choose' && !address.chapter)
    return <KnowledgePrivatePage address={{ kind: 'create', destination: 'notebook' }} />;
  return address.kind === 'choose' ? (
    <KnowledgeChapterSubject key={address.chapter} chapter={address.chapter} />
  ) : (
    <KnowledgePrivatePage address={address} />
  );
}
