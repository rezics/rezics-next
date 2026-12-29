import { parallelFixture, type ParallelScenario } from './parallel-writing-fixture';
import { paragraphFixture, type RecoveryScenario } from './history-paragraph-fixture';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { chooseSelectOptionByName } from '../../support/select-option';
import { useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { serializeDocument } from '@rezics/document';
import {
  KnowledgePrivateAccessEntry,
  type KnowledgePrivateOperations,
  type KnowledgePrivatePageAccess,
} from '../../../knowledge/private-page';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import type { KnowledgeHistoryRevision } from '../../../knowledge/history';
import {
  knowledgeBody,
  knowledgeLongStudyBody,
  knowledgeDocumentId as documentId,
  knowledgeRevisionId as revisionA,
  knowledgeOtherRevisionId as revisionB,
  knowledgeSubjectId,
  knowledgeViewports,
} from './knowledge-document-fixtures';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const csrfToken = 'illustrative-history-session';
const credential = 'illustrative-history-credential';
const access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }> = {
  state: 'ready',
  viewer,
  csrfToken,
  owner: 'illustrative-history-visit',
  read: 'available',
  createNotebook: 'available',
  listNotebooks: 'available',
  readOutline: 'available',
  createDocument: 'available',
  revise: 'available',
  publication: 'available',
  history: 'available',
  compare: 'available',
  backlinks: 'available',
};
type Scenario =
  | ParallelScenario
  | RecoveryScenario
  | 'Revisions'
  | 'MatchingRevisions'
  | 'Comparison'
  | 'LongBlockComparison'
  | 'ConflictedDraft'
  | 'Sparse'
  | 'Unavailable'
  | 'CrossPageComparison'
  | 'FailedExactRetry'
  | 'WindowEdge'
  | 'Backlinks'
  | 'DeliberateFocus';
