import { createFileRoute, notFound, useLoaderData } from '@tanstack/react-router';
import { KnowledgeCollaborationDocumentRoute } from '../../../../../knowledge/notebook-collaboration-route';
import { parseKnowledgePrivateAddress, privateKnowledgeId } from '../../../../../knowledge/notebook-address';
import { KnowledgeReferenceRepairRoute } from '../../../../../knowledge/reference-repair';
import { m } from '../../../../../paraglide/messages.js';
import { pageHead } from '../../../../../shell/head';
import { pageHeadContext } from '../../../../../shell/head-context';

export const Route = createFileRoute('/knowledge/notebooks/$notebookId/documents/$documentId')({
  staleTime: 0,
  gcTime: 0,
  validateSearch: (search: Record<string, unknown>): { referenceRepair?: string } => {
    if (search.referenceRepair === undefined) return {};
    const referenceRepair = privateKnowledgeId(search.referenceRepair);
    if (!referenceRepair) throw notFound();
    return { referenceRepair };
  },
  shouldReload: true,
  loader: ({ params }) => {
    const address = parseKnowledgePrivateAddress(params);
    if (!address) throw notFound();
    return address;
  },
  head: ({ match }) =>
    pageHead({ title: m.knowledge_private_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: KnowledgePrivateDocumentRoute,
});

function KnowledgePrivateDocumentRoute() {
  const address = useLoaderData({ from: '/knowledge/notebooks/$notebookId/documents/$documentId' });
  const { referenceRepair } = Route.useSearch();
  return referenceRepair ? (
    <KnowledgeReferenceRepairRoute address={address} token={referenceRepair} />
  ) : (
    <KnowledgeCollaborationDocumentRoute address={address} />
  );
}
