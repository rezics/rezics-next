import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useParams,
} from '@tanstack/react-router';
import { useMemo } from 'react';
import { fromPlainText } from '@rezics/document';
import { manualDigest } from '../../../knowledge/manual-file';
import type { ManualOperations } from '../../../knowledge/manual-operations';
import { KnowledgePrivateAccessEntry, type KnowledgePrivateOperations } from '../../../knowledge/private-page';
import { KnowledgeNavigationEntry } from '../../../knowledge/navigation-page';
import { KnowledgeNavigationReturnLink, useKnowledgeNavigationReturn } from '../../../knowledge/navigation-return-link';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import { getLocale } from '../../../paraglide/runtime.js';
import { sessionQuery } from '../../../session/query';
import { AppShell } from '../../../shell/app-shell';
import { knowledgeViewports } from './knowledge-document-fixtures';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const source = id(10),
  target = id(80),
  recipient = id(99),
  subjectId = id(4);
function example(receiving: boolean) {
  const viewer = receiving ? recipient : id(98);
  const session = { viewer, csrfToken: 'demo', credential: 'illustrative' };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: viewer, csrfToken: session.csrfToken });
  const locale = getLocale();
  const binding = 'manual-visit';
  const manual = (index: number): KnowledgePrivateHead => {
    let n = index * 2 + 50;
    const body = fromPlainText(
      index
        ? 'North pier · Summer service\nPost the next shift at the gate before the last ferry. Collect corrections in the duty log.'
        : 'South pier · Summer service\nUpdate the ferry board after each sailing. Leave the chalk in the ticket office.',
      'text',
      () => id(++n),
    );
    return {
      accountId: viewer,
      notebookId: source,
      documentId: index ? id(31) : id(1),
      revisionId: id(12 + index),
      title: 'Shift manual',
      language: 'en',
      licence: 'CC-BY-SA-4.0',
      publicationId: null,
      subjectIds: [subjectId],
      references: [],
      body,
      sha256: manualDigest(body),
      placement: {
        placementId: id(40 + index),
        structureRevisionId: id(30),
        notebookTitle: 'Harbour operations',
        notebookSubjectId: subjectId,
      },
    };
  };
  const heads = [manual(0), manual(1)];
  let copy: KnowledgePrivateHead | undefined;
  let lost = '',
    revisionKey = '',
    readFailure = true;
  function outline(notebookId: string) {
    return {
      notebookId,
      parentPlacementId: null,
      structureRevisionId: notebookId === target ? id(81) : id(30),
      next: null,
      placements: (notebookId === target ? [copy!] : heads).map((h, i) => ({
        placementId: h.placement!.placementId,
        title: h.title,
        documentId: h.documentId,
        position: String(i + 1),
        parentPlacementId: null,
      })),
    };
  }
  const destination: ManualOperations['destination'] = {
    async readOutline({ notebookId, parentPlacementId, cursor }) {
      if (parentPlacementId) {
        const north = parentPlacementId === id(41);
        const placements = Array.from({ length: north ? (cursor ? 1 : 20) : 0 }, (_, index) => ({
          placementId: id(300 + (cursor ? 20 : index)),
          documentId: id(400 + (cursor ? 20 : index)),
          position: String(cursor ? 21 : index + 1),
          parentPlacementId,
          title: cursor ? 'Winter relief contacts' : 'Gate log · July ' + (index + 1),
        }));
        return {
          state: 'ready',
          page: {
            notebookId,
            parentPlacementId,
            structureRevisionId: id(30),
            placements,
            next: north && !cursor ? 'remaining' : null,
          },
        };
      }
      if (notebookId === target && readFailure) {
        readFailure = false;
        return { state: 'unavailable', status: 503 };
      }
      return { state: 'ready', page: outline(notebookId) };
    },
    async read(address) {
      const head = address.notebookId === target ? copy : heads.find((item) => item.documentId === address.documentId);
      return head ? { state: 'ready', head, ...session } : { state: 'not-found', status: 404 };
    },
    async revise(intent) {
      if (!copy || copy.documentId !== intent.documentId) return { state: 'not-found', status: 404 };
      if (revisionKey !== intent.idempotencyKey) {
        if (copy.revisionId !== intent.expectedHeadRevisionId) return { state: 'conflict', status: 412 };
        copy = { ...copy, body: intent.body, sha256: manualDigest(intent.body), revisionId: crypto.randomUUID() };
        if (!revisionKey) {
          revisionKey = intent.idempotencyKey;
          return { state: 'uncertain' };
        }
      }
      return { state: 'acknowledged', receipt: { documentId: copy.documentId, revisionId: copy.revisionId } };
    },
  };
  const unavailable = async () => ({ state: 'unavailable' as const, status: 503 });
  function operations(documentId: string): KnowledgePrivateOperations {
    const head = heads.find((item) => item.documentId === documentId);
    return {
      ...destination,
      prepare: unavailable,
      createDocument: unavailable,
      createNotebook: unavailable,
      selectPublication: unavailable,
      listNotebooks: unavailable,
      ...(head && {
        manual: {
          destinationBinding: binding,
          destination,
          current: () => true,
          role: async () => true,
          grants: async (cursor) => ({
            state: 'ready',
            credential: 'fixture',
            page: {
              collaborators: cursor
                ? [
                    {
                      accountId: recipient,
                      role: 'editor',
                      identity: { accountId: recipient, handle: 'marin', displayName: 'Marin' },
                    },
                  ]
                : Array.from({ length: 20 }, (_, i) => ({ role: 'reader' as const, accountId: id(200 + i) })),
              realms: [],
              next: cursor ? null : 'more',
            },
          }),
          download: async () => {
            const payload = {
              version: 'knowledge-document-export-v1',
              representation: 'authoring',
              selection: { representation: 'authoring', documentId, revisionId: head.revisionId, sha256: head.sha256 },
              title: head.title,
              language: head.language,
              licence: head.licence,
              subjectIds: head.subjectIds,
              snapshot: head.body,
              references: [],
              provenance: null,
            };
            return { state: 'ready', bytes: JSON.stringify({ ...payload, sha256: manualDigest(payload) }) };
          },
          restore: {
            current: () => true,
            subscribeRetirement: () => () => {},
            prepare: async () => ({ state: 'ready', ...session }),
            preview: async (bytes) => {
              const { sha256, ...backup } = JSON.parse(bytes);
              return manualDigest(backup) === sha256
                ? {
                    state: 'ready',
                    preview: { kind: 'notebook', title: backup.title, subjectId, sha256, documentCount: 1 },
                  }
                : { state: 'invalid' };
            },
            restore: async (intent) => {
              if (!lost) {
                const { title } = JSON.parse(intent.bytes);
                copy = {
                  ...head,
                  notebookId: target,
                  documentId: id(82),
                  revisionId: id(83),
                  placement: {
                    notebookTitle: title,
                    structureRevisionId: id(81),
                    placementId: id(84),
                    notebookSubjectId: subjectId,
                  },
                };
                lost = intent.idempotencyKey;
                return { state: 'uncertain' };
              }
              return lost === intent.idempotencyKey
                ? {
                    state: 'acknowledged',
                    receipt: {
                      kind: 'notebook',
                      value: { notebookId: target, structureRevisionId: id(81), documentCount: 1 },
                    },
                  }
                : { state: 'conflict' };
            },
          },
        } satisfies ManualOperations,
      }),
    };
  }
  const root = createRootRoute({
    component: () => (
      <AppShell communities={null} notifications={null}>
        <Outlet />
      </AppShell>
    ),
  });
  const notebook = createRoute({
    getParentRoute: () => root,
    path: '/knowledge/notebooks/$notebookId',
    component: Notebook,
  });
  function Notebook() {
    const { notebookId } = useParams({ from: '/knowledge/notebooks/$notebookId' });
    const nav = useMemo(
      () => ({
        read: async () => ({ state: 'ready' as const, page: { kind: 'outline' as const, ...outline(notebookId) } }),
      }),
      [notebookId],
    );
    return (
      <KnowledgeNavigationEntry
        address={{ kind: 'outline', notebookId, parentPlacementId: null }}
        access="available"
        returning={useKnowledgeNavigationReturn()}
        notebookTitle={notebookId === target ? copy?.placement?.notebookTitle : 'Harbour operations'}
        role={receiving && notebookId === source ? 'editor' : undefined}
        locale={locale}
        binding={binding}
        operations={nav}
      />
    );
  }
  const editor = createRoute({
    getParentRoute: () => root,
    path: '/knowledge/notebooks/$notebookId/documents/$documentId',
    component: Editor,
  });
  function Editor() {
    const address = useParams({ from: '/knowledge/notebooks/$notebookId/documents/$documentId' });
    const ops = useMemo(() => operations(address.documentId), [address.documentId]);
    return (
      <KnowledgePrivateAccessEntry
        address={{ kind: 'resume', ...address }}
        locale={locale}
        operations={ops}
        notebookReturn={<KnowledgeNavigationReturnLink address={address} locale={locale} binding={binding} embedded />}
        access={{
          state: 'ready',
          viewer,
          csrfToken: session.csrfToken,
          owner: binding,
          read: 'available',
          revise: 'available',
          readOutline: 'available',
          publication: 'denied',
          history: 'denied',
          compare: 'denied',
          createNotebook: 'denied',
          listNotebooks: 'denied',
          createDocument: 'denied',
          ...(receiving && address.notebookId === source && { collaborationRole: 'editor' as const }),
        }}
      />
    );
  }
  const router = createRouter({
    routeTree: root.addChildren([notebook, editor]),
    history: createMemoryHistory({ initialEntries: ['/knowledge/notebooks/' + source] }),
  });
  return { client, router };
}
function Visit({ receiving }: { receiving: boolean }) {
  const { client, router } = useMemo(() => example(receiving), [receiving]);
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
const meta = {
  title: 'Pages/Knowledge/Manual succession',
  component: Visit,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Open the north pier manual in each session. The owner chooses Marin on the second grant page and downloads the file. The editor selects it, retries an interrupted creation, read and revision, then returns the acknowledgement file. Local examples only.',
      },
    },
  },
} satisfies Meta<typeof Visit>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Owner: Story = { args: { receiving: false } };
export const Successor: Story = { args: { receiving: true } };