const firstTitle = 'The promise at the end of the scene';
const secondTitle = 'The promise and its cost';
const revisionTitle = (id: string) => (id === revisionA ? firstTitle : secondTitle);
const olderCursor = 'illustrative +/= exact older request';
const earlierRevision = '0192f3a0-6c1e-7b2a-9d4e-000000000074';
const backlinkCursor = 'another source window';
const revisedSource = 'The cost of keeping a promise';
function illustrativeOperations(scenario: Scenario): KnowledgePrivateOperations {
  const original: KnowledgePrivateHead = {
    accountId: viewer,
    notebookId,
    documentId,
    revisionId: revisionA,
    publicationId: null,
    title: firstTitle,
    language: 'en',
    licence: 'CC-BY-SA-4.0',
    subjectIds: [knowledgeSubjectId],
    body:
      scenario === 'LongBlockComparison'
        ? knowledgeLongStudyBody
        : knowledgeBody(
            'The character avoids the question at first.\nA promise changes the decision.\nThe scene ends before we know the cost.',
          ),
  };
  const revisedBody = structuredClone(original.body);
  const blocks = revisedBody.doc.content!;
  if (scenario === 'LongBlockComparison') {
    blocks[3]!.content = [
      { type: 'text', text: 'Mara puts the letter in her coat. Her brother stops pouring tea before she speaks.' },
    ];
    blocks.splice(9, 2, blocks[10]!, blocks[9]!);
    blocks.splice(6, 1);
    blocks.splice(1, 0, knowledgeBody('Listen for the ferry horn before the first line of dialogue.').doc.content![0]!);
  } else {
    blocks[1]!.content = [{ type: 'text', text: 'A promise changes what the character is willing to risk.' }];
  }
  const current: KnowledgePrivateHead = {
    ...original,
    revisionId: revisionB,
    title: scenario === 'MatchingRevisions' ? firstTitle : secondTitle,
    body: revisedBody,
  };
  const opening = { ...original, revisionId: earlierRevision, title: 'The opening question' };
  const saved = (id: string): KnowledgeHistoryRevision => {
    const head = id === revisionA ? original : id === earlierRevision ? opening : { ...current, revisionId: id };
    return {
      ...head,
      sha256: id === revisionA || id === earlierRevision ? 'a'.repeat(64) : 'b'.repeat(64),
      source: serializeDocument(head.body),
      provenance: null,
      references: [{ id: 'character', role: 'about', target: { kind: 'subject', subjectId: knowledgeSubjectId } }],
    };
  };
  let reads = 0;
  let failedOlderRead = false;
  const fixture: KnowledgePrivateOperations = {
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential }),
    read: async () => ({
      state: 'ready',
      viewer,
      csrfToken,
      credential,
      head: scenario === 'ConflictedDraft' && reads++ > 0 ? current : original,
    }),
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async () => ({ state: 'conflict', status: 412 }),
    selectPublication: async () => ({ state: 'unavailable', status: 503 }),
    ...(scenario === 'Backlinks'
      ? ({
          backlinks: {
            read: async (_address, request) => ({
              state: 'ready',
              page: {
                ...(request.scope === 'live' ? { liveHead: { revisionId: revisionA, sha256: 'a'.repeat(64) } } : {}),
                items:
                  request.revisionId === revisionA
                    ? [
                        {
                          documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000076',
                          revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000077',
                          title: 'Workshop notes on promises, consequences and the closing scene',
                          sha256: 'c'.repeat(64),
                          references: [],
                          copiedFromTarget: true,
                        },
                        {
                          documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000078',
                          revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000079',
                          title: 'Workshop notes on promises, consequences and the closing scene',
                          sha256: 'd'.repeat(64),
                          references: [
                            { referenceId: 'opening-note', role: 'cites', sourceBlockId: 'first-reading' },
                            { referenceId: 'closing-example', role: 'uses', sourceBlockId: 'last-reading' },
                          ],
                          copiedFromTarget: true,
                        },
                        {
                          documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000080',
                          revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000081',
                          title: 'The promise in the next scene',
                          sha256: 'e'.repeat(64),
                          references: [{ referenceId: 'promise-citation', role: 'cites', sourceBlockId: 'scene' }],
                          copiedFromTarget: false,
                        },
                      ]
                    : request.revisionId === revisionB && request.cursor === backlinkCursor
                      ? [
                          {
                            documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000082',
                            revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000083',
                            title: revisedSource,
                            sha256: 'f'.repeat(64),
                            references: [{ referenceId: 'final-promise', role: 'cites' }],
                            copiedFromTarget: false,
                          },
                        ]
                      : [],
                next: request.revisionId === revisionB && request.cursor === null ? backlinkCursor : null,
              },
            }),
            readNotebooks: async () => ({ state: 'ready', page: { kind: 'owned', notebooks: [], next: null } }),
          },
        } satisfies Pick<KnowledgePrivateOperations, 'backlinks'>)
      : {}),
    history: {
      read: async (_address, cursor) => {
        if (scenario === 'DeliberateFocus') await new Promise((resolve) => setTimeout(resolve, 180));
        if (scenario === 'Unavailable') return { state: 'unavailable', status: 503 };
        if (scenario === 'FailedExactRetry' && cursor === olderCursor && !failedOlderRead) {
          failedOlderRead = true;
          return { state: 'unavailable', status: 503 };
        }
        let heads = [current, original];
        let next: string | null = null;
        if (scenario === 'Backlinks') {
          heads = cursor === null ? [current, original] : [opening];
          next = cursor === null ? olderCursor : null;
        }
        if (scenario === 'Sparse' && cursor === null) {
          heads = [];
          next = olderCursor;
        }
        if (scenario === 'CrossPageComparison' || scenario === 'FailedExactRetry') {
          heads = cursor === null ? [current] : [original];
          next = cursor === null ? olderCursor : null;
        }
        if (scenario === 'WindowEdge') {
          const index = cursor === null ? 0 : Number(cursor.slice('window:'.length));
          heads = [
            {
              ...current,
              revisionId: `0192f3a0-6c1e-7b2a-9d4e-${(40 + index).toString(16).padStart(12, '0')}`,
              title: `Saved page ${index}`,
            },
          ];
          next = `window:${index + 1}`;
        }
        return {
          state: 'ready',
          page: {
            documentId,
            revisions: heads.map((head) => ({
              revisionId: head.revisionId,
              title: head.title,
              language: head.language,
              licence: head.licence,
              sha256: saved(head.revisionId).sha256,
              savedBy: 'owner' as const,
              createdAt:
                head.revisionId === earlierRevision
                  ? '2026-10-30T10:00:00.000Z'
                  : scenario !== 'MatchingRevisions' && head.revisionId === revisionA
                    ? '2026-11-01T09:00:00.000Z'
                    : '2026-11-02T12:30:00.000Z',
            })),
            next,
          },
        };
      },
      compare: async (_address, pair) => ({
        state: 'ready',
        comparison: { documentId, left: saved(pair.leftRevisionId), right: saved(pair.rightRevisionId) },
      }),
    },
  };
  if (
    scenario === 'ParallelEdits' ||
    scenario === 'ParallelInterval' ||
    scenario === 'ParallelRace' ||
    scenario === 'ParallelLoss' ||
    scenario === 'ParallelRetry' ||
    scenario === 'ParallelEnd' ||
    scenario === 'ParallelTail' ||
    scenario === 'ParallelCompeting' ||
    scenario === 'OwnerTabs'
  )
    return parallelFixture(fixture, original, scenario);
  if (
    scenario === 'MarkedWriting' ||
    scenario === 'MarkedLater' ||
    scenario === 'MarkedRace' ||
    scenario === 'MarkedDrift'
  )
    return paragraphFixture(fixture, original, scenario);
  return scenario === 'DraftFile' ||
    scenario === 'LaterDraft' ||
    scenario === 'DraftRace' ||
    scenario === 'ParagraphRecovery' ||
    scenario === 'ChangedHead' ||
    scenario === 'InterruptedRecovery'
    ? paragraphFixture(fixture, original, scenario)
    : fixture;
}
function HistoryExample({ scenario }: { scenario: Scenario }) {
  const operations = useMemo(() => illustrativeOperations(scenario), [scenario]);
  if (scenario !== 'OwnerTabs') return <HistoryVisit scenario={scenario} operations={operations} />;
  // Two independently mounted drafts share only the simulated saved revisions.
  return (
    <Tabs defaultValue="A">
      <TabsList>
        <TabsTrigger value="A">A</TabsTrigger>
        <TabsTrigger value="B">B</TabsTrigger>
      </TabsList>
      {['A', 'B'].map((tab) => (
        <TabsContent key={tab} value={tab} keepMounted>
          <HistoryVisit scenario={scenario} operations={operations} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
function HistoryVisit({ scenario, operations }: { scenario: Scenario; operations: KnowledgePrivateOperations }) {
  const locale = getLocale();
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
  );
  const router = useMemo(() => {
    function Visit() {
      return (
        <KnowledgePrivateAccessEntry
          address={{ kind: 'resume', notebookId, documentId }}
          access={
            scenario.startsWith('Parallel')
              ? {
                  ...access,
                  collaborationRole: 'editor',
                  createDocument: 'denied',
                  createNotebook: 'denied',
                  listNotebooks: 'denied',
                  publication: 'denied',
                  history: 'unavailable',
                  backlinks: 'denied',
                }
              : access
          }
          locale={locale}
          operations={operations}
        />
      );
    }
    const root = createRootRoute({ component: Outlet });
    const route = createRoute({ getParentRoute: () => root, path: '/visit', component: Visit });
    return createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({ initialEntries: ['/visit'] }),
    });
  }, [operations, locale, scenario]);
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
const meta = {
  title: 'Content/Knowledge/History',
  component: HistoryExample,
  args: { scenario: 'Revisions' },
  argTypes: { scenario: { control: false } },
  globals: { visitor: 'Signed In' },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Illustrative private history for a signed-in author. Use phone390 and desktop1280, both themes and all eight locales. Previous/next, sparse continuation, exact retry, cross-page comparison return, the bounded edge and deliberate keyboard focus are source fixtures. Native two-editor/history, accessibility, visual review and promotion remain integration verifier acceptance.',
      },
    },
  },
} satisfies Meta<typeof HistoryExample>;
export default meta;
type Story = StoryObj<typeof meta>;
async function open(canvasElement: HTMLElement) {
  const canvas = within(canvasElement.ownerDocument.body);
  await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_history_open() }));
  return canvas;
}
async function revisionControl(canvasElement: HTMLElement, side: string, id: string) {
  const canvas = within(canvasElement.ownerDocument.body);
  const trigger = await canvas.findByRole('combobox', { name: side });
  await expect(await canvas.findByRole('heading', { name: revisionTitle(id), level: 3 })).toBeVisible();
  await waitFor(() => expect(trigger).toBeEnabled());
  return trigger;
}
async function chooseRevision(canvasElement: HTMLElement, side: string, id: string) {
  const trigger = await revisionControl(canvasElement, side, id);
  await chooseSelectOptionByName(trigger, new RegExp(revisionTitle(id)));
  await expect(trigger).toHaveTextContent(revisionTitle(id));
}

