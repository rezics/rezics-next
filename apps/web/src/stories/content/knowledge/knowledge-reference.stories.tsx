import { editionAnalysis, editionFact } from './edition-analysis';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState, type ComponentProps, type ReactElement } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from '../../../shell/app-shell';
import { fromPlainText } from '@rezics/document';
import { KnowledgeDocumentPage } from '../../../knowledge/page';
import { knowledgeExactHref } from '../../../knowledge/public-read';
import { KnowledgeReferenceAuthoring } from '../../../knowledge/reference-authoring';
import { ReferenceRepairVisit } from '../../../knowledge/reference-repair';
import { KnowledgeReferenceBody, KnowledgeReferenceList } from '../../../knowledge/reference-view';
import { factCitation } from '../../../knowledge/fact-citation';
import { inspectKnowledgePublicReferenceRequest } from '../../../knowledge/reference-server';
import type { ReferenceInspector } from '../../../knowledge/reference-read';
import { writeReference, type ReferenceDraft } from '../../../knowledge/reference-model';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { referenceCopy } from '../../../knowledge/reference-copy';
import {
  knowledgeAuthorId,
  knowledgeAdmitted,
  knowledgeExactRequest,
  knowledgeDocumentId,
  knowledgeOtherRevisionId,
  knowledgePublicationId,
  knowledgeRevisionId,
  knowledgeViewports,
} from './knowledge-document-fixtures';

function illustrativeProblem(): ReferenceDraft {
  const body = fromPlainText(
    'Problem: prove that a convergent sequence is bounded. State the theorem and definition used.',
    'blocks',
  );
  const sourceBlockId = body.doc.content![0]!.attrs!.id as string;
  const theorem = writeReference(
    { body, references: [] },
    {
      id: 'theorem-citation',
      role: 'uses',
      sourceBlockId,
      target: {
        kind: 'revision',
        documentId: knowledgeDocumentId,
        revisionId: knowledgeRevisionId,
        sha256: 'a'.repeat(64),
        blockId: 'theorem-statement',
      },
    },
    'The boundedness theorem, with its original assumptions',
  );
  return writeReference(
    theorem,
    {
      id: 'definition-citation',
      role: 'cites',
      sourceBlockId,
      target: {
        kind: 'revision',
        documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000041',
        revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000042',
        sha256: 'b'.repeat(64),
      },
    },
    'Definition of convergence',
  );
}
function Authoring({ initial, inspect }: { initial?: ReferenceDraft; inspect?: ReferenceInspector }) {
  const [draft, setDraft] = useState(() => initial ?? illustrativeProblem());
  return (
    <KnowledgeReferenceAuthoring
      draft={draft}
      locale={getLocale()}
      disabled={false}
      onChange={setDraft}
      onEditingChange={() => undefined}
      inspect={inspect ?? (async () => ({ state: 'unavailable' }))}
    />
  );
}
const meta = {
  title: 'Content/Knowledge/References',
  component: Authoring,
  parameters: { viewport: { options: knowledgeViewports }, layout: 'padded' },
  decorators: [
    (Story, context) =>
      context.parameters.layout === 'fullscreen' ? (
        <Story />
      ) : (
        <main className="mx-auto min-w-0 max-w-3xl p-4">
          <Story />
        </main>
      ),
  ],
} satisfies Meta<typeof Authoring>;
export default meta;
type Story = StoryObj<typeof meta>;
export const IllustrativeProblem: Story = {
  render: () => {
    const draft = illustrativeProblem();
    return (
      <KnowledgeReferenceBody
        document={draft.body}
        references={draft.references}
        locale={getLocale()}
        inspectable={false}
      />
    );
  },
  play: async ({ canvas }) => {
    const marker = canvas.getByRole('button', { name: `${referenceCopy(getLocale()).title} 2` });
    marker.focus();
    await userEvent.keyboard('{Enter}');
    const entry = canvas.getAllByRole('listitem')[1]!;
    await expect(entry).toHaveFocus();
    await expect(within(entry).getByRole('link')).toHaveAttribute('target', '_blank');
    await userEvent.click(within(entry).getByRole('button', { name: m.knowledge_reference_return_passage() }));
    await expect(marker).toHaveFocus();
    marker.blur();
  },
};

