import { useParams } from '@tanstack/react-router';
import { extractionVisit, weeklyBriefing } from './extract-page-visit';
import { normalizeDocument, withDocumentIds } from '@rezics/document';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { targetSize } from './knowledge-target';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import {
  KnowledgePrivateAccessEntry,
  type KnowledgePrivateOperations,
  type KnowledgePrivatePageAccess,
} from '../../../knowledge/private-page';
import type { KnowledgeLifecycle } from '../../../knowledge/lifecycle';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import {
  knowledgeBody,
  knowledgeDocumentId,
  knowledgeRevisionId,
  knowledgeSubjectId,
  knowledgeViewports,
} from './knowledge-document-fixtures';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const nextRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const credential = 'illustrative-encrypted-visit-credential';
const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const session: Extract<KnowledgePrivatePageAccess, { state: 'ready' }> = {
  state: 'ready',
  viewer,
  csrfToken: 'illustrative-session-token',
  owner: 'story-visit',
  read: 'available',
  createNotebook: 'available',
  listNotebooks: 'available',
  readOutline: 'available',
  createDocument: 'available',
  revise: 'available',
  publication: 'denied',
};
const head: KnowledgePrivateHead = {
  accountId: viewer,
  notebookId,
  documentId: knowledgeDocumentId,
  revisionId: knowledgeRevisionId,
  publicationId: null,
  title: 'A private field note',
  language: 'en',
  licence: 'LicenseRef-rezics-terms',
  subjectIds: [knowledgeSubjectId],
  body: knowledgeBody('A private note prepared for this Subject.'),
};
let uncertainReplay: Parameters<KnowledgePrivateOperations['revise']>[0] | undefined;
let uncertainReplayMatches = false;
let uncertainAttempt = 0;

function riverJournal(withHidden = false): KnowledgePrivateHead {
  const heading = (level: number, text: string) => ({
    type: 'heading',
    attrs: { level },
    content: [{ type: 'text', text }],
  });
  const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  return {
    ...head,
    title: 'River survey',
    body: normalizeDocument({
      version: 'rezics-document-v1',
      profile: 'blocks',
      doc: withDocumentIds({
        type: 'doc',
        content: [
          heading(1, 'Field journal'),
          heading(2, 'Crossing'),
          paragraph('The bridge is closed.'),
          heading(2, 'Crossing'),
          paragraph('Ferry runs on Sundays.'),
          heading(3, 'Timing'),
          paragraph('First sailing at six.'),
          heading(2, 'Departure'),
          paragraph('Pack provisions.'),
          {
            type: 'taskList',
            content: [
              { type: 'taskItem', attrs: { checked: false }, content: [paragraph('Reserve the ferry.')] },
              {
                type: 'taskItem',
                attrs: { checked: true },
                content: [
                  paragraph('Calibrate the meter.'),
                  {
                    type: 'bulletList',
                    content: [
                      { type: 'listItem', content: [paragraph('Rinse the probe.')] },
                      { type: 'listItem', content: [paragraph('Record the temperature.')] },
                    ],
                  },
                ],
              },
              { type: 'taskItem', attrs: { checked: false }, content: [paragraph('Pack the sample bottles.')] },
            ],
          },
          { type: 'blockquote', content: [paragraph('Take readings before the first boat passes.')] },
          ...(withHidden ? [heading(2, 'Private schedule'), {
            type:'paragraph', content:[{type:'text',text:'Reserved launch time',marks:[{type:'spoiler'}]}],
          }] : []),
          heading(1, 'Survey stations'),
          ...Array.from({ length: 24 }, (_, i) => [
            heading(2, 'Station ' + (i + 1)),
            paragraph('Collect a water sample ' + (i + 1) * 50 + ' metres downstream.'),
          ]).flat(),
        ],
      }),
    }),
  };
}