async function compareRevisions(canvasElement: HTMLElement) {
  const canvas = await open(canvasElement);
  await chooseRevision(canvasElement, m.knowledge_history_left(), revisionA);
  await chooseRevision(canvasElement, m.knowledge_history_right(), revisionB);
  await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_compare() }));
  await expect(await canvas.findByText(m.knowledge_history_difference_help())).toBeVisible();
  return canvas;
}
export const Revisions: Story = {
  args: { scenario: 'Revisions' },
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    await expect(await revisionControl(canvasElement, m.knowledge_history_left(), revisionA)).toBeVisible();
  },
};
export const MatchingRevisions: Story = {
  args: { scenario: 'MatchingRevisions' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    for (const [side, id] of [
      [m.knowledge_history_left(), revisionA],
      [m.knowledge_history_right(), revisionB],
    ] as const) {
      const control = await canvas.findByRole('combobox', { name: side });
      await waitFor(() => expect(control).toBeEnabled());
      const label = shortenIdentifier(id, [revisionA, revisionB]);
      await chooseSelectOptionByName(control, new RegExp(label));
      await expect(control).toHaveTextContent(firstTitle);
      await expect(control).toHaveTextContent(label);
    }
  },
};
export const Comparison: Story = {
  args: { scenario: 'Comparison' },
  play: async ({ canvasElement }) => {
    const canvas = await compareRevisions(canvasElement);
    await expect(canvas.getByRole('button', { name: m.rwkbblocks_first() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.rwkbblocks_next() })).toBeNull();
  },
};
export const LongBlockComparison: Story = {
  args: { scenario: 'LongBlockComparison' },
  play: async ({ canvasElement }) => {
    const canvas = await compareRevisions(canvasElement);
    const first = canvas.getByRole('button', { name: m.rwkbblocks_first() });
    await userEvent.click(canvas.getByRole('radio', { name: m.knowledge_history_left() }));
    first.focus();
    await userEvent.keyboard('[Enter]');
    const changes = [
      m.knowledge_history_changed(),
      m.rwkbblocks_left_only(),
      m.rwkbblocks_order(),
      m.rwkbblocks_order(),
      m.rwkbblocks_right_only(),
    ];
    for (const [index, change] of changes.entries()) {
      const name = `${m.rwkbblocks_difference({ current: index + 1, total: changes.length })} · ${change}`;
      const group = within(canvas.getByRole('group', { name }));
      const heading = group.getByRole('heading', { name });
      await expect(heading).toHaveFocus();
      await expect(heading.closest('li')!.scrollWidth).toBeLessThanOrEqual(heading.closest('li')!.clientWidth + 1);
      await userEvent.tab();
      if (index < changes.length - 1) {
        await expect(group.getByRole('button', { name: m.rwkbblocks_next() })).toHaveFocus();
        await userEvent.keyboard('[Enter]');
      } else {
        const passage = 'Listen for the ferry horn before the first line of dialogue.';
        await expect(within(heading.closest('li')!).queryByText(passage)).toBeNull();
        await expect(group.getByRole('button', { name: m.rwkbblocks_both() })).toHaveFocus();
        await userEvent.keyboard('[Enter]');
        await expect(heading).toHaveFocus();
        await expect(within(heading.closest('li')!).getByText(passage)).toBeVisible();
        await expect(canvas.getByRole('radio', { name: m.rwkbblocks_both() })).toBeChecked();
        await expect(group.queryByRole('button', { name: m.rwkbblocks_next() })).toBeNull();
        await userEvent.tab();
        await expect(group.getByRole('button', { name: m.rwkbblocks_controls() })).toHaveFocus();
        await userEvent.keyboard('[Enter]');
        await expect(first).toHaveFocus();
      }
    }
    await userEvent.click(canvas.getByRole('radio', { name: m.knowledge_history_right() }));
    await expect(canvas.getByRole('region', { name: m.knowledge_history_left() })).toBeVisible();
    await expect(canvas.getByRole('region', { name: m.knowledge_history_right() })).toBeVisible();
    await expect(canvas.getByRole('region', { name: m.knowledge_private_your_draft() })).toBeVisible();
  },
};
export const ConflictedDraft: Story = {
  args: { scenario: 'ConflictedDraft' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    const title = await canvas.findByLabelText(m.knowledge_private_document_title(), { selector: 'input' });
    await userEvent.clear(title);
    await userEvent.type(title, 'My retained interpretation of the scene');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_save() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_private_reread() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_history_compare_heads() }));
    await expect(await canvas.findByText(m.knowledge_history_local_draft())).toBeVisible();
    await expect(title).toHaveValue('My retained interpretation of the scene');
  },
};
export const Sparse: Story = {
  args: { scenario: 'Sparse' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.knowledge_history_sparse())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_history_more() })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_more() }));
    await revisionControl(canvasElement, m.knowledge_history_left(), revisionA);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_previous() }));
    await expect(await canvas.findByText(m.knowledge_history_sparse())).toBeVisible();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'Unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await expect(await canvas.findByText(m.knowledge_history_page_unavailable())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_private_retry() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.knowledge_history_restart() })).toBeNull();
  },
};