function readingExample(long = false) {
  const body = structuredClone(
    fromPlainText(
      Array.from({ length: 8 }, (_, index) => [
        'At the landing',
        `Mara sees the same lighthouse each time the ferry turns. The captain waits until the light returns before leaving the dock. Entry ${index + 1}.`,
        'The signal lasts only a moment. What changes between crossings is the promise she made to her sister.',
      ])
        .flat()
        .join('\n'),
      'blocks',
    ),
  );
  const blocks = body.doc.content!;
  blocks.forEach((block, index) => {
    if (index % 3 !== 0) return;
    block.type = 'heading';
    block.attrs = { ...block.attrs, level: 2 };
  });
  const entries = long
    ? Array.from(
        { length: 18 },
        (_, i) =>
          `December ${i + 1}. Three passengers waited for the first light. A north wind delayed the ferry until the fog lifted and the keeper waved us across.`,
      )
    : [];
  const source = fromPlainText(
    [
      'The logbook',
      'Three passengers waited for the first light.',
      ...entries,
      'Mara promised to return before winter.' +
        (long
          ? entries
              .slice(0, 7)
              .map((entry) => ' ' + entry)
              .join('')
          : ''),
      ...entries.map((entry) => entry.replace('December', 'January')),
    ].join('\n'),
    'blocks',
  );
  const cited = source.doc.content![entries.length + 2]!;
  const target = {
    kind: 'revision' as const,
    documentId: knowledgeDocumentId,
    revisionId: knowledgeRevisionId,
    sha256: 'c'.repeat(64),
    blockId: cited.attrs!.id as string,
  };
  const first = writeReference(
    { body, references: [] },
    {
      id: 'promise',
      role: 'cites',
      sourceBlockId: blocks[10]!.attrs!.id as string,
      target,
    },
    'The keeper’s logbook',
  );
  const draft = writeReference(
    first,
    {
      id: 'signal',
      role: 'uses',
      sourceBlockId: blocks[19]!.attrs!.id as string,
      target: { ...target, revisionId: knowledgeOtherRevisionId, sha256: 'b'.repeat(64) },
    },
    'The keeper’s logbook',
  );
  return { draft, source, target };
}

function ReadingExample({ owner = false, long = false }: { owner?: boolean; long?: boolean }) {
  const [{ draft, source, target }] = useState(() => readingExample(long));
  const inspect: ReferenceInspector = async (request) => {
    if (request.target.kind !== 'revision' || request.target.revisionId !== target.revisionId)
      return { state: 'denied' };
    if (owner && request.notebookId !== '0192f3a0-6c1e-7b2a-9d4e-000000000091') return { state: 'unavailable' };
    const { documentId, revisionId, sha256 } = target;
    return {
      state: 'ready',
      documentId,
      revisionId,
      sha256,
      body: source,
      title: 'The keeper’s logbook',
      mediaSelection: owner
        ? { representation: 'authoring', documentId, revisionId, sourceSha256: sha256 }
        : {
            representation: 'public',
            documentId,
            revisionId,
            sourceSha256: sha256,
            publicationId: knowledgePublicationId,
          },
    };
  };
  return owner ? (
    <KnowledgeReferenceList {...draft} locale={getLocale()} privateTargets inspect={inspect} openInNewTab />
  ) : (
    <KnowledgeReferenceBody
      document={draft.body}
      references={draft.references}
      locale={getLocale()}
      inspect={inspect}
    />
  );
}

export const RepeatedPassages: Story = { render: () => <ReadingExample /> };
export const OwnSource: Story = { render: () => <ReadingExample owner /> };