function scenarioOperations(scenario: string): KnowledgePrivateOperations {
  if (scenario === 'restore') {
    let reads = 0;
    let lifecycle: KnowledgeLifecycle = {
      documentId: knowledgeDocumentId,
      notebookId,
      generation: '1',
      structureRevisionId: knowledgeRevisionId,
      state: 'trashed',
      restoreUntil: '2099-12-01T00:00:00Z',
      restoreProgress: null,
    };
    return {
      ...scenarioOperations('resume'),
      lifecycle: {
        read: async () => {
          if (lifecycle.restoreProgress && ++reads > 1)
            lifecycle = { ...lifecycle, state: 'active', generation: '3', restoreUntil: null, restoreProgress: null };
          return { state: 'ready', lifecycle, binding: { viewer, csrfToken: session.csrfToken, credential } };
        },
        change: async ({ action }) => {
          if (action !== 'restore' || lifecycle.restoreProgress) return { state: 'unavailable', status: 503 };
          lifecycle = {
            ...lifecycle,
            generation: '2',
            restoreProgress: { processedDocuments: '64', pendingPlacements: '3' },
          };
          return { state: 'acknowledged', receipt: { ...lifecycle, complete: false, reason: 'restoring' } };
        },
      },
    };
  }
  if (scenario.startsWith('extract')) {
    const source = scenario.startsWith('extract-briefing') ? weeklyBriefing(head) : riverJournal(true);
    return extractionVisit(scenarioOperations('sections'), source, scenario, {
      viewer, csrfToken: session.csrfToken, credential,
    });
  }
  if (scenario.startsWith('writing')) {
    const placement = {
      placementId: nextRevisionId,
      structureRevisionId: knowledgeRevisionId,
      notebookSubjectId: knowledgeSubjectId,
      notebookTitle: 'Field notes',
    };
    const metadataRevisionId = nextRevisionId;
    let saved: KnowledgePrivateHead = { ...riverJournal(), placement, sha256: 'a'.repeat(64) };
    let lost: Parameters<KnowledgePrivateOperations['revise']>[0] | undefined;
    let first = true;
    return {
      ...scenarioOperations('sections'),
      readNotebook: async () => ({
        state: 'ready',
        metadata: { notebookId, metadataRevisionId, subjectId: knowledgeSubjectId, title: placement.notebookTitle, unshared: true },
      }),
      read: async () => ({ state: 'ready', viewer, csrfToken: session.csrfToken, credential, head: saved }),
      revise: async (intent) => {
        // Leave time to type another sentence while the first snapshot is travelling.
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const guard = intent.unsharedDestination;
        if (lost && JSON.stringify(lost) === JSON.stringify(intent)) {
          lost = undefined;
        } else {
          if (intent.expectedHeadRevisionId !== saved.revisionId ||
            guard?.notebookId !== notebookId || guard.placementId !== placement.placementId ||
            guard.structureRevisionId !== placement.structureRevisionId || guard.metadataRevisionId !== metadataRevisionId)
            return { state: 'conflict', status: 412 };
          const { title, body, language, licence, subjectIds, references } = intent;
          saved = { ...saved, title, body, language, licence, subjectIds, references, revisionId: crypto.randomUUID() };
          if (first && scenario === 'writing-retry') {
            first = false;
            lost = structuredClone(intent);
            return { state: 'unavailable', status: 503 };
          }
        }
        return { state: 'acknowledged', receipt: { documentId: saved.documentId, revisionId: saved.revisionId } };
      },
    };
  }
  let currentHead = scenario === 'sections' ? riverJournal() : head;
  let failNextRead = scenario === 'create';
  let wrongDocument = false;
  return {
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    prepare: async (_subjectId) => ({ state: 'ready', viewer, csrfToken: session.csrfToken, credential }),
    read: async () => {
      if (scenario === 'retired') return { state: 'retired' };
      if (failNextRead) {
        failNextRead = false;
        return { state: 'unavailable', status: 503 };
      }
      const selected = wrongDocument
        ? { ...head, documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000088', title: 'Other private note' }
        : currentHead;
      wrongDocument = false;
      return { state: 'ready', viewer, csrfToken: session.csrfToken, credential, head: selected };
    },
    createNotebook: async () => ({
      state: 'acknowledged',
      receipt: { notebookId, structureRevisionId: knowledgeRevisionId },
    }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () =>
      scenario === 'document-failure'
        ? { state: 'unavailable', status: 503 }
        : {
            state: 'acknowledged',
            receipt: {
              notebookId,
              documentId: knowledgeDocumentId,
              placementId: nextRevisionId,
              revisionId: knowledgeRevisionId,
              structureRevisionId: nextRevisionId,
            },
          },
    revise: async (intent) => {
      if (scenario === 'sections') {
        currentHead = { ...currentHead, revisionId: nextRevisionId, title: intent.title, body: intent.body };
      }
      if (scenario === 'conflict') {
        currentHead = { ...head, revisionId: nextRevisionId, title: 'Updated field note' };
        wrongDocument = true;
        return { state: 'conflict', status: 412 };
      }
      if (scenario === 'readback') {
        failNextRead = true;
        currentHead = { ...head, revisionId: nextRevisionId, title: intent.title };
      }
      if (scenario === 'uncertain') {
        if (uncertainAttempt++ === 0) {
          uncertainReplay = structuredClone(intent);
          return { state: 'unavailable', status: 503 };
        }
        uncertainReplayMatches = JSON.stringify(uncertainReplay) === JSON.stringify(intent);
        currentHead = { ...head, revisionId: nextRevisionId, title: intent.title };
        return {
          state: 'acknowledged',
          receipt: { documentId: knowledgeDocumentId, revisionId: nextRevisionId },
        };
      }
      return { state: 'acknowledged', receipt: { documentId: knowledgeDocumentId, revisionId: nextRevisionId } };
    },
  };
}

function KnowledgePrivateExample({ scenario }: { scenario: string }) {
  const locale = getLocale();
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
  );
  const operations = useMemo(() => scenarioOperations(scenario), [scenario]);
  const address = useMemo(
    () =>
      scenario.startsWith('writing') || scenario.startsWith('extract') || ['restore', 'resume', 'sections', 'conflict', 'uncertain', 'readback', 'retired'].includes(scenario)
        ? { kind: 'resume' as const, notebookId, documentId: knowledgeDocumentId }
        : { kind: 'create' as const, subjectId: knowledgeSubjectId },
    [scenario],
  );
  const access = useMemo<KnowledgePrivatePageAccess>(
    () =>
      scenario === 'signed-out'
        ? { state: 'signed-out' }
        : scenario === 'restore'
          ? { ...session, lifecycleRead: 'available', restore: 'available' }
        : scenario.startsWith('writing')
          ? { ...session, metadata: 'available' }
        : scenario === 'extract'
          ? { ...session, history: 'available', backlinks: 'available', compare: 'available' }
          : session,
    [scenario],
  );
  const router = useMemo(() => {
    function Visit() {
      const params = useParams({strict:false});
      const current = scenario.startsWith('extract') && params.documentId
        ? {kind:'resume' as const, notebookId, documentId:params.documentId} : address;
      return <KnowledgePrivateAccessEntry address={current} access={access} locale={locale} operations={operations} />;
    }
    const root = createRootRoute({ component: Outlet });
    if (scenario === 'sections' || scenario.startsWith('writing') || scenario.startsWith('extract')) {
      const document = createRoute({
        getParentRoute: () => root,
        path: '/knowledge/notebooks/$notebookId/documents/$documentId',
        component: Visit,
      });
      const notebook = createRoute({
        getParentRoute: () => root,
        path: '/knowledge/notebooks/$notebookId',
        component: () => (
          <Link
            to="/knowledge/notebooks/$notebookId/documents/$documentId"
            params={{ notebookId, documentId: knowledgeDocumentId }}
            className="inline-flex min-h-11 items-center underline"
          >
            {scenario.startsWith('extract-briefing') ? 'Week four' : 'River survey'}
          </Link>
        ),
      });
      return createRouter({
        routeTree: root.addChildren([notebook, document]),
        history: createMemoryHistory({
          initialEntries: [`/knowledge/notebooks/${notebookId}/documents/${knowledgeDocumentId}`],
        }),
      });
    }
    const route = createRoute({ getParentRoute: () => root, path: '/visit', component: Visit });
    return createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({ initialEntries: ['/visit'] }),
    });
  }, [access, address, locale, operations]);
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Content/Knowledge/Private Document',
  id: 'pages-knowledge-private-document',
  component: KnowledgePrivateExample,
  args: { scenario: 'create' },
  argTypes: { scenario: { control: false } },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Illustrative local command outcomes only. Review signed-out, creation, acknowledged notebook/document failure, resumed editor, retained conflict draft, exact uncertain replay and access retirement with phone390 and desktop1280, all eight locale globals and light/dark themes. These stories do not prove native authorization, browser geometry or integrated acceptance.',
      },
    },
  },
  beforeEach: () => {
    uncertainAttempt = 0;
    uncertainReplay = undefined;
    uncertainReplayMatches = false;
  },
} satisfies Meta<typeof KnowledgePrivateExample>;
export default meta;
type Story = StoryObj<typeof meta>;