export const CrossPageComparisonReturn: Story = {
  args: { scenario: 'CrossPageComparison' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    const title = await canvas.findByLabelText(m.knowledge_private_document_title(), { selector: 'input' });
    await userEvent.clear(title);
    await userEvent.type(title, 'My retained cross-page draft');
    await open(canvasElement);
    await chooseRevision(canvasElement, m.knowledge_history_left(), revisionB);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_more() }));
    await chooseRevision(canvasElement, m.knowledge_history_right(), revisionA);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_compare() }));
    await expect(await canvas.findByText(m.knowledge_history_difference_help())).toBeVisible();
    canvas.getByRole('button', { name: m.knowledge_history_back() }).focus();
    await userEvent.keyboard('[Enter]');
    await expect(canvas.getByRole('button', { name: m.knowledge_history_compare() })).toHaveFocus();
    await expect(canvas.getByRole('combobox', { name: m.knowledge_history_right() })).toHaveTextContent(firstTitle);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_previous() }));
    await expect(await revisionControl(canvasElement, m.knowledge_history_left(), revisionB)).toHaveTextContent(
      secondTitle,
    );
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_more() }));
    await expect(await revisionControl(canvasElement, m.knowledge_history_right(), revisionA)).toHaveTextContent(
      firstTitle,
    );
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_return() }));
    await expect(title).toHaveValue('My retained cross-page draft');
  },
};
async function failLaterPage(canvasElement: HTMLElement) {
  const canvas = await open(canvasElement);
  await revisionControl(canvasElement, m.knowledge_history_left(), revisionB);
  canvas.getByRole('button', { name: m.knowledge_history_more() }).focus();
  await userEvent.keyboard('[Enter]');
  await expect(await canvas.findByText(m.knowledge_history_page_unavailable())).toBeVisible();
  const history = canvas.getByRole('heading', { name: m.knowledge_history_heading(), level: 2 });
  await expect(history).toHaveFocus();
  return { canvas, history };
}