function LongInspection() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
  const [router] = useState(() => {
    const root = createRootRoute({
      component: () => (
        <AppShell communities={null} notifications={null}>
          <article className="mx-auto max-w-3xl px-4 py-6">
            <ReadingExample long />
          </article>
        </AppShell>
      ),
    });
    return createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) });
  });
  return (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

export const LongInspectionInShell: Story = {
  parameters: { layout: 'fullscreen' },
  render: () => <LongInspection />,
};

function Reattach() {
  const [draft, setDraft] = useState(() => readingExample().draft);
  return (
    <KnowledgeReferenceAuthoring
      draft={draft}
      locale={getLocale()}
      disabled={false}
      onChange={setDraft}
      onEditingChange={() => undefined}
    />
  );
}

export const ReattachToPassage: Story = { render: () => <Reattach /> };

function CiteRepeatedPassage() {
  const [{ draft }] = useState(readingExample);
  return (
    <KnowledgeDocumentPage
      request={{ ...knowledgeExactRequest, locale: getLocale() }}
      page={{ state: 'ready', document: knowledgeAdmitted(draft) }}
      clipboard={null}
    />
  );
}

export const CiteRepeated: Story = { render: () => <CiteRepeatedPassage /> };

function CitingAPassage() {
  const [draft, setDraft] = useState<ReferenceDraft>(() => ({
    body: fromPlainText('Mara had already made up her mind before the ferry arrived.', 'blocks'),
    references: [],
  }));
  const publicationId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
  const sha256 = 'a'.repeat(64);
  const [source] = useState(() =>
    fromPlainText(
      'The crossing was quiet.\nThe foghorn sounded as Mara closed the door behind her.\nThe road was empty.',
      'blocks',
    ),
  );
  const blockId = source.doc.content![1]!.attrs!.id as string;
  return (
    <KnowledgeReferenceAuthoring
      draft={draft}
      locale={getLocale()}
      disabled={false}
      onChange={setDraft}
      onEditingChange={() => undefined}
      citation={knowledgeExactHref(getLocale(), knowledgeDocumentId, knowledgeRevisionId, {
        sha256,
        publicationId,
        blockId,
      })}
      inspect={async () => ({
        state: 'ready',
        title: 'The last ferry',
        documentId: knowledgeDocumentId,
        revisionId: knowledgeRevisionId,
        sha256,
        mediaSelection: {
          representation: 'public',
          publicationId,
          documentId: knowledgeDocumentId,
          revisionId: knowledgeRevisionId,
          sourceSha256: sha256,
        },
        body: source,
      })}
    />
  );
}

export const ReviewPassage: Story = { render: () => <CitingAPassage /> };

export const CitePublishedPassage: Story = {
  render: () => <CitingAPassage />,
  play: async ({ canvas, userEvent }) => {
    const copy = referenceCopy(getLocale());
    await userEvent.click(canvas.getByRole('button', { name: copy.cite }));
    await expect(await canvas.findByText('The last ferry')).toBeVisible();
    await expect(canvas.getByText('The foghorn sounded as Mara closed the door behind her.')).toBeVisible();
    await expect(canvas.queryByText('The crossing was quiet.')).toBeNull();
    await expect(canvas.getByRole('textbox', { name: copy.digest })).not.toBeVisible();
    await userEvent.type(canvas.getByRole('textbox', { name: copy.label }), 'The sound of the foghorn');
    await userEvent.click(canvas.getByRole('button', { name: copy.apply }));
    await expect(canvas.getByRole('link', { name: /The sound of the foghorn/ })).toBeVisible();
    await expect(canvas.queryByText('The foghorn sounded as Mara closed the door behind her.')).toBeNull();
    await expect(canvas.getByRole('link')).toHaveAttribute('href', expect.stringContaining('blockId='));
  },
};

export const ReferenceAuthoring: Story = {
  render: () => <Authoring />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = referenceCopy(getLocale());
    await userEvent.click(canvas.getAllByRole('button', { name: copy.edit })[0]!);
    const kind = canvas.getByRole('combobox', { name: copy.kind });
    const chooseKind = async (label: string) => {
      await userEvent.click(kind);
      const listbox = await screen.findByRole('listbox');
      await userEvent.click(within(listbox).getByRole('option', { name: label }));
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    };
    await chooseKind(copy.live);
    await expect(canvas.getByText(copy.liveHint)).toBeVisible();
    await expect(canvas.queryByRole('textbox', { name: copy.revisionId })).not.toBeInTheDocument();
    await chooseKind(copy.exact);
    await userEvent.click(canvas.getByText(copy.manual));
    await expect(canvas.getByRole('textbox', { name: copy.revisionId })).toHaveValue(knowledgeRevisionId);
    const digest = canvas.getByRole('textbox', { name: copy.digest });
    await expect(digest).toHaveValue('a'.repeat(64));
    await userEvent.clear(digest);
    await userEvent.click(canvas.getByRole('button', { name: copy.apply }));
    await expect(canvas.getByRole('alert')).toHaveTextContent(copy.invalid);
    await expect(canvas.getByRole('textbox', { name: copy.blockId })).toHaveValue('theorem-statement');
    await userEvent.type(digest, 'a'.repeat(64));
    await userEvent.click(canvas.getByRole('button', { name: copy.apply }));
    await expect(canvas.queryByRole('combobox', { name: copy.kind })).not.toBeInTheDocument();
  },
};
export const ExactCitation: Story = {
  render: () => {
    const draft = illustrativeProblem();
    return <KnowledgeReferenceList {...draft} locale={getLocale()} inspect={async () => ({ state: 'unavailable' })} />;
  },
  play: async ({ canvas }) => {
    const theorem = canvas.getByRole('link', { name: /The boundedness theorem/ });
    const definition = canvas.getByRole('link', { name: 'Definition of convergence' });
    await expect(theorem).toHaveAttribute(
      'href',
      `/${getLocale()}/knowledge/documents/${knowledgeDocumentId}?revisionId=${knowledgeRevisionId}&sha256=${'a'.repeat(64)}&blockId=theorem-statement`,
    );
    await expect(definition).toHaveAttribute('href', expect.stringContaining('&sha256=' + 'b'.repeat(64)));
    await expect(definition).not.toHaveAttribute('href', expect.stringContaining('blockId='));
  },
};
export const ConversationMessage: Story = {
  render: () => {
    const target = {
      kind: 'conversation' as const,
      conversationId: 'c289ea82-98a7-405b-965b-b8417d64b390',
      revisionId: 'dc08b9d9-70dd-43f9-a643-4774bd1ca15e',
      messageId: 'm2',
    };
    const draft = writeReference(
      { body: fromPlainText('How does the proof use a finite prefix?', 'blocks'), references: [] },
      { id: 'proof', role: 'cites', target },
      'Discussion of the bound',
    );
    return (
      <KnowledgeReferenceList
        {...draft}
        locale={getLocale()}
        inspect={async () => ({
          state: 'turn',
          target,
          title: 'Sequence seminar',
          speaker: 'Agent 2',
          body: fromPlainText('A finite prefix always has a maximum absolute value.'),
        })}
      />
    );
  },
  play: async ({ canvas }) => {
    const copy = referenceCopy(getLocale());
    await expect(canvas.getByRole('link', { name: 'Discussion of the bound' })).toHaveAttribute(
      'href',
      `/${getLocale()}/conversations/c289ea82-98a7-405b-965b-b8417d64b390?revisionId=dc08b9d9-70dd-43f9-a643-4774bd1ca15e#message-m2`,
    );
    await userEvent.click(canvas.getByRole('button', { name: copy.inspect }));
    await expect(await canvas.findByText('Agent 2')).toBeVisible();
    await expect(canvas.getByText('A finite prefix always has a maximum absolute value.')).toBeVisible();
  },
};
function RepairExample() {
  const [router] = useState(() => {
    const address = {
      notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000011',
      documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
    };
    const source = illustrativeProblem();
    const original = source.references[0]!;
    const target = original.target;
    if (target?.kind !== 'revision') throw new Error('Expected an exact citation');
    const selection = {
      address,
      sourceRevisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000022',
      sourceSha256: 'd'.repeat(64),
      referenceId: 'second-theorem-citation',
      role: original.role,
      sourceBlockId: original.sourceBlockId!,
      target: {
        kind: 'revision',
        documentId: target.documentId,
        revisionId: target.revisionId,
        sha256: target.sha256,
      },
    } as const;
    const draft = writeReference(
      source,
      { ...original, id: selection.referenceId },
      'Boundedness in the proof of the converse',
    );
    const title = 'Weekly seminar notes on convergent sequences and their bounds';
    type Visit = ComponentProps<typeof ReferenceRepairVisit>['visit'];
    const expected = { viewer: knowledgeAuthorId, csrfToken: 'illustrative-session' };
    const replacementBody = structuredClone(fromPlainText('Every convergent sequence is bounded.', 'blocks'));
    const statement = replacementBody.doc.content![0]!;
    statement.attrs = { id: target.blockId };
    statement.content!.push({ type: 'text', text: ' Hidden proof.', marks: [{ type: 'spoiler' }] });
    let saved = draft;
    let pending: Parameters<Visit['revise']>[0] | undefined;
    const visit: Visit = {
      expected,
      current: () => true,
      subscribe: () => () => undefined,
      read: async () => ({
        state: 'ready',
        ...expected,
        credential: 'illustrative-credential',
        head: {
          ...address,
          ...draft,
          accountId: expected.viewer,
          revisionId: selection.sourceRevisionId,
          sha256: selection.sourceSha256,
          publicationId: null,
          title,
          language: 'en',
          licence: 'CC-BY-4.0',
          subjectIds: [],
        },
      }),
      inspect: async (requested, notebookId) => {
        if (
          notebookId !== null ||
          !('documentId' in requested) ||
          requested.documentId !== target.documentId ||
          (requested.kind === 'revision' && requested.revisionId !== knowledgeOtherRevisionId)
        )
          return { state: 'unavailable' };
        return {
          state: 'ready',
          title: 'Boundedness theorem with the corrected hypotheses',
          documentId: target.documentId,
          revisionId: knowledgeOtherRevisionId,
          sha256: 'c'.repeat(64),
          body: replacementBody,
          mediaSelection: {
            representation: 'public',
            documentId: target.documentId,
            revisionId: knowledgeOtherRevisionId,
            publicationId: knowledgePublicationId,
            sourceSha256: 'c'.repeat(64),
          },
        };
      },
      revise: async (intent) => {
        if (!pending) {
          pending = intent;
          return { state: 'uncertain' };
        }
        const replacement = intent.references?.find((item) => item.id === selection.referenceId)?.target;
        if (
          intent !== pending ||
          !intent.references ||
          intent.references[0] !== original ||
          replacement?.kind !== 'revision' ||
          replacement.revisionId !== knowledgeOtherRevisionId ||
          (replacement.blockId !== undefined && replacement.blockId !== target.blockId)
        )
          return { state: 'invalid', status: 422 };
        saved = { body: intent.body, references: intent.references };
        return {
          state: 'acknowledged',
          receipt: { documentId: address.documentId, revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000023' },
        };
      },
    };
    const root = createRootRoute();
    const route = createRoute({
      getParentRoute: () => root,
      path: '/knowledge/notebooks/$notebookId/documents/$documentId',
      validateSearch: (search: Record<string, unknown>) => ({ referenceRepair: search.referenceRepair }),
      component: function RepairPage(): ReactElement {
        return route.useSearch().referenceRepair ? (
          <ReferenceRepairVisit selection={selection} visit={visit} locale={getLocale()} />
        ) : (
          <>
            <h2>{title}</h2>
            <Authoring initial={saved} inspect={({ target, notebookId }) => visit.inspect(target, notebookId)} />
          </>
        );
      },
    });
    return createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({
        initialEntries: [
          `/knowledge/notebooks/${address.notebookId}/documents/${address.documentId}?referenceRepair=0192f3a0-6c1e-7b2a-9d4e-000000000024`,
        ],
      }),
    });
  });
  return <RouterProvider router={router} />;
}