async function revealExact(canvasElement: HTMLElement, value: string) {
  const element = within(canvasElement).getAllByText(shortenIdentifier(value), { exact: true })[0]!;
  if (element.closest('[hidden]')) {
    await userEvent.click(within(canvasElement).getByRole('button', { name: m.knowledge_workspace_metadata() }));
  }
  const parents: HTMLDetailsElement[] = [];
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement) parents.unshift(node);
  }
  for (const details of parents) if (!details.open) await userEvent.click(details.querySelector('summary')!);
  return element;
}

async function tabTo(element: HTMLElement) {
  for (let step = 0; step < 40 && document.activeElement !== element; step++) await userEvent.tab();
  await expect(element).toHaveFocus();
}

export const SignedOutEntry: Story = {
  name: 'Signed-out entry (illustrative)',
  args: { scenario: 'signed-out' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('textbox')).not.toBeInTheDocument();
    const signIn = await canvas.findByRole('link', { name: m.knowledge_private_choose_notebook() });
    await expect(signIn).toHaveAttribute(
      'href',
      '/auth/sign-in?return_to=%2Fknowledge%2Fnew%3FsubjectId%3D' + knowledgeSubjectId,
    );
    targetSize(signIn);
    await tabTo(signIn);
  },
};

export const Creation: Story = {
  name: 'Create a document and retry its first read (illustrative)',
  args: { scenario: 'create' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const notebookTitle = await canvas.findByLabelText(m.knowledge_private_notebook_title());
    targetSize(notebookTitle);
    await waitFor(() => expect(notebookTitle).toBeEnabled());
    await tabTo(notebookTitle);
    const create = await canvas.findByRole('button', { name: m.knowledge_private_create_notebook() });
    targetSize(create);
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    await expect(await canvas.findByText(m.knowledge_private_notebook_acknowledged())).toBeVisible();
    await expect(await revealExact(canvasElement, knowledgeSubjectId)).toBeVisible();
    const createDocument = canvas.getByRole('button', { name: m.knowledge_private_create_document() });
    targetSize(createDocument);
    await userEvent.click(createDocument);
    await expect(await canvas.findByRole('link', { name: m.knowledge_private_open_document() })).toHaveAttribute(
      'href',
      `/${getLocale()}/knowledge/notebooks/${notebookId}/documents/${knowledgeDocumentId}`,
    );
    await expect(await canvas.findByText(m.knowledge_private_document_acknowledged())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.knowledge_private_retry_exact() })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_private_retry() }));
    await expect(await canvas.findByRole('heading', { level: 1, name: head.title })).toBeVisible();
  },
};