export const FailedLaterPage: Story = {
  args: { scenario: 'FailedExactRetry' },
  play: async ({ canvasElement }) => {
    const title = await within(canvasElement).findByLabelText(m.knowledge_private_document_title(), {
      selector: 'input',
    });
    await userEvent.clear(title);
    await userEvent.type(title, 'The promise at the ferry');
    const { canvas } = await failLaterPage(canvasElement);
    await expect(canvas.getByRole('button', { name: m.knowledge_history_restart() })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.knowledge_private_retry() })).toBeEnabled();
    await expect(title).toHaveValue('The promise at the ferry');
  },
};

export const FailedExactRetry: Story = {
  args: { scenario: 'FailedExactRetry' },
  play: async ({ canvasElement }) => {
    const { canvas, history } = await failLaterPage(canvasElement);
    canvas.getByRole('button', { name: m.knowledge_private_retry() }).focus();
    await userEvent.keyboard('[Enter]');
    await expect(await revisionControl(canvasElement, m.knowledge_history_left(), revisionA)).toBeVisible();
    await expect(history).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_previous() }));
    await expect(await revisionControl(canvasElement, m.knowledge_history_left(), revisionB)).toBeVisible();
  },
};
export const WindowEdge: Story = {
  args: { scenario: 'WindowEdge' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await canvas.findByRole('heading', { name: 'Saved page 0' });
    for (let index = 1; index <= 22; index++) {
      await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_more() }));
      await canvas.findByRole('heading', { name: `Saved page ${index}` });
    }
    for (let index = 21; index >= 4; index--) {
      await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_previous() }));
      await canvas.findByRole('heading', { name: `Saved page ${index}` });
    }
    await expect(canvas.getByRole('button', { name: m.knowledge_history_previous() })).toBeDisabled();
    await expect(canvas.getByText(m.knowledge_history_window_edge())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_history_restart() })).toBeEnabled();
  },
};
export const DeliberateFocus: Story = {
  args: { scenario: 'DeliberateFocus' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await revisionControl(canvasElement, m.knowledge_history_left(), revisionA);
    await expect(canvas.getByRole('heading', { name: m.knowledge_history_heading(), level: 2 })).toHaveFocus();
    canvas.getByRole('button', { name: m.knowledge_history_return() }).focus();
    await userEvent.keyboard('[Enter]');
    await waitFor(() => expect(canvas.getByRole('button', { name: m.knowledge_history_open() })).toHaveFocus());
    await userEvent.keyboard('[Enter]');
    await revisionControl(canvasElement, m.knowledge_history_left(), revisionA);
    await expect(canvas.getByRole('heading', { name: m.knowledge_history_heading(), level: 2 })).toHaveFocus();
    canvas.getByRole('button', { name: m.knowledge_history_restart() }).focus();
    await userEvent.keyboard('[Enter]');
    const back = canvas.getByRole('button', { name: m.knowledge_history_return() });
    back.focus();
    await revisionControl(canvasElement, m.knowledge_history_left(), revisionA);
    await expect(back).toHaveFocus();
  },
};
export const ExactBacklinks: Story = {
  args: { scenario: 'Backlinks' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', {
        name: m.knowledge_backlinks_heading(),
        description: /The promise at the end of the scene/,
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_backlinks_search() }));
    await expect(await canvas.findByRole('link', { name: 'The promise in the next scene' })).toBeVisible();
    await expect(canvas.getByText(m.knowledge_backlinks_source_current())).toBeVisible();
    const filter = canvas.getByRole('searchbox', { name: m.knowledge_backlinks_titles() });
    const chooser = canvas.getByRole('combobox', { name: m.rwkbsource_filter() });
    const repeated = 'Workshop notes on promises, consequences and the closing scene';
    const duplicates = canvas.getAllByRole('link', { name: repeated });
    await expect(duplicates).toHaveLength(2);
    await expect(duplicates[0]).toHaveAccessibleDescription(/000076/);
    await expect(duplicates[1]).toHaveAccessibleDescription(/000078/);
    const contexts = () => canvas.getAllByRole('button', { name: m.knowledge_backlinks_context() });
    await expect(contexts()).toHaveLength(3);
    const selected = contexts()[1]!;
    await chooseSelectOptionByName(chooser, m.rwkbsource_copies());
    await expect(canvas.queryByRole('link', { name: 'The promise in the next scene' })).not.toBeInTheDocument();
    await expect(contexts()).toHaveLength(2);
    await chooseSelectOptionByName(chooser, m.knowledge_reference_role_uses());
    await expect(canvas.getAllByRole('link', { name: repeated })).toHaveLength(1);
    await expect(contexts()).toHaveLength(1);
    await expect(contexts()[0]).toBe(selected);
    await expect(contexts()[0]).toHaveAccessibleDescription(/closing-example/);
    await userEvent.click(canvas.getByRole('button', { name: m.rwkbsource_first() }));
    await expect(selected).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(filter).toHaveFocus();
    await userEvent.tab();
    await expect(chooser).toHaveFocus();
    await expect(chooser).toHaveTextContent(m.knowledge_reference_role_uses());
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect(selected).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.rwkbsource_return() }));
    await expect(filter).toHaveFocus();
    await chooseSelectOptionByName(chooser, m.rwkbsource_all());
    await expect(contexts()).toHaveLength(3);
  },
};

