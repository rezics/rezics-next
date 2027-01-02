import { KnowledgeDocumentPage } from '../../../knowledge/page';
import { conflictingSourcesFixture } from '../../../kernel/fake/knowledge-public-document';
import { floodNote } from './publication-references';
import { normalizeDocument, type DocumentNode } from '@rezics/document';
import { editionAnalysis } from './edition-analysis';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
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
import {
  KnowledgePrivateAccessEntry,
  type KnowledgePrivateOperations,
  type KnowledgePrivatePageAccess,
} from '../../../knowledge/private-page';
import type { KnowledgePrivateHead } from '../../../knowledge/private-knowledge';
import {
  knowledgeAdmitted,
  knowledgeBody,
  knowledgeSubjectId,
  knowledgeDocumentId,
  knowledgeRevisionId,
  knowledgePublicationId,
  knowledgeViewports,
} from './knowledge-document-fixtures';
import prince from '../../../kernel/recorded/subject.json';
import flight from '../../../kernel/recorded/subject-uncovered.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const revisionB = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const csrfToken = 'illustrative-publication-session';
const documentTitle = 'What can a pilot see from above?';
const access: Extract<KnowledgePrivatePageAccess, { state: 'ready' }> = {
  state: 'ready',
  viewer,
  csrfToken,
  owner: 'illustrative-publication-visit',
  read: 'available',
  createNotebook: 'available',
  listNotebooks: 'available',
  readOutline: 'available',
  createDocument: 'available',
  revise: 'available',
  publication: 'available',
};
type Scenario =
  | 'CompareReferences'
  | 'CompareReferencesLost'
  | 'CompareCorrection'
  | 'CompareMetadata'
  | 'CompareDenied'
  | 'CompareReissued'
  | 'CompareStalePreview'
  | 'Credit'
  | 'Review'
  | 'PublishedWithNewDraft'
  | 'Conflict'
  | 'Uncertain'
  | 'Withdrawn'
  | 'InterruptedWithdrawal';

function survey(saved: boolean) {
  function paragraph(id: number, text: string, hidden = false): DocumentNode {
    return {
      type: 'paragraph',
      attrs: { id: '0192f3a0-6c1e-7b2a-9d4e-' + String(id).padStart(12, '0') },
      content: [{ type: 'text', text, ...(hidden ? { marks: [{ type: 'spoiler' }] } : {}) }],
    };
  }
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        paragraph(1, 'Only ' + (saved ? '2%' : '12%') + ' of the flights arrived after midnight.'),
        paragraph(2, saved ? 'Concealed outcome' : 'Concealed ending', true),
        ...Array.from({ length: 24 }, (_, i) =>
          paragraph(i + 3, 'Day ' + (i + 1) + '. The radio operator logged each landing in local time.'),
        ),
        paragraph(
          27,
          Array.from(
            { length: 48 },
            (_, i) => 'Flight ' + (i + 1) + ' landed before the end of the night shift. ',
          ).join('') +
            'The logs were checked by ' +
            (saved ? 'Mira Bell' : 'the duty officer') +
            ' at the end of the month.',
        ),
        saved
          ? paragraph(29, 'The survey excludes cancelled flights.')
          : paragraph(28, 'The sample includes test flights.'),
      ],
    },
  });
}