export const ReviewLatestPublication: Story = {
  render: () => <RepairExample />,
  play: async ({ canvas }) => {
    const link = await canvas.findByRole('textbox', { name: m.knowledge_reference_replacementLink() });
    await userEvent.type(link, 'https://foreign.example/knowledge/documents/invalid');
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_reference_repair_preview() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.knowledge_reference_replacementInvalid());
    await userEvent.clear(link);
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_reference_useLatest() }));
    await expect(await canvas.findByText('Boundedness theorem with the corrected hypotheses')).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.knowledge_private_save() })).toHaveAccessibleDescription(
      m.knowledge_reference_repair_whole_warning(),
    );
  },
};

export const ReviewReplacementPassage: Story = {
  render: () => <RepairExample />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: m.knowledge_reference_useLatest() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.rwkbfix_edit() }));
    const restored = canvas.getByRole('textbox', { name: m.knowledge_reference_replacementLink() });
    await expect(restored).toHaveFocus();
    await userEvent.clear(restored);
    await userEvent.paste(
      knowledgeExactHref(getLocale(), knowledgeDocumentId, knowledgeOtherRevisionId, {
        sha256: 'c'.repeat(64),
        blockId: 'theorem-statement',
        publicationId: knowledgePublicationId,
      }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.knowledge_reference_repair_preview() }));
    const proposed = await canvas.findByRole('region', { name: m.knowledge_reference_repair_new() });
    await expect(proposed).toHaveTextContent('Every convergent sequence is bounded.');
    await expect(proposed).not.toHaveTextContent('Hidden proof.');
    await expect(canvas.queryByText(m.knowledge_reference_repair_whole_warning())).toBeNull();
  },
};