export const IndependentBacklinks: Story = {
  tags: ['!dev', 'interaction'],
  args: { scenario: 'Backlinks' },
  play: async ({ canvasElement }) => {
    const canvas = await open(canvasElement);
    const control = (title: string) =>
      canvas.findByRole('button', { name: m.knowledge_backlinks_heading(), description: new RegExp(title) });
    const sources = (title: string) =>
      within(canvas.getByRole('region', { name: m.knowledge_backlinks_heading(), description: new RegExp(title) }));
    const first = await control(firstTitle);
    await userEvent.click(first);
    const original = sources(firstTitle);
    await userEvent.click(original.getByRole('button', { name: m.knowledge_backlinks_search() }));
    const filter = await original.findByRole('searchbox', { name: m.knowledge_backlinks_titles() });
    await userEvent.type(filter, 'Workshop');

    await userEvent.click(await control(secondTitle));
    const revised = sources(secondTitle);
    await userEvent.click(revised.getByRole('button', { name: m.knowledge_backlinks_search() }));
    await userEvent.click(await revised.findByRole('button', { name: m.knowledge_navigation_more() }));
    const result = await revised.findByRole('link', { name: revisedSource });
    await expect(result).toBeVisible();
    await expect(filter).toHaveValue('Workshop');
    await expect(filter).toBeVisible();
    first.focus();
    await userEvent.keyboard('[Space]');
    await expect(first).toHaveFocus();
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await expect(result).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_more() }));
    await canvas.findByRole('heading', { name: 'The opening question' });
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_history_previous() }));
    await expect(await control(secondTitle)).toHaveAttribute('aria-expanded', 'false');
  },
};