export const NotebookAcknowledgedDocumentFailure: Story = {
  name: 'Notebook acknowledged; document failure (illustrative)',
  args: { scenario: 'document-failure' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const create = await canvas.findByRole('button', { name: m.knowledge_private_create_notebook() });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    await expect(await canvas.findByText(m.knowledge_private_notebook_acknowledged())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_create_document() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_private_unavailable());
    await expect(await revealExact(canvasElement, notebookId)).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_private_retry_exact() })).toBeEnabled();
  },
};

export const ResumedEditor: Story = {
  name: 'Resume exact private head (illustrative)',
  args: { scenario: 'resume' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: head.title })).toBeVisible();
    await expect(await revealExact(canvasElement, knowledgeRevisionId)).toBeVisible();
    await expect(canvas.getByText('A private note prepared for this Subject.', { selector: 'p' })).toBeVisible();
  },
};

export const RestoreSubtree: Story = { args: { scenario: 'restore' } };

export const WriteContinuously: Story = { args: { scenario: 'writing' } };
export const RetryWhileWriting: Story = { args: { scenario: 'writing-retry' } };

export const JournalSections: Story = {
  name: 'Arrange field journal sections (illustrative)',
  args: { scenario: 'sections' },
};

export const ExtractBriefing: Story = { args: { scenario: 'extract-briefing' } };
export const ExtractBriefingChanged: Story = { args: { scenario: 'extract-briefing-changed' } };
export const ExtractPage: Story = {args:{scenario:'extract'}};
export const ExtractChildEdited: Story = { args: { scenario: 'extract-child-edited' } };
export const ExtractChildAway: Story = { args: { scenario: 'extract-child-away' } };
export const ExtractParentEdited: Story = { args: { scenario: 'extract-parent-edited' } };
export const ExtractChildLate: Story = { args: { scenario: 'extract-child-late' } };
export const ExtractAnchor: Story = { args: { scenario: 'extract-anchor' } };
export const ExtractSaveRace: Story = { args: { scenario: 'extract-save-race' } };
export const ExtractParentLost: Story = { args: { scenario: 'extract-parent-lost' } };
export const ExtractRetryEdited: Story = { args: { scenario: 'extract-retry-edited' } };
export const ExtractRetry: Story = {args:{scenario:'extract-retry'}};
export const ExtractChanged: Story = {args:{scenario:'extract-changed'}};
export const ExtractShared: Story = {args:{scenario:'extract-shared'}};

