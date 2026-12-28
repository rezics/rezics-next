import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { useMemo } from 'react';
import { fromPlainText } from '@rezics/document';
import { KnowledgePrivateAccessEntry, type KnowledgePrivateOperations } from '../../../knowledge/private-page';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import { getLocale } from '../../../paraglide/runtime.js';
import { sessionQuery } from '../../../session/query';
import {
  knowledgeDocumentId,
  knowledgeRevisionId,
  knowledgeSubjectId,
  knowledgeViewports,
} from './knowledge-document-fixtures';

type Scenario = 'retry' | 'withdrawn';
function HandoverStay({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const { client, router } = useMemo(() => {
    const client = new QueryClient();
    const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
    const csrfToken = 'illustrative-handover';
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: viewer, csrfToken });
    const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
    const documentId = knowledgeDocumentId;
    let head: KnowledgePrivateHead = {
      accountId: viewer,
      notebookId,
      documentId,
      revisionId: knowledgeRevisionId,
      publicationId: null,
      title: 'Night watch',
      language: 'en',
      licence: 'CC-BY-SA-4.0',
      subjectIds: [knowledgeSubjectId],
      body: fromPlainText('Inspect both pier gates before closing the ticket office.', 'blocks'),
    };
    let previous: Parameters<KnowledgePrivateOperations['revise']>[0] | undefined;
    const unavailable = async () => ({ state: 'unavailable' as const, status: 503 });
    const operations: KnowledgePrivateOperations = {
      prepare: unavailable,
      createNotebook: unavailable,
      listNotebooks: unavailable,
      readOutline: unavailable,
      createDocument: unavailable,
      selectPublication: unavailable,
      read: async () => ({ state: 'ready', head, viewer, csrfToken, credential: 'illustrative' }),
      revise: async (intent) => {
        if (scenario === 'withdrawn') return { state: 'not-found', status: 404 };
        if (previous === intent) return { state: 'acknowledged', receipt: { documentId, revisionId: head.revisionId } };
        if (intent.expectedHeadRevisionId !== head.revisionId) return { state: 'conflict', status: 412 };
        previous = intent;
        const { title, language, licence, subjectIds, references, body } = intent;
        head = { ...head, title, language, licence, subjectIds, references, body, revisionId: crypto.randomUUID() };
        return { state: 'uncertain' };
      },
    };
    const root = createRootRoute({ component: Outlet });
    const route = createRoute({
      getParentRoute: () => root,
      path: '/knowledge/notebooks/$notebookId/documents/$documentId',
      component: () => (
        <KnowledgePrivateAccessEntry
          address={{ kind: 'resume', notebookId, documentId }}
          locale={locale}
          operations={operations}
          access={{
            state: 'ready',
            viewer,
            csrfToken,
            owner: 'night-watch',
            collaborationRole: 'editor',
            read: 'available',
            readOutline: 'available',
            revise: 'available',
            createNotebook: 'denied',
            listNotebooks: 'denied',
            createDocument: 'denied',
            publication: 'denied',
            history: 'denied',
            compare: 'denied',
          }}
        />
      ),
    });
    const router = createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({
        initialEntries: [`/knowledge/notebooks/${notebookId}/documents/${documentId}`],
      }),
    });
    return { client, router };
  }, [locale, scenario]);
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Content/Knowledge/Handover stay',
  component: HandoverStay,
  globals: { visitor: 'Signed In' },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Type handover instructions, close the sheet, edit the note and save it. The illustrative Editor either loses the reply and can retry the same save, or loses notebook access.',
      },
    },
  },
} satisfies Meta<typeof HandoverStay>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LostReply: Story = { args: { scenario: 'retry' } };
export const Withdrawn: Story = { args: { scenario: 'withdrawn' } };