export const ParagraphRecovery: Story = { args: { scenario: 'ParagraphRecovery' } };
export const ChangedHead: Story = { args: { scenario: 'ChangedHead' } };
export const InterruptedRecovery: Story = { args: { scenario: 'InterruptedRecovery' } };
export const DraftFile: Story = { args: { scenario: 'DraftFile' } };
export const LaterDraft: Story = { args: { scenario: 'LaterDraft' } };
export const DraftRace: Story = { args: { scenario: 'DraftRace' } };

export const ParallelInterval: Story = { args: { scenario: 'ParallelInterval' } };
export const ParallelEdits: Story = { args: { scenario: 'ParallelEdits' } };
export const ParallelRace: Story = { args: { scenario: 'ParallelRace' } };
export const ParallelLoss: Story = { args: { scenario: 'ParallelLoss' } };
export const ParallelRetry: Story = { args: { scenario: 'ParallelRetry' } };

export const OwnerTabs: Story = { args: { scenario: 'OwnerTabs' } };
export const ParallelEnd: Story = { args: { scenario: 'ParallelEnd' } };
export const ParallelTail: Story = { args: { scenario: 'ParallelTail' } };
export const ParallelCompeting: Story = { args: { scenario: 'ParallelCompeting' } };

export const MarkedWriting: Story = { args: { scenario: 'MarkedWriting' } };
export const MarkedLater: Story = { args: { scenario: 'MarkedLater' } };
export const MarkedDrift: Story = { args: { scenario: 'MarkedDrift' } };
export const MarkedRace: Story = { args: { scenario: 'MarkedRace' } };