function illustrativeOperations(scenario: Scenario): KnowledgePrivateOperations {
  let interrupted: Parameters<KnowledgePrivateOperations['selectPublication']>[0] | undefined;
  let head: KnowledgePrivateHead = {
    accountId: viewer,
    notebookId,
    documentId: knowledgeDocumentId,
    revisionId: knowledgeRevisionId,
    publicationId: scenario === 'Withdrawn' || scenario === 'InterruptedWithdrawal' ? knowledgePublicationId : null,
    title: documentTitle,
    language: 'en',
    licence: 'CC-BY-SA-4.0',
    subjectIds: [prince.subject.id, flight.subject.id],
    body: knowledgeBody(
      [
        'In Night Flight, a light on the ground tells the pilot that someone is awake below him. From the cockpit he can see the light but cannot know what is happening in the room.',
        'The pilot in The Little Prince faces the same distance in reverse. A star looks like any other star until he knows who lives there.',
        'Both stories ask the reader to hold two scales in mind at once. A point of light is almost nothing on a map and the centre of a life to the person who lit it.',
      ].join('\n\n'),
    ),
  };
  if (scenario === 'Credit') head = { ...head, ...editionAnalysis() };
  const comparing = scenario.startsWith('Compare');
  if (comparing)
    head = {
      ...head,
      publicationId: knowledgePublicationId,
      revisionId: revisionB,
      title: 'Night flights in May',
      language: 'en-GB',
      licence: 'CC-BY-4.0',
      subjectIds: [prince.subject.id, knowledgeSubjectId],
      body: survey(scenario !== 'CompareMetadata'),
    };
  const references = scenario === 'CompareReferences' || scenario === 'CompareReferencesLost';
  if (references) head = { ...head, ...floodNote(true) };
  let reads = 0;
  return {
    ...(comparing ? { readPublishedRevision: async () => knowledgeRevisionId } : {}),
    readPublic: async () => {
      reads++;
      if ((scenario === 'CompareDenied' && reads === 1) || !comparing) return { state: 'denied', status: 403 };
      if (references) return { state: 'ready', document: knowledgeAdmitted(floodNote(false)) };
      return {
        state: 'ready',
        document: knowledgeAdmitted({
          title: 'Night flights',
          subjectId: prince.subject.id,
          subjectIds: [prince.subject.id, flight.subject.id],
          body: survey(false),
          ...(scenario === 'CompareReissued' ? { publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000015' } : {}),
        }),
      };
    },
    prepare: async () => ({ state: 'ready', viewer, csrfToken, credential: 'illustrative-captured-credential' }),
    read: async () => ({ state: 'ready', viewer, csrfToken, credential: 'illustrative-captured-credential', head }),
    preview: async () => ({
      state: 'ready',
      preview: {
        previewSha256: (reads && (scenario === 'CompareStalePreview' || scenario === 'CompareReferencesLost')
          ? 'c'
          : 'b'
        ).repeat(64),
        document: {
          documentId: head.documentId,
          revisionId: head.revisionId,
          title: head.title,
          language: head.language,
          licence: head.licence,
          subjectIds: head.subjectIds,
          body: head.body,
          references: head.references ?? [],
          sourceSha256: 'a'.repeat(64),
          subjectId: head.subjectIds[0]!,
        },
      },
    }),
    createNotebook: async () => ({ state: 'unavailable', status: 503 }),
    listNotebooks: async () => ({ state: 'unavailable', status: 503 }),
    readOutline: async () => ({ state: 'unavailable', status: 503 }),
    createDocument: async () => ({ state: 'unavailable', status: 503 }),
    revise: async (intent) => {
      head = {
        ...head,
        title: intent.title,
        language: intent.language,
        body: intent.body,
        licence: intent.licence,
        subjectIds: intent.subjectIds,
        revisionId: revisionB,
      };
      return { state: 'acknowledged', receipt: { documentId: head.documentId, revisionId: head.revisionId } };
    },
    selectPublication: async (intent) => {
      if (scenario === 'Conflict') return { state: 'conflict', status: 412 };
      if (scenario === 'Uncertain') return { state: 'uncertain' };
      if (interrupted && intent !== interrupted) return { state: 'conflict', status: 412 };
      head = { ...head, publicationId: intent.revisionId === null ? null : knowledgePublicationId };
      if (scenario === 'InterruptedWithdrawal' && intent.revisionId === null && !interrupted) {
        // The write committed before the connection dropped.
        interrupted = intent;
        return { state: 'uncertain' };
      }
      return {
        state: 'acknowledged',
        receipt: { documentId: head.documentId, publicationId: head.publicationId, revisionId: intent.revisionId },
      };
    },
  };
}

function PublicationExample({ scenario }: { scenario: Scenario }) {
  const locale = getLocale();
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }),
  );
  const operations = useMemo(() => illustrativeOperations(scenario), [scenario]);
  const router = useMemo(() => {
    function Visit() {
      return (
        <KnowledgePrivateAccessEntry
          address={{ kind: 'resume', notebookId, documentId: knowledgeDocumentId }}
          access={access}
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
  }, [operations, locale]);
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Content/Knowledge/Publication',
  component: PublicationExample,
  args: { scenario: 'Review' },
  argTypes: { scenario: { control: false } },
  globals: { visitor: 'member' },
  parameters: {
    layout: 'fullscreen',
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Illustrative public projection and publication states in the signed-in private editor. Inspect phone390 and desktop1280 in both themes and all eight locales. Native publication, browser and visual proof remain with integration’s retained seeded lane.',
      },
    },
  },
} satisfies Meta<typeof PublicationExample>;
export default meta;
type Story = StoryObj<typeof meta>;

async function review(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const shortcut = await canvas.findByRole('button', { name: m.knowledge_publication_heading() });
  shortcut.focus();
  await userEvent.keyboard('{Enter}');
  await expect(canvas.getByRole('heading', { level: 2, name: m.knowledge_publication_heading() })).toHaveFocus();
  await expect(canvas.queryByRole('button', { name: m.knowledge_publication_confirm() })).toBeNull();
  const button = await canvas.findByRole('button', { name: m.knowledge_publication_review() });
  await userEvent.click(button);
  await expect(await canvas.findByText(m.knowledge_publication_private_review())).toBeVisible();
  return canvas;
}

export const CompareReferences: Story = { args: { scenario: 'CompareReferences' } };
export const CompareReferencesLost: Story = { args: { scenario: 'CompareReferencesLost' } };