export const RepairSelectedCitation: Story = {
  render: () => <RepairExample />,
  play: async ({ canvas }) => {
    const copy = referenceCopy(getLocale());
    const field = (name: string) => canvas.getByRole('textbox', { name });
    const click = (name: string) => userEvent.click(canvas.getByRole('button', { name }));
    const preview = () => click(m.knowledge_reference_repair_preview());
    await expect(await canvas.findByText('Boundedness in the proof of the converse')).toBeVisible();
    await click(copy.manual);
    await click(m.rwkbfix_reuse());
    await expect(field(copy.documentId)).toHaveValue(knowledgeDocumentId);
    await userEvent.type(field(copy.blockId), 'theorem-statement');
    await userEvent.type(field(copy.revisionId), knowledgeRevisionId);
    await userEvent.type(field(copy.digest), 'a'.repeat(64));
    await preview();
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.rwkbfix_same());
    await expect(field(copy.digest)).toHaveFocus();
    await userEvent.clear(field(copy.digest));
    await userEvent.clear(field(copy.revisionId));
    await userEvent.clear(field(copy.blockId));
    await userEvent.type(field(copy.blockId), 'missing-block');
    await preview();
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.rwkbfix_block());
    await expect(field(copy.blockId)).toHaveFocus();
    await expect(field(copy.blockId)).toHaveAccessibleDescription(m.rwkbfix_block());
    await userEvent.clear(field(copy.blockId));
    await userEvent.type(field(copy.revisionId), knowledgeOtherRevisionId);
    await preview();
    await expect(field(copy.digest)).toHaveFocus();
    await userEvent.type(field(copy.digest), 'c'.repeat(64));
    await preview();
    await expect(await canvas.findByText(m.rwkbfix_review())).toHaveFocus();
    const before = canvas.getByRole('region', { name: m.knowledge_reference_repair_old() });
    const after = canvas.getByRole('region', { name: m.knowledge_reference_repair_new() });
    await expect(before).toHaveTextContent('theorem-statement');
    await expect(before).toHaveTextContent(shortenIdentifier(knowledgeRevisionId));
    await expect(after).toHaveTextContent(copy.whole);
    await expect(canvas.getByText(m.knowledge_reference_repair_whole_warning())).toBeVisible();
    await expect(after).toHaveTextContent(shortenIdentifier(knowledgeOtherRevisionId));
    await expect(after).toHaveTextContent(shortenIdentifier('c'.repeat(64)));
    await userEvent.keyboard('{Escape}');
    await expect(field(copy.digest)).toHaveFocus();
    await expect(field(copy.digest)).toHaveValue('c'.repeat(64));
    await expect(field(copy.revisionId)).toHaveValue(knowledgeOtherRevisionId);
    await preview();
    await click(m.rwkbfix_edit());
    await expect(field(copy.digest)).toHaveFocus();
    await preview();
    await click(m.knowledge_private_save());
    await expect(await canvas.findByRole('alert')).toHaveFocus();
    await expect(canvas.queryByRole('button', { name: m.rwkbfix_edit() })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: m.knowledge_private_retry_exact() })).toHaveAccessibleDescription(
      m.knowledge_reference_repair_whole_warning(),
    );
    await click(m.knowledge_private_retry_exact());
    const receipt = await canvas.findByRole('status');
    await expect(receipt).toHaveFocus();
    await expect(receipt).toHaveTextContent(m.knowledge_reference_repair_saved());
    await expect(receipt).toHaveTextContent('[3]');
    await expect(canvas.getByText(copy.whole)).toBeVisible();
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: m.knowledge_reference_repair_open_source() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const repaired = await canvas.findByRole('link', { name: /Boundedness in the proof of the converse/ });
    await expect(repaired).toHaveAttribute(
      'href',
      knowledgeExactHref(getLocale(), knowledgeDocumentId, knowledgeOtherRevisionId, { sha256: 'c'.repeat(64) }),
    );
  },
};