export const ConflictRetainsDraft: Story = {
  name: 'Conflict retains draft for review (illustrative)',
  args: { scenario: 'conflict' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByLabelText(m.knowledge_private_document_title());
    await userEvent.clear(title);
    await userEvent.type(title, 'My retained draft');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_save() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_private_conflict());
    await expect(title).toHaveValue('My retained draft');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_reread() }));
    await expect(await canvas.findByText(m.knowledge_private_unavailable())).toBeVisible();
    await expect(canvas.queryByText('Other private note')).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole('button', { name: m.knowledge_private_use_reviewed_head() }),
    ).not.toBeInTheDocument();
    await expect(title).toHaveValue('My retained draft');
    canvas.getByRole('button', { name: m.knowledge_private_reread() }).focus();
    await userEvent.keyboard('{Enter}');
    const review = within(await canvas.findByRole('region', { name: m.knowledge_private_review_current_head() }));
    await expect(review.getByRole('heading', { name: m.knowledge_private_review_current_head() })).toHaveFocus();
    await expect(review.getByText('Updated field note')).toBeVisible();
    await expect(review.getByText('My retained draft')).toBeVisible();
  },
};

export const UncertainExactReplay: Story = {
  name: 'Retry an unconfirmed save after a 503 (illustrative)',
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByLabelText(m.knowledge_private_document_title());
    await userEvent.clear(title);
    await userEvent.type(title, 'Replay this exact draft');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_save() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_private_save_unconfirmed());
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_note_save_issue() }));
    await expect(canvas.getByRole('alert').closest('section')).toHaveFocus();
    await expect(title).toBeDisabled();
    await expect(canvas.getByText(m.knowledge_publication_denied())).toBeInTheDocument();
    await expect(canvas.queryByText(m.knowledge_private_denied())).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: m.knowledge_private_save() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_retry_save() }));
    await expect(await canvas.findByText(m.knowledge_private_readback_confirmed())).toBeVisible();
    await expect(canvas.queryByText(m.knowledge_private_saved_receipt())).not.toBeInTheDocument();
    await expect(title).toBeEnabled();
    await expect(title).toHaveValue('Replay this exact draft');
    expect(uncertainReplay?.title).toBe('Replay this exact draft');
    expect(uncertainReplayMatches).toBe(true);
  },
};

export const SavedBeforeReadback: Story = {
  name: 'Edit again before verifying a saved revision (illustrative)',
  args: { scenario: 'readback' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByLabelText(m.knowledge_private_document_title());
    await userEvent.type(title, ' A');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_save() }));
    await expect(await canvas.findByText(m.knowledge_private_readback_failed())).toBeVisible();
    await expect(canvas.queryByText(m.knowledge_workspace_unsaved())).not.toBeInTheDocument();
    await expect(canvas.queryByText(m.knowledge_private_new_edits())).not.toBeInTheDocument();
    await expect(canvas.queryByText(m.knowledge_transfer_save_first())).not.toBeInTheDocument();
    await userEvent.type(title, ' B');
    await expect(canvas.getByText(m.knowledge_private_new_edits())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_reread() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.knowledge_private_save() })).toBeEnabled());
    await expect(canvas.queryByText(m.knowledge_private_readback_failed())).toBeNull();
    await expect(canvas.queryByText(m.knowledge_private_readback_confirmed())).toBeNull();
    await expect(title).toHaveValue(`${head.title} A B`);
    await expect(canvas.getByText(m.knowledge_private_new_edits())).toBeVisible();
  },
};

export const AccessRetirement: Story = {
  name: 'Access retirement (illustrative)',
  args: { scenario: 'retired' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_private_retired());
    await expect(canvas.queryByText(head.title)).toBeNull();
    await expect(canvas.queryByRole('textbox')).toBeNull();
  },
};