function FloodReading({ corrected }: { corrected: boolean }) {
  useEffect(() => conflictingSourcesFixture('paper').prepare(), []);
  const [document] = useState(() =>
    knowledgeAdmitted({
      ...floodNote(corrected),
      ...(corrected ? { revisionId: revisionB, publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000013' } : {}),
    }),
  );
  return (
    <KnowledgeDocumentPage
      request={{ locale: getLocale(), documentId: document.documentId, revisionId: null }}
      page={{ state: 'ready', document }}
      clipboard={null}
    />
  );
}

export const GuestOriginal: Story = {
  globals: { visitor: 'guest' },
  render: () => <FloodReading corrected={false} />,
};
export const GuestCorrection: Story = { globals: { visitor: 'guest' }, render: () => <FloodReading corrected /> };

export const CompareCorrection: Story = { args: { scenario: 'CompareCorrection' } };
export const CompareMetadata: Story = { args: { scenario: 'CompareMetadata' } };
export const CompareDenied: Story = { args: { scenario: 'CompareDenied' } };
export const CompareReissued: Story = { args: { scenario: 'CompareReissued' } };
export const CompareStalePreview: Story = { args: { scenario: 'CompareStalePreview' } };

export const ReviewEditionCredit: Story = { args: { scenario: 'Credit' } };

export const Review: Story = {
  args: { scenario: 'Review' },
  play: async ({ canvasElement }) => {
    const visit = within(canvasElement);
    const heading = await visit.findByRole('heading', { level: 1, name: documentTitle });
    await expect(within(heading).getByText(documentTitle, { selector: 'bdi' })).toBeVisible();
    const title = within(heading).getByLabelText(m.knowledge_private_document_title(), { selector: 'input' });
    await userEvent.click(title);
    await userEvent.click(visit.getByRole('button', { name: m.knowledge_history_heading() }));
    const history = visit.getByRole('region', { name: m.knowledge_history_heading() });
    await expect(history).toHaveFocus();
    await expect(within(history).getByText(m.knowledge_history_unavailable())).toBeVisible();
    await expect(within(history).queryByRole('button', { name: m.knowledge_history_open() })).toBeNull();
    await expect(visit.getByRole('button', { name: m.knowledge_publication_review() })).not.toBeVisible();
    await userEvent.click(visit.getByRole('button', { name: m.rwkbactions_return() }));
    await expect(title).toHaveFocus();
    await expect(title).toHaveValue(documentTitle);
    const canvas = await review(canvasElement);
    const confirm = canvas.getByRole('button', { name: m.knowledge_publication_confirm() });
    await expect(confirm).toBeEnabled();
    confirm.focus();
    await expect(confirm).toHaveFocus();
  },
};
export const PublishedWithNewDraft: Story = {
  args: { scenario: 'PublishedWithNewDraft' },
  play: async ({ canvasElement }) => {
    const canvas = await review(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_publication_confirm() }));
    await canvas.findByRole('link', { name: m.knowledge_publication_exact() });
    const title = canvas.getByLabelText(m.knowledge_private_document_title(), { selector: 'input' });
    await userEvent.clear(title);
    await userEvent.type(title, 'A later private analysis');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_private_save() }));
    await expect(await canvas.findByText(m.knowledge_publication_new_draft())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.knowledge_publication_exact() })).toHaveAttribute(
      'href',
      `/${getLocale()}/knowledge/documents/${knowledgeDocumentId}?revisionId=${knowledgeRevisionId}`,
    );
  },
};
export const Conflict: Story = {
  args: { scenario: 'Conflict' },
  play: async ({ canvasElement }) => {
    const canvas = await review(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_publication_confirm() }));
    await expect(await canvas.findByText(m.knowledge_publication_unchanged())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_publication_review() })).toBeEnabled();
  },
};
export const Uncertain: Story = {
  args: { scenario: 'Uncertain' },
  play: async ({ canvasElement }) => {
    const canvas = await review(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_publication_confirm() }));
    await expect(await canvas.findByText(m.knowledge_publication_uncertain())).toBeVisible();
    await expect(await canvas.findByText(m.knowledge_publication_no_selection())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_publication_replay() })).toBeEnabled();
  },
};
export const Withdrawn: Story = {
  args: { scenario: 'Withdrawn' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.knowledge_workspace_tools(), { selector: 'summary' }));
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_publication_withdraw_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_publication_confirm_withdraw() }));
    await expect(await canvas.findByText(m.knowledge_publication_withdrawn())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.knowledge_publication_exact() })).toBeNull();
  },
};

export const LostWithdrawalResponse: Story = { args: { scenario: 'InterruptedWithdrawal' } };
export const InterruptedWithdrawal: Story = {
  args: { scenario: 'InterruptedWithdrawal' },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByText(m.knowledge_workspace_tools(), { selector: 'summary' }));
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_publication_withdraw_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_publication_confirm_withdraw() }));
    await expect(await canvas.findByText(m.knowledge_publication_withdraw_uncertain())).toBeVisible();
    await expect(await canvas.findByText(m.knowledge_publication_no_selection())).toBeVisible();
    await expect(canvas.queryByText(m.knowledge_publication_withdrawn())).toBeNull();
    canvas.getByRole('button', { name: m.knowledge_publication_withdraw_replay() }).focus();
    await userEvent.keyboard('{Enter}');
    const receipt = await canvas.findByText(m.knowledge_publication_withdrawn());
    await expect(receipt).toBeVisible();
    await expect(receipt.parentElement).toHaveFocus();
    await expect(canvas.queryByText(m.knowledge_publication_observed())).toBeNull();
  },
};