export const TargetUnavailable: Story = {
  render: () => {
    const draft = illustrativeProblem();
    return (
      <KnowledgeReferenceList
        {...draft}
        references={draft.references.map((reference) => ({ ...reference, target: null }))}
        locale={getLocale()}
      />
    );
  },
  play: async ({ canvas }) => {
    const copy = referenceCopy(getLocale());
    await expect(canvas.getAllByText(copy.unavailable)).toHaveLength(2);
    await expect(canvas.queryByRole('link')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: copy.inspect })).not.toBeInTheDocument();
  },
};

function EditionFactDraft({
  creditState = 'current',
}: {
  creditState?: 'current' | 'retry' | 'changed' | 'withdrawn';
}) {
  const locale = getLocale();
  const credit = editionFact('schema:translator');
  const inspected = useRef(false);
  const [draft, setDraft] = useState<ReferenceDraft>(() => {
    const body = structuredClone(
      fromPlainText('The hardback appeared in 2018.\nThe English hardback credits a translator.', 'blocks'),
    );
    const [date, translation] = body.doc.content!;
    translation!.content!.push({
      type: 'text',
      text: ' The translator also narrates the ending.',
      marks: [{ type: 'spoiler' }],
    });
    const label = referenceCopy(locale).fact;
    const dated = writeReference(
      { body, references: [] },
      {
        id: 'date',
        role: 'cites',
        sourceBlockId: date!.attrs!.id as string,
        target: editionFact('schema:datePublished'),
      },
      label,
    );
    return creditState === 'withdrawn' || creditState === 'changed'
      ? writeReference(
          dated,
          { id: 'credit', role: 'cites', sourceBlockId: translation!.attrs!.id as string, target: credit },
          label,
        )
      : dated;
  });
  return (
    <KnowledgeReferenceAuthoring
      draft={draft}
      locale={locale}
      disabled={false}
      onChange={setDraft}
      onEditingChange={() => undefined}
      citation={factCitation(credit)}
      inspect={async (data) => {
        if (data.target.kind === 'fact' && data.target.statementId === credit.statementId) {
          const firstRead = !inspected.current;
          inspected.current = true;
          if (!firstRead && creditState === 'changed') return { state: 'changed', target: data.target };
          if ((firstRead && creditState === 'retry') || (!firstRead && creditState === 'withdrawn'))
            return { state: 'unavailable' };
        }
        return inspectKnowledgePublicReferenceRequest({ data });
      }}
    />
  );
}

export const PendingEditionFact: Story = { render: () => <EditionFactDraft /> };
export const UnavailableIncomingFact: Story = {
  render: () => <EditionFactDraft creditState="retry" />,
  play: async ({ canvas }) => {
    const copy = referenceCopy(getLocale());
    await userEvent.click(canvas.getByRole('button', { name: copy.factReview }));
    await expect(await canvas.findByText(copy.factNotAdded)).toBeVisible();
    await expect(canvas.getByRole('button', { name: copy.apply })).toBeDisabled();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
  },
};
export const WithdrawnAttachedFact: Story = {
  render: () => <EditionFactDraft creditState="withdrawn" />,
  parameters: {
    docs: {
      description: {
        story: 'Check the second citation, then edit it. The credit becomes unavailable after the first inspection.',
      },
    },
  },
};

export const ChangedAttachedFact: Story = {
  render: () => <EditionFactDraft creditState="changed" />,
  play: async ({ canvas }) => {
    const copy = referenceCopy(getLocale());
    const check = canvas.getAllByRole('button', { name: copy.factCheck })[1]!;
    await userEvent.click(check);
    const name = `${m.value_why()} ${m.catalogue_context_new_tab()}`;
    const link = await canvas.findByRole('link', { name });
    const destination = new URL(link.getAttribute('href')!, window.location.origin);
    const credit = editionFact('schema:translator');
    await expect(destination.origin).toBe(window.location.origin);
    await expect(destination.pathname.split('/')[3]).toBe(credit.subjectId);
    await expect(destination.pathname).toMatch(/\/value$/);
    await expect(Object.fromEntries(destination.searchParams)).toEqual({
      property: credit.property,
      statement: credit.statementId,
      context: PAGE_GLOBAL_CONTEXT,
    });
    await expect(destination.hash).toBe('#value-citations');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await userEvent.click(check);
    await expect(await canvas.findByText(copy.factChanged)).toBeVisible();
    await expect(canvas.queryByRole('link', { name })).toBeNull();
  },
};

function EditionAnalysis({ withdrawn = false, changed = false }: { withdrawn?: boolean; changed?: boolean }) {
  const [draft] = useState(() => editionAnalysis(withdrawn));
  if (!changed) {
    const subjectId = draft.subjectIds[0]!;
    return (
      <KnowledgeDocumentPage
        request={{ ...knowledgeExactRequest, locale: getLocale() }}
        page={{
          state: 'ready',
          document: knowledgeAdmitted({
            ...draft,
            subjectId,
          }),
        }}
        clipboard={null}
      />
    );
  }
  return (
    <article className="space-y-4">
      <h1 className="text-2xl font-semibold">{draft.title}</h1>
      <KnowledgeReferenceBody
        locale={getLocale()}
        document={draft.body}
        references={draft.references}
        inspect={async ({ target }) =>
          target.kind === 'fact' ? { state: 'changed', target } : { state: 'unavailable' }
        }
      />
    </article>
  );
}

export const PublishedEditionCredit: Story = { render: () => <EditionAnalysis /> };
export const ChangedEditionCredit: Story = { render: () => <EditionAnalysis changed /> };
export const WithdrawnEditionCredit: Story = { render: () => <EditionAnalysis withdrawn /> };
